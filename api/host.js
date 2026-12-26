import { json, body, load, settle, gameOf, guard } from '../lib/http.js';
import { write } from '../lib/store.js';
import { isHost } from '../lib/auth.js';
import { hostMove, view, GameError } from '../lib/game.js';

export const POST = guard(async (req) => {
  if (!isHost(req)) return json({ error: 'Sign in first.' }, 401);
  const b = await body(req, 250_000);
  if (!b) return json({ error: 'Bad request.' }, 400);
  const g = gameOf(b.g);
  const s = await load(g);
  const now = Date.now();

  if (!(await write(g, hostMove(g, s, b, now)))) {
    throw new GameError('The game had already moved on, so nothing changed.');
  }
  const next = b.type === 'remove' ? await settle(g, Date.now()) : await load(g);
  return json(view(g, next, { host: true, now: Date.now() }));
});
