// Opening book (js/openings.js).
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../vendor/chess.js';
import { BOOK as LINES, bookLookup } from '../js/openings.js';

const plain = (san) => san.replace(/[+#?!]/g, '');
const BOOK = LINES.map(([name, moves, from]) => ({ name, moves: moves.split(' '), from }));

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
    [['e4', 'c5', 'd4'], 'Sicilian Defence'],
    [['e4', 'c5', 'd4', 'cxd4', 'c3'], 'Sicilian Defence: Smith-Morra Gambit'],
    [['e4', 'c6', 'Nc3'], 'Caro-Kann Defence'],
    [['e4', 'c6', 'Nc3', 'd5', 'Nf3'], 'Caro-Kann Defence: Two Knights'],
    [['d4', 'Nf6', 'c4', 'c5'], 'Benoni Defence'],
    [['d4', 'Nf6', 'c4', 'c5', 'd5', 'e6'], 'Modern Benoni'],
    [['d4', 'd5', 'Nf3'], "Queen's Pawn Game"],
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

  test('another move order is the same opening', () => {
    for (const [a, b, name] of [
      ['c4 e6 Nc3 d5 d4', 'd4 d5 c4 e6 Nc3', "Queen's Gambit Declined"],
      ['Nf3 d5 d4 Nf6 c4', 'd4 Nf6 Nf3 d5 c4', "Queen's Gambit"],
      ['c4 Nf6 d4 g6 Nc3 Bg7', 'd4 Nf6 c4 g6 Nc3 Bg7', "King's Indian Defence"],
      ['d4 e6 e4 d5', 'e4 e6 d4 d5', 'French Defence'],
      ['Nf3 c5 e4', 'e4 c5 Nf3', 'Sicilian Defence'],
      ['e4 Nc6 Nf3 e5 Bc4 Bc5', 'e4 e5 Bc4 Bc5 Nf3 Nc6', 'Italian Game'],
      ['f4 e5 e4', 'e4 e5 f4', "King's Gambit"],
    ]) assert.deepEqual([bookLookup(a.split(' ')), bookLookup(b.split(' '))], [name, name], a);
  });
});

describe('bookLookup: out of book', () => {
  test('empty game', () => assert.equal(bookLookup([]), null));
  test('a mistake is never a book move, but the opening still gets its name', () => {
    for (const [line, name] of [
      ['d4 e5 dxe5', 'Englund Gambit'],
      ['e4 e5 Nf3 f6 Nxe5', 'Damiano Defence'],
      ['g4 d5', 'Grob Opening'],
      ['e4 e5 Nf3 Nc6 Bc4 Nd4 Nxd4', 'Blackburne Shilling Gambit'],
      ['e4 e5 Nf3 Nf6 Nxe5 Nc6 Nxc6', 'Petrov Defence: Stafford Gambit'],
    ]) {
      const sans = line.split(' ');
      assert.equal(bookLookup(sans.slice(0, -1)), null, line);
      assert.equal(bookLookup(sans), name);
    }
  });
  test('leaving the book', () => assert.equal(bookLookup(['e4', 'e5', 'Ke2']), null));
  test('past the end of every line', () => {
    const longest = BOOK.reduce((a, b) => (b.moves.length > a.moves.length ? b : a));
    assert.equal(bookLookup([...longest.moves, 'a6', 'a3']), null);
  });
});

describe('book data', () => {
  test('the table is there', () => assert.ok(BOOK.length >= 400, `parsed ${BOOK.length} lines`));

  test('every line is legal chess, written the way the board writes it', () => {
    for (const l of BOOK) {
      const c = new Chess();
      for (const san of l.moves) {
        let m;
        assert.doesNotThrow(() => { m = c.move(plain(san)); }, `${l.name}: illegal ${san} in "${l.moves.join(' ')}"`);
        assert.equal(m.san, san.replace('?', ''));
      }
    }
  });

  test('"from" is within the line', () => {
    for (const l of BOOK) assert.ok(l.from >= 1 && l.from <= l.moves.length, `${l.name}: from=${l.from}`);
  });

  test('no line twice', () => assert.equal(new Set(BOOK.map((l) => l.moves.join(' '))).size, BOOK.length));

  test('moves in any order lead to one and the same position', () => {
    const side = (sans, k) => sans.filter((_, i) => i % 2 === k).sort().join(' ');
    const seen = new Map();
    for (const l of BOOK) {
      const c = new Chess();
      l.moves.forEach((san, i) => {
        c.move(plain(san));
        const sans = l.moves.slice(0, i + 1).map(plain);
        const key = `${side(sans, 0)}/${side(sans, 1)}`;
        const at = c.fen().split(' ').slice(0, 3).join(' ');
        assert.equal(seen.get(key) ?? at, at, l.moves.join(' '));
        seen.set(key, at);
      });
    }
  });

  test('every named line shows its own name when it begins', () => {
    for (const name of new Set(BOOK.map((l) => l.name))) {
      assert.ok(BOOK.some((l) => l.name === name && l.moves.some((_, i) => bookLookup(l.moves.slice(0, i + 1)) === name)), name);
    }
  });

  test('nowhere in a line does the book go silent, except on a move marked as a mistake', () => {
    for (const l of BOOK) l.moves.forEach((san, i) => assert.equal(bookLookup(l.moves.slice(0, i + 1)) === null, san.includes('?'), `${san} in ${l.moves.join(' ')}`));
  });
});
