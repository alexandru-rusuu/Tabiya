// The motif table shared by motifs.test.mjs and explain.test.mjs.
// Each case: a position (FEN), a move (SAN), optional ctx, the motif types that must be
// present (`has`) and, optionally, types that must NOT be present (`not`) plus field checks
// on the first `has` motif (`check`, `pattern`, `how`).
import assert from 'node:assert/strict';

export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4_E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
const ITALIAN_CASTLED = 'r1bq1rk1/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 0 7';

export const CASES = [
  // ---------------------------------------------------------------- forks
  { name: 'knight fork with check (king + rook)', fen: 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', move: 'Nc7+', has: ['fork', 'check'],
    check: (f) => assert.ok(f.targets.some((t) => t.piece === 'k') && f.targets.some((t) => t.piece === 'r')) },
  { name: 'knight fork queen + rook', fen: '3q1r2/8/8/8/3N4/8/8/K6k w - - 0 1', move: 'Ne6', has: ['fork'],
    check: (f) => assert.deepEqual(f.targets.map((t) => t.piece).sort(), ['q', 'r']) },
  { name: 'pawn fork knight + bishop', fen: '4k3/8/2n1b3/8/3P4/8/8/4K3 w - - 0 1', move: 'd5', has: ['fork'],
    check: (f) => assert.deepEqual(f.targets.map((t) => t.piece).sort(), ['b', 'n']) },
  { name: 'single attack is not a fork', fen: '4k3/8/8/3r4/8/8/8/2N1K3 w - - 0 1', move: 'Nb3', has: [], not: ['fork'] },

  // ---------------------------------------------------------------- pins / skewers
  { name: 'absolute pin (bishop pins knight to king)', fen: '4k3/8/2n5/8/8/8/8/4KB2 w - - 0 1', move: 'Bb5', has: ['pin'], not: ['hitPinned'],
    check: (p) => { assert.equal(p.absolute, true); assert.equal(p.pinned, 'n'); assert.equal(p.pinnedSq, 'c6'); } },
  { name: 'relative pin (rook pins knight to queen)', fen: '3qk3/8/8/3n4/8/8/8/R3K3 w - - 0 1', move: 'Rd1', has: ['pin'],
    check: (p) => { assert.equal(p.absolute, false); assert.equal(p.pinned, 'n'); assert.equal(p.behind, 'q'); } },
  { name: 'skewer with check (king in front of queen)', fen: '8/8/8/1q3k2/8/8/8/K6R w - - 0 1', move: 'Rh5+', has: ['skewer', 'check'],
    check: (s) => { assert.equal(s.front, 'k'); assert.equal(s.back, 'q'); } },
  { name: 'attacking a pinned piece', fen: '4k3/8/2n5/1B6/3P4/8/8/4K3 w - - 0 1', move: 'd5', has: ['hitPinned'],
    check: (h) => assert.equal(h.sq, 'c6') },
  { name: 'walking into a relative pin', fen: '7k/8/8/8/1b6/8/8/1N2Q2K w - - 0 1', move: 'Nd2', has: ['getPinned'], not: ['discoveredCheck', 'check'],
    check: (g) => { assert.equal(g.neg, true); assert.equal(g.pinned, 'n'); assert.equal(g.behind, 'q'); assert.equal(g.absolute, false); } },
  { name: 'walking into a skewer (queen in front of rook)', fen: 'b3k3/8/8/8/8/8/6R1/2Q1K3 w - - 0 1', move: 'Qc6+', has: ['getSkewered', 'hangs'] },

  // ---------------------------------------------------------------- discovered / double check
  { name: 'discovered check', fen: '4k3/8/8/8/8/4N3/8/4RK2 w - - 0 1', move: 'Nd5', has: ['discoveredCheck'], not: ['doubleCheck', 'check'],
    check: (d) => assert.equal(d.piece, 'r') },
  { name: 'double check', fen: '4k3/8/8/8/4N3/8/8/4RK2 w - - 0 1', move: 'Nd6+', has: ['doubleCheck'], not: ['discoveredCheck'] },
  { name: 'discovered attack on the queen', fen: '3k4/8/5q2/8/3N4/8/1B6/4K3 w - - 0 1', move: 'Nb5', has: ['discovered'],
    check: (d) => { assert.equal(d.piece, 'b'); assert.equal(d.target, 'q'); } },

  // ---------------------------------------------------------------- material
  { name: 'hanging the queen', fen: '4k3/8/8/5p2/8/8/8/3QK3 w - - 0 1', move: 'Qg4', has: ['hangs'],
    check: (h) => { assert.equal(h.piece, 'q'); assert.equal(h.sq, 'g4'); assert.equal(h.neg, true); } },
  { name: 'moving a defender leaves a piece hanging', fen: '3rk3/8/8/8/3N4/8/8/3RK3 w - - 0 1', move: 'Ra1', has: ['leaves'],
    check: (l) => { assert.equal(l.piece, 'n'); assert.equal(l.sq, 'd4'); } },
  { name: 'removing the defender', fen: '6k1/8/2n5/1B2b3/8/8/8/4RK2 w - - 0 1', move: 'Bxc6', has: ['removeDefender', 'capture'],
    check: (r) => { assert.equal(r.piece, 'b'); assert.equal(r.sq, 'e5'); } },
  { name: 'equal trade', fen: '4k3/8/4p3/3n4/8/4N3/8/4K3 w - - 0 1', move: 'Nxd5', has: ['trade'], not: ['hangs'] },
  { name: 'recapture (ctx.lastMove)', fen: '4k3/8/4p3/3n4/8/4N3/8/4K3 w - - 0 1', move: 'Nxd5', ctx: { lastMove: { captured: 'n', to: 'd5' } }, has: ['recapture'], not: ['trade'] },
  { name: 'winning the exchange (knight takes defended rook)', fen: '4k3/8/4p3/3r4/8/4N3/8/4K3 w - - 0 1', move: 'Nxd5', has: ['winExchange'] },
  { name: 'free capture', fen: '4k3/8/8/3r4/8/4N3/8/4K3 w - - 0 1', move: 'Nxd5', has: ['capture'], not: ['hangs', 'trade'],
    check: (c) => { assert.equal(c.piece, 'r'); assert.equal(c.sq, 'd5'); } },
  { name: 'escaping an attack', fen: '4k3/8/8/3p4/4N3/8/8/4K3 w - - 0 1', move: 'Nc3', has: ['escape'] },

  // ---------------------------------------------------------------- king safety / castling
  { name: 'castle kingside', fen: 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1', move: 'O-O', has: ['castle'], not: ['loseCastle'],
    check: (c) => assert.equal(c.side, 'kingside') },
  { name: 'castle queenside', fen: 'r3k2r/pppppppp/8/8/8/8/PPPPPPPP/R3K2R w KQkq - 0 1', move: 'O-O-O', has: ['castle'],
    check: (c) => assert.equal(c.side, 'queenside') },
  { name: 'king walk loses castling rights', fen: AFTER_E4_E5, move: 'Ke2', has: ['loseCastle'] },
  { name: 'luft', fen: '6k1/5ppp/8/8/8/8/5PPP/6K1 w - - 0 20', move: 'h3', has: ['luft'], not: ['weakenKing'] },
  { name: 'weakening the castled king', fen: ITALIAN_CASTLED, move: 'g4', has: ['weakenKing'], not: ['luft'] },
  { name: 'closing the last escape square (back rank)', fen: '3r2k1/5ppp/8/8/8/8/5PP1/5NK1 w - - 0 30', move: 'Nh2', has: ['backRank', 'knightRim'] },
  { name: 'no back-rank warning when there is nothing to mate with', fen: '6k1/5ppp/8/8/8/8/5PP1/5NK1 w - - 0 30', move: 'Nh2', has: ['knightRim'], not: ['backRank'] },
  { name: 'taking the opposition', fen: '8/8/8/4k3/8/3K4/4P3/8 w - - 0 50', move: 'Ke3', has: ['opposition'] },
  { name: 'rook behind your passed pawn', fen: 'r7/5k2/8/P7/8/8/6K1/1R6 w - - 0 45', move: 'Ra1', has: ['rookBehind'] },
  { name: 'trapping a bishop', fen: '4k3/8/8/8/b7/8/1PP5/2K5 w - - 0 1', move: 'b3', has: ['attack'], not: ['trap'] },
  { name: 'trading into opposite-coloured bishops', fen: '4k3/5p2/3nb3/8/5B2/6P1/5P2/4K3 w - - 0 40', move: 'Bxd6', has: ['oppBishops'] },
  { name: 'king activity in the endgame', fen: '4k3/p7/8/8/8/8/P7/4K3 w - - 0 40', move: 'Kd2', has: ['kingActive'] },

  // ---------------------------------------------------------------- opening principles
  { name: 'central pawn', fen: START, move: 'e4', has: ['center'] },
  { name: 'developing a knight', fen: START, move: 'Nf3', has: ['develop'], not: ['knightRim'] },
  { name: 'knight on the rim', fen: START, move: 'Na3', has: ['knightRim', 'develop'] },
  { name: 'fianchetto', fen: 'rnbqkbnr/pppppppp/8/8/8/6P1/PPPPPP1P/RNBQKBNR w KQkq - 0 2', move: 'Bg2', has: ['fianchetto', 'develop'] },
  { name: 'queen out early', fen: AFTER_E4_E5, move: 'Qh5', has: ['queenEarly'] },
  { name: 'same piece twice in the opening', fen: 'rnbqkbnr/pppp1ppp/8/4p3/8/5N2/PPPPPPPP/RNBQKB1R w KQkq - 0 2', move: 'Ng5',
    ctx: { myPrevMoves: [{ from: 'g1', to: 'f3' }] }, has: ['samePieceTwice'] },
  { name: 'same piece twice needs history', fen: 'rnbqkbnr/pppp1ppp/8/4p3/8/5N2/PPPPPPPP/RNBQKB1R w KQkq - 0 2', move: 'Ng5', has: [], not: ['samePieceTwice'] },

  // ---------------------------------------------------------------- pawn structure
  { name: 'doubled and isolated pawns', fen: '4k3/8/8/4p3/3P4/8/4P3/4K3 w - - 0 1', move: 'dxe5', has: ['doubled', 'isolated'] },
  { name: 'creating a passed pawn', fen: '4k3/8/8/2p5/1P6/8/8/4K3 w - - 0 1', move: 'bxc5', has: ['createPassed'] },
  { name: 'pushing a passed pawn', fen: '4k3/8/8/8/3P4/8/8/4K3 w - - 0 1', move: 'd5', has: ['pushPassed'] },
  { name: 'promotion to a queen', fen: '8/4P3/8/8/8/8/8/k3K3 w - - 0 1', move: 'e8=Q', has: ['promote'],
    check: (p) => { assert.equal(p.piece, 'q'); assert.equal(p.under, false); } },
  { name: 'underpromotion to a knight', fen: '8/4P3/8/8/8/8/8/k3K3 w - - 0 1', move: 'e8=N', has: ['promote'],
    check: (p) => { assert.equal(p.piece, 'n'); assert.equal(p.under, true); } },
  { name: 'en passant', fen: '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2', move: 'exd6', has: ['enpassant'], not: ['capture'] },

  // ---------------------------------------------------------------- pieces
  { name: 'knight outpost', fen: '4k3/pp3ppp/8/8/4P3/2N5/PP3PPP/4K3 w - - 0 1', move: 'Nd5', has: ['outpost'],
    check: (o) => assert.equal(o.sq, 'd5') },
  { name: 'rook to the open file', fen: '4k3/ppp2ppp/8/8/8/8/PPP2PPP/R3K3 w - - 0 1', move: 'Rd1', has: ['openFile'],
    check: (o) => assert.equal(o.file, 'd') },
  { name: 'rook to the seventh rank', fen: '4k3/8/8/8/8/8/8/R3K3 w - - 0 1', move: 'Ra7', has: ['seventh'], not: ['openFile'] },
  { name: 'black rook to the second rank', fen: 'r3k3/8/8/8/8/8/8/4K3 b - - 0 1', move: 'Ra2', has: ['seventh'] },

  // ---------------------------------------------------------------- end of game / draws
  { name: 'stalemate', fen: 'k7/8/1K6/8/8/8/8/2Q5 w - - 0 1', move: 'Qc7', has: ['stalemate'] },
  { name: 'repetition comes from ctx', fen: START, move: 'Nf3', ctx: { repetition: true }, has: ['repetition'] },
  { name: 'insufficient material + only move', fen: 'k7/8/8/8/8/8/6r1/7K w - - 0 1', move: 'Kxg2', has: ['insufficient', 'onlyMove'] },
  { name: 'smothered mate', fen: '6rk/6pp/8/6N1/8/8/8/K7 w - - 0 1', move: 'Nf7#', has: ['mate'], pattern: 'smothered mate' },
  { name: 'back-rank mate', fen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', move: 'Ra8#', has: ['mate'], pattern: 'back-rank mate' },
  { name: 'queen mate next to the king', fen: '7k/8/5K2/8/8/8/8/6Q1 w - - 0 1', move: 'Qg7#', has: ['mate'], pattern: 'queen mate next to the king' },
  { name: 'pawn mate', fen: '7k/5K1p/6P1/8/8/8/8/8 w - - 0 1', move: 'g7#', has: ['mate'], pattern: 'pawn mate' },
  { name: 'black delivers back-rank mate', fen: 'r5k1/8/8/8/8/8/5PPP/6K1 b - - 0 1', move: 'Ra1#', has: ['mate'], pattern: 'back-rank mate' },

  // ---------------------------------------------------------------- getting out of check
  { name: 'escape check with the king', fen: '4k3/8/8/8/8/8/8/4R1K1 b - - 0 1', move: 'Kd7', has: ['escapeCheck'], how: 'king' },
  { name: 'escape check by capturing the checker', fen: '4k3/8/8/8/8/2N5/4r3/4K3 w - - 0 1', move: 'Nxe2', has: ['escapeCheck'], how: 'captureChecker' },
  { name: 'escape check by blocking', fen: '4k3/8/8/8/8/8/3B4/r3K3 w - - 0 1', move: 'Bc1', has: ['escapeCheck'], how: 'block' },
];
