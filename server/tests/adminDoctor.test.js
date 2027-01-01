const bcrypt = require('bcryptjs');
const request = require('supertest');
const { app, prisma, makeSpecialityAndDoctor } = require('./helpers');

describe('Admin Doctor Management', () => {
  let adminAgent;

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

    const loginRes = await adminAgent.post('/api/auth/login').send({
      identifier: adminMobile,
      password: adminPassword,
      role: 'ADMIN',
    });
    if (loginRes.status !== 200) {
      throw new Error(`admin login failed: ${JSON.stringify(loginRes.body)}`);
    }
  });

  test('admin can delete a doctor and their associated slots', async () => {
    const { doctor } = await makeSpecialityAndDoctor();

    // Create a slot for this doctor
    await prisma.slot.create({
      data: {
        doctorId: doctor.id,
        start: new Date(Date.now() + 86400000),
        end: new Date(Date.now() + 86400000 + 1800000),
        mode: 'VIDEO',
        status: 'AVAILABLE',
      },
    });

    const deleteRes = await adminAgent.delete(`/api/admin/doctors/${doctor.id}`);
    expect(deleteRes.status).toBe(200);
    expect(deleteRes.body.ok).toBe(true);

    const checkDoctor = await prisma.doctor.findUnique({ where: { id: doctor.id } });
    expect(checkDoctor).toBeNull();

    const checkSlots = await prisma.slot.findMany({ where: { doctorId: doctor.id } });
    expect(checkSlots.length).toBe(0);
  });
});
