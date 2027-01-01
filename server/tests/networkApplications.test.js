const bcrypt = require('bcryptjs');
const request = require('supertest');
const { app, prisma, uniqueMobile, uniqueEmail } = require('./helpers');

describe('Join ArogyaDisha Network Partner Applications', () => {
  let adminAgent;
  const createdIds = [];

  beforeAll(async () => {
    adminAgent = request.agent(app);
    const adminMobile = '+919999999999';
    const adminPassword = 'AdminTest@123';
    const passwordHash = await bcrypt.hash(adminPassword, 10);

    let adminAccount = await prisma.account.findUnique({ where: { mobile: adminMobile } });
    if (!adminAccount) {
      adminAccount = await prisma.account.create({
        data: {
          mobile: adminMobile,
          loginId: 'ADMIN_TEST',
          passwordHash,
          role: 'ADMIN',
          verified: true,
          acceptedPolicyAt: new Date(),
        },
      });
    } else {
      await prisma.account.update({
        where: { id: adminAccount.id },
        data: { role: 'ADMIN', passwordHash, verified: true, acceptedPolicyAt: new Date() },
      });
    }

    await adminAgent
      .post('/api/auth/login')
      .send({ identifier: adminMobile, password: adminPassword, role: 'ADMIN' })
      .expect(200);
  });

  afterAll(async () => {
    if (createdIds.length > 0) {
      await prisma.config.deleteMany({
        where: { key: { in: createdIds.map((id) => `internal:partner-app:${id}`) } },
      });
    }
  });

  test('validates required partner fields, blocks duplicates, and lets admin approve & delete', async () => {
    // Rejects invalid email
    const badEmail = await request(app)
      .post('/api/network/apply')
      .send({
        partnerType: 'Doctor',
        name: 'Dr. Test Partner',
        email: 'bad-email',
        mobile: '9876543210',
        registrationNo: 'WBMC-12345',
        city: 'Kolkata',
      })
      .expect(400);
    expect(badEmail.body.error.code).toBe('INVALID_EMAIL');

    // Accepts valid pharmacy partner submission
    const email = uniqueEmail('partner');
    const mobile = uniqueMobile();
    const okRes = await request(app)
      .post('/api/network/apply')
      .send({
        partnerType: 'Pharmacy Partner',
        name: 'CarePlus Medicos',
        email,
        mobile,
        speciality: 'Retail Pharmacy & Home Delivery',
        registrationNo: 'DL-20B-9941',
        city: 'Kolkata',
        state: 'West Bengal',
      })
      .expect(201);

    expect(okRes.body.ok).toBe(true);
    expect(okRes.body.application.reference).toMatch(/^AD-NET-[A-F0-9]{6}$/);
    expect(okRes.body.application.status).toBe('PENDING');
    createdIds.push(okRes.body.application.id);

    // Rejects duplicate pending submission for same contact + category
    const dupRes = await request(app)
      .post('/api/network/apply')
      .send({
        partnerType: 'Pharmacy Partner',
        name: 'CarePlus Medicos',
        email,
        mobile,
        registrationNo: 'DL-20B-9941',
        city: 'Kolkata',
      })
      .expect(409);
    expect(dupRes.body.error.code).toBe('DUPLICATE_APPLICATION');

    // Admin lists and approves the application
    const listRes = await adminAgent.get('/api/admin/partner-applications').expect(200);
    const found = listRes.body.applications.find((a) => a.id === okRes.body.application.id);
    expect(found).toBeTruthy();

    const approveRes = await adminAgent
      .patch(`/api/admin/partner-applications/${okRes.body.application.id}/status`)
      .send({ status: 'APPROVED' })
      .expect(200);
    expect(approveRes.body.application.status).toBe('APPROVED');

    // Admin deletes the application cleanly
    await adminAgent.delete(`/api/admin/partner-applications/${okRes.body.application.id}`).expect(200);
  });
});
