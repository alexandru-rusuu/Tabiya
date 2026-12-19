// Win percentages, classification thresholds, accuracy, score formatting (js/analysis.js).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  whiteWin, moverWin, mateFor, formatScore, accuracyFromLoss, classify, detectSacrifice, CLASS_INFO, CLASS_ORDER, BAD,
} from '../js/analysis.js';

/** The centipawn score that gives white `w`% (inverse of whiteWin). */
const cpForWin = (w) => -Math.log(2 / (w / 50) - 1) / 0.00368208;

const line = (move, score) => ({ move, pv: [move], score });
/** Synthetic classify() input: white to move, best line at `best`% and the played move at `after`%. */
function cls({ best = 50, after, uci = 'a2a3', second = null, ...rest }) {
  const lines = [line('e2e4', { cp: cpForWin(best) })];
  if (second != null) lines.push(line('d2d4', { cp: cpForWin(second) }));
  return classify({
    color: 'w', uci, pre: { lines }, postScore: { cp: cpForWin(after ?? best) },
    isBook: false, sacrifice: false, prevWin: null, legalCount: 20, isRecapture: false, ...rest,
  });
}

describe('whiteWin / moverWin / mateFor', () => {
  test('basic values', () => {
    assert.equal(whiteWin(null), 50);
    assert.equal(whiteWin({ cp: 0 }), 50);
    assert.equal(whiteWin({ mate: 3 }), 100);
    assert.equal(whiteWin({ mate: -2 }), 0);
    assert.equal(whiteWin({ mate: 0 }), 50);
  });
  test('monotone and symmetric', () => {
    let prev = -1;
    for (let cp = -2000; cp <= 2000; cp += 50) {
      const w = whiteWin({ cp });
      assert.ok(w > prev);
      assert.ok(Math.abs(w + whiteWin({ cp: -cp }) - 100) < 1e-9);
      prev = w;
    }
  });
  test('cpForWin is the inverse used by these tests', () => {
    for (const w of [5, 30, 50, 62, 90]) assert.ok(Math.abs(whiteWin({ cp: cpForWin(w) }) - w) < 1e-9);
  });
  test('moverWin flips for black', () => {
    assert.ok(Math.abs(moverWin('b', { cp: 200 }) - (100 - whiteWin({ cp: 200 }))) < 1e-9);
  });
  test('mateFor', () => {
    assert.equal(mateFor('w', { mate: 3 }), 3);
    assert.equal(mateFor('b', { mate: 3 }), 0);
    assert.equal(mateFor('b', { mate: -2 }), 2);
    assert.equal(mateFor('w', { cp: 500 }), 0);
    assert.equal(mateFor('w', null), 0);
  });
});

describe('formatScore', () => {
  test('centipawns', () => {
    assert.equal(formatScore({ cp: 130 }), '+1.3');
    assert.equal(formatScore({ cp: 130 }, 'b'), '-1.3');
    assert.equal(formatScore({ cp: 0 }), '+0.0');
    assert.equal(formatScore({ cp: -45 }), '-0.5');
  });
  test('mates', () => {
    assert.equal(formatScore({ mate: 3 }), 'M3');
    assert.equal(formatScore({ mate: 3 }, 'b'), '-M3');
    assert.equal(formatScore({ mate: -1 }, 'b'), 'M1');
  });
  test('no score', () => {
    assert.equal(formatScore(null), '');
    assert.equal(formatScore(undefined, 'b'), '');
  });
});

describe('accuracyFromLoss', () => {
  test('zero loss is ~100, big loss is 0', () => {
    assert.ok(accuracyFromLoss(0) > 99.99 && accuracyFromLoss(0) <= 100);
    assert.equal(accuracyFromLoss(1000), 0);
  });
  test('monotone decreasing and clamped', () => {
    let prev = Infinity;
    for (let l = 0; l <= 100; l += 2.5) {
      const a = accuracyFromLoss(l);
      assert.ok(a <= prev && a >= 0 && a <= 100);
      prev = a;
    }
    assert.ok(accuracyFromLoss(-50) <= 100);
  });
  test('reference values', () => {
    assert.ok(Math.abs(accuracyFromLoss(10) - 63.8) < 0.5);
    assert.ok(Math.abs(accuracyFromLoss(20) - 39.7) < 0.5);
  });
});

