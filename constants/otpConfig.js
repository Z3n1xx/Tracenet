// Fill these in once the OTP relay server is deployed (see /server) and the
// gateway Android phone is registered with it — until then, requestOtp()
// calls will fail with a clear "not configured" error instead of silently
// doing nothing.
export const RELAY_BASE_URL = ''; // e.g. 'https://tracenet-otp-relay.up.railway.app'
export const RELAY_API_KEY = ''; // must match RELAY_API_KEY in the server's .env
