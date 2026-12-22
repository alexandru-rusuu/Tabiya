// Position helpers (js/chesslib.js): material along a line, net pieces, pins/skewers, pawns, files.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../vendor/chess.js';
import {
  materialOutcome, netPieces, hangingLoss, linePressure, pawnInfo, fileState, isOutpost, phase,
  backRankWeak, uciToSan, uciToObj, moveToUci, flipTurn, material, findKing, isLight,
} from '../js/chesslib.js';

describe('materialOutcome', () => {
  test('equal trade nets zero', () => {
    const r = materialOutcome('4k3/8/4p3/3n4/8/4N3/8/4K3 w - - 0 1', ['e3d5', 'e6d5'], 'w');
    assert.equal(r.net, 0);
    assert.deepEqual(r.gained, ['n']);
    assert.deepEqual(r.lost, ['n']);
    assert.equal(r.plies, 2);
  });

  test('winning a free rook, from black\'s point of view too', () => {
    const fen = '4k3/8/8/3r4/8/4N3/8/4K3 w - - 0 1';
    const w = materialOutcome(fen, ['e3d5', 'e8d7'], 'w');
    assert.equal(w.net, 5);
    assert.deepEqual(w.gained, ['r']);
    const b = materialOutcome(fen, ['e3d5', 'e8d7'], 'b');
    assert.equal(b.net, -5);
    assert.deepEqual(b.lost, ['r']);
  });

  test('a line that ends on a capture that can be taken back is cut before it', () => {
    // 1.Kf1 Kf8 2.Nxd5 and e6xd5 is possible: the rook is not a sure gain.
    const r = materialOutcome('4k3/8/4p3/3r4/8/4N3/8/4K3 w - - 0 1', ['e1f1', 'e8f8', 'e3d5'], 'w');
    assert.equal(r.net, 0);
    assert.deepEqual(r.gained, []);
    assert.ok(r.plies < 3);
  });

  test('a capture at the end of the line that cannot be taken back counts', () => {
    const r = materialOutcome('4k3/8/8/3r4/8/4N3/8/4K3 w - - 0 1', ['e1f1', 'e8f8', 'e3d5'], 'w');
    assert.equal(r.net, 5);
    assert.equal(r.plies, 3);
    assert.equal(r.moves.length, 3);
  });

  test('promotion counts as +8 and sets promoted', () => {
    const r = materialOutcome('8/4P3/8/8/8/8/8/k3K3 w - - 0 1', ['e7e8q'], 'w');
    assert.equal(r.net, 8);
    assert.equal(r.promoted, true);
  });

  test('maxPlies limits the line and illegal moves stop it', () => {
    const fen = '4k3/8/8/3r4/8/4N3/8/4K3 w - - 0 1';
    assert.equal(materialOutcome(fen, ['e3d5', 'e8d7', 'd5f4'], 'w', 1).moves.length, 1);
    assert.equal(materialOutcome(fen, ['e3d5', 'a1a2'], 'w').moves.length, 1);
    assert.equal(materialOutcome(fen, [], 'w').net, 0);
  });
});

describe('netPieces', () => {
  test('cancels equal trades', () => {
    assert.deepEqual(netPieces(['q', 'n'], ['n', 'p']), { gained: ['q'], lost: ['p'] });
  });
  test('handles duplicates one by one', () => {
    assert.deepEqual(netPieces(['p', 'p'], ['p']), { gained: ['p'], lost: [] });
    assert.deepEqual(netPieces(['p'], ['p', 'p', 'r']), { gained: [], lost: ['p', 'r'] });
  });
  test('does not mutate its inputs', () => {
    const g = ['r'];
    const l = ['r'];
    netPieces(g, l);
    assert.deepEqual(g, ['r']);
    assert.deepEqual(l, ['r']);
  });
});

describe('hangingLoss', () => {
  test('undefended piece loses its full value', () => {
    assert.equal(hangingLoss(new Chess('4k3/8/8/3r4/8/4N3/8/4K3 b - - 0 1'), 'd5'), 5);
  });
  test('defended piece attacked by a cheaper piece loses the difference', () => {
    assert.equal(hangingLoss(new Chess('4k3/8/4p3/3r4/8/4N3/8/4K3 b - - 0 1'), 'd5'), 2);
  });
  test('defended piece attacked by a more valuable piece is safe', () => {
    assert.equal(hangingLoss(new Chess('4k3/8/4p3/3n4/8/8/8/3QK3 b - - 0 1'), 'd5'), 0);
  });
  test('empty squares and kings are never hanging', () => {
    const c = new Chess();
    assert.equal(hangingLoss(c, 'e4'), 0);
    assert.equal(hangingLoss(c, 'e1'), 0);
  });
});

