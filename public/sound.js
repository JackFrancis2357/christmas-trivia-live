// Synthesized Web Audio sound effects — zero external audio files to load at the party!
// Inspired by Christmas Family Feud's holiday bells & game-show cues.
let ctx, out, noise;

export function unlock() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    out = ctx.createDynamicsCompressor();
    out.connect(ctx.destination);
  }
  if (ctx.state !== 'running') ctx.resume();
}

export const isUnlocked = () => ctx?.state === 'running';

function tone(freq, at, len, { type = 'sine', vol = 0.28, to } = {}) {
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + len + 0.05);
}

const bell = (f, at, vol = 0.26, len = 0.95) => {
  tone(f, at, len, { vol });
  tone(f * 2.76, at, len * 0.45, { vol: vol * 0.32 });
  tone(f * 5.4, at, len * 0.2, { vol: vol * 0.14 });
};

function sleigh(at, vol = 0.1) {
  if (!noise) {
    noise = ctx.createBuffer(1, ctx.sampleRate * 0.12, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
  }
  const s = ctx.createBufferSource();
  s.buffer = noise;
  const f = ctx.createBiquadFilter();
  f.type = 'highpass';
  f.frequency.value = 6500;
  const g = ctx.createGain();
  g.gain.value = vol;
  s.connect(f).connect(g).connect(out);
  s.start(ctx.currentTime + at);
}

const N = { C: 523.25, D: 587.33, E: 659.25, F: 698.46, G: 783.99, A: 880, C2: 1046.5 };
function jingle(notes, beat) {
  let t = 0;
  for (const [n, b] of notes) {
    bell(N[n], t, 0.24, 0.65);
    tone(N[n] / 2, t, b * beat, { type: 'triangle', vol: 0.11 });
    t += b * beat;
  }
  for (let i = 0; i * beat < t; i++) sleigh(i * beat, i % 2 ? 0.08 : 0.14);
}

const shortJingle = [['E', 1], ['E', 1], ['E', 2], ['E', 1], ['E', 1], ['E', 2], ['E', 1], ['G', 1], ['C', 1.5], ['D', 0.5], ['E', 2.5]];
const fullJingle = [
  ...shortJingle.slice(0, -1),
  ['E', 3.5], ['F', 1], ['F', 1], ['F', 1.5], ['F', 0.5], ['F', 1], ['E', 1], ['E', 1], ['E', 1], ['G', 1], ['G', 1], ['F', 1], ['D', 1], ['C', 3.5],
];

const FX = {
  join: () => { tone(523, 0, 0.09, { type: 'triangle', vol: 0.25, to: 784 }); bell(1046, 0.06, 0.18, 0.45); },
  pop: () => tone(440, 0, 0.1, { type: 'triangle', vol: 0.26, to: 880 }),
  start: () => { [523, 659, 784, 1046].forEach((f, i) => bell(f, i * 0.08, 0.24, 0.6)); sleigh(0.24, 0.12); },
  tick: () => tone(1200, 0, 0.045, { type: 'square', vol: 0.07 }),
  urgent: () => { tone(880, 0, 0.07, { type: 'square', vol: 0.14 }); tone(1174, 0.07, 0.07, { type: 'square', vol: 0.12 }); },
  reveal: () => {
    [392, 523, 659, 784].forEach((f, i) => bell(f, i * 0.09, 0.28, 0.9));
    sleigh(0.18, 0.14);
  },
  leaderboard: () => {
    [523, 587, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.07, 0.35, { type: 'triangle', vol: 0.22 }));
    bell(1046, 0.32, 0.28, 1.0);
  },
  champion: () => {
    [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, i * 0.11, 0.55, { type: 'triangle', vol: 0.3 }));
    setTimeout(() => jingle(fullJingle, 0.16), 700);
  },
  intro: () => jingle(shortJingle, 0.16),
};

export function play(name) {
  if (ctx?.state === 'running' && Object.hasOwn(FX, name)) FX[name]();
}
