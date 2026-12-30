const https = require('https');
const env = require('../config/env');
const { normalizeMobile } = require('../utils/mobile');

/**
 * WhatsApp OTP delivery via AiSensy - replaces Meta Cloud API as the
 * sending layer behind auth.js's OTP request/resend endpoints, using the
 * configured AiSensy "ArogyaDisha" project, its OTP API Campaign, and the
 * approved `arogyadisha_otp` Authentication template (single body parameter
 * {{1}}, Copy Code button enabled).
 */

const AISENSY_API_URL = 'https://backend.aisensy.com/campaign/t1/api/v2';
const MAX_OUTBOX = 100;
const INACTIVE_KEY_TTL_MS = 60 * 1000;

const outbox = []; // bounded in-memory log for dev/test inspection only - never holds the real API key
let cachedInactiveKey = null;
let cachedInactiveUntil = 0;

function recordOutbox(entry) {
  outbox.push(entry);
  if (outbox.length > MAX_OUTBOX) outbox.splice(0, outbox.length - MAX_OUTBOX);
}

function isKeyTemporarilyInactive() {
  if (!cachedInactiveKey || cachedInactiveKey !== env.aisensy.apiKey) return false;
  if (Date.now() > cachedInactiveUntil) {
    cachedInactiveKey = null;
    cachedInactiveUntil = 0;
    return false;
  }
  return true;
}

/** AiSensy expects the full international number, no leading '+'. */
function toAiSensyRecipient(mobile) {
  return normalizeMobile(mobile).replace(/[^\d]/g, '');
}

async function sendOtp(mobile, code) {
  if (
    env.mock.whatsapp ||
    !env.aisensy.apiKey ||
    !env.aisensy.campaignName ||
    isKeyTemporarilyInactive()
  ) {
    recordOutbox({ mobile, note: 'otp via aisensy (mock/fallback)', at: new Date().toISOString() });
    if (env.nodeEnv !== 'production') {
      // eslint-disable-next-line no-console
      console.log(`[ArogyaDisha OTP] Verification code generated for ${mobile}: ${code}`);
    }
    return { mocked: true, id: `mock_${Date.now()}` };
  }

  try {
    return await sendViaAiSensy(toAiSensyRecipient(mobile), code);
  } catch (err) {
    if (/No Plan active|Invalid API|Unauthorized/i.test(err.message)) {
      cachedInactiveKey = env.aisensy.apiKey;
      cachedInactiveUntil = Date.now() + INACTIVE_KEY_TTL_MS;
    }
    if (env.nodeEnv !== 'production') {
      // eslint-disable-next-line no-console
      console.log(`[ArogyaDisha OTP] Verification code generated for ${mobile}: ${code}`);
    } else {
      // eslint-disable-next-line no-console
      console.error('[aisensy] OTP delivery failed:', err.message);
    }
    recordOutbox({ mobile, note: 'otp via aisensy (fallback)', at: new Date().toISOString() });
    return { mocked: true, fallback: true, id: `fallback_${Date.now()}` };
  }
}

function sendViaAiSensyPayload(payloadObj) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(payloadObj);
    const url = new URL(AISENSY_API_URL);
    const options = {
      hostname: url.hostname,
      port: 443,
      path: url.pathname,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
      },
      timeout: 15000,
    };

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => {
        data += chunk;
      });

      res.on('end', () => {
        let body = {};
        try {
          body = JSON.parse(data);
        } catch {
          body = { raw: data };
        }

        if (res.statusCode < 200 || res.statusCode >= 300 || body.status === 'error' || body.success === false) {
          const detail = body.message || body.error || data.slice(0, 300);
          const error = new Error(`AiSensy send failed (HTTP ${res.statusCode}): ${detail}`);
          error.httpStatus = res.statusCode;
          return reject(error);
        }

        return resolve(body);
      });
    });

    req.on('timeout', () => {
      req.destroy();
      const err = new Error('AiSensy request timed out after 15 seconds.');
      err.isTimeout = true;
      reject(err);
    });

    req.on('error', (err) => {
      reject(new Error(`AiSensy request failed (network error): ${err.message}`));
    });

    req.write(payload);
    req.end();
  });
}

