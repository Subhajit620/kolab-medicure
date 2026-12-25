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
const rawReservedAdmin = process.env.RESERVED_ADMIN_MOBILE || (nodeEnv === 'production' ? '' : '8101421053');

module.exports = {
  nodeEnv,
  port: parseInt(process.env.PORT || '4000', 10),
  clientOrigin,
  clientOrigins: clientOrigin.split(',').map((origin) => origin.trim().replace(/\/$/, '')).filter(Boolean),
  jwtSecret: jwtSecret || 'dev-secret-change-me',
  sessionCookieName: process.env.SESSION_COOKIE_NAME || 'medicure_session',
  // The one mobile number permanently reserved for the platform admin (see
  // prisma/seed.js). Guarded in two places: auth.js provisions it as ADMIN
  // on first login instead of the usual PATIENT default, and admin.js
  // refuses to onboard a doctor under this number (which would otherwise
  // silently downgrade the admin account's role).
  // Normalized regardless of how it's written in .env, so "8101421053" and
  // "+918101421053" are guaranteed to match the same canonical value.
  reservedAdminMobile: rawReservedAdmin ? normalizeMobile(rawReservedAdmin) : '',
  // Global default, overridable per integration below (e.g. MOCK_WHATSAPP=false
  // to send real OTPs while payment/video/storage stay safely mocked).
  // Defaults to false in production so live services are never silently mocked.
  mockIntegrations: bool(process.env.MOCK_INTEGRATIONS, defaultMock),
  bypassOtpLogin: bool(process.env.BYPASS_OTP_LOGIN, false),
  mock: {
    whatsapp: bool(process.env.MOCK_WHATSAPP, bool(process.env.MOCK_INTEGRATIONS, defaultMock)),
    payment: bool(process.env.MOCK_PAYMENT, bool(process.env.MOCK_INTEGRATIONS, defaultMock)),
    video: bool(process.env.MOCK_VIDEO, bool(process.env.MOCK_INTEGRATIONS, defaultMock)),
    storage: bool(process.env.MOCK_STORAGE, bool(process.env.MOCK_INTEGRATIONS, defaultMock)),
    genAi: bool(process.env.MOCK_GEN_AI, bool(process.env.MOCK_INTEGRATIONS, defaultMock)),
  },

  whatsapp: {
    provider: process.env.WHATSAPP_PROVIDER || (process.env.AISENSY_API_KEY ? 'aisensy' : 'meta_cloud_api'),
    token: process.env.WHATSAPP_TOKEN || '',
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID || '',
    apiVersion: process.env.WHATSAPP_API_VERSION || 'v20.0',
    // Meta requires an approved template for the OTP send (free-form text
    // only works inside a 24h customer-service session). Create this once
    // in WhatsApp Manager > Message Templates, category "Authentication".
    otpTemplateName: process.env.WHATSAPP_OTP_TEMPLATE_NAME || 'otp_verification',
    otpTemplateLang: process.env.WHATSAPP_OTP_TEMPLATE_LANG || 'en',
  },
  // AiSensy - live WhatsApp provider for OTP and messaging
  aisensy: {
    apiKey: process.env.AISENSY_API_KEY || '',
    campaignName: process.env.AISENSY_CAMPAIGN_NAME || '',
    apptCampaignName: process.env.AISENSY_APPT_CAMPAIGN_NAME || '',
    doctorApptCampaignName: process.env.AISENSY_DOCTOR_APPT_CAMPAIGN_NAME || '',
    reminderCampaignName: process.env.AISENSY_REMINDER_CAMPAIGN_NAME || '',
    doctorReminderCampaignName: process.env.AISENSY_DOCTOR_REMINDER_CAMPAIGN_NAME || '',
  },
  razorpay: {
    keyId: process.env.RAZORPAY_KEY_ID || '',
    keySecret: process.env.RAZORPAY_KEY_SECRET || '',
    webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || '',
  },
  daily: {
    apiKey: process.env.DAILY_API_KEY || '',
    domain: process.env.DAILY_DOMAIN || 'medicure.daily.co',
  },
  storage: {
    provider: process.env.STORAGE_PROVIDER || 's3',
    bucket: process.env.S3_BUCKET || 'medicure-uploads',
    region: process.env.S3_REGION || 'ap-south-1',
    accessKeyId: process.env.S3_ACCESS_KEY_ID || '',
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || '',
    publicBaseUrl: process.env.S3_PUBLIC_BASE_URL || '',
  },
  anthropic: {
    apiKey: process.env.ANTHROPIC_API_KEY || '',
    model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-5-20250929',
  },
  rules: {
    slotLockMinutes: parseInt(process.env.SLOT_LOCK_MINUTES || '10', 10),
    otpExpiryMinutes: parseInt(process.env.OTP_EXPIRY_MINUTES || '5', 10),
    otpResendCooldownSeconds: parseInt(process.env.OTP_RESEND_COOLDOWN_SECONDS || '30', 10),
    otpMaxAttempts: parseInt(process.env.OTP_MAX_ATTEMPTS || '5', 10),
    otpMaxResends: parseInt(process.env.OTP_MAX_RESENDS || '5', 10),
    joinCallWindowMinutesBefore: parseInt(process.env.JOIN_CALL_WINDOW_MINUTES_BEFORE || '15', 10),
    joinCallWindowMinutesAfter: parseInt(process.env.JOIN_CALL_WINDOW_MINUTES_AFTER || '120', 10), // 2 hours max joining window
    maxUploadBytes: 4 * 1024 * 1024, // <4MB
  },
};
