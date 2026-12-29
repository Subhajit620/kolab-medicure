jest.mock('../src/db/prisma', () => ({
  $transaction: jest.fn(),
  account: { findUnique: jest.fn() },
  appointment: { findUnique: jest.fn(), findFirst: jest.fn(), update: jest.fn() },
  auditLog: { create: jest.fn() },
  config: { findUnique: jest.fn(), findMany: jest.fn(), deleteMany: jest.fn(), upsert: jest.fn() },
  document: { findFirst: jest.fn(), deleteMany: jest.fn() },
  message: { findMany: jest.fn(), create: jest.fn() },
  patient: { findMany: jest.fn(), findUnique: jest.fn() },
  query: { findFirst: jest.fn() },
}));

const request = require('supertest');
const { createHmac } = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { createApp } = require('../src/app');
const { signSession } = require('../src/middleware/auth');
const env = require('../src/config/env');
const prisma = require('../src/db/prisma');
const { uploadFile } = require('../src/integrations/storage');

const app = createApp();
const patient = { id: 'patient-account', role: 'PATIENT' };
const doctor = { id: 'doctor-account', role: 'DOCTOR' };
const appointment = {
  id: 'appointment',
  mode: 'VIDEO',
  status: 'CONFIRMED',
  payment: { status: 'SUCCESS' },
  videoLink: 'https://legacy.example/room',
  slot: { start: new Date() },
  patient: { accountId: patient.id },
  doctor: { accountId: doctor.id },
};
const base = '/api/appointments/appointment';

function session(account) {
  prisma.account.findUnique.mockResolvedValue(account);
  return `${env.sessionCookieName}=${signSession(account)}`;
}

beforeEach(() => {
  jest.clearAllMocks();
  prisma.$transaction.mockImplementation((operation) =>
    typeof operation === 'function' ? operation(prisma) : Promise.all(operation));
  prisma.appointment.findUnique.mockResolvedValue(appointment);
  prisma.config.findUnique.mockResolvedValue(null);
  prisma.config.findMany.mockResolvedValue([]);
  prisma.document.findFirst.mockResolvedValue(null);
  prisma.query.findFirst.mockResolvedValue(null);
  prisma.patient.findMany.mockResolvedValue([]);
  prisma.message.findMany.mockResolvedValue([]);
  prisma.message.create.mockImplementation(async ({ data }) => ({ id: 'message', ...data }));
});

test.each(['PENDING_PAYMENT', 'COMPLETED', 'CANCELLED', 'NO_SHOW'])('accept endpoints leave %s appointments closed', async (status) => {
  prisma.appointment.findUnique.mockResolvedValue({ ...appointment, status, doctorId: 'doctor' });
  prisma.appointment.update.mockImplementation(async ({ where }) => {
    if (where.status !== status) throw Object.assign(new Error('No eligible appointment'), { code: 'P2025' });
    return { ...appointment, status: 'CONFIRMED' };
  });
  prisma.doctor = { findUnique: jest.fn().mockResolvedValue({ id: 'doctor' }) };
  const cookie = session(doctor);
  await request(app).patch(`${base}/accept`).set('Cookie', cookie).expect(409);
  await request(app).post('/api/doctor/appointments/appointment/accept').set('Cookie', cookie).expect(409);
});

test('a confirmed appointment without a successful payment does not grant media access', async () => {
  prisma.appointment.findUnique.mockResolvedValue({ ...appointment, payment: { status: 'CREATED' } });
  const cookie = session(doctor);
  await request(app).get(`${base}/join`).set('Cookie', cookie).expect(400);
  await request(app).get('/api/doctor/appointments/appointment/join').set('Cookie', cookie).expect(400);
});

test('only trusted browser origins can access HTTP routes with credentials', async () => {
  const [allowed] = env.clientOrigins;
  await request(app).get('/api/health').set('Origin', allowed)
    .expect(200).expect('Access-Control-Allow-Origin', allowed).expect('Access-Control-Allow-Credentials', 'true');
  await request(app).get('/api/health').set('Origin', 'https://untrusted.example').expect(403);
  await request(app).options('/api/health').set('Origin', 'https://untrusted.example')
    .set('Access-Control-Request-Method', 'GET').expect(403);
  await request(app).get('/api/health').expect(200);
});

