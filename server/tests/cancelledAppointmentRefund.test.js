jest.mock('../src/db/prisma', () => ({
  $transaction: jest.fn(),
  payment: { findUnique: jest.fn(), updateMany: jest.fn(), update: jest.fn() },
}));
jest.mock('../src/integrations/payment', () => ({
  listPaymentRefunds: jest.fn(),
  refundPayment: jest.fn(),
}));

const prisma = require('../src/db/prisma');
const { listPaymentRefunds, refundPayment } = require('../src/integrations/payment');
const { reconcileCancelledRefund } = require('../src/utils/cancelledAppointmentRefund');

beforeEach(() => {
  jest.resetAllMocks();
  prisma.$transaction.mockImplementation((operation) => operation(prisma));
  prisma.payment.findUnique.mockResolvedValue({
    id: 'payment', status: 'SUCCESS', amount: 500, gateway: 'razorpay', gatewayPaymentId: 'gateway-payment',
  });
  prisma.payment.updateMany.mockResolvedValue({ count: 1 });
  listPaymentRefunds.mockResolvedValue([]);
});

test('a failed gateway request leaves payment status unchanged and a later retry can finish it', async () => {
  refundPayment.mockRejectedValueOnce(new Error('Gateway unavailable'))
    .mockResolvedValueOnce({ status: 'processed', amount: 50_000 });
  const log = jest.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    expect(await reconcileCancelledRefund('appointment')).toBe('failed');
    expect(prisma.payment.update).not.toHaveBeenCalled();
    expect(await reconcileCancelledRefund('appointment')).toBe('processed');
    expect(prisma.payment.update).toHaveBeenCalledWith({
      where: { id: 'payment' }, data: { status: 'REFUNDED' },
    });
  } finally {
    log.mockRestore();
  }
});

test.each(['pending', 'processed'])('reconciles a %s gateway refund without submitting another one', async (status) => {
  listPaymentRefunds.mockResolvedValue([{ status, amount: 50_000 }]);
  expect(await reconcileCancelledRefund('appointment')).toBe(status);
  expect(refundPayment).not.toHaveBeenCalled();
  expect(prisma.payment.update).toHaveBeenCalledTimes(status === 'processed' ? 1 : 0);
});

test('only refunds the outstanding amount after a partial refund', async () => {
  listPaymentRefunds.mockResolvedValue([{ status: 'processed', amount: 20_000 }]);
  refundPayment.mockResolvedValue({ status: 'processed', amount: 30_000 });
  expect(await reconcileCancelledRefund('appointment')).toBe('processed');
  expect(refundPayment).toHaveBeenCalledWith('gateway-payment', { amountInPaise: 30_000 });
});

test('a simulated result cannot settle a real payment', async () => {
  refundPayment.mockResolvedValue({ mocked: true, status: 'processed', amount: 50_000 });
  expect(await reconcileCancelledRefund('appointment')).toBe('failed');
  expect(prisma.payment.update).not.toHaveBeenCalled();
});
