const express = require('express');
const bcrypt = require('bcryptjs');
const prisma = require('../db/prisma');
const env = require('../config/env');
const { requireAuth, requireRole, revokedSessionPrefix, passwordChangedPrefix, markPasswordChanged } = require('../middleware/auth');
const {
  broadcastSlotChange,
  endConsultationRoom,
  disconnectAccountConsultations,
  broadcastPatientProfileChange,
} = require('../realtime/io');
const { audit } = require('../utils/audit');
const { ApiError } = require('../utils/errors');
const { reconcileCancelledRefund, cancellationResponse } = require('../utils/cancelledAppointmentRefund');
const { computeAge } = require('../utils/age');
const { serialize } = require('./appointments');
const { normalizeMobile, isValidMobile } = require('../utils/mobile');
const { normalizeEmail, isValidEmail } = require('../utils/email');
const { consultationPath, formatMeetingUrl } = require('../utils/consultationAccess');
const { cancelAppointment } = require('../utils/appointmentTransitions');
const { ensureBookingConfirmationMessages } = require('../utils/appointmentMessages');
const { PARTNER_APP_PREFIX } = require('./network');

const router = express.Router();
router.use(requireAuth, requireRole('ADMIN'));

// ---- Specialities ----
router.get('/specialities', async (req, res, next) => {
  try {
    res.json({ specialities: await prisma.speciality.findMany({ orderBy: { name: 'asc' } }) });
  } catch (err) {
    next(err);
  }
});

router.post('/specialities', async (req, res, next) => {
  try {
    const { name, keywords } = req.body || {};
    if (!name) throw new ApiError(400, 'name is required', 'MISSING_NAME');
    const speciality = await prisma.speciality.create({ data: { name, keywords: keywords || [] } });
    res.status(201).json({ speciality });
  } catch (err) {
    next(err);
  }
});

function sanitizeDoctor(doctor) {
  if (!doctor || !doctor.account) return doctor;
  const { passwordHash, ...safeAccount } = doctor.account;
  return {
    ...doctor,
    account: {
      ...safeAccount,
      hasPassword: Boolean(passwordHash),
    },
  };
}

// ---- Doctors ----
router.get('/doctors', async (req, res, next) => {
  try {
    const doctors = await prisma.doctor.findMany({
      include: { speciality: true, account: true },
      orderBy: { name: 'asc' },
    });
    res.json({ doctors: doctors.map(sanitizeDoctor) });
  } catch (err) {
    next(err);
  }
});

router.post('/doctors', async (req, res, next) => {
  try {
    const {
      mobile: rawMobile,
      email: rawEmail,
      loginId: rawLoginId,
      password: rawPassword,
      name,
      specialityId,
      fee,
      clinicFee,
      rating,
      languages,
      experienceYrs,
      registrationNo,
      bio,
      photoUrl,
      city,
      state,
    } = req.body || {};
    if (!name || !String(name).trim() || !specialityId || fee === undefined || fee === '') {
      throw new ApiError(400, 'name, specialityId and fee are required', 'MISSING_FIELDS');
    }
    const parsedFee = Number(fee);
    const parsedClinicFee = clinicFee === undefined || clinicFee === '' || clinicFee === null ? 0 : Number(clinicFee);
    const parsedRating = rating === undefined || rating === '' || rating === null ? 4.5 : Number(rating);
    const parsedExp = experienceYrs === undefined || experienceYrs === '' || experienceYrs === null ? 0 : parseInt(experienceYrs, 10);
    if (!Number.isFinite(parsedFee) || parsedFee < 0 || !Number.isFinite(parsedClinicFee) || parsedClinicFee < 0) {
      throw new ApiError(400, 'Fees must be valid non-negative numbers', 'INVALID_FEE');
    }
    if (!Number.isFinite(parsedRating) || parsedRating < 0 || parsedRating > 5) {
      throw new ApiError(400, 'Rating must be between 0 and 5', 'INVALID_RATING');
    }
    if (!Number.isFinite(parsedExp) || parsedExp < 0 || parsedExp > 80) {
      throw new ApiError(400, 'Experience years must be a valid non-negative integer', 'INVALID_EXPERIENCE');
    }

    if (!rawMobile || !isValidMobile(rawMobile)) {
      throw new ApiError(400, 'A valid mobile number is required to register a doctor for login access', 'INVALID_MOBILE');
    }

    const cleanEmail = typeof rawEmail === 'string' && rawEmail.trim() ? normalizeEmail(rawEmail) : null;
    if (cleanEmail && !isValidEmail(cleanEmail)) {
      throw new ApiError(400, 'Please enter a valid doctor email address', 'INVALID_EMAIL');
    }

    const cleanLoginId = typeof rawLoginId === 'string' && rawLoginId.trim() ? rawLoginId.trim() : null;
    if (cleanLoginId && (cleanLoginId.length < 3 || cleanLoginId.length > 50 || /\s/.test(cleanLoginId))) {
      throw new ApiError(400, 'Doctor Login ID must be 3–50 characters with no spaces', 'INVALID_LOGIN_ID');
    }

    const hasPasswordInput = typeof rawPassword === 'string' && rawPassword.length > 0;
    if (hasPasswordInput && rawPassword.length < 6) {
      throw new ApiError(400, 'Doctor password must be at least 6 characters long', 'WEAK_PASSWORD');
    }
    const passwordHash = hasPasswordInput ? await bcrypt.hash(rawPassword, 10) : null;

    const mobile = normalizeMobile(rawMobile);
    if (env.reservedAdminMobile && mobile === env.reservedAdminMobile) {
      throw new ApiError(400, 'This number is reserved for the platform admin and cannot be onboarded as a doctor', 'RESERVED_ADMIN_MOBILE');
    }
    if (cleanLoginId && cleanLoginId.toLowerCase() === String(env.adminLoginId || '8101421053').toLowerCase()) {
      throw new ApiError(400, 'This Login ID is reserved for the platform admin', 'RESERVED_ADMIN_UID');
    }

    const doctor = await prisma.$transaction(async (tx) => {
      if (cleanLoginId) {
        const conflict = await tx.account.findFirst({
          where: { loginId: { equals: cleanLoginId, mode: 'insensitive' } },
        });
        if (conflict && conflict.mobile !== mobile) {
          throw new ApiError(409, `Doctor Login ID "${cleanLoginId}" is already in use`, 'LOGIN_ID_TAKEN');
        }
      }
      if (cleanEmail) {
        const emailConflict = await tx.account.findFirst({
          where: { email: { equals: cleanEmail, mode: 'insensitive' } },
        });
        if (emailConflict && emailConflict.mobile !== mobile) {
          throw new ApiError(409, `Email "${cleanEmail}" is already linked to another account`, 'EMAIL_TAKEN');
        }
      }

      let account = await tx.account.findUnique({ where: { mobile } });
      if (account) {
        if (account.role === 'ADMIN') {
          throw new ApiError(403, 'This mobile number belongs to an administrator account and cannot be onboarded as a doctor', 'RESERVED_ADMIN_MOBILE');
        }
        const existingDoctor = await tx.doctor.findUnique({ where: { accountId: account.id } });
        if (existingDoctor) {
          throw new ApiError(400, 'A doctor profile is already registered with this mobile number', 'DOCTOR_ALREADY_EXISTS');
        }
        if (account.role === 'PATIENT') {
          const patientCount = await tx.patient.count({ where: { accountId: account.id } });
          if (account.passwordHash || patientCount > 0) {
            throw new ApiError(409, 'This mobile number is already registered to a patient account. Please use a separate mobile number for the doctor.', 'PATIENT_ACCOUNT_EXISTS');
          }
        }
        account = await tx.account.update({
          where: { id: account.id },
          data: {
            role: 'DOCTOR',
            verified: true,
            acceptedPolicyAt: account.acceptedPolicyAt || new Date(),
            ...(cleanEmail ? { email: cleanEmail } : {}),
            ...(cleanLoginId ? { loginId: cleanLoginId } : {}),
            ...(passwordHash ? { passwordHash } : {}),
          },
        });
      } else {
        account = await tx.account.create({
          data: {
            mobile,
            email: cleanEmail,
            loginId: cleanLoginId,
            passwordHash,
            role: 'DOCTOR',
            verified: Boolean(passwordHash),
            acceptedPolicyAt: passwordHash ? new Date() : null,
          },
        });
      }

      return tx.doctor.create({
        data: {
          accountId: account.id,
          name: String(name).trim(),
          email: cleanEmail,
          specialityId,
          fee: parsedFee,
          clinicFee: parsedClinicFee,
          rating: parsedRating,
          languages: Array.isArray(languages) ? languages : [],
          experienceYrs: parsedExp,
          registrationNo: registrationNo || null,
          bio: bio || null,
          photoUrl: photoUrl || null,
          city: typeof city === 'string' && city.trim() ? city.trim() : null,
          state: typeof state === 'string' && state.trim() ? state.trim() : null,
        },
        include: { speciality: true, account: true },
      });
    });

    await audit(req.account.id, 'DOCTOR_ONBOARDED', { doctorId: doctor.id, mobile, loginId: cleanLoginId });
    res.status(201).json({ doctor: sanitizeDoctor(doctor) });
  } catch (err) {
    next(err);
  }
});

