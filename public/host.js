import {
  $, G, base, demo, esc, post, live, snow, stayAwake, listNames,
  fmtPts, TYPE_LABEL,
} from './common.js';

snow(12);
stayAwake();

const app = $('#app');
let s = null;
let sig = '';
let busy = false;
let armed = '';
let armT;
let tab = 'live'; // 'live' | 'deck'
let pasteText = '';
let preview = null; // { questions, warnings, title }
let addOpen = false;
let addType = 'mc';

let toastT;
function toast(t) {
  const el = $('#toast');
  el.textContent = t;
  el.hidden = false;
  clearTimeout(toastT);
  toastT = setTimeout(() => { el.hidden = true; }, 4500);
}

const feed = live({
  url: `/api/state?host&g=${G}`,
  every: 1100,
  fastEvery: 650,
  onState: (n) => {
    s = n;
    render();
  },
  onStatus: (st) => {
    if (st === 'signedout') {
      s = null;
      sig = '';
      renderLogin();
    }
    if (st === 'offline') toast('Lost connection. Reconnecting…');
  },
});

function renderLogin() {
  if ($('#pw')) return;
  app.innerHTML = `<div class="hero">
    <div class="badge-wrap"><span class="pill ${demo ? 'gold' : 'red'}">${demo ? 'Practice Demo' : 'Live Party Game'}</span></div>
    <h1>Host Remote</h1>
    <p>Sign in to run the game and upload questions</p>
  </div>
  <form class="paper" data-form="login" autocomplete="off">
    <label for="pw">Host passcode</label>
    <div class="pw-row">
      <input id="pw" name="host_code" type="text" class="pw-mask" inputmode="text" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" data-lpignore="true" data-1p-ignore="true" enterkeyhint="go" required>
      <button type="button" class="pw-toggle" data-act="toggle-pw" aria-pressed="false">Show</button>
    </div>
    <button class="btn">Sign in</button>
  </form>
  <div class="link-row">
    <a href="${base || '/'}">Player Screen</a>
    <a href="${base}/tv">TV Screen</a>
    <a href="${demo ? '/host' : '/demo/host'}">${demo ? 'Real Game Host' : 'Demo Game Host'}</a>
  </div>`;
  if (!CSS.supports('-webkit-text-security', 'disc')) $('#pw').type = 'password';
}

const PHASE_HEAD = {
  lobby: 'In the Lobby',
  question: 'Question Live!',
  reveal: 'Answer Revealed',
  leaderboard: 'Round Leaderboard',
  final: 'Final Champion Podium',
};

const NEXT_LABEL = {
  question: () =>
    s.phase === 'lobby'
      ? `Start Game (${s.rounds} Questions)`
      : `Start Round ${s.round + 1} of ${s.rounds}`,
  reveal: () => 'Close & Reveal Answer',
  leaderboard: () => `Show Leaderboard (Round ${s.round})`,
  final: () => 'Show Final Podium 🏆',
};

function answerSummary(q) {
  if (!q) return '';
  if (q.type === 'mc' || q.type === 'tf' || q.type === 'list') return q.options?.[q.correct?.[0]] ?? '';
  if (q.type === 'multi') return (q.correct || []).map((i) => q.options?.[i]).filter(Boolean).join(', ');
  if (q.type === 'number') return `${fmtPts(q.answer)}${q.unit ? ` ${q.unit}` : ''}${q.tolerance ? ` (±${fmtPts(q.tolerance)})` : ''}`;
  return (q.accepted || []).join(' / ');
}

const confirmBtn = (k, label, sureLabel) =>
  `<button class="btn quiet" data-do="${k}" data-sure>${armed === k ? sureLabel : label}</button>`;

