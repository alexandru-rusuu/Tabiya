// Every phrase Tabiya can say aloud. Used to record the clips and by the tests that check none is missing.
import { LINES } from '../js/tabiya.js';
import { LESSONS as TIPS, motifText } from '../js/explain.js';
import { LESSONS } from '../js/lessons.js';
import { BOOK } from '../js/openings.js';
import { readFileSync } from 'node:fs';
import { clause, normal, sayMove, sentences } from '../js/spoken.js';

const P = ['p', 'n', 'b', 'r', 'q', 'k'];
const NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const cap = (s) => s[0].toUpperCase() + s.slice(1);

/** Lines written in js/learn.js, js/ask.js, js/main.js and js/explain.js. */
const FIXED = `Yes.|Exactly.|That's it.|Good.|Right.|Not that.|Look again.|White to move.|Black to move.|Find the best move.|Play the moves on the board. I'll take the other side.|You are Black. I start.|That is the setup.
You have played this one. Again?|Play it to the end and this square is yours. If it goes badly, resign and try again: it still counts once you have made ten moves.
Stockfish could not start here. You can skip this one.|Out of moves.|Every move has to take something.|That is stalemate: a draw.|The king can still get out.|The king walks away from the check and nothing happens.|There is something better.
Good. And now?|Yes. Keep going.|Right. Finish it.|Checkmate.|A draw. Exactly what you wanted.|Stalemate. No legal move and no check, so it is a draw.|That is a draw now.|The engine lost its place. Start over?|That was checkmate, on you.
Solve as many positions as you can in three minutes. Good moves in a row win you time. A wrong one costs ten seconds.|You beat them. Send it back.|A draw. That settles nothing.|They keep the lead. Same positions, one more go?|A new best.|Flag down. One more?|Copied. Paste it to a friend.|As many as you can in three minutes.
It got taken.|One of us made it.|Now the other side is winning. That last move let them in.|You held it. Half a point, well earned.|It is a draw now.|The win is gone. That last move let them off.
Done for today.|All three, first try.|The ones you missed are waiting in Practice.|New ones tomorrow.|That's all of them.|This line goes another way.
Stalemate.|Threefold repetition.|Insufficient material.|50-move rule.|Resignation.|Good, now you can hear me.
My move.|That is an inaccuracy.|That is a mistake.|That is a blunder.|That is the best move.|That is a book move.|That is a good move.|Watch out, I have a threat.|You missed my threat.|Good job, you stopped my threat.|Now you have a threat of your own.|I have something in mind.
The strongest reply?|And my pawn gets through to promote.|You would have won it back, and more.|You would have won the material back.|You would have made a new queen.|This was better.|Slightly more precise was this.|You could have played this.|It does the same job, a little better.|The best move?|This allows mate.|You had a forced mate, and let it go.
The idea is clear, but there is a problem.|It looks like you are giving material away, but it works.|It was the only good move.|My last move was a mistake.|You don't lose material, but your position gets weaker.|You don't lose material right away, but your position gets worse.|The material ends up level, but your position gets worse.
You miss a chance to win material.|You miss the chance to promote your pawn.|You don't take back.|One thing to watch.|Careful!|Your position gets worse.|The position was already very difficult, so it matters less, but it is worth seeing what was better.|Checkmate!|Check.|Castles kingside.|Castles queenside.
What can it do from there?|There is a mate!|Look for a tactic.|You can win material.|It is in danger.|Think about your king's safety.|Not all your pieces are in play yet.
You are in check, so that comes first: move the king, block, or take the piece that gives it.|Deal with that, or make a bigger threat.|Nothing that wins something right away. A quiet moment: use it to improve your worst piece.
Make it hard for me.|You are winning.|You are better.|It is about even.|I am better.|I am winning, but games turn around all the time.|Material is level.|You have more pieces in play.|I have more pieces in play.|Your king is the one already tucked away.|My king is the one already tucked away.|You have more passed pawns.|I have more passed pawns.
One thing only: getting out of check. Look at all three ways, moving, blocking and taking.|Something of mine is not properly protected. Find it before you do anything else.|Bring the king and a rook behind it.|Your passed pawn is the plan.
Your king is still at home. In an ending it is a fighting piece, so walk it to the middle.|Look at the pawns: where do you have more of them than I do? That is where a passed pawn comes from.|One of your knights or bishops is still at home. Bring it out.|Your king is still in the middle. Castling soon is a good idea.|A rook would like it there.|The pawns around my king have moved. That is worth aiming at.|Nothing is burning. Find the piece of yours that does the least and give it a better square.
There is something concrete here.|There is a forced mate here.|Look at every check and every capture before anything else.|It starts with a quiet move, not with a check or a capture.`.split(/[|\n]/);

