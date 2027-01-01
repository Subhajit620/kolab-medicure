const jwt = require('jsonwebtoken');
const { createHash, randomUUID } = require('node:crypto');
const env = require('../config/env');
const prisma = require('../db/prisma');
const { ApiError } = require('../utils/errors');

const revokedSessionPrefix = 'internal:revoked-session:';
const passwordChangedPrefix = 'internal:pw-changed:';

function signSession(account) {
  return jwt.sign(
    { sub: account.id, role: account.role, iatMs: Date.now() },
    env.jwtSecret,
    { expiresIn: '7d', jwtid: randomUUID() }
  );
}

async function verifySession(token) {
  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret);
  } catch {
    return null;
  }
  if (!payload.sub || !Number.isSafeInteger(payload.exp)) return null;
  const expiresAt = new Date(payload.exp * 1000);
  const hash = createHash('sha256').update(token).digest('hex');
  const id = `${revokedSessionPrefix}${+expiresAt}:${hash}`;
  if (await isSessionRevoked(id)) return null;
  if (await isTokenInvalidatedByPasswordChange(payload)) return null;
  return { id, accountId: payload.sub, expiresAt };
}

async function isSessionRevoked(id) {
  return Boolean(await prisma.config.findUnique({ where: { key: id }, select: { key: true } }));
}

async function isTokenInvalidatedByPasswordChange(payload) {
  const key = `${passwordChangedPrefix}${payload.sub}`;
  const rec = await prisma.config.findUnique({ where: { key }, select: { value: true } });
  const changedAtMs = Number(rec?.value?.changedAtMs || 0);
  if (!changedAtMs) return false;
  const issuedAtMs = Number.isFinite(Number(payload.iatMs))
    ? Number(payload.iatMs)
    : Number(payload.iat || 0) * 1000;
  return issuedAtMs < changedAtMs;
}

async function markPasswordChanged(accountId, client = prisma) {
  if (!accountId || typeof client?.config?.upsert !== 'function') return;
  const key = `${passwordChangedPrefix}${accountId}`;
  const value = { changedAtMs: Date.now() };
  await client.config.upsert({
    where: { key },
    create: { key, value },
    update: { value },
  });
}

async function revokeSession({ id }) {
  await prisma.$transaction([
    prisma.config.deleteMany({ where: { key: { startsWith: revokedSessionPrefix, lt: `${revokedSessionPrefix}${Date.now()}:` } } }),
    prisma.config.upsert({ where: { key: id }, create: { key: id, value: true }, update: { value: true } }),
  ]);
}

function isHttpsRequest(req) {
  if (!req) return false;
  if (req.secure) return true;
  const proto = String(req.headers?.['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return proto === 'https';
}

function cookieOptions(res) {
  return {
    httpOnly: true,
    path: '/',
    secure: isHttpsRequest(res.req),
    sameSite: 'lax',
  };
}

function extractRequestToken(req) {
  const cookieToken = req.cookies?.[env.sessionCookieName];
  if (cookieToken) return cookieToken;
  const authHeader = String(req.headers?.authorization || '').trim();
  if (/^Bearer\s+/i.test(authHeader)) {
    const bearer = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (bearer) return bearer;
  }
  return null;
}

function setSessionCookie(res, account) {
  const token = signSession(account);
  res.cookie(env.sessionCookieName, token, {
    ...cookieOptions(res),
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
  return token;
}

function clearSessionCookie(res) {
  res.clearCookie(env.sessionCookieName, cookieOptions(res));
}

async function isDoctorAccountInactive(account) {
  if (account?.role !== 'DOCTOR' || typeof prisma.doctor?.findUnique !== 'function') return false;
  const doc = await prisma.doctor.findUnique({ where: { accountId: account.id }, select: { active: true } });
  return Boolean(doc && doc.active === false);
}

/** Requires a valid session; attaches req.account (fresh from DB). */
async function requireAuth(req, res, next) {
  try {
    const token = extractRequestToken(req);
    if (!token) throw new ApiError(401, 'Not authenticated', 'NO_SESSION');
    const session = await verifySession(token);
    if (!session) throw new ApiError(401, 'Session expired or invalid', 'BAD_SESSION');
    const account = await prisma.account.findUnique({ where: { id: session.accountId } });
    if (!account) throw new ApiError(401, 'Account not found', 'NO_ACCOUNT');
    if (await isDoctorAccountInactive(account)) {
      throw new ApiError(403, 'Your doctor account is inactive. Please contact the clinic administrator.', 'DOCTOR_INACTIVE');
    }
    req.account = account;
    req.session = session;
    req.sessionToken = token;
    next();
  } catch (err) {
    next(err);
  }
}

/** Role gate - call after requireAuth. */
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.account) {
      return next(new ApiError(401, 'Not authenticated', 'NO_SESSION'));
    }
    if (roles.includes(req.account.role)) {
      return next();
    }
    return next(new ApiError(403, 'Forbidden for this role', 'FORBIDDEN_ROLE'));
  };
}

/** Attaches req.account if a valid session cookie or Bearer token is present; otherwise continues as guest. */
async function optionalAuth(req, res, next) {
  try {
    const token = extractRequestToken(req);
    if (!token) return next();
    const session = await verifySession(token);
    if (!session) return next();
    const account = await prisma.account.findUnique({ where: { id: session.accountId } });
    if (account && !(await isDoctorAccountInactive(account))) {
      req.account = account;
      req.session = session;
      req.sessionToken = token;
    }
    return next();
  } catch {
    return next();
  }
}

module.exports = {
  signSession, verifySession, isSessionRevoked, revokeSession, revokedSessionPrefix,
  passwordChangedPrefix, markPasswordChanged,
  extractRequestToken, setSessionCookie, clearSessionCookie, requireAuth, optionalAuth, requireRole,
};
