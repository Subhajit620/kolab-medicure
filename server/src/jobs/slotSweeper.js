const prisma = require('../db/prisma');
const { failAppointment } = require('../routes/appointments');

/**
 * Releases slots whose lock has timed out without a completed payment -
 * this is what makes "released only if payment fails or times out" true
 * even if the patient's browser just closes mid-checkout.
 */
async function sweepExpiredLocks() {
  const expiredBefore = new Date();
  const stalePending = await prisma.appointment.findMany({
    where: { status: 'PENDING_PAYMENT', slot: { status: 'LOCKED', lockExpiresAt: { lt: expiredBefore } } },
    include: { slot: true, patient: true },
  });

  for (const appt of stalePending) {
    try {
      // eslint-disable-next-line no-await-in-loop
      await failAppointment(appt, { expiredBefore });
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error(`[slotSweeper] failed for appointment ${appt.id}:`, err.message);
    }
  }

  // Also release any orphaned LOCKED slots whose lock expired with no active PENDING_PAYMENT appointment.
  try {
    await prisma.slot.updateMany({
      where: {
        status: 'LOCKED',
        lockExpiresAt: { lt: expiredBefore },
        appointments: { none: { status: { in: ['PENDING_PAYMENT', 'CONFIRMED'] } } },
      },
      data: { status: 'AVAILABLE', lockedAt: null, lockExpiresAt: null },
    });
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[slotSweeper] orphaned lock cleanup failed:', err.message);
  }
}

function startSlotSweeper(intervalMs = 30 * 1000) {
  const handle = setInterval(() => {
    sweepExpiredLocks().catch((err) => {
      // eslint-disable-next-line no-console
      console.error('[slotSweeper] failed', err);
    });
  }, intervalMs);
  handle.unref?.();
  return handle;
}

module.exports = { startSlotSweeper, sweepExpiredLocks };
