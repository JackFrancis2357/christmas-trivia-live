import { read, write } from './store.js';
import { parse, seed, shouldAutoClose, advance, GameError } from './game.js';

export const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers },
  });

export async function body(req, maxBytes = 64_000) {
  if (!(req.headers.get('content-type') || '').startsWith('application/json')) return null;
  const text = await req.text();
  if (text.length > maxBytes) return null;
  try {
    const v = JSON.parse(text);
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

export const gameOf = (g) => (g === 'demo' ? 'demo' : 'party');

export async function load(g) {
  let h = await read(g);
  if (!h.meta) {
    await write(g, seed(g));
    h = await read(g);
  }
  return parse(h);
}

// Automatically reveals the answer once the timer expires or everyone is locked in.
export async function settle(g, now = Date.now()) {
  const s = await load(g);
  if (!shouldAutoClose(s, now)) return s;
  await write(g, advance(s, now));
  return load(g);
}

export const guard = (fn) => async (req) => {
  try {
    return await fn(req);
  } catch (e) {
    if (e instanceof GameError) return json({ error: e.message }, 409);
    console.error(e);
    return json({ error: 'That didn’t go through. Try again.' }, 503);
  }
};
