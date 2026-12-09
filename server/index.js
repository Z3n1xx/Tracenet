const express = require('express');
const { initializeApp, cert } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');

const PORT = process.env.PORT || 3000;
const RELAY_API_KEY = process.env.RELAY_API_KEY;
const SMSGATE_USERNAME = process.env.SMSGATE_USERNAME;
const SMSGATE_PASSWORD = process.env.SMSGATE_PASSWORD;
const FIREBASE_SERVICE_ACCOUNT_BASE64 = process.env.FIREBASE_SERVICE_ACCOUNT_BASE64;

if (!RELAY_API_KEY || !SMSGATE_USERNAME || !SMSGATE_PASSWORD || !FIREBASE_SERVICE_ACCOUNT_BASE64) {
  console.error('Missing required env vars: RELAY_API_KEY, SMSGATE_USERNAME, SMSGATE_PASSWORD, FIREBASE_SERVICE_ACCOUNT_BASE64');
  process.exit(1);
}

let firebaseApp;
try {
  const serviceAccount = JSON.parse(Buffer.from(FIREBASE_SERVICE_ACCOUNT_BASE64, 'base64').toString('utf8'));
  firebaseApp = initializeApp({ credential: cert(serviceAccount) });
} catch (e) {
  console.error('FIREBASE_SERVICE_ACCOUNT_BASE64 is not a valid base64-encoded service account JSON:', e.message);
  process.exit(1);
}
const auth = getAuth(firebaseApp);
const db = getFirestore(firebaseApp);

const PHONE_RE = /^\+639\d{9}$/;
const CODE_RE = /^\d{6}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const RESET_CODE_TTL_MS = 5 * 60 * 1000;
const RESET_CODE_MAX_ATTEMPTS = 5;

function generateCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

// Mirrors utils/phone.js's toE164Ph on the app side — kept separate since
// this server deploys standalone from its own server/ directory.
function toE164Ph(input) {
  const digits = (input || '').replace(/[\s-]/g, '');
  if (!/^(?:\+?63|0)9\d{9}$/.test(digits)) return null;
  const national = digits.replace(/^\+?63/, '').replace(/^0/, '');
  return `+63${national}`;
}

// Generic per-key rate limiter: guards against someone hammering the relay
// (and the gateway phone's SIM, or Firebase's own reset-link quota) with
// repeated requests for the same phone/email.
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX = 3;
const requestHistory = new Map(); // key -> timestamps[]

function isRateLimited(key) {
  const now = Date.now();
  const history = (requestHistory.get(key) || []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  requestHistory.set(key, history);
  if (history.length >= RATE_LIMIT_MAX) return true;
  history.push(now);
  return false;
}

async function sendSms(phone, text) {
  const auth = Buffer.from(`${SMSGATE_USERNAME}:${SMSGATE_PASSWORD}`).toString('base64');
  const upstream = await fetch('https://api.sms-gate.app/3rdparty/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Basic ${auth}`,
    },
    body: JSON.stringify({
      textMessage: { text },
      phoneNumbers: [phone],
      ttl: 300,
    }),
  });

  if (!upstream.ok) {
    const detail = await upstream.text().catch(() => '');
    console.error('SMSGate send failed:', upstream.status, detail);
    throw new Error('The SMS gateway could not send the message.');
  }
}

const app = express();
app.use(express.json());

app.get('/health', (req, res) => res.json({ ok: true }));

app.post('/send-otp', async (req, res) => {
  if (req.get('x-relay-key') !== RELAY_API_KEY) {
    return res.status(401).json({ message: 'Unauthorized.' });
  }

  const { phone, code } = req.body || {};
  if (!PHONE_RE.test(phone || '')) {
    return res.status(400).json({ message: 'Invalid phone number.' });
  }
  if (!CODE_RE.test(code || '')) {
    return res.status(400).json({ message: 'Invalid code.' });
  }
  if (isRateLimited(`otp:${phone}`)) {
    return res.status(429).json({ message: 'Too many codes requested for this number. Try again later.' });
  }

  try {
    await sendSms(phone, `Your TraceNet verification code is ${code}. It expires in 5 minutes.`);
    return res.json({ ok: true });
  } catch (e) {
    console.error('send-otp error:', e);
    return res.status(502).json({ message: 'Could not reach the SMS gateway.' });
  }
});

