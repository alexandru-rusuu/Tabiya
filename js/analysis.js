// Clasificarea mutărilor și utilitare de poziție.
import { Chess } from '../vendor/chess.js';

export const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export const CLASS_INFO = {
  brilliant: { label: 'Briliantă', icon: '!!', color: '#1fb8a6' },
  great: { label: 'Grozavă', icon: '!', color: '#4f86e0' },
  best: { label: 'Cea mai bună', icon: '★', color: '#6aae3a' },
  excellent: { label: 'Excelentă', icon: '✦', color: '#86b94a' },
  good: { label: 'Bună', icon: '✓', color: '#8fa676' },
  book: { label: 'Teorie', icon: '📖', color: '#a88865' },
  inaccuracy: { label: 'Imprecizie', icon: '?!', color: '#e8b93a' },
  mistake: { label: 'Greșeală', icon: '?', color: '#ec8b2f' },
  miss: { label: 'Ocazie ratată', icon: '✗', color: '#e8615a' },
  blunder: { label: 'Gafă', icon: '??', color: '#d93636' },
};

export const BAD = new Set(['inaccuracy', 'mistake', 'miss', 'blunder']);
export const CLASS_ORDER = ['brilliant', 'great', 'best', 'excellent', 'good', 'book', 'inaccuracy', 'mistake', 'miss', 'blunder'];

export const other = (c) => (c === 'w' ? 'b' : 'w');

export function uciToObj(uci) {
  return { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined };
}

export function moveToUci(m) {
  return m.from + m.to + (m.promotion || '');
}

export function safeMove(chess, move) {
  try {
    return chess.move(move);
  } catch {
    return null;
  }
}

export function uciToSan(fen, uci) {
  const m = safeMove(new Chess(fen), uciToObj(uci));
  return m ? m.san : uci;
}

/** Procentul de câștig (0-100) pentru alb, dintr-un scor. */
export function whiteWin(score) {
  if (score.mate !== undefined) {
    if (score.mate > 0) return 100;
    if (score.mate < 0) return 0;
    return 50;
  }
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * score.cp)) - 1);
}

export function moverWin(color, score) {
  const w = whiteWin(score);
  return color === 'w' ? w : 100 - w;
}

/** Mat în N pentru `color` (N>0), sau 0. */
export function mateFor(color, score) {
  if (!score || score.mate === undefined || score.mate === 0) return 0;
  const m = color === 'w' ? score.mate : -score.mate;
  return m > 0 ? m : 0;
}

/** Scor afișat din perspectiva lui `color` (ex: "+1.3", "#3"). */
export function formatScore(score, color = 'w') {
  if (!score) return '';
  if (score.mate !== undefined) {
    const m = color === 'w' ? score.mate : -score.mate;
    return m > 0 ? `#${m}` : `#-${Math.abs(m)}`;
  }
  const cp = color === 'w' ? score.cp : -score.cp;
  return `${cp >= 0 ? '+' : ''}${(cp / 100).toFixed(1)}`;
}

export function accuracyFromLoss(loss) {
  return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));
}

/**
 * Cât material pierde piesa de pe `sq` dacă e capturată (estimare simplă, tip SEE pe o singură captură).
 * Dacă la mutare e adversarul, se folosesc doar capturile legale.
 */
export function hangingLoss(chess, sq) {
  const pc = chess.get(sq);
  if (!pc || pc.type === 'k') return 0;
  const me = pc.color;
  const opp = other(me);
  let attackers;
  if (chess.turn() === opp) {
    attackers = chess.moves({ verbose: true }).filter((m) => m.to === sq).map((m) => m.from);
  } else {
    attackers = chess.attackers(sq, opp);
  }
  attackers = [...new Set(attackers)];
  if (!attackers.length) return 0;
  const defenders = chess.attackers(sq, me);
  const vals = attackers.map((s) => {
    const t = chess.get(s).type;
    return t === 'k' ? 100 : VAL[t];
  });
  const minA = Math.min(...vals);
  const v = VAL[pc.type];
  if (!defenders.length) return v;
  if (minA === 100) return 0;
  return Math.max(0, v - minA);
}

