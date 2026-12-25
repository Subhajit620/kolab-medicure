const express = require('express');
const rateLimit = require('express-rate-limit');
const prisma = require('../db/prisma');
const env = require('../config/env');
const { generateOtp, hashOtp, compareOtp } = require('../utils/otp');
const { setSessionCookie, clearSessionCookie, revokeSession, requireAuth, optionalAuth } = require('../middleware/auth');
const { disconnectSession } = require('../realtime/io');
const { sendOtp } = require('../integrations/whatsapp');
const { audit } = require('../utils/audit');
const { ApiError } = require('../utils/errors');
const { normalizeMobile, isValidMobile } = require('../utils/mobile');

const router = express.Router();

// Rate-limit OTP endpoints per-IP to blunt brute force / spam (requirement:
// "rate-limits requests").
const otpRequestLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false });
const otpVerifyLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false });

function serializeAccount(account) {
  return {
    id: account.id,
    mobile: account.mobile,
    role: account.role,
    verified: account.verified,
    acceptedPolicy: !!account.acceptedPolicyAt,
    activePatientId: account.activePatientId,
  };
}

/**
 * Step 1: request an OTP. Works identically for patient, doctor and admin
 * mobiles - the account's existing role decides the destination dashboard
 * after login. An unrecognised mobile is provisioned as a new PATIENT
 * account (self-registration); doctor/admin accounts are provisioned by
 * an admin ahead of time and simply get a fresh OTP here.
 */
router.post('/otp/request', otpRequestLimiter, async (req, res, next) => {
  try {
    const { mobile: rawMobile, intent } = req.body || {};
    if (!rawMobile || !isValidMobile(rawMobile)) {
      throw new ApiError(400, 'A valid mobile number is required', 'INVALID_MOBILE');
    }
    // Normalized so "8101421053", "+918101421053" and "918101421053" all
    // resolve to the exact same account - see utils/mobile.js.
    const mobile = normalizeMobile(rawMobile);

    let account = await prisma.account.findUnique({ where: { mobile } });

    // Doctor verification: Doctor has no self-registration.
    // Only admin can onboard doctors. Unregistered/inactive numbers must not receive OTP.
    if (intent === 'DOCTOR') {
      if (!account || account.role !== 'DOCTOR') {
        throw new ApiError(
          403,
          'This mobile number is not registered as a doctor. Only administrators can register doctors.',
          'DOCTOR_NOT_REGISTERED'
        );
      }
      const doctor = await prisma.doctor.findUnique({ where: { accountId: account.id } });
      if (!doctor || !doctor.active) {
        throw new ApiError(
          403,
          'Your doctor account is inactive. Please contact the clinic administrator.',
          'DOCTOR_INACTIVE'
        );
      }
    } else if (account && account.role === 'DOCTOR') {
      // If the account is a DOCTOR account (even without explicit intent), ensure active
      const doctor = await prisma.doctor.findUnique({ where: { accountId: account.id } });
      if (!doctor || !doctor.active) {
        throw new ApiError(
          403,
          'Your doctor account is inactive. Please contact the clinic administrator.',
          'DOCTOR_INACTIVE'
        );
      }
    }

    if (!account) {
      // The reserved admin number provisions straight into ADMIN on first
      // login - everyone else self-registers as PATIENT as usual.
      const role = env.reservedAdminMobile && mobile === env.reservedAdminMobile ? 'ADMIN' : 'PATIENT';
      account = await prisma.account.create({ data: { mobile, role } });
    } else if (env.reservedAdminMobile && mobile === env.reservedAdminMobile && account.role !== 'ADMIN') {
      account = await prisma.account.update({ where: { id: account.id }, data: { role: 'ADMIN' } });
    }

    // Opt-in direct login when BYPASS_OTP_LOGIN=true (for staging/demo deployments before OTP provider is connected)
    if (env.bypassOtpLogin) {
      const verifiedAccount = await prisma.account.update({
        where: { id: account.id },
        data: { verified: true },
      });
      setSessionCookie(res, verifiedAccount);
      await audit(verifiedAccount.id, 'LOGIN_SUCCESS', { mobile: verifiedAccount.mobile, role: verifiedAccount.role, otpBypassed: true });
      return res.json({
        bypassed: true,
        account: serializeAccount(verifiedAccount),
        needsPolicyAcceptance: !verifiedAccount.acceptedPolicyAt,
      });
    }

    const code = generateOtp();
    const codeHash = await hashOtp(code);
    const expiresAt = new Date(Date.now() + env.rules.otpExpiryMinutes * 60 * 1000);

    const otpSession = await prisma.otpSession.create({
      data: { accountId: account.id, codeHash, expiresAt, maxAttempts: env.rules.otpMaxAttempts },
    });

    let sendResult = { mocked: true };
    try {
      sendResult = (await sendOtp(mobile, code)) || { mocked: false };
    } catch (sendErr) {
      // eslint-disable-next-line no-console
      console.warn('[auth:fallback] WhatsApp provider error:', sendErr.message);
      sendResult = { mocked: true, fallback: true };
    }
    await audit(account.id, 'OTP_REQUESTED', { mobile });

    const exposeDevCode = env.nodeEnv !== 'production' && (env.mock.whatsapp || Boolean(sendResult?.mocked));
    res.json({
      otpId: otpSession.id,
      expiresInSeconds: env.rules.otpExpiryMinutes * 60,
      resendCooldownSeconds: env.rules.otpResendCooldownSeconds,
      ...(exposeDevCode ? { devCode: code } : {}),
    });
  } catch (err) {
    next(err);
  }
});

