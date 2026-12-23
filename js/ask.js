// Questions you can ask Tabiya while it is your move. The answers come from the position on the board
// and the engine's score, never from a canned list of tips.
import { Chess } from '../vendor/chess.js';
import { VAL, FILES, other, pieces, findKing, hangingLoss, pawnInfo, fileState, phase, undeveloped, shieldPawns, material, fileOf, materialOutcome, uciToObj } from './chesslib.js';
import { moverWin, mateFor } from './analysis.js';

const NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const esc = (s) => `<b>${s}</b>`;
const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
const p = (...t) => t.filter(Boolean).map((x) => `<p>${x}</p>`).join('');

const loose = (c, color) => pieces(c, color).filter((x) => x.type !== 'k' && hangingLoss(c, x.square) >= 1).sort((a, b) => VAL[b.type] - VAL[a.type]);
const castled = (c, color) => { const k = findKing(c, color); return k[1] === (color === 'w' ? '1' : '8') && 'abcgh'.includes(k[0]) && !canCastle(c, color); };
const canCastle = (c, color) => { const r = c.getCastlingRights(color); return r.k || r.q; };

/** "What are you up to?" threat: { text } from explain.threatInfo, or null. */
export function askThreat(fen, color, threat) {
  const c = new Chess(fen);
  if (c.inCheck()) return p('You are in check, so that comes first: move the king, block, or take the piece that gives it.');
  const mine = loose(c, color);
  const out = [];
  if (threat) out.push(`I would like to play ${threat.text}. Deal with that, or make a bigger threat.`);
  if (mine.length) out.push(`Keep an eye on your ${list(mine.slice(0, 3).map((x) => `${NAME[x.type]} on ${esc(x.square)}`))}: as things stand I can win material there.`);
  if (!out.length) out.push('Nothing that wins something right away. A quiet moment: use it to improve your worst piece.');
  return p(...out);
}

/** "Who is better?" score is from White's side. */
export function askScore(fen, color, score) {
  const c = new Chess(fen);
  const win = moverWin(color, score);
  const m = mateFor(color, score);
  const mm = mateFor(other(color), score);
  const head = m ? `You are winning: there is a forced mate in ${m}.` : mm ? `I am winning: there is a forced mate in ${mm}. Make it hard for me.`
    : win >= 85 ? 'You are winning.' : win >= 62 ? 'You are better.' : win > 38 ? 'It is about even.' : win > 15 ? 'I am better.' : 'I am winning, but games turn around all the time.';
  const why = [];
  const d = material(c, color) - material(c, other(color));
  if (d) why.push(`${d > 0 ? 'you are' : 'I am'} ahead by about ${Math.abs(d)} ${Math.abs(d) === 1 ? 'point' : 'points'} of material`);
  else why.push('material is level');
  if (phase(c) !== 'endgame') {
    const u = undeveloped(c, other(color)) - undeveloped(c, color);
    if (Math.abs(u) >= 2) why.push(`${u > 0 ? 'you have' : 'I have'} more pieces in play`);
    const a = castled(c, color);
    const b2 = castled(c, other(color));
    if (a !== b2) why.push(`${a ? 'your' : 'my'} king is the one already tucked away`);
  }
  const diff = pawnInfo(c, color).passed.length - pawnInfo(c, other(color)).passed.length;
  if (diff) why.push(`${diff > 0 ? 'you have' : 'I have'} more passed pawns`);
  return p(head, why.map((t) => `${t[0].toUpperCase()}${t.slice(1)}.`).join(' '));
}

/** Does the engine's best line win something, or is it the only good move? { mate, quiet } or null. */
function concrete(fen, color, line) {
  if (!line?.score || !line.move) return null;
  const c = new Chess(fen);
  let m;
  try { m = c.move(uciToObj(line.move)); } catch { return null; }
  const mate = mateFor(color, line.score);
  const net = line.pv?.length ? materialOutcome(fen, line.pv, color, 7).net : 0;
  const gap = line.second ? moverWin(color, line.score) - moverWin(color, line.second) : 0;
  if (!mate && net < 2 && !(net >= 1 && gap >= 8) && gap < 15) return null;
  return { mate: !!mate, quiet: !m.captured && !c.inCheck() };
}

/**
 * "What should I be thinking about?" A plan, without giving the move away.
 * line (optional): the engine's best line, { move, pv, score, second }, where second is the score of the
 * next best move. Scores are from White's side, as js/engine.js gives them.
 */
export function askPlan(fen, color, line = null) {
  const c = new Chess(fen);
  if (c.inCheck()) return p('One thing only: getting out of check. Look at all three ways, moving, blocking and taking.');
  const out = [];
  const now = concrete(fen, color, line);
  if (now) {
    out.push(now.mate ? 'There is a forced mate here.' : 'There is something concrete here.');
    out.push(now.quiet ? 'It starts with a quiet move, not with a check or a capture.' : 'Look at every check and every capture before anything else.');
    return p(out.join(' '));
  }
  const theirs = loose(c, other(color));
  const mine = loose(c, color);
  if (theirs.length) out.push('Something of mine is not properly protected. Find it before you do anything else.');
  if (mine.length) out.push(`Your ${NAME[mine[0].type]} on ${esc(mine[0].square)} needs attention.`);
  const ph = phase(c);
  if (ph === 'endgame') {
    const k = findKing(c, color);
    const passed = pawnInfo(c, color).passed;
    if (passed.length) out.push(`Your passed pawn on ${esc(passed[0])} is the plan.${pieces(c, color).some((x) => x.type === 'r') ? ' Bring the king and a rook behind it.' : ''}`);
    if (k[1] === (color === 'w' ? '1' : '8')) out.push('Your king is still at home. In an ending it is a fighting piece, so walk it to the middle.');
    if (!passed.length) out.push('Look at the pawns: where do you have more of them than I do? That is where a passed pawn comes from.');
  } else {
    const n = undeveloped(c, color);
    if (n) out.push(n === 1 ? 'One of your knights or bishops is still at home. Bring it out.' : `${n} of your knights and bishops are still at home. Bring them out before you attack.`);
    if (canCastle(c, color)) out.push('Your king is still in the middle. Castling soon is a good idea.');
    if (n === 0) {
      const rook = pieces(c, color).find((x) => x.type === 'r' && fileState(c, fileOf(x.square), color) === 'closed');
      const f = [3, 4, 2, 5, 0, 1, 6, 7].find((i) => fileState(c, i, color) !== 'closed');
      if (rook && f !== undefined) out.push(`The ${FILES[f]}-file has no pawn of yours on it. A rook would like it there.`);
      // A king in the corner has only two pawns in front of him to begin with.
      const shield = 'ah'.includes(findKing(c, other(color))[0]) ? 2 : 3;
      if (castled(c, other(color)) && shieldPawns(c, other(color)).length < shield) out.push('The pawns around my king have moved. That is worth aiming at.');
    }
  }
  if (!out.length) out.push('Nothing is burning. Find the piece of yours that does the least and give it a better square.');
  return p(...out.slice(0, 2));
}