router.put('/doctors/:id/credentials', async (req, res, next) => {
  try {
    const { loginId: rawLoginId, email: rawEmail, password: rawPassword } = req.body || {};
    const doctor = await prisma.doctor.findUnique({
      where: { id: req.params.id },
      include: { speciality: true, account: true },
    });
    if (!doctor || !doctor.accountId) {
      throw new ApiError(404, 'Doctor account not found', 'NOT_FOUND');
    }

    const updates = {};
    let doctorEmailUpdate;
    if (rawEmail !== undefined) {
      const cleanEmail = typeof rawEmail === 'string' && rawEmail.trim() ? normalizeEmail(rawEmail) : null;
      if (cleanEmail && !isValidEmail(cleanEmail)) {
        throw new ApiError(400, 'Please enter a valid doctor email address', 'INVALID_EMAIL');
      }
      if (cleanEmail) {
        const conflict = await prisma.account.findFirst({
          where: {
            email: { equals: cleanEmail, mode: 'insensitive' },
            id: { not: doctor.accountId },
          },
        });
        if (conflict) {
          throw new ApiError(409, `Email "${cleanEmail}" is already linked to another account`, 'EMAIL_TAKEN');
        }
      }
      updates.email = cleanEmail;
      doctorEmailUpdate = cleanEmail;
    }

    if (rawLoginId !== undefined) {
      const cleanLoginId = typeof rawLoginId === 'string' && rawLoginId.trim() ? rawLoginId.trim() : null;
      if (cleanLoginId && (cleanLoginId.length < 3 || cleanLoginId.length > 50 || /\s/.test(cleanLoginId))) {
        throw new ApiError(400, 'Doctor Login ID must be 3–50 characters with no spaces', 'INVALID_LOGIN_ID');
      }
      if (cleanLoginId && cleanLoginId.toLowerCase() === String(env.adminLoginId || '8101421053').toLowerCase()) {
        throw new ApiError(400, 'This Login ID is reserved for the platform admin', 'RESERVED_ADMIN_UID');
      }
      if (cleanLoginId) {
        const conflict = await prisma.account.findFirst({
          where: {
            loginId: { equals: cleanLoginId, mode: 'insensitive' },
            id: { not: doctor.accountId },
          },
        });
        if (conflict) {
          throw new ApiError(409, `Doctor Login ID "${cleanLoginId}" is already in use`, 'LOGIN_ID_TAKEN');
        }
      }
      updates.loginId = cleanLoginId;
    }

    if (typeof rawPassword === 'string' && rawPassword.length > 0) {
      if (rawPassword.length < 6) {
        throw new ApiError(400, 'Password must be at least 6 characters long', 'WEAK_PASSWORD');
      }
      updates.passwordHash = await bcrypt.hash(rawPassword, 10);
      updates.verified = true;
      updates.acceptedPolicyAt = doctor.account?.acceptedPolicyAt || new Date();
    }

    if (Object.keys(updates).length === 0) {
      throw new ApiError(400, 'Provide a Login ID, Email, or new Password to update', 'NOTHING_TO_UPDATE');
    }

    await prisma.$transaction(async (tx) => {
      await tx.account.update({
        where: { id: doctor.accountId },
        data: updates,
      });
      if (doctorEmailUpdate !== undefined) {
        await tx.doctor.update({
          where: { id: doctor.id },
          data: { email: doctorEmailUpdate },
        });
      }
      if (updates.passwordHash) {
        await markPasswordChanged(doctor.accountId, tx);
      }
    });

    if (updates.passwordHash) {
      try {
        disconnectAccountConsultations(doctor.accountId);
      } catch {
        // ignore if socket server is not initialized
      }
    }

    const refreshed = await prisma.doctor.findUnique({
      where: { id: doctor.id },
      include: { speciality: true, account: true },
    });

    await audit(req.account.id, 'DOCTOR_CREDENTIALS_UPDATED', {
      doctorId: doctor.id,
      loginIdUpdated: updates.loginId !== undefined,
      emailUpdated: updates.email !== undefined,
      passwordUpdated: Boolean(updates.passwordHash),
    });

    res.json({ doctor: sanitizeDoctor(refreshed) });
  } catch (err) {
    next(err);
  }
});

router.put('/doctors/:id', async (req, res, next) => {
  try {
    const { active, fee, clinicFee, experienceYrs, rating, bio, registrationNo, photoUrl, languages, specialityId, name, city, state } = req.body || {};
    const data = {};
    if (active !== undefined) data.active = Boolean(active);
    if (fee !== undefined) {
      const n = Number(fee);
      if (!Number.isFinite(n) || n < 0) throw new ApiError(400, 'Invalid consultation fee', 'INVALID_FEE');
      data.fee = n;
    }
    if (clinicFee !== undefined) {
      const n = Number(clinicFee);
      if (!Number.isFinite(n) || n < 0) throw new ApiError(400, 'Invalid clinic fee', 'INVALID_FEE');
      data.clinicFee = n;
    }
    if (experienceYrs !== undefined) {
      const n = parseInt(experienceYrs, 10);
      if (!Number.isFinite(n) || n < 0 || n > 80) throw new ApiError(400, 'Invalid experience years', 'INVALID_EXPERIENCE');
      data.experienceYrs = n;
    }
    if (rating !== undefined) {
      const n = Number(rating);
      if (!Number.isFinite(n) || n < 0 || n > 5) throw new ApiError(400, 'Rating must be between 0 and 5', 'INVALID_RATING');
      data.rating = n;
    }
    if (bio !== undefined) data.bio = bio;
    if (registrationNo !== undefined) data.registrationNo = registrationNo;
    if (photoUrl !== undefined) data.photoUrl = photoUrl;
    if (languages !== undefined) data.languages = Array.isArray(languages) ? languages : [];
    if (specialityId !== undefined) data.specialityId = specialityId;
    if (name !== undefined) {
      if (typeof name !== 'string' || !name.trim()) throw new ApiError(400, 'Doctor name cannot be empty', 'INVALID_NAME');
      data.name = name.trim();
    }
    if (city !== undefined) data.city = typeof city === 'string' && city.trim() ? city.trim() : null;
    if (state !== undefined) data.state = typeof state === 'string' && state.trim() ? state.trim() : null;

    const doctor = await prisma.doctor.update({
      where: { id: req.params.id },
      data,
      include: { speciality: true, account: true },
    });
    if (data.active === false && doctor.accountId) {
      disconnectAccountConsultations(
        doctor.accountId,
        'This consultation ended because the doctor account is no longer active.'
      );
    }
    await audit(req.account.id, 'DOCTOR_UPDATED', { doctorId: doctor.id });
    res.json({ doctor: sanitizeDoctor(doctor) });
  } catch (err) {
    next(err);
  }
});

