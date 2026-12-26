import {
  $, G, base, demo, esc, live, snow, stayAwake,
  fmtSec, fmtPts, TYPE_LABEL, SHAPES, LETTERS, renderBoardHtml,
} from './common.js';
import { qrSvg } from './qr.js';
import { unlock, play, isUnlocked } from './sound.js';

snow(42);
stayAwake();

const app = $('#app');
const soundBtn = $('#sound-btn');
let s = null;
let sig = '';
let lastPhase = '';
let lastAnswered = 0;
let lastPlayers = 0;
let lastTickSec = -1;

soundBtn.addEventListener('click', () => {
  unlock();
  soundBtn.classList.add('on');
  soundBtn.textContent = '🔊 Sound on';
  play('intro');
});
addEventListener(
  'pointerdown',
  () => {
    if (!isUnlocked()) {
      unlock();
      soundBtn.classList.add('on');
      soundBtn.textContent = '🔊 Sound on';
    }
  },
  { once: true },
);

const feed = live({
  url: `/api/state?g=${G}`,
  every: 1000,
  fastEvery: 550,
  onState: (n) => {
    handleAudio(n);
    s = n;
    render();
  },
  onStatus: (st) => {
    $('#off')?.remove();
    if (st === 'offline') document.body.insertAdjacentHTML('beforeend', '<div id="off">Reconnecting…</div>');
  },
});

function handleAudio(n) {
  if (!s) {
    lastPhase = n.phase;
    lastAnswered = n.answeredCount;
    lastPlayers = n.players.length;
    return;
  }
  if (n.phase === 'lobby' && n.players.length > lastPlayers) play('join');
  if (n.phase === 'question' && (lastPhase !== 'question' || n.round !== s.round)) {
    lastTickSec = -1;
    play('start');
  } else if (n.phase === 'question' && n.answeredCount > lastAnswered) {
    play('pop');
  }
  if (n.phase === 'reveal' && lastPhase !== 'reveal') play('reveal');
  if (n.phase === 'leaderboard' && lastPhase !== 'leaderboard') play('leaderboard');
  if (n.phase === 'final' && lastPhase !== 'final') play('champion');

  lastPhase = n.phase;
  lastAnswered = n.answeredCount;
  lastPlayers = n.players.length;
}

function bulbsHtml() {
  const colors = ['#f4b942', '#e03945', '#34c26b', '#fff4dc'];
  const pts = [];
  for (let i = 0; i <= 10; i++) pts.push([i * 10, 0], [i * 10, 100]);
  for (let i = 1; i < 6; i++) pts.push([0, i * (100 / 6)], [100, i * (100 / 6)]);
  return pts
    .map(
      ([x, y], i) =>
        `<i class="bulb" style="left:${x}%;top:${y}%;--c:${colors[i % 4]};--d:${((i * 0.23) % 1.6).toFixed(2)}s"></i>`,
    )
    .join('');
}

const chipsHtml = () =>
  `<div class="chips">${s.players
    .map((p) => `<span class="${p.done ? 'in' : ''}">${p.done ? '✓ ' : ''}${esc(p.name)}</span>`)
    .join('')}</div>`;

const headHtml = () => {
  const q = s.question;
  return `<header>
    <h1>${esc(s.title)}</h1>
    <div class="head-right">
      ${demo ? '<span class="head-pill gold">Demo</span>' : ''}
      ${q?.double ? '<span class="head-pill gold">2× Points</span>' : ''}
      ${q ? `<span class="head-pill">${esc(TYPE_LABEL[q.type] || q.type)}</span>` : ''}
      <span class="head-pill red">${s.phase === 'final' ? 'Final Results' : `Round ${s.round} of ${s.rounds}`}</span>
    </div>
  </header>`;
};

function renderQuestionBody(q) {
  if (q.type === 'tf') {
    return `<div class="tv-tiles">
      <div class="tv-tile tf c-true"><span class="sh">✓</span><span>TRUE</span></div>
      <div class="tv-tile tf c-false"><span class="sh">✕</span><span>FALSE</span></div>
    </div>`;
  }
  if (q.type === 'mc') {
    return `<div class="tv-tiles">${q.options
      .map(
        (opt, i) =>
          `<div class="tv-tile c${i % 4}"><span class="sh">${SHAPES[i % 4]}</span><span>${esc(opt)}</span></div>`,
      )
      .join('')}</div>`;
  }
  if (q.type === 'list' || q.type === 'multi') {
    const cols = q.options.length > 8 ? 3 : 2;
    return `<div class="tv-list" style="--cols:${cols}">${q.options
      .map(
        (opt, i) =>
          `<div class="tv-list-item"><i>${q.type === 'multi' ? '☐' : LETTERS[i] || i + 1}</i><span>${esc(opt)}</span></div>`,
      )
      .join('')}</div>`;
  }
  return `<div class="tv-open-banner">
    <b>${q.type === 'number' ? 'Enter Your Closest Number!' : 'Type Your Answer Fast!'}</b>
    <p>${
      q.type === 'number'
        ? `Closest accurate guess wins big${q.unit ? ` (${esc(q.unit)})` : ''} — speed breaks ties!`
        : 'Type your answer on your phone — faster answers earn more points!'
    }</p>
  </div>`;
}

