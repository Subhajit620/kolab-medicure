const prisma = require('../db/prisma');
const env = require('../config/env');
const { listPaymentRefunds, refundPayment } = require('../integrations/payment');

async function reconcileCancelledRefund(appointmentId) {
  try {
    return await prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({ where: { appointmentId } });
      if (payment?.status === 'REFUNDED') return 'processed';
      if (payment?.status !== 'SUCCESS' || Number(payment.amount) <= 0) return 'not_needed';
      if (payment.gateway === 'payment_paused' || payment.gateway === 'complimentary') return 'not_needed';
      if (payment.gateway !== 'razorpay' || !payment.gatewayPaymentId) return 'manual';

      // Serialize refund attempts across callers. After acquiring the row lock,
      // reconcile with the gateway before submitting any new refund.
      const { count } = await tx.payment.updateMany({
        where: { id: payment.id, status: 'SUCCESS', appointment: { status: 'CANCELLED' } },
        data: { status: 'SUCCESS' },
      });
      if (!count) {
        const latest = await tx.payment.findUnique({ where: { appointmentId } });
        return latest?.status === 'REFUNDED' ? 'processed' : 'not_needed';
      }

      const total = Math.round(Number(payment.amount) * 100);
      const refunds = await listPaymentRefunds(payment.gatewayPaymentId);
      const processed = refunds.filter((refund) => refund.status === 'processed')
        .reduce((amount, refund) => amount + Number(refund.amount), 0);
      if (refunds.some((refund) => refund.status === 'pending')) return 'pending';
      if (processed < total) {
        const refund = await refundPayment(payment.gatewayPaymentId, { amountInPaise: total - processed });
        if (refund.mocked && (env.nodeEnv === 'production' || !payment.gatewayOrderId?.startsWith('order_mock_'))) {
          return 'failed';
        }
        if (refund.status === 'pending') return 'pending';
        if (refund.status !== 'processed' || Number(refund.amount) + processed < total) return 'failed';
      }
      await tx.payment.update({ where: { id: payment.id }, data: { status: 'REFUNDED' } });
      return 'processed';
    }, { timeout: 20_000 });
  } catch (error) {
    console.warn('[Refund] Could not reconcile appointment refund', appointmentId, error.code || error.name || 'gateway_error');
    return 'failed';
  }
}

function cancellationResponse(refundStatus) {
  const message = {
    processed: 'Appointment cancelled and payment refunded.',
    pending: 'Appointment cancelled. The payment provider is processing the refund.',
    failed: 'Appointment cancelled. The refund could not be confirmed and can be retried.',
    manual: 'Appointment cancelled. This payment requires a manual refund review.',
    not_needed: 'Appointment cancelled and slot released.',
  }[refundStatus];
  return { ok: true, refundStatus, message };
}

module.exports = { reconcileCancelledRefund, cancellationResponse };
