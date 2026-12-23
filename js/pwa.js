// Registers the service worker (offline play + install) and offers a reload
// when a new version is waiting. Independent of main.js on purpose.

function showUpdateToast(worker) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = '';
  el.append('A new version of Tabiya is ready. ');
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'toast-action';
  btn.textContent = 'Reload';
  btn.addEventListener('click', () => {
    btn.disabled = true;
    worker.postMessage({ type: 'SKIP_WAITING' });
  });
  el.append(btn);
  el.classList.remove('hidden');
  el.classList.add('toast-sticky');
}

// Tell the worker what this page already loaded (before it was in control),
// so anything not in its precache list is available offline as well.
function reportLoaded(worker) {
  const urls = performance.getEntriesByType('resource').map((e) => e.name)
    .filter((u) => u.startsWith(location.origin));
  worker.postMessage({ type: 'CACHE_URLS', urls: [...new Set(urls)] });
}

// Stockfish and the big pictures (1.7 MB), for playing offline later. Pages that use them load them anyway; everybody
// else gets them after a while, but not on mobile data or a slow line unless the app is installed.
function fetchTheRest(worker) {
  const { saveData, type, effectiveType } = navigator.connection || {};
  const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (saveData || (!installed && (type === 'cellular' || /[23]g/.test(effectiveType)))) return;
  setTimeout(() => worker.postMessage({ type: 'LATER' }), 10000);
}

async function register() {
  await globalThis.tabiyaBusy; // main.js is loading Stockfish: the page comes first
  const reg = await navigator.serviceWorker.register('sw.js');
  const hadController = !!navigator.serviceWorker.controller;

  const watch = (worker) => {
    worker.addEventListener('statechange', () => {
      // Only an *update* needs a prompt; the first install just starts working.
      if (worker.state === 'installed' && navigator.serviceWorker.controller) showUpdateToast(worker);
    });
  };
  if (reg.waiting && hadController) showUpdateToast(reg.waiting);
  if (reg.installing) watch(reg.installing);
  reg.addEventListener('updatefound', () => watch(reg.installing));

  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return; // first install: nothing to refresh
    reloading = true;
    location.reload();
  });

  const ready = await navigator.serviceWorker.ready;
  if (ready.active) {
    reportLoaded(ready.active);
    fetchTheRest(ready.active);
  }

  // Long sessions (an installed app left open) still pick up new versions.
  setInterval(() => reg.update().catch(() => {}), 60 * 60 * 1000);
}

if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  if (document.readyState === 'complete') register().catch((e) => console.warn('Service worker:', e));
  else addEventListener('load', () => register().catch((e) => console.warn('Service worker:', e)), { once: true });
}
