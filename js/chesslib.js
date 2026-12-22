// Position helpers used by classification and explanations.
import { Chess } from '../vendor/chess.js';

export const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
export const FILES = 'abcdefgh';
export const other = (c) => (c === 'w' ? 'b' : 'w');
export const fileOf = (sq) => sq.charCodeAt(0) - 97;
export const rankOf = (sq) => Number(sq[1]) - 1; // 0..7
/** a1 is dark, h1 is light. */
export const isLight = (sq) => (fileOf(sq) + rankOf(sq)) % 2 === 1;
export const toSq = (f, r) => (f >= 0 && f < 8 && r >= 0 && r < 8 ? FILES[f] + (r + 1) : null);

const DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const ORTH = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const KNIGHT = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];

export function uciToObj(uci) {
  return { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined };
}
export const moveToUci = (m) => m.from + m.to + (m.promotion || '');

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

export function pieces(chess, color) {
  const out = [];
  for (const row of chess.board()) for (const p of row) if (p && (!color || p.color === color)) out.push(p);
  return out;
}

export function findKing(chess, color) {
  return pieces(chess, color).find((p) => p.type === 'k')?.square || null;
}

export function material(chess, color) {
  return pieces(chess, color).reduce((s, p) => s + VAL[p.type], 0);
}

export function flipTurn(fen) {
  const parts = fen.split(' ');
  parts[1] = other(parts[1]);
  parts[3] = '-';
  return parts.join(' ');
}

/** Number of legal moves for `color` (null if it can't be computed). */
export function mobility(chess, color) {
  if (chess.turn() === color) return chess.moves().length;
  if (chess.inCheck()) return null;
  try {
    return new Chess(flipTurn(chess.fen())).moves().length;
  } catch {
    return null;
  }
}

const ORDER = { p: 1, n: 3, b: 3.1, r: 5, q: 9, k: 100 };

/** Legal captures on `sq` for the side to move, cheapest attacker first. */
function capturesOn(chess, sq) {
  const out = [];
  for (const from of chess.attackers(sq, chess.turn())) {
    for (const m of chess.moves({ square: from, verbose: true })) if (m.to === sq && m.captured) out.push(m);
  }
  return out.sort((a, b) => ORDER[a.piece] - ORDER[b.piece]);
}

/**
 * Static exchange on `sq`: what the side to move nets by starting a capture sequence there
 * (each side may stop when continuing would cost material). Pins, x-rays and the king's legality
 * are handled because every capture is a real legal move.
 */
function see(chess, sq, depth = 0) {
  if (depth > 12) return 0;
  const caps = capturesOn(chess, sq);
  if (!caps.length) return 0;
  const m = caps[0];
  const gain = VAL[m.captured] + (m.promotion ? VAL[m.promotion] - 1 : 0);
  chess.move(m);
  const reply = chess.isCheckmate() ? 0 : see(chess, sq, depth + 1);
  chess.undo();
  return Math.max(0, gain - reply);
}

/**
 * How much material is lost if the opponent starts capturing on `sq` (a static exchange,
 * not a full search). Works whoever is to move.
 */
export function hangingLoss(chess, sq) {
  const pc = chess.get(sq);
  if (!pc || pc.type === 'k') return 0;
  const me = pc.color;
  const opp = other(me);
  try {
    if (chess.turn() === opp) return see(new Chess(chess.fen()), sq);
    if (!chess.inCheck()) return see(new Chess(flipTurn(chess.fen())), sq);
  } catch { /* fall back to the one-capture estimate */ }
  return hangingLossSimple(chess, sq);
}

function hangingLossSimple(chess, sq) {
  const pc = chess.get(sq);
  const me = pc.color;
  const opp = other(me);
  let attackers;
  if (chess.turn() === opp) attackers = chess.moves({ verbose: true }).filter((m) => m.to === sq).map((m) => m.from);
  else attackers = chess.attackers(sq, opp);
  attackers = [...new Set(attackers)];
  if (!attackers.length) return 0;
  const defenders = chess.attackers(sq, me);
  const vals = attackers.map((s) => (chess.get(s).type === 'k' ? 100 : VAL[chess.get(s).type]));
  const minA = Math.min(...vals);
  const v = VAL[pc.type];
  if (!defenders.length) return v;
  if (minA === 100) return 0;
  return Math.max(0, v - minA);
}

/** `color`'s pieces attacked by the piece on `from` (geometric). */
export function attackedBy(chess, from) {
  const p = chess.get(from);
  if (!p) return [];
  const opp = other(p.color);
  return pieces(chess, opp).filter((t) => chess.attackers(t.square, p.color).includes(from));
}

