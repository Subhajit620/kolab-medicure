const express = require('express');
const multer = require('multer');
const prisma = require('../db/prisma');
const env = require('../config/env');
const { requireAuth, requireRole } = require('../middleware/auth');
const { requireActivePatient } = require('../middleware/activePatient');
const { evaluatePromo } = require('../utils/promo');
const { createOrder, fetchPayment, isMockOrder, verifyPaymentSignature } = require('../integrations/payment');
const { uploadFile, protectedFileUrl } = require('../integrations/storage');
const { formatMeetingUrl, sendAppointmentConfirmation, sendDoctorAppointmentNotification } = require('../integrations/whatsapp');
const { ensureBookingConfirmationMessages } = require('../utils/appointmentMessages');
const { broadcastSlotChange, broadcastConsultationEvent, endConsultationRoom } = require('../realtime/io');
const { audit } = require('../utils/audit');
const { ApiError } = require('../utils/errors');
const { reconcileCancelledRefund, cancellationResponse } = require('../utils/cancelledAppointmentRefund');
const { acceptAppointment, cancelAppointment, changeAppointment } = require('../utils/appointmentTransitions');
const { computeAge } = require('../utils/age');
const {
  consultationRole,
  consultationPath,
  consultationWindow,
  consultationIceServers,
  ensureConsultationPolicyAccepted,
} = require('../utils/consultationAccess');
const { readPatientVitals } = require('../utils/patientVitals');
const {
  ensureInPatientLibrary,
  shareReportToVisit,
  unshareAppointmentDocument,
} = require('../utils/reportLibrary');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: env.rules.maxUploadBytes } });

const DETAIL_INCLUDE = {
  doctor: { include: { speciality: true } },
  slot: true,
  patient: true,
  payment: { include: { promo: true } },
  documents: true,
  report: true,
  prescription: true,
};

async function loadOwnedAppointment(id, account) {
  const appt = await prisma.appointment.findUnique({ where: { id }, include: DETAIL_INCLUDE });
  if (!appt) throw new ApiError(404, 'Appointment not found', 'NOT_FOUND');
  if (account?.role === 'PATIENT' && appt.patient.accountId !== account.id) {
    throw new ApiError(403, 'Not your appointment', 'FORBIDDEN');
  }
  if (account?.role === 'DOCTOR' && appt.doctor.accountId !== account.id) {
    throw new ApiError(403, 'Not your appointment', 'FORBIDDEN');
  }
  return appt;
}

async function loadConsultationParticipant(req) {
  const appointment = await loadOwnedAppointment(req.params.id, req.account);
  const role = consultationRole(req.account, appointment);
  if (!role) throw new ApiError(403, 'Not an appointment participant', 'FORBIDDEN');
  return { appointment, role };
}

function serialize(appt) {
  return {
    id: appt.id,
    mode: appt.mode,
    status: appt.status,
    isFollowUp: appt.isFollowUp,
    symptoms: appt.symptoms,
    category: appt.category,
    videoLink: appt.mode === 'VIDEO' ? consultationPath(appt.id) : appt.videoLink,
    createdAt: appt.createdAt,
    patient: appt.patient && {
      id: appt.patient.id,
      name: appt.patient.name,
      age: computeAge(appt.patient.dob),
      gender: appt.patient.gender,
      mobile: appt.patient.mobile,
      city: appt.patient.city,
      state: appt.patient.state,
    },
    doctor: appt.doctor && {
      id: appt.doctor.id,
      name: appt.doctor.name,
      speciality: appt.doctor.speciality?.name,
      fee: appt.doctor.fee,
      registrationNo: appt.doctor.registrationNo,
      experienceYrs: appt.doctor.experienceYrs,
    },
    slot: appt.slot && { id: appt.slot.id, start: appt.slot.start, end: appt.slot.end },
    payment: appt.payment && {
      status: appt.payment.status,
      refundRetryable: appt.status === 'CANCELLED' && appt.payment.status === 'SUCCESS' &&
        appt.payment.gateway === 'razorpay' && Boolean(appt.payment.gatewayPaymentId) && Number(appt.payment.amount) > 0,
      amount: appt.payment.amount,
      originalAmount: appt.payment.originalAmount,
      promoCode: appt.payment.promo?.code || null,
    },
    documents: appt.documents?.map((doc) => ({ ...doc, fileUrl: protectedFileUrl(doc.fileUrl) })),
    report: appt.report,
    prescription: appt.prescription,
  };
}

