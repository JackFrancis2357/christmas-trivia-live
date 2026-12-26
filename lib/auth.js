import { createHmac, createHash, timingSafeEqual } from 'node:crypto';

const COOKIE = 'quiz_host';
const HOURS = 24 * 7;
const onVercel = !!process.env.VERCEL;
const secret = () => process.env.SESSION_SECRET || (onVercel ? null : 'local-dev-only');
export const password = () => process.env.ADMIN_PASSWORD || (onVercel ? null : 'jingle');

const sha = (v) => createHash('sha256').update(v).digest();
export const same = (a, b) => timingSafeEqual(sha(String(a)), sha(String(b)));
// Signing with the password too means changing ADMIN_PASSWORD signs everyone out.
const sign = (v) => createHmac('sha256', `${secret()}:${password()}`).update(v).digest('base64url');
export const ready = () => !!(secret() && password());

const cookie = (v, age) =>
  `${COOKIE}=${v}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${onVercel ? '; Secure' : ''}`;

export function signIn() {
  const exp = String(Date.now() + HOURS * 3600e3);
  return cookie(`${exp}.${sign(exp)}`, HOURS * 3600);
}

export const signOut = () => cookie('', 0);

export function isHost(req) {
  if (!ready()) return false;
  const m = (req.headers.get('cookie') || '').match(new RegExp(`(?:^|; )${COOKIE}=([^;]+)`));
  const [exp, sig] = (m?.[1] || '').split('.');
  return !!sig && same(sig, sign(exp)) && Number(exp) > Date.now();
}
