// Tabiya service worker: makes the app installable and fully playable offline.
//
// VERSION is the only thing to change when releasing. The GitHub Pages workflow
// stamps it with the commit SHA automatically, so every deploy ships a new worker,
// the page shows "Update available" and one reload switches everyone over.
const VERSION = 'dev';
const CACHE = `tabiya-${VERSION}`;
// Voice clips are saved as they are heard and kept across updates. Change the number after re-recording.
const VOICE_CACHE = 'tabiyavoice-1';
const storeFor = (url) => caches.open(url.includes('/assets/voice/') ? VOICE_CACHE : CACHE);

// App shell: everything needed to start a game with no network.
// Paths are relative to the worker's scope, so the app works under a sub-path.
const SHELL = [
  './',
  'index.html',
  'learn.html',
  'play.html',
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
  'js/pwa.js',
  'js/a11y.js',
  'js/history.js',
  'vendor/chess.js',
  'vendor/stockfish/stockfish-19-lite-single.js',
  'vendor/stockfish/stockfish-19-lite-single.wasm',
  'assets/fonts/archivo-latin-standard-normal.woff2',
  'assets/fonts/archivo-latin-ext-standard-normal.woff2',
  'assets/icon.svg',
  ...['neutral', 'happy', 'proud', 'wow', 'think', 'worried', 'shock', 'smug', 'wink', 'sleepy'].flatMap((m) => [`assets/tabiya/${m}.webp`, `assets/tabiya/${m}-s.webp`]),
  'assets/tabiya/blink.webp',
  'assets/tabiya/crown.webp',
  'assets/icons/icon-192.png',
  'assets/icons/icon-512.png',
  'assets/icons/maskable-512.png',
  'assets/icons/apple-touch-icon.png',
  ...['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'].map((p) => `assets/pieces/cburnett/${p}.svg`),
];

// Files under these folders never change for a given path (vendor builds, fonts,
// piece sets), so a new version copies them from the previous cache instead of
// downloading the 1.8 MB engine again.
const STATIC = /\/(vendor|assets)\//;

const abs = (path) => new URL(path, self.registration.scope).href;

async function fromOldCaches(url) {
  for (const name of await caches.keys()) {
    if (name === CACHE || !name.startsWith('tabiya-')) continue;
    const hit = await (await caches.open(name)).match(url);
    if (hit) return hit;
  }
  return null;
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(SHELL.map(async (path) => {
      const url = abs(path);
      const reused = STATIC.test(new URL(url).pathname) ? await fromOldCaches(url) : null;
      const res = reused || await fetch(url, { cache: 'no-cache' });
      if (!res.ok) throw new Error(`Precache failed for ${path}: ${res.status}`);
      await cache.put(url, res);
    }));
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
const PAGES = ['./', 'index.html', 'learn.html', 'play.html'].map(abs);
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