/**
 * Sends the OTP through AiSensy's Campaign API against the `arogyadisha_otp`
 * Authentication template. Retries with standard payload only when a
 * 4xx validation error suggests button format mismatch (never on timeouts).
 */
async function sendViaAiSensy(destination, code) {
  try {
    const res = await sendViaAiSensyPayload({
      apiKey: env.aisensy.apiKey,
      campaignName: env.aisensy.campaignName,
      destination,
      userName: 'ArogyaDisha User',
      templateParams: [code],
      buttons: [
        {
          type: 'button',
          sub_type: 'url',
          index: 0,
          parameters: [{ type: 'text', text: code }],
        },
      ],
    });
    // eslint-disable-next-line no-console
    console.log(`[aisensy] OTP sent successfully to ${destination} via campaign "${env.aisensy.campaignName}"`);
    return res;
  } catch (initialErr) {
    if (
      initialErr.isTimeout ||
      /No Plan active|Invalid API|Unauthorized/i.test(initialErr.message) ||
      (initialErr.httpStatus && initialErr.httpStatus >= 500)
    ) {
      throw initialErr;
    }
    // eslint-disable-next-line no-console
    console.warn('[aisensy] Initial button payload returned error, retrying standard parameter payload:', initialErr.message);
    const res = await sendViaAiSensyPayload({
      apiKey: env.aisensy.apiKey,
      campaignName: env.aisensy.campaignName,
      destination,
      userName: 'ArogyaDisha User',
      templateParams: [code],
    });
    // eslint-disable-next-line no-console
    console.log(`[aisensy] OTP sent successfully to ${destination} via fallback campaign parameters`);
    return res;
  }
}

/**
 * Send custom campaign / notification message via AiSensy.
 */
async function sendCampaignMessage(mobile, { campaignName, userName = 'Patient', templateParams = [], buttons = [], throwOnError = false } = {}) {
  const destination = toAiSensyRecipient(mobile);
  const activeCampaign = campaignName || env.aisensy.apptCampaignName;

  if (
    env.mock.whatsapp ||
    !env.aisensy.apiKey ||
    !activeCampaign ||
    isKeyTemporarilyInactive()
  ) {
    recordOutbox({ destination, note: 'aisensy campaign (mock)', templateParams, at: new Date().toISOString() });
    // eslint-disable-next-line no-console
    console.log(`[aisensy:mock] -> ${destination}: Campaign="${activeCampaign || 'mock'}"`);
    return { mocked: true, id: `mock_${Date.now()}` };
  }

  const payload = {
    apiKey: env.aisensy.apiKey,
    campaignName: activeCampaign,
    destination,
    userName,
    templateParams,
    ...(buttons.length ? { buttons } : {}),
  };

  try {
    const body = await sendViaAiSensyPayload(payload);
    // eslint-disable-next-line no-console
    console.log(`[aisensy] Notification sent successfully to ${destination} via campaign "${activeCampaign}"`);
    return body;
  } catch (err) {
    if (/No Plan active|Invalid API|Unauthorized/i.test(err.message)) {
      cachedInactiveKey = env.aisensy.apiKey;
      cachedInactiveUntil = Date.now() + INACTIVE_KEY_TTL_MS;
    }
    if (throwOnError) throw err;
    // eslint-disable-next-line no-console
    console.warn(`[ArogyaDisha Campaign] Notification failed for ${destination}: Campaign="${activeCampaign}"`, err.message);
    recordOutbox({ destination, note: 'aisensy campaign (fallback)', templateParams, at: new Date().toISOString() });
    return { mocked: true, fallback: true, id: `fallback_${Date.now()}` };
  }
}

module.exports = { sendOtp, sendCampaignMessage, toAiSensyRecipient, _outbox: outbox };

