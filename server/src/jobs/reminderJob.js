const prisma = require('../db/prisma');
const { createReminderBoxMessages } = require('../utils/appointmentMessages');
const { audit } = require('../utils/audit');

const REMINDER_WINDOW_MINUTES = 15; // send once an appointment is within this window

/**
 * In-app Message Box reminders before the appointment. Runs on a short
 * interval and posts (at most once, tracked via `reminderSentAt`) role-specific
 * reminders to BOTH the doctor and the patient of any CONFIRMED appointment
 * whose slot starts within the reminder window.
 */
let reminderRunning = false;

async function sendDueReminders() {
  if (reminderRunning) return;
  reminderRunning = true;
  try {
    const now = new Date();
    const windowEnd = new Date(now.getTime() + REMINDER_WINDOW_MINUTES * 60 * 1000);

    const due = await prisma.appointment.findMany({
      where: {
        status: 'CONFIRMED',
        reminderSentAt: null,
        slot: { start: { gte: now, lte: windowEnd } },
      },
      include: {
        slot: true,
        doctor: { include: { account: true } },
        patient: { include: { account: true } },
      },
    });

    for (const appt of due) {
      // Atomically claim this appointment so overlapping ticks/instances never send duplicates.
      // eslint-disable-next-line no-await-in-loop
      const claimed = await prisma.appointment.updateMany({
        where: { id: appt.id, status: 'CONFIRMED', reminderSentAt: null },
        data: { reminderSentAt: new Date() },
      });
      if (!claimed.count) continue;

      const sentTo = [];
      try {
        const payload = {
          appointmentId: appt.id,
          doctorName: appt.doctor?.name,
          patientName: appt.patient?.name,
          start: appt.slot.start,
          mode: appt.mode,
          meetingUrl: appt.videoLink,
        };

        // Post separate Doctor & Patient reminder messages (with Video Joining Link) into in-app Message Box
        try {
          // eslint-disable-next-line no-await-in-loop
          await createReminderBoxMessages(payload);
          sentTo.push('MESSAGE_BOX');
        } catch (msgErr) {
          console.error(
            `[reminderJob] appointment ${appt.id}: message box reminder failed:`,
            msgErr.message
          );
        }

        if (sentTo.length === 0) {
          // Delivery failed — release claim so next tick can retry.
          // eslint-disable-next-line no-await-in-loop
          await prisma.appointment.update({
            where: { id: appt.id },
            data: { reminderSentAt: null },
          });
        } else if (appt.patient?.account?.id) {
          // eslint-disable-next-line no-await-in-loop
          await audit(appt.patient.account.id, 'APPOINTMENT_REMINDER_SENT', {
            appointmentId: appt.id,
            sentTo: sentTo.join(','),
          });
        }
      } catch (err) {
        console.error(`[reminderJob] appointment ${appt.id} failed:`, err.message);
      }
    }
  } finally {
    reminderRunning = false;
  }
}

function startReminderJob(intervalMs = 60 * 1000) {
  const handle = setInterval(() => {
    sendDueReminders().catch((err) => {
      // eslint-disable-next-line no-console
      console.error('[reminderJob] failed', err);
    });
  }, intervalMs);
  handle.unref?.();
  return handle;
}

module.exports = { startReminderJob, sendDueReminders };