describe('linePressure', () => {
  test('absolute pin', () => {
    const lp = linePressure(new Chess('4k3/8/2n5/1B6/8/8/8/4K3 b - - 0 1'), 'w');
    assert.equal(lp.length, 1);
    assert.equal(lp[0].kind, 'pin');
    assert.equal(lp[0].absolute, true);
  });
  test('a king in front of a queen is a skewer, not a (dropped) pin', () => {
    const lp = linePressure(new Chess('8/8/8/1q3k1R/8/8/8/K7 b - - 0 1'), 'w');
    assert.equal(lp.length, 1);
    assert.equal(lp[0].kind, 'skewer');
    assert.equal(lp[0].front.type, 'k');
    assert.equal(lp[0].back.type, 'q');
  });
  test('a king in front of a pawn is nothing', () => {
    assert.equal(linePressure(new Chess('8/8/8/1p3k1R/8/8/8/K7 b - - 0 1'), 'w').length, 0);
  });
  test('queen in front of a rook is a skewer', () => {
    const lp = linePressure(new Chess('4k3/8/8/1r2q2R/8/8/8/K7 b - - 0 1'), 'w');
    assert.equal(lp[0].kind, 'skewer');
  });
});

describe('pawns, files, squares', () => {
  test('pawnInfo counts doubled, isolated and passed pawns', () => {
    const c = new Chess('4k3/p7/8/8/4P3/8/4P3/4K3 w - - 0 1');
    const w = pawnInfo(c, 'w');
    assert.equal(w.doubled, 1);
    assert.deepEqual(w.isolated.sort(), ['e2', 'e4']);
    assert.deepEqual(w.passed.sort(), ['e2', 'e4']);
    assert.equal(w.count, 2);
    assert.deepEqual(pawnInfo(c, 'b').passed, ['a7']);
  });
  test('fileState: open, semi-open, closed', () => {
    const c = new Chess('4k3/p7/8/8/8/8/1P6/4K3 w - - 0 1');
    assert.equal(fileState(c, 3, 'w'), 'open');
    assert.equal(fileState(c, 0, 'w'), 'semi');
    assert.equal(fileState(c, 1, 'w'), 'closed');
  });
  test('isOutpost needs pawn support and no enemy pawn able to chase', () => {
    const c = new Chess('4k3/pp3ppp/8/8/4P3/8/PP3PPP/4K3 w - - 0 1');
    assert.equal(isOutpost(c, 'd5', 'w'), true);
    assert.equal(isOutpost(c, 'f5', 'w'), false); // g7 pawn can chase it
    assert.equal(isOutpost(c, 'c5', 'w'), false); // not supported
  });
  test('phase', () => {
    assert.equal(phase(new Chess()), 'opening');
    assert.equal(phase(new Chess('4k3/8/8/8/8/8/8/R3K3 w - - 0 30')), 'endgame');
    assert.equal(phase(new Chess('r1bq1rk1/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 0 15')), 'middlegame');
  });
  test('backRankWeak', () => {
    assert.equal(backRankWeak(new Chess('6k1/5ppp/8/8/8/8/5PPP/6K1 w - - 0 20'), 'w'), true);
    assert.equal(backRankWeak(new Chess('6k1/5ppp/8/8/8/7P/5PP1/6K1 w - - 0 20'), 'w'), false);
  });
});

describe('small helpers', () => {
  test('UCI <-> objects <-> SAN', () => {
    assert.deepEqual(uciToObj('e7e8q'), { from: 'e7', to: 'e8', promotion: 'q' });
    assert.equal(moveToUci({ from: 'e2', to: 'e4' }), 'e2e4');
    assert.equal(uciToSan(new Chess().fen(), 'g1f3'), 'Nf3');
    assert.equal(uciToSan(new Chess().fen(), 'e2e5'), 'e2e5'); // illegal -> raw
  });
  test('flipTurn swaps side and clears en passant', () => {
    assert.equal(flipTurn('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2'), '4k3/8/8/3pP3/8/8/8/4K3 b - - 0 2');
  });
  test('material and findKing', () => {
    const c = new Chess();
    assert.equal(material(c, 'w'), 39);
    assert.equal(findKing(c, 'b'), 'e8');
  });
});

describe('square colours', () => {
  test('a1 is dark, the corner by the right hand is light, and queens start on their own colour', () => {
    assert.deepEqual(['a1', 'h1', 'a8', 'h8', 'd1', 'd8'].map(isLight), [false, true, true, false, true, false]);
  });
});
