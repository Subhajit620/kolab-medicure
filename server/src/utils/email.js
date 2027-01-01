const EMAIL_REGEX = /^[^\s@<>()[\]\\,;:"\x00-\x1F\x7F]+@[^\s@<>()[\]\\,;:"\x00-\x1F\x7F]+\.[^\s@<>()[\]\\,;:"\x00-\x1F\x7F]{2,}$/;

function normalizeEmail(raw) {
  if (typeof raw !== 'string') return '';
  return raw.trim().toLowerCase();
}

function isValidEmail(raw) {
  const email = normalizeEmail(raw);
  if (!email || email.length > 254) return false;
  if (/[\r\n]/.test(raw) || email.includes('..')) return false;
  const [local, domain] = email.split('@');
  if (!local || !domain || local.length > 64) return false;
  if (local.startsWith('.') || local.endsWith('.') || domain.startsWith('.') || domain.endsWith('.')) {
    return false;
  }
  return EMAIL_REGEX.test(email);
}

function maskEmail(email) {
  const clean = normalizeEmail(email);
  const [local, domain] = clean.split('@');
  if (!local || !domain) return '***';
  const visible =
    local.length <= 2
      ? `${local[0]}***`
      : `${local.slice(0, 2)}${'*'.repeat(Math.min(4, Math.max(2, local.length - 2)))}`;
  return `${visible}@${domain}`;
}

module.exports = { normalizeEmail, isValidEmail, maskEmail };
