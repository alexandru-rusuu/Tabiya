// Move classification, win percentages, accuracy.
import { Chess } from '../vendor/chess.js';
import {
  VAL, other, uciToObj, moveToUci, safeMove, uciToSan, hangingLoss, materialOutcome,
} from './chesslib.js';

export { VAL, other, uciToObj, moveToUci, safeMove, uciToSan };

export const CLASS_INFO = {
  brilliant: { label: 'Brilliant', icon: '!!', color: '#b65cf0' },
  great: { label: 'Great', icon: '!', color: '#3d8bfd' },
  best: { label: 'Best', icon: '★', color: '#e9b52c' },
  excellent: { label: 'Excellent', icon: '✓', color: '#19a99a' },
  good: { label: 'Good', icon: '•', color: '#7c8b99' },
  book: { label: 'Book', icon: 'B', color: '#a8794e' },
  inaccuracy: { label: 'Inaccuracy', icon: '?!', color: '#f0a92e' },
  mistake: { label: 'Mistake', icon: '?', color: '#f2762e' },
  miss: { label: 'Missed win', icon: '×', color: '#e2558b' },
  blunder: { label: 'Blunder', icon: '??', color: '#e5383b' },
};

export const BAD = new Set(['inaccuracy', 'mistake', 'miss', 'blunder']);
export const CLASS_ORDER = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'];

/** Win percentage (0-100) for white. */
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

/** Mate in N for `color` (N>0), or 0. */
export function mateFor(color, score) {
  if (!score || score.mate === undefined || score.mate === 0) return 0;
  const m = color === 'w' ? score.mate : -score.mate;
  return m > 0 ? m : 0;
}

/** Score shown from `color`'s point of view (e.g. "+1.3", "M3"). */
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

/** Is the move a sacrifice? (it leaves material hanging or the main line gives material) */
export function detectSacrifice(fenBefore, move, postLine) {
  const after = new Chess(fenBefore);
  const m = safeMove(after, move);
  if (!m) return false;
  const me = m.color;
  const capVal = m.captured ? VAL[m.captured] : 0;
  const prior = new Chess(fenBefore);
  for (const row of after.board()) {
    for (const p of row) {
      if (!p || p.color !== me || p.type === 'k' || p.type === 'p') continue;
      // only material this move puts en prise (a piece that was already hanging is not a sacrifice)
      if (p.square !== m.to && hangingLoss(prior, p.square) >= 2) continue;
      if (hangingLoss(after, p.square) >= 2 && VAL[p.type] - capVal >= 2) return true;
    }
  }
  if (postLine?.pv?.length) {
    // The material must go at once (your move or the immediate reply) and still be missing once the
    // exchanges are over; a piece given up later in the line is a different move's sacrifice.
    const line = [moveToUci(m), ...postLine.pv];
    const out = materialOutcome(fenBefore, line, me, 7);
    const first = materialOutcome(fenBefore, line, me, 2);
    const firstNet = first.moves.reduce((s, mv) => s + (mv.captured ? (mv.color === me ? 1 : -1) * VAL[mv.captured] : 0), 0);
    if (out.moves.length >= 2 && firstNet <= -2 && out.net <= -2) return true;
  }
  return false;
}

/** Classify a move. pre: the analysis before it (MultiPV); postScore: the score after it (white's view). */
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
