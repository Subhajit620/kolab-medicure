/**
 * Canonical mobile number format used for account identity (lookup and
 * creation): "+91XXXXXXXXXX" - matching the convention already used
 * everywhere else in this app (the login placeholder, every seeded doctor
 * and patient). A bare 10-digit input gets India's country code and a
 * leading '+'; anything already carrying a country code just gets a
 * leading '+' if it's missing.
 *
 * Without this, "8101421053" and "+918101421053" were treated as two
 * completely different accounts, since Account.mobile was looked up/stored
 * exactly as typed. That's what let the reserved admin number split into
 * two accounts (one ADMIN, one accidentally PATIENT) - see auth.js, which
 * now normalizes before every account lookup/creation, and admin.js's
 * reserved-mobile check, which compares normalized values on both sides.
 *
 * Note: this is deliberately a *different* canonical form from
 * integrations/aisensy.js's toAiSensyRecipient() (which strips the '+' -
 * that's what the AiSensy/Meta APIs want on the wire). Account identity and
 * "the shape a WhatsApp API call needs" are separate concerns; each
 * integration still normalizes again at send time regardless of how the
 * number is stored here.
 */
function normalizeMobile(input) {
  let digits = String(input || '').replace(/[^\d]/g, '');
  if (!digits) return String(input || '').trim();
  // Strip international dialing prefix "00" (e.g. "00918101421053" -> "918101421053")
  if (digits.length > 10 && digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  // Strip accidental repeated India country code prefix (e.g. "+91 919000000001" -> "919000000001")
  if (digits.length === 14 && digits.startsWith('9191')) {
    digits = digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  if (digits.length === 10) return `+91${digits}`;
  return `+${digits}`;
}

/**
 * True if this looks like a real mobile number once formatting is
 * stripped - spaces, dashes, parens, a leading '+', all fine. Rejects
 * arbitrary text containing letters.
 */
function isValidMobile(input) {
  if (typeof input !== 'string' && typeof input !== 'number') return false;
  const str = String(input).trim();
  if (!str || !/^[\d\s\-()+.]+$/.test(str)) return false;
  const digits = str.replace(/[^\d]/g, '');
  return digits.length >= 10 && digits.length <= 15;
}

module.exports = { normalizeMobile, isValidMobile };