router.delete('/doctors/:id', async (req, res, next) => {
  try {
    const doctor = await prisma.doctor.findUnique({
      where: { id: req.params.id },
      include: {
        appointments: {
          where: { status: { in: ['CONFIRMED', 'PENDING_PAYMENT'] } },
          include: { payment: true, slot: true },
        },
        account: true,
      },
    });
    if (!doctor) throw new ApiError(404, 'Doctor not found', 'NOT_FOUND');

    const { force } = req.query;
    if (doctor.appointments.length > 0 && force !== 'true') {
      throw new ApiError(
        400,
        `Doctor has ${doctor.appointments.length} active or pending appointment(s). Please cancel or complete them first, or confirm force delete.`,
        'DOCTOR_HAS_APPOINTMENTS'
      );
    }

    // Before deleting active appointments under force=true, cancel them, close
    // active video rooms, and reconcile any captured Razorpay refunds so patients are never left unpaid.
    for (const appt of doctor.appointments) {
      // eslint-disable-next-line no-await-in-loop
      await cancelAppointment(appt).catch(() => {});
      endConsultationRoom(appt.id, { completed: false, message: 'This consultation was cancelled.' });
      if (appt.payment?.status === 'SUCCESS' && appt.payment.gateway === 'razorpay' && Number(appt.payment.amount) > 0) {
        // eslint-disable-next-line no-await-in-loop
        const refundStatus = await reconcileCancelledRefund(appt.id);
        if (refundStatus === 'failed') {
          throw new ApiError(409, 'A paid appointment refund could not be confirmed. Resolve the refund before deleting this doctor.', 'REFUND_UNRESOLVED');
        }
      }
    }

    await prisma.$transaction(async (tx) => {
      // 1. Delete blocked periods
      await tx.blockedPeriod.deleteMany({ where: { doctorId: doctor.id } });

      // 2. Delete appointments & linked clinical/payment data
      const appts = await tx.appointment.findMany({ where: { doctorId: doctor.id }, select: { id: true } });
      const apptIds = appts.map((a) => a.id);
      if (apptIds.length > 0) {
        await tx.document.deleteMany({ where: { appointmentId: { in: apptIds } } });
        await tx.report.deleteMany({ where: { appointmentId: { in: apptIds } } });
        await tx.prescription.deleteMany({ where: { appointmentId: { in: apptIds } } });
        await tx.message.deleteMany({ where: { appointmentId: { in: apptIds } } });
        await tx.payment.deleteMany({ where: { appointmentId: { in: apptIds } } });
        await tx.appointment.deleteMany({ where: { doctorId: doctor.id } });
      }

      // 3. Delete slots
      await tx.slot.deleteMany({ where: { doctorId: doctor.id } });

      // 4. Delete doctor profile
      await tx.doctor.delete({ where: { id: doctor.id } });

      // 5. Clean up login account if exclusive to doctor
      if (doctor.accountId) {
        const patientCount = await tx.patient.count({ where: { accountId: doctor.accountId } });
        if (patientCount === 0) {
          await tx.otpSession.deleteMany({ where: { accountId: doctor.accountId } });
          await tx.auditLog.updateMany({ where: { accountId: doctor.accountId }, data: { accountId: null } });
          await tx.ticket.deleteMany({ where: { accountId: doctor.accountId } });
          await tx.query.deleteMany({ where: { accountId: doctor.accountId } });
          await tx.account.delete({ where: { id: doctor.accountId } });
        } else {
          await tx.account.update({ where: { id: doctor.accountId }, data: { role: 'PATIENT' } });
        }
      }
    });

    if (doctor.accountId) {
      disconnectAccountConsultations(
        doctor.accountId,
        'This consultation was cancelled because the doctor profile was removed.'
      );
    }

    await audit(req.account.id, 'DOCTOR_DELETED', {
      doctorId: doctor.id,
      name: doctor.name,
      mobile: doctor.account?.mobile,
    });

    res.json({ ok: true, message: `Doctor ${doctor.name} was successfully deleted.` });
  } catch (err) {
    next(err);
  }
});

// ---- Slots ----
router.get('/slots', async (req, res, next) => {
  try {
    const { doctorId } = req.query;
    const slots = await prisma.slot.findMany({
      where: { ...(doctorId ? { doctorId: String(doctorId) } : {}) },
      orderBy: { start: 'asc' },
    });
    res.json({ slots });
  } catch (err) {
    next(err);
  }
});

/**
 * Bulk-create availability slots for a doctor. Skips any (start, mode) pair
 * that already has a slot for this doctor instead of creating a duplicate -
 * there's no DB-level unique constraint on this, so re-generating over an
 * already-covered range (an easy mistake in the admin UI) would otherwise
 * silently double up availability.
 */
router.post('/slots/bulk', async (req, res, next) => {
  try {
    const { doctorId, slots } = req.body || {};
    if (!doctorId || !Array.isArray(slots) || slots.length === 0) {
      throw new ApiError(400, 'doctorId and a non-empty slots array are required', 'MISSING_FIELDS');
    }
    const parsedSlots = [];
    for (const s of slots) {
      if (!s?.start || !s?.end || !['VIDEO', 'IN_CLINIC'].includes(s.mode)) {
        throw new ApiError(400, 'Each slot needs a valid start, end and mode', 'INVALID_SLOT');
      }
      const startDate = new Date(s.start);
      const endDate = new Date(s.end);
      if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate <= startDate) {
        throw new ApiError(400, 'Each slot needs a valid start time before its end time', 'INVALID_SLOT');
      }
      parsedSlots.push({ start: startDate, end: endDate, mode: s.mode });
    }

    const starts = parsedSlots.map((s) => s.start);
    const existing = await prisma.slot.findMany({
      where: { doctorId, start: { in: starts } },
      select: { start: true, mode: true },
    });
    const existingKeys = new Set(existing.map((e) => `${e.start.toISOString()}|${e.mode}`));
    const toCreate = [];
    for (const s of parsedSlots) {
      const key = `${s.start.toISOString()}|${s.mode}`;
      if (existingKeys.has(key)) continue;
      existingKeys.add(key);
      toCreate.push(s);
    }

    const created = toCreate.length
      ? await prisma.$transaction(
          toCreate.map((s) =>
            prisma.slot.create({
              data: { doctorId, start: s.start, end: s.end, mode: s.mode },
            })
          )
        )
      : [];
    const skippedCount = slots.length - created.length;
    await audit(req.account.id, 'SLOTS_CREATED', { doctorId, count: created.length, skippedCount });
    res.status(201).json({ slots: created, createdCount: created.length, skippedCount });
  } catch (err) {
    next(err);
  }
});