function renderLiveTab() {
  const h = s.host;
  const q = s.question;
  const n = s.players.length;
  const waiting = s.players.filter((p) => !p.done).map((p) => esc(p.name));
  const note =
    s.phase === 'lobby'
      ? `${n} joined • ${s.rounds} questions ready (${h.customDeck ? 'Custom deck' : 'Default deck'})`
      : s.phase === 'question'
        ? s.allIn
          ? 'Everyone is locked in!'
          : `${s.answeredCount} of ${n} answered • Waiting for ${listNames(waiting)}`
        : s.phase === 'reveal'
          ? `Answer revealed • ${s.reveal?.totalAnswered ?? 0} of ${n} answered`
          : s.phase === 'leaderboard'
            ? `Showing standings after Round ${s.round} of ${s.rounds}`
            : 'Game complete!';

  return `<div class="paper stat">
    <div class="stat-top">
      <b>${PHASE_HEAD[s.phase]}</b>
      ${s.phase === 'question' ? '<span class="stat-clock" id="h-clock"></span>' : `<span>${s.phase === 'lobby' ? '' : `Round ${s.round}/${s.rounds}`}</span>`}
    </div>
    <p>${note}</p>
    ${q ? `<div class="q-prev"><b>${esc(TYPE_LABEL[q.type])}:</b> ${esc(q.prompt)}<p class="q-ans">✓ ${esc(answerSummary(q))}</p></div>` : ''}
  </div>
  ${
    h.next
      ? `<button class="btn go ${s.phase === 'lobby' ? 'green' : ''}" data-do="next">${NEXT_LABEL[h.next]()}</button>
         ${s.phase === 'question' ? '<p class="warn">Reveals automatically when the timer ends or everyone locks in.</p>' : ''}`
      : ''
  }
  ${
    s.phase === 'question'
      ? `<div class="row2">
          <button class="btn quiet" data-do="extend">+10s Timer</button>
          ${confirmBtn('skip', 'Skip Question', 'Tap again to skip')}
        </div>`
      : ''
  }
  <h2>Players (${h.roster.length})</h2>
  <ul class="paper roster">${
    h.roster.length
      ? h.roster
          .map(
            (p) =>
              `<li>
                <span class="d">${s.phase === 'question' && p.done ? '✓' : ''}</span>
                <span>${esc(p.name)}</span>
                <span class="c">${p.bot ? 'bot' : p.code}</span>
                <button data-kick="${p.id}">${armed === p.id ? 'Sure?' : 'Remove'}</button>
              </li>`,
          )
          .join('')
      : '<li><span></span><span>No players joined yet</span><span></span><span></span></li>'
  }</ul>
  <div class="row2">
    ${confirmBtn('restart', 'Restart, keep players', 'Tap again: scores reset to 0')}
    ${confirmBtn('clear', 'Clear everything', 'Tap again: clears players too')}
  </div>`;
}