function renderReveal() {
  const q = s.question;
  const rev = s.reveal;
  const tileColors = ['#c62832', '#1e6b3c', '#d49824', '#1e628c'];

  let viz = '';
  if (q.type === 'number') {
    viz = `<div class="num-reveal">
      <div class="paper num-target">
        <small>Exact Answer</small>
        <b>${fmtPts(rev.target)}</b>
        <span>${rev.unit ? `${esc(rev.unit)} • ` : ''}${rev.tolerance ? `Within ±${fmtPts(rev.tolerance)} scores!` : 'Exact or closest wins!'}</span>
      </div>
      <div class="guess-grid">${
        rev.guesses.length
          ? rev.guesses
              .slice(0, 8)
              .map(
                (g) =>
                  `<div class="paper guess-chip ${g.diff === 0 ? 'exact' : ''}">
                    <span>${esc(g.name)}</span>
                    <span>${fmtPts(g.value)} <small>(${g.diff === 0 ? 'EXACT!' : `off by ${fmtPts(g.diff)}`})</small></span>
                  </div>`,
              )
              .join('')
          : '<div class="paper guess-chip"><span>No guesses submitted</span></div>'
      }</div>
    </div>`;
  } else {
    const bars = rev?.bars || [];
    const maxCount = Math.max(1, ...bars.map((b) => b.count));
    viz = `<div class="bars">${
      bars.length
        ? bars
            .map((b, i) => {
              const w = b.count ? Math.max(8, Math.round((b.count / maxCount) * 100)) : 2;
              const col = b.correct ? '#2eb865' : q.type === 'mc' ? tileColors[i % 4] : '#e3b54f';
              return `<div class="bar-row ${b.correct ? 'right' : 'dim'}">
                <div class="bar-lbl">${b.correct ? '✓ ' : ''}<span>${esc(b.label)}</span></div>
                <div class="bar-track"><div class="bar-fill" style="width:${w}%;--bar-c:${col}"></div></div>
                <div class="bar-stat">${b.count} (${b.pct}%)</div>
              </div>`;
            })
            .join('')
        : `<div class="paper num-target"><small>Correct Answer</small><b style="font-size:3rem">${esc((q.accepted || []).join(' / '))}</b></div>`
    }</div>`;
  }

  return `${headHtml()}<div class="stage"><div class="fit rev-wrap">
    <p class="rev-q">${esc(q.prompt)}</p>
    ${viz}
    <div class="rev-foot">
      ${s.fastest ? `<div class="fast-pill">⚡ Fastest: ${esc(s.fastest.name)} (+${fmtPts(s.fastest.pts)} in ${fmtSec(s.fastest.ms)})</div>` : ''}
      ${q.note ? `<div class="fact-pill">💡 ${esc(q.note)}</div>` : ''}
    </div>
  </div></div>`;
}

function renderLeaderboard() {
  const rows = s.leaderboard;
  const maxPts = Math.max(1, rows[0]?.pts ?? 1);
  const twoCol = rows.length > 8;
  return `${headHtml()}<div class="stage"><div class="fit lb-wrap">
    <h2 class="lb-title">Leaderboard After Round ${s.round}</h2>
    <div class="lb-list ${twoCol ? 'two-col' : ''}">${rows
      .slice(0, twoCol ? 16 : 8)
      .map((r, i) => {
        const pct = Math.max(4, Math.round((r.pts / maxPts) * 100));
        const mv =
          r.rankDelta > 0
            ? `<span class="delta-up">▲${r.rankDelta}</span>`
            : r.rankDelta < 0
              ? `<span class="delta-down">▼${-r.rankDelta}</span>`
              : '';
        const streak = r.streak >= 2 ? `<span class="streak-tag">🔥${r.streak}</span>` : '';
        return `<div class="lb-row" style="--i:${i}">
          <span class="lb-rank ${r.pts ? `r${Math.min(r.rank, 3)}` : ''}">${r.rank}</span>
          <div class="lb-mid">
            <div class="lb-name">${esc(r.name)}${mv}${streak}</div>
            <div class="lb-bar"><i style="width:${pct}%"></i></div>
          </div>
          <div class="lb-pts">${fmtPts(r.pts)}${r.roundPts > 0 ? `<span class="lb-gain">+${fmtPts(r.roundPts)}</span>` : ''}</div>
        </div>`;
      })
      .join('')}</div>
  </div></div>`;
}