export function allLines() {
  const out = new Set();
  const add = (t) => { const n = t && normal(t); if (n) out.add(n); };
  FIXED.forEach(add);
  // What Tabiya says when poked (js/life.js needs a page, so it is read as text).
  for (const [, q] of /QUIPS = \[(.*)\];/.exec(readFileSync(new URL('../js/life.js', import.meta.url), 'utf8'))[1].matchAll(/'((?:[^'\\]|\\.)*)'/g)) add(q.replaceAll("\\'", "'"));
  for (const tone of Object.values(LINES)) for (const v of Object.values(tone)) for (const t of [v].flat()) add(cap(t));
  Object.values(TIPS).forEach(add);
  new Set(BOOK.map((x) => x[0])).forEach((x) => add(`${x}.`));

  // The course: introductions, tasks, explanations, notes and what to keep.
  for (const l of LESSONS) {
    add(l.intro);
    add(l.keep);
    for (const s of l.steps) [s.ask, s.why, ...(s.notes || [])].forEach(add);
    add(`${l.sq} is yours.`);
  }

  // Moves by name, without the check marks: those are phrases of their own.
  for (const f of 'abcdefgh') for (const r of '12345678') {
    const sq = f + r;
    for (const p of 'KQRBN') { sayMove(p + sq).forEach(add); sayMove(`${p}x${sq}`).forEach(add); }
    if (r !== '1' && r !== '8') sayMove(sq).forEach(add);
  }
  for (const f of 'abcdefgh') {
    for (const r of '2345678') sayMove(`a x${f}${r}`.replace(' ', '')).forEach(add);
    for (const r of '18') sayMove(`${f}${r}=Q`).forEach(add);
    add(`The ${f}-file has no pawn of yours on it.`);
  }
  for (const p of 'QRBN') sayMove(`a8=${p}`).forEach(add);

  // Clauses: every idea with every piece it can be about.
  const say = (x) => { for (const who of ['you', 'me']) { const t = motifText(x, who); if (t) add(clause(t)); } };
  const sq = 'e4';
  for (const t of 'stalemate insufficient repetition enpassant tradeAhead tradeBehind givePair doubleCheck check opposition loseCastle loseCastleSide kingActive fianchetto center centerFight queenEarly knightRim openFile semiOpenFile seventh luft weakenKing createPassed pushPassed doubled isolated oppDoubled activate passive backRank mate'.split(' ')) say({ t, sq, file: 'e' });
  for (const how of ['king', 'captureChecker', 'block']) say({ t: 'escapeCheck', how });
  for (const side of ['kingside', 'queenside']) say({ t: 'castle', side });
  add('It was the only legal move.');
  for (const whose of ['own', 'opp']) say({ t: 'rookBehind', whose });
  for (const x of [{ ahead: 1 }, { behind: 1 }, {}]) say({ t: 'oppBishops', ...x });
  say({ t: 'outpost', sq });
  for (const piece of P) {
    for (const t of ['recapture', 'trade', 'capture', 'discoveredCheck', 'attack', 'trap', 'desperado', 'removeDefender', 'escape', 'defend', 'develop', 'centralize', 'samePieceTwice', 'hangs', 'leaves']) say({ t, piece, sq });
    say({ t: 'samePieceTwice', piece, sq, again: true });
    say({ t: 'hitPinned', piece, sq, absolute: true });
    say({ t: 'promote', piece });
    say({ t: 'promote', piece, under: true });
    say({ t: 'pin', pinned: piece, absolute: true });
    say({ t: 'pin', pinned: piece, absolute: true, frozen: true });
    say({ t: 'getPinned', pinned: piece, absolute: true });
    for (const o of P) {
      say({ t: 'winExchange', mover: piece, piece: o });
      say({ t: 'discovered', piece, target: o });
      say({ t: 'pin', pinned: piece, behind: o });
      say({ t: 'getPinned', pinned: piece, behind: o });
      say({ t: 'skewer', front: piece, back: o });
      say({ t: 'getSkewered', front: piece, back: o });
      say({ t: 'fork', targets: [{ piece }, { piece: o }] });
    }
    add(`Look at your ${NAME[piece]}.`);
    add(`Your ${NAME[piece]} was already under attack.`);
    add(`Your ${NAME[piece]} needs attention.`);
    add(`Keep an eye on your ${NAME[piece]}.`);
  }
  for (const n of ['two', 'three']) for (const w of ['You', 'I']) add(`${w} attack ${n} pieces at once.`);
  const wins = ['material', ...['pawn', 'knight', 'bishop', 'rook', 'queen'].flatMap((x) => [`a ${x}`, x === 'pawn' ? null : `a ${x} and a pawn`]), 'two pawns', 'three pawns', 'two rooks', 'two knights', 'two bishops'].filter(Boolean);
  for (const x of wins) { add(`That wins ${x}.`); add(`You lose ${x}.`); add(`You would have won ${x}.`); }
  for (let n = 1; n <= 20; n++) {
    add(`This allows mate in ${n}.`);
    add(`With mate in ${n}.`);
    if (n < 4) add(`That is mate in ${n === 1 ? 'one' : n}.`);
    add(`You are winning: there is a forced mate in ${n}.`);
    add(`I am winning: there is a forced mate in ${n}.`);
    add(`${n} ${n === 1 ? 'move' : 'moves'}.`);
    if (n > 1) add(`${n} days in a row.`);
    add(`${n} more ${n === 1 ? 'move' : 'moves'}.`);
    add(`Checkmate in ${n} moves.`);
    for (const w of ['You are', 'I am']) add(`${w} ahead by about ${n} ${n === 1 ? 'point' : 'points'} of material.`);
  }
  for (const n of [2, 3, 4]) add(`${n} of your knights and bishops are still at home. Bring them out before you attack.`);
  return [...out];
}
export { sentences };
