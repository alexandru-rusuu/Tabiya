// The service worker, run in a sandbox with fake caches and a fake network.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import vm from 'node:vm';

const SRC = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const SCOPE = 'https://example.test/Tabiya/';

/** stores: what earlier versions left in the browser. hashes: what the deploy stamped into sw.js. */
function worker(version, { stores = new Map(), hashes = {} } = {}) {
  const handlers = {};
  const net = { online: true, body: 'v1', asked: [] };
  const keyOf = (r) => (typeof r === 'string' ? r : r.url);
  const response = (text) => ({ ok: true, status: 200, type: 'basic', text, clone: () => response(text) });
  const caches = {
    keys: async () => [...stores.keys()],
    delete: async (n) => stores.delete(n),
    open: async (n) => {
      if (!stores.has(n)) stores.set(n, new Map());
      const m = stores.get(n);
      return { match: async (r) => m.get(keyOf(r)), put: async (r, res) => void m.set(keyOf(r), res), keys: async () => [...m.keys()].map((url) => ({ url })) };
    },
  };
  const self = {
    registration: { scope: SCOPE, active: null },
    skipWaiting() {},
    clients: { claim: async () => {} },
    addEventListener: (t, f) => (handlers[t] = f),
  };
  const fetch = async (r) => {
    if (!net.online) throw new Error('offline');
    net.asked.push(keyOf(r).slice(SCOPE.length));
    return response(`${net.body}:${keyOf(r)}`);
  };
  vm.runInNewContext(SRC.replace("const VERSION = 'dev'", `const VERSION = '${version}'`).replace('const HASHES = {}', `const HASHES = ${JSON.stringify(hashes)}`), {
    self, caches, fetch, URL, setTimeout, Response,
  });
  return {
    net,
    stores,
    message: (data) => new Promise((ok, no) => handlers.message({ data, waitUntil: (p) => p.then(ok, no) })),
    install: () => new Promise((ok, no) => handlers.install({ waitUntil: (p) => p.then(ok, no) })),
    async get(path, mode = 'cors') {
      let answer;
      handlers.fetch({ request: { url: SCOPE + path, method: 'GET', mode, headers: new Map() }, respondWith: (p) => (answer = p) });
      return answer === undefined ? 'network' : (await answer).text;
    },
  };
}

describe('released version', () => {
  test('the page and its scripts always come from the same version', async () => {
    const w = worker('abc123');
    await w.install();
    w.net.body = 'v2';
    assert.match(await w.get('', 'navigate'), /^v1:/);
    assert.match(await w.get('js/main.js'), /^v1:/);
  });
  test('works offline', async () => {
    const w = worker('abc123');
    await w.install();
    w.net.online = false;
    assert.match(await w.get('', 'navigate'), /^v1:/);
    assert.match(await w.get('vendor/chess.js'), /^v1:/);
  });
  test('other pages are left alone', async () => {
    const w = worker('abc123');
    await w.install();
    assert.equal(await w.get('LICENSE', 'navigate'), 'network');
  });
});

describe('what gets downloaded', () => {
  const ENGINE = 'vendor/stockfish/stockfish-19-lite-single.wasm';
  test('the first visit does not download Stockfish, icons or voice clips', async () => {
    const w = worker('one');
    await w.install();
    assert.deepEqual(w.net.asked.filter((p) => /stockfish|icons|voice\//.test(p)), []);
  });
  test('Stockfish and the big pictures come when the page asks, once, and work offline', async () => {
    const w = worker('one');
    await w.install();
    await w.message({ type: 'LATER' });
    assert.ok(w.net.asked.includes(ENGINE));
    const n = w.net.asked.length;
    await w.message({ type: 'LATER' });
    assert.equal(w.net.asked.length, n);
    w.net.online = false;
    assert.match(await w.get(ENGINE), /^v1:/);
  });
  test('every file on the list exists', () => {
    const block = SRC.slice(SRC.indexOf('const LATER = ['), SRC.indexOf('];', SRC.indexOf('const LATER = [')));
    const MOODS = ['neutral', 'happy', 'proud', 'wow', 'think', 'worried', 'shock', 'smug', 'wink', 'sleepy'];
    const paths = vm.runInNewContext(`${block}]; LATER`, { MOODS });
    assert.ok(paths.length > 10);
    for (const p of paths) assert.ok(existsSync(new URL(`../${p}`, import.meta.url)), p);
  });
  test('an update downloads only the files that changed, and keeps Stockfish', async () => {
    const files = ['index.html', 'js/main.js', 'js/board.js', 'css/style.css', 'assets/tabiya/happy-s.webp', 'assets/tabiya/happy.webp', ENGINE];
    const hashes = Object.fromEntries(files.map((f) => [f, 'a']));
    const one = worker('one', { hashes });
    await one.install();
    await one.message({ type: 'LATER' });
    const two = worker('two', { stores: one.stores, hashes: { ...hashes, 'js/main.js': 'b', 'assets/tabiya/happy.webp': 'b' } });
    two.net.body = 'v2';
    await two.install();
    const asked = new Set(two.net.asked);
    for (const f of ['js/main.js', 'assets/tabiya/happy.webp']) assert.ok(asked.has(f), f);
    for (const f of ['', 'index.html', 'js/board.js', 'css/style.css', 'assets/tabiya/happy-s.webp', ENGINE]) assert.ok(!asked.has(f), f || './');
    assert.match(await two.get('js/main.js'), /^v2:/);
    assert.match(await two.get('js/board.js'), /^v1:/);
    two.net.online = false;
    assert.match(await two.get(ENGINE), /^v1:/);
  });
  test('without hashes, scripts and faces are downloaded again but Stockfish, fonts and pieces are not', async () => {
    const one = worker('one');
    await one.install();
    await one.message({ type: 'LATER' });
    const two = worker('two', { stores: one.stores });
    await two.install();
    assert.ok(two.net.asked.includes('js/main.js') && two.net.asked.includes('assets/tabiya/happy-s.webp'));
    assert.deepEqual(two.net.asked.filter((p) => /stockfish|fonts|pieces/.test(p)), []);
  });
});

describe('pages ask for their scripts up front', () => {
  // A module that is not on the list is only found once the one that imports it has arrived: one more round trip.
  const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  const graph = (path, seen = new Set()) => {
    if (seen.has(path)) return seen;
    seen.add(path);
    for (const m of read(path).matchAll(/^(?:import|export)\b[^'"();]*['"](\.[^'"]+)['"]/gm)) graph(new URL(m[1], `http://x/${path}`).pathname.slice(1), seen);
    return seen;
  };
  for (const [page, entry] of [['play.html', ['js/a11y.js', 'js/main.js']], ['learn.html', ['js/learn.js']]]) {
    test(page, () => {
      const listed = [...read(page).matchAll(/rel="modulepreload" href="([^"]+)"/g)].map((m) => m[1]).sort();
      assert.deepEqual(listed, [...new Set(entry.flatMap((e) => [...graph(e)]))].sort());
    });
  }
});

describe('local development', () => {
  test('edited files show up at once, and the cache still covers offline', async () => {
    const w = worker('dev');
    await w.install();
    w.net.body = 'v2';
    assert.match(await w.get('js/main.js'), /^v2:/);
    assert.match(await w.get('', 'navigate'), /^v2:/);
    w.net.online = false;
    assert.match(await w.get('js/main.js'), /^v2:/);
    assert.match(await w.get('', 'navigate'), /^v2:/);
  });
});
