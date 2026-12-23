// English text produced by js/explain.js, with synthetic engine output (no Stockfish).
// Run with TABIYA_DEBUG=1 to print every generated text.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../vendor/chess.js';
import {
  explainUserMove, explainCoachMove, threatInfo, hintText, motifsText, describe as describeMove, negativeText,
  joinAnd, listPieces, winLabel, formatLine,
} from '../js/explain.js';
import { analyzeMove } from '../js/motifs.js';
import { voice } from '../js/tabiya.js';
import { CASES, START } from './fixtures/motif-cases.mjs';
import { assertCleanText, paragraphs, sentences } from './fixtures/text.mjs';

const debug = !!process.env.TABIYA_DEBUG;
const show = (label, html) => { if (debug) console.log(`--- ${label}\n${paragraphs(html).join('\n')}`); };
const plain = (html) => paragraphs(html).join(' ');
const VOICES = [voice(500), voice(1500), voice(2500)];

/** Play `san` on `fen` and build the parts of an explainUserMove() input that come from the board. */
function played(fen, san) {
  const c = new Chess(fen);
  const move = c.move(san);
  return { move, fenBefore: fen, fenAfter: c.fen(), color: move.color };
}
const L = (pv, score) => ({ move: pv[0], pv, score });

describe('small text helpers', () => {
  test('joinAnd', () => {
    assert.equal(joinAnd([]), '');
    assert.equal(joinAnd(['a']), 'a');
    assert.equal(joinAnd(['a', 'b']), 'a and b');
    assert.equal(joinAnd(['a', 'b', 'c']), 'a, b and c');
    assert.equal(joinAnd(['a', '', 'a', null]), 'a');
  });
  test('listPieces groups and orders by value', () => {
    assert.equal(listPieces(['p', 'q', 'p']), 'a queen and two pawns');
    assert.equal(listPieces(['n']), 'a knight');
    assert.equal(listPieces(['r', 'b', 'n']), 'a rook, a bishop and a knight');
  });
  test('winLabel bands', () => {
    assert.deepEqual([99, 85, 70, 50, 25, 10, 1].map(winLabel), ['winning', 'much better', 'better', 'roughly equal', 'worse', 'much worse', 'lost']);
  });
  test('formatLine numbers moves for both sides', () => {
    assert.equal(plain(formatLine(START, ['e2e4', 'e7e5', 'g1f3'], 3)), '1. e4 e5 2. Nf3');
    const afterE4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    assert.equal(plain(formatLine(afterE4, ['e7e5', 'g1f3'], 2)), '1… e5 2. Nf3');
    assert.equal(formatLine(START, [], 3), '');
  });
});

describe('motif text for every position in the motif table', () => {
  for (const c of CASES) {
    test(c.name, () => {
      const { motifs } = analyzeMove(c.fen, c.move, c.ctx || {});
      for (const person of ['you', 'me']) {
        for (const neg of [false, true]) {
          const t = motifsText(motifs, person, { neg, max: 5 });
          if (!t) continue;
          assertCleanText(`<p>${t[0].toUpperCase()}${t.slice(1)}.</p>`, `${c.name} / ${person}`);
          // explainUserMove wraps motif text in parentheses (mate/stalemate get their own sentences) ("The idea is clear (...)", "The strongest reply is X (...)")
          if (!motifs.some((x) => ['mate', 'stalemate'].includes(x.t))) assertCleanText(`<p>The idea is clear (${t}), but there is a problem.</p>`, `${c.name} / ${person} / wrapped`);
        }
        const d = describeMove(c.fen, c.move, person, c.ctx || {});
        assert.ok(d.text.length > 0, 'describe() always says something');
        assertCleanText(`<p>${d.text[0].toUpperCase()}${d.text.slice(1)}.</p>`, `${c.name} / describe / ${person}`);
      }
    });
  }
});

