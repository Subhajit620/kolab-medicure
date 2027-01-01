const { createHmac } = require('node:crypto');
const env = require('../config/env');
const { ApiError } = require('./errors');

function consultationPath(appointmentId) {
  return `/consultation/${encodeURIComponent(appointmentId)}`;
}

function formatMeetingUrl(url, appointmentId) {
  const origin = (env.clientOrigin || 'http://localhost:5173').split(',')[0].trim().replace(/\/$/, '');
  if (appointmentId) return origin + consultationPath(appointmentId);
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  return `${origin}${url.startsWith('/') ? '' : '/'}${url}`;
}

function consultationRole(account, appointment) {
  if (account?.role === 'PATIENT' && appointment?.patient?.accountId === account.id) return 'PATIENT';
  if (
    account?.role === 'DOCTOR' &&
    appointment?.doctor?.accountId === account.id &&
    appointment?.doctor?.active !== false
  ) {
    return 'DOCTOR';
  }
  return null;
}

function consultationWindow(appointment, now = Date.now()) {
  if (appointment.mode !== 'VIDEO') throw new ApiError(400, 'Not a video appointment', 'NOT_VIDEO');
  if (appointment.status === 'COMPLETED') return { ready: false, expired: true };
  if (appointment.status !== 'CONFIRMED') {
    throw new ApiError(400, 'Appointment is not confirmed', 'NOT_CONFIRMED');
  }
  const payment = appointment.payment;
  if (payment?.status !== 'SUCCESS' || (payment.gateway === 'direct' && Number(payment.amount) > 0)) {
    throw new ApiError(400, 'Appointment payment has not been confirmed', 'PAYMENT_REQUIRED');
  }
  const start = appointment.slot?.start ? new Date(appointment.slot.start).getTime() : NaN;
  if (!Number.isFinite(start)) throw new ApiError(400, 'Appointment has no scheduled start', 'NO_SLOT');
  const beforeMinutes = Number.isFinite(env.rules?.joinCallWindowMinutesBefore) ? env.rules.joinCallWindowMinutesBefore : 15;
  const afterMinutes = Number.isFinite(env.rules?.joinCallWindowMinutesAfter) ? env.rules.joinCallWindowMinutesAfter : 120;
  const opensAt = new Date(start - beforeMinutes * 60_000);
  const closesAt = new Date(start + afterMinutes * 60_000);
  return { ready: now >= +opensAt && now < +closesAt, expired: now >= +closesAt, opensAt, closesAt };
}

function consultationIceServers(accountId, closesAt) {
  const iceServers = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ];
  const urls = (process.env.CONSULTATION_TURN_URLS || '').split(',').map((url) => url.trim()).filter(Boolean);
  const secret = process.env.CONSULTATION_TURN_SECRET;
  if (secret && urls.length && urls.every((url) => /^turns?:\S+$/i.test(url))) {
    // Coturn REST credentials expire shortly after the appointment closes.
    const username = `${Math.ceil(+closesAt / 1000) + 300}:${accountId}`;
    const credential = createHmac('sha1', secret).update(username).digest('base64');
    iceServers.push({ urls, username, credential });
  }
  return iceServers;
}

function ensureConsultationPolicyAccepted(account) {
  if (account && account.acceptedPolicyAt === null) {
    throw new ApiError(
      403,
      'Please accept the Privacy Policy and Teleconsultation Terms before joining a consultation.',
      'POLICY_NOT_ACCEPTED'
    );
  }
}

module.exports = {
  consultationRole,
  consultationPath,
  formatMeetingUrl,
  consultationWindow,
  consultationIceServers,
  ensureConsultationPolicyAccepted,
};
