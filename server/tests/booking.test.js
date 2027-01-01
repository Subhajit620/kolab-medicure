const {
  app, prisma, loginAsNewPatient, makeSpecialityAndDoctor, makeFutureSlot, registerPatientProfile,
} = require('./helpers');
const request = require('supertest');
const { createHmac } = require('node:crypto');
const env = require('../src/config/env');
const { sweepExpiredLocks } = require('../src/jobs/slotSweeper');

async function bookVideo() {
  const { doctor } = await makeSpecialityAndDoctor();
  const slot = await makeFutureSlot(doctor.id);
  const patient = await loginAsNewPatient();
  await registerPatientProfile(patient.agent);
  const { body } = await patient.agent.post('/api/appointments/book')
    .send({ doctorId: doctor.id, slotId: slot.id, mode: 'VIDEO' }).expect(201);
  expect(body).toMatchObject({ status: 'PENDING_PAYMENT', paymentRequired: true });
  return { ...body, slot, patient };
}

describe('Slot lock + payment path', () => {
  test('booking locks the slot, and a second patient cannot book the same slot', async () => {
    const { doctor } = await makeSpecialityAndDoctor();
    const slot = await makeFutureSlot(doctor.id, { mode: 'VIDEO' });

    const patientA = await loginAsNewPatient();
    await registerPatientProfile(patientA.agent);

    const bookRes = await patientA.agent.post('/api/appointments/book').send({
      doctorId: doctor.id,
      slotId: slot.id,
      mode: 'VIDEO',
      symptoms: 'Fever for two days',
    });
    expect(bookRes.status).toBe(201);
    expect(bookRes.body.appointmentId).toBeTruthy();

    const lockedSlot = await prisma.slot.findUnique({ where: { id: slot.id } });
    expect(lockedSlot.status).toBe('LOCKED');

    // A second, different patient racing for the same slot must be rejected.
    const patientB = await loginAsNewPatient();
    await registerPatientProfile(patientB.agent);
    const secondAttempt = await patientB.agent.post('/api/appointments/book').send({
      doctorId: doctor.id,
      slotId: slot.id,
      mode: 'VIDEO',
    });
    expect(secondAttempt.status).toBe(409);
    expect(secondAttempt.body.error.code).toBe('SLOT_UNAVAILABLE');

    // DB-level guarantee: at most one appointment can ever reference this slot.
    const appointmentsForSlot = await prisma.appointment.count({ where: { slotId: slot.id } });
    expect(appointmentsForSlot).toBe(1);
  });

  test('successful payment confirms the appointment and books the slot', async () => {
    const { doctor } = await makeSpecialityAndDoctor();
    const slot = await makeFutureSlot(doctor.id, { mode: 'VIDEO' });
    const patient = await loginAsNewPatient();
    await registerPatientProfile(patient.agent);

    const bookRes = await patient.agent.post('/api/appointments/book').send({
      doctorId: doctor.id, slotId: slot.id, mode: 'VIDEO',
    });
    const { appointmentId } = bookRes.body;

    const confirmRes = await patient.agent.post(`/api/appointments/${appointmentId}/confirm-payment`).send({
      gatewayPaymentId: 'pay_test_1', gatewayOrderId: bookRes.body.order.id, mockOutcome: 'success',
    });
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.appointment.status).toBe('CONFIRMED');
    expect(confirmRes.body.appointment.videoLink).toBeTruthy(); // video room created on confirm

    const bookedSlot = await prisma.slot.findUnique({ where: { id: slot.id } });
    expect(bookedSlot.status).toBe('BOOKED');
  });

  test('failed payment releases the slot back to AVAILABLE, and it can be rebooked', async () => {
    const { doctor } = await makeSpecialityAndDoctor({ clinicFee: 400 });
    const slot = await makeFutureSlot(doctor.id, { mode: 'IN_CLINIC' });
    const patient = await loginAsNewPatient();
    await registerPatientProfile(patient.agent);

    const bookRes = await patient.agent.post('/api/appointments/book').send({
      doctorId: doctor.id, slotId: slot.id, mode: 'IN_CLINIC',
    });
    const { appointmentId } = bookRes.body;

    const confirmRes = await patient.agent.post(`/api/appointments/${appointmentId}/confirm-payment`).send({
      gatewayPaymentId: 'pay_test_2', gatewayOrderId: bookRes.body.order.id, mockOutcome: 'failure',
    });
    expect(confirmRes.status).toBe(400);

    const releasedSlot = await prisma.slot.findUnique({ where: { id: slot.id } });
    expect(releasedSlot.status).toBe('AVAILABLE');

    const cancelledAppt = await prisma.appointment.findUnique({ where: { id: appointmentId } });
    expect(cancelledAppt.status).toBe('CANCELLED');

    // The now-available slot can be booked by someone else.
    const otherPatient = await loginAsNewPatient();
    await registerPatientProfile(otherPatient.agent);
    const rebookRes = await otherPatient.agent.post('/api/appointments/book').send({
      doctorId: doctor.id, slotId: slot.id, mode: 'IN_CLINIC',
    });
    expect(rebookRes.status).toBe(201);
  });

  test('a different checkout order cannot confirm or cancel a reservation', async () => {
    const booking = await bookVideo();
    await booking.patient.agent.post(`/api/appointments/${booking.appointmentId}/confirm-payment`)
      .send({ gatewayPaymentId: 'pay_wrong_order', gatewayOrderId: 'another-order', mockOutcome: 'success' })
      .expect(400);
    expect(await prisma.appointment.findUnique({ where: { id: booking.appointmentId } }))
      .toMatchObject({ status: 'PENDING_PAYMENT' });
  });

  test('unsigned webhooks fail closed and signed intermediate events leave the booking pending', async () => {
    const booking = await bookVideo();
    const original = env.razorpay.webhookSecret;
    const payload = (event, status) => JSON.stringify({
      event,
      payload: { payment: { entity: { order_id: booking.order.id, id: 'pay_webhook', status, amount: booking.order.amount, currency: 'INR' } } },
    });
    const webhook = (body, signature) => request(app).post('/api/payments/webhook')
      .set('Content-Type', 'application/json').set('X-Razorpay-Signature', signature).send(body);
    try {
      env.razorpay.webhookSecret = '';
      await webhook(payload('payment.captured', 'captured'), '').expect(400);
      env.razorpay.webhookSecret = 'test-webhook-secret';
      const sign = (body) => createHmac('sha256', env.razorpay.webhookSecret).update(body).digest('hex');
      const authorized = payload('payment.authorized', 'authorized');
      await webhook(authorized, sign(authorized)).expect(200);
      expect(await prisma.appointment.findUnique({ where: { id: booking.appointmentId } }))
        .toMatchObject({ status: 'PENDING_PAYMENT' });
      const captured = payload('payment.captured', 'captured');
      await webhook(captured, sign(captured)).expect(200);
      await webhook(captured, sign(captured)).expect(200);
      expect(await prisma.appointment.findUnique({ where: { id: booking.appointmentId } }))
        .toMatchObject({ status: 'CONFIRMED' });
    } finally {
      env.razorpay.webhookSecret = original;
    }
  });

  test('the expiry job cannot release a slot after its stale appointment snapshot is confirmed', async () => {
    const booking = await bookVideo();
    await prisma.slot.update({
      where: { id: booking.slot.id },
      data: { lockExpiresAt: new Date(Date.now() - 1000) },
    });
    const stale = await prisma.appointment.findUnique({
      where: { id: booking.appointmentId },
      include: { slot: true },
    });
    await booking.patient.agent.post(`/api/appointments/${booking.appointmentId}/confirm-payment`)
      .send({ gatewayPaymentId: 'pay_before_expiry', gatewayOrderId: booking.order.id, mockOutcome: 'success' })
      .expect(200);
    const lookup = jest.spyOn(prisma.appointment, 'findMany').mockResolvedValueOnce([stale]);
    try {
      await sweepExpiredLocks();
    } finally {
      lookup.mockRestore();
    }
    expect(await prisma.slot.findUnique({ where: { id: booking.slot.id } })).toMatchObject({ status: 'BOOKED' });
    expect(await prisma.appointment.findUnique({ where: { id: booking.appointmentId } })).toMatchObject({ status: 'CONFIRMED' });
  });

  test('the expiry job releases an unpaid reservation with a matching expired lock', async () => {
    const booking = await bookVideo();
    await prisma.slot.update({
      where: { id: booking.slot.id },
      data: { lockExpiresAt: new Date(Date.now() - 1000) },
    });
    await sweepExpiredLocks();
    expect(await prisma.slot.findUnique({ where: { id: booking.slot.id } })).toMatchObject({ status: 'AVAILABLE' });
    expect(await prisma.appointment.findUnique({ where: { id: booking.appointmentId } })).toMatchObject({ status: 'CANCELLED' });
  });

  test('an appointment with a zero fee confirms without creating a gateway order', async () => {
    const { doctor } = await makeSpecialityAndDoctor({ clinicFee: 0 });
    const slot = await makeFutureSlot(doctor.id, { mode: 'IN_CLINIC' });
    const patient = await loginAsNewPatient();
    await registerPatientProfile(patient.agent);
    const response = await patient.agent.post('/api/appointments/book')
      .send({ doctorId: doctor.id, slotId: slot.id, mode: 'IN_CLINIC' }).expect(201);
    expect(response.body).toMatchObject({ status: 'CONFIRMED', amountDue: 0, paymentRequired: false });
    expect(response.body).not.toHaveProperty('order');
    expect(await prisma.payment.findUnique({ where: { appointmentId: response.body.appointmentId } }))
      .toMatchObject({ status: 'SUCCESS', gateway: 'complimentary', gatewayOrderId: null });
  });

  test('when Razorpay payments are paused, paid bookings confirm immediately with no refund needed on cancel', async () => {
    const originalPaused = env.paymentPaused;
    env.paymentPaused = true;
    try {
      const { doctor } = await makeSpecialityAndDoctor({ fee: 599 });
      const slot = await makeFutureSlot(doctor.id, { mode: 'VIDEO' });
      const patient = await loginAsNewPatient();
      await registerPatientProfile(patient.agent);

      const preview = await patient.agent
        .get('/api/appointments/promo/preview')
        .query({ doctorId: doctor.id, mode: 'VIDEO' })
        .expect(200);
      expect(preview.body).toMatchObject({ paymentPaused: true, finalAmount: 0 });

      const response = await patient.agent.post('/api/appointments/book')
        .send({ doctorId: doctor.id, slotId: slot.id, mode: 'VIDEO', symptoms: 'Checkup' })
        .expect(201);
      expect(response.body).toMatchObject({
        status: 'CONFIRMED',
        amountDue: 0,
        paymentRequired: false,
        paymentPaused: true,
      });
      expect(response.body).not.toHaveProperty('order');

      expect(await prisma.slot.findUnique({ where: { id: slot.id } })).toMatchObject({ status: 'BOOKED' });
      expect(await prisma.payment.findUnique({ where: { appointmentId: response.body.appointmentId } }))
        .toMatchObject({ status: 'SUCCESS', gateway: 'payment_paused', gatewayOrderId: null });

      const { cancelAppointment } = require('../src/utils/appointmentTransitions');
      const { reconcileCancelledRefund } = require('../src/utils/cancelledAppointmentRefund');
      const bookedAppt = await prisma.appointment.findUnique({ where: { id: response.body.appointmentId } });
      await cancelAppointment(bookedAppt);
      const refundStatus = await reconcileCancelledRefund(bookedAppt.id);
      expect(refundStatus).toBe('not_needed');
      expect(await prisma.slot.findUnique({ where: { id: slot.id } })).toMatchObject({ status: 'AVAILABLE' });
    } finally {
      env.paymentPaused = originalPaused;
    }
  });

  test('a promo code updates the fee shown before commit, and an expired code is rejected', async () => {
    const { doctor } = await makeSpecialityAndDoctor({ fee: 1000 });
    await prisma.promoCode.create({
      data: { code: `SAVE20_${Date.now()}`, discountPct: 20, expiry: new Date(Date.now() + 86400000), maxUses: 10 },
    });
    const expired = await prisma.promoCode.create({
      data: { code: `OLD5_${Date.now()}`, discountPct: 5, expiry: new Date(Date.now() - 86400000) },
    });

    const validCode = (await prisma.promoCode.findFirst({ where: { discountPct: 20 }, orderBy: { createdAt: 'desc' } })).code;

    const preview = await request(app).get('/api/appointments/promo/preview').query({ code: validCode, doctorId: doctor.id });
    // No auth cookie -> should still require auth
    expect(preview.status).toBe(401);

    const patient = await loginAsNewPatient();
    const validPreview = await patient.agent.get('/api/appointments/promo/preview').query({ code: validCode, doctorId: doctor.id });
    expect(validPreview.status).toBe(200);
    expect(validPreview.body.state).toBe('valid');
    expect(Number(validPreview.body.finalAmount)).toBe(800);

    const expiredPreview = await patient.agent.get('/api/appointments/promo/preview').query({ code: expired.code, doctorId: doctor.id });
    expect(expiredPreview.body.state).toBe('expired');

    const invalidPreview = await patient.agent.get('/api/appointments/promo/preview').query({ code: 'DOES_NOT_EXIST', doctorId: doctor.id });
    expect(invalidPreview.body.state).toBe('invalid');
  });
});
