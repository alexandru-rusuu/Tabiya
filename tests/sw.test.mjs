// The service worker, run in a sandbox with fake caches and a fake network.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const SRC = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const SCOPE = 'https://example.test/Tabiya/';

function worker(version) {
  const handlers = {};
  const stores = new Map();
  const net = { online: true, body: 'v1' };
  const keyOf = (r) => (typeof r === 'string' ? r : r.url);
  const response = (text) => ({ ok: true, status: 200, type: 'basic', text, clone: () => response(text) });
  const caches = {
    keys: async () => [...stores.keys()],
    delete: async (n) => stores.delete(n),
    open: async (n) => {
      if (!stores.has(n)) stores.set(n, new Map());
      const m = stores.get(n);
      return { match: async (r) => m.get(keyOf(r)), put: async (r, res) => void m.set(keyOf(r), res) };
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
    return response(`${net.body}:${keyOf(r)}`);
  };
  vm.runInNewContext(SRC.replace("const VERSION = 'dev'", `const VERSION = '${version}'`), {
    self, caches, fetch, URL, setTimeout, Response: { error: () => ({ error: true }) },
  });
  return {
    net,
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
