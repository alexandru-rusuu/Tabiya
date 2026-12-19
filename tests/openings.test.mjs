// Opening book (js/openings.js).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Chess } from '../vendor/chess.js';
import { bookLookup } from '../js/openings.js';

// The BOOK table is private, so read it from the source.
const SRC = readFileSync(new URL('../js/openings.js', import.meta.url), 'utf8');
const BOOK = [...SRC.matchAll(/\[\s*(["'])(.*?)\1,\s*'([^']*)',\s*(\d+)\]/g)].map((m) => ({ name: m[2], moves: m[3].split(' '), from: Number(m[4]) }));

describe('bookLookup: named lines', () => {
  const cases = [
    [['e4'], "King's Pawn Opening"],
    [['d4'], "Queen's Pawn Opening"],
    [['e4', 'e5'], 'Open Game'],
    [['e4', 'e5', 'Nf3', 'Nc6', 'Bb5'], 'Ruy Lopez'],
    [['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'], 'Italian Game'],
    [['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3'], 'Italian Game'],
    [['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6', 'd3'], 'Italian Game: Giuoco Pianissimo'],
    [['e4', 'c5'], 'Sicilian Defence'],
    [['e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6'], 'Sicilian Defence: Najdorf'],
    [['e4', 'e6', 'd4', 'd5'], 'French Defence'],
    [['d4', 'd5', 'c4'], "Queen's Gambit"],
    [['d4', 'Nf6', 'c4', 'e6', 'Nc3', 'Bb4'], 'Nimzo-Indian Defence'],
    [['c4'], 'English Opening'],
  ];
  for (const [moves, name] of cases) {
    test(`${moves.join(' ')} -> ${name}`, () => assert.equal(bookLookup(moves), name));
  }

  test('check and annotation marks are ignored', () => {
    const base = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5', 'c3', 'Nf6', 'd4', 'exd4', 'cxd4'];
    assert.equal(bookLookup([...base, 'Bb4+']), 'Italian Game');
    assert.equal(bookLookup([...base, 'Bb4']), 'Italian Game');
    assert.equal(bookLookup(['e4!', 'c5?!']), 'Sicilian Defence');
  });
});

describe('bookLookup: out of book', () => {
  test('empty game', () => assert.equal(bookLookup([]), null));
  test('unknown first move', () => assert.equal(bookLookup(['a3']), null));
  test('leaving the book', () => assert.equal(bookLookup(['e4', 'e5', 'Ke2']), null));
  test('past the end of every line', () => {
    const longest = BOOK.reduce((a, b) => (b.moves.length > a.moves.length ? b : a));
    assert.equal(bookLookup([...longest.moves, 'a6', 'a3']), null);
  });
});

describe('book data', () => {
  test('the table parsed', () => assert.ok(BOOK.length >= 60, `parsed ${BOOK.length} lines`));

  test('every line is legal chess', () => {
    for (const l of BOOK) {
      const c = new Chess();
      for (const san of l.moves) {
        assert.doesNotThrow(() => c.move(san), `${l.name}: illegal ${san} in "${l.moves.join(' ')}"`);
      }
    }
  });

  test('"from" is within the line', () => {
    for (const l of BOOK) assert.ok(l.from >= 1 && l.from <= l.moves.length, `${l.name}: from=${l.from}`);
  });

  test('playing a whole line gives its own name (or a deeper line that extends it)', () => {
    for (const l of BOOK) {
      const got = bookLookup(l.moves);
      if (got === l.name) continue;
      const deeper = BOOK.some((o) => o.name === got && o.from > l.from && l.moves.every((m, i) => o.moves[i] === m));
      assert.ok(deeper, `"${l.moves.join(' ')}" should be "${l.name}", got "${got}"`);
    }
  });
});
