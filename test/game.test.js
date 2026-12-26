import test from 'node:test';
import assert from 'node:assert/strict';
import {
  seed, parse, join, rejoin, submitAnswer, advance, hostMove,
  view, shouldAutoClose, computeStandings, GameError,
} from '../lib/game.js';
import { read, write, resetLocal } from '../lib/store.js';

async function loadState(g = 'party') {
  let h = await read(g);
  if (!h.meta) {
    await write(g, seed(g));
    h = await read(g);
  }
  return parse(h);
}

test('speed-weighted scoring gives faster correct players more points and updates leaderboard every round', async () => {
  resetLocal();
  let s = await loadState('party');

  // Two players join
  const j1 = join(s, 'Alice');
  assert.ok(await write('party', j1.op));
  s = await loadState('party');
  const j2 = join(s, 'Bob');
  assert.ok(await write('party', j2.op));
  s = await loadState('party');

  // Duplicate name blocked
  assert.throws(() => join(s, 'alice'), GameError);

  // Rejoin works with 3-digit code
  assert.equal(rejoin(s, 'Alice', j1.player.code)?.id, j1.player.id);
  assert.equal(rejoin(s, 'Alice', '000'), undefined);

  // Host starts round 1 (mc)
  const t0 = 1_700_000_000_000;
  assert.ok(await write('party', advance(s, t0)));
  s = await loadState('party');
  assert.equal(s.meta.phase, 'question');

  // Correct answer must NOT leak to players during question phase
  const playerView = view('party', s, { player: j1.player, now: t0 + 1000 });
  assert.equal(playerView.question.correct, undefined);

  // Alice answers in 2s, Bob answers in 14s — both correct (index 2 on default party Q1)
  const correctIdx = s.meta.deck[0].correct[0];
  assert.ok(await write('party', submitAnswer(s, j1.player, correctIdx, t0 + 2000)));
  s = await loadState('party');
  assert.ok(await write('party', submitAnswer(s, j2.player, correctIdx, t0 + 14000)));
  s = await loadState('party');

  assert.equal(shouldAutoClose(s, t0 + 14500), true);
  assert.ok(await write('party', advance(s, t0 + 14500)));
  s = await loadState('party');
  assert.equal(s.meta.phase, 'reveal');

  const rv = view('party', s, { player: j1.player, now: t0 + 15000 });
  assert.equal(rv.fastest.name, 'Alice');
  const aliceRow = rv.leaderboard.find((r) => r.name === 'Alice');
  const bobRow = rv.leaderboard.find((r) => r.name === 'Bob');
  assert.ok(aliceRow.pts > bobRow.pts, `Expected Alice (${aliceRow.pts}) > Bob (${bobRow.pts})`);
  assert.equal(aliceRow.rank, 1);
  assert.equal(bobRow.rank, 2);

  // Next phase after reveal on round 1 is leaderboard!
  assert.ok(await write('party', advance(s, t0 + 16000)));
  s = await loadState('party');
  assert.equal(s.meta.phase, 'leaderboard');
});

test('all 6 question types score accurately (mc, tf, list, multi partial credit, number, text typo-tolerant)', async () => {
  resetLocal();
  let s = await loadState('party');
  const deck = [
    { id: 'q1', type: 'mc', prompt: 'MC?', options: ['A', 'B', 'C', 'D'], correct: [1], time: 20 },
    { id: 'q2', type: 'tf', prompt: 'TF?', options: ['True', 'False'], correct: [0], time: 15 },
    { id: 'q3', type: 'list', prompt: 'List?', options: ['1', '2', '3', '4', '5', '6'], correct: [4], time: 20 },
    { id: 'q4', type: 'multi', prompt: 'Multi?', options: ['A', 'B', 'C', 'D'], correct: [0, 2], time: 20 },
    { id: 'q5', type: 'number', prompt: 'Num?', answer: 100, tolerance: 20, unit: 'pts', time: 20 },
    { id: 'q6', type: 'text', prompt: 'Text?', accepted: ['Rudolph'], time: 20, double: true },
  ];
  assert.ok(await write('party', hostMove('party', s, { type: 'setDeck', questions: deck })));
  s = await loadState('party');

  const p1 = join(s, 'Exact').player;
  await write('party', join(s, 'Exact').op);
  s = await loadState('party');
  const exactP = s.active.find((p) => p.name === 'Exact');
  const jPart = join(s, 'Partial');
  await write('party', jPart.op);
  s = await loadState('party');
  const partP = jPart.player;

  let t = 1_700_000_000_000;
  const playRound = async (v1, v2) => {
    await write('party', advance(s, t));
    s = await loadState('party');
    await write('party', submitAnswer(s, exactP, v1, t + 2000));
    s = await loadState('party');
    await write('party', submitAnswer(s, partP, v2, t + 2000));
    s = await loadState('party');
    await write('party', advance(s, t + 3000)); // reveal
    s = await loadState('party');
    const st = computeStandings(s).rows;
    const r1 = st.find((x) => x.id === exactP.id);
    const r2 = st.find((x) => x.id === partP.id);
    await write('party', advance(s, t + 4000)); // leaderboard or final
    s = await loadState('party');
    t += 30_000;
    return [r1, r2];
  };

  // Q1 MC
  let [r1, r2] = await playRound(1, 0);
  assert.ok(r1.roundPts > 800 && r2.roundPts === 0);

  // Q2 TF (Exact gets streak bonus!)
  [r1, r2] = await playRound(0, 1);
  assert.ok(r1.streakPts === 100 && r1.streak === 2);

  // Q3 List
  [r1, r2] = await playRound(4, 4);
  assert.ok(r1.roundPts > r2.roundPts); // same speed, but Exact has higher streak!

  // Q4 Multi (Partial gets 1 of 2 right -> partial credit > 0, less than Exact)
  [r1, r2] = await playRound([0, 2], [0]);
  assert.ok(r2.roundPts > 0 && r2.roundPts < r1.roundPts);

  // Q5 Number (Exact=100, Partial=110 within tol=20)
  [r1, r2] = await playRound(100, 110);
  assert.ok(r2.roundPts > 0 && r1.roundPts > r2.roundPts);

  // Q6 Text 2x double points with 1-char typo tolerance ("Rudolf" vs "Rudolph")
  [r1, r2] = await playRound('Rudolph', 'Rudolf');
  assert.ok(r1.roundPts > 1800, `Expected 2x double points > 1800, got ${r1.roundPts}`);
  assert.ok(r2.roundPts > 1500, `Expected typo-tolerant match > 1500, got ${r2.roundPts}`);
  assert.equal(s.meta.phase, 'final');
});

test('demo game seeds practice bots that stagger answers over time', async () => {
  resetLocal();
  let s = await loadState('demo');
  assert.equal(s.active.length, 4);
  const t0 = 1_700_000_000_000;
  await write('demo', advance(s, t0));
  s = await loadState('demo');

  // At t0+100ms bots haven't all answered yet
  const early = view('demo', s, { now: t0 + 100 });
  assert.equal(early.answeredCount, 0);

  // At t0+15000ms all demo bots have locked in
  const later = view('demo', s, { now: t0 + 15000 });
  assert.equal(later.answeredCount, 4);
  assert.equal(shouldAutoClose(s, t0 + 15000), true);
});
