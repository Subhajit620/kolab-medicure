jest.mock('../src/db/prisma', () => ({
  $transaction: jest.fn(),
  account: {
    findUnique: jest.fn(),
    findFirst: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  doctor: {
    findUnique: jest.fn(),
    findFirst: jest.fn(),
  },
  patient: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  config: {
    findUnique: jest.fn(),
    findMany: jest.fn(),
    upsert: jest.fn(),
    deleteMany: jest.fn(),
  },
  auditLog: {
    create: jest.fn(),
  },
}));

const net = require('node:net');
const bcrypt = require('bcryptjs');
const request = require('supertest');
const { createApp } = require('../src/app');
const env = require('../src/config/env');
const prisma = require('../src/db/prisma');
const { signSession, verifySession } = require('../src/middleware/auth');
const { _outbox, sendViaSmtp } = require('../src/integrations/email');
const { isValidEmail, maskEmail } = require('../src/utils/email');

const app = createApp();

describe('Email validation, registration security & Forgot Password flow (Patient & Doctor)', () => {
  let configStore;

  beforeEach(() => {
    jest.clearAllMocks();
    _outbox.length = 0;
    configStore = new Map();

    prisma.$transaction.mockImplementation((operation) =>
      typeof operation === 'function' ? operation(prisma) : Promise.all(operation));

    prisma.config.findUnique.mockImplementation(async ({ where }) =>
      configStore.has(where.key) ? { key: where.key, value: configStore.get(where.key) } : null);

    prisma.config.findMany.mockImplementation(async ({ where }) => {
      const prefix = where?.key?.startsWith || '';
      const out = [];
      for (const [key, value] of configStore.entries()) {
        if (!prefix || key.startsWith(prefix)) out.push({ key, value });
      }
      return out;
    });

    prisma.config.upsert.mockImplementation(async ({ where, create, update }) => {
      const value = configStore.has(where.key) ? update.value : create.value;
      configStore.set(where.key, value);
      return { key: where.key, value };
    });

    prisma.config.deleteMany.mockImplementation(async ({ where }) => {
      let count = 0;
      const keys = where?.key?.in
        ? where.key.in
        : typeof where?.key === 'string'
        ? [where.key]
        : [];
      for (const k of keys) {
        if (configStore.delete(k)) count += 1;
      }
      return { count };
    });

    prisma.auditLog.create.mockResolvedValue({ id: 'audit-1' });
  });

  test('email utils reject CRLF/control chars and mask short local parts safely', () => {
    expect(isValidEmail('user@example.com')).toBe(true);
    expect(isValidEmail('bad\r\n@example.com')).toBe(false);
    expect(isValidEmail('bad..dots@example.com')).toBe(false);
    expect(isValidEmail('.leading@example.com')).toBe(false);
    expect(maskEmail('a@example.com')).toBe('a***@example.com');
    expect(maskEmail('ab@example.com')).toBe('a***@example.com');
    expect(maskEmail('priya.sharma@example.com')).toBe('pr****@example.com');
  });

  test('POST /api/auth/register requires valid unique email and blocks takeover of existing passwordless accounts', async () => {
    // Missing email rejected
    const missingRes = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Asha Sen', mobile: '9876543210', password: 'Password@123' })
      .expect(400);
    expect(missingRes.body.error.code).toBe('INVALID_EMAIL');

    // Existing passwordless admin-created patient cannot be taken over via /register
    prisma.account.findUnique.mockResolvedValueOnce({
      id: 'existing-walkin',
      mobile: '+919876543210',
      role: 'PATIENT',
      passwordHash: null,
      email: 'realowner@example.com',
    });
    const takeoverRes = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Attacker',
        mobile: '9876543210',
        email: 'attacker@example.com',
        password: 'Password@123',
        acceptPolicy: true,
      })
      .expect(409);
    expect(takeoverRes.body.error.code).toBe('ACCOUNT_EXISTS');

    // Duplicate email rejected
    prisma.account.findUnique.mockResolvedValueOnce(null);
    prisma.account.findFirst.mockResolvedValueOnce({ id: 'other-acc', email: 'asha@example.com' });
    const dupRes = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Asha Sen',
        mobile: '9876543210',
        email: 'Asha@Example.com',
        password: 'Password@123',
        acceptPolicy: true,
      })
      .expect(409);
    expect(dupRes.body.error.code).toBe('EMAIL_TAKEN');

    // Valid registration normalizes email and saves on both Account and Patient
    prisma.account.findUnique.mockResolvedValueOnce(null);
    prisma.account.findFirst.mockResolvedValueOnce(null);
    prisma.account.create.mockImplementation(async ({ data }) => ({ id: 'acc-p1', ...data }));
    prisma.patient.findMany.mockResolvedValueOnce([]);
    prisma.patient.create.mockImplementation(async ({ data }) => ({ id: 'pat-1', ...data }));
    prisma.account.update.mockImplementation(async ({ where, data }) => ({
      id: where.id,
      mobile: '+919876543210',
      email: 'asha@example.com',
      role: 'PATIENT',
      verified: true,
      acceptedPolicyAt: new Date(),
      ...data,
    }));

    const okRes = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Asha Sen',
        mobile: '9876543210',
        email: '  Asha@Example.com ',
        password: 'Password@123',
        acceptPolicy: true,
      })
      .expect(201);

    expect(okRes.body.account.email).toBe('asha@example.com');
    expect(prisma.account.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ email: 'asha@example.com', role: 'PATIENT' }),
      })
    );
    expect(prisma.patient.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ email: 'asha@example.com' }),
      })
    );
  });

  test('Patient forgot-password verifies code, locks out after 5 wrong tries, revokes prior JWTs, and prevents reuse', async () => {
    const patientAccount = {
      id: 'acc-patient-1',
      role: 'PATIENT',
      mobile: '+919876543210',
      email: 'patient@example.com',
      passwordHash: await bcrypt.hash('OldPass@1', 10),
      verified: true,
      acceptedPolicyAt: new Date(),
      doctor: null,
      patients: [{ id: 'pat-1', name: 'Rahul Verma' }],
    };

    // Issue a session token BEFORE the password reset
    const preResetToken = signSession(patientAccount);
    await new Promise((r) => setTimeout(r, 15));

    prisma.account.findFirst.mockResolvedValueOnce(patientAccount);
    const reqRes = await request(app)
      .post('/api/auth/forgot-password/request')
      .send({ email: 'Patient@Example.com', role: 'PATIENT' })
      .expect(200);

    expect(reqRes.body.resetId).toBeTruthy();
    expect(reqRes.body.maskedEmail).toContain('@example.com');
    expect(reqRes.body.devCode).toMatch(/^\d{6}$/);
    expect(_outbox).toHaveLength(1);

    // Wrong code fails cleanly
    const wrongCode = reqRes.body.devCode === '000000' ? '111111' : '000000';
    const badCodeRes = await request(app)
      .post('/api/auth/forgot-password/reset')
      .send({ resetId: reqRes.body.resetId, code: wrongCode, newPassword: 'NewStrong@99' })
      .expect(400);
    expect(badCodeRes.body.error.code).toBe('RESET_CODE_INCORRECT');

    // Correct code succeeds, updates passwordHash, deletes reset row, and marks password changed
    let savedHash = null;
    prisma.account.findUnique.mockResolvedValueOnce(patientAccount);
    prisma.account.update.mockImplementation(async ({ data }) => {
      savedHash = data.passwordHash;
      return { ...patientAccount, ...data };
    });

    const resetRes = await request(app)
      .post('/api/auth/forgot-password/reset')
      .send({
        resetId: reqRes.body.resetId,
        code: reqRes.body.devCode,
        newPassword: 'NewStrong@99',
      })
      .expect(200);

    expect(resetRes.body.ok).toBe(true);
    expect(resetRes.body.role).toBe('PATIENT');
    expect(await bcrypt.compare('NewStrong@99', savedHash)).toBe(true);

    // Pre-reset token is now invalidated; a newly issued token works immediately
    expect(await verifySession(preResetToken)).toBeNull();
    await new Promise((r) => setTimeout(r, 15));
    const postResetToken = signSession(patientAccount);
    const verified = await verifySession(postResetToken);
    expect(verified).not.toBeNull();
    expect(verified.accountId).toBe(patientAccount.id);

    // Reusing the same reset session is blocked
    const reuseRes = await request(app)
      .post('/api/auth/forgot-password/reset')
      .send({
        resetId: reqRes.body.resetId,
        code: reqRes.body.devCode,
        newPassword: 'Another@99',
      })
      .expect(400);
    expect(reuseRes.body.error.code).toBe('INVALID_RESET_SESSION');
  });

  test('Locks out a reset session after 5 wrong code attempts and rejects expired codes', async () => {
    const patientAccount = {
      id: 'acc-lock-1',
      role: 'PATIENT',
      mobile: '+919876543211',
      email: 'lock@example.com',
      passwordHash: await bcrypt.hash('OldPass@1', 10),
      verified: true,
      acceptedPolicyAt: new Date(),
      doctor: null,
      patients: [{ id: 'pat-lock', name: 'Lock Test' }],
    };

    prisma.account.findFirst.mockResolvedValueOnce(patientAccount);
    const reqRes = await request(app)
      .post('/api/auth/forgot-password/request')
      .send({ email: 'lock@example.com', role: 'PATIENT' })
      .expect(200);

    const wrongCode = reqRes.body.devCode === '000000' ? '111111' : '000000';
    for (let i = 0; i < 4; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      const r = await request(app)
        .post('/api/auth/forgot-password/reset')
        .send({ resetId: reqRes.body.resetId, code: wrongCode, newPassword: 'NewStrong@99' })
        .expect(400);
      expect(r.body.error.code).toBe('RESET_CODE_INCORRECT');
    }

    // 5th wrong attempt triggers immediate lockout (429)
    const fifth = await request(app)
      .post('/api/auth/forgot-password/reset')
      .send({ resetId: reqRes.body.resetId, code: wrongCode, newPassword: 'NewStrong@99' })
      .expect(429);
    expect(fifth.body.error.code).toBe('RESET_MAX_ATTEMPTS');

    // Even the real code is rejected once locked out
    await request(app)
      .post('/api/auth/forgot-password/reset')
      .send({ resetId: reqRes.body.resetId, code: reqRes.body.devCode, newPassword: 'NewStrong@99' })
      .expect(429);

    // Expired code rejected and cleaned up
    const expiredKey = 'internal:pwreset:expired-id';
    configStore.set(expiredKey, {
      accountId: patientAccount.id,
      role: 'PATIENT',
      email: 'lock@example.com',
      codeHash: await bcrypt.hash('123456', 8),
      expiresAt: Date.now() - 1000,
      attempts: 0,
      maxAttempts: 5,
      consumed: false,
      createdAt: Date.now() - 60000,
    });
    const expRes = await request(app)
      .post('/api/auth/forgot-password/reset')
      .send({ resetId: 'expired-id', code: '123456', newPassword: 'NewStrong@99' })
      .expect(400);
    expect(expRes.body.error.code).toBe('RESET_CODE_EXPIRED');
    expect(configStore.has(expiredKey)).toBe(false);
  });

  test('Secondary family member email cannot reset an account that already has its own Account.email', async () => {
    prisma.account.findFirst.mockResolvedValueOnce(null);
    prisma.doctor.findFirst.mockResolvedValueOnce(null);
    prisma.patient.findFirst.mockResolvedValueOnce({
      id: 'pat-child',
      email: 'child@example.com',
      account: {
        id: 'acc-parent',
        role: 'PATIENT',
        email: 'parent@example.com',
        patients: [{ id: 'pat-parent', name: 'Parent' }],
      },
    });

    const res = await request(app)
      .post('/api/auth/forgot-password/request')
      .send({ email: 'child@example.com', role: 'PATIENT' })
      .expect(404);
    expect(res.body.error.code).toBe('EMAIL_NOT_FOUND');
  });

  test('Doctor forgot-password works for active doctors, blocks Admin/role mismatch/inactive, and allows email login', async () => {
    // Admin reset blocked
    await request(app)
      .post('/api/auth/forgot-password/request')
      .send({ email: 'admin@example.com', role: 'ADMIN' })
      .expect(403);

    const doctorAccount = {
      id: 'acc-doc-1',
      role: 'DOCTOR',
      mobile: '+919800000001',
      loginId: 'DOC001',
      email: 'dr.asha@arogyadisha.com',
      passwordHash: await bcrypt.hash('OldDoc@1', 10),
      verified: true,
      acceptedPolicyAt: new Date(),
      doctor: { id: 'doc-1', name: 'Dr. Asha Rao', active: true },
      patients: [],
    };

    // Role mismatch rejected
    prisma.account.findFirst.mockResolvedValueOnce(doctorAccount);
    const mismatchRes = await request(app)
      .post('/api/auth/forgot-password/request')
      .send({ email: 'dr.asha@arogyadisha.com', role: 'PATIENT' })
      .expect(403);
    expect(mismatchRes.body.error.code).toBe('ROLE_MISMATCH');

    // Valid doctor request & reset
    prisma.account.findFirst.mockResolvedValueOnce(doctorAccount);
    const reqRes = await request(app)
      .post('/api/auth/forgot-password/request')
      .send({ email: 'dr.asha@arogyadisha.com', role: 'DOCTOR' })
      .expect(200);

    let updatedHash = null;
    prisma.account.findUnique.mockResolvedValueOnce(doctorAccount);
    prisma.doctor.findUnique.mockResolvedValueOnce({ id: 'doc-1', active: true });
    prisma.account.update.mockImplementation(async ({ data }) => {
      updatedHash = data.passwordHash;
      return { ...doctorAccount, ...data };
    });

    const resetRes = await request(app)
      .post('/api/auth/forgot-password/reset')
      .send({
        resetId: reqRes.body.resetId,
        code: reqRes.body.devCode,
        newPassword: 'DocRegen#2027',
      })
      .expect(200);

    expect(resetRes.body.ok).toBe(true);
    expect(resetRes.body.role).toBe('DOCTOR');
    expect(await bcrypt.compare('DocRegen#2027', updatedHash)).toBe(true);

    // Doctor can now log in using registered email + new password
    prisma.account.findFirst.mockResolvedValueOnce({ ...doctorAccount, passwordHash: updatedHash });
    prisma.doctor.findUnique.mockResolvedValueOnce({ id: 'doc-1', active: true });
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({
        identifier: 'dr.asha@arogyadisha.com',
        password: 'DocRegen#2027',
        role: 'DOCTOR',
      })
      .expect(200);
    expect(loginRes.body.account.email).toBe('dr.asha@arogyadisha.com');
    expect(loginRes.headers['set-cookie']?.some((c) => c.startsWith(`${env.sessionCookieName}=`))).toBe(true);
  });

  test('sendViaSmtp rejects cleanly (does not hang) when remote SMTP server closes abruptly', async () => {
    const server = net.createServer((sock) => {
      sock.write('220 mock.smtp.local ESMTP\r\n');
      sock.once('data', () => {
        // Abruptly close mid-EHLO
        sock.destroy();
      });
    });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();

    try {
      await expect(
        sendViaSmtp({
          host: '127.0.0.1',
          port,
          secure: false,
          user: 'test@arogyadisha.com',
          pass: 'secret',
          from: 'ArogyaDisha <connect@arogyadisha.com>',
          to: 'user@example.com',
          subject: 'Reset Code — ArogyaDisha',
          text: 'Hello\n.DotLine\nCode: 123456',
          html: '<p>Code: 123456</p>',
        })
      ).rejects.toThrow(/SMTP/i);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
