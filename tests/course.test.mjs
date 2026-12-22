// The course: 64 lessons, honest puzzles, and progress that survives a move to another browser.
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../vendor/chess.js';
import { LESSONS, RANKS } from '../js/lessons.js';
import { PUZZLES, THEMES } from '../js/puzzles.js';
import * as course from '../js/course.js';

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

describe('puzzles', () => {
  test('solutions are legal, end on the solver\'s move, and mates are mates', () => {
    for (const p of PUZZLES) {
      const c = new Chess(p.fen);
      for (const u of p.line) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
      assert.equal(p.line.length % 2, 1);
      if (p.mate) assert.ok(c.isCheckmate(), p.fen);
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