function renderDeckTab() {
  const h = s.host;
  const inLobby = s.phase === 'lobby';
  return `${!inLobby ? '<div class="warn-box">Restart to the lobby before replacing or editing questions.</div>' : ''}
  <div class="paper card">
    <h3>Import from Word (.docx) or Text (.txt)</h3>
    <p class="sub">Upload a Microsoft Word document, Google Docs .docx export, or plain text file — or paste your questions below. Supports Multiple Choice, True/False, Pick From a List, Select All That Apply, Closest Number, and Short Answer.</p>
    <div class="tpl-links">
      <a href="/api/import?template=docx">⬇ Word Template (.docx)</a>
      <a href="/api/import?template=txt">⬇ Text Template (.txt)</a>
      <a href="/api/import?export=txt&g=${G}">⬇ Export Current Deck</a>
    </div>
    <label class="dropzone" id="dropzone">
      <b>Click to choose a .docx or .txt file</b>
      <span>or drag & drop your question document here</span>
      <input type="file" id="doc-file" accept=".docx,.txt,.md,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document">
    </label>
    <label for="paste-in" style="display:block;margin-bottom:6px">Or paste questions directly:</label>
    <textarea id="paste-in" class="paste-box" placeholder="1. What is the best holiday movie?&#10;A) Elf&#10;*B) Home Alone&#10;C) The Grinch&#10;D) Polar Express">${esc(pasteText)}</textarea>
    <button class="btn gold" data-act="preview-paste">Preview Parsed Questions</button>
  </div>

  ${
    preview
      ? `<div class="paper card" style="border:3px solid var(--gold)">
          <h3>Import Preview (${preview.questions.length} Questions Detected)</h3>
          ${
            preview.warnings?.length
              ? `<div class="warn-box"><ul>${preview.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul></div>`
              : '<p class="sub" style="color:var(--green);font-weight:800">All questions parsed cleanly!</p>'
          }
          <label for="deck-title" style="display:block;margin-bottom:6px">Game Title</label>
          <input id="deck-title" style="margin-bottom:10px" maxlength="50" value="${esc(preview.title || s.title)}">
          <div class="deck-list" style="margin-bottom:14px">${preview.questions
            .map(
              (q, i) => `<div class="q-item" style="background:#f9f1e2">
                <div class="q-item-head">
                  <div class="q-badges">
                    <span class="q-tag">#${i + 1}</span>
                    <span class="q-tag">${esc(TYPE_LABEL[q.type])}</span>
                    <span class="q-tag">${q.time}s</span>
                    ${q.double ? '<span class="q-tag x2">2×</span>' : ''}
                  </div>
                </div>
                <div class="q-item-prompt">${esc(q.prompt)}</div>
                <div class="q-item-ans">✓ ${esc(answerSummary(q))}</div>
              </div>`,
            )
            .join('')}</div>
          <div class="row2">
            <button class="btn green" data-act="apply-import" ${inLobby ? '' : 'disabled'}>Load ${preview.questions.length} Questions</button>
            <button class="btn quiet" style="color:var(--ink)" data-act="cancel-import">Cancel</button>
          </div>
        </div>`
      : ''
  }

  <div class="paper card">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
      <h3>Current Deck (${h.deck.length})</h3>
      <button class="btn quiet" style="width:auto;min-height:38px;padding:4px 12px;font-size:.86rem;color:var(--pine)" data-act="toggle-add" ${inLobby ? '' : 'disabled'}>${addOpen ? 'Close' : '＋ Add Question'}</button>
    </div>

    ${
      addOpen && inLobby
        ? `<form class="add-form" data-form="add-q">
            <div class="add-row">
              <div>
                <label for="aq-type">Question Type</label>
                <select id="aq-type">
                  <option value="mc" ${addType === 'mc' ? 'selected' : ''}>Multiple Choice</option>
                  <option value="tf" ${addType === 'tf' ? 'selected' : ''}>True / False</option>
                  <option value="list" ${addType === 'list' ? 'selected' : ''}>Pick From a List</option>
                  <option value="multi" ${addType === 'multi' ? 'selected' : ''}>Select All That Apply</option>
                  <option value="number" ${addType === 'number' ? 'selected' : ''}>Closest Number</option>
                  <option value="text" ${addType === 'text' ? 'selected' : ''}>Short Answer</option>
                </select>
              </div>
              <div>
                <label for="aq-time">Timer (seconds)</label>
                <input id="aq-time" type="number" min="5" max="120" value="${addType === 'tf' ? 15 : 20}">
              </div>
            </div>
            <div>
              <label for="aq-prompt">Question</label>
              <input id="aq-prompt" maxlength="260" placeholder="Enter your trivia question…" required>
            </div>
            ${
              addType === 'tf'
                ? `<div><label for="aq-tf">Correct Answer</label><select id="aq-tf"><option value="0">True</option><option value="1">False</option></select></div>`
                : addType === 'number'
                  ? `<div class="add-row">
                      <div><label for="aq-num">Exact Number</label><input id="aq-num" type="number" step="any" required></div>
                      <div><label for="aq-tol">Tolerance (±)</label><input id="aq-tol" type="number" step="any" placeholder="Auto"></div>
                    </div>
                    <div><label for="aq-unit">Unit (optional)</label><input id="aq-unit" placeholder="e.g. lights, years, miles"></div>`
                  : addType === 'text'
                    ? `<div><label for="aq-text">Accepted Answers (separate alternates with |)</label><input id="aq-text" placeholder="e.g. Rudolph | Rudolph the Red-Nosed Reindeer" required></div>`
                    : `<div>
                        <label for="aq-opts">Choices (one per line; put * in front of correct choice${addType === 'multi' ? 's' : ''})</label>
                        <textarea id="aq-opts" rows="${addType === 'list' ? 6 : 4}" placeholder="*Choice A (correct)&#10;Choice B&#10;Choice C&#10;Choice D" required></textarea>
                      </div>`
            }
            <div>
              <label for="aq-note">Fun Fact / Note (optional)</label>
              <input id="aq-note" maxlength="220" placeholder="Shown on TV during answer reveal">
            </div>
            <label class="check-row"><input id="aq-double" type="checkbox"> 2× Double Points Bonus Question</label>
            <button class="btn green">Add to Deck</button>
          </form>`
        : ''
    }

    <div class="deck-list">${h.deck
      .map(
        (q, i) => `<div class="q-item" style="background:#f9f1e2">
          <div class="q-item-head">
            <div class="q-badges">
              <span class="q-tag">#${i + 1}</span>
              <span class="q-tag">${esc(TYPE_LABEL[q.type])}</span>
              <span class="q-tag">${q.time}s</span>
              ${q.double ? '<span class="q-tag x2">2×</span>' : ''}
            </div>
            ${
              inLobby
                ? `<div class="q-actions">
                    <button data-move="${i}:-1" ${i === 0 ? 'disabled' : ''} title="Move up">↑</button>
                    <button data-move="${i}:1" ${i === h.deck.length - 1 ? 'disabled' : ''} title="Move down">↓</button>
                    <button class="del" data-delq="${i}" ${h.deck.length <= 1 ? 'disabled' : ''} title="Delete">✕</button>
                  </div>`
                : ''
            }
          </div>
          <div class="q-item-prompt">${esc(q.prompt)}</div>
          <div class="q-item-ans">✓ ${esc(answerSummary(q))}</div>
        </div>`,
      )
      .join('')}</div>

    ${inLobby && h.customDeck ? `<div style="margin-top:12px">${confirmBtn('loadDefault', 'Reset to Default Deck', 'Tap again to restore default questions')}</div>` : ''}
  </div>`;
}

