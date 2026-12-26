import {
  $, G, demo, esc, post, live, snow, plural, listNames,
  fmtSec, fmtPts, TYPE_LABEL, SHAPES, LETTERS, renderBoardHtml,
} from './common.js';

snow(18);
const KEY = `xmasquiz:${G}`;
const app = $('#app');
const top_ = $('#top');

const store = {
  get() {
    try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
  },
  set(v) {
    try { localStorage.setItem(KEY, JSON.stringify(v)); } catch {}
  },
};

let me = store.get();
let s = null;
let sig = '';
let mode = 'join';
let busy = false;
let roundKey = '';
let pickedMulti = new Set();
let draftText = '';
let listFilter = '';

let toastT;
function toast(t) {
  const el = $('#toast');
  el.textContent = t;
  el.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => { el.hidden = true; }, 4500);
}

function forget(msg) {
  me = { name: me.name };
  store.set(me);
  sig = '';
  mode = 'join';
  if (msg) toast(msg);
}

const head = () => (me.token ? { 'x-player': me.token } : {});

const feed = live({
  url: `/api/state?g=${G}`,
  headers: head,
  every: 1400,
  fastEvery: 800,
  onState: (n) => {
    if (n.gone && me.token) forget('You’re not in this game anymore. Join again to play.');
    s = n;
    render();
  },
  onStatus: (st) => {
    if (st === 'offline') toast('Lost connection. Reconnecting…');
  },
});

async function send(path, data) {
  if (busy) return;
  busy = true;
  try {
    const out = await post(path, data, head());
    if (out.token) {
      me = { token: out.token, name: out.me.name };
      store.set(me);
      sig = '';
      feed.reset();
    }
    feed.accept(out);
    return out;
  } catch (e) {
    if (e.gone) { forget(); render(true); }
    toast(e.message);
    feed.poll();
  } finally {
    busy = false;
  }
}

const waitingText = () => {
  const w = s.players.filter((p) => !p.done).map((p) => p.name);
  if (s.allIn || !w.length) return 'Everyone is locked in!';
  return w.length > 4 ? `Waiting for ${w.length} more players…` : `Waiting for ${listNames(w)}…`;
};

function describeChoice(q, val) {
  if (val === null || val === undefined) return '';
  if (q.type === 'mc' || q.type === 'tf' || q.type === 'list') return q.options?.[val] ?? '';
  if (q.type === 'multi') return (val || []).map((i) => q.options?.[i]).filter(Boolean).join(', ');
  if (q.type === 'number') return `${val}${q.unit ? ` ${q.unit}` : ''}`;
  return String(val);
}

function correctSummary(q) {
  if (q.type === 'mc' || q.type === 'tf' || q.type === 'list') return q.options[q.correct[0]];
  if (q.type === 'multi') return q.correct.map((i) => q.options[i]).join(' • ');
  if (q.type === 'number') return `${fmtPts(q.answer)}${q.unit ? ` ${q.unit}` : ''}${q.tolerance ? ` (±${fmtPts(q.tolerance)})` : ''}`;
  return (q.accepted || []).join(' / ');
}