// ---------------------------------------------------------------------
// Promo preview (Book Appointment step 3) - no side effects.
// ---------------------------------------------------------------------
router.get('/promo/preview', requireAuth, requireRole('PATIENT'), async (req, res, next) => {
  try {
    const { code, doctorId, mode } = req.query;
    if (mode !== undefined && !['VIDEO', 'IN_CLINIC'].includes(String(mode))) {
      throw new ApiError(400, 'Invalid mode', 'INVALID_MODE');
    }
    const doctor = await prisma.doctor.findUnique({ where: { id: String(doctorId || '') } });
    if (!doctor || !doctor.active) throw new ApiError(400, 'doctorId is required and must be valid', 'INVALID_DOCTOR');
    const baseFee = mode === 'IN_CLINIC' ? doctor.clinicFee : doctor.fee;
    const evaluation = await evaluatePromo(typeof code === 'string' ? code : '', baseFee);
    res.json({ fee: baseFee, ...evaluation, promo: undefined });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------
// Book Appointment (final step): locks the slot, creates the appointment
// in PENDING_PAYMENT, and opens a payment order - all atomically. This is
// the one place the "no double-booking" rule is enforced.
// ---------------------------------------------------------------------
router.post('/book', requireAuth, requireRole('PATIENT'), requireActivePatient, async (req, res, next) => {
  try {
    const { doctorId, slotId, mode, symptoms, category, promoCode } = req.body || {};
    if (typeof doctorId !== 'string' || !doctorId || typeof slotId !== 'string' || !slotId || !mode) {
      throw new ApiError(400, 'doctorId, slotId and mode are required', 'MISSING_FIELDS');
    }
    if (!['VIDEO', 'IN_CLINIC'].includes(mode)) throw new ApiError(400, 'Invalid mode', 'INVALID_MODE');
    if (promoCode !== undefined && promoCode !== null && typeof promoCode !== 'string') {
      throw new ApiError(400, 'Invalid promo code', 'PROMO_INVALID');
    }

    const doctor = await prisma.doctor.findUnique({ where: { id: doctorId } });
    if (!doctor) throw new ApiError(404, 'Doctor not found', 'DOCTOR_NOT_FOUND');
    if (!doctor.active) throw new ApiError(400, 'This doctor is currently unavailable for bookings', 'DOCTOR_INACTIVE');

    const slot = await prisma.slot.findUnique({ where: { id: slotId } });
    if (!slot || slot.doctorId !== doctorId) throw new ApiError(404, 'Slot not found for this doctor', 'SLOT_NOT_FOUND');
    if (slot.mode !== mode) throw new ApiError(400, 'Slot mode does not match requested mode', 'MODE_MISMATCH');
    if (new Date(slot.start).getTime() <= Date.now()) throw new ApiError(400, 'Slot is in the past', 'SLOT_PAST');

    const blocked = await prisma.blockedPeriod.findFirst({
      where: {
        doctorId,
        startDate: { lte: slot.start },
        endDate: { gte: slot.start },
        OR: [{ mode: 'BOTH' }, { mode }],
      },
    });
    if (blocked) throw new ApiError(409, 'This doctor is unavailable on the selected date. Please pick another.', 'DATE_BLOCKED');

    const baseFee = Number(mode === 'VIDEO' ? doctor.fee : doctor.clinicFee);
    if (!Number.isFinite(baseFee) || baseFee < 0) {
      throw new ApiError(400, 'The appointment fee is unavailable', 'INVALID_FEE');
    }
    const evaluation = await evaluatePromo(promoCode, baseFee);
    if (promoCode && String(promoCode).trim() && evaluation.state !== 'valid') {
      throw new ApiError(400, 'Promo code is ' + evaluation.state, 'PROMO_' + evaluation.state.toUpperCase());
    }

    const priorVisit = await prisma.appointment.findFirst({
      where: { patientId: req.activePatient.id, doctorId, status: { not: 'CANCELLED' } },
    });
    const amountInPaise = Math.round(Number(evaluation.finalAmount) * 100);
    const now = new Date();
    const lockExpiresAt = new Date(Math.min(now.getTime() + env.rules.slotLockMinutes * 60_000, +slot.start));
    const appointment = await prisma.$transaction(async (tx) => {
      const { count } = await tx.slot.updateMany({
        where: { id: slotId, status: 'AVAILABLE', start: { gt: now } },
        data: { status: 'LOCKED', lockedAt: now, lockExpiresAt },
      });
      if (!count) throw new ApiError(409, 'This slot is no longer available', 'SLOT_UNAVAILABLE');
      return tx.appointment.create({
        data: {
          patientId: req.activePatient.id,
          doctorId,
          slotId,
          mode,
          symptoms: typeof symptoms === 'string' && symptoms.trim() ? symptoms.trim() : null,
          category: typeof category === 'string' && category.trim() ? category.trim() : null,
          isFollowUp: !!priorVisit,
          payment: {
            create: {
              originalAmount: baseFee,
              amount: amountInPaise / 100,
              promoId: evaluation.promo?.id || null,
              gateway: amountInPaise > 0 ? 'razorpay' : 'complimentary',
              status: 'CREATED',
            },
          },
        },
        include: { payment: { include: { promo: true } }, slot: true, patient: true },
      });
    });

    let order;
    try {
      if (amountInPaise > 0) {
        order = await createOrder({ amountInPaise, receipt: appointment.id, notes: { appointmentId: appointment.id } });
        if (!order.id || Number(order.amount) !== amountInPaise || order.currency !== 'INR') {
          throw new ApiError(502, 'The payment provider returned an invalid order', 'INVALID_ORDER');
        }
        const { count } = await prisma.payment.updateMany({
          where: {
            appointmentId: appointment.id,
            status: 'CREATED',
            appointment: { status: 'PENDING_PAYMENT' },
          },
          data: { gatewayOrderId: order.id },
        });
        if (!count) throw new ApiError(409, 'This reservation has expired', 'RESERVATION_EXPIRED');
      } else {
        await confirmAppointment(appointment, null);
      }
    } catch (error) {
      await failAppointment(appointment);
      throw error;
    }

    if (order) broadcastSlotChange(doctorId, slot.start, { slotId, status: 'LOCKED' });
    await audit(req.account.id, 'APPOINTMENT_BOOKING_STARTED', { appointmentId: appointment.id });

    res.status(201).json({
      appointmentId: appointment.id,
      status: order ? 'PENDING_PAYMENT' : 'CONFIRMED',
      slotLockExpiresAt: lockExpiresAt,
      fee: baseFee,
      discountAmount: evaluation.discountAmount,
      amountDue: amountInPaise / 100,
      paymentRequired: Boolean(order),
      ...(order && { order: { id: order.id, amount: order.amount, currency: order.currency, keyId: order.keyId, mocked: Boolean(order.mocked) } }),
    });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------
// Confirm payment (client-side checkout callback). Appointment is only
// ever CONFIRMED here, after a verified successful payment.
// ---------------------------------------------------------------------
router.post('/:id/confirm-payment', requireAuth, requireRole('PATIENT'), async (req, res, next) => {
  try {
    const { gatewayPaymentId, gatewayOrderId, signature, mockOutcome } = req.body || {};
    const appt = await loadOwnedAppointment(req.params.id, req.account);
    const orderId = appt.payment?.gatewayOrderId;
    if (!orderId || gatewayOrderId !== orderId || typeof gatewayPaymentId !== 'string' || !gatewayPaymentId.trim()) {
      throw new ApiError(400, 'Checkout does not match this appointment', 'ORDER_MISMATCH');
    }

    const mock = isMockOrder(orderId);
    if (mock && mockOutcome === 'failure') {
      await failAppointment(appt);
      throw new ApiError(400, 'Payment failed', 'PAYMENT_FAILED');
    }

    if (!verifyPaymentSignature({ orderId, paymentId: gatewayPaymentId, signature, mockOutcome })) {
      throw new ApiError(400, 'Payment verification failed', 'PAYMENT_INVALID');
    }

    if (!mock) {
      const payment = await fetchPayment(gatewayPaymentId);
      if (payment.id !== gatewayPaymentId || !paymentMatchesOrder(appt.payment, payment)) {
        throw new ApiError(400, 'Payment details do not match this appointment', 'PAYMENT_MISMATCH');
      }
      if (payment.status === 'failed') {
        await failAppointment(appt);
        throw new ApiError(400, 'Payment failed', 'PAYMENT_FAILED');
      }
      if (payment.status === 'refunded' && appt.status === 'CANCELLED') {
        return res.json({ status: appt.status, appointment: serialize(appt), refundStatus: 'processed' });
      }
      if (payment.status !== 'captured') {
        return res.status(202).json({ status: 'PENDING_PAYMENT' });
      }
    }

    const result = await recordCapturedPayment(appt, gatewayPaymentId);
    const statusCode = result.refundStatus === 'failed' ? 503 : 200;
    res.status(statusCode).json({
      status: result.appointment.status,
      appointment: serialize(result.appointment),
      ...(result.refundStatus && { refundStatus: result.refundStatus }),
    });
  } catch (err) {
    next(err);
  }
});

async function confirmAppointment(appt, gatewayPaymentId) {
  const videoLink = appt.mode === 'VIDEO' ? consultationPath(appt.id) : appt.videoLink;
  const finalAppt = await changeAppointment(() => prisma.$transaction(async (tx) => {
    if (appt.payment?.promoId) {
      const promo = await tx.promoCode.findUnique({ where: { id: appt.payment.promoId } });
      if (!promo || !promo.active || new Date(promo.expiry).getTime() < Date.now()) {
        throw new ApiError(409, 'Promo code is no longer valid', 'PROMO_EXPIRED');
      }
      const promoUpdate = await tx.promoCode.updateMany({
        where: {
          id: promo.id,
          active: true,
          ...(promo.maxUses !== null ? { usedCount: { lt: promo.maxUses } } : {}),
        },
        data: { usedCount: { increment: 1 } },
      });
      if (!promoUpdate.count) {
        throw new ApiError(409, 'Promo code usage limit reached', 'PROMO_EXPIRED');
      }
    }
    await tx.appointment.update({
      where: { id: appt.id, status: 'PENDING_PAYMENT' },
      data: { status: 'CONFIRMED', videoLink },
    });
    await tx.slot.update({
      where: { id: appt.slotId, status: 'LOCKED', lockExpiresAt: appt.slot.lockExpiresAt },
      data: { status: 'BOOKED', lockedAt: null, lockExpiresAt: null },
    });
    await tx.payment.update({
      where: { appointmentId: appt.id, status: 'CREATED' },
      data: { status: 'SUCCESS', gatewayPaymentId },
    });
    return tx.appointment.findUniqueOrThrow({ where: { id: appt.id }, include: DETAIL_INCLUDE });
  }));

  try {
    await ensureBookingConfirmationMessages({
      appointmentId: finalAppt.id,
      doctorName: finalAppt.doctor?.name,
      patientName: finalAppt.patient?.name,
      start: finalAppt.slot?.start,
      mode: finalAppt.mode,
      meetingUrl: finalAppt.videoLink,
    });
  } catch (msgErr) {
    console.warn('[MessageBox] Could not insert confirmation message:', msgErr.message);
  }

  try {
    // 1. Send confirmation to Patient
    const patientAccount = await prisma.account.findUnique({ where: { id: finalAppt.patient?.accountId } });
    const patientMobile = finalAppt.patient?.mobile || patientAccount?.mobile;
    if (patientMobile) {
      await sendAppointmentConfirmation(patientMobile, {
        appointmentId: finalAppt.id,
        doctorName: finalAppt.doctor?.name,
        start: finalAppt.slot?.start,
        mode: finalAppt.mode,
        patientName: finalAppt.patient?.name,
        meetingUrl: finalAppt.videoLink,
      });
    }

    // 2. Send notification to Doctor
    if (finalAppt.doctor?.accountId) {
      const doctorAccount = await prisma.account.findUnique({ where: { id: finalAppt.doctor.accountId } });
      if (doctorAccount?.mobile) {
        await sendDoctorAppointmentNotification(doctorAccount.mobile, {
          appointmentId: finalAppt.id,
          doctorName: finalAppt.doctor?.name,
          patientName: finalAppt.patient?.name,
          start: finalAppt.slot?.start,
          mode: finalAppt.mode,
          meetingUrl: finalAppt.videoLink,
        });
      }
    }
  } catch (err) {
    console.warn('[WhatsApp] Could not send appointment confirmations:', err.message);
  }

  try {
    await audit(finalAppt.patient?.accountId || null, 'APPOINTMENT_CONFIRMED', { appointmentId: finalAppt.id });
  } catch (auditErr) {
    console.warn('[Audit] Confirmation audit error:', auditErr.message);
  }

  if (finalAppt.doctorId && finalAppt.slot?.start) {
    try {
      broadcastSlotChange(finalAppt.doctorId, finalAppt.slot.start, { slotId: finalAppt.slotId, status: 'BOOKED' });
    } catch (sockErr) {
      console.warn('[Socket] broadcastSlotChange error:', sockErr.message);
    }
  }

  return finalAppt;
}

function paymentMatchesOrder(stored, received) {
  return Boolean(stored?.gatewayOrderId && received.order_id === stored.gatewayOrderId &&
    received.currency === 'INR' && received.amount === Math.round(Number(stored.amount) * 100));
}

async function recordCapturedPayment(appointment, paymentId) {
  if (appointment.status === 'PENDING_PAYMENT') {
    try {
      return { appointment: await confirmAppointment(appointment, paymentId) };
    } catch (error) {
      if (error.code !== 'APPOINTMENT_STATUS_CHANGED') throw error;
      appointment = await prisma.appointment.findUniqueOrThrow({
        where: { id: appointment.id }, include: DETAIL_INCLUDE,
      });
    }
  }

  if (appointment.status === 'CANCELLED') {
    await prisma.payment.updateMany({
      where: { appointmentId: appointment.id, status: { in: ['CREATED', 'FAILED'] } },
      data: { status: 'SUCCESS', gatewayPaymentId: paymentId },
    });
    const refundStatus = await reconcileCancelledRefund(appointment.id);
    const refreshed = await prisma.appointment.findUniqueOrThrow({
      where: { id: appointment.id }, include: DETAIL_INCLUDE,
    });
    return { appointment: refreshed, refundStatus };
  }

  if (appointment.payment?.gatewayPaymentId === paymentId && appointment.payment.status === 'SUCCESS') {
    return { appointment };
  }
  throw new ApiError(409, 'This appointment cannot accept the payment', 'PAYMENT_CONFLICT');
}

async function failAppointment(appt, { expiredBefore } = {}) {
  try {
    const released = await prisma.$transaction(async (tx) => {
      const appointment = await tx.appointment.updateMany({
        where: { id: appt.id, status: 'PENDING_PAYMENT' },
        data: { status: 'CANCELLED' },
      });
      if (!appointment.count) return false;
      const slot = await tx.slot.updateMany({
        where: {
          id: appt.slotId,
          status: 'LOCKED',
          lockExpiresAt: expiredBefore ? { equals: appt.slot.lockExpiresAt, lt: expiredBefore } : appt.slot.lockExpiresAt,
        },
        data: { status: 'AVAILABLE', lockedAt: null, lockExpiresAt: null },
      });
      if (!slot.count) throw new ApiError(409, 'The slot lock changed', 'SLOT_LOCK_CHANGED');
      await tx.payment.updateMany({ where: { appointmentId: appt.id, status: 'CREATED' }, data: { status: 'FAILED' } });
      return true;
    });
    if (!released) return false;
  } catch (error) {
    if (error.code === 'SLOT_LOCK_CHANGED') return false;
    throw error;
  }
  broadcastSlotChange(appt.doctorId, appt.slot.start, { slotId: appt.slotId, status: 'AVAILABLE' });
  await audit(appt.patient?.accountId || null, expiredBefore ? 'SLOT_LOCK_EXPIRED' : 'PAYMENT_FAILED', {
    appointmentId: appt.id, slotId: appt.slotId,
  });
  return true;
}

// ---------------------------------------------------------------------
// My Booked Appointments
// ---------------------------------------------------------------------
router.get('/mine', requireAuth, requireRole('PATIENT'), async (req, res, next) => {
  try {
    const { scope, patientId } = req.query; // 'upcoming' | 'past' | 'today' | undefined (all)
    const now = new Date();
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);
    const endOfToday = new Date(now);
    endOfToday.setHours(23, 59, 59, 999);

    // Build patient filter: default to the account's activePatientId so switching family members scopes appointments cleanly.
    // Pass patientId=all to fetch across every family member on the account.
    const targetPatientId =
      patientId === 'all'
        ? null
        : patientId
        ? String(patientId)
        : req.account.activePatientId || null;
    const patientFilter = targetPatientId
      ? { patientId: targetPatientId, patient: { accountId: req.account.id } }
      : { patient: { accountId: req.account.id } };

    let timeAndStatusFilter = {};
    if (scope === 'upcoming') {
      // Upcoming or active ongoing appointments: CONFIRMED or PENDING, not cancelled/completed, starting or ongoing today or in future
      timeAndStatusFilter = {
        status: { in: ['CONFIRMED'] },
        OR: [
          { slot: { start: { gte: new Date(now.getTime() - 2 * 60 * 60 * 1000) } } },
          { slot: { end: { gte: now } } },
        ],
      };
    } else if (scope === 'today') {
      timeAndStatusFilter = {
        status: { not: 'PENDING_PAYMENT' },
        slot: { start: { gte: startOfToday, lte: endOfToday } },
      };
    } else if (scope === 'past') {
      timeAndStatusFilter = {
        status: { not: 'PENDING_PAYMENT' },
        OR: [
          { status: { in: ['COMPLETED', 'CANCELLED', 'NO_SHOW'] } },
          { slot: { start: { lt: new Date(now.getTime() - 2 * 60 * 60 * 1000) } } },
        ],
      };
    } else {
      timeAndStatusFilter = {
        status: { not: 'PENDING_PAYMENT' },
      };
    }

    const appts = await prisma.appointment.findMany({
      where: {
        ...patientFilter,
        ...timeAndStatusFilter,
      },
      include: DETAIL_INCLUDE,
      orderBy: { slot: { start: scope === 'past' ? 'desc' : 'asc' } },
    });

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

router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const appt = await loadOwnedAppointment(req.params.id, req.account);
    await audit(req.account.id, 'RECORD_ACCESSED', { appointmentId: appt.id });
    res.set('Cache-Control', 'private, no-store');
    res.json({ appointment: serialize(appt) });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------
// Upload documents (<4MB each), scoped to the active patient's appointment.
// ---------------------------------------------------------------------
router.post(
  '/:id/documents',
  requireAuth,
  requireRole('PATIENT'),
  requireActivePatient,
  upload.single('file'),
  async (req, res, next) => {
    try {
      if (!req.file) throw new ApiError(400, 'file is required', 'MISSING_FILE');
      const appt = await prisma.appointment.findUnique({ where: { id: req.params.id } });
      if (!appt || appt.patientId !== req.activePatient.id) {
        throw new ApiError(403, 'Documents can only be attached to the active patient’s own appointment', 'FORBIDDEN');
      }
      if (['CANCELLED', 'PENDING_PAYMENT'].includes(appt.status)) {
        throw new ApiError(400, 'Documents can only be attached to confirmed or completed appointments', 'INVALID_APPOINTMENT_STATUS');
      }
      const { url } = await uploadFile({
        buffer: req.file.buffer,
        originalName: req.file.originalname,
        mimeType: req.file.mimetype,
      });
      const doc = await prisma.document.create({
        data: {
          appointmentId: appt.id,
          fileUrl: url,
          fileName: req.file.originalname,
          sizeBytes: req.file.size,
        },
      });
      await ensureInPatientLibrary(appt.patientId, {
        fileUrl: url,
        fileName: req.file.originalname,
        sizeBytes: req.file.size,
        uploadedAt: doc.uploadedAt,
        category: req.body?.category || 'Visit Attachment',
        title: req.body?.title || req.file.originalname,
      }).catch(() => {});
      await audit(req.account.id, 'DOCUMENT_UPLOADED', { appointmentId: appt.id, documentId: doc.id });
      res.status(201).json({ document: { ...doc, fileUrl: protectedFileUrl(doc.fileUrl) } });
    } catch (err) {
      next(err);
    }
  }
);

// Share one or more existing reports from the active patient's library to this visit
router.post(
  '/:id/documents/share',
  requireAuth,
  requireRole('PATIENT'),
  requireActivePatient,
  async (req, res, next) => {
    try {
      const appt = await prisma.appointment.findUnique({ where: { id: req.params.id } });
      if (!appt || appt.patientId !== req.activePatient.id) {
        throw new ApiError(403, 'Reports can only be shared with the active patient’s own appointment', 'FORBIDDEN');
      }
      if (['CANCELLED', 'PENDING_PAYMENT'].includes(appt.status)) {
        throw new ApiError(400, 'Reports can only be shared with confirmed or completed appointments', 'INVALID_APPOINTMENT_STATUS');
      }

      const rawIds = Array.isArray(req.body?.reportIds)
        ? req.body.reportIds
        : req.body?.reportId
        ? [req.body.reportId]
        : [];
      const reportIds = [...new Set(rawIds.filter((id) => typeof id === 'string' && id.trim()).map((id) => id.trim()))];
      if (!reportIds.length) {
        throw new ApiError(400, 'reportId or reportIds is required', 'MISSING_REPORT');
      }

      const documents = [];
      for (const reportId of reportIds) {
        // eslint-disable-next-line no-await-in-loop
        const { document } = await shareReportToVisit({
          accountId: req.account.id,
          reportId,
          appointmentId: appt.id,
        });
        if (document) documents.push(document);
      }

      await audit(req.account.id, 'LIBRARY_REPORTS_SHARED_TO_VISIT', {
        appointmentId: appt.id,
        patientId: appt.patientId,
        reportIds,
      });

      res.status(201).json({ documents, document: documents[0] || null });
    } catch (err) {
      next(err);
    }
  }
);

// Unshare a report from this visit without deleting it from the patient's report library
router.delete(
  '/:id/documents/:docId',
  requireAuth,
  requireRole('PATIENT'),
  requireActivePatient,
  async (req, res, next) => {
    try {
      const result = await unshareAppointmentDocument({
        accountId: req.account.id,
        activePatientId: req.activePatient.id,
        appointmentId: req.params.id,
        documentId: req.params.docId,
      });
      await audit(req.account.id, 'DOCUMENT_UNSHARED_FROM_VISIT', {
        appointmentId: req.params.id,
        documentId: req.params.docId,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

// ---------------------------------------------------------------------
// Accept / Reject appointment (doctor actions)
// ---------------------------------------------------------------------
router.patch('/:id/accept', requireAuth, requireRole('DOCTOR'), async (req, res, next) => {
  try {
    const appt = await prisma.appointment.findUnique({
      where: { id: req.params.id },
      include: DETAIL_INCLUDE,
    });
    if (!appt || appt.doctor?.accountId !== req.account.id) {
      throw new ApiError(404, 'Appointment not found for this doctor', 'NOT_FOUND');
    }

    const videoLink = appt.mode === 'VIDEO' ? consultationPath(appt.id) : appt.videoLink;

    const updated = await acceptAppointment(appt, videoLink, DETAIL_INCLUDE);

    try {
      await ensureBookingConfirmationMessages({
        appointmentId: updated.id,
        doctorName: updated.doctor?.name,
        patientName: updated.patient?.name,
        start: updated.slot?.start,
        mode: updated.mode,
        meetingUrl: updated.videoLink,
      });
    } catch (msgErr) {
      console.error('[appointments] Message Box confirmation error:', msgErr.message);
    }

    try {
      const account = await prisma.account.findUnique({ where: { id: updated.patient?.accountId } });
      const patientMobile = updated.patient?.mobile || account?.mobile;
      if (patientMobile) {
        await sendAppointmentConfirmation(patientMobile, {
          appointmentId: updated.id,
          patientName: updated.patient?.name,
          doctorName: updated.doctor?.name,
          start: updated.slot?.start,
          mode: updated.mode,
          meetingUrl: updated.videoLink,
        });
      }
    } catch (notifErr) {
      console.error('[appointments] WhatsApp confirmation error:', notifErr.message);
    }

    broadcastSlotChange(updated.doctorId, updated.slot.start, { slotId: updated.slotId, status: 'BOOKED' });
    await audit(req.account.id, 'APPOINTMENT_ACCEPTED', { appointmentId: updated.id });

    res.json({ appointment: serialize(updated), ok: true });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/reject', requireAuth, requireRole('DOCTOR'), async (req, res, next) => {
  try {
    const appt = await prisma.appointment.findUnique({
      where: { id: req.params.id },
      include: DETAIL_INCLUDE,
    });
    if (!appt || appt.doctor?.accountId !== req.account.id) {
      throw new ApiError(404, 'Appointment not found for this doctor', 'NOT_FOUND');
    }

    if (appt.status !== 'CANCELLED') {
      await cancelAppointment(appt);
      endConsultationRoom(appt.id, { completed: false, message: 'This consultation was cancelled.' });
      broadcastSlotChange(appt.doctorId, appt.slot.start, { slotId: appt.slotId, status: 'AVAILABLE' });
      await audit(req.account.id, 'APPOINTMENT_REJECTED', { appointmentId: appt.id });
    }
    const refundStatus = await reconcileCancelledRefund(appt.id);
    res.json(cancellationResponse(refundStatus));
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------
// Join Call - pre-call window validation & instant room connectivity
// ---------------------------------------------------------------------
async function sendConsultationJoin(req, res, appointment, role) {
  ensureConsultationPolicyAccepted(req.account);
  const window = consultationWindow(appointment);
  res.set('Cache-Control', 'no-store');
  if (window.ready) {
    await audit(req.account.id, 'VIDEO_CALL_JOINED', { appointmentId: appointment.id, role });
  }
  res.json({
    ...window,
    videoLink: consultationPath(appointment.id),
    appointment: serialize(appointment),
    role,
    ...(window.ready && { iceServers: consultationIceServers(req.account.id, window.closesAt) }),
  });
}

router.get('/:id/join', requireAuth, async (req, res, next) => {
  try {
    const { appointment: appt, role } = await loadConsultationParticipant(req);
    await sendConsultationJoin(req, res, appt, role);
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------
// Message Box - patient/doctor chat scoped to an appointment.
// ---------------------------------------------------------------------
router.get('/:id/vitals', requireAuth, async (req, res, next) => {
  try {
    const { appointment } = await loadConsultationParticipant(req);
    if (!consultationWindow(appointment).ready) {
      throw new ApiError(403, 'Vitals are only available during the consultation window', 'CONSULTATION_CLOSED');
    }
    const { snapshot } = await readPatientVitals(appointment.patientId);
    res.set('Cache-Control', 'private, no-store').json({ snapshot });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/messages', requireAuth, async (req, res, next) => {
  try {
    const { appointment: appt, role } = await loadConsultationParticipant(req);
    res.set('Cache-Control', 'private, no-store');

    // Ensure confirmed appointments always have the booking confirmation + video link message in the Message Box
    if (appt.status === 'CONFIRMED' && appt.slot?.start) {
      await ensureBookingConfirmationMessages({
        appointmentId: appt.id,
        doctorName: appt.doctor?.name,
        patientName: appt.patient?.name,
        start: appt.slot.start,
        mode: appt.mode,
        meetingUrl: appt.videoLink,
      }).catch(() => {});
    }

    const excludedSystemSender = role === 'PATIENT' ? 'SYSTEM_DOCTOR' : 'SYSTEM_PATIENT';
    const messages = await prisma.message.findMany({
      where: {
        appointmentId: appt.id,
        senderId: { not: excludedSystemSender },
      },
      orderBy: { createdAt: 'asc' },
    });
    res.json({
      messages: messages.map((message) => {
        const systemMessage = ['SYSTEM_PATIENT', 'SYSTEM_DOCTOR'].includes(message.senderId);
        const body = systemMessage && appt.mode === 'VIDEO'
          ? message.body.replace(/((?:Video Joining Link|Join Video Call Now|Join Consultation Room):\s*)https?:\/\/[^\s]+/g,
            (_, label) => label + formatMeetingUrl(null, appt.id))
          : message.body;
        return { ...message, body, content: body };
      }),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/messages', requireAuth, async (req, res, next) => {
  try {
    const rawBody = req.body?.body ?? req.body?.content;
    if (typeof rawBody !== 'string' || !rawBody.trim()) {
      throw new ApiError(400, 'Message body is required', 'EMPTY_MESSAGE');
    }
    const trimmed = rawBody.trim();
    if (trimmed.length > 4000) {
      throw new ApiError(400, 'Message must be 4000 characters or fewer', 'MESSAGE_TOO_LONG');
    }
    const { appointment: appt, role: senderRole } = await loadConsultationParticipant(req);
    if (['PENDING_PAYMENT', 'CANCELLED'].includes(appt.status)) {
      throw new ApiError(400, 'Messaging is not available for unpaid or cancelled appointments', 'MESSAGING_CLOSED');
    }
    const message = await prisma.message.create({
      data: { appointmentId: appt.id, senderRole, senderId: req.account.id, body: trimmed },
    });
    const payload = { message: { ...message, content: message.body } };
    broadcastConsultationEvent(appt.id, 'consultation:message', payload);
    res.status(201).json(payload);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
module.exports.confirmAppointment = confirmAppointment;
module.exports.recordCapturedPayment = recordCapturedPayment;
module.exports.paymentMatchesOrder = paymentMatchesOrder;
module.exports.failAppointment = failAppointment;
module.exports.loadOwnedAppointment = loadOwnedAppointment;
module.exports.serialize = serialize;
module.exports.sendConsultationJoin = sendConsultationJoin;