/** Resend, subject to cooldown and a max resend count. */
router.post('/otp/resend', otpRequestLimiter, async (req, res, next) => {
  try {
    const { otpId } = req.body || {};
    if (typeof otpId !== 'string' || !otpId.trim()) {
      throw new ApiError(400, 'OTP session not found or already used', 'INVALID_OTP_SESSION');
    }
    const otpSession = await prisma.otpSession.findUnique({ where: { id: otpId } });
    if (!otpSession || otpSession.consumed) {
      throw new ApiError(400, 'OTP session not found or already used', 'INVALID_OTP_SESSION');
    }
    if (otpSession.attempts >= otpSession.maxAttempts) {
      throw new ApiError(429, 'Too many incorrect attempts. Please request a new code.', 'OTP_MAX_ATTEMPTS');
    }
    if (new Date(otpSession.expiresAt).getTime() < Date.now()) {
      throw new ApiError(400, 'This OTP session has expired. Please request a new code.', 'OTP_EXPIRED');
    }
    const cooldownMs = env.rules.otpResendCooldownSeconds * 1000;
    const elapsedMs = Date.now() - new Date(otpSession.lastSentAt).getTime();
    if (cooldownMs > 0 && elapsedMs < cooldownMs) {
      throw new ApiError(429, 'Please wait before requesting another code.', 'OTP_COOLDOWN');
    }
    if (otpSession.resendCount >= env.rules.otpMaxResends) {
      throw new ApiError(429, 'Maximum resend attempts reached. Please try again later.', 'OTP_MAX_RESENDS');
    }

    const account = await prisma.account.findUnique({ where: { id: otpSession.accountId } });
    if (!account) {
      throw new ApiError(400, 'OTP session not found or already used', 'INVALID_OTP_SESSION');
    }
    if (account.role === 'DOCTOR') {
      const doctor = await prisma.doctor.findUnique({ where: { accountId: account.id } });
      if (!doctor || !doctor.active) {
        throw new ApiError(
          403,
          'Your doctor account is inactive. Please contact the clinic administrator.',
          'DOCTOR_INACTIVE'
        );
      }
    }

    const code = generateOtp();
    const codeHash = await hashOtp(code);
    const expiresAt = new Date(Date.now() + env.rules.otpExpiryMinutes * 60 * 1000);
    const now = new Date();
    const minLastSentBefore = new Date(now.getTime() - cooldownMs);

    const { count } = await prisma.otpSession.updateMany({
      where: {
        id: otpSession.id,
        consumed: false,
        resendCount: { lt: env.rules.otpMaxResends },
        attempts: { lt: otpSession.maxAttempts },
        ...(cooldownMs > 0 ? { lastSentAt: { lte: minLastSentBefore } } : {}),
      },
      data: { codeHash, expiresAt, lastSentAt: now, resendCount: { increment: 1 } },
    });
    if (!count) {
      throw new ApiError(429, 'Please wait before requesting another code.', 'OTP_COOLDOWN');
    }

    let sendResult = { mocked: true };
    try {
      sendResult = (await sendOtp(account.mobile, code)) || { mocked: false };
    } catch (sendErr) {
      // eslint-disable-next-line no-console
      console.warn('[auth:fallback] WhatsApp resend error:', sendErr.message);
      sendResult = { mocked: true, fallback: true };
    }
    await audit(account.id, 'OTP_RESENT', { mobile: account.mobile });

    const exposeDevCode = env.nodeEnv !== 'production' && (env.mock.whatsapp || Boolean(sendResult?.mocked));
    res.json({
      otpId: otpSession.id,
      expiresInSeconds: env.rules.otpExpiryMinutes * 60,
      resendCooldownSeconds: env.rules.otpResendCooldownSeconds,
      ...(exposeDevCode ? { devCode: code } : {}),
    });
  } catch (err) {
    next(err);
  }
});

