export const demo = location.pathname.startsWith('/demo');
export const G = demo ? 'demo' : 'party';
export const base = demo ? '/demo' : '';
export const $ = (s, el = document) => el.querySelector(s);
export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export const listNames = (a) => (a.length < 2 ? a[0] ?? '' : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);
export const fmtSec = (ms) => `${(Math.max(0, ms) / 1000).toFixed(1)}s`;
export const fmtPts = (n) => Number(n ?? 0).toLocaleString();

export const TYPE_LABEL = {
  mc: 'Multiple Choice',
  tf: 'True / False',
  list: 'Pick From a List',
  multi: 'Select All That Apply',
  number: 'Closest Number',
  text: 'Short Answer',
};

export const SHAPES = ['◆', '▲', '★', '●'];
export const LETTERS = 'ABCDEFGHIJKLMNOP';

export async function post(path, data, headers = {}) {
  let res, out;
  try {
    res = await fetch(`/api/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify({ g: G, ...data }),
      signal: AbortSignal.timeout(path === 'import' ? 20000 : 12000),
    });
    out = await res.json();
  } catch {
    throw new Error('No connection. Try again.');
  }
  if (!res.ok) throw Object.assign(new Error(out.error || 'That didn’t work.'), { gone: out.gone, status: res.status });
  return out;
}

// Adaptive real-time polling with server clock sync (serverOffset = serverNow - Date.now()).
// Polls faster during live countdowns so answers and timers feel instant while staying well inside free limits.
export function live({ url, headers = () => ({}), every = 1000, fastEvery = 650, onState, onStatus = () => {} }) {
  let rev = -1;
  let ans = -1;
  let timer;
  let busy = false;
  let again = false;
  let paused = false;
  let fails = 0;
  let changed = Date.now();
  let epoch = 0;
  let isLivePhase = false;
  let serverOffset = 0;

  const api = {
    now() {
      return Date.now() + serverOffset;
    },
    accept(s) {
      if (s.now) serverOffset = s.now - Date.now();
      if (s.ans !== undefined) ans = s.ans;
      if (!s.same && s.rev >= rev) {
        if (s.rev !== rev) changed = Date.now();
        rev = s.rev;
        isLivePhase = s.phase === 'question';
        onState(s);
      }
    },
    reset() {
      paused = false;
      rev = -1;
      ans = -1;
      epoch++;
      api.poll();
    },
    async poll() {
      clearTimeout(timer);
      if (paused) return;
      if (busy) {
        again = true;
        return;
      }
      busy = true;
      const e = epoch;
      try {
        const res = await fetch(`${url}&rev=${rev}&ans=${ans}`, {
          cache: 'no-store',
          headers: headers(),
          signal: AbortSignal.timeout(7000),
        });
        if (res.status === 401) {
          paused = true;
          onStatus('signedout');
          return;
        }
        if (!res.ok) throw new Error(res.status);
        const s = await res.json();
        if (e === epoch) api.accept(s);
        fails = 0;
        onStatus('ok');
      } catch {
        if (++fails >= 3) onStatus('offline');
      } finally {
        busy = false;
        const idle = (Date.now() - changed) / 60e3;
        const baseEvery = isLivePhase ? fastEvery : every;
        const wait = again
          ? 0
          : Math.max(baseEvery * Math.min(1 + fails, 5), idle > 60 ? 12000 : idle > 15 ? 3500 : 0);
        again = false;
        if (!document.hidden && !paused) timer = setTimeout(api.poll, wait);
      }
    },
  };

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !paused) api.poll();
  });
  addEventListener('online', () => {
    if (!paused) api.poll();
  });
  addEventListener('pointerdown', () => {
    if (!paused && Date.now() - changed > 15 * 60e3) {
      changed = Date.now();
      api.poll();
    }
  });
  api.poll();
  return api;
}

export function stayAwake() {
  const ask = async () => {
    try {
      await navigator.wakeLock?.request('screen');
    } catch {}
  };
  ask();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) ask();
  });
  addEventListener('pointerdown', ask, { once: true });
}

export function snow(n) {
  const el = document.createElement('div');
  el.id = 'snow';
  el.ariaHidden = 'true';
  el.innerHTML = Array.from({ length: n }, () => {
    const s = 2 + Math.random() * 5;
    return `<i style="left:${Math.random() * 100}%;width:${s}px;height:${s}px;opacity:${0.22 + Math.random() * 0.48};animation-duration:${9 + Math.random() * 12}s;animation-delay:-${Math.random() * 20}s"></i>`;
  }).join('');
  document.body.append(el);
}

export function renderBoardHtml(rows, { meId = null, showDelta = true, limit = 50 } = {}) {
  return `<ol class="board">${rows
    .slice(0, limit)
    .map((r) => {
      const move =
        showDelta && r.rankDelta > 0
          ? `<span class="delta-up" title="Moved up ${r.rankDelta}">▲${r.rankDelta}</span>`
          : showDelta && r.rankDelta < 0
            ? `<span class="delta-down" title="Moved down ${-r.rankDelta}">▼${-r.rankDelta}</span>`
            : '';
      const streak = r.streak >= 2 ? `<span class="streak-tag">🔥${r.streak}</span>` : '';
      const gain = showDelta && r.roundPts > 0 ? `<span class="pts-gain">+${fmtPts(r.roundPts)}</span>` : '';
      return `<li class="${r.id === meId ? 'me' : ''}">
        <span class="r ${r.pts ? `r${Math.min(r.rank, 3)}` : ''}">${r.rank}</span>
        <span class="n">${esc(r.name)}${r.id === meId ? ' (you)' : ''}${move}${streak}</span>
        <span class="p">${fmtPts(r.pts)}${gain}</span>
      </li>`;
    })
    .join('')}</ol>`;
}
