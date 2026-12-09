import { doc, getDoc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase';
import { toE164Ph } from '../utils/phone';
import { RELAY_BASE_URL, RELAY_API_KEY } from '../constants/otpConfig';

const CODE_TTL_MS = 5 * 60 * 1000;
const MAX_ATTEMPTS = 5;

function generateCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

// Generates a 6-digit code, stores it for this user, and asks the relay
// server to deliver it by real SMS via the gateway phone. Phone ownership is
// proven by the user manually reading the SMS and retyping the code here —
// the code doesn't need to be a secret from this device, just from anyone
// hitting the relay directly (that's what RELAY_API_KEY + rate limiting are for).
export async function requestOtp(uid, rawPhone) {
  const phone = toE164Ph(rawPhone);
  if (!phone) {
    throw new Error('Please enter a valid PH mobile number (e.g. 09XX-XXX-XXXX).');
  }
  if (!RELAY_BASE_URL || !RELAY_API_KEY) {
    throw new Error('SMS verification isn\'t configured yet. See constants/otpConfig.js.');
  }

  const code = generateCode();
  const expiresAt = Date.now() + CODE_TTL_MS;

  await setDoc(doc(db, 'otpVerifications', uid), {
    phone,
    code,
    expiresAt,
    attempts: 0,
    verified: false,
    createdAt: serverTimestamp(),
  });

  let response;
  try {
    response = await fetch(`${RELAY_BASE_URL}/send-otp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-relay-key': RELAY_API_KEY,
      },
      body: JSON.stringify({ phone, code }),
    });
  } catch {
    throw new Error('Could not reach the SMS relay. Check your connection and try again.');
  }

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.message || 'Could not send the verification code. Please try again.');
  }
}

export async function verifyOtpCode(uid, inputCode) {
  const ref = doc(db, 'otpVerifications', uid);
  const snap = await getDoc(ref);
  if (!snap.exists()) {
    throw new Error('No verification code found. Please request a new one.');
  }
  const data = snap.data();
  if (data.verified) return;
  if (Date.now() > data.expiresAt) {
    throw new Error('This code has expired. Please request a new one.');
  }
  if (data.attempts >= MAX_ATTEMPTS) {
    throw new Error('Too many incorrect attempts. Please request a new code.');
  }
  if ((inputCode || '').trim() !== data.code) {
    await updateDoc(ref, { attempts: data.attempts + 1 });
    throw new Error('Incorrect code. Please try again.');
  }

  await updateDoc(ref, { verified: true });
  await updateDoc(doc(db, 'users', uid), { contactVerified: true });
}

// Asks the relay to text the account's verified phone number a 6-digit
// password-reset code — for users who can't access their email but still
// have their verified phone. Unlike the email flow (a Firebase reset link),
// this uses a short plain code: a reset link is long enough to need multiple
// concatenated SMS segments, and PH carriers' anti-smishing filters often
// silently drop texts containing URLs, while a short code reliably arrives.
export async function requestPasswordResetBySms(email) {
  if (!RELAY_BASE_URL || !RELAY_API_KEY) {
    throw new Error('SMS password reset isn\'t configured yet. See constants/otpConfig.js.');
  }

  let response;
  try {
    response = await fetch(`${RELAY_BASE_URL}/request-password-reset-code`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-relay-key': RELAY_API_KEY,
      },
      body: JSON.stringify({ email: email.trim() }),
    });
  } catch {
    throw new Error('Could not reach the SMS relay. Check your connection and try again.');
  }

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.message || 'Could not send the reset code. Please try again.');
  }
}

// Confirms the 6-digit SMS code and sets the new password directly via the
// relay's Admin SDK access — there's no Firebase oobCode involved in this
// path, since the code itself (not a link) is what proves phone possession.
export async function confirmPasswordResetBySms(email, code, newPassword) {
  if (!RELAY_BASE_URL || !RELAY_API_KEY) {
    throw new Error('SMS password reset isn\'t configured yet. See constants/otpConfig.js.');
  }

  let response;
  try {
    response = await fetch(`${RELAY_BASE_URL}/confirm-password-reset-code`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-relay-key': RELAY_API_KEY,
      },
      body: JSON.stringify({ email: email.trim(), code: (code || '').trim(), newPassword }),
    });
  } catch {
    throw new Error('Could not reach the SMS relay. Check your connection and try again.');
  }

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.message || 'Could not reset your password. Please try again.');
  }
}
