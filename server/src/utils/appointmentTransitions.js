const prisma = require('../db/prisma');
const { ApiError } = require('./errors');

async function changeAppointment(operation) {
  try {
    return await operation();
  } catch (error) {
    if (error.code === 'P2025') {
      throw new ApiError(409, 'The appointment is no longer in a state that allows this action', 'APPOINTMENT_STATUS_CHANGED');
    }
    throw error;
  }
}

function acceptAppointment(appointment, videoLink, include) {
  return changeAppointment(() => prisma.appointment.update({
    where: {
      id: appointment.id,
      status: 'CONFIRMED',
      payment: { is: { status: 'SUCCESS', NOT: { gateway: 'direct', amount: { gt: 0 } } } },
    },
    data: { status: 'CONFIRMED', videoLink },
    include,
  }));
}

function cancelAppointment(appointment) {
  return changeAppointment(() => prisma.$transaction([
    prisma.appointment.update({
      where: { id: appointment.id, status: { in: ['PENDING_PAYMENT', 'CONFIRMED'] } },
      data: { status: 'CANCELLED' },
    }),
    prisma.slot.updateMany({
      where: { id: appointment.slotId, status: { in: ['LOCKED', 'BOOKED'] } },
      data: { status: 'AVAILABLE', lockedAt: null, lockExpiresAt: null },
    }),
    prisma.payment.updateMany({
      where: { appointmentId: appointment.id, status: 'CREATED' },
      data: { status: 'FAILED' },
    }),
  ]));
}

module.exports = { acceptAppointment, cancelAppointment, changeAppointment };
