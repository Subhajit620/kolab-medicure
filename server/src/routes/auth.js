const express = require('express');
const { randomUUID } = require('node:crypto');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const prisma = require('../db/prisma');
const env = require('../config/env');
const { generateOtp, hashOtp, compareOtp } = require('../utils/otp');
const {
  setSessionCookie,
  clearSessionCookie,
  revokeSession,
  markPasswordChanged,
  requireAuth,
  optionalAuth,
} = require('../middleware/auth');
const { disconnectSession, disconnectAccountConsultations } = require('../realtime/io');
const { sendPasswordResetEmail, isEmailProviderConfigured } = require('../integrations/email');
const { audit } = require('../utils/audit');
const { ApiError } = require('../utils/errors');
const { normalizeMobile, isValidMobile } = require('../utils/mobile');
const { normalizeEmail, isValidEmail, maskEmail } = require('../utils/email');

const router = express.Router();
const PASSWORD_RESET_PREFIX = 'internal:pwreset:';
const PASSWORD_RESET_TTL_MS = 15 * 60 * 1000;
const PASSWORD_RESET_MAX_ATTEMPTS = 5;
const PASSWORD_RESET_COOLDOWN_MS = env.nodeEnv === 'test' ? 0 : 30 * 1000;

async function pruneExpiredPasswordResets() {
  if (typeof prisma.config?.findMany !== 'function' || typeof prisma.config?.deleteMany !== 'function') return;
  try {
    const rows = await prisma.config.findMany({
      where: { key: { startsWith: PASSWORD_RESET_PREFIX } },
      select: { key: true, value: true },
    });
    const now = Date.now();
    const expiredKeys = rows
      .filter((r) => !r?.value || r.value.consumed || Number(r.value.expiresAt || 0) <= now)
      .map((r) => r.key);
    if (expiredKeys.length > 0) {
      await prisma.config.deleteMany({ where: { key: { in: expiredKeys } } });
    }
  } catch {
    // non-fatal cleanup
  }
}

// Rate-limit auth endpoints per-IP to blunt brute force / spam.
const passwordAuthLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: env.nodeEnv === 'test' ? 200 : 40, standardHeaders: true, legacyHeaders: false });
const passwordResetRequestLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: env.nodeEnv === 'test' ? 200 : 15, standardHeaders: true, legacyHeaders: false });
const passwordResetVerifyLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: env.nodeEnv === 'test' ? 200 : 30, standardHeaders: true, legacyHeaders: false });

function serializeAccount(account) {
  return {
    id: account.id,
    mobile: account.mobile,
    email: account.email || null,
    loginId: account.loginId || null,
    role: account.role,
    verified: account.verified,
    acceptedPolicy: !!account.acceptedPolicyAt,
    activePatientId: account.activePatientId,
  };
}

/**
 * Patient Registration (mobile + email + password + basic profile).
 * Doctors and Admins cannot self-register (Admin creates Doctor credentials).
 */