export function piecesOf(chess, color) {
  const out = [];
  for (const row of chess.board()) {
    for (const p of row) if (p && p.color === color) out.push(p);
  }
  return out;
}

export function materialOf(chess, color) {
  return piecesOf(chess, color).reduce((s, p) => s + VAL[p.type], 0);
}

/** Joacă o variantă principală și returnează mutările verbose. */
export function simulatePV(fen, pv, maxPlies = 8) {
  const c = new Chess(fen);
  const moves = [];
  for (const u of pv.slice(0, maxPlies)) {
    const m = safeMove(c, uciToObj(u));
    if (!m) break;
    moves.push(m);
  }
  return moves;
}

/**
 * Bilanțul material pentru `color` de-a lungul variantei, tăiat într-un punct "liniștit"
 * (când următoarea mutare nu mai e o captură).
 */
export function materialOutcome(fen, pv, color, maxPlies = 7) {
  const moves = simulatePV(fen, pv, maxPlies);
  const lost = [];
  const gained = [];
  let net = 0;
  let snap = { lost: [], gained: [], net: 0, plies: 0, promoted: false };
  let promoted = false;
  moves.forEach((m, i) => {
    if (m.captured) {
      if (m.color === color) {
        gained.push(m.captured);
        net += VAL[m.captured];
      } else {
        lost.push(m.captured);
        net -= VAL[m.captured];
      }
    }
    if (m.promotion) {
      const d = VAL[m.promotion] - 1;
      net += m.color === color ? d : -d;
      if (m.color === color) promoted = true;
    }
    const next = moves[i + 1];
    if (!next || !(next.captured || next.promotion)) {
      snap = { lost: [...lost], gained: [...gained], net, plies: i + 1, promoted };
    }
  });
  return { ...snap, moves };
}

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
      const loss = hangingLoss(after, p.square);
      if (loss >= 2 && VAL[p.type] - capVal >= 2) return true;
    }
  }
  if (postLine && postLine.pv?.length) {
    const before = new Chess(fenBefore);
    const diffBefore = materialOf(before, me) - materialOf(before, other(me));
    const moves = simulatePV(after.fen(), postLine.pv, 6);
    const c = new Chess(after.fen());
    let worst = Infinity;
    for (const mv of moves) {
      c.move(mv);
      worst = Math.min(worst, materialOf(c, me) - materialOf(c, other(me)));
    }
    const settled = materialOf(c, me) - materialOf(c, other(me));
    if (moves.length >= 2 && settled - diffBefore <= -2 && worst - diffBefore <= -2) return true;
  }
  return false;
}

/**
 * Clasifică o mutare.
 * pre: analiza poziției dinainte (MultiPV), postScore: scorul după mutare (perspectiva albului).
 */
export function classify({ color, uci, pre, postScore, isBook, sacrifice, prevWin, legalCount, isRecapture }) {
  const best = pre.lines[0];
  const winBest = moverWin(color, best.score);
  const winAfter = moverWin(color, postScore);
  const isBest = uci === best.move;
  let loss = isBest ? 0 : Math.max(0, winBest - winAfter);
  // Dacă și mutarea jucată, și cea mai bună dau mat, nu penalizăm.
  if (mateFor(color, best.score) && mateFor(color, postScore)) loss = Math.min(loss, 1);

  let cls;
  const second = pre.lines[1];
  const gap = second ? winBest - moverWin(color, second.score) : 0;

  if (isBook) cls = 'book';
  else if ((isBest || loss < 2) && sacrifice && winAfter >= 50 && winBest < 97) cls = 'brilliant';
  else if (isBest && second && gap >= 15 && legalCount > 1 && !isRecapture && winBest < 98 && winAfter >= 35) cls = 'great';
  else if (isBest) cls = 'best';
  else if (
    loss >= 8 &&
    winBest >= 60 &&
    prevWin !== null &&
    prevWin !== undefined &&
    winBest - prevWin >= 10 &&
    winAfter >= prevWin - 8
  ) cls = 'miss';
  else if (loss < 2) cls = 'excellent';
  else if (loss < 5) cls = 'good';
  else if (loss < 10) cls = 'inaccuracy';
  else if (loss < 20) cls = 'mistake';
  else cls = 'blunder';

  return { cls, loss, winBest, winAfter, gap };
}
