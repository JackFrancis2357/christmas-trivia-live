import { hit } from '../lib/store.js';
import { password, ready, same, signIn, signOut } from '../lib/auth.js';
import { json, body } from '../lib/http.js';

export async function POST(req) {
  if (!ready()) return json({ error: 'No host password is set up on the server.' }, 503);
  const b = await body(req);
  if (!b) return json({ error: 'Bad request.' }, 400);
  if (b.signOut) return json({ ok: true }, 200, { 'Set-Cookie': signOut() });
  try {
    const ip = (req.headers.get('x-forwarded-for') || 'local').split(',')[0].trim();
    const minute = Math.floor(Date.now() / 60000);
    if ((await hit(`login:${ip}:${minute}`, 120)) > 10) {
      return json({ error: 'Too many tries. Wait a minute.' }, 429);
    }
  } catch (e) {
    console.error(e);
    return json({ error: 'The game server is having trouble.' }, 503);
  }
  if (!same(String(b.password ?? '').trim().toLowerCase(), password().toLowerCase())) {
    return json({ error: "That's not the password." }, 401);
  }
  return json({ ok: true }, 200, { 'Set-Cookie': signIn() });
}