router.delete('/slots/:id', async (req, res, next) => {
  try {
    const slot = await prisma.slot.findUnique({ where: { id: req.params.id } });
    if (!slot) throw new ApiError(404, 'Slot not found', 'NOT_FOUND');
    const { count } = await prisma.slot.updateMany({
      where: { id: slot.id, status: 'AVAILABLE' },
      data: { status: 'CANCELLED' },
    });
    if (!count) throw new ApiError(400, 'Only available slots can be removed', 'SLOT_NOT_AVAILABLE');
    broadcastSlotChange(slot.doctorId, slot.start, { slotId: slot.id, status: 'CANCELLED' });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ---- Patients & Admin Booking ----
async function createOrFindPatientByAdmin(payload, adminAccountId) {
  const { name, mobile: rawMobile, email, dob, age, gender = 'MALE', city, state } = payload || {};
  if (!name || !String(name).trim()) {
    throw new ApiError(400, 'Patient name is required', 'MISSING_NAME');
  }
  if (!rawMobile || !isValidMobile(rawMobile)) {
    throw new ApiError(400, 'A valid 10-digit mobile number is required for the patient', 'INVALID_MOBILE');
  }
  const mobile = normalizeMobile(rawMobile);
  const validGender = ['MALE', 'FEMALE', 'OTHER'].includes(String(gender).toUpperCase())
    ? String(gender).toUpperCase()
    : 'MALE';

  let dobDate;
  if (dob) {
    dobDate = new Date(dob);
  } else if (age !== undefined && age !== '' && !Number.isNaN(Number(age))) {
    const years = Math.max(0, Math.min(120, parseInt(age, 10)));
    const now = new Date();
    dobDate = new Date(now.getFullYear() - years, now.getMonth(), now.getDate());
  } else {
    // Default to 30 years old if neither DOB nor age was provided
    const now = new Date();
    dobDate = new Date(now.getFullYear() - 30, 0, 1);
  }
  if (Number.isNaN(dobDate.getTime())) {
    throw new ApiError(400, 'Invalid date of birth', 'INVALID_DOB');
  }

  const cleanEmail = typeof email === 'string' && email.trim() ? normalizeEmail(email) : null;
  if (cleanEmail && !isValidEmail(cleanEmail)) {
    throw new ApiError(400, 'Please enter a valid email address for the patient', 'INVALID_EMAIL');
  }

  let account = await prisma.account.findUnique({ where: { mobile } });
  if (account && account.role !== 'PATIENT') {
    throw new ApiError(400, 'This mobile number belongs to a doctor or admin account', 'INVALID_TARGET_ACCOUNT');
  }
  if (!account) {
    let accountEmail = null;
    if (cleanEmail) {
      const emailConflict = await prisma.account.findFirst({
        where: { email: { equals: cleanEmail, mode: 'insensitive' } },
      });
      if (emailConflict) {
        throw new ApiError(409, `Email "${cleanEmail}" is already linked to another account`, 'EMAIL_TAKEN');
      }
      accountEmail = cleanEmail;
    }
    account = await prisma.account.create({
      data: {
        mobile,
        email: accountEmail,
        role: 'PATIENT',
        verified: true,
        acceptedPolicyAt: new Date(),
      },
    });
  } else if (!account.verified || !account.acceptedPolicyAt || (!account.email && cleanEmail)) {
    let nextEmail;
    if (!account.email && cleanEmail) {
      const emailConflict = await prisma.account.findFirst({
        where: { email: { equals: cleanEmail, mode: 'insensitive' }, id: { not: account.id } },
      });
      if (emailConflict) {
        throw new ApiError(409, `Email "${cleanEmail}" is already linked to another account`, 'EMAIL_TAKEN');
      }
      nextEmail = cleanEmail;
    }
    account = await prisma.account.update({
      where: { id: account.id },
      data: {
        verified: true,
        acceptedPolicyAt: account.acceptedPolicyAt || new Date(),
        ...(nextEmail ? { email: nextEmail } : {}),
      },
    });
  }

  // If the account already has a default "My Profile" placeholder or matching name, update it; otherwise create new
  const existingPatients = await prisma.patient.findMany({
    where: { accountId: account.id },
    orderBy: { createdAt: 'asc' },
  });
  const placeholderOrMatch = existingPatients.find(
    (p) =>
      p.name === 'My Profile' ||
      p.name.trim().toLowerCase() === String(name).trim().toLowerCase()
  );

  let patient;
  if (placeholderOrMatch) {
    patient = await prisma.patient.update({
      where: { id: placeholderOrMatch.id },
      data: {
        name: String(name).trim(),
        mobile,
        email: cleanEmail || placeholderOrMatch.email,
        dob: dobDate,
        gender: validGender,
        city: city ? String(city).trim() : placeholderOrMatch.city,
        state: state ? String(state).trim() : placeholderOrMatch.state,
      },
    });
  } else {
    patient = await prisma.patient.create({
      data: {
        accountId: account.id,
        name: String(name).trim(),
        mobile,
        email: cleanEmail || null,
        dob: dobDate,
        gender: validGender,
        city: city ? String(city).trim() : null,
        state: state ? String(state).trim() : null,
      },
    });
  }

  // Always set this registered patient as the account's activePatientId so their dashboard shows it immediately
  await prisma.account.update({
    where: { id: account.id },
    data: {
      activePatientId: patient.id,
      verified: true,
      acceptedPolicyAt: account.acceptedPolicyAt || new Date(),
    },
  });

  broadcastPatientProfileChange(account.id, patient.id);

  await audit(adminAccountId, 'ADMIN_PATIENT_CREATED', { patientId: patient.id, mobile, city });
  return patient;
}

router.get('/patients', async (req, res, next) => {
  try {
    const { q } = req.query;
    const where = q
      ? {
          OR: [
            { name: { contains: String(q), mode: 'insensitive' } },
            { mobile: { contains: String(q) } },
            { email: { contains: String(q), mode: 'insensitive' } },
            { city: { contains: String(q), mode: 'insensitive' } },
            { state: { contains: String(q), mode: 'insensitive' } },
            { account: { mobile: { contains: String(q) } } },
            { account: { email: { contains: String(q), mode: 'insensitive' } } },
          ],
        }
      : {};

    const patients = await prisma.patient.findMany({
      where,
      include: {
        account: {
          select: {
            id: true,
            mobile: true,
            email: true,
            role: true,
            verified: true,
            passwordHash: true,
          },
        },
        _count: { select: { appointments: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    res.json({
      total: patients.length,
      patients: patients.map((p) => ({
        id: p.id,
        accountId: p.accountId,
        name: p.name,
        mobile: p.mobile || p.account?.mobile || '',
        email: p.email || p.account?.email || null,
        accountEmail: p.account?.email || null,
        verified: Boolean(p.account?.verified),
        hasPassword: Boolean(p.account?.passwordHash),
        dob: p.dob,
        age: computeAge(p.dob),
        gender: p.gender,
        city: p.city,
        state: p.state,
        createdAt: p.createdAt,
        appointmentsCount: p._count?.appointments || 0,
      })),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/patients', async (req, res, next) => {
  try {
    const patient = await createOrFindPatientByAdmin(req.body, req.account.id);
    res.status(201).json({
      patient: {
        ...patient,
        age: computeAge(patient.dob),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.put('/patients/:id', async (req, res, next) => {
  try {
    const existing = await prisma.patient.findUnique({
      where: { id: req.params.id },
      include: { account: true },
    });
    if (!existing) {
      throw new ApiError(404, 'Patient not found', 'PATIENT_NOT_FOUND');
    }

    const { name, mobile: rawMobile, email, dob, age, gender, city, state } = req.body || {};
    const data = {};

    if (name !== undefined && String(name).trim()) {
      data.name = String(name).trim();
    }
    if (email !== undefined) {
      if (email === '' || email === null) {
        data.email = null;
      } else if (typeof email !== 'string' || !isValidEmail(email)) {
        throw new ApiError(400, 'Please enter a valid email address', 'INVALID_EMAIL');
      } else {
        data.email = normalizeEmail(email);
      }
    }
    if (city !== undefined) {
      data.city = city ? String(city).trim() : null;
    }
    if (state !== undefined) {
      data.state = state ? String(state).trim() : null;
    }
    if (gender !== undefined && ['MALE', 'FEMALE', 'OTHER'].includes(String(gender).toUpperCase())) {
      data.gender = String(gender).toUpperCase();
    }
    if (dob) {
      const dobDate = new Date(dob);
      if (Number.isNaN(dobDate.getTime()) || dobDate.getTime() > Date.now()) {
        throw new ApiError(400, 'Invalid date of birth', 'INVALID_DOB');
      }
      data.dob = dobDate;
    } else if (age !== undefined && age !== '' && !Number.isNaN(Number(age))) {
      const years = Math.max(0, Math.min(120, parseInt(age, 10)));
      const now = new Date();
      data.dob = new Date(now.getFullYear() - years, now.getMonth(), now.getDate());
    }

    let targetAccountId = existing.accountId;
    if (rawMobile !== undefined && String(rawMobile).trim()) {
      if (!isValidMobile(rawMobile)) {
        throw new ApiError(400, 'Please provide a valid 10-digit mobile number', 'INVALID_MOBILE');
      }
      const mobile = normalizeMobile(rawMobile);
      data.mobile = mobile;

      if (existing.account?.mobile !== mobile) {
        const otherAccount = await prisma.account.findUnique({ where: { mobile } });
        if (otherAccount) {
          if (otherAccount.role !== 'PATIENT') {
            throw new ApiError(400, 'Cannot move a patient profile onto a doctor or admin account', 'INVALID_TARGET_ACCOUNT');
          }
          targetAccountId = otherAccount.id;
          data.accountId = otherAccount.id;
        } else if (existing.account && existing.account.role === 'PATIENT') {
          const siblingCount = await prisma.patient.count({ where: { accountId: existing.account.id } });
          // Only update the account's login mobile when this patient is the sole member on the account.
          if (siblingCount === 1) {
            await prisma.account.update({
              where: { id: existing.account.id },
              data: { mobile, verified: true, acceptedPolicyAt: existing.account.acceptedPolicyAt || new Date() },
            });
          }
        }
      }
    }

    if (data.email !== undefined && targetAccountId) {
      const targetAccount = await prisma.account.findUnique({ where: { id: targetAccountId } });
      if (targetAccount && targetAccount.role === 'PATIENT') {
        const primary = await prisma.patient.findFirst({
          where: { accountId: targetAccountId },
          orderBy: { createdAt: 'asc' },
          select: { id: true },
        });
        const isPrimary = !primary || primary.id === existing.id;
        const shouldSync = isPrimary || (!targetAccount.email && data.email);
        if (shouldSync) {
          if (data.email) {
            const conflict = await prisma.account.findFirst({
              where: { email: { equals: data.email, mode: 'insensitive' }, id: { not: targetAccountId } },
            });
            if (conflict) {
              throw new ApiError(409, `Email "${data.email}" is already linked to another account`, 'EMAIL_TAKEN');
            }
          }
          await prisma.account.update({
            where: { id: targetAccountId },
            data: { email: data.email },
          });
        }
      }
    }

    const updated = await prisma.patient.update({
      where: { id: existing.id },
      data,
    });

    if (existing.accountId && existing.accountId !== targetAccountId) {
      const remaining = await prisma.patient.findMany({
        where: { accountId: existing.accountId },
        orderBy: { createdAt: 'asc' },
      });
      if (existing.account?.activePatientId === existing.id) {
        await prisma.account.update({
          where: { id: existing.accountId },
          data: { activePatientId: remaining[0]?.id || null },
        }).catch(() => {});
      }
      broadcastPatientProfileChange(existing.accountId, updated.id);
    }

    if (targetAccountId) {
      await prisma.account.update({
        where: { id: targetAccountId },
        data: { activePatientId: updated.id, verified: true },
      }).catch(() => {});

      broadcastPatientProfileChange(targetAccountId, updated.id);
    }

    await audit(req.account.id, 'ADMIN_PATIENT_UPDATED', { patientId: updated.id });
    res.json({
      patient: {
        ...updated,
        age: computeAge(updated.dob),
      },
    });
  } catch (err) {
    next(err);
  }
});

router.delete('/patients/:id', async (req, res, next) => {
  try {
    const existing = await prisma.patient.findUnique({
      where: { id: req.params.id },
      include: {
        appointments: { include: { payment: true, slot: true } },
        account: true,
      },
    });
    if (!existing) {
      throw new ApiError(404, 'Patient not found', 'PATIENT_NOT_FOUND');
    }

    // Cancel active appointments and reconcile Razorpay refunds before deleting records
    for (const appt of existing.appointments) {
      if (['CONFIRMED', 'PENDING_PAYMENT'].includes(appt.status)) {
        // eslint-disable-next-line no-await-in-loop
        await cancelAppointment(appt);
        endConsultationRoom(appt.id, { completed: false, message: 'This consultation was cancelled.' });
      }
      if (
        ['CONFIRMED', 'PENDING_PAYMENT', 'CANCELLED'].includes(appt.status) &&
        appt.payment?.status === 'SUCCESS' &&
        appt.payment.gateway === 'razorpay' &&
        Number(appt.payment.amount) > 0
      ) {
        // eslint-disable-next-line no-await-in-loop
        const refundStatus = await reconcileCancelledRefund(appt.id);
        if (!['processed', 'not_needed'].includes(refundStatus)) {
          throw new ApiError(
            409,
            'Resolve the patient’s paid appointment refund before deleting this profile.',
            'REFUND_UNRESOLVED'
          );
        }
      }
    }

    let accountDeleted = false;
    await prisma.$transaction(async (tx) => {
      await tx.account.updateMany({
        where: { activePatientId: existing.id },
        data: { activePatientId: null },
      });
      await tx.query.deleteMany({ where: { patientId: existing.id } });
      await tx.config.deleteMany({
        where: {
          key: {
            in: [
              `patient_extra_${existing.id}`,
              `patient_readings_${existing.id}`,
              `patient_docs_${existing.id}`,
            ],
          },
        },
      });

      const apptIds = existing.appointments.map((a) => a.id);
      const slotIds = existing.appointments
        .filter((a) => ['CONFIRMED', 'PENDING_PAYMENT'].includes(a.status))
        .map((a) => a.slotId)
        .filter(Boolean);
      if (apptIds.length > 0) {
        await tx.document.deleteMany({ where: { appointmentId: { in: apptIds } } });
        await tx.report.deleteMany({ where: { appointmentId: { in: apptIds } } });
        await tx.prescription.deleteMany({ where: { appointmentId: { in: apptIds } } });
        await tx.message.deleteMany({ where: { appointmentId: { in: apptIds } } });
        await tx.payment.deleteMany({ where: { appointmentId: { in: apptIds } } });
        await tx.appointment.deleteMany({ where: { id: { in: apptIds } } });
      }
      if (slotIds.length > 0) {
        await tx.slot.updateMany({
          where: {
            id: { in: slotIds },
            status: { in: ['BOOKED', 'LOCKED'] },
            appointments: { none: { status: { in: ['PENDING_PAYMENT', 'CONFIRMED'] } } },
          },
          data: { status: 'AVAILABLE', lockedAt: null, lockExpiresAt: null },
        });
      }

      await tx.patient.delete({ where: { id: existing.id } });

      if (existing.accountId) {
        const remaining = await tx.patient.findMany({
          where: { accountId: existing.accountId },
          orderBy: { createdAt: 'asc' },
        });
        if (remaining.length > 0) {
          await tx.account.update({
            where: { id: existing.accountId },
            data: { activePatientId: remaining[0].id },
          });
        } else if (existing.account?.role === 'PATIENT') {
          await tx.otpSession.deleteMany({ where: { accountId: existing.accountId } });
          await tx.ticket.deleteMany({ where: { accountId: existing.accountId } });
          await tx.query.deleteMany({ where: { accountId: existing.accountId } });
          await tx.auditLog.updateMany({ where: { accountId: existing.accountId }, data: { accountId: null } });
          await tx.account.delete({ where: { id: existing.accountId } });
          accountDeleted = true;
        }
      }
    });

    if (accountDeleted && existing.accountId) {
      try {
        disconnectAccountConsultations(existing.accountId);
      } catch {
        // ignore if socket server not active
      }
    }

    await audit(req.account.id, 'ADMIN_PATIENT_DELETED', {
      patientId: existing.id,
      name: existing.name,
      mobile: existing.mobile,
    });
    res.json({ ok: true, message: 'Patient deleted successfully.' });
  } catch (err) {
    next(err);
  }
});

router.post('/appointments/book', async (req, res, next) => {
  try {
    const {
      patientId,
      newPatient,
      doctorId,
      slotId,
      instantNow,
      mode = 'VIDEO',
      symptoms,
      category,
    } = req.body || {};

    if (!doctorId) {
      throw new ApiError(400, 'doctorId is required', 'MISSING_DOCTOR');
    }
    if (!['VIDEO', 'IN_CLINIC'].includes(mode)) {
      throw new ApiError(400, 'Invalid consultation mode', 'INVALID_MODE');
    }

    const doctor = await prisma.doctor.findUnique({
      where: { id: String(doctorId) },
      include: { speciality: true, account: true },
    });
    if (!doctor) {
      throw new ApiError(404, 'Doctor not found', 'DOCTOR_NOT_FOUND');
    }
    if (!doctor.active) {
      throw new ApiError(400, 'This doctor is inactive and cannot be booked', 'DOCTOR_INACTIVE');
    }

    // 1. Resolve Patient (existing patientId or create inline newPatient)
    let patient = null;
    if (patientId) {
      patient = await prisma.patient.findUnique({
        where: { id: String(patientId) },
        include: { account: true },
      });
      if (!patient) throw new ApiError(404, 'Selected patient not found', 'PATIENT_NOT_FOUND');
    } else if (newPatient && newPatient.name) {
      patient = await createOrFindPatientByAdmin(newPatient, req.account.id);
    } else {
      throw new ApiError(400, 'Please select an existing patient or provide new patient details', 'MISSING_PATIENT');
    }

    if (!instantNow && !slotId) {
      throw new ApiError(400, 'Please select a time slot or choose Instant Consultation Now', 'MISSING_SLOT');
    }

    if (!instantNow) {
      const candidateSlot = await prisma.slot.findUnique({ where: { id: String(slotId) } });
      if (!candidateSlot || candidateSlot.doctorId !== doctor.id) {
        throw new ApiError(404, 'Selected slot not found for this doctor', 'SLOT_NOT_FOUND');
      }
      if (candidateSlot.mode !== mode) {
        throw new ApiError(400, 'Selected slot mode does not match requested consultation mode', 'MODE_MISMATCH');
      }
      if (new Date(candidateSlot.start).getTime() <= Date.now()) {
        throw new ApiError(400, 'Selected slot is in the past', 'SLOT_PAST');
      }
      const blocked = await prisma.blockedPeriod.findFirst({
        where: {
          doctorId: doctor.id,
          startDate: { lte: candidateSlot.start },
          endDate: { gte: candidateSlot.start },
          OR: [{ mode: 'BOTH' }, { mode }],
        },
      });
      if (blocked) {
        throw new ApiError(409, 'This doctor has blocked the selected date', 'DATE_BLOCKED');
      }
    }

    // 2-4. Atomically reserve slot, create confirmed appointment, payment, and videoLink
    const feeAmount = mode === 'VIDEO' ? Number(doctor.fee || 0) : Number(doctor.clinicFee || 0);
    const { slot, fullAppt } = await prisma.$transaction(async (tx) => {
      let bookedSlot;
      if (instantNow) {
        const start = new Date();
        const end = new Date(start.getTime() + 30 * 60 * 1000);
        bookedSlot = await tx.slot.create({
          data: {
            doctorId: doctor.id,
            start,
            end,
            mode,
            status: 'BOOKED',
          },
        });
      } else {
        const { count } = await tx.slot.updateMany({
          where: { id: String(slotId), doctorId: doctor.id, status: 'AVAILABLE' },
          data: { status: 'BOOKED', lockedAt: null, lockExpiresAt: null },
        });
        if (!count) {
          throw new ApiError(409, 'This slot is already booked. Please choose another slot or use Instant Consultation.', 'SLOT_UNAVAILABLE');
        }
        bookedSlot = await tx.slot.findUniqueOrThrow({ where: { id: String(slotId) } });
      }

      const priorVisit = await tx.appointment.findFirst({
        where: { patientId: patient.id, doctorId: doctor.id, status: { not: 'CANCELLED' } },
      });

      let createdAppt = await tx.appointment.create({
        data: {
          patientId: patient.id,
          doctorId: doctor.id,
          slotId: bookedSlot.id,
          mode,
          status: 'CONFIRMED',
          symptoms: symptoms ? String(symptoms).trim() : 'Booked by Admin',
          category: category || doctor.speciality?.name || null,
          isFollowUp: !!priorVisit,
          payment: {
            create: {
              originalAmount: feeAmount,
              amount: feeAmount,
              status: 'SUCCESS',
              gateway: 'admin',
              gatewayPaymentId: `admin_${Date.now()}`,
            },
          },
        },
      });

      if (mode === 'VIDEO') {
        createdAppt = await tx.appointment.update({
          where: { id: createdAppt.id },
          data: { videoLink: consultationPath(createdAppt.id) },
        });
      }

      const loaded = await tx.appointment.findUniqueOrThrow({
        where: { id: createdAppt.id },
        include: {
          doctor: { include: { speciality: true } },
          slot: true,
          patient: { include: { account: true } },
          payment: { include: { promo: true } },
          prescription: true,
          report: true,
          documents: true,
        },
      });

      return { slot: bookedSlot, fullAppt: loaded };
    });

    // 6. Send In-App Message Box Notifications to Patient and Doctor
    try {
      await ensureBookingConfirmationMessages({
        appointmentId: fullAppt.id,
        doctorName: doctor.name,
        patientName: patient.name,
        start: slot.start,
        mode,
        meetingUrl: fullAppt.videoLink,
      });
    } catch (msgErr) {
      console.warn('[admin book] message box error:', msgErr.message);
    }

    broadcastSlotChange(doctor.id, slot.start, { slotId: slot.id, status: 'BOOKED' });
    await audit(req.account.id, 'ADMIN_APPOINTMENT_BOOKED', {
      appointmentId: fullAppt.id,
      patientId: patient.id,
      doctorId: doctor.id,
      mode,
    });

    const patientJoinUrl = mode === 'VIDEO' ? formatMeetingUrl(fullAppt.videoLink, fullAppt.id) : null;
    const doctorJoinUrl = patientJoinUrl
      ? `${patientJoinUrl}${patientJoinUrl.includes('?') ? '&' : '?'}role=DOCTOR`
      : null;

    res.status(201).json({
      appointment: serialize(fullAppt),
      patientJoinUrl,
      doctorJoinUrl,
    });
  } catch (err) {
    next(err);
  }
});

// ---- Appointments ----

// Only ever hard-delete appointments that are already in a terminal state -
// an active PENDING_PAYMENT/CONFIRMED one must go through /cancel first
// (which also releases its slot and refunds the payment); this endpoint is
// purely for clearing old history, not for cancelling something in-flight.
const DELETABLE_STATUSES = ['COMPLETED', 'CANCELLED', 'NO_SHOW'];
const UNRESOLVED_REFUND = {
  status: 'CANCELLED',
  payment: { is: { status: 'SUCCESS', gateway: 'razorpay', gatewayPaymentId: { not: null }, amount: { gt: 0 } } },
};

/** Deletes an appointment and every record that references it, in FK order. */
async function deleteAppointmentCascade(appointmentId) {
  await prisma.$transaction([
    prisma.message.deleteMany({ where: { appointmentId } }),
    prisma.document.deleteMany({ where: { appointmentId } }),
    prisma.report.deleteMany({ where: { appointmentId } }),
    prisma.prescription.deleteMany({ where: { appointmentId } }),
    prisma.payment.deleteMany({ where: { appointmentId } }),
    prisma.appointment.delete({ where: { id: appointmentId } }),
  ]);
}

const ALL_APPOINTMENT_STATUSES = ['PENDING_PAYMENT', 'CONFIRMED', 'CANCELLED', 'COMPLETED', 'NO_SHOW'];

router.get('/appointments', async (req, res, next) => {
  try {
    const { status, hasPrescription } = req.query;
    const where = {};
    if (status) {
      if (!ALL_APPOINTMENT_STATUSES.includes(String(status))) {
        throw new ApiError(400, 'Invalid appointment status filter', 'INVALID_STATUS');
      }
      where.status = String(status);
    }
    if (hasPrescription === 'true') where.prescription = { isNot: null };

    const appts = await prisma.appointment.findMany({
      where,
      include: {
        doctor: { include: { speciality: true } },
        slot: true,
        patient: true,
        payment: { include: { promo: true } },
        prescription: true,
        report: true,
        documents: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    res.json({ appointments: appts.map(serialize) });
  } catch (err) {
    next(err);
  }
});

// ---- Prescriptions ----
router.get('/prescriptions', async (req, res, next) => {
  try {
    const prescriptions = await prisma.prescription.findMany({
      include: {
        appointment: {
          include: {
            doctor: { include: { speciality: true } },
            patient: true,
            slot: true,
            payment: true,
            documents: true,
            report: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const list = prescriptions.map((p) => {
      const appt = p.appointment ? serialize({ ...p.appointment, prescription: p }) : null;
      return {
        id: p.id,
        appointmentId: p.appointmentId,
        medicines: p.medicines,
        notes: p.notes,
        fileUrl: p.fileUrl,
        createdAt: p.createdAt,
        doctor: appt?.doctor || null,
        patient: appt?.patient || null,
        slot: appt?.slot || null,
        appointment: appt,
      };
    });

    res.json({ prescriptions: list });
  } catch (err) {
    next(err);
  }
});

router.delete('/prescriptions/:id', async (req, res, next) => {
  try {
    let rx = await prisma.prescription.findUnique({
      where: { id: req.params.id },
      include: { appointment: { include: { doctor: true, patient: true } } },
    });
    if (!rx) {
      rx = await prisma.prescription.findUnique({
        where: { appointmentId: req.params.id },
        include: { appointment: { include: { doctor: true, patient: true } } },
      });
    }
    if (!rx) {
      throw new ApiError(404, 'Prescription not found', 'NOT_FOUND');
    }

    await prisma.prescription.delete({ where: { id: rx.id } });
    await audit(req.account.id, 'PRESCRIPTION_DELETED_BY_ADMIN', {
      prescriptionId: rx.id,
      appointmentId: rx.appointmentId,
      patient: rx.appointment?.patient?.name,
      doctor: rx.appointment?.doctor?.name,
    });
    res.json({ ok: true, message: 'Prescription successfully deleted.' });
  } catch (err) {
    next(err);
  }
});

router.post('/appointments/:id/cancel', async (req, res, next) => {
  try {
    const appt = await prisma.appointment.findUnique({ where: { id: req.params.id }, include: { payment: true, slot: true } });
    if (!appt) throw new ApiError(404, 'Appointment not found', 'NOT_FOUND');

    if (appt.status !== 'CANCELLED') {
      await cancelAppointment(appt);
      endConsultationRoom(appt.id, { completed: false, message: 'This consultation was cancelled.' });
      broadcastSlotChange(appt.doctorId, appt.slot.start, { slotId: appt.slotId, status: 'AVAILABLE' });
      await audit(req.account.id, 'APPOINTMENT_CANCELLED_BY_ADMIN', { appointmentId: appt.id });
    }
    const refundStatus = await reconcileCancelledRefund(appt.id);
    res.json(cancellationResponse(refundStatus));
  } catch (err) {
    next(err);
  }
});

/** Permanently remove one past appointment's history (and its report/prescription/documents/messages/payment). */
router.delete('/appointments/:id', async (req, res, next) => {
  try {
    const deletedMeta = await prisma.$transaction(async (tx) => {
      const appt = await tx.appointment.findUnique({ where: { id: req.params.id }, include: { slot: true } });
      if (!appt) throw new ApiError(404, 'Appointment not found', 'NOT_FOUND');
      if (!DELETABLE_STATUSES.includes(appt.status)) {
        throw new ApiError(
          400,
          'Only completed, cancelled or no-show appointments can be permanently removed - cancel an active one first',
          'NOT_DELETABLE'
        );
      }
      const unresolved = await tx.appointment.findFirst({
        where: { id: appt.id, ...UNRESOLVED_REFUND },
        select: { id: true },
      });
      if (unresolved) throw new ApiError(409, 'Resolve the refund before deleting this appointment', 'REFUND_UNRESOLVED');

      await tx.message.deleteMany({ where: { appointmentId: appt.id } });
      await tx.document.deleteMany({ where: { appointmentId: appt.id } });
      await tx.report.deleteMany({ where: { appointmentId: appt.id } });
      await tx.prescription.deleteMany({ where: { appointmentId: appt.id } });
      await tx.payment.deleteMany({ where: { appointmentId: appt.id } });
      await tx.appointment.delete({ where: { id: appt.id } });

      return {
        appointmentId: appt.id,
        patientId: appt.patientId,
        doctorId: appt.doctorId,
        slotStart: appt.slot?.start,
        status: appt.status,
      };
    });

    await audit(req.account.id, 'APPOINTMENT_HISTORY_DELETED', deletedMeta);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

/** Bulk-clear past appointments already in a terminal state (optionally scoped to a single deletable status). */
router.post('/appointments/clear-history', async (req, res, next) => {
  try {
    const requestedStatus = req.body?.status ? String(req.body.status).toUpperCase() : null;
    if (requestedStatus && !DELETABLE_STATUSES.includes(requestedStatus)) {
      throw new ApiError(
        400,
        'Only completed, cancelled or no-show appointment history can be cleared',
        'NOT_DELETABLE'
      );
    }
    const statusFilter = requestedStatus ? requestedStatus : { in: DELETABLE_STATUSES };

    const stale = await prisma.appointment.findMany({
      where: { status: statusFilter, slot: { start: { lt: new Date() } }, NOT: UNRESOLVED_REFUND },
      select: { id: true },
    });
    let deletedCount = 0;
    for (const { id } of stale) {
      // eslint-disable-next-line no-await-in-loop
      const removed = await prisma.$transaction(async (tx) => {
        const eligible = await tx.appointment.findFirst({
          where: { id, status: statusFilter, NOT: UNRESOLVED_REFUND },
          select: { id: true },
        });
        if (!eligible) return false;
        await tx.message.deleteMany({ where: { appointmentId: id } });
        await tx.document.deleteMany({ where: { appointmentId: id } });
        await tx.report.deleteMany({ where: { appointmentId: id } });
        await tx.prescription.deleteMany({ where: { appointmentId: id } });
        await tx.payment.deleteMany({ where: { appointmentId: id } });
        await tx.appointment.delete({ where: { id } });
        return true;
      });
      if (removed) deletedCount += 1;
    }
    await audit(req.account.id, 'APPOINTMENT_HISTORY_BULK_CLEARED', { count: deletedCount, status: requestedStatus || 'ALL' });
    res.json({ ok: true, deletedCount });
  } catch (err) {
    next(err);
  }
});

// ---- Payments ----
router.get('/payments', async (req, res, next) => {
  try {
    const payments = await prisma.payment.findMany({
      include: { appointment: { include: { patient: true, doctor: true } }, promo: true },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    res.json({ payments });
  } catch (err) {
    next(err);
  }
});

// ---- Promo codes ----
router.get('/promo-codes', async (req, res, next) => {
  try {
    res.json({ promoCodes: await prisma.promoCode.findMany({ orderBy: { createdAt: 'desc' } }) });
  } catch (err) {
    next(err);
  }
});

function parsePromoExpiry(expiry) {
  if (typeof expiry === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(expiry.trim())) {
    return new Date(`${expiry.trim()}T23:59:59.999+05:30`);
  }
  return new Date(expiry);
}

router.post('/promo-codes', async (req, res, next) => {
  try {
    const { code, discountPct, expiry, maxUses } = req.body || {};
    if (typeof code !== 'string' || !code.trim() || discountPct === undefined || !expiry) {
      throw new ApiError(400, 'code, discountPct and expiry are required', 'MISSING_FIELDS');
    }
    const pct = parseInt(discountPct, 10);
    if (!Number.isInteger(pct) || pct < 1 || pct > 100) {
      throw new ApiError(400, 'discountPct must be an integer between 1 and 100', 'INVALID_DISCOUNT');
    }
    const expiryDate = parsePromoExpiry(expiry);
    if (Number.isNaN(expiryDate.getTime())) {
      throw new ApiError(400, 'Invalid expiry date', 'INVALID_EXPIRY');
    }
    let parsedMaxUses = null;
    if (maxUses !== undefined && maxUses !== null && maxUses !== '') {
      parsedMaxUses = parseInt(maxUses, 10);
      if (!Number.isInteger(parsedMaxUses) || parsedMaxUses < 1) {
        throw new ApiError(400, 'maxUses must be a positive integer', 'INVALID_MAX_USES');
      }
    }
    const promo = await prisma.promoCode.create({
      data: { code: code.trim().toUpperCase(), discountPct: pct, expiry: expiryDate, maxUses: parsedMaxUses },
    });
    res.status(201).json({ promoCode: promo });
  } catch (err) {
    next(err);
  }
});

router.put('/promo-codes/:id', async (req, res, next) => {
  try {
    const { code, discountPct, expiry, maxUses, active } = req.body || {};
    const data = {};
    if (code !== undefined) {
      if (typeof code !== 'string' || !code.trim()) throw new ApiError(400, 'Invalid promo code', 'INVALID_CODE');
      data.code = code.trim().toUpperCase();
    }
    if (discountPct !== undefined) {
      const pct = parseInt(discountPct, 10);
      if (!Number.isInteger(pct) || pct < 1 || pct > 100) {
        throw new ApiError(400, 'discountPct must be an integer between 1 and 100', 'INVALID_DISCOUNT');
      }
      data.discountPct = pct;
    }
    if (expiry !== undefined) {
      const expiryDate = parsePromoExpiry(expiry);
      if (Number.isNaN(expiryDate.getTime())) throw new ApiError(400, 'Invalid expiry date', 'INVALID_EXPIRY');
      data.expiry = expiryDate;
    }
    if (maxUses !== undefined) {
      if (maxUses === null || maxUses === '') {
        data.maxUses = null;
      } else {
        const parsed = parseInt(maxUses, 10);
        if (!Number.isInteger(parsed) || parsed < 1) {
          throw new ApiError(400, 'maxUses must be a positive integer', 'INVALID_MAX_USES');
        }
        data.maxUses = parsed;
      }
    }
    if (active !== undefined) data.active = Boolean(active);
    const promo = await prisma.promoCode.update({ where: { id: req.params.id }, data });
    res.json({ promoCode: promo });
  } catch (err) {
    next(err);
  }
});

// ---- Clinical queries (route/reassign) ----
router.get('/queries', async (req, res, next) => {
  try {
    const queries = await prisma.query.findMany({
      include: { patient: true },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    res.json({ queries });
  } catch (err) {
    next(err);
  }
});

router.post('/queries/:id/reassign', async (req, res, next) => {
  try {
    const { specialityId } = req.body || {};
    if (typeof specialityId !== 'string' || !specialityId.trim()) {
      throw new ApiError(400, 'specialityId is required', 'MISSING_FIELDS');
    }
    const spec = await prisma.speciality.findUnique({ where: { id: specialityId } });
    if (!spec) throw new ApiError(404, 'Speciality not found', 'SPECIALITY_NOT_FOUND');
    const query = await prisma.query.update({ where: { id: req.params.id }, data: { matchedSpecialityId: specialityId } });
    res.json({ query });
  } catch (err) {
    next(err);
  }
});

const RESERVED_CONFIG_PREFIXES = [
  revokedSessionPrefix,
  passwordChangedPrefix,
  PARTNER_APP_PREFIX,
  'internal:pwreset:',
  'patient_extra_',
  'patient_readings_',
  'patient_docs_',
];

// ---- Partner Network Applications ("Join ArogyaDisha Network") ----
router.get('/partner-applications', async (req, res, next) => {
  try {
    const rows = await prisma.config.findMany({
      where: { key: { startsWith: PARTNER_APP_PREFIX } },
      select: { key: true, value: true },
    });
    const applications = rows
      .map((r) => r.value)
      .filter(Boolean)
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    const pendingCount = applications.filter((a) => a.status === 'PENDING').length;
    res.json({ applications, total: applications.length, pendingCount });
  } catch (err) {
    next(err);
  }
});

router.patch('/partner-applications/:id/status', async (req, res, next) => {
  try {
    const { status, adminNote } = req.body || {};
    const nextStatus = String(status || '').toUpperCase();
    if (!['PENDING', 'REVIEWING', 'APPROVED', 'REJECTED'].includes(nextStatus)) {
      throw new ApiError(400, 'Status must be PENDING, REVIEWING, APPROVED, or REJECTED', 'INVALID_STATUS');
    }
    const key = `${PARTNER_APP_PREFIX}${req.params.id}`;
    const existing = await prisma.config.findUnique({ where: { key } });
    if (!existing?.value) {
      throw new ApiError(404, 'Partner application not found', 'NOT_FOUND');
    }
    const updated = {
      ...existing.value,
      status: nextStatus,
      adminNote: typeof adminNote === 'string' ? adminNote.trim().slice(0, 500) : existing.value.adminNote || null,
      reviewedBy: req.account.id,
      updatedAt: new Date().toISOString(),
    };
    await prisma.config.update({ where: { key }, data: { value: updated } });
    await audit(req.account.id, 'PARTNER_APPLICATION_UPDATED', {
      applicationId: updated.id,
      reference: updated.reference,
      status: nextStatus,
    });
    res.json({ application: updated });
  } catch (err) {
    next(err);
  }
});

router.delete('/partner-applications/:id', async (req, res, next) => {
  try {
    const key = `${PARTNER_APP_PREFIX}${req.params.id}`;
    const { count } = await prisma.config.deleteMany({ where: { key } });
    if (!count) throw new ApiError(404, 'Partner application not found', 'NOT_FOUND');
    await audit(req.account.id, 'PARTNER_APPLICATION_DELETED', { applicationId: req.params.id });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

function isReservedConfigKey(key) {
  return RESERVED_CONFIG_PREFIXES.some((prefix) => String(key || '').startsWith(prefix));
}

// ---- Platform config (fees, policies, OTP settings) ----
router.get('/config', async (req, res, next) => {
  try {
    const rows = await prisma.config.findMany({
      where: {
        AND: RESERVED_CONFIG_PREFIXES.map((prefix) => ({ key: { not: { startsWith: prefix } } })),
      },
    });
    res.json({ config: Object.fromEntries(rows.map((r) => [r.key, r.value])) });
  } catch (err) {
    next(err);
  }
});

router.put('/config/:key', async (req, res, next) => {
  try {
    if (isReservedConfigKey(req.params.key)) {
      throw new ApiError(403, 'This setting is reserved', 'FORBIDDEN');
    }
    const { value } = req.body || {};
    if (value === undefined) {
      throw new ApiError(400, 'value is required', 'MISSING_VALUE');
    }
    const row = await prisma.config.upsert({
      where: { key: req.params.key },
      update: { value },
      create: { key: req.params.key, value },
    });
    await audit(req.account.id, 'CONFIG_UPDATED', { key: row.key });
    res.json({ config: { [row.key]: row.value } });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