describe('classify thresholds', () => {
  test('the best move is "best"', () => assert.equal(cls({ uci: 'e2e4', after: 50 }).cls, 'best'));
  test('book overrides everything', () => assert.equal(cls({ after: 10, isBook: true }).cls, 'book'));
  for (const [loss, want] of [[0.5, 'excellent'], [1.9, 'excellent'], [2.1, 'good'], [4.9, 'good'], [5.1, 'inaccuracy'],
    [9.9, 'inaccuracy'], [10.1, 'mistake'], [19.9, 'mistake'], [20.1, 'blunder'], [45, 'blunder']]) {
    test(`loss ${loss} -> ${want}`, () => {
      const r = cls({ best: 50, after: 50 - loss });
      assert.equal(r.cls, want);
      assert.ok(Math.abs(r.loss - loss) < 1e-6);
    });
  }
  test('a better-than-best score never gives negative loss', () => {
    const r = cls({ best: 50, after: 60 });
    assert.equal(r.loss, 0);
    assert.equal(r.cls, 'excellent');
  });
  test('great: the only good move', () => {
    assert.equal(cls({ uci: 'e2e4', best: 70, second: 40, after: 70 }).cls, 'great');
    assert.equal(cls({ uci: 'e2e4', best: 70, second: 60, after: 70 }).cls, 'best'); // gap too small
    assert.equal(cls({ uci: 'e2e4', best: 70, second: 40, after: 70, legalCount: 1 }).cls, 'best');
    assert.equal(cls({ uci: 'e2e4', best: 70, second: 40, after: 70, isRecapture: true }).cls, 'best');
  });
  test('brilliant: a sound sacrifice', () => {
    assert.equal(cls({ uci: 'e2e4', best: 70, after: 70, sacrifice: true }).cls, 'brilliant');
    assert.equal(cls({ best: 70, after: 69, sacrifice: true }).cls, 'brilliant'); // loss < 2
    assert.equal(cls({ uci: 'e2e4', best: 40, after: 40, sacrifice: true }).cls, 'best'); // ends up worse than equal
    assert.equal(cls({ uci: 'e2e4', best: 98, after: 98, sacrifice: true }).cls, 'best'); // already totally winning
  });
  test('miss: an opponent mistake not punished', () => {
    assert.equal(cls({ best: 80, after: 60, prevWin: 55 }).cls, 'miss');
    assert.equal(cls({ best: 80, after: 60, prevWin: null }).cls, 'blunder');
    assert.equal(cls({ best: 80, after: 40, prevWin: 55 }).cls, 'blunder'); // fell far below where we were
  });
  test('two mates: loss capped at 1', () => {
    const r = classify({
      color: 'w', uci: 'a2a3', pre: { lines: [line('e2e4', { mate: 2 })] }, postScore: { mate: 5 },
      isBook: false, sacrifice: false, prevWin: null, legalCount: 20, isRecapture: false,
    });
    assert.ok(r.loss <= 1);
    assert.equal(r.cls, 'excellent');
  });
  test('black: scores are from white\'s point of view', () => {
    const r = classify({
      color: 'b', uci: 'a7a6', pre: { lines: [line('e7e5', { cp: 0 })] }, postScore: { cp: cpForWin(80) },
      isBook: false, sacrifice: false, prevWin: null, legalCount: 20, isRecapture: false,
    });
    assert.equal(r.cls, 'blunder');
    assert.ok(Math.abs(r.loss - 30) < 1e-6);
  });
});

describe('detectSacrifice', () => {
  test('leaving a rook en prise for nothing is a sacrifice', () => {
    assert.equal(detectSacrifice('4k3/8/8/5p2/8/8/8/3QK3 w - - 0 1', 'Qg4', null), true);
  });
  test('a quiet developing move is not', () => {
    assert.equal(detectSacrifice('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'Nf3', null), false);
  });
  test('illegal move is not', () => {
    assert.equal(detectSacrifice('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'Ke2', null), false);
  });
});

describe('class metadata', () => {
  test('every class has label, icon, color and an order', () => {
    for (const k of CLASS_ORDER) {
      assert.ok(CLASS_INFO[k], k);
      assert.ok(CLASS_INFO[k].label && CLASS_INFO[k].icon && /^#[0-9a-f]{6}$/i.test(CLASS_INFO[k].color), k);
    }
    assert.equal(Object.keys(CLASS_INFO).length, CLASS_ORDER.length);
    for (const k of BAD) assert.ok(CLASS_ORDER.includes(k));
  });
});
