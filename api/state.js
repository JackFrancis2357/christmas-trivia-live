import { json, load, settle, gameOf, guard } from '../lib/http.js';
import { isHost } from '../lib/auth.js';
import { view, who, shouldAutoClose, visibleAnswers } from '../lib/game.js';

// Many phones polling at the same instant share one database read.
const cache = {};
const shared = (g) => {
  if (!cache[g] || Date.now() - cache[g].t > 250) {
    const s = load(g);
    cache[g] = { t: Date.now(), s };
    s.catch(() => { delete cache[g]; });
  }
  return cache[g].s;
};

export const GET = guard(async (req) => {
  const q = new URL(req.url).searchParams;
  const g = gameOf(q.get('g'));
  const host = q.has('host');
  if (host && !isHost(req)) return json({ error: 'Sign in first.' }, 401);

  const token = req.headers.get('x-player');
  const now = Date.now();
  let s = await (host ? load(g) : shared(g));

  // Auto-close the question when the timer runs out or every player (including bots) is in
  if (shouldAutoClose(s, now)) {
    delete cache[g];
    s = await settle(g, now);
  }

  const visCount =
    s.meta.phase === 'question' ? Object.keys(visibleAnswers(s, s.meta.round, now)).length : -1;
  const wantRev = q.get('rev');
  const wantAns = q.get('ans');
  if (wantRev === String(s.rev) && (visCount < 0 || wantAns === String(visCount))) {
    return json({ rev: s.rev, ans: visCount, now, same: true });
  }

  const player = token ? who(s, token) : null;
  return json({
    ...view(g, s, { player, host, now }),
    ans: visCount,
    ...(token && !player && { gone: true }),
  });
});
