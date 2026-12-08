jest.mock('../src/db/prisma', () => ({
  $transaction: jest.fn(),
  account: { findUnique: jest.fn() },
  appointment: { findUnique: jest.fn(), findFirst: jest.fn(), findMany: jest.fn() },
  auditLog: { create: jest.fn() },
  config: { findUnique: jest.fn(), findMany: jest.fn(), upsert: jest.fn() },
  document: { findFirst: jest.fn(), findMany: jest.fn(), create: jest.fn(), deleteMany: jest.fn() },
  doctor: { findFirst: jest.fn() },
  patient: { findMany: jest.fn(), findUnique: jest.fn() },
  prescription: { findFirst: jest.fn() },
  query: { findFirst: jest.fn() },
  report: { findFirst: jest.fn() },
}));

const fs = require('node:fs/promises');
const path = require('node:path');
const request = require('supertest');
const { createApp } = require('../src/app');
const { signSession } = require('../src/middleware/auth');
const env = require('../src/config/env');
const prisma = require('../src/db/prisma');

const app = createApp();

function session(account) {
  return `${env.sessionCookieName}=${signSession(account)}`;
}

describe('Family Report Library with visit-specific sharing', () => {
  const createdKeys = new Set();

  const familyAccount = { id: 'acc-family', role: 'PATIENT', activePatientId: 'pat-alex' };
  const drMehtaAccount = { id: 'acc-dr-mehta', role: 'DOCTOR' };
  const drRaoAccount = { id: 'acc-dr-rao', role: 'DOCTOR' };
  const drOutsiderAccount = { id: 'acc-dr-other', role: 'DOCTOR' };

  const patients = [
    { id: 'pat-alex', accountId: 'acc-family', name: 'Alex Sharma', dob: new Date('1990-05-10'), gender: 'MALE', city: 'Bengaluru' },
    { id: 'pat-jamie', accountId: 'acc-family', name: 'Jamie Sharma', dob: new Date('1992-08-22'), gender: 'FEMALE', city: 'Bengaluru' },
  ];

  const appointments = [
    {
      id: 'appt-alex-1',
      patientId: 'pat-alex',
      patient: { accountId: 'acc-family' },
      doctorId: 'doc-mehta',
      doctor: { accountId: 'acc-dr-mehta', name: 'Dr. Mehta', speciality: { name: 'General Medicine' } },
      slot: { start: new Date('2026-12-10T10:00:00Z') },
      mode: 'VIDEO',
      status: 'CONFIRMED',
      createdAt: new Date('2026-12-01T10:00:00Z'),
    },
    {
      id: 'appt-alex-2',
      patientId: 'pat-alex',
      patient: { accountId: 'acc-family' },
      doctorId: 'doc-rao',
      doctor: { accountId: 'acc-dr-rao', name: 'Dr. Rao', speciality: { name: 'Cardiology' } },
      slot: { start: new Date('2026-12-15T14:00:00Z') },
      mode: 'IN_CLINIC',
      status: 'COMPLETED',
      createdAt: new Date('2026-12-02T10:00:00Z'),
    },
    {
      id: 'appt-alex-cancelled',
      patientId: 'pat-alex',
      patient: { accountId: 'acc-family' },
      doctorId: 'doc-mehta',
      doctor: { accountId: 'acc-dr-mehta', name: 'Dr. Mehta', speciality: { name: 'General Medicine' } },
      slot: { start: new Date('2026-12-18T10:00:00Z') },
      mode: 'VIDEO',
      status: 'CANCELLED',
      createdAt: new Date('2026-12-03T10:00:00Z'),
    },
    {
      id: 'appt-jamie-1',
      patientId: 'pat-jamie',
      patient: { accountId: 'acc-family' },
      doctorId: 'doc-mehta',
      doctor: { accountId: 'acc-dr-mehta', name: 'Dr. Mehta', speciality: { name: 'General Medicine' } },
      slot: { start: new Date('2026-12-12T11:00:00Z') },
      mode: 'VIDEO',
      status: 'CONFIRMED',
      createdAt: new Date('2026-12-02T12:00:00Z'),
    },
  ];

  let configStore;
  let documentStore;
  let docSeq;
  let previousMockStorage;

  beforeEach(() => {
    jest.clearAllMocks();
    previousMockStorage = env.mock.storage;
    env.mock.storage = true;
    configStore = new Map();
    documentStore = [];
    docSeq = 1;

    const accounts = new Map([
      [familyAccount.id, familyAccount],
      [drMehtaAccount.id, drMehtaAccount],
      [drRaoAccount.id, drRaoAccount],
      [drOutsiderAccount.id, drOutsiderAccount],
    ]);

    prisma.$transaction.mockImplementation(async (fn) => (typeof fn === 'function' ? fn(prisma) : Promise.all(fn)));
    prisma.account.findUnique.mockImplementation(async ({ where }) => accounts.get(where.id) || null);
    prisma.auditLog.create.mockResolvedValue({ id: 'audit' });
    prisma.doctor.findFirst.mockResolvedValue(null);
    prisma.query.findFirst.mockResolvedValue(null);
    prisma.report.findFirst.mockResolvedValue(null);
    prisma.prescription.findFirst.mockResolvedValue(null);

    prisma.patient.findUnique.mockImplementation(async ({ where }) => patients.find((p) => p.id === where.id) || null);
    prisma.patient.findMany.mockImplementation(async ({ where } = {}) =>
      patients.filter((p) => {
        if (where?.accountId && p.accountId !== where.accountId) return false;
        if (where?.id && p.id !== where.id) return false;
        return true;
      })
    );

    prisma.config.findUnique.mockImplementation(async ({ where }) =>
      configStore.has(where.key) ? { key: where.key, value: configStore.get(where.key) } : null
    );
    prisma.config.findMany.mockImplementation(async ({ where } = {}) => {
      const results = [];
      for (const [key, value] of configStore.entries()) {
        if (where?.key?.in && !where.key.in.includes(key)) continue;
        if (where?.key?.startsWith && !key.startsWith(where.key.startsWith)) continue;
        results.push({ key, value });
      }
      return results;
    });
    prisma.config.upsert.mockImplementation(async ({ where, create, update }) => {
      const val = configStore.has(where.key) ? update.value : create.value;
      configStore.set(where.key, val);
      return { key: where.key, value: val };
    });

    const attachDocs = (appt) => ({
      ...appt,
      documents: documentStore.filter((d) => d.appointmentId === appt.id),
    });

    prisma.appointment.findUnique.mockImplementation(async ({ where }) => {
      const found = appointments.find((a) => a.id === where.id);
      return found ? attachDocs(found) : null;
    });
    prisma.appointment.findFirst.mockImplementation(async ({ where }) => {
      const found = appointments.find((a) => {
        if (where?.id && a.id !== where.id) return false;
        if (where?.patientId && a.patientId !== where.patientId) return false;
        return true;
      });
      return found ? attachDocs(found) : null;
    });
    prisma.appointment.findMany.mockImplementation(async ({ where } = {}) =>
      appointments
        .filter((a) => {
          if (where?.id?.in && !where.id.in.includes(a.id)) return false;
          if (where?.patientId?.in && !where.patientId.in.includes(a.patientId)) return false;
          if (typeof where?.patientId === 'string' && a.patientId !== where.patientId) return false;
          if (where?.status?.not && a.status === where.status.not) return false;
          return true;
        })
        .map(attachDocs)
    );

    const matchDocument = (doc, where = {}) => {
      const appt = appointments.find((a) => a.id === doc.appointmentId);
      if (where.id && typeof where.id === 'string' && doc.id !== where.id) return false;
      if (where.id?.in && !where.id.in.includes(doc.id)) return false;
      if (where.appointmentId && doc.appointmentId !== where.appointmentId) return false;
      if (where.fileUrl?.in && !where.fileUrl.in.includes(doc.fileUrl)) return false;
      if (where.appointment) {
        if (!appt) return false;
        if (where.appointment.patientId && typeof where.appointment.patientId === 'string' && appt.patientId !== where.appointment.patientId) {
          return false;
        }
        if (where.appointment.patientId?.in && !where.appointment.patientId.in.includes(appt.patientId)) return false;
        if (where.appointment.patient?.accountId && appt.patient.accountId !== where.appointment.patient.accountId) return false;
        if (where.appointment.doctor?.accountId && appt.doctor.accountId !== where.appointment.doctor.accountId) return false;
      }
      return true;
    };

    prisma.document.create.mockImplementation(async ({ data }) => {
      const row = { id: `doc-row-${docSeq++}`, uploadedAt: new Date(), ...data };
      documentStore.push(row);
      return row;
    });
    prisma.document.findFirst.mockImplementation(async ({ where } = {}) => {
      const found = documentStore.find((d) => matchDocument(d, where));
      if (!found) return null;
      const appt = appointments.find((a) => a.id === found.appointmentId);
      return { ...found, appointment: appt };
    });
    prisma.document.findMany.mockImplementation(async ({ where } = {}) =>
      documentStore.filter((d) => matchDocument(d, where))
    );
    prisma.document.deleteMany.mockImplementation(async ({ where } = {}) => {
      const before = documentStore.length;
      documentStore = documentStore.filter((d) => !matchDocument(d, where));
      return { count: before - documentStore.length };
    });
  });

  afterEach(async () => {
    env.mock.storage = previousMockStorage;
    for (const key of createdKeys) {
      // eslint-disable-next-line no-await-in-loop
      await fs.unlink(path.join(__dirname, '..', 'uploads', key)).catch(() => {});
    }
    createdKeys.clear();
  });

  function trackUrl(url) {
    if (typeof url === 'string' && url.startsWith('/uploads/')) {
      createdKeys.add(decodeURIComponent(url.slice('/uploads/'.length)));
    }
  }

  test('each report belongs to one patient, can be shared across multiple visits of that patient, and unsharing revokes only that visit doctor', async () => {
    const familyCookie = session(familyAccount);

    // 1. Upload CBC report for Alex (not shared yet)
    const uploadAlex = await request(app)
      .post('/api/patient-portal/reports')
      .set('Cookie', familyCookie)
      .field('patientId', 'pat-alex')
      .field('title', 'Complete Blood Count')
      .field('category', 'Lab Report')
      .attach('file', Buffer.from('%PDF-1.4 alex cbc'), 'cbc.pdf')
      .expect(201);

    const alexReport = uploadAlex.body.report;
    trackUrl(alexReport.fileUrl);
    expect(alexReport).toMatchObject({
      patientId: 'pat-alex',
      patientName: 'Alex Sharma',
      title: 'Complete Blood Count',
      sharedVisitCount: 0,
    });

    // Neither doctor can read the unshared report yet, while the family account can.
    await request(app).get(alexReport.fileUrl).set('Cookie', familyCookie).expect(200);
    await request(app).get(alexReport.fileUrl).set('Cookie', session(drMehtaAccount)).expect(404);
    await request(app).get(alexReport.fileUrl).set('Cookie', session(drRaoAccount)).expect(404);

    // 2. Upload MRI report for Jamie
    const uploadJamie = await request(app)
      .post('/api/patient-portal/reports')
      .set('Cookie', familyCookie)
      .field('patientId', 'pat-jamie')
      .field('title', 'Knee MRI')
      .field('category', 'Radiology / Scan (X-Ray, MRI, CT)')
      .attach('file', Buffer.from('%PDF-1.4 jamie mri'), 'mri.pdf')
      .expect(201);

    trackUrl(uploadJamie.body.report.fileUrl);

    // Family library lists both reports with accurate per-patient counts
    const allRes = await request(app).get('/api/patient-portal/reports?patientId=all').set('Cookie', familyCookie).expect(200);
    expect(allRes.body.reports).toHaveLength(2);
    expect(allRes.body.patients).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'pat-alex', reportCount: 1 }),
        expect.objectContaining({ id: 'pat-jamie', reportCount: 1 }),
      ])
    );

    // 3. Share Alex's single report across BOTH of Alex's visits (Dr. Mehta + Dr. Rao)
    const shareRes = await request(app)
      .put(`/api/patient-portal/reports/${alexReport.id}/shares`)
      .set('Cookie', familyCookie)
      .send({ appointmentIds: ['appt-alex-1', 'appt-alex-2'] })
      .expect(200);

    expect(shareRes.body.report.sharedVisitCount).toBe(2);
    expect(shareRes.body.report.sharedVisits.map((v) => v.appointmentId).sort()).toEqual(['appt-alex-1', 'appt-alex-2']);

    // Both visit doctors can now access the file; an unrelated doctor still cannot.
    await request(app).get(alexReport.fileUrl).set('Cookie', session(drMehtaAccount)).expect(200);
    await request(app).get(alexReport.fileUrl).set('Cookie', session(drRaoAccount)).expect(200);
    await request(app).get(alexReport.fileUrl).set('Cookie', session(drOutsiderAccount)).expect(404);

    // 4. Unshare from Visit 1 (Dr. Mehta) -> Dr. Mehta immediately loses access, Dr. Rao keeps access, report stays in library
    const unshareRes = await request(app)
      .delete(`/api/patient-portal/reports/${alexReport.id}/shares/appt-alex-1`)
      .set('Cookie', familyCookie)
      .expect(200);

    expect(unshareRes.body.report.sharedVisitCount).toBe(1);
    expect(unshareRes.body.report.sharedVisits[0].appointmentId).toBe('appt-alex-2');

    await request(app).get(alexReport.fileUrl).set('Cookie', session(drMehtaAccount)).expect(404);
    await request(app).get(alexReport.fileUrl).set('Cookie', session(drRaoAccount)).expect(200);
    await request(app).get(alexReport.fileUrl).set('Cookie', familyCookie).expect(200);

    // 5. Permanently delete Alex's report -> Dr. Rao also loses access and library removes it
    await request(app)
      .delete(`/api/patient-portal/reports/${alexReport.id}`)
      .set('Cookie', familyCookie)
      .expect(200);

    await request(app).get(alexReport.fileUrl).set('Cookie', session(drRaoAccount)).expect(404);
    const alexOnly = await request(app).get('/api/patient-portal/reports?patientId=pat-alex').set('Cookie', familyCookie).expect(200);
    expect(alexOnly.body.reports).toHaveLength(0);
  });

  test('blocks sharing one family member’s report with another family member’s visit or cancelled visits', async () => {
    const familyCookie = session(familyAccount);

    const uploadAlex = await request(app)
      .post('/api/patient-portal/reports')
      .set('Cookie', familyCookie)
      .field('patientId', 'pat-alex')
      .field('title', 'Lipid Profile')
      .attach('file', Buffer.from('%PDF-1.4 lipid'), 'lipid.pdf')
      .expect(201);

    const alexReport = uploadAlex.body.report;
    trackUrl(alexReport.fileUrl);

    // Cross-patient share via PUT /reports/:id/shares must fail with 403 CROSS_PATIENT_SHARE
    const crossPut = await request(app)
      .put(`/api/patient-portal/reports/${alexReport.id}/shares`)
      .set('Cookie', familyCookie)
      .send({ appointmentIds: ['appt-jamie-1'] })
      .expect(403);
    expect(crossPut.body.error.code).toBe('CROSS_PATIENT_SHARE');

    // Cross-patient share via POST /reports/:id/shares must also fail with 403
    const crossPost = await request(app)
      .post(`/api/patient-portal/reports/${alexReport.id}/shares`)
      .set('Cookie', familyCookie)
      .send({ appointmentId: 'appt-jamie-1' })
      .expect(403);
    expect(crossPost.body.error.code).toBe('CROSS_PATIENT_SHARE');

    // Sharing to a CANCELLED visit must fail with 400 INVALID_APPOINTMENT_STATUS
    const cancelledRes = await request(app)
      .put(`/api/patient-portal/reports/${alexReport.id}/shares`)
      .set('Cookie', familyCookie)
      .send({ appointmentIds: ['appt-alex-cancelled'] })
      .expect(400);
    expect(cancelledRes.body.error.code).toBe('INVALID_APPOINTMENT_STATUS');
  });

  test('supports sharing from library on an appointment and unsharing via appointment endpoint without deleting from library', async () => {
    const familyCookie = session(familyAccount);

    const uploadAlex = await request(app)
      .post('/api/patient-portal/reports')
      .set('Cookie', familyCookie)
      .field('patientId', 'pat-alex')
      .field('title', 'ECG Report')
      .attach('file', Buffer.from('%PDF-1.4 ecg'), 'ecg.pdf')
      .expect(201);

    const alexReport = uploadAlex.body.report;
    trackUrl(alexReport.fileUrl);

    // Share directly to Visit 1 via /appointments/:id/documents/share
    const shared = await request(app)
      .post('/api/appointments/appt-alex-1/documents/share')
      .set('Cookie', familyCookie)
      .send({ reportIds: [alexReport.id] })
      .expect(201);

    expect(shared.body.documents).toHaveLength(1);
    const attachedDocId = shared.body.documents[0].id;

    // Remove from Visit 1 via DELETE /appointments/:id/documents/:docId
    await request(app)
      .delete(`/api/appointments/appt-alex-1/documents/${attachedDocId}`)
      .set('Cookie', familyCookie)
      .expect(200);

    // Report still exists in Alex's library with 0 shared visits, and file is still readable by the family account
    const library = await request(app).get('/api/patient-portal/reports?patientId=pat-alex').set('Cookie', familyCookie).expect(200);
    expect(library.body.reports).toHaveLength(1);
    expect(library.body.reports[0].sharedVisitCount).toBe(0);
    await request(app).get(alexReport.fileUrl).set('Cookie', familyCookie).expect(200);
    await request(app).get(alexReport.fileUrl).set('Cookie', session(drMehtaAccount)).expect(404);
  });
});