router.post('/register', passwordAuthLimiter, async (req, res, next) => {
  try {
    const { name, mobile: rawMobile, email: rawEmail, password, gender, age, city, acceptPolicy } = req.body || {};
    const cleanName = typeof name === 'string' ? name.trim() : '';
    if (!cleanName || cleanName.length < 2) {
      throw new ApiError(400, 'Please enter your full name (at least 2 characters).', 'INVALID_NAME');
    }
    if (!rawMobile || !isValidMobile(rawMobile)) {
      throw new ApiError(400, 'Please enter a valid 10-digit mobile number.', 'INVALID_MOBILE');
    }
    if (!rawEmail || !isValidEmail(rawEmail)) {
      throw new ApiError(400, 'Please enter a valid email address for account recovery.', 'INVALID_EMAIL');
    }
    if (typeof password !== 'string' || password.length < 6) {
      throw new ApiError(400, 'Password must be at least 6 characters long.', 'WEAK_PASSWORD');
    }

    const mobile = normalizeMobile(rawMobile);
    const email = normalizeEmail(rawEmail);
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
      throw new ApiError(
        409,
        'An account with this mobile number already exists. Please use "Forgot password?" with your registered email to set your password, or contact clinic support.',
        'ACCOUNT_EXISTS'
      );
    }

    const emailConflict = await prisma.account.findFirst({
      where: {
        email: { equals: email, mode: 'insensitive' },
      },
    });
    if (emailConflict) {
      throw new ApiError(409, 'This email address is already linked to another account.', 'EMAIL_TAKEN');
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
      let acc = await tx.account.create({
        data: {
          mobile,
          email,
          passwordHash,
          role: 'PATIENT',
          verified: true,
          acceptedPolicyAt,
        },
      });

      const existingPatients = await tx.patient.findMany({ where: { accountId: acc.id } });
      if (existingPatients.length === 0) {
        const profile = await tx.patient.create({
          data: {
            accountId: acc.id,
            name: cleanName,
            mobile,
            email,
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
    await audit(account.id, 'PATIENT_REGISTERED', { mobile: account.mobile, email });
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

    // Lookup by custom loginId (case-insensitive), normalized mobile number, or registered email
    const normalizedEmail = isValidEmail(rawIdentifier) ? normalizeEmail(rawIdentifier) : null;
    let account = await prisma.account.findFirst({
      where: {
        OR: [
          { loginId: { equals: rawIdentifier, mode: 'insensitive' } },
          ...(normalizedMobile ? [{ mobile: normalizedMobile }] : []),
          ...(normalizedEmail ? [{ email: { equals: normalizedEmail, mode: 'insensitive' } }] : []),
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
          'Password has not been set for this doctor yet. Use "Forgot password?" with your registered email or ask your Administrator to set a password.',
          'PASSWORD_NOT_SET'
        );
      }
      throw new ApiError(
        401,
        'No password is set for this account yet. Use "Forgot password?" with your registered email to create your password.',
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
 * Forgot Password — Step 1: Request a 6-digit email verification code.
 * Supports PATIENT and DOCTOR accounts (Admin resets are managed via server env).
 */
router.post('/forgot-password/request', passwordResetRequestLimiter, async (req, res, next) => {
  try {
    const rawEmail = req.body?.email;
    const requestedRole = req.body?.role ? String(req.body.role).toUpperCase() : null;

    if (!rawEmail || !isValidEmail(rawEmail)) {
      throw new ApiError(400, 'Please enter a valid registered email address.', 'INVALID_EMAIL');
    }
    if (requestedRole === 'ADMIN') {
      throw new ApiError(403, 'Admin password recovery is managed through server configuration.', 'ADMIN_RESET_DISABLED');
    }

    const email = normalizeEmail(rawEmail);

    // 1. Primary lookup on Account.email (case-insensitive)
    let account = await prisma.account.findFirst({
      where: { email: { equals: email, mode: 'insensitive' } },
      include: { doctor: true, patients: { orderBy: { createdAt: 'asc' }, take: 1 } },
    });

    // 2. Fallback lookup for Doctor profile email (1-to-1 with Account) or legacy primary Patient email
    if (!account) {
      const doctorMatch = await prisma.doctor.findFirst({
        where: { email: { equals: email, mode: 'insensitive' }, accountId: { not: null } },
        include: { account: { include: { doctor: true, patients: { orderBy: { createdAt: 'asc' }, take: 1 } } } },
      });
      if (doctorMatch?.account) {
        account = doctorMatch.account;
      }
    }
    if (!account) {
      const patientMatch = await prisma.patient.findFirst({
        where: { email: { equals: email, mode: 'insensitive' } },
        orderBy: { createdAt: 'asc' },
        include: { account: { include: { doctor: true, patients: { orderBy: { createdAt: 'asc' }, take: 1 } } } },
      });
      if (
        patientMatch?.account &&
        !patientMatch.account.email &&
        (!patientMatch.account.patients?.length || patientMatch.account.patients[0].id === patientMatch.id)
      ) {
        account = patientMatch.account;
      }
    }

    if (!account) {
      throw new ApiError(404, 'No account found with this email address. Please check your email or register first.', 'EMAIL_NOT_FOUND');
    }
    if (account.role === 'ADMIN') {
      throw new ApiError(403, 'Admin password recovery is managed through server configuration.', 'ADMIN_RESET_DISABLED');
    }
    if (requestedRole && ['PATIENT', 'DOCTOR'].includes(requestedRole) && account.role !== requestedRole) {
      const roleLabel = account.role === 'DOCTOR' ? 'Doctor' : 'Patient';
      throw new ApiError(
        403,
        `This email is registered under a ${roleLabel} account. Please switch to the ${roleLabel} tab to reset your password.`,
        'ROLE_MISMATCH'
      );
    }
    if (account.role === 'DOCTOR' && (!account.doctor || account.doctor.active === false)) {
      throw new ApiError(403, 'Your doctor account is inactive. Please contact the clinic administrator.', 'DOCTOR_INACTIVE');
    }

    if (env.nodeEnv === 'production' && !isEmailProviderConfigured()) {
      throw new ApiError(
        503,
        'Email delivery is not configured on the server yet. Please ask the administrator to configure SMTP or Resend credentials.',
        'EMAIL_NOT_CONFIGURED'
      );
    }

    await pruneExpiredPasswordResets();

    // Enforce a short per-account resend cooldown to prevent inbox flooding
    if (PASSWORD_RESET_COOLDOWN_MS > 0 && typeof prisma.config?.findMany === 'function') {
      const existingResets = await prisma.config.findMany({
        where: { key: { startsWith: PASSWORD_RESET_PREFIX } },
        select: { key: true, value: true },
      });
      const nowMs = Date.now();
      const recent = existingResets.find(
        (r) =>
          r?.value?.accountId === account.id &&
          !r.value.consumed &&
          Number(r.value.expiresAt || 0) > nowMs &&
          nowMs - Number(r.value.createdAt || 0) < PASSWORD_RESET_COOLDOWN_MS
      );
      if (recent) {
        const waitSec = Math.max(
          1,
          Math.ceil((PASSWORD_RESET_COOLDOWN_MS - (nowMs - Number(recent.value.createdAt || 0))) / 1000)
        );
        throw new ApiError(
          429,
          `A verification code was just sent. Please wait ${waitSec} seconds before requesting another code.`,
          'RESET_COOLDOWN'
        );
      }
    }

    // Backfill Account.email if matched via legacy Doctor/Patient profile email
    if (!account.email) {
      await prisma.account.update({
        where: { id: account.id },
        data: { email },
      }).catch(() => {});
    }

    const code = generateOtp();
    const codeHash = await hashOtp(code);
    const resetId = randomUUID();
    const expiresAt = Date.now() + PASSWORD_RESET_TTL_MS;
    const key = `${PASSWORD_RESET_PREFIX}${resetId}`;

    await prisma.config.upsert({
      where: { key },
      create: {
        key,
        value: {
          accountId: account.id,
          role: account.role,
          email,
          codeHash,
          expiresAt,
          attempts: 0,
          maxAttempts: PASSWORD_RESET_MAX_ATTEMPTS,
          consumed: false,
          createdAt: Date.now(),
        },
      },
      update: {
        value: {
          accountId: account.id,
          role: account.role,
          email,
          codeHash,
          expiresAt,
          attempts: 0,
          maxAttempts: PASSWORD_RESET_MAX_ATTEMPTS,
          consumed: false,
          createdAt: Date.now(),
        },
      },
    });

    const displayName = account.role === 'DOCTOR'
      ? account.doctor?.name
      : account.patients?.[0]?.name;

    let sendResult;
    try {
      sendResult = await sendPasswordResetEmail(email, {
        code,
        name: displayName,
        role: account.role,
      });
    } catch (emailErr) {
      // Remove orphaned reset code if email delivery failed
      if (typeof prisma.config?.deleteMany === 'function') {
        await prisma.config.deleteMany({ where: { key } }).catch(() => {});
      }
      // eslint-disable-next-line no-console
      console.error('[auth] Password reset email delivery failed:', emailErr.message);
      throw new ApiError(
        502,
        'Could not deliver the verification email right now. Please try again shortly or contact support.',
        'EMAIL_DELIVERY_FAILED'
      );
    }

    await audit(account.id, 'PASSWORD_RESET_REQUESTED', { email, role: account.role });

    const exposeDevCode = env.nodeEnv !== 'production' && Boolean(sendResult?.mocked);
    res.json({
      resetId,
      maskedEmail: maskEmail(email),
      expiresInSeconds: Math.floor(PASSWORD_RESET_TTL_MS / 1000),
      resendCooldownSeconds: Math.floor(PASSWORD_RESET_COOLDOWN_MS / 1000),
      ...(exposeDevCode ? { devCode: code } : {}),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Forgot Password — Step 2: Verify email code and set/regenerate a new password.
 * Executes atomically under Serializable isolation to prevent OTP brute-force or double-use races,
 * and revokes all prior JWT sessions + active WebSocket connections upon password change.
 */
router.post('/forgot-password/reset', passwordResetVerifyLimiter, async (req, res, next) => {
  try {
    const { resetId, code, newPassword } = req.body || {};
    if (typeof resetId !== 'string' || !resetId.trim() || typeof code !== 'string' || !code.trim()) {
      throw new ApiError(400, 'Reset session and 6-digit verification code are required.', 'MISSING_FIELDS');
    }
    if (typeof newPassword !== 'string' || newPassword.length < 6) {
      throw new ApiError(400, 'New password must be at least 6 characters long.', 'WEAK_PASSWORD');
    }

    const key = `${PASSWORD_RESET_PREFIX}${resetId.trim()}`;
    const trimmedCode = code.trim();
    const newPasswordHash = await bcrypt.hash(newPassword, 10);

    const runResetTx = async () => {
      const txOptions = { isolationLevel: 'Serializable' };
      return prisma.$transaction(async (tx) => {
        const record = await tx.config.findUnique({ where: { key } });
        const sessionData = record?.value;

        if (!sessionData || sessionData.consumed) {
          return {
            error: new ApiError(
              400,
              'This password reset session is invalid or already used. Please request a new code.',
              'INVALID_RESET_SESSION'
            ),
          };
        }
        const maxAttempts = Number(sessionData.maxAttempts || PASSWORD_RESET_MAX_ATTEMPTS);
        const currentAttempts = Number(sessionData.attempts || 0);
        if (currentAttempts >= maxAttempts) {
          return {
            error: new ApiError(
              429,
              'Too many incorrect attempts. Please request a new verification code.',
              'RESET_MAX_ATTEMPTS'
            ),
          };
        }
        if (Date.now() > Number(sessionData.expiresAt || 0)) {
          if (typeof tx.config?.deleteMany === 'function') {
            await tx.config.deleteMany({ where: { key } });
          }
          return {
            error: new ApiError(
              400,
              'This verification code has expired. Please request a new one.',
              'RESET_CODE_EXPIRED'
            ),
          };
        }

        const valid = await compareOtp(trimmedCode, sessionData.codeHash);
        if (!valid) {
          const nextAttempts = currentAttempts + 1;
          await tx.config.upsert({
            where: { key },
            create: { key, value: { ...sessionData, attempts: nextAttempts } },
            update: { value: { ...sessionData, attempts: nextAttempts } },
          });
          if (nextAttempts >= maxAttempts) {
            return {
              error: new ApiError(
                429,
                'Too many incorrect attempts. Please request a new verification code.',
                'RESET_MAX_ATTEMPTS'
              ),
            };
          }
          return {
            error: new ApiError(
              400,
              'Incorrect verification code. Please check your email and try again.',
              'RESET_CODE_INCORRECT'
            ),
          };
        }

        const account = await tx.account.findUnique({ where: { id: sessionData.accountId } });
        if (!account || account.role === 'ADMIN') {
          return { error: new ApiError(400, 'Account not found.', 'NO_ACCOUNT') };
        }
        if (account.role === 'DOCTOR') {
          const doctor = await tx.doctor.findUnique({ where: { accountId: account.id } });
          if (!doctor || !doctor.active) {
            return {
              error: new ApiError(
                403,
                'Your doctor account is inactive. Please contact the clinic administrator.',
                'DOCTOR_INACTIVE'
              ),
            };
          }
        }

        await tx.account.update({
          where: { id: account.id },
          data: {
            passwordHash: newPasswordHash,
            verified: true,
            acceptedPolicyAt: account.acceptedPolicyAt || new Date(),
          },
        });
        await markPasswordChanged(account.id, tx);

        if (typeof tx.config?.deleteMany === 'function') {
          await tx.config.deleteMany({ where: { key } });
        } else {
          await tx.config.upsert({
            where: { key },
            create: { key, value: { ...sessionData, consumed: true, consumedAt: Date.now() } },
            update: { value: { ...sessionData, consumed: true, consumedAt: Date.now() } },
          });
        }

        return { ok: true, account, email: sessionData.email };
      }, txOptions);
    };

    let outcome;
    for (let retry = 0; retry < 3; retry += 1) {
      try {
        // eslint-disable-next-line no-await-in-loop
        outcome = await runResetTx();
        break;
      } catch (txErr) {
        if (txErr?.code === 'P2034' && retry < 2) continue;
        throw txErr;
      }
    }

    if (outcome?.error) {
      throw outcome.error;
    }

    try {
      disconnectAccountConsultations(outcome.account.id);
    } catch {
      // ignore if socket server is not initialized
    }

    await audit(outcome.account.id, 'PASSWORD_RESET_BY_EMAIL', {
      email: outcome.email,
      role: outcome.account.role,
    });
    res.json({
      ok: true,
      role: outcome.account.role,
      message: 'Your password has been updated. You can now sign in with your new password.',
    });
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
