// Tabiya service worker: makes the app installable and fully playable offline.
//
// VERSION is the only thing to change when releasing. The GitHub Pages workflow
// stamps it with the commit SHA automatically, so every deploy ships a new worker,
// the page shows "Update available" and one reload switches everyone over.
const VERSION = 'dev';
// Path -> short hash of every file, filled in at deploy (scripts/stamp-sw.js). An update downloads only what changed.
const HASHES = {};
const CACHE = `tabiya-${VERSION}`;
// Voice clips are saved as they are heard and kept across updates. Change the number after re-recording.
const VOICE_CACHE = 'tabiyavoice-1';
const storeFor = (url) => caches.open(url.includes('/assets/voice/') ? VOICE_CACHE : CACHE);

const MOODS = ['neutral', 'happy', 'proud', 'wow', 'think', 'worried', 'shock', 'smug', 'wink', 'sleepy'];

// App shell: every page with its scripts, saved as soon as the worker is installed.
// Paths are relative to the worker's scope, so the app works under a sub-path.
const SHELL = [
  './',
  'index.html',
  'learn.html',
  'play.html',
  'scout.html',
  'post.html',
  'manifest.webmanifest',
  'css/style.css',
  'css/site.css',
  'js/main.js',
  'js/home.js',
  'js/learn.js',
  'js/course.js',
  'js/lessons.js',
  'js/puzzles.js',
  'js/engine.js',
  'js/board.js',
  'js/analysis.js',
  'js/chesslib.js',
  'js/explain.js',
  'js/motifs.js',
  'js/openings.js',
  'js/bot.js',
  'js/sound.js',
  'js/tabiya.js',
  'js/life.js',
  'js/fx.js',
  'js/games.js',
  'js/demo.js',
  'js/estimate.js',
  'js/speech.js',
  'js/spoken.js',
  'js/voice-index.js',
  'js/ask.js',
  'js/importer.js',
  'js/accounts.js',
  'js/dossier.js',
  'js/scout.js',
  'js/post.js',
  'js/letters.js',
  'js/poster.js',
  'js/pwa.js',
  'js/a11y.js',
  'js/history.js',
  'vendor/chess.js',
  'assets/fonts/archivo-latin-standard-normal.woff2',
  'assets/icon.svg',
  ...MOODS.map((m) => `assets/tabiya/${m}-s.webp`),
  ...['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'].map((p) => `assets/pieces/cburnett/${p}.svg`),
];

// The heavy part, for playing offline: saved when a page uses it, or when pwa.js asks (not on mobile data).
const LATER = [
  'vendor/stockfish/stockfish-19-lite-single.js',
  'vendor/stockfish/stockfish-19-lite-single.wasm',
  ...MOODS.map((m) => `assets/tabiya/${m}.webp`),
  ...['body', 'head', 'portrait', 'blink', 'crown'].map((f) => `assets/tabiya/${f}.webp`),
];

const STATIC = /\/(vendor|assets)\//;
// Without hashes to compare, these are taken to be the same file as long as the path is.
const FIXED = /\/(vendor|assets\/(fonts|pieces))\//;

const abs = (path) => new URL(path, self.registration.scope).href;

const hashOf = (url, list) => list[url.slice(self.registration.scope.length) || 'index.html'];
const HASH_FILE = abs('hashes.json'); // kept in each cache, for the version after it