function renderQuestionInput(q) {
  if (q.type === 'tf') {
    return `<div class="tf-grid">
      <button class="tile-btn c-true" data-pick="0"><span class="shape">✓</span><span>TRUE</span></button>
      <button class="tile-btn c-false" data-pick="1"><span class="shape">✕</span><span>FALSE</span></button>
    </div>`;
  }
  if (q.type === 'mc') {
    return `<div class="mc-grid">${q.options
      .map(
        (opt, i) =>
          `<button class="tile-btn c${i % 4}" data-pick="${i}"><span class="shape">${SHAPES[i % 4]}</span><span>${esc(opt)}</span></button>`,
      )
      .join('')}</div>`;
  }
  if (q.type === 'list') {
    const filter = listFilter.trim().toLowerCase();
    const items = q.options
      .map((opt, i) => ({ opt, i }))
      .filter(({ opt }) => !filter || opt.toLowerCase().includes(filter));
    return `${q.options.length > 6 ? `<input id="filter" class="filter-in" placeholder="Search the list…" value="${esc(listFilter)}" autocomplete="off">` : ''}
      <div class="list-stack" id="list-stack">${
        items.length
          ? items
              .map(
                ({ opt, i }) =>
                  `<button class="list-btn" data-pick="${i}"><span class="badge">${LETTERS[i] || i + 1}</span><span>${esc(opt)}</span></button>`,
              )
              .join('')
          : '<div class="paper note"><p>No matching options.</p></div>'
      }</div>`;
  }
  if (q.type === 'multi') {
    const count = pickedMulti.size;
    return `<div class="list-stack">${q.options
      .map((opt, i) => {
        const on = pickedMulti.has(i);
        return `<button class="list-btn" data-toggle="${i}" aria-pressed="${on}"><span class="badge">${on ? '✓' : ''}</span><span>${esc(opt)}</span></button>`;
      })
      .join('')}</div>
      <div class="dock"><button class="btn green" data-act="submit-multi" ${count ? '' : 'disabled'}>${
        count ? `Lock In (${count} selected)` : 'Tap all that apply'
      }</button></div>`;
  }
  if (q.type === 'number') {
    return `<form class="paper" data-form="number">
      <label for="ans-input">Enter your best number${q.unit ? ` (${esc(q.unit)})` : ''}</label>
      <input id="ans-input" class="num-in" inputmode="decimal" autocomplete="off" placeholder="0" value="${esc(draftText)}" required>
      <button class="btn green">Lock In Guess</button>
    </form>`;
  }
  return `<form class="paper" data-form="text">
    <label for="ans-input">Type your answer</label>
    <input id="ans-input" maxlength="80" autocomplete="off" enterkeyhint="send" placeholder="Type fast for bonus points…" value="${esc(draftText)}" required>
    <button class="btn green">Lock In Answer</button>
  </form>`;
}

