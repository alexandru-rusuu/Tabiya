// Clasificarea mutărilor, procente de câștig, precizie.
import { Chess } from '../vendor/chess.js';
import {
  VAL, other, uciToObj, moveToUci, safeMove, uciToSan, hangingLoss, material, simulatePV,
} from './chesslib.js';

export { VAL, other, uciToObj, moveToUci, safeMove, uciToSan };

export const CLASS_INFO = {
  brilliant: { label: 'Briliantă', icon: '!!', color: '#b65cf0' },
  great: { label: 'Grozavă', icon: '!', color: '#3d8bfd' },
  best: { label: 'Cea mai bună', icon: '★', color: '#e9b52c' },
  excellent: { label: 'Excelentă', icon: '✓', color: '#19a99a' },
  good: { label: 'Bună', icon: '•', color: '#7c8b99' },
  book: { label: 'Teorie', icon: 'T', color: '#a8794e' },
  inaccuracy: { label: 'Imprecizie', icon: '?!', color: '#f0a92e' },
  mistake: { label: 'Greșeală', icon: '?', color: '#f2762e' },
  miss: { label: 'Ocazie ratată', icon: '×', color: '#e2558b' },
  blunder: { label: 'Gafă', icon: '??', color: '#e5383b' },
};

export const BAD = new Set(['inaccuracy', 'mistake', 'miss', 'blunder']);
export const CLASS_ORDER = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'];

/** Procentul de câștig (0-100) pentru alb. */
export function whiteWin(score) {
  if (!score) return 50;
  if (score.mate !== undefined) {
    if (score.mate > 0) return 100;
    if (score.mate < 0) return 0;
    return 50;
  }
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * score.cp)) - 1);
}

export const moverWin = (color, score) => (color === 'w' ? whiteWin(score) : 100 - whiteWin(score));

/** Mat în N pentru `color` (N>0), sau 0. */
export function mateFor(color, score) {
  if (!score || score.mate === undefined || score.mate === 0) return 0;
  const m = color === 'w' ? score.mate : -score.mate;
  return m > 0 ? m : 0;
}

/** Scor afișat din perspectiva lui `color` (ex: "+1.3", "M3"). */
export function formatScore(score, color = 'w') {
  if (!score) return '';
  if (score.mate !== undefined) {
    const m = color === 'w' ? score.mate : -score.mate;
    return m > 0 ? `M${m}` : `-M${Math.abs(m)}`;
  }
  const cp = color === 'w' ? score.cp : -score.cp;
  return `${cp >= 0 ? '+' : ''}${(cp / 100).toFixed(1)}`;
}

export const accuracyFromLoss = (loss) => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));

/** Mutarea e un sacrificiu? (lasă material în priză sau varianta principală pierde material) */
export function detectSacrifice(fenBefore, move, postLine) {
  const after = new Chess(fenBefore);
  const m = safeMove(after, move);
  if (!m) return false;
  const me = m.color;
  const capVal = m.captured ? VAL[m.captured] : 0;
  for (const row of after.board()) {
    for (const p of row) {
      if (!p || p.color !== me || p.type === 'k' || p.type === 'p') continue;
      if (hangingLoss(after, p.square) >= 2 && VAL[p.type] - capVal >= 2) return true;
    }
  }
  if (postLine?.pv?.length) {
    const before = new Chess(fenBefore);
    const diffBefore = material(before, me) - material(before, other(me));
    const moves = simulatePV(after.fen(), postLine.pv, 6);
    const c = new Chess(after.fen());
    let worst = Infinity;
    for (const mv of moves) {
      c.move(mv);
      worst = Math.min(worst, material(c, me) - material(c, other(me)));
    }
    const settled = material(c, me) - material(c, other(me));
    if (moves.length >= 2 && settled - diffBefore <= -2 && worst - diffBefore <= -2) return true;
  }
  return false;
}

/** Clasifică o mutare. pre: analiza de dinainte (MultiPV); postScore: scorul de după (perspectiva albului). */
export function classify({ color, uci, pre, postScore, isBook, sacrifice, prevWin, legalCount, isRecapture }) {
  const best = pre.lines[0];
  const winBest = moverWin(color, best.score);
  const winAfter = moverWin(color, postScore);
  const isBest = uci === best.move;
  let loss = isBest ? 0 : Math.max(0, winBest - winAfter);
  if (mateFor(color, best.score) && mateFor(color, postScore)) loss = Math.min(loss, 1);
  const second = pre.lines[1];
  const gap = second ? winBest - moverWin(color, second.score) : 0;

  let cls;
  if (isBook) cls = 'book';
  else if ((isBest || loss < 2) && sacrifice && winAfter >= 50 && winBest < 97) cls = 'brilliant';
  else if (isBest && second && gap >= 15 && legalCount > 1 && !isRecapture && winBest < 98 && winAfter >= 35) cls = 'great';
  else if (isBest) cls = 'best';
  else if (loss >= 8 && winBest >= 60 && prevWin != null && winBest - prevWin >= 10 && winAfter >= prevWin - 8) cls = 'miss';
  else if (loss < 2) cls = 'excellent';
  else if (loss < 5) cls = 'good';
  else if (loss < 10) cls = 'inaccuracy';
  else if (loss < 20) cls = 'mistake';
  else cls = 'blunder';
  return { cls, loss, winBest, winAfter, gap };
}
