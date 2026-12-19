// Slower integration tests: the real Stockfish (npm "stockfish", lite single-threaded build) driven
// through js/engine.js, then classify() + explainUserMove() end to end.
// The browser Worker is replaced by a tiny shim around the Node build of Stockfish.
// Skipped automatically if Stockfish can't be loaded, or with TABIYA_SKIP_ENGINE=1.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Chess } from '../vendor/chess.js';
import { classify, detectSacrifice, moveToUci } from '../js/analysis.js';
import { explainUserMove } from '../js/explain.js';
import { voice } from '../js/tabiya.js';
import { assertCleanText, paragraphs } from './fixtures/text.mjs';

const require = createRequire(import.meta.url);
const DEPTH = 12;

let loadStockfish = null;
let skip = false;
if (process.env.TABIYA_SKIP_ENGINE) skip = 'TABIYA_SKIP_ENGINE is set';
else {
  try {
    loadStockfish = require('stockfish');
    loadStockfish.findEngine('lite-single');
  } catch (e) {
    skip = `stockfish could not be loaded: ${e.message}`;
  }
}

/**
 * Minimal Web Worker stand-in so js/engine.js runs unchanged in Node.
 * The Node build answers synchronously inside processCommand(); a real Worker answers in a later
 * task, so output is delivered with setImmediate (engine.js relies on that ordering).
 */
class StockfishWorker {
  constructor() {
    this.onmessage = null;
    this.onerror = null;
    this.sf = loadStockfish('lite-single', (line) => setImmediate(() => this.onmessage?.({ data: line })));
  }
  postMessage(cmd) {
    this.sf.processCommand(cmd);
  }
  terminate() {
    this.sf.terminate?.();
  }
}

let engine;
before(async () => {
  if (skip) return;
  globalThis.Worker = StockfishWorker;
  const { Engine } = await import('../js/engine.js');
  engine = new Engine('stockfish');
  await engine.init();
}, { timeout: 30000 });
after(() => engine?.worker?.terminate());

const plain = (html) => paragraphs(html).join(' ');

/** Run the same pipeline as main.js#userMove for one move. */
async function coach(fenBefore, san, { book = null } = {}) {
  const c = new Chess(fenBefore);
  const legalCount = c.moves().length;
  const move = c.move(san);
  const fenAfter = c.fen();
  const pre = await engine.analyze(fenBefore, { depth: DEPTH, multipv: 2 });
  let postLine = null;
  let postScore;
  if (c.isCheckmate()) postScore = { mate: move.color === 'w' ? 1 : -1 };
  else if (c.isDraw()) postScore = { cp: 0 };
  else {
    const post = await engine.analyze(fenAfter, { depth: DEPTH });
    postLine = post.lines[0];
    postScore = postLine.score;
  }
  const r = classify({
    color: move.color, uci: moveToUci(move), pre, postScore, isBook: !!book,
    sacrifice: detectSacrifice(fenBefore, san, postLine), prevWin: null, legalCount, isRecapture: false,
  });
  const ex = explainUserMove({
    cls: r.cls, move, fenBefore, fenAfter, pre, postLine, postScore, color: move.color, ctx: {}, bookName: book,
    voice: voice(1500), second: pre.lines[1], threatBefore: null, newThreat: null, repetition: false,
  });
  return { ...r, ...ex, pre, postLine, text: plain(ex.html) };
}

describe('Stockfish integration', { skip, timeout: 60000 }, () => {
  test('start position: a sane, legal best move', async () => {
    const r = await engine.analyze(new Chess().fen(), { depth: DEPTH, multipv: 3 });
    assert.equal(r.lines.length, 3);
    assert.ok(new Chess().moves({ verbose: true }).some((m) => moveToUci(m) === r.bestmove), r.bestmove);
    assert.ok(Math.abs(r.lines[0].score.cp) < 120, JSON.stringify(r.lines[0].score));
  });

  test('scores are from white\'s point of view when black is to move', async () => {
    const r = await engine.analyze('q3k3/8/8/8/8/8/8/4K3 b - - 0 1', { depth: DEPTH });
    const s = r.lines[0].score;
    assert.ok(s.mate !== undefined ? s.mate < 0 : s.cp < -500, JSON.stringify(s));
  });

  test('finds a mate in one', async () => {
    const r = await engine.analyze('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', { depth: DEPTH });
    assert.equal(r.bestmove, 'a1a8');
    assert.deepEqual(r.lines[0].score, { mate: 1 });
  });

  test('end to end: hanging the queen is a blunder and the text says why', async () => {
    const r = await coach('4k3/8/8/5p2/8/8/8/3QK3 w - - 0 1', 'Qg4');
    assert.equal(r.cls, 'blunder');
    assertCleanText(r.html, 'e2e blunder');
    assert.match(r.text, /^Qg4\?\? is a blunder\./);
    assert.match(r.text, /fxg4/);
    assert.match(r.text, /queen/);
    assert.match(r.text, /Lesson:/);
  });

  test('end to end: ignoring the back rank allows mate', async () => {
    const r = await coach('3r2k1/5ppp/8/8/8/8/5PPP/1R4K1 w - - 0 1', 'Rb7');
    assert.equal(r.cls, 'blunder');
    assertCleanText(r.html, 'e2e back rank');
    assert.match(r.text, /This allows mate/);
    assert.match(r.text, /Rd1#/);
  });

  test('end to end: delivering mate is the best move', async () => {
    const r = await coach('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 'Ra8#');
    assert.equal(r.cls, 'best');
    assertCleanText(r.html, 'e2e mate');
    assert.match(r.text, /You deliver checkmate \(back-rank mate\)/);
  });

  test('end to end: missing a knight fork points at the fork', async () => {
    const r = await coach('r3k3/6pp/8/3N4/8/8/6PP/4K3 w - - 0 1', 'Ke2');
    assert.ok(['mistake', 'blunder'].includes(r.cls), r.cls);
    if (process.env.TABIYA_DEBUG) console.log(r.text);
    assertCleanText(r.html, 'e2e missed fork');
    assert.match(r.text, /Better was Nc7\+: you fork/);
    assert.match(r.text, /you would have won a rook/);
  });

  test('end to end: a book move', async () => {
    const r = await coach(new Chess().fen(), 'e4', { book: "King's Pawn Opening" });
    assert.equal(r.cls, 'book');
    assertCleanText(r.html, 'e2e book');
    assert.match(r.text, /^e4 is a book move from the King's Pawn Opening\./);
  });
});
