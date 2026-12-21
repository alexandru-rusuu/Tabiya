// Game history and puzzles from mistakes, with an in-memory storage.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildRecord, toMistake, saveRecord, loadHistory, puzzleList, dueCount, pickNext, markPuzzle, loadPuzzleState, HISTORY_KEY } from '../js/history.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const memory = (limit = Infinity) => {
  const m = new Map();
  return {
    getItem: (k) => m.get(k) ?? null,
    removeItem: (k) => m.delete(k),
    setItem(k, v) {
      if (v.length > limit) throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
      m.set(k, v);
    },
  };
};
const bad = (over = {}) => ({ by: 'user', cls: 'blunder', san: 'f3', uci: 'f2f3', fenBefore: START, loss: 22.22, pre: { lines: [{ move: 'e2e4', pv: ['e2e4', 'e7e5'] }] }, ...over });
const record = (id, over = {}) => buildRecord({ id, rating: 1200, userColor: 'w', result: 'lose', reason: 'Checkmate', opening: null, pgn: '', history: [bad()], acc: 50, counts: { blunder: 1 }, date: 1, ...over });

describe('mistakes', () => {
  test('a blunder becomes a puzzle with the best move', () => {
    const m = toMistake(bad(), 0);
    assert.equal(m.bestSan, 'e4');
    assert.equal(m.loss, 22.2);
  });
  test('good moves, small slips and Tabiya\'s moves do not', () => {
    for (const over of [{ cls: 'best' }, { cls: 'inaccuracy' }, { by: 'coach' }, { uci: 'e2e4' }, { pre: null }]) assert.equal(toMistake(bad(over), 0), null);
  });
  test('a mistake you took back is still practised', () => {
    const list = puzzleList([record('g', { history: [bad({ cls: 'best', uci: 'e2e4', san: 'e4' })], retried: [toMistake(bad(), 0)] })]);
    assert.equal(list.length, 1);
    assert.equal(list[0].san, 'f3');
  });
  test('the same position makes one puzzle per game', () => {
    assert.equal(puzzleList([record('g', { retried: [toMistake(bad({ san: 'g4', uci: 'g2g4' }), 0)] })]).length, 1);
  });
  test('records from before "retried" existed still load', () => {
    const old = record('g');
    delete old.retried;
    assert.equal(puzzleList([old]).length, 1);
  });
});

describe('storage', () => {
  test('saving the same game again replaces it', () => {
    const s = memory();
    saveRecord(record('a'), s);
    saveRecord(record('a', { result: 'win' }), s);
    assert.deepEqual(loadHistory(s).map((g) => g.result), ['win']);
  });
  test('damaged data is ignored', () => {
    const s = memory();
    s.setItem(HISTORY_KEY, '{not json');
    assert.deepEqual(loadHistory(s), []);
  });
  test('a full storage drops the oldest games', () => {
    const s = memory(JSON.stringify(record('x')).length * 3);
    for (let i = 0; i < 6; i++) saveRecord(record(`g${i}`, { date: i }), s);
    const ids = loadHistory(s).map((g) => g.id);
    assert.ok(ids.length >= 1 && ids.length < 6);
    assert.equal(ids.at(-1), 'g5');
  });
});

describe('spaced repetition', () => {
  test('solved puzzles rest, failed ones come back soon', () => {
    const s = memory();
    const games = [record('g')];
    const id = puzzleList(games)[0].id;
    markPuzzle(id, true, { now: 1000, storage: s });
    let list = puzzleList(games, loadPuzzleState(s));
    assert.equal(dueCount(list, 2000), 0);
    markPuzzle(id, false, { now: 1000, storage: s });
    list = puzzleList(games, loadPuzzleState(s));
    assert.equal(dueCount(list, 1000 + 3 * 60 * 1000), 1);
    assert.equal(pickNext(list).id, id);
  });
});