function screen() {
  if (!s.me) {
    const again = mode === 'rejoin';
    return `<div class="hero">
      <div class="badge-wrap"><span class="pill ${demo ? 'gold' : 'red'}">${demo ? 'Practice Demo' : 'Live Party Game'}</span></div>
      <h1>${esc(s.title)}</h1>
      <p>${demo ? 'Play against festive bots to try it out!' : 'Answer fast to climb the leaderboard!'}</p>
    </div>
    <form class="paper" data-form="${again ? 'rejoin' : 'join'}">
      <label for="name">Your name</label>
      <input id="name" maxlength="20" autocomplete="off" autocapitalize="words" enterkeyhint="go" value="${esc(me.name)}" required>
      ${again ? '<label for="code">Your 3-digit reconnect code</label><input id="code" class="code-in" inputmode="numeric" pattern="[0-9]{3}" maxlength="3" autocomplete="off" required>' : ''}
      <button class="btn">${again ? 'Get back in' : 'Join the Lobby'}</button>
    </form>
    <button class="link" data-act="mode">${again ? 'I’m new here' : 'I’m already playing'}</button>
    <div class="link-row">
      <a href="${demo ? '/' : '/demo'}">${demo ? 'Switch to Real Game' : 'Try Practice Demo'}</a>
      <a href="${demo ? '/demo/tv' : '/tv'}">TV Screen</a>
      <a href="${demo ? '/demo/host' : '/host'}">Host Remote</a>
    </div>`;
  }

  if (s.phase === 'lobby') {
    return `<div class="paper note" style="margin-top:3vh">
      <p class="display">You’re in, ${esc(s.me.name)}!</p>
      <p>Your reconnect code:</p>
      <p class="bigcode">${s.me.code}</p>
      <p style="color:var(--soft);font-size:.92rem">Screenshot this in case your phone locks or reloads.</p>
    </div>
    <h2 style="text-align:center;margin-top:22px">${plural(s.players.length, 'player')} in the lobby</h2>
    <div class="names">${s.players.map((p) => `<span>${esc(p.name)}</span>`).join('')}</div>
    <p class="how">Watch the TV screen — the host will start Round 1 soon!</p>`;
  }

  if (s.phase === 'question') {
    const q = s.question;
    const header = `<div class="q-meta">
      <span class="pill soft">${esc(TYPE_LABEL[q.type] || q.type)}</span>
      ${q.category ? `<span class="pill soft">${esc(q.category)}</span>` : ''}
      ${q.double ? '<span class="pill gold">2× Double Points!</span>' : ''}
    </div>
    <div class="timer-wrap">
      <div class="timer-bar"><div class="timer-fill" id="t-fill"></div></div>
      <span class="timer-num" id="t-num">${q.time}s</span>
    </div>`;

    if (s.me.answered) {
      return `${header}
      <div class="paper locked">
        <div class="check">✓</div>
        <p class="display" style="font-size:2rem;color:var(--green)">Locked In!</p>
        <span class="speed-chip">⚡ Answered in ${fmtSec(s.me.myAnswer.ms)}</span>
        <p class="picked">Your pick: ${esc(describeChoice(q, s.me.myAnswer.v))}</p>
        <p class="wait" id="wait">${esc(waitingText())}</p>
      </div>`;
    }

    return `${header}
    <div class="paper q-card">
      <p class="q-text">${esc(q.prompt)}</p>
      ${q.type === 'multi' ? '<p class="q-sub">Select every correct choice, then tap Lock In.</p>' : ''}
    </div>
    ${renderQuestionInput(q)}`;
  }

  if (s.phase === 'reveal') {
    const q = s.question;
    const st = s.me.stats;
    const pts = st?.roundPts ?? 0;
    const cls = st?.lastExact || st?.lastAccuracy >= 0.99 ? 'good' : pts > 0 ? 'part' : 'bad';
    const headline =
      cls === 'good'
        ? 'Nailed It!'
        : cls === 'part'
          ? 'Close! Partial Credit!'
          : s.me.answered
            ? 'Not Quite!'
            : 'Time’s Up!';
    const breakdown = [];
    if (st?.basePts) breakdown.push(`Base +${fmtPts(st.basePts)}`);
    if (st?.speedPts) breakdown.push(`Speed +${fmtPts(st.speedPts)}`);
    if (st?.streakPts) breakdown.push(`Streak +${fmtPts(st.streakPts)} 🔥`);

    return `<div class="verdict ${cls}">
      <p class="v-title">${headline}</p>
      <p class="v-pts">+${fmtPts(pts)} pts</p>
      ${breakdown.length ? `<div class="v-break">${breakdown.map((x) => `<span>${x}</span>`).join('')}</div>` : ''}
      ${st?.lastElapsedMs != null ? `<p style="margin-top:8px;font-size:.9rem;opacity:.9">Locked in at ${fmtSec(st.lastElapsedMs)}</p>` : ''}
    </div>
    <div class="paper answer-box">
      <h3>Correct Answer</h3>
      <p class="ans-val">${esc(correctSummary(q))}</p>
      ${q.note ? `<p class="ans-note">${esc(q.note)}</p>` : ''}
    </div>
    ${st ? `<div class="paper rank-card">
      <div><span style="font-size:.85rem;color:var(--soft);font-weight:800;display:block">YOUR RANK</span><span class="rk">#${st.rank}</span> <b style="color:var(--ink)">(${fmtPts(st.pts)} pts)</b></div>
      <div class="chase">${
        s.me.chasing
          ? s.me.chasing.gap === 0
            ? `Tied with ${esc(s.me.chasing.name)}!`
            : `${fmtPts(s.me.chasing.gap)} pts behind ${esc(s.me.chasing.name)}`
          : '👑 You’re in the lead!'
      }</div>
    </div>` : ''}
    <p class="how">Watch the TV for the full distribution & leaderboard!</p>`;
  }

  // leaderboard or final
  const st = s.me.stats;
  const isFinal = s.phase === 'final';
  return `<h2 style="text-align:center">${isFinal ? 'Final Standings' : `Leaderboard • Round ${s.round}`}</h2>
  ${
    st && isFinal
      ? `<div class="recap-grid">
          <div class="paper recap-tile"><b>#${st.rank}</b><span>Final Rank</span></div>
          <div class="paper recap-tile"><b>${fmtPts(st.pts)}</b><span>Total Points</span></div>
          <div class="paper recap-tile"><b>${st.correctCount}/${s.rounds}</b><span>Correct</span></div>
          <div class="paper recap-tile"><b>${st.fastestMs != null ? fmtSec(st.fastestMs) : '—'}</b><span>Fastest Answer</span></div>
        </div>`
      : st
        ? `<div class="paper rank-card">
            <div><span style="font-size:.85rem;color:var(--soft);font-weight:800;display:block">YOU ARE</span><span class="rk">#${st.rank}</span> <b>${fmtPts(st.pts)} pts</b></div>
            <div class="chase">${st.roundPts > 0 ? `+${fmtPts(st.roundPts)} this round` : 'Next round is yours!'}${st.streak >= 2 ? `<br>🔥 ${st.streak} in a row` : ''}</div>
          </div>`
        : ''
  }
  <div class="paper scores">${renderBoardHtml(s.leaderboard, { meId: s.me.id, showDelta: !isFinal })}</div>
  <p class="how">${isFinal ? 'Thanks for playing!' : 'Get ready for the next question…'}</p>`;
}