function screen() {
  return `<div class="bar">
    <h1>${demo ? 'Demo Host' : 'Host Remote'}</h1>
    <div class="bar-right">
      <span class="pill ${demo ? 'gold' : 'red'}">${demo ? 'Practice' : 'Real Game'}</span>
    </div>
  </div>
  <div class="tabs" role="tablist">
    <button role="tab" data-tab="live" aria-selected="${tab === 'live'}">🎮 Live Control</button>
    <button role="tab" data-tab="deck" aria-selected="${tab === 'deck'}">📄 Questions (${s.rounds})</button>
  </div>
  ${tab === 'live' ? renderLiveTab() : renderDeckTab()}
  <div class="links">
    <a href="${base}/tv" target="_blank">Open TV Screen</a>
    <a href="${base || '/'}" target="_blank">Open Player Screen</a>
    <a href="${demo ? '/host' : '/demo/host'}">${demo ? 'Switch to Real Game' : 'Switch to Demo Game'}</a>
  </div>`;
}

function updateClock() {
  if (!s || s.phase !== 'question' || !s.endsAt) return;
  const el = $('#h-clock');
  if (!el) return;
  const rem = Math.max(0, s.endsAt - feed.now());
  el.textContent = `${Math.ceil(rem / 1000)}s left`;
  if (rem === 0) feed.poll();
}
setInterval(updateClock, 150);

function render(force) {
  if (!s) return;
  const next = JSON.stringify([s, tab, armed, preview, addOpen, addType]);
  if (!force && next === sig) {
    updateClock();
    return;
  }
  const focused = document.activeElement?.id;
  sig = next;
  app.innerHTML = screen();
  if (focused && $(`#${focused}`)) $(`#${focused}`).focus();
  updateClock();
}

async function act(data) {
  if (busy) return;
  busy = true;
  $('.go')?.setAttribute('disabled', '');
  try {
    feed.accept(await post('host', { at: s.at, ...data }));
  } catch (e) {
    if (e.status === 401) renderLogin();
    toast(e.message);
    feed.poll();
  } finally {
    busy = false;
    armed = '';
    render(true);
  }
}

async function handleFile(file) {
  if (!file) return;
  toast(`Reading ${file.name}…`);
  try {
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    const base64 = btoa(bin);
    const out = await post('import', { filename: file.name, base64, apply: false });
    preview = { questions: out.questions, warnings: out.warnings, title: s.title };
    pasteText = out.extractedText || '';
    toast(`Parsed ${out.questions.length} questions from ${file.name}!`);
    render(true);
  } catch (e) {
    toast(e.message);
  }
}

app.addEventListener('change', (e) => {
  if (e.target.id === 'doc-file') handleFile(e.target.files?.[0]);
  if (e.target.id === 'aq-type') {
    addType = e.target.value;
    render(true);
  }
});

app.addEventListener('input', (e) => {
  if (e.target.id === 'paste-in') pasteText = e.target.value;
  if (e.target.id === 'deck-title' && preview) preview.title = e.target.value;
});

