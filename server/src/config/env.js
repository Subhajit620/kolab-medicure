const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '../../.env'), override: false });
dotenv.config({ override: false });

// Ensure Node.js on AWS EC2 (which defaults to UTC) always uses Indian Standard Time (IST)
// for all date/time calculations and formatting across the backend.
process.env.TZ = process.env.TZ || 'Asia/Kolkata';

const { normalizeMobile } = require('../utils/mobile');

function bool(v, def) {
  if (v === undefined || String(v).trim() === '') return def;
  return String(v).trim().toLowerCase() === 'true';
}

const nodeEnv = process.env.NODE_ENV || 'development';
const clientOrigin = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
const jwtSecret = process.env.JWT_SECRET;
if (
  nodeEnv === 'production' &&
  (!jwtSecret || jwtSecret.length < 32 || jwtSecret === 'dev-secret-change-me')
) {
  throw new Error('Set a unique JWT_SECRET of at least 32 characters before starting production.');
}

const defaultMock = nodeEnv !== 'production';
const rawReservedAdmin = process.env.RESERVED_ADMIN_MOBILE || '8101421053';
const adminLoginId = (process.env.ADMIN_UID || '8101421053').trim();
const adminPassword = process.env.ADMIN_PASSWORD || 'Saha@123';

module.exports = {
  nodeEnv,
  port: parseInt(process.env.PORT || '4000', 10),
  clientOrigin,
  clientOrigins: clientOrigin.split(',').map((origin) => origin.trim().replace(/\/$/, '')).filter(Boolean),
  jwtSecret: jwtSecret || 'dev-secret-change-me',
  sessionCookieName: process.env.SESSION_COOKIE_NAME || 'arogyadisha_session',
  // Platform admin credentials (UID + password). Mobile is normalized so
  // "8101421053" and "+918101421053" resolve to the same canonical account.
  reservedAdminMobile: rawReservedAdmin ? normalizeMobile(rawReservedAdmin) : '',
  adminLoginId,
  adminPassword,
  // Global default, overridable per integration below (e.g. MOCK_PAYMENT=false
  // to run live Razorpay checkout while storage/AI stay mocked).
  // Defaults to false in production so live services are never silently mocked.
  mockIntegrations: bool(process.env.MOCK_INTEGRATIONS, defaultMock),
  // Pause online Razorpay checkout and confirm bookings immediately at ₹0 online.
  // Set PAUSE_PAYMENTS=false when ready to enable Razorpay checkout again.
  paymentPaused: bool(process.env.PAUSE_PAYMENTS, nodeEnv !== 'test'),
  mock: {
    payment: bool(process.env.MOCK_PAYMENT, bool(process.env.MOCK_INTEGRATIONS, defaultMock)),
    video: bool(process.env.MOCK_VIDEO, bool(process.env.MOCK_INTEGRATIONS, defaultMock)),
    storage: bool(process.env.MOCK_STORAGE, bool(process.env.MOCK_INTEGRATIONS, defaultMock)),
    genAi: bool(process.env.MOCK_GEN_AI, bool(process.env.MOCK_INTEGRATIONS, defaultMock)),
  },

  razorpay: {
    keyId: process.env.RAZORPAY_KEY_ID || '',
    keySecret: process.env.RAZORPAY_KEY_SECRET || '',
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',
  },
  daily: {
    apiKey: process.env.DAILY_API_KEY || '',
    domain: process.env.DAILY_DOMAIN || 'arogyadisha.daily.co',
  },
  storage: {
    provider: process.env.STORAGE_PROVIDER || 's3',
    bucket: process.env.S3_BUCKET || 'arogyadisha-uploads',
    region: process.env.S3_REGION || 'ap-south-1',
    accessKeyId: process.env.S3_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || '',
    publicBaseUrl: process.env.S3_PUBLIC_BASE_URL || '',
  },
  anthropic: {
    apiKey: process.env.ANTHROPIC_API_KEY || '',
    model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-5-20250929',
  },
  email: {
    resendApiKey: (process.env.RESEND_API_KEY || '').trim(),
    smtpHost: (process.env.SMTP_HOST || '').trim(),
    smtpPort: parseInt(process.env.SMTP_PORT || '465', 10),
    smtpSecure: bool(process.env.SMTP_SECURE, parseInt(process.env.SMTP_PORT || '465', 10) === 465),
    smtpUser: (process.env.SMTP_USER || '').trim(),
    smtpPass: process.env.SMTP_PASS || '',
    from: (process.env.SMTP_FROM || process.env.EMAIL_FROM || 'ArogyaDisha <connect@arogyadisha.com>').trim(),
  },
  rules: {
    slotLockMinutes: parseInt(process.env.SLOT_LOCK_MINUTES || '10', 10),
    joinCallWindowMinutesBefore: parseInt(process.env.JOIN_CALL_WINDOW_MINUTES_BEFORE || '15', 10),
    joinCallWindowMinutesAfter: parseInt(process.env.JOIN_CALL_WINDOW_MINUTES_AFTER || '120', 10), // 2 hours max joining window
    maxUploadBytes: 4 * 1024 * 1024, // <4MB
  },
};