describe('explainUserMove', () => {
  test('blunder that hangs the queen names the refutation and the material', () => {
    const p = played('4k3/8/8/5p2/8/8/8/3QK3 w - - 0 1', 'Qg4');
    for (const v of VOICES) {
      const { html, mood } = explainUserMove({
        ...p, cls: 'blunder', ctx: {}, voice: v,
        pre: { lines: [L(['d1d5', 'e8e7'], { cp: 900 })] },
        postLine: L(['f5g4', 'e1e2'], { cp: -900 }), postScore: { cp: -900 },
      });
      show('blunder', html);
      assertCleanText(html, 'blunder');
      const t = plain(html);
      assert.match(t, /^Qg4\?\? is a blunder\./);
      assert.match(t, /fxg4/);
      assert.match(t, /you lose a queen/);
      assert.match(t, /Better was Qd5/);
      assert.match(t, /Lesson:/);
      assert.equal(mood, 'shock');
    }
  });

  test('mistake that allows a back-rank mate', () => {
    const p = played('3r2k1/5ppp/8/8/8/8/5PPP/1R4K1 w - - 0 1', 'Rb7');
    const { html, mood } = explainUserMove({
      ...p, cls: 'blunder', ctx: {}, voice: VOICES[1],
      pre: { lines: [L(['h2h3', 'd8d1', 'g1h2'], { cp: 0 })] },
      postLine: L(['d8d1'], { mate: -1 }), postScore: { mate: -1 },
    });
    show('back-rank', html);
    assertCleanText(html, 'back-rank');
    const t = plain(html);
    assert.match(t, /This allows mate \(back-rank mate\)/);
    assert.match(t, /Rd1#/);
    assert.match(t, /Better was h3: you make luft/);
    assert.match(t, /luft\) prevents back-rank mates/); // the backRank lesson
    assert.equal(mood, 'shock');
  });

  test('book move', () => {
    const p = played(START, 'e4');
    const { html, mood } = explainUserMove({
      ...p, cls: 'book', ctx: {}, voice: VOICES[0], bookName: "King's Pawn Opening",
      pre: { lines: [L(['e2e4', 'e7e5'], { cp: 30 })] }, postLine: L(['e7e5'], { cp: 30 }), postScore: { cp: 30 },
    });
    show('book', html);
    assertCleanText(html, 'book');
    assert.match(plain(html), /^e4 is a book move from the King's Pawn Opening\./);
    assert.match(plain(html), /You take the centre with a pawn/);
    assert.equal(mood, 'neutral');
  });

  test('best move that mates', () => {
    const p = played('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', 'Ra8#');
    const { html, mood } = explainUserMove({
      ...p, cls: 'best', ctx: {}, voice: VOICES[2],
      pre: { lines: [L(['a1a8'], { mate: 1 })] }, postLine: null, postScore: { mate: 1 },
    });
    show('mate', html);
    assertCleanText(html, 'mate');
    assert.match(plain(html), /You deliver checkmate \(back-rank mate\)\./);
    assert.equal(mood, 'happy');
  });

  test('great move: the only one', () => {
    const p = played('r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1', 'Nc7+');
    const { html } = explainUserMove({
      ...p, cls: 'great', ctx: {}, voice: VOICES[1],
      pre: { lines: [L(['d5c7', 'e8d7', 'c7a8'], { cp: 500 }), L(['e1e2', 'a8a2'], { cp: 0 })] },
      second: L(['e1e2', 'a8a2'], { cp: 0 }),
      postLine: L(['e8d7', 'c7a8'], { cp: 500 }), postScore: { cp: 500 },
    });
    show('great', html);
    assertCleanText(html, 'great');
    const t = plain(html);
    assert.match(t, /^Nc7\+! /);
    assert.match(t, /You fork: you attack my king and my rook on a8 at the same time\./);
    assert.match(t, /only good move[:,].*Ke2, for example, would have left you roughly equal, and now you are much better\./);
  });

  test('good move with a lesson about the queen coming out early', () => {
    const p = played('rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2', 'Qh5');
    const { html } = explainUserMove({
      ...p, cls: 'good', ctx: {}, voice: VOICES[0],
      pre: { lines: [L(['g1f3', 'b8c6', 'f1b5'], { cp: 40 })] }, postLine: L(['b8c6'], { cp: 0 }), postScore: { cp: 0 },
    });
    show('good', html);
    assertCleanText(html, 'good');
    const t = plain(html);
    assert.match(t, /^Qh5 is a good move: /);
    assert.match(t, /Slightly more precise was Nf3: .*you develop your knight/);
    assert.match(t, /your move has a drawback: you bring the queen out early/);
    assert.match(t, /Lesson: In the opening, develop knights and bishops first/);
  });

  test('missed win mentions my previous mistake', () => {
    const p = played('4k3/p7/8/3r4/8/4N3/P7/4K3 w - - 0 1', 'Ke2');
    const { html, mood } = explainUserMove({
      ...p, cls: 'miss', ctx: {}, voice: VOICES[1],
      pre: { lines: [L(['e3d5', 'e8d7', 'd5f4'], { cp: 600 })] }, postLine: L(['d5d2'], { cp: 0 }), postScore: { cp: 0 },
      prevCoach: { san: 'Rd5', negText: 'I leave my rook hanging on d5' },
    });
    show('miss', html);
    assertCleanText(html, 'miss');
    const t = plain(html);
    assert.match(t, /My previous move, Rd5, was a mistake: I leave my rook hanging on d5\./);
    assert.match(t, /You could have played Nxd5: you take my rook on d5/);
    assert.match(t, /you would have won a rook/);
    assert.equal(mood, 'think');
  });

  test('inaccuracy that loses no material explains the evaluation', () => {
    const p = played(START, 'a3');
    const { html } = explainUserMove({
      ...p, cls: 'inaccuracy', ctx: {}, voice: VOICES[2],
      pre: { lines: [L(['e2e4', 'e7e5', 'g1f3'], { cp: 40 })] }, postLine: L(['e7e5', 'c2c4'], { cp: -40 }), postScore: { cp: -40 },
    });
    show('inaccuracy', html);
    assertCleanText(html, 'inaccuracy');
    const t = plain(html);
    assert.match(t, /^a3\?! is an inaccuracy\./);
    assert.match(t, /You don't lose material, but your position gets weaker \(\+0\.4 → -0\.4\)\./);
    assert.match(t, /The strongest reply is e5/);
  });

  test('stalemate when winning is called out', () => {
    const p = played('k7/8/1K6/8/8/8/8/2Q5 w - - 0 1', 'Qc7');
    const { html } = explainUserMove({
      ...p, cls: 'blunder', ctx: {}, voice: VOICES[1],
      pre: { lines: [L(['c1c8'], { mate: 1 })] }, postLine: null, postScore: { cp: 0 },
    });
    show('stalemate', html);
    assertCleanText(html, 'stalemate');
    assert.match(plain(html), /The problem: you stalemate me \(I have no legal move left\), so it is a draw, even though you were better\./);
    assert.match(plain(html), /Lesson: When you are winning, always check that your opponent still has a legal move\./);
  });

  test('parried and new threats are mentioned', () => {
    // My rook on d3 threatened ...Rxe3; your knight escapes to c4 and now hits my bishop on e5.
    const p = played('4k3/p7/8/4b3/8/3rN3/P7/4K3 w - - 0 1', 'Nc4');
    const { html } = explainUserMove({
      ...p, cls: 'best', ctx: {}, voice: VOICES[1],
      pre: { lines: [L(['e3c4', 'e5d4'], { cp: 0 })] }, postLine: L(['e5d4'], { cp: 0 }), postScore: { cp: 0 },
      threatBefore: { fen: '4k3/p7/8/4b3/8/3rN3/P7/4K3 b - - 0 1', line: L(['d3e3', 'e1f2'], { cp: -300 }) },
      newThreat: { fen: '4k3/p7/8/4b3/2N5/3r4/P7/4K3 w - - 0 1', line: L(['c4e5', 'e8e7'], { cp: 300 }) },
    });
    show('threats', html);
    assertCleanText(html, 'threats');
    const t = plain(html);
    assert.match(t, /Good job stopping my threat: Rxe3\+, which wins a knight\./);
    assert.match(t, /Now you threaten Nxe5, which wins a bishop\./);
  });
});

describe('no false praise, no false claims', () => {
  const FORCED = '6rr/6pk/b5Pp/4q3/8/8/P4KPP/Rn5R b - - 0 22';
  test('a forced capture says it was forced', () => {
    const p = played(FORCED, 'Kxg6');
    const flipped = p.fenAfter.replace(' w ', ' b ');
    for (const cls of ['best', 'brilliant']) {
      const { html, mood } = explainUserMove({
        ...p, cls, ctx: { lastMove: { from: 'f5', to: 'g6', piece: 'p', captured: 'n', color: 'w' } }, voice: VOICES[0],
        pre: { lines: [L(['h7g6', 'a1b1'], { cp: -660 })] },
        postLine: L(['a1b1', 'a6d3', 'b1b2', 'e5d4', 'f2g3'], { cp: -660 }), postScore: { cp: -660 },
        newThreat: { fen: flipped, line: L(['e5a1', 'h1b1'], { cp: -1100 }) },
      });
      show('forced', html);
      assertCleanText(html, 'forced');
      const t = plain(html);
      assert.match(t, /^Kxg6: it was the only legal move\. You take my pawn on g6, and you get out of check by moving the king\./);
      assert.doesNotMatch(t, /material back|sacrifice|giving material|threaten|best move/i);
      assert.equal(mood, 'neutral');
    }
  });
  const threatText = (fen, san, reply, threat) => {
    const p = played(fen, san);
    const parts = p.fenAfter.split(' ');
    parts[1] = p.color;
    return plain(explainUserMove({
      ...p, cls: 'best', ctx: {}, voice: VOICES[1], pre: { lines: [L([p.move.from + p.move.to], { cp: 0 })] },
      postLine: L([reply], { cp: 0 }), postScore: { cp: 0 }, newThreat: { fen: parts.join(' '), line: L([threat], { cp: 500 }) },
    }).html);
  };
  test('a threat that my capture removes is not announced', () => {
    // Rd1 hits the rook on d8, but that rook simply takes yours.
    assert.doesNotMatch(threatText('3r2k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', 'Rd1', 'd8d1', 'd1d8'), /threaten/);
  });
  test('a threat you already had is not new', () => {
    assert.doesNotMatch(threatText('4k3/8/8/3r4/8/4N3/P7/4K3 w - - 0 1', 'a3', 'd5d8', 'e3d5'), /threaten/);
  });
  test('the move you just passed over is not a new threat', () => {
    const fen = 'rnbqkb1r/ppppp1pp/5p1n/8/P7/3P4/1PP1PPPP/RNBQKBNR w KQkq - 0 3';
    const p = played(fen, 'e4');
    const t = plain(explainUserMove({
      ...p, cls: 'miss', ctx: {}, voice: VOICES[1], pre: { lines: [L(['c1h6', 'g7h6', 'e2e4'], { cp: 210 })] },
      postLine: L(['h6f7', 'd3d4'], { cp: 60 }), postScore: { cp: 60 },
      newThreat: { fen: p.fenAfter.replace(' b ', ' w '), line: L(['c1h6', 'e7e6'], { cp: 300 }) },
    }).html);
    assert.match(t, /You could have played Bxh6/);
    assert.doesNotMatch(t, /Now you threaten/);
  });
  test('a real threat still is', () => {
    assert.match(threatText('4k3/8/8/3r4/8/8/P5N1/4K3 w - - 0 1', 'Ne3', 'd5d8', 'e3d5'), /Now you threaten Nxd5, which wins a rook\./);
  });
  test('taking a pawn for a knight is not winning the material back', () => {
    const { motifs } = analyzeMove(FORCED, 'Kxg6', { lastMove: { captured: 'n', to: 'g6' } });
    assert.doesNotMatch(motifsText(motifs, 'you'), /material back/);
    assert.match(motifsText(analyzeMove(FORCED, 'Kxg6', { lastMove: { captured: 'p', to: 'g6' } }).motifs, 'you'), /win the material back/);
  });
  test('a slower mate is not called just as fast', () => {
    const p = played('7k/8/5K2/8/8/8/8/R7 w - - 0 1', 'Ra7');
    const text = (nowMate) => plain(explainUserMove({
      ...p, cls: 'excellent', ctx: {}, voice: VOICES[1], pre: { lines: [L(['f6f7'], { mate: 2 })] },
      postLine: L(['h8g8'], { mate: nowMate }), postScore: { mate: nowMate },
    }).html);
    assert.match(text(1), /Both moves mate/);
    assert.match(text(2), /was quicker \(mate in 2\), but your move keeps a forced mate in 3\./);
  });
  test('the same thing is not said twice', () => {
    const p = played(START, 'a3');
    const say = (cls, line, after = -40) => plain(explainUserMove({
      ...p, cls, ctx: {}, voice: { say: () => line }, pre: { lines: [L(['e2e4', 'e7e5'], { cp: 40 }), L(['a2a3'], { cp: after })] },
      second: L(['h2h4'], { cp: -300 }), postLine: L(['e7e5'], { cp: after }), postScore: { cp: after },
    }).html);
    assert.match(say('inaccuracy', 'A small inaccuracy.'), /^a3\?! is an inaccuracy\. You don't lose/);
    assert.doesNotMatch(say('blunder', 'That is a serious error.'), /serious error/);
    assert.match(say('mistake', 'That gives me a chance.'), /is a mistake\. That gives me a chance\./);
    assert.equal(say('great', 'The only good move, and you found it!').match(/only good move/g).length, 1);
    assert.equal(say('great', 'Excellent find!').match(/only good move/g).length, 1);
    assert.doesNotMatch(say('excellent', 'very good.', 38), /slightly preferred|negligible/);
    assert.match(say('excellent', 'very good.', 20), /The engine slightly preferred e4\./);
  });
  test('a piece on its third trip is not on its second', () => {
    const c = new Chess();
    for (const s of ['e4', 'e5', 'Qh5', 'Nc6', 'Qf3', 'Nf6']) c.move(s);
    const mine = c.history({ verbose: true }).filter((m) => m.color === 'w');
    const say = (n) => motifsText(analyzeMove(c.fen(), 'Qg3', { myPrevMoves: mine.slice(-n) }).motifs.filter((x) => x.t === 'samePieceTwice'), 'you', { neg: true });
    assert.match(say(1), /a second time in the opening/);
    assert.match(say(2), /yet again in the opening/);
  });
  test('an attacked piece that is protected is not "undefended"', () => {
    assert.equal(motifsText([{ t: 'leaves', w: 40, neg: true, piece: 'n', sq: 'e5', guarded: true }], 'you', { neg: true }), 'you leave your knight hanging on e5');
  });
});

describe('explainCoachMove', () => {
  test('a fork with a threat', () => {
    const fen = 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1';
    const move = new Chess(fen).move('Nc7+');
    const { html, mood } = explainCoachMove({ fenBefore: fen, move, ctx: {}, threat: { text: '<b>Nxa8</b>, which wins a rook' } });
    show('coach fork', html);
    assertCleanText(html, 'coach fork');
    const t = plain(html);
    assert.match(t, /^I play Nc7\+: I fork: I attack your king and your rook on a8 at the same time\./);
    assert.match(t, /Watch out, I threaten Nxa8, which wins a rook\./);
    assert.equal(mood, 'smug');
  });

  test('book move and a missed refutation', () => {
    const move = new Chess(START).move('e4');
    const { html, mood } = explainCoachMove({ fenBefore: START, move, ctx: {}, bookName: "King's Pawn Opening", missedRefutation: 'Qxf7#' });
    show('coach book', html);
    assertCleanText(html, 'coach book');
    assert.match(plain(html), /^I play e4 \(book: King's Pawn Opening\): I take the centre with a pawn/);
    assert.match(plain(html), /Lucky for you: I didn't find the strongest reply, Qxf7#\./);
    assert.equal(mood, 'worried');
  });

  test('a quiet move falls back to a generic description', () => {
    const fen = '4k3/8/8/8/8/8/8/R3K3 w - - 0 1';
    const move = new Chess(fen).move('Rb1');
    const { html } = explainCoachMove({ fenBefore: fen, move, ctx: {} });
    assertCleanText(html, 'coach quiet');
    assert.match(plain(html), /^I play Rb1: I move my rook to b1\.$/);
  });
});

describe('threatInfo', () => {
  test('mate threat', () => {
    const fen = '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1';
    const t = threatInfo(fen, L(['a1a8'], { mate: 1 }), 'w');
    assert.equal(t.mate, 1);
    assert.equal(plain(t.text), 'mate in one with Ra8#');
  });
  test('longer mate threat names the first move', () => {
    const t = threatInfo('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', L(['a1a7', 'g8f8', 'a7a8'], { mate: 2 }), 'w');
    assert.equal(plain(t.text), 'mate in 2, starting with Ra7');
  });
  test('material threat', () => {
    const t = threatInfo('4k3/8/8/3r4/8/4N3/8/4K3 w - - 0 1', L(['e3d5', 'e8d7'], { cp: 600 }), 'w');
    assert.deepEqual(t.gain, ['r']);
    assert.equal(plain(t.text), 'Nxd5, which wins a rook');
  });
  test('no threat', () => {
    assert.equal(threatInfo(START, L(['e2e4', 'e7e5'], { cp: 30 }), 'w'), null);
    assert.equal(threatInfo(START, null, 'w'), null);
  });
});

describe('hintText', () => {
  const fen = 'r3k3/8/8/3N4/8/8/8/4K3 w - - 0 1';
  const line = L(['d5c7', 'e8d7'], { cp: 500 });
  test('level 1 points at the piece and the idea', () => {
    const h = hintText(fen, line, 1, {});
    assertCleanText(h, 'hint 1');
    assert.equal(plain(h), 'Hint: look at your knight on d5. Look for a tactic.');
  });
  test('level 2 gives the move', () => {
    const h = hintText(fen, line, 2, {});
    assertCleanText(h, 'hint 2');
    assert.match(plain(h), /^The best move is Nc7\+: you fork/);
  });
  test('mate hint', () => {
    const h = hintText('6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1', L(['a1a8'], { mate: 1 }), 2, {});
    assert.match(plain(h), /^The best move is Ra8#, with mate in 1: you deliver checkmate \(back-rank mate\)\.$/);
  });
});

describe('negativeText', () => {
  test('first-person negative motif', () => {
    assert.equal(negativeText('4k3/8/8/5p2/8/8/8/3QK3 w - - 0 1', 'Qg4', {}), 'I leave my queen hanging on g4');
    assert.equal(negativeText(START, 'Nf3', {}), '');
  });
});

describe('voice', () => {
  test('every voice line is clean English', () => {
    const keys = ['intro', 'book', 'brilliant', 'great', 'best', 'excellent', 'inaccuracy', 'mistake', 'blunder', 'miss', 'winning', 'win', 'lose', 'draw'];
    for (const v of VOICES) {
      for (const k of keys) {
        for (let i = 0; i < 6; i++) {
          const s = v.say(k);
          assert.ok(typeof s === 'string' && s.length > 0, k);
          assert.ok(!/[ăâîșțşţĂÂÎȘȚŞŢ]/.test(s), `diacritics in ${k}: ${s}`);
        }
      }
      for (const r of ['win', 'lose', 'draw']) assertCleanText(`<p>${v.end(r)}</p>`, `end ${r}`);
    }
  });
});

describe('the text checker itself', () => {
  test('splits sentences without breaking on SAN annotations or move numbers', () => {
    assert.deepEqual(sentences('Qg4?? is a blunder. After 1. e4 e5 2. Nf3 you win! Nice.'), ['Qg4?? is a blunder.', 'After 1. e4 e5 2. Nf3 you win!', 'Nice.']);
  });
  test('rejects broken text', () => {
    for (const bad of ['<p>You take undefined.</p>', '<p>You  take it.</p>', '<p>You take it .</p>', '<p>you take it.</p>',
      '<p>Fine. then not.</p>', '<p>Î take it.</p>', '<p>You take (a (b)).</p>', '<p>You take the the rook.</p>', '<p>You take it,, ok.</p>']) {
      assert.throws(() => assertCleanText(bad), undefined, bad);
    }
    assert.doesNotThrow(() => assertCleanText('<p>e4 is a book move. Nf3! Good.</p><p>After 1… e5 you are fine (eval +0.3).</p>'));
  });
});
