// The player view as an app: fitting a tablet's screen, working offline, and
// what the Home Screen app needs (it has its own storage and opens with no
// address bar to paste a link into).

// ------------------------------------------------------------ fit the screen
// On a tablet or larger screen the game table fills the screen exactly. When
// the cards laid out need more height than there is, the whole table is drawn
// smaller (a transform, so dragging and taps still land where they look) and
// laid out a little wider, rather than the page scrolling.
const FIT_MIN = 0.6;
let fitScale = 1;
const fitOn = () => window.innerWidth >= 700 && window.innerHeight >= 500;

export function fitTable(app, { reset = false } = {}) {
  const pv = app.querySelector(':scope > .pv');
  const on = !!pv && fitOn();
  document.body.classList.toggle('pv-fit', on);
  if (!on) return;
  const vh = window.innerHeight;
  // The table's height at a scale, laid out at that scale's width.
  const natural = (s) => {
    pv.style.setProperty('--fit', String(s));
    pv.style.height = 'auto';
    const need = pv.offsetHeight;
    pv.style.height = '';
    return need;
  };
  let s = reset ? 1 : fitScale;
  for (let i = 0; i < 6; i++) {
    const need = natural(s);
    const room = vh / s;
    if (need > room + 1) {
      if (s <= FIT_MIN) break;
      s = Math.max(FIT_MIN, s * room / need * 0.998);
      continue;
    }
    // Room to spare (cards taken away, or a new game): grow back, gently.
    if (s < 1 && need < room * 0.95 && i < 3) { s = Math.min(1, s * Math.sqrt(room / need)); continue; }
    break;
  }
  fitScale = s;
  pv.style.setProperty('--fit', String(s));
  document.dispatchEvent(new Event('pv-fitted'));
}

// Fit after every redraw (the player view replaces the app's contents), on a
// turn of the iPad and on resizing. No pinch zoom on the table.
export function watchFit(app) {
  new MutationObserver(() => fitTable(app)).observe(app, { childList: true });
  let t = 0;
  const again = () => { clearTimeout(t); t = setTimeout(() => fitTable(app, { reset: true }), 120); };
  window.addEventListener('resize', again);
  window.addEventListener('orientationchange', again);
  // (Safari's own pinch gesture; touch-action covers other browsers.)
  document.addEventListener('gesturestart', (e) => { if (document.body.classList.contains('pv-fit')) e.preventDefault(); });
}

// ------------------------------------------------------------ offline
// A service worker keeps the app's files, the game's rules and every card
// picture, so a game against the bots works with no connection.
export function registerOffline() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  navigator.serviceWorker.register('sw.js').catch(() => { /* offline play unavailable */ });
}

// Every picture the game uses (cards, spirits, backs, backgrounds), stored now
// rather than when each is first shown.
export async function keepForOffline(project, extra = []) {
  if (!('serviceWorker' in navigator)) return;
  const urls = new Set(extra);
  const walk = (x) => {
    if (typeof x === 'string') { if (/\.(webp|png|jpe?g|gif|svg)(\?|$)/i.test(x) || x.startsWith('api/play/')) urls.add(x); return; }
    if (Array.isArray(x)) x.forEach(walk);
    else if (x && typeof x === 'object') Object.values(x).forEach(walk);
  };
  walk(project);
  // (After a moment, so the game's theme stylesheet has loaded too.)
  await new Promise((ok) => setTimeout(ok, 1500));
  for (const sheet of document.styleSheets) {
    let rules;
    try { rules = sheet.cssRules; } catch { continue; }
    const base = sheet.href || location.href;
    for (const r of rules || []) for (const m of r.cssText.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g)) if (!m[2].startsWith('data:')) urls.add(new URL(m[2], base).href);
  }
  try {
    const reg = await navigator.serviceWorker.ready;
    reg.active?.postMessage({ type: 'keep', urls: [...urls].map((u) => new URL(u, location.href).href) });
  } catch { /* no service worker */ }
}

export const isOnline = () => navigator.onLine !== false;

// Games finished or saved while offline wait here, one copy per game, and are
// sent when the connection comes back (or the next time the app opens).
const QKEY = (token) => `cgtb.offline.${token}`;
const readQ = (token) => { try { return JSON.parse(localStorage.getItem(QKEY(token)) || '{}'); } catch { return {}; } };
const writeQ = (token, q) => {
  try {
    if (Object.keys(q).length) localStorage.setItem(QKEY(token), JSON.stringify(q));
    else localStorage.removeItem(QKEY(token));
    return true;
  } catch { return false; }
};

export function queueSave(token, session) {
  const q = readQ(token);
  q[session.id] = session;
  // Only the latest few games: browser storage is small.
  const ids = Object.keys(q).sort((a, b) => (q[b].updated || 0) - (q[a].updated || 0));
  for (const id of ids.slice(5)) delete q[id];
  return writeQ(token, q);
}

export function dropQueued(token, sid) {
  const q = readQ(token);
  if (q[sid]) { delete q[sid]; writeQ(token, q); }
}

export async function flushSaves(token, send) {
  if (!token || !isOnline()) return 0;
  const q = readQ(token);
  let sent = 0;
  for (const [id, s] of Object.entries(q)) {
    try { await send(s); delete q[id]; sent++; } catch { break; }
  }
  writeQ(token, q);
  return sent;
}

// ------------------------------------------------------------ the game link
// The Home Screen app keeps the link it was added from; this is a fallback for
// when it opens without it (and for links opened before it was installed).
const LINK = 'cgtb.player.link';
export const rememberLink = (token) => { try { localStorage.setItem(LINK, token); } catch { /* ignore */ } };
export const lastLink = () => { try { return localStorage.getItem(LINK); } catch { return null; } };

// A pasted game link, room link or room code.
export function parseLink(text) {
  const t = String(text || '').trim();
  const room = t.match(/(?:room=)?\b([A-Z]{2,5}-\d{4})\b/i);
  if (room && !/[#&?]s=/.test(t)) return { room: room[1].toUpperCase() };
  const s = t.match(/(?:^|[#&?])s=([\w-]+)/);
  if (s) return { token: s[1] };
  if (/^[\w-]{12,}$/.test(t)) return { token: t };
  return null;
}

export const standalone = () => window.matchMedia?.('(display-mode: standalone), (display-mode: fullscreen)').matches || navigator.standalone === true;
