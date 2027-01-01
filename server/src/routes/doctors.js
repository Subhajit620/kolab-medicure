const express = require('express');
const prisma = require('../db/prisma');
const { requireAuth, optionalAuth } = require('../middleware/auth');

const router = express.Router();

/** A doctor's currently-active blocked date ranges, for filtering slot lists. */
async function getBlockedPeriods(doctorId) {
  return prisma.blockedPeriod.findMany({ where: { doctorId, endDate: { gte: new Date() } } });
}

function isBlocked(blockedPeriods, date, mode) {
  const t = new Date(date).getTime();
  return blockedPeriods.some(
    (bp) => t >= new Date(bp.startDate).getTime() && t <= new Date(bp.endDate).getTime() && (bp.mode === 'BOTH' || bp.mode === mode)
  );
}

function serializeDoctor(doctor, nextSlot) {
  return {
    id: doctor.id,
    name: doctor.name,
    speciality: doctor.speciality?.name,
    specialityId: doctor.specialityId,
    fee: doctor.fee,
    clinicFee: doctor.clinicFee,
    rating: doctor.rating,
    languages: doctor.languages,
    experienceYrs: doctor.experienceYrs,
    registrationNo: doctor.registrationNo,
    city: doctor.city || null,
    state: doctor.state || null,
    clinicLocation: doctor.clinicLocation || null,
    bio: doctor.bio,
    photoUrl: doctor.photoUrl,
    // Private contact details are intentionally never included here -
    // booking goes through the appointment flow, not direct contact.
    nextAvailableSlot: nextSlot
      ? { id: nextSlot.id, start: nextSlot.start, mode: nextSlot.mode }
      : null,
  };
}

function istDateString(d = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

function isValidIsoDate(dateStr) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const check = new Date(Date.UTC(y, m - 1, d));
  return check.getUTCFullYear() === y && check.getUTCMonth() + 1 === m && check.getUTCDate() === d;
}

/**
 * Our Doctors: browse/search/filter by speciality and availability.
 * `availableOnly=true` restricts to doctors that currently have at least
 * one AVAILABLE future slot.
 */