// Lets a user reset their password by SMS instead of email. Unlike the email
// flow (which texts Firebase's own reset link), this texts a short 6-digit
// code instead — a link this long needs multiple concatenated SMS segments
// and PH carriers' anti-smishing filters often silently drop texts
// containing URLs outright, whereas a plain short code (same format as the
// signup OTP) reliably gets through. The code is single-use, stored
// server-side via the Admin SDK (never visible to Firestore security rules,
// since the user isn't signed in yet at this point), and /confirm-password-
// reset-code sets the new password directly once it's verified.
app.post('/request-password-reset-code', async (req, res) => {
  if (req.get('x-relay-key') !== RELAY_API_KEY) {
    return res.status(401).json({ message: 'Unauthorized.' });
  }

  const { email } = req.body || {};
  if (!EMAIL_RE.test(email || '')) {
    return res.status(400).json({ message: 'Invalid email address.' });
  }
  if (isRateLimited(`resetcode:${email.toLowerCase()}`)) {
    return res.status(429).json({ message: 'Too many reset requests for this account. Try again later.' });
  }

  try {
    const userRecord = await auth.getUserByEmail(email);
    const userDoc = await db.collection('users').doc(userRecord.uid).get();
    const data = userDoc.data() || {};

    const phone = data.contactVerified ? toE164Ph(data.contactNumber) : null;
    if (!phone) {
      return res.status(400).json({ message: 'No verified phone number on file for this account.' });
    }

    const code = generateCode();
    await db.collection('passwordResetCodes').doc(userRecord.uid).set({
      code,
      expiresAt: Date.now() + RESET_CODE_TTL_MS,
      attempts: 0,
      createdAt: new Date(),
    });
    await sendSms(phone, `Your TraceNet password reset code is ${code}. It expires in 5 minutes.`);
    return res.json({ ok: true });
  } catch (e) {
    if (e.code === 'auth/user-not-found') {
      return res.status(404).json({ message: 'No account found with that email.' });
    }
    console.error('request-password-reset-code error:', e);
    return res.status(502).json({ message: 'Could not send the reset code. Please try again.' });
  }
});

app.post('/confirm-password-reset-code', async (req, res) => {
  if (req.get('x-relay-key') !== RELAY_API_KEY) {
    return res.status(401).json({ message: 'Unauthorized.' });
  }

  const { email, code, newPassword } = req.body || {};
  if (!EMAIL_RE.test(email || '')) {
    return res.status(400).json({ message: 'Invalid email address.' });
  }
  if (!CODE_RE.test(code || '')) {
    return res.status(400).json({ message: 'Invalid code.' });
  }
  if (typeof newPassword !== 'string' || newPassword.length < 8 || !/[a-zA-Z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
    return res.status(400).json({ message: 'Password must be at least 8 characters and include a letter and a number.' });
  }
  if (isRateLimited(`resetconfirm:${email.toLowerCase()}`)) {
    return res.status(429).json({ message: 'Too many attempts. Please request a new code.' });
  }

  try {
    const userRecord = await auth.getUserByEmail(email);
    const codeRef = db.collection('passwordResetCodes').doc(userRecord.uid);
    const codeSnap = await codeRef.get();
    if (!codeSnap.exists) {
      return res.status(400).json({ message: 'No reset code found. Please request a new one.' });
    }
    const codeData = codeSnap.data();
    if (Date.now() > codeData.expiresAt) {
      return res.status(400).json({ message: 'This code has expired. Please request a new one.' });
    }
    if (codeData.attempts >= RESET_CODE_MAX_ATTEMPTS) {
      return res.status(400).json({ message: 'Too many incorrect attempts. Please request a new code.' });
    }
    if (code !== codeData.code) {
      await codeRef.update({ attempts: codeData.attempts + 1 });
      return res.status(400).json({ message: 'Incorrect code. Please try again.' });
    }

    await auth.updateUser(userRecord.uid, { password: newPassword });
    await codeRef.delete();
    return res.json({ ok: true });
  } catch (e) {
    if (e.code === 'auth/user-not-found') {
      return res.status(404).json({ message: 'No account found with that email.' });
    }
    console.error('confirm-password-reset-code error:', e);
    return res.status(502).json({ message: 'Could not reset your password. Please try again.' });
  }
});

app.listen(PORT, () => console.log(`OTP relay listening on :${PORT}`));
