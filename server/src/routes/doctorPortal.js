const express = require('express');
const prisma = require('../db/prisma');
const { requireAuth, optionalAuth, requireRole } = require('../middleware/auth');
const { audit } = require('../utils/audit');
const { computeAge } = require('../utils/age');
const { ApiError } = require('../utils/errors');
const { reconcileCancelledRefund, cancellationResponse } = require('../utils/cancelledAppointmentRefund');
const { acceptAppointment, cancelAppointment, changeAppointment } = require('../utils/appointmentTransitions');
const { serialize, sendConsultationJoin } = require('./appointments');
const { askGenAi } = require('../integrations/genAi');
const { protectedFileUrl } = require('../integrations/storage');
const videoService = require('../services/video/videoService');
const { ensureBookingConfirmationMessages } = require('../utils/appointmentMessages');
const { broadcastSlotChange, broadcastConsultationEvent, endConsultationRoom } = require('../realtime/io');
const { consultationRole, consultationPath } = require('../utils/consultationAccess');
const { normalizeEmail, isValidEmail } = require('../utils/email');

const router = express.Router();
router.use(requireAuth, requireRole('DOCTOR'));

async function currentDoctor(req) {
  if (!req.account) {
    throw new ApiError(401, 'Authentication required', 'UNAUTHENTICATED');
  }
  const doctor = await prisma.doctor.findUnique({
    where: { accountId: req.account.id },
    include: { account: true, speciality: true },
  });
  if (!doctor) throw new ApiError(403, 'No doctor profile linked to this account', 'NO_DOCTOR_PROFILE');
  if (doctor.active === false) {
    throw new ApiError(403, 'Your doctor account is inactive. Please contact the clinic administrator.', 'DOCTOR_INACTIVE');
  }
  return doctor;
}

function isSafeFileUrl(url) {
  if (url === null || url === undefined || url === '') return true;
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  return trimmed.startsWith('/uploads/') || /^https?:\/\//i.test(trimmed);
}

const DETAIL_INCLUDE = {
  doctor: { include: { speciality: true } },
  slot: true,
  patient: true,
  payment: { include: { promo: true } },
  documents: true,
  report: true,
  prescription: true,
};

function startOfDay(d = new Date()) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}
function endOfDay(d = new Date()) {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
}

