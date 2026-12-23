// The course: 64 lessons, honest puzzles, and progress that survives a move to another browser.
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../vendor/chess.js';
import { LESSONS, RANKS } from '../js/lessons.js';
import { PUZZLES, THEMES } from '../js/puzzles.js';
import * as course from '../js/course.js';
import * as games from '../js/games.js';

const m = new Map();
globalThis.localStorage = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), key: (i) => [...m.keys()][i], get length() { return m.size; } };
beforeEach(() => m.clear());

describe('lessons', () => {
  test('one per square, a1 to h8', () => {
    assert.equal(LESSONS.length, 64);
    assert.equal(RANKS.length, 8);
    assert.equal(LESSONS[0].sq, 'a1');
    assert.equal(LESSONS[63].sq, 'h8');
  });
  test('every lesson has text, steps and something to keep', () => {
    for (const l of LESSONS) assert.ok(l.title && l.intro && l.keep && l.steps.length, l.sq);
  });
  test('every puzzle theme a lesson asks for has enough puzzles', () => {
    for (const l of LESSONS) for (const s of l.steps) if (s.t === 'theme') assert.ok(PUZZLES.filter((p) => p.themes.includes(s.k)).length >= s.n * 2, `${l.sq} needs ${s.k}`);
  });
  test('questions point at an answer that exists', () => {
    for (const l of LESSONS) for (const s of l.steps) if (s.t === 'ask') assert.ok(s.a[s.i], l.sq);
  });
});

test('the example game on the front page is a real one, and its text is true', async () => {
  globalThis.matchMedia ??= () => ({ matches: false });
  const { OPENING, STEPS } = await import('../js/demo.js');
  const c = new Chess();
  for (const m of [...OPENING, ...STEPS.filter((s) => s.san).map((s) => s.san)]) {
    if (m === 'Ke7') assert.equal(c.moves().length, 1, 'only one square to run to');
    c.move(m);
  }
  assert.ok(c.isCheckmate());
  assert.ok(!c.board().flat().some((p) => p && p.type === 'q' && p.color === 'w'), 'mate without a queen');
});

describe('puzzles', () => {
  test('solutions are legal, end on the solver\'s move, and mates are mates', () => {
    for (const p of PUZZLES) {
      const c = new Chess(p.fen);
      for (const u of p.line) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      assert.equal(p.line.length % 2, 1);
      if (p.mate) assert.ok(c.isCheckmate(), p.fen);
    }
  });
  test('themes say what the first move does', () => {
    for (const p of PUZZLES) {
      const c = new Chess(p.fen);
      const m = c.move({ from: p.line[0].slice(0, 2), to: p.line[0].slice(2, 4), promotion: p.line[0][4] });
      const has = (k) => p.themes.includes(k);
      if (p.mate) assert.ok(has(`mate${p.mate}`) && p.line.length === 2 * p.mate - 1, p.fen);
      if (has('free')) assert.ok('nbrq'.includes(m.captured) && !c.attackers(m.to, c.turn()).length, p.fen);
      if (has('exchange')) assert.ok(m.captured, p.fen);
      if (has('nfork')) assert.equal(m.piece, 'n', p.fen);
      if (has('fork')) assert.notEqual(m.piece, 'n', p.fen);
      if (has('quiet')) assert.ok(!m.captured, p.fen);
    }
  });
  test('no duplicates, and every listed theme is used', () => {
    assert.equal(new Set(PUZZLES.map((p) => p.fen)).size, PUZZLES.length);
    for (const [k] of THEMES) assert.ok(PUZZLES.some((p) => p.themes.includes(k)), k);
  });
});

describe('progress', () => {
  test('the next lesson is the first unfinished square', () => {
    assert.equal(course.nextLesson().sq, 'a1');
    course.finish('a1');
    course.finish('c1');
    assert.equal(course.nextLesson().sq, 'b1');
  });
  test('a full board has no next lesson', () => {
    for (const l of LESSONS) course.finish(l.sq);
    assert.equal(course.nextLesson(), null);
  });
  test('damaged progress starts fresh instead of crashing', () => {
    m.set('tabiya.course.v1', '{oops');
    assert.deepEqual(course.load().done, {});
  });
  test('save to a file and restore it elsewhere', () => {
    course.finish('a1');
    m.set('something.else', '"private"');
    const file = course.backup();
    assert.ok(!file.includes('private'));
    m.clear();
    course.restore(file);
    assert.ok(course.load().done.a1);
  });
  test('refuses files that are not ours and never writes foreign keys', () => {
    assert.throws(() => course.restore('{"hello":1}'));
    course.restore(JSON.stringify({ app: 'tabiya', data: { evil: '1', 'tabiya.course.v1': '{"done":{}}' } }));
    assert.equal(m.has('evil'), false);
  });
  test('everybody gets the same puzzles on the same day', () => {
    const a = course.seeded('2026-12-22');
    const b = course.seeded('2026-12-22');
    assert.deepEqual([a(), a(), a()], [b(), b(), b()]);
    assert.notEqual(course.seeded('2026-12-22')(), course.seeded('2026-12-23')());
  });
});

describe('reasons to come back', () => {
  const on = (...list) => Object.fromEntries(list.map((d) => [`2026-12-${String(d).padStart(2, '0')}`, 1]));
  const now = new Date(2026, 11, 22, 9);
  test('a challenge link gives both players the same positions, easy ones first', () => {
    const a = games.runPuzzles('k3f9a', PUZZLES);
    assert.deepEqual(a, games.runPuzzles('k3f9a', PUZZLES));
    assert.notDeepEqual(a.slice(0, 10), games.runPuzzles('k3f9b', PUZZLES).slice(0, 10));
    assert.equal(new Set(a).size, PUZZLES.length);
    for (let i = 1; i < 52; i++) assert.ok(a[i].level >= a[i - 1].level);
    assert.deepEqual(games.readChallenge('scramble/k3f9a/17'), { seed: 'k3f9a', beat: 17 });
    for (const bad of ['scramble', 'scramble/<b>/3', 'scramble/k3f9a/9999', 'scramble/k3f9a/x']) assert.equal(games.readChallenge(bad), null);
    assert.ok(games.scrambleText('k3f9a', 17).endsWith('learn.html#scramble/k3f9a/17'));
  });
  test('every fifth good move in a row pays, up to ten seconds', () => {
    assert.deepEqual([0, 1, 5, 9, 10, 15, 20, 45].map(games.bonus), [0, 0, 3, 0, 5, 7, 10, 10]);
  });
  test('days in a row: today is not required yet, one day off a week is fine, two are not', () => {
    assert.equal(games.streak({}, now), 0);
    assert.equal(games.streak(on(22), now), 1);
    assert.equal(games.streak(on(20, 21), now), 2);
    assert.equal(games.streak(on(19, 20, 22), now), 3);
    assert.equal(games.streak(on(18, 19, 22), now), 1);
    assert.equal(games.streak(on(16, 18, 20, 21, 22), now), 4);
    assert.equal(games.streak(on(10, 11, 12, 14, 15, 16, 17, 18, 19, 20, 22), now), 11);
  });
  test('the daily result says how it went without giving anything away', () => {
    assert.equal(games.dailyText({ day: '2026-12-22', marks: [true, false, true], secs: 102 }, 5), 'Tabiya, 22 Dec\n🟩🟨🟩 1:42 · 5 days\nhttps://alexandrusu.me/Tabiya/learn.html#daily');
  });
});
