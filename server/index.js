const express = require('express');

const PORT = process.env.PORT || 3000;
const RELAY_API_KEY = process.env.RELAY_API_KEY;
const SMSGATE_USERNAME = process.env.SMSGATE_USERNAME;
const SMSGATE_PASSWORD = process.env.SMSGATE_PASSWORD;

if (!RELAY_API_KEY || !SMSGATE_USERNAME || !SMSGATE_PASSWORD) {
  console.error('Missing required env vars: RELAY_API_KEY, SMSGATE_USERNAME, SMSGATE_PASSWORD');
  process.exit(1);
}

const PHONE_RE = /^\+639\d{9}$/;
const CODE_RE = /^\d{6}$/;

// Per-phone send limit: guards against someone hammering the relay (and the
// gateway phone's SIM) with repeated sends to the same number.
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX = 3;
const sendHistory = new Map(); // phone -> timestamps[]

function isRateLimited(phone) {
  const now = Date.now();
  const history = (sendHistory.get(phone) || []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  sendHistory.set(phone, history);
  if (history.length >= RATE_LIMIT_MAX) return true;
  history.push(now);
  return false;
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
  if (isRateLimited(phone)) {
    return res.status(429).json({ message: 'Too many codes requested for this number. Try again later.' });
  }

  const auth = Buffer.from(`${SMSGATE_USERNAME}:${SMSGATE_PASSWORD}`).toString('base64');
  try {
    const upstream = await fetch('https://api.sms-gate.app/3rdparty/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Basic ${auth}`,
      },
      body: JSON.stringify({
        textMessage: { text: `Your TraceNet verification code is ${code}. It expires in 5 minutes.` },
        phoneNumbers: [phone],
        ttl: 300,
      }),
    });

    if (!upstream.ok) {
      const detail = await upstream.text().catch(() => '');
      console.error('SMSGate send failed:', upstream.status, detail);
      return res.status(502).json({ message: 'The SMS gateway could not send the code.' });
    }

    return res.json({ ok: true });
  } catch (e) {
    console.error('SMSGate request error:', e);
    return res.status(502).json({ message: 'Could not reach the SMS gateway.' });
  }
});

app.listen(PORT, () => console.log(`OTP relay listening on :${PORT}`));
