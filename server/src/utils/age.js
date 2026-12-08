function computeAge(dob) {
  if (dob === null || dob === undefined || dob === '') return null;
  const birth = new Date(dob);
  if (Number.isNaN(birth.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - birth.getUTCFullYear();
  const m = today.getMonth() - birth.getUTCMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getUTCDate())) age -= 1;
  return Math.max(0, age);
}

module.exports = { computeAge };
