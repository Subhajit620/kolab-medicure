const express = require('express');
const prisma = require('../db/prisma');
const { verifyWebhookSignature } = require('../integrations/payment');
const { recordCapturedPayment, paymentMatchesOrder } = require('./appointments');
const { audit } = require('../utils/audit');

const router = express.Router();

/**
 * Server-to-server payment gateway webhook (Razorpay-shaped). This is the
 * durable confirmation path - it works even if the patient's browser
 * closes right after paying, before the client-side callback fires.
 * Mounted with express.raw() in app.js so the signature can be verified
 * against the exact bytes Razorpay signed.
 */
router.post('/webhook', async (req, res, next) => {
  try {
    if (!Buffer.isBuffer(req.body)) {
      return res.status(400).json({ error: { message: 'Expected application/json raw payload', code: 'BAD_PAYLOAD' } });
    }
    const signature = req.headers['x-razorpay-signature'];
    const rawBody = req.body;
    if (!verifyWebhookSignature(rawBody, signature)) {
      return res.status(400).json({ error: { message: 'Invalid webhook signature', code: 'BAD_SIGNATURE' } });
    }

    let event;
    try {
      event = JSON.parse(rawBody.toString('utf8'));
    } catch {
      return res.status(400).json({ error: { message: 'Invalid webhook payload', code: 'BAD_PAYLOAD' } });
    }
    if (!['payment.captured', 'payment.failed'].includes(event?.event)) return res.json({ ok: true, ignored: true });
    const paymentEntity = event?.payload?.payment?.entity;
    if (typeof paymentEntity?.id !== 'string' || !paymentEntity.id ||
        typeof paymentEntity.order_id !== 'string' || !paymentEntity.order_id) {
      return res.status(400).json({ error: { message: 'Missing payment identifiers', code: 'BAD_PAYLOAD' } });
    }

    const payment = await prisma.payment.findFirst({ where: { gatewayOrderId: paymentEntity.order_id } });
    if (!payment) return res.json({ ok: true, ignored: true });

    const appt = await prisma.appointment.findUnique({
      where: { id: payment.appointmentId },
      include: { doctor: true, slot: true, patient: true, payment: { include: { promo: true } } },
    });
    if (!appt) return res.json({ ok: true, ignored: true });

    let refundStatus;
    if (event.event === 'payment.captured') {
      if (paymentEntity.status !== 'captured' || !paymentMatchesOrder(payment, paymentEntity)) {
        return res.status(400).json({ error: { message: 'Captured payment does not match the order', code: 'PAYMENT_MISMATCH' } });
      }
      ({ refundStatus } = await recordCapturedPayment(appt, paymentEntity.id));
    }
    // Note: Do not cancel the reservation on payment.failed — Razorpay allows the
    // patient to immediately retry with another method on the same order inside
    // Checkout while the slot lock is active; slotSweeper releases expired locks.

    await audit(null, 'PAYMENT_WEBHOOK', { appointmentId: appt.id, event: event.event, ...(refundStatus && { refundStatus }) });
    if (refundStatus === 'failed') return res.status(503).json({ ok: false, refundStatus });
    if (refundStatus) return res.json({ ok: true, refundStatus });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