function renderFinal() {
  const rows = s.leaderboard;
  const top3 = [rows[1], rows[0], rows[2]]; // 2nd, 1st, 3rd
  const slots = [
    { cls: 's2', num: '2', p: top3[0] },
    { cls: 's1', num: '1', p: top3[1], crown: true },
    { cls: 's3', num: '3', p: top3[2] },
  ];
  const champ = rows[0];
  return `${headHtml()}<div class="stage"><div class="fit final-grid">
    <div class="podium-wrap">
      <h2 class="champ-banner">${champ ? `🏆 ${esc(champ.name)} Wins!` : 'Game Over!'}</h2>
      <div class="podium">${slots
        .map((sl) =>
          sl.p
            ? `<div class="step ${sl.cls}">
                ${sl.crown ? '<div class="p-crown">👑</div>' : ''}
                <div class="p-name">${esc(sl.p.name)}</div>
                <div class="p-pts">${fmtPts(sl.p.pts)} pts</div>
                <div class="pedestal">${sl.num}</div>
              </div>`
            : '<div></div>',
        )
        .join('')}</div>
    </div>
    <div class="final-board">
      <h2>Final Standings</h2>
      <div class="paper">${renderBoardHtml(rows, { showDelta: false, limit: 12 })}</div>
    </div>
  </div></div>`;
}

function screen() {
  if (s.phase === 'lobby') {
    const joinUrl = `${location.origin}${base || ''}`;
    const displayUrl = `${location.host}${base || ''}`;
    return `<div></div><div class="lobby">
      <div class="paper qr-card">
        <div class="qr-box">${qrSvg(joinUrl)}</div>
        <p class="url">${esc(displayUrl)}</p>
      </div>
      <div class="marquee">
        ${bulbsHtml()}
        <div class="fit">
          ${demo ? '<span class="pill gold" style="margin-bottom:.7rem">Practice Demo Mode</span>' : ''}
          <p class="display lobby-title">${esc(s.title)}</p>
          <p class="lobby-sub">Scan the QR code with your phone to join! • ${s.rounds} Questions</p>
          <div class="chips" id="lobby-chips">${s.players.map((p) => `<span class="in">${esc(p.name)}</span>`).join('')}</div>
        </div>
      </div>
    </div>`;
  }

  if (s.phase === 'question') {
    const q = s.question;
    return `${headHtml()}<div class="stage"><div class="fit q-stage">
      <div class="q-top">
        <p class="q-prompt ${q.prompt.length > 90 ? 'long' : ''}">${esc(q.prompt)}</p>
        <div class="clock-box">
          <div class="ans-counter"><b id="ans-cnt">${s.answeredCount}/${s.players.length}</b><span>Answered</span></div>
          <div class="ring" id="tv-ring">
            <svg viewBox="0 0 100 100"><circle class="bg" cx="50" cy="50" r="42"/><circle class="fg" id="ring-fg" cx="50" cy="50" r="42" stroke-dasharray="264" stroke-dashoffset="0"/></svg>
            <b id="ring-num">${q.time}</b>
          </div>
        </div>
      </div>
      <div class="tv-bar"><div class="tv-bar-fill" id="tv-bar-fill"></div></div>
      ${renderQuestionBody(q)}
      <div id="chips">${chipsHtml()}</div>
    </div></div>`;
  }

  if (s.phase === 'reveal') return renderReveal();
  if (s.phase === 'leaderboard') return renderLeaderboard();
  return renderFinal();
}

function updateClock() {
  if (!s || s.phase !== 'question' || !s.endsAt) return;
  const ring = $('#tv-ring');
  const fg = $('#ring-fg');
  const num = $('#ring-num');
  const bar = $('#tv-bar-fill');
  if (!ring || !fg || !num) return;

  const total = Math.max(1000, s.endsAt - s.startedAt);
  const rem = Math.max(0, s.endsAt - feed.now());
  const frac = Math.max(0, Math.min(1, rem / total));
  const sec = Math.ceil(rem / 1000);

  fg.style.strokeDashoffset = String(264 * (1 - frac));
  num.textContent = String(sec);
  ring.classList.toggle('low', sec <= 5);
  if (bar) {
    bar.style.width = `${frac * 100}%`;
    bar.classList.toggle('low', sec <= 5);
  }

  if (sec !== lastTickSec && sec > 0) {
    lastTickSec = sec;
    if (sec <= 5) play('urgent');
    else if (sec <= 10) play('tick');
  }
  if (rem === 0) feed.poll();
}
setInterval(updateClock, 100);

function fit() {
  for (const el of document.querySelectorAll('.fit')) {
    for (let k = 1; k >= 0.45; k -= 0.04) {
      el.style.fontSize = `${k}rem`;
      if (el.offsetHeight <= el.parentElement.clientHeight + 2 && el.scrollWidth <= el.clientWidth + 2) break;
    }
  }
}
addEventListener('resize', fit);
document.fonts.ready.then(fit);

function render() {
  if (!s) return;
  const next = JSON.stringify([
    s.title,
    s.phase,
    s.at,
    s.rounds,
    s.question,
    s.reveal,
    s.fastest,
    s.phase === 'lobby' && s.players.map((p) => p.name),
    (s.phase === 'leaderboard' || s.phase === 'final') && s.leaderboard,
  ]);
  if (next === sig) {
    if ($('#chips')) $('#chips').innerHTML = chipsHtml();
    if ($('#ans-cnt')) $('#ans-cnt').textContent = `${s.answeredCount}/${s.players.length}`;
    updateClock();
    return;
  }
  sig = next;
  app.innerHTML = screen();
  updateClock();
  fit();
}
