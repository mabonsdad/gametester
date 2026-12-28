// Service worker for the player view: keeps the app, the game's rules and its
// card pictures so a game against the bots works offline (on an iPad's Home
// Screen app, say).
//
// - The app's own files and a share link's game: from the network when it
//   answers (so a new version shows at once), else the copy kept here.
// - Pictures: the copy kept here at once, refreshed in the background.
// - Everything else (saving, online rooms, the test bench's API): untouched.

const CACHE = 'gt-play-v1';
// The player view, every module it loads and the themes' stylesheets
// (tests/js/offline.test.js checks this list against the imports and files).
const SHELL = [
  'play.html',
  'manifest.webmanifest',
  'css/app.css',
  'css/player.css',
  'css/themes/werewolf.css',
  'js/player.js',
  'js/appshell.js',
  'js/confetti.js',
  'js/api.js',
  'js/ai.js',
  'js/engine.js',
  'js/expr.js',
  'js/highscores.js',
  'js/model.js',
  'js/roomapi.js',
  'js/sets.js',
  'js/duel.js',
  'js/widgets/duelpanel.js',
  'js/themes.js',
  'js/tour.js',
  'js/turns.js',
  'js/ui.js',
  'js/progress.js',
  'js/version.js',
  'js/i18n.js',
  'js/names.js',
  'js/tips.js',
  'js/guide.js',
  'js/locales/cy.js',
  'img/app/icon-180.png',
  'img/app/icon-192.png',
];
const SLOW_MS = 5000; // a network this slow: use the kept copy

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(SHELL.map((u) => cache.add(new Request(u, { cache: 'reload' })).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('gt-play-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

const scope = () => new URL(self.registration.scope);
const IMAGE = /\.(webp|png|jpe?g|gif|svg|ico)$/i;

function kind(req) {
  if (req.method !== 'GET') return null;
  const url = new URL(req.url);
  if (url.origin !== location.origin || !url.pathname.startsWith(scope().pathname)) return null;
  const path = url.pathname.slice(scope().pathname.length);
  if (path.startsWith('api/')) {
    if (/^api\/play\/[\w-]+\/media\//.test(path)) return 'image';
    if (/^api\/play\/[\w-]+(\/scores)?$/.test(path)) return 'fresh';
    return null; // saving, AI jobs, rooms, health, the test bench
  }
  if (path === 'version.json' || path === 'sw.js') return null;
  if (req.destination === 'image' || IMAGE.test(path)) return 'image';
  return 'fresh';
}

self.addEventListener('fetch', (e) => {
  const k = kind(e.request);
  if (k === 'fresh') e.respondWith(fresh(e.request));
  else if (k === 'image') e.respondWith(picture(e.request));
});

// The network's answer, kept; offline (or very slow), the kept copy.
async function fresh(req) {
  const cache = await caches.open(CACHE);
  const net = fetch(req).then((res) => {
    if (res.ok && res.type === 'basic') cache.put(req, res.clone()).catch(() => {});
    return res;
  });
  try {
    return await Promise.race([net, new Promise((_, no) => setTimeout(() => no(new Error('slow')), SLOW_MS))]);
  } catch {
    const kept = await cache.match(req, { ignoreSearch: req.mode === 'navigate' });
    if (kept) { net.catch(() => {}); return kept; }
    return net;
  }
}

// The kept picture at once; checked with the network once per session.
const checked = new Set();
async function picture(req) {
  const cache = await caches.open(CACHE);
  const kept = await cache.match(req);
  const update = () => fetch(req).then((res) => {
    if (res.ok) cache.put(req, res.clone()).catch(() => {});
    return res;
  });
  if (kept) {
    if (!checked.has(req.url)) { checked.add(req.url); update().catch(() => {}); }
    return kept;
  }
  checked.add(req.url);
  try { return await update(); } catch { return Response.error(); }
}

// The page lists what the game uses (every card picture, the game's rules), to
// keep it all before it is first shown.
self.addEventListener('message', (e) => {
  if (e.data?.type !== 'keep' || !Array.isArray(e.data.urls)) return;
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    for (const u of e.data.urls.slice(0, 500)) {
      const req = new Request(u);
      const k = kind(req);
      if (!k) continue;
      if (k === 'image' && await cache.match(req)) continue;
      try {
        const res = await fetch(req);
        if (res.ok && res.type === 'basic') { await cache.put(req, res); checked.add(req.url); }
      } catch { /* offline: try again next time */ }
    }
  })());
});