/** The caches of earlier versions, each with the hashes of its files. */
async function oldCaches() {
  const names = (await caches.keys()).filter((n) => n !== CACHE && n.startsWith('tabiya-'));
  return Promise.all(names.map(async (n) => {
    const cache = await caches.open(n);
    const list = await cache.match(HASH_FILE);
    return { cache, hashes: list ? await list.json() : {} };
  }));
}
async function unchanged(url, old) {
  for (const { cache, hashes } of old) {
    const [was, is] = [hashOf(url, hashes), hashOf(url, HASHES)];
    if (was && is ? was !== is : !FIXED.test(url)) continue;
    const hit = await cache.match(url);
    if (hit) return hit;
  }
  return null;
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const old = await oldCaches();
    const save = async (url) => {
      const res = await unchanged(url, old) || await fetch(url, { cache: 'no-cache', priority: 'low' });
      if (!res.ok) throw new Error(`Precache failed for ${url}: ${res.status}`);
      await cache.put(url, res);
    };
    const shell = SHELL.map(abs);
    await Promise.all(shell.map(save));
    // What this visitor had on top of that (Stockfish, another piece set) stays available offline.
    const had = (await Promise.all(old.map(async (o) => (await o.cache.keys()).map((r) => r.url)))).flat();
    const extra = [...new Set(had)].filter((u) => STATIC.test(u) && !u.includes('/icons/') && !shell.includes(u));
    await Promise.all(extra.map((u) => save(u).catch(() => {})));
    await cache.put(HASH_FILE, new Response(JSON.stringify(HASHES)));
    // The very first install has nothing to replace: take over straight away.
    if (!self.registration.active) self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('tabiya-') && name !== CACHE) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  const msg = event.data || {};
  if (msg.type === 'SKIP_WAITING') self.skipWaiting();
  // One at a time, so that it never gets in the way of the page.
  if (msg.type === 'LATER') {
    event.waitUntil((async () => {
      const cache = await caches.open(CACHE);
      for (const url of LATER.map(abs)) {
        if (await cache.match(url)) continue;
        try {
          const res = await fetch(url, { priority: 'low' });
          if (res.ok) await cache.put(url, res);
        } catch { return; } // offline: goes on next visit
      }
    })());
  }
  // The page reports what it loaded before the worker controlled it, so files
  // missing from SHELL (a new module, the chosen piece set) are offline too.
  if (msg.type === 'CACHE_URLS' && Array.isArray(msg.urls)) {
    event.waitUntil((async () => {
      for (const url of msg.urls) {
        if (!sameScope(url)) continue;
        const cache = await storeFor(url);
        if (await cache.match(url)) continue;
        try {
          const res = await fetch(url);
          if (res.ok) await cache.put(url, res);
        } catch { /* offline: try again next visit */ }
      }
    })());
  }
});

const sameScope = (url) => typeof url === 'string' && url.startsWith(self.registration.scope);

// The app page comes from the same cache as its scripts, so one visit never mixes a new
// index.html with old JavaScript. Updates arrive through the new worker ("Reload").
async function page(request) {
  const cache = await caches.open(CACHE);
  return (await cache.match(pageKey(request.url))) || fetch(request);
}

// The page's address without ?rating=… or #e4; null if it is not one of ours.
const PAGES = ['./', 'index.html', 'learn.html', 'play.html', 'scout.html', 'post.html'].map(abs);
function pageKey(url) {
  const u = new URL(url);
  const key = u.origin + u.pathname;
  return PAGES.includes(key) ? key : null;
}

// Local development (VERSION is still 'dev'): always the files on disk, the cache only when the server is off.
const DEV = VERSION === 'dev';
async function fresh(request) {
  const cache = await caches.open(CACHE);
  const key = request.mode === 'navigate' ? pageKey(request.url) : request;
  try {
    const res = await fetch(request, request.mode === 'navigate' ? undefined : { cache: 'no-cache' });
    if (res.ok && res.type === 'basic') cache.put(key, res.clone());
    return res;
  } catch {
    return (await cache.match(key)) || Response.error();
  }
}

// Everything else in scope: cache first, then the network (and remember it).
async function asset(request) {
  const cache = await storeFor(request.url);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok && res.type === 'basic') cache.put(request, res.clone());
  return res;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || !sameScope(request.url)) return;
  if (request.mode === 'navigate') {
    // Other pages in scope (LICENSE…) go straight to the network and never replace the app page.
    if (pageKey(request.url)) event.respondWith(DEV ? fresh(request) : page(request));
    return;
  }
  // Range requests (media) would be answered with a full body; let them through.
  if (request.headers.has('range')) return;
  event.respondWith(DEV && !STATIC.test(new URL(request.url).pathname) ? fresh(request) : asset(request));
});
