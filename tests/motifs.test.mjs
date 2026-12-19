// Deterministic tests for the motif engine (js/motifs.js). No Stockfish needed.
// The position table lives in fixtures/motif-cases.mjs.
// Run with TABIYA_DEBUG=1 to print what the engine produced for every case.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeMove } from '../js/motifs.js';
import { CASES, START } from './fixtures/motif-cases.mjs';

const debug = !!process.env.TABIYA_DEBUG;

describe('analyzeMove: motif table', () => {
  for (const c of CASES) {
    test(c.name, () => {
      const r = analyzeMove(c.fen, c.move, c.ctx || {});
      assert.ok(r.m, `move ${c.move} should be legal in ${c.fen}`);
      const types = r.motifs.map((x) => x.t);
      if (debug) console.log(`${c.name}: ${c.move} -> ${JSON.stringify(r.motifs)}`);
      for (const t of c.has) assert.ok(types.includes(t), `expected "${t}" for ${c.move}, got [${types.join(', ')}]`);
      for (const t of c.not || []) assert.ok(!types.includes(t), `did not expect "${t}" for ${c.move}, got [${types.join(', ')}]`);
      const first = c.has[0] && r.motifs.find((x) => x.t === c.has[0]);
      if (c.check) c.check(first);
      if (c.pattern) assert.equal(first.pattern, c.pattern);
      if (c.how) assert.equal(first.how, c.how);
    });
  }

  test('table has at least 40 positions', () => {
    assert.ok(CASES.length >= 40, `only ${CASES.length} cases`);
  });
});

describe('analyzeMove: general behaviour', () => {
  test('illegal move returns null move and no motifs', () => {
    const r = analyzeMove(START, 'e5');
    assert.equal(r.m, null);
    assert.deepEqual(r.motifs, []);
  });

  test('accepts {from,to} objects as well as SAN', () => {
    const a = analyzeMove(START, { from: 'g1', to: 'f3' });
    const b = analyzeMove(START, 'Nf3');
    assert.equal(a.m.san, 'Nf3');
    assert.deepEqual(a.motifs.map((x) => x.t), b.motifs.map((x) => x.t));
  });

  test('motifs are sorted by weight, heaviest first', () => {
    for (const c of CASES) {
      const { motifs } = analyzeMove(c.fen, c.move, c.ctx || {});
      for (let i = 1; i < motifs.length; i++) assert.ok(motifs[i - 1].w >= motifs[i].w, `${c.name}: not sorted`);
    }
  });

  test('every motif has a type and numeric weight', () => {
    for (const c of CASES) {
      for (const x of analyzeMove(c.fen, c.move, c.ctx || {}).motifs) {
        assert.equal(typeof x.t, 'string');
        assert.equal(typeof x.w, 'number');
      }
    }
  });

  test('mate short-circuits: only the mate motif is returned', () => {
    const { motifs } = analyzeMove('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 'Ra8#');
    assert.deepEqual(motifs.map((x) => x.t), ['mate']);
  });
});