router.get('/', optionalAuth, async (req, res, next) => {
  try {
    const { specialityId, q, availableOnly, mode } = req.query;
    if (mode !== undefined && mode !== '' && !['VIDEO', 'IN_CLINIC'].includes(String(mode))) {
      return res.status(400).json({ error: { message: 'Invalid consultation mode', code: 'INVALID_MODE' } });
    }

    const searchTerm = typeof q === 'string' ? q.trim() : '';
    const doctors = await prisma.doctor.findMany({
      where: {
        active: true,
        ...(specialityId ? { specialityId: String(specialityId) } : {}),
        ...(searchTerm
          ? {
              OR: [
                { name: { contains: searchTerm, mode: 'insensitive' } },
                { speciality: { name: { contains: searchTerm, mode: 'insensitive' } } },
                { city: { contains: searchTerm, mode: 'insensitive' } },
                { clinicLocation: { contains: searchTerm, mode: 'insensitive' } },
                { registrationNo: { contains: searchTerm, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: { speciality: true },
      orderBy: { rating: 'desc' },
    });

    const now = new Date();
    const results = [];
    for (const doctor of doctors) {
      const blockedPeriods = await getBlockedPeriods(doctor.id);
      const candidates = await prisma.slot.findMany({
        where: {
          doctorId: doctor.id,
          status: 'AVAILABLE',
          start: { gte: now },
          ...(mode ? { mode: String(mode) } : {}),
        },
        orderBy: { start: 'asc' },
        take: 20, // enough to skip past a short blocked stretch
      });
      let nextSlot = candidates.find((s) => !isBlocked(blockedPeriods, s.start, s.mode)) || null;
      if (!nextSlot) {
        const todayStr = istDateString(now);
        const tomorrowStr = istDateString(new Date(now.getTime() + 86400000));
        await ensureDoctorSlotsForDate(doctor.id, todayStr);
        await ensureDoctorSlotsForDate(doctor.id, tomorrowStr);
        const freshCandidates = await prisma.slot.findMany({
          where: {
            doctorId: doctor.id,
            status: 'AVAILABLE',
            start: { gte: now },
            ...(mode ? { mode: String(mode) } : {}),
          },
          orderBy: { start: 'asc' },
          take: 20,
        });
        nextSlot = freshCandidates.find((s) => !isBlocked(blockedPeriods, s.start, s.mode)) || null;
      }
      if (availableOnly === 'true' && !nextSlot) continue;
      results.push(serializeDoctor(doctor, nextSlot));
    }

    res.json({ doctors: results });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const doctor = await prisma.doctor.findUnique({
      where: { id: req.params.id },
      include: { speciality: true },
    });
    if (!doctor || !doctor.active) {
      return res.status(404).json({ error: { message: 'Doctor not found', code: 'NOT_FOUND' } });
    }
    const now = new Date();
    const blockedPeriods = await getBlockedPeriods(doctor.id);
    const candidates = await prisma.slot.findMany({
      where: { doctorId: doctor.id, status: 'AVAILABLE', start: { gte: now } },
      orderBy: { start: 'asc' },
      take: 20,
    });
    let nextSlot = candidates.find((s) => !isBlocked(blockedPeriods, s.start, s.mode)) || null;
    if (!nextSlot) {
      const todayStr = istDateString(now);
      const tomorrowStr = istDateString(new Date(now.getTime() + 86400000));
      await ensureDoctorSlotsForDate(doctor.id, todayStr);
      await ensureDoctorSlotsForDate(doctor.id, tomorrowStr);
      const freshCandidates = await prisma.slot.findMany({
        where: { doctorId: doctor.id, status: 'AVAILABLE', start: { gte: now } },
        orderBy: { start: 'asc' },
        take: 20,
      });
      nextSlot = freshCandidates.find((s) => !isBlocked(blockedPeriods, s.start, s.mode)) || null;
    }
    res.json({ doctor: serializeDoctor(doctor, nextSlot) });
  } catch (err) {
    next(err);
  }
});

const DEFAULT_SCHEDULE = [
  // Morning slots (08:30 AM - 12:30 PM IST)
  { hour: 3, minute: 0, duration: 30, mode: 'VIDEO' },
  { hour: 3, minute: 30, duration: 30, mode: 'IN_CLINIC' },
  { hour: 4, minute: 0, duration: 30, mode: 'VIDEO' },
  { hour: 4, minute: 30, duration: 30, mode: 'VIDEO' },
  { hour: 5, minute: 0, duration: 30, mode: 'IN_CLINIC' },
  { hour: 5, minute: 30, duration: 30, mode: 'VIDEO' },
  { hour: 6, minute: 0, duration: 30, mode: 'VIDEO' },
  { hour: 6, minute: 30, duration: 30, mode: 'IN_CLINIC' },

  // Afternoon slots (12:30 PM - 05:00 PM IST)
  { hour: 7, minute: 0, duration: 30, mode: 'VIDEO' },
  { hour: 8, minute: 0, duration: 30, mode: 'IN_CLINIC' },
  { hour: 8, minute: 30, duration: 30, mode: 'VIDEO' },
  { hour: 9, minute: 0, duration: 30, mode: 'VIDEO' },
  { hour: 9, minute: 30, duration: 30, mode: 'IN_CLINIC' },
  { hour: 10, minute: 0, duration: 30, mode: 'VIDEO' },
  { hour: 10, minute: 30, duration: 30, mode: 'VIDEO' },
  { hour: 11, minute: 0, duration: 30, mode: 'IN_CLINIC' },

  // Evening slots (05:00 PM - 10:30 PM IST)
  { hour: 11, minute: 30, duration: 30, mode: 'VIDEO' },
  { hour: 12, minute: 0, duration: 30, mode: 'VIDEO' },
  { hour: 12, minute: 30, duration: 30, mode: 'IN_CLINIC' },
  { hour: 13, minute: 0, duration: 30, mode: 'VIDEO' },
  { hour: 13, minute: 30, duration: 30, mode: 'VIDEO' },
  { hour: 14, minute: 0, duration: 30, mode: 'IN_CLINIC' },
  { hour: 14, minute: 30, duration: 30, mode: 'VIDEO' },
  { hour: 15, minute: 0, duration: 30, mode: 'VIDEO' },
  { hour: 15, minute: 30, duration: 30, mode: 'VIDEO' },
  { hour: 16, minute: 0, duration: 30, mode: 'VIDEO' },
  { hour: 16, minute: 30, duration: 30, mode: 'VIDEO' },
];

const pendingSlotSeeds = new Map();

async function ensureDoctorSlotsForDate(doctorId, dateStr) {
  if (!isValidIsoDate(dateStr)) return;
  const todayStr = istDateString(new Date());
  const maxDateStr = istDateString(new Date(Date.now() + 90 * 86400000));
  if (dateStr < todayStr || dateStr > maxDateStr) return;

  const lockKey = `${doctorId}:${dateStr}`;
  if (pendingSlotSeeds.has(lockKey)) {
    return pendingSlotSeeds.get(lockKey);
  }

  const job = (async () => {
    try {
      const doctor = await prisma.doctor.findUnique({ where: { id: doctorId }, select: { id: true, active: true } });
      if (!doctor || !doctor.active) return;

      const [year, month, day] = dateStr.split('-').map(Number);
      const dayStart = new Date(`${dateStr}T00:00:00.000+05:30`);
      const dayEnd = new Date(`${dateStr}T23:59:59.999+05:30`);

      await prisma.$transaction(async (tx) => {
        const count = await tx.slot.count({
          where: {
            doctorId,
            start: { gte: dayStart, lte: dayEnd },
          },
        });

        if (count === 0) {
          const data = DEFAULT_SCHEDULE.map((s) => {
            const start = new Date(Date.UTC(year, month - 1, day, s.hour, s.minute, 0, 0));
            const end = new Date(start.getTime() + s.duration * 60000);
            return {
              doctorId,
              start,
              end,
              mode: s.mode,
              status: 'AVAILABLE',
            };
          });
          await tx.slot.createMany({ data, skipDuplicates: true });
        }
      }, { isolationLevel: 'Serializable' });
    } catch {
      // Non-fatal if concurrent seed or serialization conflict occurs
    }
  })().finally(() => {
    pendingSlotSeeds.delete(lockKey);
  });

  pendingSlotSeeds.set(lockKey, job);
  return job;
}

/**
 * Available slots for a doctor on a given date + mode. Populated only once
 * date, doctor and mode are all chosen (Book Appointment step 1).
 */
router.get('/:id/slots', requireAuth, async (req, res, next) => {
  try {
    const { date, mode } = req.query;
    if (!date) return res.status(400).json({ error: { message: 'date is required', code: 'MISSING_DATE' } });
    if (mode !== undefined && mode !== '' && !['VIDEO', 'IN_CLINIC'].includes(String(mode))) {
      return res.status(400).json({ error: { message: 'Invalid consultation mode', code: 'INVALID_MODE' } });
    }

    const dateStr = String(date);
    if (!isValidIsoDate(dateStr)) {
      return res.status(400).json({ error: { message: 'Invalid date', code: 'INVALID_DATE' } });
    }

    const doctor = await prisma.doctor.findUnique({
      where: { id: req.params.id },
      select: { id: true, active: true },
    });
    if (!doctor || !doctor.active) {
      return res.status(404).json({ error: { message: 'Doctor not found', code: 'NOT_FOUND' } });
    }

    const dayStartIst = new Date(`${dateStr}T00:00:00.000+05:30`);
    const dayEndIst = new Date(`${dateStr}T23:59:59.999+05:30`);

    await ensureDoctorSlotsForDate(req.params.id, dateStr);

    const slots = await prisma.slot.findMany({
      where: {
        doctorId: req.params.id,
        status: 'AVAILABLE',
        start: { gte: dayStartIst, lte: dayEndIst },
        ...(mode ? { mode: String(mode) } : {}),
      },
      orderBy: { start: 'asc' },
    });
    // Never surface a slot that has already passed, even if same-day, or
    // one the doctor has blocked (blocking hides slots without deleting them).
    const now = new Date();
    const blockedPeriods = await getBlockedPeriods(req.params.id);
    res.json({
      slots: slots.filter(
        (s) => new Date(s.start).getTime() > now.getTime() && !isBlocked(blockedPeriods, s.start, s.mode)
      ),
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
