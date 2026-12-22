// The rating estimate: more given away means a lower number, and it never sounds surer than it is.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decisions, rateGame, level, MIN_MOVES } from '../js/estimate.js';

const MOVES = 'a4 a5 h4 h5 Na3 Na6 Nh3 Nh6 Rb1 Rb8 Rg1 Rg8 Ra1 Ra8 Rh1 Rh8 Rb1 Rb8 Rg1 Rg8 Ra1 Ra8 Rh1 Rh8 Nb5 Nb4 Nf4 Nf5 Nh3 Nh6 Na3 Na6'.split(' ');
/** White loses `drop` centipawns with each move, and black gives them back. */
const game = (drop, extra = {}) => ({ moves: MOVES.join(' '), ev: MOVES.map((_, i) => ({ cp: i % 2 ? 0 : -drop })), userColor: 'w', ...extra });

test('worse moves, lower rating', () => {
  const r = [5, 40, 90, 200].map((d) => rateGame(game(d)).rating);
  assert.deepEqual([...r].sort((a, b) => b - a), r);
  assert.ok(new Set(r).size === 4);
});

test('the range contains the estimate, and narrows with more games', () => {
  const one = level([game(60)]);
  const many = level(Array.from({ length: 15 }, () => game(60)));
  assert.ok(one.lo < one.rating && one.rating < one.hi);
  assert.ok(one.hi - one.lo > 600, 'one game says little');
  assert.ok(many.hi - many.lo < (one.hi - one.lo) / 1.5);
  assert.equal(many.games, 15);
});

test('too short a game gets no number', () => {
  const g = game(50);
  const n = MIN_MOVES * 2 - 4;
  assert.equal(rateGame({ ...g, moves: MOVES.slice(0, n).join(' '), ev: g.ev.slice(0, n) }), null);
  assert.equal(rateGame({ moves: '', ev: [], userColor: 'w' }), null);
  assert.equal(level([]), null);
});

test('the worst move is named, and without it the rating is higher', () => {
  const g = game(10);
  g.ev[20] = { cp: -700 };
  g.ev[21] = { cp: 0 };
  const r = rateGame(g);
  assert.equal(r.worst.ply, 20);
  assert.ok(r.worst.without > r.rating);
});

test('a mistake you took back counts, a move after a hint does not', () => {
  assert.ok(rateGame(game(5, { retried: [{ ply: 14, loss: 45 }] })).rating < rateGame(game(5)).rating);
  assert.ok(!decisions(game(5, { helped: [14] })).some((d) => d.ply === 14));
});

test('a game restarted from the middle: only your own moves, and not part of your level', () => {
  assert.ok(decisions(game(50, { from: 10 })).every((d) => d.ply >= 10));
  assert.equal(level([game(50, { from: 10 })]), null);
});

test('a weak spot is only named when there are enough moves to see it', () => {
  const l = level([game(150)]);
  for (const s of l.skills) if (s.n < 12) assert.equal(s.verdict, 'few');
  const bad = level(Array.from({ length: 12 }, () => game(400)));
  if (bad.focus) assert.equal(bad.skills.find((s) => s.key === bad.focus.key).verdict, 'worse');
});
