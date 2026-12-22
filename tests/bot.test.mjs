// Read my mind asks only about replies a person could see coming, and not all the time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../vendor/chess.js';
import { guessable } from '../js/bot.js';

// Black to move can take the pawn on e4 with the knight.
const FEN = 'rnbqkb1r/pppp1ppp/5n2/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR b KQkq - 0 8';
const line = (move, cp) => ({ move, score: { cp } }); // white's view
const ask = (o) => guessable({ chess: new Chess(FEN), lines: [line('f6e4', -20), line('b8c6', -10)], uci: 'f6e4', ply: 15, ...o });

test('a sound capture is worth a guess', () => assert.equal(ask({}), true));
test('not in the first moves, not twice in a row, not more than five times', () => {
  assert.equal(ask({ ply: 5 }), false);
  assert.equal(ask({ last: 11 }), false);
  assert.equal(ask({ asked: 5 }), false);
});
test('not a plain recapture', () => assert.equal(ask({ prev: { captured: 'p', to: 'e4' } }), false));
test('not a mistake of mine, nor a move I did not think about', () => {
  assert.equal(ask({ lines: [line('b8c6', -200), line('f6e4', 100)] }), false);
  assert.equal(ask({ lines: [line('b8c6', -20)] }), false);
});
test('a quiet move has to stand out, less so after a long silence', () => {
  const quiet = (gap, ply) => ask({ uci: 'b8c6', lines: [line('b8c6', -20), line('f8c5', -20 + gap)], ply });
  assert.equal(quiet(100, 9), true);
  assert.equal(quiet(25, 9), false);
  assert.equal(quiet(25, 21), true);
  assert.equal(quiet(5, 60), false);
});
