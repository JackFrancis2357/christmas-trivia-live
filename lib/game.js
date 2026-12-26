// Pure trivia game engine. Everything is derived deterministically from the Redis hash.
import { randomBytes, randomInt } from 'node:crypto';
import { DEMO_QUESTIONS, DEFAULT_PARTY_QUESTIONS, DEMO_BOTS } from './questions.js';

export class GameError extends Error {}

export const MAX_NAME = 20;
export const MAX_PLAYERS = 40;
export const MAX_TEXT_ANSWER = 80;
export const BASE_POINTS = 500;
export const SPEED_POINTS = 500;
export const STREAK_STEP = 100;
export const STREAK_CAP = 300;

const id = (n = 6) => randomBytes(n).toString('hex');
const clean = (s, max) =>
  String(s ?? '')
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ')
    .trim()
    .slice(0, max);
export const nameKey = (s) => clean(s, MAX_NAME).toLowerCase();
const normText = (s) => clean(s, 120).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const stamp = (m) => `${m.epoch}:${m.round}:${m.phase}:${m.n}`;

function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  const curr = new Array(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

export const defaultDeck = (g) =>
  structuredClone(g === 'demo' ? DEMO_QUESTIONS : DEFAULT_PARTY_QUESTIONS);

const freshMeta = (g, deck, title) => ({
  phase: 'lobby',
  round: 0,
  n: 0,
  epoch: id(),
  title: title || (g === 'demo' ? 'Christmas Trivia Live' : 'Christmas Trivia Live'),
  startedAt: 0,
  endsAt: 0,
  closedAt: 0,
  deck: deck ?? defaultDeck(g),
  customDeck: false,
});

const botPlayers = (g) =>
  g !== 'demo'
    ? {}
    : Object.fromEntries(
        DEMO_BOTS.map((b, i) => [
          `p:${b.id}`,
          JSON.stringify({ id: b.id, name: b.name, bot: true, seq: i }),
        ]),
      );

export const seed = (g) => {
  const m = freshMeta(g);
  return { nx: 'meta', set: { meta: JSON.stringify(m), at: stamp(m), ...botPlayers(g) } };
};

export function parse(h) {
  const s = {
    rev: Number(h.rev ?? 0),
    at: h.at,
    meta: JSON.parse(h.meta),
    players: [],
    answers: {},
  };
  for (const [f, v] of Object.entries(h)) {
    const [k, a, b] = f.split(':');
    if (k === 'p') s.players.push(JSON.parse(v));
    else if (k === 'a') (s.answers[a] ??= {})[b] = JSON.parse(v);
  }
  s.players.sort((x, y) => x.seq - y.seq || (x.id < y.id ? -1 : 1));
  s.active = s.players.filter((p) => !p.out);
  return s;
}

export const questionAt = (s, r = s.meta.round) => s.meta.deck[r] ?? null;

// Demo bots have future timestamps so they visibly lock in during the countdown.
export function visibleAnswers(s, r = s.meta.round, now = Date.now()) {
  const raw = s.answers[r] ?? {};
  const activeIds = new Set(s.active.map((p) => p.id));
  const out = {};
  for (const [pid, rec] of Object.entries(raw)) {
    if (!activeIds.has(pid)) continue;
    if (s.meta.phase === 'question' && r === s.meta.round && rec.bot && rec.ts > now) continue;
    out[pid] = rec;
  }
  return out;
}

// Compute accuracy in [0, 1] for one player's answer to question q.
export function gradeAnswer(q, rec, closestDiff = null) {
  if (!rec) return { accuracy: 0, exact: false };
  const v = rec.v;
  if (q.type === 'mc' || q.type === 'tf' || q.type === 'list') {
    const exact = Number(v) === q.correct[0];
    return { accuracy: exact ? 1 : 0, exact };
  }
  if (q.type === 'multi') {
    const picked = Array.isArray(v) ? [...new Set(v.map(Number))] : [];
    const correctSet = new Set(q.correct);
    const hits = picked.filter((i) => correctSet.has(i)).length;
    const wrong = picked.filter((i) => !correctSet.has(i)).length;
    const exact = hits === q.correct.length && wrong === 0;
    if (exact) return { accuracy: 1, exact: true };
    const partial = Math.max(0, (hits - wrong * 0.5) / Math.max(1, q.correct.length));
    return { accuracy: Number(partial.toFixed(3)), exact: false };
  }
  if (q.type === 'number') {
    const num = Number(v);
    if (!Number.isFinite(num)) return { accuracy: 0, exact: false };
    const diff = Math.abs(num - q.answer);
    if (diff === 0) return { accuracy: 1, exact: true };
    if (q.tolerance > 0 && diff <= q.tolerance) {
      const frac = 1 - 0.65 * (diff / q.tolerance);
      return { accuracy: Number(Math.max(0.35, frac).toFixed(3)), exact: false };
    }
    if (closestDiff !== null && diff === closestDiff) {
      return { accuracy: 0.5, exact: false };
    }
    return { accuracy: 0, exact: false };
  }
  if (q.type === 'text') {
    const guess = normText(v);
    if (!guess) return { accuracy: 0, exact: false };
    for (const acc of q.accepted ?? []) {
      const target = normText(acc);
      if (!target) continue;
      if (guess === target) return { accuracy: 1, exact: true };
      const maxDist = target.length >= 7 ? 2 : target.length >= 5 ? 1 : 0;
      if (maxDist > 0 && levenshtein(guess, target) <= maxDist) return { accuracy: 1, exact: true };
    }
    return { accuracy: 0, exact: false };
  }
  return { accuracy: 0, exact: false };
}

const SCORED_PHASES = new Set(['reveal', 'leaderboard', 'final']);

// Computes round-by-round scores, streaks, rank movement, and summary stats.
export function computeStandings(s, upToRound = null) {
  const includedRounds =
    upToRound !== null
      ? upToRound
      : s.meta.phase === 'lobby'
        ? 0
        : s.meta.round + (SCORED_PHASES.has(s.meta.phase) ? 1 : 0);

  const stats = Object.fromEntries(
    s.active.map((p) => [
      p.id,
      {
        id: p.id,
        name: p.name,
        bot: !!p.bot,
        pts: 0,
        prevPts: 0,
        roundPts: 0,
        basePts: 0,
        speedPts: 0,
        streakPts: 0,
        streak: 0,
        bestStreak: 0,
        correctCount: 0,
        answeredCount: 0,
        fastestMs: null,
        lastAccuracy: 0,
        lastExact: false,
        lastElapsedMs: null,
      },
    ]),
  );

  let lastRoundMeta = null;

  for (let r = 0; r < includedRounds; r++) {
    const q = s.meta.deck[r];
    if (!q) continue;
    const raw = s.answers[r] ?? {};
    const durationMs = Math.max(5000, (q.time || 20) * 1000);
    const mult = q.double ? 2 : 1;

    // For closest-number fallback when nobody is inside tolerance
    let closestDiff = null;
    if (q.type === 'number') {
      let anyInside = false;
      let minDiff = Infinity;
      for (const p of s.active) {
        const rec = raw[p.id];
        if (!rec) continue;
        const n = Number(rec.v);
        if (!Number.isFinite(n)) continue;
        const d = Math.abs(n - q.answer);
        if (d <= (q.tolerance ?? 0)) anyInside = true;
        if (d < minDiff) minDiff = d;
      }
      if (!anyInside && Number.isFinite(minDiff)) closestDiff = minDiff;
    }

    // Snapshot previous round totals for rank delta calculation
    if (r === includedRounds - 1) {
      for (const st of Object.values(stats)) {
        st.prevPts = st.pts;
        st.roundPts = 0;
        st.basePts = 0;
        st.speedPts = 0;
        st.streakPts = 0;
        st.lastAccuracy = 0;
        st.lastExact = false;
        st.lastElapsedMs = null;
      }
    }

    let fastestCorrect = null;

    for (const p of s.active) {
      const st = stats[p.id];
      const rec = raw[p.id];
      if (!rec) {
        st.streak = 0;
        continue;
      }
      st.answeredCount++;
      const elapsedMs = Math.max(0, Number(rec.ms ?? durationMs));
      const { accuracy, exact } = gradeAnswer(q, rec, closestDiff);

      let basePts = 0;
      let speedPts = 0;
      let streakPts = 0;
      let earned = 0;

      if (accuracy > 0) {
        const speedFrac = Math.max(0, Math.min(1, 1 - elapsedMs / durationMs));
        basePts = Math.round(BASE_POINTS * mult * accuracy);
        speedPts = Math.round(SPEED_POINTS * mult * speedFrac * accuracy);
        if (exact || accuracy >= 0.75) {
          streakPts = st.streak >= 1 ? Math.min(STREAK_CAP, st.streak * STREAK_STEP) : 0;
          st.streak++;
          if (st.streak > st.bestStreak) st.bestStreak = st.streak;
          st.correctCount++;
          if (st.fastestMs === null || elapsedMs < st.fastestMs) st.fastestMs = elapsedMs;
        } else {
          st.streak = 0;
        }
        earned = basePts + speedPts + streakPts;
        st.pts += earned;

        if (r === includedRounds - 1 && (exact || accuracy >= 0.75)) {
          if (!fastestCorrect || elapsedMs < fastestCorrect.ms) {
            fastestCorrect = { id: p.id, name: p.name, ms: elapsedMs, pts: earned };
          }
        }
      } else {
        st.streak = 0;
      }

      if (r === includedRounds - 1) {
        st.roundPts = earned;
        st.basePts = basePts;
        st.speedPts = speedPts;
        st.streakPts = streakPts;
        st.lastAccuracy = accuracy;
        st.lastExact = exact;
        st.lastElapsedMs = elapsedMs;
      }
    }

    if (r === includedRounds - 1) {
      lastRoundMeta = { fastestCorrect, closestDiff };
    }
  }

  const allRows = Object.values(stats);
  // Previous ranks (before the latest scored round)
  const prevSorted = [...allRows].sort((a, b) => b.prevPts - a.prevPts || a.name.localeCompare(b.name));
  const prevRankOf = {};
  prevSorted.forEach((x) => {
    prevRankOf[x.id] = 1 + prevSorted.filter((y) => y.prevPts > x.prevPts).length;
  });

  const rows = allRows.sort((a, b) => b.pts - a.pts || b.roundPts - a.roundPts || a.name.localeCompare(b.name));
  rows.forEach((x) => {
    x.rank = 1 + rows.filter((y) => y.pts > x.pts).length;
    x.prevRank = includedRounds > 1 ? prevRankOf[x.id] : x.rank;
    x.rankDelta = includedRounds > 1 ? x.prevRank - x.rank : 0; // positive = moved UP
  });

  return { rows, lastRoundMeta };
}

// Builds Mentimeter/Kahoot-style distribution summary for the reveal screen
export function buildRevealStats(s, r = s.meta.round) {
  const q = s.meta.deck[r];
  if (!q) return null;
  const raw = s.answers[r] ?? {};
  const activeMap = Object.fromEntries(s.active.map((p) => [p.id, p]));
  const entries = Object.entries(raw).filter(([pid]) => activeMap[pid]);
  const totalAnswered = entries.length;

  if (q.type === 'mc' || q.type === 'tf' || q.type === 'list' || q.type === 'multi') {
    const counts = q.options.map(() => 0);
    for (const [, rec] of entries) {
      if (q.type === 'multi') {
        for (const idx of Array.isArray(rec.v) ? rec.v : []) {
          if (idx >= 0 && idx < counts.length) counts[idx]++;
        }
      } else {
        const idx = Number(rec.v);
        if (idx >= 0 && idx < counts.length) counts[idx]++;
      }
    }
    return {
      totalAnswered,
      bars: q.options.map((label, i) => ({
        index: i,
        label,
        count: counts[i],
        pct: totalAnswered ? Math.round((counts[i] / totalAnswered) * 100) : 0,
        correct: q.correct.includes(i),
      })),
    };
  }

  if (q.type === 'number') {
    const guesses = entries
      .map(([pid, rec]) => {
        const val = Number(rec.v);
        return {
          name: activeMap[pid].name,
          value: val,
          diff: Math.abs(val - q.answer),
          ms: rec.ms,
        };
      })
      .filter((x) => Number.isFinite(x.value))
      .sort((a, b) => a.diff - b.diff || a.ms - b.ms);
    return {
      totalAnswered,
      target: q.answer,
      tolerance: q.tolerance,
      unit: q.unit || '',
      guesses: guesses.slice(0, 12),
    };
  }

  // text short answer — group similar answers
  const groups = new Map();
  for (const [, rec] of entries) {
    const label = clean(rec.v, MAX_TEXT_ANSWER);
    const k = normText(label);
    if (!k) continue;
    const prev = groups.get(k);
    if (prev) prev.count++;
    else {
      const { exact } = gradeAnswer(q, rec);
      groups.set(k, { label, count: 1, correct: exact });
    }
  }
  const bars = [...groups.values()]
    .sort((a, b) => Number(b.correct) - Number(a.correct) || b.count - a.count)
    .slice(0, 8)
    .map((x) => ({
      ...x,
      pct: totalAnswered ? Math.round((x.count / totalAnswered) * 100) : 0,
    }));
  return { totalAnswered, accepted: q.accepted, bars };
}

// ---- Player Moves ----
export function join(s, rawName) {
  const name = clean(rawName, MAX_NAME);
  if (!name) throw new GameError('Type your name first.');
  if (s.active.length >= MAX_PLAYERS) throw new GameError('The lobby is full.');
  if (s.active.some((p) => nameKey(p.name) === nameKey(name))) {
    throw new GameError('Someone already has that name. If it’s you, tap “I’m already playing” and enter your code.');
  }
  let code;
  do code = String(randomInt(100, 1000));
  while (s.players.some((p) => p.code === code));
  const p = { id: id(), name, code, t: id(16), seq: Date.now() };
  return {
    player: p,
    op: { nx: `n:${nameKey(name)}`, set: { [`n:${nameKey(name)}`]: p.id, [`p:${p.id}`]: JSON.stringify(p) } },
  };
}

export const rejoin = (s, name, code) =>
  s.active.find((p) => !p.bot && nameKey(p.name) === nameKey(name) && p.code === String(code ?? '').trim());

export const who = (s, token) => {
  const [pid, t] = String(token ?? '').split('.');
  return s.active.find((p) => p.id === pid && p.t && p.t === t);
};

export const tokenOf = (p) => `${p.id}.${p.t}`;

export function submitAnswer(s, p, rawValue, now = Date.now()) {
  if (s.meta.phase !== 'question') throw new GameError('Answers are closed for this round.');
  const q = questionAt(s);
  if (!q) throw new GameError('No active question.');
  if (s.meta.endsAt && now > s.meta.endsAt + 1200) throw new GameError('Time is up!');
  if (s.answers[s.meta.round]?.[p.id]) throw new GameError('Your answer is already locked in!');

  let v;
  if (q.type === 'mc' || q.type === 'tf' || q.type === 'list') {
    const idx = Number(rawValue);
    if (!Number.isInteger(idx) || idx < 0 || idx >= q.options.length) {
      throw new GameError('Pick one of the choices.');
    }
    v = idx;
  } else if (q.type === 'multi') {
    if (!Array.isArray(rawValue)) throw new GameError('Pick at least one option.');
    const arr = [...new Set(rawValue.map(Number))].filter(
      (i) => Number.isInteger(i) && i >= 0 && i < q.options.length,
    );
    if (!arr.length) throw new GameError('Pick at least one option.');
    v = arr.sort((a, b) => a - b);
  } else if (q.type === 'number') {
    const cleaned = String(rawValue ?? '').replace(/,/g, '').trim();
    const num = Number(cleaned);
    if (cleaned === '' || !Number.isFinite(num)) throw new GameError('Enter a valid number.');
    v = num;
  } else if (q.type === 'text') {
    const text = clean(rawValue, MAX_TEXT_ANSWER);
    if (!text) throw new GameError('Type your answer first!');
    v = text;
  } else {
    throw new GameError('Unsupported question type.');
  }

  const durationMs = Math.max(5000, (q.time || 20) * 1000);
  const ms = Math.max(100, Math.min(durationMs, now - (s.meta.startedAt || now)));
  const rec = { v, ts: now, ms };
  const field = `a:${s.meta.round}:${p.id}`;
  return { at: s.at, nx: field, set: { [field]: JSON.stringify(rec) } };
}

// ---- Demo Bot Answer Synthesis ----
function makeBotAnswers(s, r, startedAt) {
  const q = s.meta.deck[r];
  if (!q) return {};
  const durationMs = Math.max(5000, (q.time || 20) * 1000);
  const out = {};

  for (const p of s.active.filter((x) => x.bot)) {
    const cfg = DEMO_BOTS.find((b) => b.id === p.id) ?? { skill: 0.65, minMs: 2000, maxMs: 7000 };
    const maxDelay = Math.min(cfg.maxMs, durationMs - 2500);
    const minDelay = Math.min(cfg.minMs, maxDelay);
    const ms = randomInt(Math.max(800, minDelay), Math.max(1200, maxDelay + 1));
    const right = Math.random() < cfg.skill;

    let v;
    if (q.type === 'mc' || q.type === 'tf' || q.type === 'list') {
      if (right) v = q.correct[0];
      else {
        const wrong = q.options.map((_, i) => i).filter((i) => !q.correct.includes(i));
        v = wrong.length ? wrong[randomInt(wrong.length)] : 0;
      }
    } else if (q.type === 'multi') {
      if (right) v = [...q.correct];
      else {
        const pool = [...q.correct];
        const wrong = q.options.map((_, i) => i).filter((i) => !q.correct.includes(i));
        if (pool.length > 1 && Math.random() < 0.5) pool.pop();
        else if (wrong.length) pool.push(wrong[randomInt(wrong.length)]);
        v = [...new Set(pool)].sort((a, b) => a - b);
      }
    } else if (q.type === 'number') {
      const spread = Math.max(1, Math.round((q.tolerance || 10) * (right ? 0.45 : 1.6)));
      const offset = right ? randomInt(-spread, spread + 1) : (Math.random() < 0.5 ? -1 : 1) * randomInt(Math.max(1, q.tolerance + 1), Math.max(2, q.tolerance + spread + 1));
      v = Math.round(q.answer + offset);
    } else {
      v = right ? q.accepted[0] : ['Dasher', 'Frosty', 'Scrooge', 'Buddy', 'Tinsel'][randomInt(5)];
    }

    out[`a:${r}:${p.id}`] = JSON.stringify({ v, ts: startedAt + ms, ms, bot: true });
  }
  return out;
}

// ---- Phase Flow & Auto-Settle ----
const isLastRound = (s) => s.meta.round >= s.meta.deck.length - 1;

export const nextPhase = (s) =>
  ({
    lobby: 'question',
    question: 'reveal',
    reveal: isLastRound(s) ? 'final' : 'leaderboard',
    leaderboard: 'question',
    final: null,
  })[s.meta.phase];

export function everyoneAnswered(s, now = Date.now()) {
  if (s.meta.phase !== 'question') return false;
  if (!s.active.length) return false;
  const vis = visibleAnswers(s, s.meta.round, now);
  return s.active.every((p) => !!vis[p.id]);
}

export function shouldAutoClose(s, now = Date.now()) {
  if (s.meta.phase !== 'question') return false;
  if (s.meta.endsAt && now >= s.meta.endsAt) return true;
  // Auto-close once all players (including demo bots' visible answers) have locked in
  return everyoneAnswered(s, now);
}

const go = (s, patch, extra = {}) => {
  const m = { ...s.meta, ...patch, n: s.meta.n + 1 };
  return { at: s.at, del: extra.del ?? [], set: { ...extra.set, meta: JSON.stringify(m), at: stamp(m) } };
};

export function advance(s, now = Date.now()) {
  const to = nextPhase(s);
  if (!to) throw new GameError('The game is over.');
  if (s.meta.phase === 'lobby' && !s.active.length) throw new GameError('Wait for at least one player to join.');
  if (s.meta.phase === 'lobby' && !s.meta.deck.length) throw new GameError('Add at least one question first.');

  if (to === 'question') {
    const nr = s.meta.phase === 'lobby' ? 0 : s.meta.round + 1;
    const q = s.meta.deck[nr];
    if (!q) throw new GameError('No more questions left.');
    const durationMs = Math.max(5000, (q.time || 20) * 1000);
    const startedAt = now;
    const endsAt = startedAt + durationMs;
    const bots = makeBotAnswers(s, nr, startedAt);
    return go(s, { phase: 'question', round: nr, startedAt, endsAt, closedAt: 0 }, { set: bots });
  }

  if (to === 'reveal') {
    return go(s, { phase: 'reveal', closedAt: now });
  }

  return go(s, { phase: to });
}

export function sanitizeQuestion(q, fallbackId) {
  const type = ['mc', 'tf', 'list', 'multi', 'number', 'text'].includes(q.type) ? q.type : 'mc';
  const prompt = clean(q.prompt, 260);
  if (!prompt) throw new GameError('Question prompt cannot be empty.');
  const time = Math.max(5, Math.min(180, parseInt(q.time, 10) || (type === 'tf' ? 15 : type === 'mc' ? 20 : 25)));
  const double = !!q.double;
  const note = clean(q.note || '', 220);
  const category = clean(q.category || '', 40);
  const base = { id: clean(q.id || fallbackId || id(3), 16), type, prompt, time, double, note, category };

  if (type === 'tf') {
    const c = Number(Array.isArray(q.correct) ? q.correct[0] : q.correct) === 1 ? 1 : 0;
    return { ...base, options: ['True', 'False'], correct: [c] };
  }
  if (type === 'mc' || type === 'list' || type === 'multi') {
    const options = (Array.isArray(q.options) ? q.options : []).map((o) => clean(o, 100)).filter(Boolean).slice(0, 16);
    if (options.length < 2) throw new GameError('Provide at least 2 answer choices.');
    let correct = (Array.isArray(q.correct) ? q.correct : [q.correct])
      .map(Number)
      .filter((i) => Number.isInteger(i) && i >= 0 && i < options.length);
    correct = [...new Set(correct)].sort((a, b) => a - b);
    if (!correct.length) correct = [0];
    if (type !== 'multi') correct = [correct[0]];
    return { ...base, options, correct };
  }
  if (type === 'number') {
    const answer = Number(q.answer);
    if (!Number.isFinite(answer)) throw new GameError('Closest Number needs a numeric answer.');
    const tolerance = Math.max(0, Number(q.tolerance ?? Math.max(1, Math.round(Math.abs(answer) * 0.15))));
    return { ...base, answer, tolerance, unit: clean(q.unit || '', 20) };
  }
  // text
  const accepted = (Array.isArray(q.accepted) ? q.accepted : String(q.accepted || '').split(/[|;]/))
    .map((s) => clean(s, 80))
    .filter(Boolean)
    .slice(0, 12);
  if (!accepted.length) throw new GameError('Short Answer needs at least one accepted answer.');
  return { ...base, accepted };
}

export function hostMove(g, s, a, now = Date.now()) {
  if (a.at !== undefined && a.at !== s.at && ['next', 'skip', 'reopen'].includes(a.type)) {
    throw new GameError('The game had already moved on, so nothing changed.');
  }

  if (a.type === 'next') return advance(s, now);

  if (a.type === 'skip') {
    if (s.meta.phase !== 'question') throw new GameError('You can only skip during an active question.');
    const r = s.meta.round;
    const del = Object.keys(s.answers[r] ?? {}).map((pid) => `a:${r}:${pid}`);
    if (r >= s.meta.deck.length - 1) return go(s, { phase: 'final', closedAt: now }, { del });
    const nr = r + 1;
    const q = s.meta.deck[nr];
    const durationMs = Math.max(5000, (q.time || 20) * 1000);
    const bots = makeBotAnswers(s, nr, now);
    return go(s, { phase: 'question', round: nr, startedAt: now, endsAt: now + durationMs, closedAt: 0 }, { del, set: bots });
  }

  if (a.type === 'extend') {
    if (s.meta.phase !== 'question') throw new GameError('Only available during a live question.');
    const extra = Math.max(5, Math.min(60, Number(a.seconds) || 10)) * 1000;
    return go(s, { endsAt: Math.max(now, s.meta.endsAt) + extra });
  }

  if (a.type === 'remove') {
    const p = s.active.find((x) => x.id === a.id);
    if (!p) throw new GameError('That player is already gone.');
    return { del: [`n:${nameKey(p.name)}`], set: { [`p:${p.id}`]: JSON.stringify({ ...p, out: true }) } };
  }

  if (a.type === 'setDeck') {
    if (s.meta.phase !== 'lobby') throw new GameError('Restart to the lobby before replacing the question deck.');
    const incoming = Array.isArray(a.questions) ? a.questions : [];
    if (!incoming.length) throw new GameError('The deck needs at least one question.');
    if (incoming.length > 60) throw new GameError('Maximum 60 questions per game.');
    const deck = incoming.map((q, i) => sanitizeQuestion(q, `q${i + 1}`));
    const title = clean(a.title || s.meta.title, 50) || s.meta.title;
    return go(s, { deck, title, customDeck: true });
  }

  if (a.type === 'loadDefault') {
    if (s.meta.phase !== 'lobby') throw new GameError('Restart to the lobby first.');
    return go(s, { deck: defaultDeck(g), customDeck: false });
  }

  if (a.type === 'addQuestion') {
    if (s.meta.phase !== 'lobby') throw new GameError('Restart to the lobby to edit questions.');
    if (s.meta.deck.length >= 60) throw new GameError('Maximum 60 questions per game.');
    const q = sanitizeQuestion(a.question, `q${s.meta.deck.length + 1}`);
    return go(s, { deck: [...s.meta.deck, q], customDeck: true });
  }

  if (a.type === 'deleteQuestion') {
    if (s.meta.phase !== 'lobby') throw new GameError('Restart to the lobby to edit questions.');
    const idx = Number(a.index);
    if (!Number.isInteger(idx) || idx < 0 || idx >= s.meta.deck.length) throw new GameError('Invalid question.');
    if (s.meta.deck.length <= 1) throw new GameError('Keep at least one question.');
    const deck = s.meta.deck.filter((_, i) => i !== idx);
    return go(s, { deck, customDeck: true });
  }

  if (a.type === 'moveQuestion') {
    if (s.meta.phase !== 'lobby') throw new GameError('Restart to the lobby to reorder questions.');
    const idx = Number(a.index);
    const dir = Number(a.dir) < 0 ? -1 : 1;
    const to = idx + dir;
    if (!Number.isInteger(idx) || idx < 0 || idx >= s.meta.deck.length || to < 0 || to >= s.meta.deck.length) {
      return go(s, {});
    }
    const deck = [...s.meta.deck];
    [deck[idx], deck[to]] = [deck[to], deck[idx]];
    return go(s, { deck, customDeck: true });
  }

  if (a.type === 'restart' || a.type === 'clear') {
    const del = [];
    for (const [r, map] of Object.entries(s.answers)) {
      for (const pid of Object.keys(map)) del.push(`a:${r}:${pid}`);
    }
    for (const p of s.players) {
      if (p.out || (a.type === 'clear' && !p.bot)) {
        del.push(`p:${p.id}`);
        if (!p.out) del.push(`n:${nameKey(p.name)}`);
      }
    }
    const m = freshMeta(g, s.meta.deck, s.meta.title);
    m.customDeck = !!s.meta.customDeck;
    return { at: s.at, del, set: { meta: JSON.stringify(m), at: stamp(m), ...(a.type === 'clear' ? botPlayers(g) : {}) } };
  }

  throw new GameError('Unknown action.');
}

// ---- Tailored Screen Views (correct answers stay hidden during `question`) ----
export function view(g, s, { player, host, now = Date.now() } = {}) {
  const { phase, round, deck } = s.meta;
  const revealed = SCORED_PHASES.has(phase);
  const q = phase === 'lobby' ? null : questionAt(s);
  const vis = phase === 'question' ? visibleAnswers(s, round, now) : (s.answers[round] ?? {});
  const { rows: leaderboard, lastRoundMeta } = computeStandings(s);

  const publicQ = q && {
    id: q.id,
    type: q.type,
    category: q.category || '',
    prompt: q.prompt,
    options: q.options ?? null,
    unit: q.unit ?? '',
    time: q.time || 20,
    double: !!q.double,
    ...(revealed || host
      ? {
          correct: q.correct ?? null,
          answer: q.answer ?? null,
          tolerance: q.tolerance ?? null,
          accepted: q.accepted ?? null,
          note: q.note || '',
        }
      : {}),
  };

  const v = {
    game: g,
    title: s.meta.title || 'Christmas Trivia Live',
    rev: s.rev,
    at: s.at,
    now,
    phase,
    round: round + 1,
    rounds: deck.length,
    startedAt: s.meta.startedAt || 0,
    endsAt: s.meta.endsAt || 0,
    players: s.active.map((p) => ({
      id: p.id,
      name: p.name,
      bot: !!p.bot,
      done: !!vis[p.id],
    })),
    answeredCount: Object.keys(vis).length,
    allIn: phase === 'question' && everyoneAnswered(s, now),
    question: publicQ,
    leaderboard,
  };

  if (revealed) {
    v.reveal = buildRevealStats(s, round);
    v.fastest = lastRoundMeta?.fastestCorrect ?? null;
  }

  if (player) {
    const myRec = s.answers[round]?.[player.id] ?? null;
    const myRow = leaderboard.find((r) => r.id === player.id);
    const idx = leaderboard.findIndex((r) => r.id === player.id);
    const ahead = idx > 0 ? leaderboard[idx - 1] : null;
    v.me = {
      id: player.id,
      name: player.name,
      code: player.code,
      answered: !!myRec,
      myAnswer: myRec ? { v: myRec.v, ms: myRec.ms } : null,
      stats: myRow ?? null,
      chasing: ahead ? { name: ahead.name, gap: ahead.pts - (myRow?.pts ?? 0) } : null,
    };
  }

  if (host) {
    v.host = {
      next: nextPhase(s),
      customDeck: !!s.meta.customDeck,
      roster: s.active.map((p) => ({
        id: p.id,
        name: p.name,
        code: p.code,
        bot: !!p.bot,
        done: !!vis[p.id],
      })),
      deck: deck.map((item, i) => ({
        index: i,
        id: item.id,
        type: item.type,
        prompt: item.prompt,
        options: item.options ?? null,
        correct: item.correct ?? null,
        answer: item.answer ?? null,
        tolerance: item.tolerance ?? null,
        unit: item.unit ?? '',
        accepted: item.accepted ?? null,
        time: item.time,
        double: !!item.double,
        note: item.note || '',
        category: item.category || '',
      })),
    };
  }

  return v;
}
