jest.mock('../src/integrations/genAi', () => ({ askGenAi: jest.fn() }));

const request = require('supertest');
const { app, prisma, loginAsNewPatient, registerPatientProfile, makeSpecialityAndDoctor, makeFutureSlot, uniqueMobile } = require('./helpers');
const env = require('../src/config/env');
const { signSession } = require('../src/middleware/auth');
const { askGenAi } = require('../src/integrations/genAi');

function cookie(account) {
  return `${env.sessionCookieName}=${signSession(account)}`;
}

async function makeConsultation() {
  const { agent, account } = await loginAsNewPatient();
  const patient = await registerPatientProfile(agent);
  const clinician = await prisma.account.create({ data: { role: 'DOCTOR', mobile: uniqueMobile() } });
  const { doctor } = await makeSpecialityAndDoctor({ accountId: clinician.id });
  const slot = await makeFutureSlot(doctor.id, { hoursFromNow: 0.1 });
  const appointment = await prisma.appointment.create({
    data: {
      mode: 'VIDEO', status: 'CONFIRMED', slotId: slot.id, doctorId: doctor.id, patientId: patient.id,
      payment: { create: { originalAmount: 0, amount: 0, status: 'SUCCESS' } },
    },
  });
  return { agent, account, patient, clinician, appointment };
}

test('blank charts do not create readings, and only recorded vitals are shared during a consultation', async () => {
  const { agent, patient, clinician, appointment } = await makeConsultation();
  const key = `patient_readings_${patient.id}`;
  const empty = await agent.get('/api/patient-portal/vitals').expect(200);
  expect(empty.body).toMatchObject({ readings: [], snapshot: { bp: null, temp: null, updatedAt: null } });
  expect(await prisma.config.findUnique({ where: { key } })).toBeNull();

  await prisma.config.create({
    data: {
      key,
      value: [{ id: '1', date: '2026-11-20', paramName: 'Temperature (Deg Farenheit)', value: '98.6', timestamp: 1 }],
    },
  });
  await agent.put('/api/patient-portal/vitals/snapshot').send({}).expect(400);
  const saved = await agent.put('/api/patient-portal/vitals/snapshot').send({ temp: '97.5' }).expect(200);
  expect(saved.body.snapshot).toMatchObject({ temp: '97.5', pulse: null, bp: null });
  const history = await agent.get('/api/patient-portal/vitals').expect(200);
  expect(history.body.readings).toHaveLength(1);
  const path = `/api/appointments/${appointment.id}/vitals`;
  await request(app).get(path).set('Cookie', cookie(clinician)).expect(200)
    .expect(({ body }) => expect(body.snapshot).toMatchObject({ temp: '97.5', pulse: null }));
  const outsider = await loginAsNewPatient();
  await outsider.agent.get(path).expect(403);

  await agent.delete(`/api/patient-portal/vitals/readings/${history.body.readings[0].id}`).expect(200);
  await request(app).get(path).set('Cookie', cookie(clinician)).expect(200)
    .expect(({ body }) => expect(body.snapshot).toMatchObject({ temp: null, updatedAt: null }));
});

test('AI validates the signed-in doctor before calling the provider', async () => {
  askGenAi.mockClear().mockResolvedValue('fixture');
  const { agent, clinician } = await makeConsultation();
  const path = '/api/doctor/ask-ai';
  await request(app).post(path).send({ question: 'Test' }).expect(401);
  await agent.post(path).send({ question: 'Test' }).expect(403);
  expect(askGenAi).not.toHaveBeenCalled();
  await request(app).post(path).set('Cookie', cookie(clinician)).send({ question: 'Test' }).expect(200);
  expect(askGenAi).toHaveBeenCalledTimes(1);
});

test('the prescription endpoint rejects incomplete medication entries before saving', async () => {
  const { clinician, appointment } = await makeConsultation();
  const path = `/api/doctor/appointments/${appointment.id}/prescription`;
  await request(app).post(path).set('Cookie', cookie(clinician)).send({ medicines: [{ name: 'Fixture' }] }).expect(400);
  expect(await prisma.prescription.findUnique({ where: { appointmentId: appointment.id } })).toBeNull();
  await request(app).post(path).set('Cookie', cookie(clinician)).send({
    medicines: [{ name: ' Fixture ', dosage: ' dose ', frequency: ' schedule ', duration: ' duration ' }],
  }).expect(201).expect(({ body }) => expect(body.prescription.medicines[0]).toMatchObject({
    name: 'Fixture', dosage: 'dose', frequency: 'schedule', duration: 'duration',
  }));
});