test('an invalid appointment is rejected before creating a vault or attachment record', async () => {
  const account = { ...patient, activePatientId: 'profile' };
  prisma.patient.findUnique.mockResolvedValue({ id: account.activePatientId, accountId: account.id });
  prisma.appointment.findFirst.mockResolvedValue(null);
  await request(app).post('/api/patient-portal/documents').set('Cookie', session(account))
    .field('appointmentId', 'some-other-appointment').attach('file', Buffer.from('test'), 'fixture.pdf').expect(404);
  expect(prisma.config.upsert).not.toHaveBeenCalled();
});

test.each(['vault-id', 'attachment-id'])('deleting %s removes both sharing records', async (id) => {
  const account = { ...patient, activePatientId: 'profile' };
  const fileUrl = '/uploads/1786000000000-aabbccddeeff.pdf';
  prisma.patient.findUnique.mockResolvedValue({ id: account.activePatientId, accountId: account.id });
  prisma.config.findUnique.mockImplementation(async ({ where }) => where.key === 'patient_docs_profile'
    ? { value: [{ id: 'vault-id', fileUrl }, { id: 'other', fileUrl: '/uploads/1786000000000-abcdefabcdef.pdf' }] }
    : null);
  prisma.document.findFirst.mockResolvedValue({ fileUrl });
  await request(app).delete(`/api/patient-portal/documents/${id}`).set('Cookie', session(account)).expect(200);
  expect(prisma.document.deleteMany).toHaveBeenCalledWith({
    where: { appointment: { patientId: 'profile' }, fileUrl: { in: expect.arrayContaining([fileUrl]) } },
  });
  expect(prisma.config.upsert).toHaveBeenCalledWith(expect.objectContaining({
    update: { value: [expect.objectContaining({ id: 'other' })] },
  }));
});

test('logout revokes its cookie without revoking other sessions for the same account', async () => {
  const revoked = new Set();
  prisma.config.findUnique.mockImplementation(async ({ where }) => revoked.has(where.key) ? { key: where.key } : null);
  prisma.config.upsert.mockImplementation(async ({ where }) => { revoked.add(where.key); });
  const first = session(patient);
  const second = session(patient);
  await request(app).post('/api/auth/logout').set('Cookie', first).expect(200);
  await request(app).get(`${base}/join`).set('Cookie', first).expect(401);
  await request(app).get(`${base}/join`).set('Cookie', second).expect(200);
});

test('downloads require appointment ownership and serve active formats as attachments', async () => {
  const previous = env.mock.storage;
  env.mock.storage = true;
  let saved;
  try {
    saved = await uploadFile({ buffer: Buffer.from('fixture'), originalName: 'document.html' });
    prisma.document.findFirst.mockImplementation(async ({ where }) => {
      const owner = where.appointment?.patient?.accountId || where.appointment?.doctor?.accountId;
      return where.fileUrl.in.includes(saved.url) && [patient.id, doctor.id].includes(owner) ? { id: 'doc' } : null;
    });
    await request(app).get(saved.url).expect(401);
    await request(app).get(saved.url).set('Cookie', session({ id: 'other', role: 'PATIENT' })).expect(404);
    for (const account of [patient, doctor]) {
      await request(app).get(saved.url).set('Cookie', session(account))
        .expect(200).expect('Cache-Control', 'private, no-store').expect('X-Content-Type-Options', 'nosniff')
        .expect('Content-Type', 'application/octet-stream').expect('Content-Disposition', /^attachment/);
    }
  } finally {
    env.mock.storage = previous;
    if (saved) await fs.unlink(path.join(__dirname, '..', 'uploads', saved.key));
  }
});

test('requires a session for consultation metadata, chat and doctor join', async () => {
  await request(app).get(base).expect(401);
  await request(app).get(`${base}/join`).expect(401);
  await request(app).get(`${base}/messages`).expect(401);
  await request(app).post(`${base}/messages`).send({ body: 'Hello' }).expect(401);
  await request(app).get('/api/doctor/appointments/appointment/join').expect(401);
  expect(prisma.appointment.findUnique).not.toHaveBeenCalled();
});

