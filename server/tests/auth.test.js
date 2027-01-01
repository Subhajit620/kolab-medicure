const bcrypt = require('bcryptjs');
const request = require('supertest');
const { app, prisma, uniqueMobile, uniqueEmail, makeSpecialityAndDoctor } = require('./helpers');

describe('Password Registration & Authentication', () => {
  test('full happy path: register -> session -> /me -> login', async () => {
    const agent = request.agent(app);
    const mobile = uniqueMobile();
    const email = uniqueEmail('happy');
    const password = 'Patient@123';

    const regRes = await agent.post('/api/auth/register').send({
      name: 'Priya Sharma',
      mobile,
      email,
      password,
    });
    expect(regRes.status).toBe(201);
    expect(regRes.body.account.mobile).toBe(mobile);
    expect(regRes.body.account.email).toBe(email);
    expect(regRes.body.account.role).toBe('PATIENT');
    expect(regRes.body.needsPolicyAcceptance).toBe(true);

    const meRes = await agent.get('/api/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.account.mobile).toBe(mobile);

    const acceptRes = await agent.post('/api/auth/accept-policy').send();
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.account.acceptedPolicy).toBe(true);

    const loginRes = await request(app).post('/api/auth/login').send({
      identifier: mobile,
      password,
      role: 'PATIENT',
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.account.mobile).toBe(mobile);
  });

  test('rejects invalid mobile, invalid email, and wrong password', async () => {
    const badMobile = await request(app).post('/api/auth/register').send({
      name: 'Test User',
      mobile: '123',
      email: uniqueEmail('badmob'),
      password: 'Password@123',
    });
    expect(badMobile.status).toBe(400);
    expect(badMobile.body.error.code).toBe('INVALID_MOBILE');

    const badEmail = await request(app).post('/api/auth/register').send({
      name: 'Test User',
      mobile: uniqueMobile(),
      email: 'not-an-email',
      password: 'Password@123',
    });
    expect(badEmail.status).toBe(400);
    expect(badEmail.body.error.code).toBe('INVALID_EMAIL');

    const mobile = uniqueMobile();
    await request(app).post('/api/auth/register').send({
      name: 'Wrong Pass User',
      mobile,
      email: uniqueEmail('wrongpass'),
      password: 'Correct@123',
      acceptPolicy: true,
    }).expect(201);

    const badLogin = await request(app).post('/api/auth/login').send({
      identifier: mobile,
      password: 'WrongPassword',
      role: 'PATIENT',
    });
    expect(badLogin.status).toBe(401);
    expect(badLogin.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  describe('Doctor authentication & role guards', () => {
    test('rejects login when doctor account is inactive', async () => {
      const mobile = uniqueMobile();
      const passwordHash = await bcrypt.hash('DocPass@123', 10);
      const account = await prisma.account.create({
        data: { mobile, email: uniqueEmail('inactivedoc'), passwordHash, role: 'DOCTOR', verified: true },
      });
      await makeSpecialityAndDoctor({ accountId: account.id, active: false });

      const res = await request(app).post('/api/auth/login').send({
        identifier: mobile,
        password: 'DocPass@123',
        role: 'DOCTOR',
      });
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('DOCTOR_INACTIVE');
    });

    test('allows registered active doctor to log into Doctor portal', async () => {
      const agent = request.agent(app);
      const mobile = uniqueMobile();
      const passwordHash = await bcrypt.hash('DocPass@123', 10);
      const account = await prisma.account.create({
        data: {
          mobile,
          loginId: `DOC_${mobile.slice(-5)}`,
          email: uniqueEmail('activedoc'),
          passwordHash,
          role: 'DOCTOR',
          verified: true,
          acceptedPolicyAt: new Date(),
        },
      });
      await makeSpecialityAndDoctor({ accountId: account.id, active: true });

      const loginRes = await agent.post('/api/auth/login').send({
        identifier: account.loginId,
        password: 'DocPass@123',
        role: 'DOCTOR',
      });
      expect(loginRes.status).toBe(200);
      expect(loginRes.body.account.role).toBe('DOCTOR');

      const docRes = await agent.get('/api/doctor/me');
      expect(docRes.status).toBe(200);
      expect(docRes.body.doctor.name).toBe('Dr. Test');
    });
  });
});
