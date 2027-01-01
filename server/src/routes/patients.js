const express = require('express');
const prisma = require('../db/prisma');
const { requireAuth, requireRole } = require('../middleware/auth');
const { audit } = require('../utils/audit');
const { ApiError } = require('../utils/errors');
const { computeAge } = require('../utils/age');
const { normalizeEmail, isValidEmail } = require('../utils/email');

const router = express.Router();
router.use(requireAuth, requireRole('PATIENT'));

const GENDERS = ['MALE', 'FEMALE', 'OTHER'];

function serialize(patient) {
  return { ...patient, age: computeAge(patient.dob) };
}

/** List + search family-member profiles under this account. */
router.get('/', async (req, res, next) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const patients = await prisma.patient.findMany({
      where: {
        accountId: req.account.id,
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: 'insensitive' } },
                { city: { contains: q, mode: 'insensitive' } },
                { mobile: { contains: q } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: 'asc' },
    });
    res.json({ patients: patients.map(serialize), activePatientId: req.account.activePatientId });
  } catch (err) {
    next(err);
  }
});

/** Register a new family-member profile. */
router.post('/', async (req, res, next) => {
  try {
    const { name, mobile, email, dob, gender, state, city } = req.body || {};
    if (typeof name !== 'string' || !name.trim() || !dob || !gender) {
      throw new ApiError(400, 'name, dob and gender are required', 'MISSING_FIELDS');
    }
    if (!GENDERS.includes(gender)) throw new ApiError(400, 'Invalid gender', 'INVALID_GENDER');

    const dobDate = new Date(dob);
    if (Number.isNaN(dobDate.getTime())) throw new ApiError(400, 'Invalid date of birth', 'INVALID_DOB');
    if (dobDate.getTime() > Date.now()) {
      throw new ApiError(400, 'Date of birth cannot be in the future', 'DOB_IN_FUTURE');
    }

    let cleanEmail = null;
    if (typeof email === 'string' && email.trim()) {
      if (!isValidEmail(email)) {
        throw new ApiError(400, 'Please enter a valid email address', 'INVALID_EMAIL');
      }
      cleanEmail = normalizeEmail(email);
    }

    const patient = await prisma.patient.create({
      data: {
        accountId: req.account.id,
        name: name.trim(),
        mobile: typeof mobile === 'string' && mobile.trim() ? mobile.trim() : null,
        email: cleanEmail,
        dob: dobDate,
        gender,
        state: typeof state === 'string' && state.trim() ? state.trim() : null,
        city: typeof city === 'string' && city.trim() ? city.trim() : null,
      },
    });

    // First patient registered on the account becomes active automatically.
    let account = req.account;
    const accountPatch = {};
    if (!account.activePatientId) accountPatch.activePatientId = patient.id;
    if (!account.email && cleanEmail) {
      const conflict = await prisma.account.findFirst({
        where: { email: { equals: cleanEmail, mode: 'insensitive' }, id: { not: account.id } },
      });
      if (!conflict) accountPatch.email = cleanEmail;
    }
    if (Object.keys(accountPatch).length > 0) {
      account = await prisma.account.update({
        where: { id: account.id },
        data: accountPatch,
      });
    }

    await audit(req.account.id, 'PATIENT_REGISTERED', { patientId: patient.id });
    res.status(201).json({ patient: serialize(patient), activePatientId: account.activePatientId });
  } catch (err) {
    next(err);
  }
});

router.put('/:id', async (req, res, next) => {
  try {
    const existing = await prisma.patient.findUnique({ where: { id: req.params.id } });
    if (!existing || existing.accountId !== req.account.id) {
      throw new ApiError(404, 'Patient not found', 'NOT_FOUND');
    }
    const { name, mobile, email, dob, gender, state, city } = req.body || {};
    const data = {};
    if (name !== undefined) {
      if (typeof name !== 'string' || !name.trim()) {
        throw new ApiError(400, 'Patient name cannot be empty', 'INVALID_NAME');
      }
      data.name = name.trim();
    }
    if (mobile !== undefined) data.mobile = typeof mobile === 'string' && mobile.trim() ? mobile.trim() : null;
    if (email !== undefined) {
      if (email === '' || email === null) {
        data.email = null;
      } else if (typeof email !== 'string' || !isValidEmail(email)) {
        throw new ApiError(400, 'Please enter a valid email address', 'INVALID_EMAIL');
      } else {
        data.email = normalizeEmail(email);
      }
    }
    if (gender !== undefined) {
      if (!GENDERS.includes(gender)) throw new ApiError(400, 'Invalid gender', 'INVALID_GENDER');
      data.gender = gender;
    }
    if (state !== undefined) data.state = typeof state === 'string' && state.trim() ? state.trim() : null;
    if (city !== undefined) data.city = typeof city === 'string' && city.trim() ? city.trim() : null;
    if (dob !== undefined) {
      if (typeof dob !== 'string' || !dob.trim()) {
        throw new ApiError(400, 'Invalid date of birth', 'INVALID_DOB');
      }
      const dobDate = new Date(dob);
      if (Number.isNaN(dobDate.getTime())) throw new ApiError(400, 'Invalid date of birth', 'INVALID_DOB');
      if (dobDate.getTime() > Date.now()) throw new ApiError(400, 'Date of birth cannot be in the future', 'DOB_IN_FUTURE');
      data.dob = dobDate;
    }

    // Only sync Account.email (the login account's password recovery email) when
    // editing the primary (oldest) profile or when Account.email is currently empty.
    const primaryPatient = await prisma.patient.findFirst({
      where: { accountId: req.account.id },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    const isPrimary = !primaryPatient || primaryPatient.id === existing.id;
    const shouldSyncAccountEmail = data.email !== undefined && (isPrimary || (!req.account.email && data.email));

    if (shouldSyncAccountEmail && data.email) {
      const conflict = await prisma.account.findFirst({
        where: { email: { equals: data.email, mode: 'insensitive' }, id: { not: req.account.id } },
      });
      if (conflict) {
        throw new ApiError(409, 'This email address is already linked to another account.', 'EMAIL_TAKEN');
      }
    }

    const patient = await prisma.$transaction(async (tx) => {
      if (shouldSyncAccountEmail) {
        await tx.account.update({
          where: { id: req.account.id },
          data: { email: data.email },
        });
      }
      return tx.patient.update({ where: { id: existing.id }, data });
    });
    res.json({ patient: serialize(patient) });
  } catch (err) {
    next(err);
  }
});

/** Switch the active patient - persists on the account, applies everywhere. */
router.patch('/active', async (req, res, next) => {
  try {
    const { patientId } = req.body || {};
    if (typeof patientId !== 'string' || !patientId.trim()) {
      throw new ApiError(400, 'patientId is required', 'MISSING_FIELDS');
    }
    const patient = await prisma.patient.findUnique({ where: { id: patientId } });
    if (!patient || patient.accountId !== req.account.id) {
      throw new ApiError(404, 'Patient not found for this account', 'NOT_FOUND');
    }
    const account = await prisma.account.update({
      where: { id: req.account.id },
      data: { activePatientId: patient.id },
    });
    await audit(req.account.id, 'ACTIVE_PATIENT_CHANGED', { patientId: patient.id });
    res.json({ activePatientId: account.activePatientId, patient: serialize(patient) });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