test.each([
  { id: 'other-patient', role: 'PATIENT' },
  { id: 'other-doctor', role: 'DOCTOR' },
  { id: 'admin', role: 'ADMIN' },
])('denies consultation access for $id', async (account) => {
  const cookie = session(account);
  await request(app).get(`${base}/join`).set('Cookie', cookie).expect(403);
  await request(app).get(`${base}/messages`).set('Cookie', cookie).expect(403);
  await request(app).post(`${base}/messages`).set('Cookie', cookie).send({ body: 'Hello' }).expect(403);
  await request(app).get('/api/doctor/appointments/appointment/join').set('Cookie', cookie).expect(403);
  expect(prisma.message.create).not.toHaveBeenCalled();
});

test('issues expiring TURN credentials to an assigned participant during the window', async () => {
  const urls = process.env.CONSULTATION_TURN_URLS;
  const secret = process.env.CONSULTATION_TURN_SECRET;
  process.env.CONSULTATION_TURN_URLS = 'turns:relay.example.test:5349';
  process.env.CONSULTATION_TURN_SECRET = 'fixture-secret';
  try {
    const response = await request(app).get(`${base}/join`).set('Cookie', session(patient)).expect(200);
    const relay = response.body.iceServers.find((server) => Array.isArray(server.urls));
    const expires = Math.ceil(Date.parse(response.body.closesAt) / 1000) + 300;
    expect(relay).toEqual({
      urls: ['turns:relay.example.test:5349'],
      username: `${expires}:${patient.id}`,
      credential: createHmac('sha1', 'fixture-secret').update(`${expires}:${patient.id}`).digest('base64'),
    });
  } finally {
    if (urls === undefined) delete process.env.CONSULTATION_TURN_URLS;
    else process.env.CONSULTATION_TURN_URLS = urls;
    if (secret === undefined) delete process.env.CONSULTATION_TURN_SECRET;
    else process.env.CONSULTATION_TURN_SECRET = secret;
  }
});

test.each([patient, doctor])('uses the assigned participant role for $id', async (account) => {
  const cookie = session(account);
  const otherRole = account.role === 'PATIENT' ? 'DOCTOR' : 'PATIENT';
  const joined = await request(app).get(`${base}/join?role=${otherRole}`).set('Cookie', cookie).expect(200);
  expect(joined.body).toMatchObject({ role: account.role, ready: true, videoLink: '/consultation/appointment' });
  expect(joined.headers['cache-control']).toBe('no-store');
  await request(app).get(`${base}/messages?role=${otherRole}`).set('Cookie', cookie).expect(200);
  expect(prisma.message.findMany).toHaveBeenCalledWith(expect.objectContaining({
    where: { appointmentId: appointment.id, senderId: { not: `SYSTEM_${otherRole}` } },
  }));
  const sent = await request(app).post(`${base}/messages`).set('Cookie', cookie)
    .send({ body: 'Hello', role: otherRole }).expect(201);
  expect(sent.body.message).toMatchObject({ senderRole: account.role, senderId: account.id });
});

test.each([
  ['early', 'CONFIRMED', 16, false],
  ['late', 'CONFIRMED', -121, true],
  ['completed', 'COMPLETED', 0, true],
])('both join routes deny media entry when the appointment is %s', async (_, status, minutes, expired) => {
  prisma.appointment.findUnique.mockResolvedValue({
    ...appointment, status, slot: { start: new Date(Date.now() + minutes * 60_000) },
  });
  const cookie = session(doctor);
  for (const path of [`${base}/join`, '/api/doctor/appointments/appointment/join']) {
    const res = await request(app).get(path).set('Cookie', cookie).expect(200);
    expect(res.body).toMatchObject({ ready: false, expired });
    expect(res.body).not.toHaveProperty('iceServers');
  }
});

test('denies video join until account has accepted teleconsultation policy', async () => {
  const unacceptedPatient = { ...patient, acceptedPolicyAt: null };
  const unacceptedDoctor = { ...doctor, acceptedPolicyAt: null };
  await request(app).get(`${base}/join`).set('Cookie', session(unacceptedPatient)).expect(403);
  await request(app).get('/api/doctor/appointments/appointment/join').set('Cookie', session(unacceptedDoctor)).expect(403);
});
