// PH mobile numbers: 09XXXXXXXXX (11 digits) or +639XXXXXXXXX / 639XXXXXXXXX.
const PH_MOBILE_RE = /^(?:\+?63|0)9\d{9}$/;

export function isValidPhMobile(input) {
  const digits = (input || '').replace(/[\s-]/g, '');
  return PH_MOBILE_RE.test(digits);
}

// Normalizes any accepted PH mobile format to E.164 (+639XXXXXXXXX).
export function toE164Ph(input) {
  const digits = (input || '').replace(/[\s-]/g, '');
  if (!PH_MOBILE_RE.test(digits)) return null;
  const national = digits.replace(/^\+?63/, '').replace(/^0/, '');
  return `+63${national}`;
}
