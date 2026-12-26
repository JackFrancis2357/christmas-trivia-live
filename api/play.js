import { json, body, load, settle, gameOf, guard } from '../lib/http.js';
import { write, hit } from '../lib/store.js';
import { join, rejoin, submitAnswer, who, view, tokenOf, nameKey, GameError } from '../lib/game.js';

export const POST = guard(async (req) => {
  const b = await body(req);
  if (!b) return json({ error: 'Bad request.' }, 400);
  const g = gameOf(b.g);
  const now = Date.now();
  const s = await load(g);

  if (b.type === 'join') {
    const { player, op } = join(s, b.name);
    if (!(await write(g, op))) throw new GameError('Someone just took that name. Try another.');
    return json({ token: tokenOf(player), ...view(g, await load(g), { player, now: Date.now() }) });
  }

  if (b.type === 'rejoin') {
    if ((await hit(`try:${g}:${nameKey(b.name)}:${Math.floor(now / 60000)}`, 120)) > 8) {
      return json({ error: 'Too many tries. Wait a minute, or ask the host for your code.' }, 429);
    }
    const player = rejoin(s, b.name, b.code);
    if (!player) throw new GameError('That name and code don’t match. Ask the host to check your code.');
    return json({ token: tokenOf(player), ...view(g, s, { player, now }) });
  }

  const player = who(s, req.headers.get('x-player'));
  if (!player) return json({ error: 'Please join again.', gone: true }, 401);

  if (b.type === 'answer') {
    const op = submitAnswer(s, player, b.value, now);
    if (!(await write(g, op))) throw new GameError('Your answer was already locked in or the round closed.');
    return json(view(g, await settle(g, Date.now()), { player, now: Date.now() }));
  }

  return json({ error: 'Bad request.' }, 400);
});