app.addEventListener('dragover', (e) => {
  const dz = e.target.closest('#dropzone');
  if (dz) { e.preventDefault(); dz.classList.add('over'); }
});
app.addEventListener('dragleave', (e) => {
  const dz = e.target.closest('#dropzone');
  if (dz) dz.classList.remove('over');
});
app.addEventListener('drop', (e) => {
  const dz = e.target.closest('#dropzone');
  if (!dz) return;
  e.preventDefault();
  dz.classList.remove('over');
  handleFile(e.dataTransfer?.files?.[0]);
});

app.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target.dataset.form;
  if (f === 'login') {
    try {
      await post('login', { password: $('#pw').value });
      s = null;
      sig = '';
      feed.reset();
    } catch (x) {
      toast(x.message);
    }
    return;
  }
  if (f === 'add-q') {
    const q = {
      type: addType,
      prompt: $('#aq-prompt').value,
      time: Number($('#aq-time').value) || 20,
      note: $('#aq-note').value,
      double: $('#aq-double').checked,
    };
    if (addType === 'tf') {
      q.correct = [Number($('#aq-tf').value)];
    } else if (addType === 'number') {
      q.answer = Number($('#aq-num').value);
      const t = $('#aq-tol').value.trim();
      if (t !== '') q.tolerance = Number(t);
      q.unit = $('#aq-unit').value;
    } else if (addType === 'text') {
      q.accepted = $('#aq-text').value;
    } else {
      const lines = $('#aq-opts').value.split('\n').map((l) => l.trim()).filter(Boolean);
      const options = [];
      const correct = [];
      lines.forEach((l) => {
        const isCorrect = l.startsWith('*') || l.endsWith('*');
        const cleaned = l.replace(/^\*+|\*+$/g, '').trim();
        if (cleaned) {
          if (isCorrect) correct.push(options.length);
          options.push(cleaned);
        }
      });
      q.options = options;
      q.correct = correct.length ? correct : [0];
    }
    addOpen = false;
    await act({ type: 'addQuestion', question: q });
  }
});

app.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  if (b.dataset.act === 'toggle-pw') {
    const pw = $('#pw');
    if (!pw) return;
    const shown = b.getAttribute('aria-pressed') === 'true';
    b.setAttribute('aria-pressed', String(!shown));
    b.textContent = shown ? 'Show' : 'Hide';
    if (CSS.supports('-webkit-text-security', 'disc')) pw.classList.toggle('pw-mask', shown);
    else pw.type = shown ? 'password' : 'text';
    pw.focus();
    return;
  }
  if (b.form) return;

  if (b.dataset.tab) {
    tab = b.dataset.tab;
    render(true);
    return;
  }
  if (b.dataset.act === 'toggle-add') {
    addOpen = !addOpen;
    render(true);
    return;
  }
  if (b.dataset.act === 'preview-paste') {
    if (!pasteText.trim()) return toast('Paste your questions first!');
    try {
      const out = await post('import', { text: pasteText, apply: false });
      preview = { questions: out.questions, warnings: out.warnings, title: s.title };
      toast(`Parsed ${out.questions.length} questions!`);
      render(true);
    } catch (err) {
      toast(err.message);
    }
    return;
  }
  if (b.dataset.act === 'cancel-import') {
    preview = null;
    render(true);
    return;
  }
  if (b.dataset.act === 'apply-import' && preview) {
    const title = $('#deck-title')?.value || preview.title || s.title;
    const qs = preview.questions;
    preview = null;
    await act({ type: 'setDeck', questions: qs, title });
    toast(`Loaded ${qs.length} questions!`);
    return;
  }
  if (b.dataset.move) {
    const [idx, dir] = b.dataset.move.split(':').map(Number);
    await act({ type: 'moveQuestion', index: idx, dir });
    return;
  }
  if (b.dataset.delq !== undefined) {
    await act({ type: 'deleteQuestion', index: Number(b.dataset.delq) });
    return;
  }

  const { do: d, kick } = b.dataset;
  const k = kick || d;
  if (!k) return;
  if ((kick || 'sure' in b.dataset) && armed !== k) {
    armed = k;
    clearTimeout(armT);
    armT = setTimeout(() => { armed = ''; render(true); }, 4000);
    render(true);
    return;
  }
  act(kick ? { type: 'remove', id: kick } : { type: d });
});
