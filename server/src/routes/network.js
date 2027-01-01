const express = require('express');
const { randomUUID, randomBytes } = require('node:crypto');
const rateLimit = require('express-rate-limit');
const prisma = require('../db/prisma');
const env = require('../config/env');
const { ApiError } = require('../utils/errors');
const { normalizeMobile, isValidMobile } = require('../utils/mobile');
const { normalizeEmail, isValidEmail } = require('../utils/email');

const router = express.Router();

const PARTNER_APP_PREFIX = 'internal:partner-app:';
const ALLOWED_PARTNER_TYPES = [
  'Doctor',
  'Hospital / Clinic',
  'Diagnostic Centre',
  'Pharmacy Partner',
  'Ambulance Partner',
  'Home Healthcare',
  'Healthcare Partner',
];

const applyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: env.nodeEnv === 'test' ? 100 : 10,
  standardHeaders: true,
  legacyHeaders: false,
});

function generateReference() {
  return `AD-NET-${randomBytes(3).toString('hex').toUpperCase()}`;
}

/**
 * Public Partner Onboarding Application ("Join ArogyaDisha Network").
 * Validates category-specific fields, prevents duplicate pending applications,
 * and persists the request for Admin review.
 */
router.post('/apply', applyLimiter, async (req, res, next) => {
  try {
    const {
      partnerType,
      name,
      email: rawEmail,
      mobile: rawMobile,
      speciality,
      registrationNo,
      city,
      state,
      experienceYrs,
      notes,
    } = req.body || {};

    if (!ALLOWED_PARTNER_TYPES.includes(partnerType)) {
      throw new ApiError(400, 'Please select a valid partner category.', 'INVALID_PARTNER_TYPE');
    }

    const cleanName = typeof name === 'string' ? name.trim() : '';
    if (cleanName.length < 2 || cleanName.length > 120) {
      throw new ApiError(400, 'Please enter a valid full name or organization name (2–120 characters).', 'INVALID_NAME');
    }

    if (!rawEmail || !isValidEmail(rawEmail)) {
      throw new ApiError(400, 'Please enter a valid email address so our onboarding team can contact you.', 'INVALID_EMAIL');
    }
    const email = normalizeEmail(rawEmail);

    if (!rawMobile || !isValidMobile(rawMobile)) {
      throw new ApiError(400, 'Please enter a valid 10-digit mobile number.', 'INVALID_MOBILE');
    }
    const mobile = normalizeMobile(rawMobile);

    const cleanReg = typeof registrationNo === 'string' ? registrationNo.trim() : '';
    if (cleanReg.length < 3 || cleanReg.length > 80) {
      throw new ApiError(400, 'Please enter a valid registration or license number.', 'INVALID_REGISTRATION_NO');
    }

    const cleanCity = typeof city === 'string' ? city.trim() : '';
    if (cleanCity.length < 2 || cleanCity.length > 80) {
      throw new ApiError(400, 'Please enter your city or service location.', 'INVALID_CITY');
    }

    const cleanState = typeof state === 'string' && state.trim() ? state.trim().slice(0, 80) : null;
    const cleanSpeciality = typeof speciality === 'string' && speciality.trim()
      ? speciality.trim().slice(0, 100)
      : partnerType;
    const cleanNotes = typeof notes === 'string' && notes.trim() ? notes.trim().slice(0, 500) : null;

    let parsedExp = null;
    if (partnerType === 'Doctor' && experienceYrs !== undefined && experienceYrs !== '' && experienceYrs !== null) {
      const n = parseInt(experienceYrs, 10);
      if (!Number.isFinite(n) || n < 0 || n > 80) {
        throw new ApiError(400, 'Years of experience must be between 0 and 80.', 'INVALID_EXPERIENCE');
      }
      parsedExp = n;
    }

    // Prevent duplicate pending applications for the same email or mobile + category
    const existingRows = await prisma.config.findMany({
      where: { key: { startsWith: PARTNER_APP_PREFIX } },
      select: { key: true, value: true },
    });
    const duplicate = existingRows.find((r) => {
      const v = r?.value;
      if (!v || v.status === 'REJECTED') return false;
      const sameContact = v.email === email || v.mobile === mobile;
      return sameContact && v.partnerType === partnerType && ['PENDING', 'REVIEWING'].includes(v.status);
    });
    if (duplicate) {
      throw new ApiError(
        409,
        `An application (${duplicate.value.reference}) with this email or mobile is already pending admin review.`,
        'DUPLICATE_APPLICATION'
      );
    }

    const id = randomUUID();
    const reference = generateReference();
    const application = {
      id,
      reference,
      partnerType,
      name: cleanName,
      email,
      mobile,
      speciality: cleanSpeciality,
      registrationNo: cleanReg,
      city: cleanCity,
      state: cleanState,
      experienceYrs: parsedExp,
      notes: cleanNotes,
      status: 'PENDING',
      adminNote: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await prisma.config.create({
      data: {
        key: `${PARTNER_APP_PREFIX}${id}`,
        value: application,
      },
    });

    res.status(201).json({
      ok: true,
      application,
      message: 'Your partner application has been submitted for admin verification.',
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
module.exports.PARTNER_APP_PREFIX = PARTNER_APP_PREFIX;
module.exports.ALLOWED_PARTNER_TYPES = ALLOWED_PARTNER_TYPES;
