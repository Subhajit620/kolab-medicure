const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const request = require('supertest');
const { createApp } = require('../src/app');
const prisma = require('../src/db/prisma');

const app = createApp();

function uniqueMobile() {
  // +91 9 + 9 random digits = valid 10-digit-after-country-code mobile.
  const digits = crypto.randomInt(100000000, 999999999);
  return `+919${digits}`;
}

function uniqueEmail(prefix = 'patient') {
  return `${prefix}.${crypto.randomBytes(5).toString('hex')}@arogyadisha.test`;
}

/**
 * Provisions a fresh patient account (with no family profiles yet, matching
 * active-patient test fixtures) and logs in via password auth, returning a
 * cookie-persisting Supertest agent.
 */
async function loginAsNewPatient() {
  const agent = request.agent(app);
  const mobile = uniqueMobile();
  const email = uniqueEmail('patient');
  const password = 'TestPassword@123';
  const passwordHash = await bcrypt.hash(password, 10);

  await prisma.account.create({
    data: {
      mobile,
      email,
      passwordHash,
      role: 'PATIENT',
      verified: true,
      acceptedPolicyAt: new Date(),
    },
  });

  const loginRes = await agent.post('/api/auth/login').send({
    identifier: mobile,
    password,
    role: 'PATIENT',
  });
  if (loginRes.status !== 200) {
    throw new Error(`login failed: ${JSON.stringify(loginRes.body)}`);
  }

  return { agent, mobile, email, password, account: loginRes.body.account };
}

async function makeSpecialityAndDoctor(overrides = {}) {
  const speciality = await prisma.speciality.create({
    data: { name: `Test Speciality ${crypto.randomUUID()}`, keywords: [] },
  });
  const doctor = await prisma.doctor.create({
    data: {
      specialityId: speciality.id,
      name: 'Dr. Test',
      fee: 500,
      ...overrides,
    },
  });
  return { speciality, doctor };
}

async function makeFutureSlot(doctorId, { mode = 'VIDEO', hoursFromNow = 48 } = {}) {
  const start = new Date(Date.now() + hoursFromNow * 60 * 60 * 1000);
  const end = new Date(start.getTime() + 30 * 60 * 1000);
  return prisma.slot.create({ data: { doctorId, start, end, mode } });
}

async function registerPatientProfile(agent, overrides = {}) {
  const res = await agent.post('/api/patients').send({
    name: 'Test Patient',
    dob: '1990-01-01',
    gender: 'OTHER',
    ...overrides,
  });
  if (res.status !== 201) throw new Error(`patient registration failed: ${JSON.stringify(res.body)}`);
  return res.body.patient;
}

module.exports = {
  app,
  prisma,
  uniqueMobile,
  uniqueEmail,
  loginAsNewPatient,
  makeSpecialityAndDoctor,
  makeFutureSlot,
  registerPatientProfile,
};
