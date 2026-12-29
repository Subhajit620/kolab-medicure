const express = require('express');
const bcrypt = require('bcryptjs');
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

// Rate-limit auth endpoints per-IP to blunt brute force / spam.
const otpRequestLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false });
const otpVerifyLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false });
const passwordAuthLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 40, standardHeaders: true, legacyHeaders: false });

function serializeAccount(account) {
  return {
    id: account.id,
    mobile: account.mobile,
    loginId: account.loginId || null,
    role: account.role,
    verified: account.verified,
    acceptedPolicy: !!account.acceptedPolicyAt,
    activePatientId: account.activePatientId,
  };
}

/**
 * Patient Registration (mobile + password + basic profile).
 * Doctors and Admins cannot self-register (Admin creates Doctor credentials).
 */
router.post('/register', passwordAuthLimiter, async (req, res, next) => {
  try {
    const { name, mobile: rawMobile, password, gender, age, city, acceptPolicy } = req.body || {};
    const cleanName = typeof name === 'string' ? name.trim() : '';
    if (!cleanName || cleanName.length < 2) {
      throw new ApiError(400, 'Please enter your full name (at least 2 characters).', 'INVALID_NAME');
    }
    if (!rawMobile || !isValidMobile(rawMobile)) {
      throw new ApiError(400, 'Please enter a valid 10-digit mobile number.', 'INVALID_MOBILE');
    }
    if (typeof password !== 'string' || password.length < 6) {
      throw new ApiError(400, 'Password must be at least 6 characters long.', 'WEAK_PASSWORD');
    }

    const mobile = normalizeMobile(rawMobile);
    if (env.reservedAdminMobile && mobile === env.reservedAdminMobile) {
      throw new ApiError(403, 'This mobile number is reserved for the platform administrator.', 'RESERVED_ADMIN_MOBILE');
    }

    const existing = await prisma.account.findUnique({ where: { mobile } });
    if (existing) {
      if (existing.role !== 'PATIENT') {
        throw new ApiError(409, 'This mobile number belongs to a staff account. Please sign in instead.', 'ACCOUNT_EXISTS');
      }
      if (existing.passwordHash) {
        throw new ApiError(409, 'An account with this mobile number already exists. Please sign in.', 'ACCOUNT_EXISTS');
      }
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const validGender = ['MALE', 'FEMALE', 'OTHER'].includes(String(gender || '').toUpperCase())
      ? String(gender).toUpperCase()
      : 'OTHER';
    const parsedAge = age !== undefined && age !== '' && Number.isFinite(Number(age))
      ? Math.max(0, Math.min(120, Math.floor(Number(age))))
      : 28;
    const dob = new Date();
    dob.setFullYear(dob.getFullYear() - parsedAge);
    const acceptedPolicyAt = acceptPolicy ? new Date() : null;

    const account = await prisma.$transaction(async (tx) => {
      let acc;
      if (existing) {
        acc = await tx.account.update({
          where: { id: existing.id },
          data: {
            passwordHash,
            verified: true,
            ...(acceptedPolicyAt && !existing.acceptedPolicyAt ? { acceptedPolicyAt } : {}),
          },
        });
      } else {
        acc = await tx.account.create({
          data: {
            mobile,
            passwordHash,
            role: 'PATIENT',
            verified: true,
            acceptedPolicyAt,
          },
        });
      }

      const existingPatients = await tx.patient.findMany({ where: { accountId: acc.id } });
      if (existingPatients.length === 0) {
        const profile = await tx.patient.create({
          data: {
            accountId: acc.id,
            name: cleanName,
            mobile,
            dob,
            gender: validGender,
            city: typeof city === 'string' && city.trim() ? city.trim() : null,
          },
        });
        acc = await tx.account.update({
          where: { id: acc.id },
          data: { activePatientId: profile.id },
        });
      }
      return acc;
    });

    const token = setSessionCookie(res, account);
    await audit(account.id, 'PATIENT_REGISTERED', { mobile: account.mobile });
    res.status(201).json({
      token,
      account: serializeAccount(account),
      needsPolicyAcceptance: !account.acceptedPolicyAt,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Unified Password Login for Patient, Doctor, and Admin.
 * - Patient: Mobile number + password
 * - Doctor: Admin-assigned Doctor Login ID (or registered mobile) + password
 * - Admin: UID (8101421053) + password (Saha@123 by default / ADMIN_PASSWORD env)
 */
router.post('/login', passwordAuthLimiter, async (req, res, next) => {
  try {
    const rawIdentifier = String(req.body?.identifier ?? req.body?.mobile ?? req.body?.uid ?? '').trim();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const requestedRole = req.body?.role ? String(req.body.role).toUpperCase() : null;

    if (!rawIdentifier || !password) {
      throw new ApiError(400, 'User ID / mobile number and password are required.', 'MISSING_CREDENTIALS');
    }

    const normalizedMobile = isValidMobile(rawIdentifier) ? normalizeMobile(rawIdentifier) : null;
    const isAdminIdentifier =
      rawIdentifier.toLowerCase() === String(env.adminLoginId || '8101421053').toLowerCase() ||
      (normalizedMobile && env.reservedAdminMobile && normalizedMobile === env.reservedAdminMobile);

    // Ensure the fixed Admin account exists with its configured credentials even on fresh/migrated DBs.
    if (isAdminIdentifier) {
      const adminMobile = env.reservedAdminMobile || '+918101421053';
      let adminAccount = await prisma.account.findUnique({ where: { mobile: adminMobile } });
      if (!adminAccount) {
        if (password !== env.adminPassword) {
          throw new ApiError(401, 'Invalid Admin UID or password.', 'INVALID_CREDENTIALS');
        }
        const hash = await bcrypt.hash(env.adminPassword, 10);
        adminAccount = await prisma.account.create({
          data: {
            mobile: adminMobile,
            loginId: env.adminLoginId || '8101421053',
            passwordHash: hash,
            role: 'ADMIN',
            verified: true,
            acceptedPolicyAt: new Date(),
          },
        });
      } else if (!adminAccount.passwordHash) {
        if (password !== env.adminPassword) {
          throw new ApiError(401, 'Invalid Admin UID or password.', 'INVALID_CREDENTIALS');
        }
        const hash = await bcrypt.hash(env.adminPassword, 10);
        adminAccount = await prisma.account.update({
          where: { id: adminAccount.id },
          data: {
            role: 'ADMIN',
            loginId: adminAccount.loginId || env.adminLoginId || '8101421053',
            passwordHash: hash,
            verified: true,
            acceptedPolicyAt: adminAccount.acceptedPolicyAt || new Date(),
          },
        });
      }
    }

    // Lookup by custom loginId (case-insensitive) OR normalized mobile number
    let account = await prisma.account.findFirst({
      where: {
        OR: [
          { loginId: { equals: rawIdentifier, mode: 'insensitive' } },
          ...(normalizedMobile ? [{ mobile: normalizedMobile }] : []),
        ],
      },
    });

    if (!account) {
      throw new ApiError(401, 'Invalid User ID / mobile number or password.', 'INVALID_CREDENTIALS');
    }

    if (requestedRole && ['PATIENT', 'DOCTOR', 'ADMIN'].includes(requestedRole) && account.role !== requestedRole) {
      const roleLabel = account.role.charAt(0) + account.role.slice(1).toLowerCase();
      throw new ApiError(
        403,
        `This account is registered as ${roleLabel}. Please switch to the ${roleLabel} login tab.`,
        'ROLE_MISMATCH'
      );
    }

    if (!account.passwordHash) {
      if (account.role === 'DOCTOR') {
        throw new ApiError(
          401,
          'Password has not been set for this doctor yet. Please ask your Administrator to set your login password.',
          'PASSWORD_NOT_SET'
        );
      }
      throw new ApiError(
        401,
        'No password is set for this account yet. Please register with this mobile number to set a password.',
        'PASSWORD_NOT_SET'
      );
    }

    const passwordMatches = await bcrypt.compare(password, account.passwordHash);
    if (!passwordMatches) {
      throw new ApiError(401, 'Invalid User ID / mobile number or password.', 'INVALID_CREDENTIALS');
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

    if (!account.verified) {
      account = await prisma.account.update({
        where: { id: account.id },
        data: { verified: true },
      });
    }

    const token = setSessionCookie(res, account);
    await audit(account.id, 'LOGIN_SUCCESS', { mobile: account.mobile, role: account.role, method: 'password' });

    res.json({
      token,
      account: serializeAccount(account),
      needsPolicyAcceptance: !account.acceptedPolicyAt,
    });
  } catch (err) {
    next(err);
  }
});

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
      const token = setSessionCookie(res, verifiedAccount);
      await audit(verifiedAccount.id, 'LOGIN_SUCCESS', { mobile: verifiedAccount.mobile, role: verifiedAccount.role, otpBypassed: true });
      return res.json({
        bypassed: true,
        token,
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

    const token = setSessionCookie(res, account);
    await audit(account.id, 'LOGIN_SUCCESS', { mobile: account.mobile, role: account.role });

    res.json({ token, account: serializeAccount(account), needsPolicyAcceptance: !account.acceptedPolicyAt });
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
    res.json({
      token: req.sessionToken || undefined,
      account: serializeAccount(req.account),
      patients: serializedPatients,
    });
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