// ---------------------------------------------------------------------
// Left-nav profile summary + live counters
// ---------------------------------------------------------------------
router.get('/summary', async (req, res, next) => {
  try {
    const doctor = await currentDoctor(req);
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

    const [todayCount, monthCount, distinctPatients] = await Promise.all([
      prisma.appointment.count({
        where: { doctorId: doctor.id, status: { in: ['CONFIRMED', 'COMPLETED'] }, slot: { start: { gte: startOfDay(), lte: endOfDay() } } },
      }),
      prisma.appointment.count({
        where: { doctorId: doctor.id, status: { in: ['CONFIRMED', 'COMPLETED'] }, slot: { start: { gte: monthStart, lte: monthEnd } } },
      }),
      prisma.appointment.findMany({
        where: { doctorId: doctor.id, status: { in: ['CONFIRMED', 'COMPLETED'] } },
        select: { patientId: true },
        distinct: ['patientId'],
      }),
    ]);

    res.json({
      profile: {
        id: doctor.id,
        name: doctor.name,
        speciality: doctor.speciality?.name,
        photoUrl: doctor.photoUrl,
        registrationNo: doctor.registrationNo,
      },
      counters: {
        todayAppointments: todayCount,
        consultsThisMonth: monthCount,
        patientsConsulted: distinctPatients.length,
      },
    });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------
// Screen 6: View Profile
// ---------------------------------------------------------------------
const DOCTOR_EDITABLE_FIELDS = [
  'title', 'firstName', 'middleName', 'lastName', 'email', 'sex', 'dob', 'address', 'clinicLocation',
  'specialityId', 'registrationNo', 'experienceYrs', 'fee', 'clinicFee', 'languages', 'photoUrl', 'bio',
];
// Admin-only - see admin.js PUT /doctors/:id. Mobile lives on Account and is
// never editable by anyone through the API (it's the login identity).
const DOCTOR_LOCKED_FIELDS = ['city', 'state'];

function serializeDoctorProfile(doctor) {
  return {
    id: doctor.id,
    mobile: doctor.account?.mobile || null, // locked
    city: doctor.city, // locked
    state: doctor.state, // locked
    title: doctor.title,
    firstName: doctor.firstName,
    middleName: doctor.middleName,
    lastName: doctor.lastName,
    name: doctor.name,
    email: doctor.email,
    sex: doctor.sex,
    dob: doctor.dob,
    address: doctor.address,
    clinicLocation: doctor.clinicLocation,
    specialityId: doctor.specialityId,
    speciality: doctor.speciality?.name,
    registrationNo: doctor.registrationNo,
    experienceYrs: doctor.experienceYrs,
    fee: doctor.fee,
    clinicFee: doctor.clinicFee,
    languages: doctor.languages,
    photoUrl: doctor.photoUrl,
    bio: doctor.bio,
    rating: doctor.rating,
  };
}

router.get('/me', async (req, res, next) => {
  try {
    const doctor = await currentDoctor(req);
    const full = await prisma.doctor.findUnique({ where: { id: doctor.id }, include: { account: true, speciality: true } });
    res.json({ doctor: serializeDoctorProfile(full) });
  } catch (err) {
    next(err);
  }
});

/**
 * Doctor self-service profile edit. Mobile/city/state are deliberately
 * ignored here even if sent - those fields say "cannot be changed" in the
 * UI and can only be set by an admin (admin.js PUT /admin/doctors/:id).
 */
router.put('/me', async (req, res, next) => {
  try {
    const doctor = await currentDoctor(req);
    const body = req.body || {};

    const rejected = Object.keys(body).filter((k) => DOCTOR_LOCKED_FIELDS.includes(k) || k === 'mobile');
    const data = {};
    for (const field of DOCTOR_EDITABLE_FIELDS) {
      if (body[field] !== undefined) data[field] = body[field];
    }

    if (data.sex !== undefined) {
      if (data.sex === '' || data.sex === null) {
        data.sex = null;
      } else if (!['MALE', 'FEMALE', 'OTHER'].includes(data.sex)) {
        throw new ApiError(400, 'Invalid sex value', 'INVALID_SEX');
      }
    }
    if (data.dob !== undefined) {
      if (data.dob === '' || data.dob === null) {
        data.dob = null;
      } else {
        const d = new Date(data.dob);
        if (Number.isNaN(d.getTime()) || d.getTime() > Date.now()) {
          throw new ApiError(400, 'Invalid date of birth', 'INVALID_DOB');
        }
        data.dob = d;
      }
    }
    if (data.fee !== undefined) {
      if (data.fee === '' || data.fee === null) {
        throw new ApiError(400, 'Consultation fee is required', 'INVALID_FEE');
      }
      const fee = Number(data.fee);
      if (!Number.isFinite(fee) || fee < 0) throw new ApiError(400, 'Invalid consultation fee', 'INVALID_FEE');
      data.fee = fee;
    }
    if (data.clinicFee !== undefined) {
      if (data.clinicFee === '' || data.clinicFee === null) {
        data.clinicFee = 0;
      } else {
        const clinicFee = Number(data.clinicFee);
        if (!Number.isFinite(clinicFee) || clinicFee < 0) throw new ApiError(400, 'Invalid clinic fee', 'INVALID_FEE');
        data.clinicFee = clinicFee;
      }
    }
    if (data.experienceYrs !== undefined) {
      if (data.experienceYrs === '' || data.experienceYrs === null) {
        data.experienceYrs = 0;
      } else {
        const exp = parseInt(data.experienceYrs, 10);
        if (!Number.isFinite(exp) || exp < 0 || exp > 80) {
          throw new ApiError(400, 'Invalid years of experience', 'INVALID_EXPERIENCE');
        }
        data.experienceYrs = exp;
      }
    }
    if (data.languages !== undefined) {
      if (!Array.isArray(data.languages) || !data.languages.every((l) => typeof l === 'string')) {
        throw new ApiError(400, 'languages must be an array of strings', 'INVALID_LANGUAGES');
      }
      data.languages = data.languages.map((l) => l.trim()).filter(Boolean);
    }
    if (data.photoUrl !== undefined) {
      if (!isSafeFileUrl(data.photoUrl)) {
        throw new ApiError(400, 'Invalid photo URL', 'INVALID_URL');
      }
      data.photoUrl = data.photoUrl ? data.photoUrl.trim() : null;
    }
    for (const part of ['title', 'firstName', 'middleName', 'lastName']) {
      if (data[part] !== undefined && data[part] !== null && typeof data[part] !== 'string') {
        throw new ApiError(400, `Invalid ${part}`, 'INVALID_NAME');
      }
    }

    // Keep the single display `name` field (used everywhere else in the
    // app - booking, admin, patient-facing cards) in sync with the
    // structured name parts whenever any of them change.
    if (data.title !== undefined || data.firstName !== undefined || data.middleName !== undefined || data.lastName !== undefined) {
      const merged = {
        title: data.title !== undefined ? data.title : doctor.title,
        firstName: data.firstName !== undefined ? data.firstName : doctor.firstName,
        middleName: data.middleName !== undefined ? data.middleName : doctor.middleName,
        lastName: data.lastName !== undefined ? data.lastName : doctor.lastName,
      };
      const composed = [merged.title, merged.firstName, merged.middleName, merged.lastName]
        .filter((p) => typeof p === 'string' && p.trim())
        .map((p) => p.trim())
        .join(' ');
      if (composed) data.name = composed;
    }

    if (data.email !== undefined) {
      if (data.email === '' || data.email === null) {
        data.email = null;
      } else if (!isValidEmail(data.email)) {
        throw new ApiError(400, 'Please enter a valid email address', 'INVALID_EMAIL');
      } else {
        data.email = normalizeEmail(data.email);
      }
    }

    if (data.email && doctor.accountId) {
      const conflict = await prisma.account.findFirst({
        where: { email: { equals: data.email, mode: 'insensitive' }, id: { not: doctor.accountId } },
      });
      if (conflict) {
        throw new ApiError(409, 'This email address is already linked to another account.', 'EMAIL_TAKEN');
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (data.email !== undefined && doctor.accountId) {
        await tx.account.update({
          where: { id: doctor.accountId },
          data: { email: data.email },
        });
      }
      return tx.doctor.update({
        where: { id: doctor.id },
        data,
        include: { account: true, speciality: true },
      });
    });
    await audit(req.account.id, 'DOCTOR_PROFILE_UPDATED', { doctorId: doctor.id, rejectedFields: rejected });
    res.json({ doctor: serializeDoctorProfile(updated), rejectedFields: rejected });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------
// Screen 1: Dashboard (Home) - Today / Next 30 Days
// ---------------------------------------------------------------------
router.get('/appointments', async (req, res, next) => {
  try {
    const doctor = await currentDoctor(req);
    const { scope } = req.query;
    const now = new Date();

    let range;
    let statusFilter = { in: ['CONFIRMED', 'COMPLETED'] };

    if (scope === 'today') {
      range = { gte: startOfDay(), lte: endOfDay() };
    } else if (scope === 'next30') {
      range = { gte: now, lte: endOfDay(new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)) };
    } else if (scope === 'upcoming') {
      range = { gte: new Date(now.getTime() - 2 * 60 * 60 * 1000) };
      statusFilter = 'CONFIRMED';
    } else if (scope === 'past') {
      range = { lt: new Date(now.getTime() - 2 * 60 * 60 * 1000) };
    } else if (scope === 'requests') {
      statusFilter = 'PENDING_PAYMENT';
    } else if (scope === 'prescriptions') {
      statusFilter = { in: ['CONFIRMED', 'COMPLETED'] };
    }

    const appts = await prisma.appointment.findMany({
      where: {
        doctorId: doctor.id,
        status: statusFilter,
        ...(range ? { slot: { start: range } } : {}),
        ...(scope === 'prescriptions' ? { prescription: { isNot: null } } : {}),
      },
      include: DETAIL_INCLUDE,
      orderBy: { slot: { start: (scope === 'past' || scope === 'prescriptions') ? 'desc' : 'asc' } },
    });

    // When fetching 'upcoming' (used by Doctor Dashboard "Next Up · Join Call" card),
    // prioritize the appointment slot closest to current time (`now`) so an older uncompleted
    // appointment from 1-2 hours ago never shadows a newly booked active appointment.
    if (scope === 'upcoming' && appts.length > 1) {
      const nowMs = now.getTime();
      appts.sort((a, b) => {
        const aStart = new Date(a.slot?.start || a.createdAt).getTime();
        const bStart = new Date(b.slot?.start || b.createdAt).getTime();
        const aInWindow = aStart >= nowMs - 30 * 60 * 1000 && aStart <= nowMs + 60 * 60 * 1000;
        const bInWindow = bStart >= nowMs - 30 * 60 * 1000 && bStart <= nowMs + 60 * 60 * 1000;
        if (aInWindow && !bInWindow) return -1;
        if (!aInWindow && bInWindow) return 1;
        return Math.abs(aStart - nowMs) - Math.abs(bStart - nowMs);
      });
    }

    res.json({ appointments: appts.map(serialize) });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------
// Screen 2: Your Past Appointments - search, date range, pagination
// ---------------------------------------------------------------------
router.get('/appointments/past', async (req, res, next) => {
  try {
    const doctor = await currentDoctor(req);
    const { search, from, to, mode } = req.query;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const pageSize = [5, 10, 25].includes(parseInt(req.query.pageSize, 10)) ? parseInt(req.query.pageSize, 10) : 10;

    const fromDate = from ? new Date(`${from}T00:00:00.000+05:30`) : null;
    const toDate = to ? new Date(`${to}T23:59:59.999+05:30`) : null;
    if ((fromDate && Number.isNaN(fromDate.getTime())) || (toDate && Number.isNaN(toDate.getTime()))) {
      throw new ApiError(400, 'Invalid date filter', 'INVALID_DATE');
    }

    const where = {
      doctorId: doctor.id,
      status: { in: ['CONFIRMED', 'COMPLETED', 'NO_SHOW'] },
      slot: {
        start: {
          lt: new Date(),
          ...(fromDate ? { gte: fromDate } : {}),
          ...(toDate ? { lte: toDate } : {}),
        },
      },
      ...(search ? { patient: { name: { contains: String(search), mode: 'insensitive' } } } : {}),
      ...(['VIDEO', 'IN_CLINIC'].includes(mode) ? { mode } : {}),
    };

    const [total, appts] = await Promise.all([
      prisma.appointment.count({ where }),
      prisma.appointment.findMany({
        where,
        include: DETAIL_INCLUDE,
        orderBy: { slot: { start: 'desc' } },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    const rows = appts.map((a) => ({
      ...serialize(a),
      patient: { ...serialize(a).patient, age: computeAge(a.patient.dob) },
      prescriptionSent: !!a.prescription,
    }));

    res.json({ appointments: rows, total, page, pageSize, totalPages: Math.max(1, Math.ceil(total / pageSize)) });
  } catch (err) {
    next(err);
  }
});

async function loadOwnAppointment(req) {
  if (!req.account) throw new ApiError(401, 'Authentication required', 'UNAUTHENTICATED');
  const appt = await prisma.appointment.findUnique({ where: { id: req.params.id }, include: DETAIL_INCLUDE });
  if (!appt) throw new ApiError(404, 'Appointment not found', 'NOT_FOUND');
  if (consultationRole(req.account, appt) !== 'DOCTOR') {
    throw new ApiError(403, 'Not the assigned doctor', 'FORBIDDEN');
  }
  return appt;
}

/** Doctor creates a report linked to the appointment. */
router.post('/appointments/:id/report', async (req, res, next) => {
  try {
    const appt = await loadOwnAppointment(req);
    if (!['CONFIRMED', 'COMPLETED'].includes(appt.status)) {
      throw new ApiError(409, 'Reports can only be written for confirmed or completed appointments', 'INVALID_STATUS');
    }
    const { content, fileUrl } = req.body || {};
    if (typeof content !== 'string' || !content.trim()) throw new ApiError(400, 'content is required', 'MISSING_CONTENT');
    if (!isSafeFileUrl(fileUrl)) throw new ApiError(400, 'Invalid file URL', 'INVALID_URL');
    const cleanUrl = fileUrl ? fileUrl.trim() : null;
    const report = await prisma.report.upsert({
      where: { appointmentId: appt.id },
      update: { content: content.trim(), fileUrl: cleanUrl },
      create: { appointmentId: appt.id, content: content.trim(), fileUrl: cleanUrl },
    });
    await audit(req.account?.id || null, 'REPORT_CREATED', { appointmentId: appt.id });
    res.status(201).json({ report });
  } catch (err) {
    next(err);
  }
});

/** Doctor creates a prescription linked to the appointment - flips the "Prescription Sent" badge. */
router.post('/appointments/:id/prescription', async (req, res, next) => {
  try {
    const appt = await loadOwnAppointment(req);
    if (!['CONFIRMED', 'COMPLETED'].includes(appt.status)) {
      throw new ApiError(409, 'Prescriptions can only be issued for confirmed or completed appointments', 'INVALID_STATUS');
    }
    const { medicines, notes, fileUrl } = req.body || {};
    if (!isSafeFileUrl(fileUrl)) throw new ApiError(400, 'Invalid file URL', 'INVALID_URL');
    const requiredFields = ['name', 'dosage', 'frequency', 'duration'];
    if (!Array.isArray(medicines) || !medicines.length || !medicines.every((medicine) =>
      requiredFields.every((field) => typeof medicine?.[field] === 'string' && medicine[field].trim())
    )) {
      throw new ApiError(400, 'Enter a name, dose, frequency and duration for every medication', 'INVALID_MEDICINES');
    }
    const entries = medicines.map((medicine) => Object.fromEntries(
      [...requiredFields, 'foodRelation', 'instructions'].map((field) => [
        field, typeof medicine[field] === 'string' ? medicine[field].trim() : '',
      ])
    ));
    const cleanNotes = typeof notes === 'string' && notes.trim() ? notes.trim() : null;
    const cleanUrl = fileUrl ? fileUrl.trim() : null;
    const prescription = await prisma.prescription.upsert({
      where: { appointmentId: appt.id },
      update: { medicines: entries, notes: cleanNotes, fileUrl: cleanUrl },
      create: { appointmentId: appt.id, medicines: entries, notes: cleanNotes, fileUrl: cleanUrl },
    });
    broadcastConsultationEvent(appt.id, 'consultation:prescription', { prescription });
    await audit(req.account?.id || null, 'PRESCRIPTION_CREATED', { appointmentId: appt.id });
    res.status(201).json({ prescription });
  } catch (err) {
    next(err);
  }
});

/** Doctor accepts appointment -> generates video room & meeting URL and posts confirmation to Message Box */
router.post('/appointments/:id/accept', async (req, res, next) => {
  try {
    const doctor = await currentDoctor(req);
    const appt = await prisma.appointment.findUnique({
      where: { id: req.params.id },
      include: DETAIL_INCLUDE,
    });
    if (!appt || appt.doctorId !== doctor.id) {
      throw new ApiError(404, 'Appointment not found for this doctor', 'NOT_FOUND');
    }

    const videoLink = appt.mode === 'VIDEO' ? consultationPath(appt.id) : appt.videoLink;

    const updated = await acceptAppointment(appt, videoLink, DETAIL_INCLUDE);

    // Post booking confirmation & video joining link into the in-app Message Box
    try {
      await ensureBookingConfirmationMessages({
        appointmentId: updated.id,
        doctorName: doctor.name,
        patientName: updated.patient?.name,
        start: updated.slot?.start,
        mode: updated.mode,
        meetingUrl: updated.videoLink,
      });
    } catch (msgErr) {
      console.error('[doctorPortal] Message Box confirmation failed:', msgErr.message);
    }

    broadcastSlotChange(doctor.id, updated.slot.start, { slotId: updated.slotId, status: 'BOOKED' });
    await audit(req.account.id, 'APPOINTMENT_ACCEPTED', { appointmentId: updated.id });

    res.json({ appointment: serialize(updated), ok: true });
  } catch (err) {
    next(err);
  }
});

/** Doctor rejects appointment -> releases slot back to available and refunds payment */
router.post('/appointments/:id/reject', async (req, res, next) => {
  try {
    const doctor = await currentDoctor(req);
    const appt = await prisma.appointment.findUnique({
      where: { id: req.params.id },
      include: DETAIL_INCLUDE,
    });
    if (!appt || appt.doctorId !== doctor.id) {
      throw new ApiError(404, 'Appointment not found for this doctor', 'NOT_FOUND');
    }

    if (appt.status !== 'CANCELLED') {
      await cancelAppointment(appt);
      endConsultationRoom(appt.id, { completed: false, message: 'This consultation was cancelled.' });
      broadcastSlotChange(doctor.id, appt.slot.start, { slotId: appt.slotId, status: 'AVAILABLE' });
      await audit(req.account.id, 'APPOINTMENT_REJECTED', { appointmentId: appt.id });
    }
    const refundStatus = await reconcileCancelledRefund(appt.id);
    res.json(cancellationResponse(refundStatus));
  } catch (err) {
    next(err);
  }
});

router.post('/appointments/:id/complete', async (req, res, next) => {
  try {
    const appt = await loadOwnAppointment(req);
    const updated = await changeAppointment(() => prisma.appointment.update({
      where: { id: appt.id, status: { in: ['CONFIRMED', 'COMPLETED'] } },
      data: { status: 'COMPLETED' },
      include: DETAIL_INCLUDE,
    }));
    endConsultationRoom(appt.id);
    if (appt.videoRoomName) {
      await videoService.endMeeting(appt.videoRoomName).catch(() => {});
    }
    await audit(req.account?.id || null, 'APPOINTMENT_COMPLETED', { appointmentId: appt.id });
    res.json({ appointment: serialize(updated) });
  } catch (err) {
    next(err);
  }
});

router.get('/appointments/:id/join', async (req, res, next) => {
  try {
    const appt = await loadOwnAppointment(req);
    await sendConsultationJoin(req, res, appt, 'DOCTOR');
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------
// Screen 3: Update Calendar
// ---------------------------------------------------------------------

/** "Your Blocked Days" table. */
router.get('/blocked-periods', async (req, res, next) => {
  try {
    const doctor = await currentDoctor(req);
    const periods = await prisma.blockedPeriod.findMany({ where: { doctorId: doctor.id }, orderBy: { startDate: 'asc' } });
    res.json({ blockedPeriods: periods });
  } catch (err) {
    next(err);
  }
});

/** "Block Full Days" tab. Prevents new bookings only - existing confirmed appointments are untouched. */
router.post('/blocked-periods', async (req, res, next) => {
  try {
    const doctor = await currentDoctor(req);
    const { startDate, endDate, mode } = req.body || {};
    if (!startDate || !endDate || !mode) throw new ApiError(400, 'startDate, endDate and mode are required', 'MISSING_FIELDS');
    if (!['VIDEO', 'IN_CLINIC', 'BOTH'].includes(mode)) throw new ApiError(400, 'Invalid mode', 'INVALID_MODE');

    const start = new Date(`${startDate}T00:00:00.000`);
    const end = new Date(`${endDate}T23:59:59.999`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
      throw new ApiError(400, 'Invalid date range', 'INVALID_RANGE');
    }

    const period = await prisma.blockedPeriod.create({
      data: { doctorId: doctor.id, startDate: start, endDate: end, mode },
    });
    await audit(req.account.id, 'DAYS_BLOCKED', { doctorId: doctor.id, startDate, endDate, mode });
    res.status(201).json({ blockedPeriod: period });
  } catch (err) {
    next(err);
  }
});

router.delete('/blocked-periods/:id', async (req, res, next) => {
  try {
    const doctor = await currentDoctor(req);
    const period = await prisma.blockedPeriod.findUnique({ where: { id: req.params.id } });
    if (!period || period.doctorId !== doctor.id) throw new ApiError(404, 'Blocked period not found', 'NOT_FOUND');
    await prisma.blockedPeriod.delete({ where: { id: period.id } });
    await audit(req.account.id, 'BLOCKED_PERIOD_REMOVED', { doctorId: doctor.id, blockedPeriodId: period.id });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

/** "Edit Slots by Date" tab: list a date's slots so individual ones can be toggled. */
router.get('/slots', async (req, res, next) => {
  try {
    const doctor = await currentDoctor(req);
    const { date } = req.query;
    if (!date) throw new ApiError(400, 'date is required', 'MISSING_DATE');
    const dayStart = new Date(`${date}T00:00:00.000+05:30`);
    const dayEnd = new Date(`${date}T23:59:59.999+05:30`);
    if (Number.isNaN(dayStart.getTime()) || Number.isNaN(dayEnd.getTime())) {
      throw new ApiError(400, 'Invalid date', 'INVALID_DATE');
    }
    const slots = await prisma.slot.findMany({
      where: { doctorId: doctor.id, start: { gte: dayStart, lte: dayEnd } },
      orderBy: { start: 'asc' },
    });
    res.json({ slots });
  } catch (err) {
    next(err);
  }
});

/** Add a new slot on a chosen date (fills gaps the standard template doesn't cover). */
router.post('/slots', async (req, res, next) => {
  try {
    const doctor = await currentDoctor(req);
    const { start, end, mode } = req.body || {};
    if (!start || !end || !mode) throw new ApiError(400, 'start, end and mode are required', 'MISSING_FIELDS');
    if (!['VIDEO', 'IN_CLINIC'].includes(mode)) throw new ApiError(400, 'Invalid mode', 'INVALID_MODE');
    const startDate = new Date(start);
    const endDate = new Date(end);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate <= startDate) {
      throw new ApiError(400, 'Slot end time must be after start time', 'INVALID_SLOT');
    }
    const existing = await prisma.slot.findFirst({
      where: { doctorId: doctor.id, start: startDate, mode },
    });
    if (existing) {
      throw new ApiError(409, 'A slot at this time and mode already exists', 'DUPLICATE_SLOT');
    }
    const slot = await prisma.slot.create({
      data: { doctorId: doctor.id, start: startDate, end: endDate, mode },
    });
    broadcastSlotChange(doctor.id, slot.start, { slotId: slot.id, status: slot.status });
    res.status(201).json({ slot });
  } catch (err) {
    next(err);
  }
});

/** Enable/disable one slot. Disabling an AVAILABLE slot cancels it; re-enabling flips it back. Booked/locked slots can't be toggled. */
router.patch('/slots/:id/toggle', async (req, res, next) => {
  try {
    const doctor = await currentDoctor(req);
    const slot = await prisma.slot.findUnique({ where: { id: req.params.id } });
    if (!slot || slot.doctorId !== doctor.id) throw new ApiError(404, 'Slot not found', 'NOT_FOUND');
    if (!['AVAILABLE', 'CANCELLED'].includes(slot.status)) {
      throw new ApiError(400, 'Only available or already-disabled slots can be toggled', 'SLOT_NOT_TOGGLEABLE');
    }
    const nextStatus = slot.status === 'AVAILABLE' ? 'CANCELLED' : 'AVAILABLE';
    const { count } = await prisma.slot.updateMany({
      where: { id: slot.id, doctorId: doctor.id, status: slot.status },
      data: { status: nextStatus },
    });
    if (!count) {
      throw new ApiError(409, 'Slot status changed while toggling. Please refresh and try again.', 'SLOT_STATUS_CHANGED');
    }
    const updated = await prisma.slot.findUnique({ where: { id: slot.id } });
    broadcastSlotChange(doctor.id, updated.start, { slotId: updated.id, status: updated.status });
    res.json({ slot: updated });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------
// Screen 4: Financial Statements
// ---------------------------------------------------------------------
function monthRange(year, month) {
  const y = parseInt(year, 10);
  const m = parseInt(month, 10); // 1-12
  if (!Number.isInteger(y) || y < 1970 || y > 2100 || !Number.isInteger(m) || m < 1 || m > 12) {
    throw new ApiError(400, 'Valid year and month (1-12) are required', 'INVALID_PERIOD');
  }
  const start = new Date(y, m - 1, 1);
  const end = new Date(y, m, 0, 23, 59, 59, 999);
  return { start, end };
}

/** Monthly List of Consults: Date | Patient | Service | Fee */
router.get('/finance/monthly', async (req, res, next) => {
  try {
    const doctor = await currentDoctor(req);
    const { year, month } = req.query;
    if (!year || !month) throw new ApiError(400, 'year and month are required', 'MISSING_FIELDS');
    const { start, end } = monthRange(year, month);

    const payments = await prisma.payment.findMany({
      where: {
        status: 'SUCCESS',
        appointment: {
          doctorId: doctor.id,
          status: { in: ['CONFIRMED', 'COMPLETED'] },
          slot: { start: { gte: start, lte: end } },
        },
      },
      include: { appointment: { include: { patient: true, slot: true } } },
      orderBy: { appointment: { slot: { start: 'asc' } } },
    });

    const rows = payments.map((p) => ({
      date: p.appointment.slot.start,
      patient: p.appointment.patient.name,
      service: p.appointment.mode === 'VIDEO' ? 'Video consultation' : 'In-clinic consultation',
      fee: p.amount,
    }));
    res.json({ consults: rows });
  } catch (err) {
    next(err);
  }
});

/** Summary of Payments: total earnings over the selected period. */
router.get('/finance/summary', async (req, res, next) => {
  try {
    const doctor = await currentDoctor(req);
    const { year, month } = req.query;
    if (!year || !month) throw new ApiError(400, 'year and month are required', 'MISSING_FIELDS');
    const { start, end } = monthRange(year, month);

    const payments = await prisma.payment.findMany({
      where: {
        status: 'SUCCESS',
        appointment: {
          doctorId: doctor.id,
          status: { in: ['CONFIRMED', 'COMPLETED'] },
          slot: { start: { gte: start, lte: end } },
        },
      },
    });
    const totalEarnings = payments.reduce((sum, p) => sum + Number(p.amount), 0);
    res.json({ totalEarnings, consultCount: payments.length, period: { year, month } });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------
// Screen 5: Your Patients
// ---------------------------------------------------------------------
router.get('/patients', async (req, res, next) => {
  try {
    const doctor = await currentDoctor(req);
    const appts = await prisma.appointment.findMany({
      where: { doctorId: doctor.id, status: { in: ['CONFIRMED', 'COMPLETED'] } },
      include: { patient: true },
      distinct: ['patientId'],
      orderBy: { createdAt: 'desc' },
    });
    const patients = appts.map((a) => ({
      id: a.patient.id,
      name: a.patient.name,
      age: computeAge(a.patient.dob),
      gender: a.patient.gender,
    }));
    res.json({ patients });
  } catch (err) {
    next(err);
  }
});

/** Patient detail, scoped strictly to this doctor's own history with them. */
router.get('/patients/:id', async (req, res, next) => {
  try {
    const doctor = await currentDoctor(req);
    const patient = await prisma.patient.findUnique({ where: { id: req.params.id } });
    if (!patient) throw new ApiError(404, 'Patient not found', 'NOT_FOUND');

    const appts = await prisma.appointment.findMany({
      where: { doctorId: doctor.id, patientId: patient.id, status: { in: ['CONFIRMED', 'COMPLETED', 'NO_SHOW'] } },
      include: DETAIL_INCLUDE,
      orderBy: { slot: { start: 'desc' } },
    });
    if (appts.length === 0) throw new ApiError(403, 'This patient has no history with you', 'FORBIDDEN');

    await audit(req.account.id, 'RECORD_ACCESSED', { patientId: patient.id, byDoctorId: doctor.id });

    res.json({
      patient: { id: patient.id, name: patient.name, age: computeAge(patient.dob), gender: patient.gender, email: patient.email, mobile: patient.mobile, city: patient.city, state: patient.state },
      appointments: appts.map(serialize),
      documents: appts.flatMap((a) =>
        a.documents.map((doc) => ({
          ...doc,
          fileUrl: protectedFileUrl(doc.fileUrl),
          visitDate: a.slot?.start || a.createdAt,
          visitMode: a.mode,
        }))
      ),
      prescriptions: appts.filter((a) => a.prescription).map((a) => ({ appointmentId: a.id, date: a.slot.start, ...a.prescription })),
      reports: appts.filter((a) => a.report).map((a) => ({ appointmentId: a.id, date: a.slot.start, ...a.report })),
    });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------
// Screen 7: Ask Gen AI
// ---------------------------------------------------------------------
router.post('/ask-ai', async (req, res, next) => {
  try {
    if (!req.account) throw new ApiError(401, 'Authentication required', 'UNAUTHENTICATED');
    if (req.account.role !== 'DOCTOR') throw new ApiError(403, 'Doctor access required', 'FORBIDDEN');
    await currentDoctor(req);
    const { question } = req.body || {};
    if (typeof question !== 'string' || !question.trim()) throw new ApiError(400, 'question is required', 'MISSING_QUESTION');
    const answer = await askGenAi(question.trim());
    await audit(req.account.id, 'GEN_AI_QUERY', { questionLength: question.length });
    res.json({ answer });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
