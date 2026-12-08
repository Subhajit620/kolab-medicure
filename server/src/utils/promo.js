const prisma = require('../db/prisma');

/**
 * Shared promo-code evaluation used by both the live preview (Book
 * Appointment step 3) and the final booking commit, so the two can never
 * disagree about whether a code is valid/invalid/expired.
 */
async function evaluatePromo(code, baseAmount) {
  const base = Number(baseAmount);
  if (code === undefined || code === null || code === '') {
    return { state: 'none', discountPct: 0, discountAmount: 0, finalAmount: base, promo: null };
  }
  if (typeof code !== 'string') {
    return { state: 'invalid', discountPct: 0, discountAmount: 0, finalAmount: base, promo: null };
  }
  const normalized = code.trim().toUpperCase();
  if (!normalized) {
    return { state: 'none', discountPct: 0, discountAmount: 0, finalAmount: base, promo: null };
  }
  const promo = await prisma.promoCode.findUnique({ where: { code: normalized } });
  if (!promo || !promo.active || promo.discountPct <= 0 || promo.discountPct > 100) {
    return { state: 'invalid', discountPct: 0, discountAmount: 0, finalAmount: base, promo: null };
  }
  if (new Date(promo.expiry).getTime() < Date.now()) {
    return { state: 'expired', discountPct: 0, discountAmount: 0, finalAmount: base, promo: null };
  }
  if (promo.maxUses !== null && promo.usedCount >= promo.maxUses) {
    return { state: 'expired', discountPct: 0, discountAmount: 0, finalAmount: base, promo: null };
  }
  const discountAmount = Math.round((base * promo.discountPct) / 100 * 100) / 100;
  const finalAmount = Math.round(Math.max(0, base - discountAmount) * 100) / 100;
  return { state: 'valid', discountPct: promo.discountPct, discountAmount, finalAmount, promo };
}

module.exports = { evaluatePromo };