/** Pins and skewers created by `color`'s sliding pieces. */
export function linePressure(chess, color) {
  const out = [];
  for (const p of pieces(chess, color)) {
    if (!'bqr'.includes(p.type)) continue;
    const dirs = p.type === 'b' ? DIAG : p.type === 'r' ? ORTH : [...DIAG, ...ORTH];
    for (const [df, dr] of dirs) {
      let f = fileOf(p.square) + df;
      let r = rankOf(p.square) + dr;
      const hit = [];
      while (f >= 0 && f < 8 && r >= 0 && r < 8 && hit.length < 2) {
        const q = chess.get(toSq(f, r));
        if (q) hit.push({ ...q, square: toSq(f, r) });
        f += df;
        r += dr;
      }
      if (hit.length < 2 || hit[0].color === color || hit[1].color === color) continue;
      const [a, b] = hit;
      // The king counts as the most valuable piece: a king in front is always a skewer (VAL.k is 0).
      if (a.type === 'k') {
        if (b.type !== 'p') out.push({ kind: 'skewer', by: p.square, byType: p.type, front: a, back: b });
      } else if (b.type === 'k' || VAL[b.type] > VAL[a.type]) {
        out.push({ kind: 'pin', absolute: b.type === 'k', by: p.square, byType: p.type, front: a, back: b });
      } else if (VAL[a.type] > VAL[b.type] && b.type !== 'p') {
        out.push({ kind: 'skewer', by: p.square, byType: p.type, front: a, back: b });
      }
    }
  }
  return out;
}

export function pawnInfo(chess, color) {
  const mine = pieces(chess, color).filter((p) => p.type === 'p');
  const theirs = pieces(chess, other(color)).filter((p) => p.type === 'p');
  const byFile = Array(8).fill(0);
  mine.forEach((p) => byFile[fileOf(p.square)]++);
  const doubled = byFile.reduce((s, n) => s + Math.max(0, n - 1), 0);
  const isolated = mine.filter((p) => {
    const f = fileOf(p.square);
    return !(byFile[f - 1] > 0) && !(byFile[f + 1] > 0);
  }).map((p) => p.square);
  const passed = mine.filter((p) => {
    const f = fileOf(p.square);
    const r = rankOf(p.square);
    return !theirs.some((t) => Math.abs(fileOf(t.square) - f) <= 1 && (color === 'w' ? rankOf(t.square) > r : rankOf(t.square) < r));
  }).map((p) => p.square);
  return { doubled, isolated, passed, count: mine.length };
}

export function fileState(chess, f, color) {
  let own = 0;
  let opp = 0;
  for (let r = 0; r < 8; r++) {
    const p = chess.get(toSq(f, r));
    if (p?.type === 'p') p.color === color ? own++ : opp++;
  }
  if (!own && !opp) return 'open';
  if (!own) return 'semi';
  return 'closed';
}

export function isOutpost(chess, sq, color) {
  const f = fileOf(sq);
  const r = rankOf(sq);
  const inEnemyHalf = color === 'w' ? r >= 3 && r <= 5 : r >= 2 && r <= 4;
  if (!inEnemyHalf) return false;
  const back = color === 'w' ? -1 : 1;
  const defended = [-1, 1].some((d) => {
    const s = toSq(f + d, r + back);
    const p = s && chess.get(s);
    return p && p.type === 'p' && p.color === color;
  });
  if (!defended) return false;
  const enemyPawns = pieces(chess, other(color)).filter((p) => p.type === 'p');
  return !enemyPawns.some((p) => Math.abs(fileOf(p.square) - f) === 1 && (color === 'w' ? rankOf(p.square) > r : rankOf(p.square) < r));
}

export function phase(chess) {
  const nonPawn = pieces(chess).filter((p) => 'nbrq'.includes(p.type)).reduce((s, p) => s + VAL[p.type], 0);
  const moveNo = Number(chess.fen().split(' ')[5]);
  if (nonPawn <= 26) return 'endgame';
  if (moveNo <= 10) return 'opening';
  return 'middlegame';
}

export function undeveloped(chess, color) {
  const rank = color === 'w' ? '1' : '8';
  const home = { n: ['b', 'g'], b: ['c', 'f'] };
  return pieces(chess, color).filter((p) => (p.type === 'n' || p.type === 'b') && p.square[1] === rank && home[p.type].includes(p.square[0])).length;
}

/** The pawns in front of the castled king (its shield). */
export function shieldPawns(chess, color) {
  const k = findKing(chess, color);
  if (!k) return [];
  const f = fileOf(k);
  const r = rankOf(k);
  const homeRank = color === 'w' ? 0 : 7;
  if (r !== homeRank || (f > 2 && f < 5)) return [];
  const dir = color === 'w' ? 1 : -1;
  const out = [];
  for (let df = -1; df <= 1; df++) {
    for (const dr of [1, 2]) {
      const sq = toSq(f + df, r + dir * dr);
      const p = sq && chess.get(sq);
      if (p && p.type === 'p' && p.color === color) out.push(sq);
    }
  }
  return out;
}

