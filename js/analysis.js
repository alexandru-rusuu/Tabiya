// Move classification, win percentages, accuracy.
import { Chess } from '../vendor/chess.js';
import {
  VAL, other, uciToObj, moveToUci, safeMove, uciToSan, pieces, hangingLoss, materialOutcome,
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
  const s = (cp / 100).toFixed(1);
  if (Number(s) === 0) return '+0.0'; // never "-0.0"
  return `${cp > 0 ? '+' : ''}${s}`;
}

export const accuracyFromLoss = (loss) => Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));

/** The most a move leaves for the taking (your best piece en prise), minus what the move itself takes. */
function moveCost(after, m) {
  const gain = (m.captured ? VAL[m.captured] : 0) + (m.promotion ? VAL[m.promotion] - 1 : 0);
  let worst = 0;
  for (const p of pieces(after, m.color)) if (p.type !== 'k' && p.type !== 'p') worst = Math.max(worst, hangingLoss(after, p.square));
  return worst - gain;
}

/**
 * Is the move a real, voluntary sacrifice? It must put a piece en prise that was not already hanging, for clearly
 * more than it takes, and another legal move must have kept the material (a piece that is lost
 * whatever you do, a skewer or a fork you are caught in, is not a gift).
 * Returns false, true (the material stays gone, or no line to tell), or 'offer' when the main line `postLine`
 * declines it or wins it back: that one has to be clearly better than the quiet moves to be praised.
 */
export function detectSacrifice(fenBefore, move, postLine) {
  const prior = new Chess(fenBefore);
  const after = new Chess(fenBefore);
  const m = safeMove(after, move);
  if (!m) return false;
  const gain = (m.captured ? VAL[m.captured] : 0) + (m.promotion ? VAL[m.promotion] - 1 : 0);
  const offered = pieces(after, m.color).filter((p) => p.type !== 'k' && p.type !== 'p'
    && hangingLoss(after, p.square) - gain >= 2
    && (p.square === m.to || hangingLoss(prior, p.square) < 2)).map((p) => p.square);
  if (!offered.length) return false;
  const voluntary = prior.moves({ verbose: true }).some((x) => moveToUci(x) !== moveToUci(m) && moveCost(new Chess(x.after), x) < 2);
  if (!voluntary) return false;
  if (!postLine?.pv?.length) return true;
  const line = materialOutcome(fenBefore, [moveToUci(m), ...postLine.pv], m.color, 8);
  const reply = line.moves[1];
  const taken = !!reply?.captured && offered.includes(reply.to);
  // Something else left hanging that I would not even take: you were just busy with a bigger threat.
  if (!taken && !offered.includes(m.to)) return false;
  return taken && line.net <= -2 ? true : 'offer';
}

function stalemates(fen, uci) {
  const c = new Chess(fen);
  return !!safeMove(c, uciToObj(uci)) && c.isStalemate();
}

/** Nothing to find: the move takes a piece that was simply hanging, or makes a queen. */
function plainGain(fen, uci) {
  if (uci[4] === 'q') return true;
  const c = new Chess(fen);
  const to = uci.slice(2, 4);
  return !!c.get(to) && hangingLoss(c, to) >= 2;
}

/**
 * Classify a move. pre: the analysis before it (MultiPV, with its fen if known); postScore: the score after it
 * (white's view). Brilliant and Great are for finds: never for a forced move, a recapture, or a game
 * that another move wins just as well.
 */
export function classify({ color, uci, pre, postScore, isBook, sacrifice, prevWin, legalCount, isRecapture }) {
  const best = pre.lines[0];
  const winBest = moverWin(color, best.score);
  const winAfter = moverWin(color, postScore);
  const isBest = uci === best.move;
  let loss = isBest ? 0 : Math.max(0, winBest - winAfter);
  if (mateFor(color, best.score) && mateFor(color, postScore)) loss = Math.min(loss, 1);
  const second = pre.lines[1];
  const gap = second ? winBest - moverWin(color, second.score) : 0;
  // What you had without this move.
  const other = pre.lines.find((l) => l.move !== uci);
  const winOther = other ? moverWin(color, other.score) : winBest;
  // Win percentages hardly move in a won or lost game, so a lost piece or a missed mate needs a closer look.
  const drop = best.score.cp !== undefined && postScore.cp !== undefined ? (best.score.cp - postScore.cp) * (color === 'w' ? 1 : -1) : 0;
  const mated = mateFor(color === 'w' ? 'b' : 'w', postScore);
  const letsMate = mated > 0 && mated <= 3 && best.score.mate === undefined;
  const slack = drop >= 200 || (mateFor(color, best.score) > 0 && !mateFor(color, postScore));
  const found = legalCount > 1 && !isRecapture;

  let cls;
  if (isBook) cls = 'book';
  else if (legalCount === 1) {
    cls = 'best';
    loss = 0;
  } else if ((isBest || loss < 2) && sacrifice && found && winAfter >= 50 && winOther < 85 && (sacrifice !== 'offer' || winAfter - winOther >= 5)) cls = 'brilliant';
  else if (isBest && second && gap >= 15 && found && winOther < 62 && winAfter >= 38 && mateFor(color, best.score) !== 1 && !(pre.fen && plainGain(pre.fen, uci))) cls = 'great';
  else if (isBest) cls = 'best';
  else if (loss >= 20 && pre.fen && stalemates(pre.fen, uci)) cls = 'blunder'; // thrown away, not merely missed
  else if (loss >= 8 && winBest >= 60 && prevWin != null && winBest - prevWin >= 10 && winAfter >= prevWin - 8) cls = 'miss';
  else if (letsMate && loss < 5) cls = 'inaccuracy';
  else if (loss < 2 && !slack) cls = 'excellent';
  else if (loss < 5) cls = 'good';
  else if (loss < 10) cls = 'inaccuracy';
  else if (loss < 20) cls = 'mistake';
  else cls = 'blunder';
  return { cls, loss, winBest, winAfter, gap };
}