function updateTimer() {
  if (!s || s.phase !== 'question' || !s.endsAt) return;
  const fill = $('#t-fill');
  const num = $('#t-num');
  if (!fill || !num) return;
  const total = Math.max(1000, s.endsAt - s.startedAt);
  const rem = Math.max(0, s.endsAt - feed.now());
  const pct = Math.max(0, Math.min(100, (rem / total) * 100));
  const sec = Math.ceil(rem / 1000);
  fill.style.width = `${pct}%`;
  fill.classList.toggle('low', sec <= 5);
  num.textContent = `${sec}s`;
  num.classList.toggle('low', sec <= 5);
  if (rem === 0) feed.poll();
}
setInterval(updateTimer, 120);

function render(force) {
  if (!s) return;
  const rk = `${s.at}:${s.round}`;
  if (rk !== roundKey) {
    roundKey = rk;
    pickedMulti = new Set();
    draftText = '';
    listFilter = '';
  }

  top_.hidden = !s.me;
  if (s.me) {
    top_.innerHTML = `<b>${
      s.phase === 'lobby' ? (demo ? 'Demo' : 'Lobby') : s.phase === 'final' ? 'Final' : `Q${s.round}/${s.rounds}`
    }</b>
    <span class="who">${esc(s.me.name)}</span>
    <span class="pts-pill">${fmtPts(s.me.stats?.pts ?? 0)}</span>
    <span class="code" title="Your reconnect code">${s.me.code}</span>`;
  }

  const next = JSON.stringify([
    !!s.me,
    s.me,
    s.phase,
    s.at,
    s.question,
    s.phase === 'lobby' && s.players.map((p) => p.name),
    (s.phase === 'leaderboard' || s.phase === 'final') && s.leaderboard,
  ]);

  if (!force && next === sig) {
    const w = $('#wait');
    if (w) w.textContent = waitingText();
    updateTimer();
    return;
  }

  const wasAt = JSON.parse(sig || '[]')[3];
  const sameAt = wasAt === s.at;
  const y = scrollY;
  const foc = document.activeElement?.id;
  const nameVal = $('#name')?.value;

  sig = next;
  app.innerHTML = screen();
  if (nameVal && $('#name')) $('#name').value = nameVal;
  if (foc && sameAt) {
    const el = $(`#${foc}`);
    if (el) {
      el.focus();
      if (el.setSelectionRange && el.value) el.setSelectionRange(el.value.length, el.value.length);
    }
  }
  updateTimer();
  scrollTo(0, sameAt || force ? y : 0);
}

app.addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target.dataset.form;
  if (f === 'join') send('play', { type: 'join', name: $('#name').value });
  if (f === 'rejoin') send('play', { type: 'rejoin', name: $('#name').value, code: $('#code').value });
  if (f === 'number' || f === 'text') {
    const val = $('#ans-input').value;
    draftText = val;
    send('play', { type: 'answer', value: val });
  }
});

app.addEventListener('input', (e) => {
  if (e.target.id === 'ans-input') draftText = e.target.value;
  if (e.target.id === 'filter') {
    listFilter = e.target.value;
    render(true);
  }
});

app.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  if (b.dataset.act === 'mode') {
    mode = mode === 'join' ? 'rejoin' : 'join';
    render(true);
    return;
  }
  if (b.dataset.pick !== undefined) {
    send('play', { type: 'answer', value: Number(b.dataset.pick) });
    return;
  }
  if (b.dataset.toggle !== undefined) {
    const idx = Number(b.dataset.toggle);
    if (pickedMulti.has(idx)) pickedMulti.delete(idx);
    else pickedMulti.add(idx);
    render(true);
    return;
  }
  if (b.dataset.act === 'submit-multi') {
    send('play', { type: 'answer', value: [...pickedMulti] });
  }
});