/** Is the king on the back rank with no escape squares in front of it? */
export function backRankWeak(chess, color) {
  const k = findKing(chess, color);
  if (!k) return false;
  const homeRank = color === 'w' ? 0 : 7;
  if (rankOf(k) !== homeRank) return false;
  const dir = color === 'w' ? 1 : -1;
  const f = fileOf(k);
  for (let df = -1; df <= 1; df++) {
    const sq = toSq(f + df, homeRank + dir);
    if (!sq) continue;
    const p = chess.get(sq);
    if (!p && !chess.attackers(sq, other(color)).length) return false;
  }
  return true;
}

export function knightJumps(sq) {
  return KNIGHT.map(([df, dr]) => toSq(fileOf(sq) + df, rankOf(sq) + dr)).filter(Boolean);
}

/** The name of the mate pattern (position after the mate). */
export function matePattern(after, mateMove) {
  const loser = after.turn();
  const k = findKing(after, loser);
  if (!k) return '';
  const around = [];
  for (let df = -1; df <= 1; df++) {
    for (let dr = -1; dr <= 1; dr++) {
      if (!df && !dr) continue;
      const sq = toSq(fileOf(k) + df, rankOf(k) + dr);
      if (sq) around.push(sq);
    }
  }
  const ownBlock = around.every((sq) => {
    const p = after.get(sq);
    return p && p.color === loser;
  });
  if (mateMove.piece === 'n' && ownBlock) return 'smothered mate';
  const homeRank = loser === 'w' ? 0 : 7;
  if ((mateMove.piece === 'r' || mateMove.piece === 'q') && rankOf(k) === homeRank && rankOf(mateMove.to) === homeRank) return 'back-rank mate';
  if (mateMove.piece === 'q' && around.includes(mateMove.to)) return 'queen mate next to the king';
  if (mateMove.piece === 'p') return 'pawn mate';
  return '';
}

/** Play out a line and return the verbose moves. */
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
 * Material balance for `color` along the line, cut right after the last exchange that is complete
 * (so the shown line ends where the material changed hands, not several quiet moves later).
 * A promoted piece that is captured later counts as a pawn, so the lists stay honest.
 * Returns { lost, gained, net, plies, promoted, oppPromoted, moves }.
 */
export function materialOutcome(fen, pv, color, maxPlies = 7) {
  const moves = simulatePV(fen, pv, maxPlies);
  const lost = [];
  const gained = [];
  let net = 0;
  let promoted = false;
  let oppPromoted = false;
  const promotedOn = new Set(); // squares holding a piece that was a pawn at the start of the line
  let snap = { lost: [], gained: [], net: 0, plies: 0, promoted: false, oppPromoted: false };
  moves.forEach((m, i) => {
    let changed = false;
    if (m.captured) {
      const t = promotedOn.has(m.to) ? 'p' : m.flags.includes('e') ? 'p' : m.captured;
      promotedOn.delete(m.to);
      if (m.color === color) {
        gained.push(t);
        net += VAL[t];
      } else {
        lost.push(t);
        net -= VAL[t];
      }
      changed = true;
    }
    if (promotedOn.has(m.from)) {
      promotedOn.delete(m.from);
      promotedOn.add(m.to);
    }
    if (m.promotion) {
      const d = VAL[m.promotion] - 1;
      net += m.color === color ? d : -d;
      if (m.color === color) promoted = true;
      else oppPromoted = true;
      promotedOn.add(m.to);
      changed = true;
    }
    if (!changed) return;
    const next = moves[i + 1];
    if (next && (next.captured || next.promotion)) return; // the exchange is still going on
    // The line ends on a capture: if the piece can be taken back, it is not a sure gain.
    if (!next && m.captured && i > 0) {
      const after = new Chess(m.after);
      if (after.moves({ verbose: true }).some((x) => x.to === m.to)) return;
    }
    snap = { lost: [...lost], gained: [...gained], net, plies: i + 1, promoted, oppPromoted };
  });
  return { ...snap, moves };
}

const SAME_VALUE = { n: 'b', b: 'n' };

/** Cancel out equal trades between two lists of pieces (a knight for a bishop counts as even). */
export function netPieces(gained, lost) {
  const g = [...gained];
  let l = [];
  for (const t of lost) {
    const i = g.indexOf(t);
    if (i >= 0) g.splice(i, 1);
    else l.push(t);
  }
  // then knight-for-bishop swaps
  l = l.filter((t) => {
    const i = SAME_VALUE[t] ? g.indexOf(SAME_VALUE[t]) : -1;
    if (i < 0) return true;
    g.splice(i, 1);
    return false;
  });
  return { gained: g, lost: l };
}