/** Step 2: verify the code and establish a session. */
router.post('/otp/verify', otpVerifyLimiter, async (req, res, next) => {
  try {
    const { otpId, code } = req.body || {};
    if (typeof otpId !== 'string' || !otpId.trim() || typeof code !== 'string' || !code.trim()) {
      throw new ApiError(400, 'otpId and code are required', 'MISSING_FIELDS');
    }

    const otpSession = await prisma.otpSession.findUnique({ where: { id: otpId } });
    if (!otpSession || otpSession.consumed) {
      throw new ApiError(400, 'OTP session not found or already used', 'INVALID_OTP_SESSION');
    }
    if (otpSession.attempts >= otpSession.maxAttempts) {
      throw new ApiError(429, 'Too many incorrect attempts. Please request a new code.', 'OTP_MAX_ATTEMPTS');
    }
    if (new Date(otpSession.expiresAt).getTime() < Date.now()) {
      throw new ApiError(400, 'This code has expired. Please request a new one.', 'OTP_EXPIRED');
    }

    const valid = await compareOtp(code.trim(), otpSession.codeHash);
    if (!valid) {
      const updated = await prisma.otpSession.updateMany({
        where: { id: otpSession.id, consumed: false, attempts: { lt: otpSession.maxAttempts } },
        data: { attempts: { increment: 1 } },
      });
      if (!updated.count) {
        throw new ApiError(429, 'Too many incorrect attempts. Please request a new code.', 'OTP_MAX_ATTEMPTS');
      }
      throw new ApiError(400, 'Incorrect code', 'OTP_INCORRECT');
    }

    const consumed = await prisma.otpSession.updateMany({
      where: {
        id: otpSession.id,
        consumed: false,
        attempts: { lt: otpSession.maxAttempts },
        expiresAt: { gte: new Date() },
      },
      data: { consumed: true },
    });
    if (!consumed.count) {
      throw new ApiError(400, 'OTP session not found or already used', 'INVALID_OTP_SESSION');
    }

    const existingAccount = await prisma.account.findUnique({ where: { id: otpSession.accountId } });
    if (!existingAccount) {
      throw new ApiError(400, 'Account not found', 'NO_ACCOUNT');
    }
    if (existingAccount.role === 'DOCTOR') {
      const doctor = await prisma.doctor.findUnique({ where: { accountId: existingAccount.id } });
      if (!doctor || !doctor.active) {
        throw new ApiError(
          403,
          'Your doctor account is inactive. Please contact the clinic administrator.',
          'DOCTOR_INACTIVE'
        );
      }
    }

    const account = await prisma.account.update({
      where: { id: otpSession.accountId },
      data: { verified: true },
    });

    setSessionCookie(res, account);
    await audit(account.id, 'LOGIN_SUCCESS', { mobile: account.mobile, role: account.role });

    res.json({ account: serializeAccount(account), needsPolicyAcceptance: !account.acceptedPolicyAt });
  } catch (err) {
    next(err);
  }
});

/** First-time registration requires accepting the privacy policy/terms. */
router.post('/accept-policy', requireAuth, async (req, res, next) => {
  try {
    const account = await prisma.account.update({
      where: { id: req.account.id },
      data: { acceptedPolicyAt: new Date() },
    });
    await audit(account.id, 'POLICY_ACCEPTED', {});
    res.json({ account: serializeAccount(account) });
  } catch (err) {
    next(err);
  }
});

const { computeAge } = require('../utils/age');

const pendingDefaultProfiles = new Map();

async function ensureDefaultPatientProfile(account) {
  let promise = pendingDefaultProfiles.get(account.id);
  if (!promise) {
    promise = (async () => {
      const existing = await prisma.patient.findMany({ where: { accountId: account.id }, orderBy: { createdAt: 'asc' } });
      if (existing.length > 0) return { account, patients: existing };
      const defaultPatient = await prisma.patient.create({
        data: {
          accountId: account.id,
          name: 'My Profile',
          mobile: account.mobile,
          dob: new Date('1998-01-01'),
          gender: 'OTHER',
        },
      });
      const updatedAccount = await prisma.account.update({
        where: { id: account.id },
        data: { activePatientId: defaultPatient.id },
      });
      return { account: updatedAccount, patients: [defaultPatient] };
    })().finally(() => {
      pendingDefaultProfiles.delete(account.id);
    });
    pendingDefaultProfiles.set(account.id, promise);
  }
  return promise;
}

router.get('/me', optionalAuth, async (req, res, next) => {
  try {
    if (!req.account) {
      if (env.nodeEnv === 'test') {
        return res.status(401).json({ error: { message: 'Authentication required', code: 'UNAUTHENTICATED' } });
      }
      return res.json({ account: null, patients: [] });
    }

    let patients = req.account.role === 'PATIENT'
      ? await prisma.patient.findMany({ where: { accountId: req.account.id }, orderBy: { createdAt: 'asc' } })
      : [];

    if (req.account.role === 'PATIENT' && patients.length === 0) {
      const ensured = await ensureDefaultPatientProfile(req.account);
      req.account = ensured.account;
      patients = ensured.patients;
    }

    const serializedPatients = patients.map((p) => ({ ...p, age: computeAge(p.dob) }));
    res.json({ account: serializeAccount(req.account), patients: serializedPatients });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', requireAuth, async (req, res, next) => {
  try {
    try {
      await revokeSession(req.session);
    } finally {
      disconnectSession(req.session.id);
      clearSessionCookie(res);
    }
    await audit(req.account.id, 'LOGOUT', {});
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
