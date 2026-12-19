// Recognises the "motifs" of a move: tactics, positional ideas and typical mistakes.
// Each motif: { t: type, w: weight, neg: true if it is bad for the mover, ...data }
import { Chess } from '../vendor/chess.js';
import {
  VAL, other, fileOf, rankOf, safeMove, pieces, findKing, material, mobility, hangingLoss,
  attackedBy, linePressure, pawnInfo, fileState, isOutpost, phase, undeveloped, shieldPawns,
  backRankWeak, matePattern,
} from './chesslib.js';

const CENTER = ['d4', 'e4', 'd5', 'e5'];
const WIDE_CENTER = ['c3', 'd3', 'e3', 'f3', 'c4', 'f4', 'c5', 'f5', 'c6', 'd6', 'e6', 'f6'];

const key = (x) => `${x.kind}:${x.by}:${x.front.square}:${x.back.square}`;

/**
 * @param {string} fenBefore
 * @param {object|string} moveInput
 * @param {object} ctx { lastMove, myPrevMoves, repetition }
 */
export function analyzeMove(fenBefore, moveInput, ctx = {}) {
  const B = new Chess(fenBefore);
  const A = new Chess(fenBefore);
  const m = safeMove(A, moveInput);
  if (!m) return { m: null, motifs: [], A: null };
  const me = m.color;
  const opp = other(me);
  const moveNo = Number(fenBefore.split(' ')[5]);
  const ph = phase(B);
  const out = [];
  const add = (t, w, extra = {}) => out.push({ t, w, ...extra });

  // ---------- end of game
  if (A.isCheckmate()) {
    add('mate', 100, { pattern: matePattern(A, m) });
    return { m, motifs: out, A };
  }
  if (A.isStalemate()) add('stalemate', 90);
  else if (A.isInsufficientMaterial()) add('insufficient', 60);
  if (ctx.repetition) add('repetition', 60);

  // ---------- context: was it check? was it the only move?
  const legal = B.moves({ verbose: true });
  if (legal.length === 1) add('onlyMove', 70);
  if (B.inCheck()) {
    let how = 'king';
    if (m.piece !== 'k') how = m.captured ? 'captureChecker' : 'block';
    add('escapeCheck', 25, { how });
  }

  // ---------- material
  if (m.promotion) add('promote', 60, { piece: m.promotion, under: m.promotion !== 'q' });
  const afterLossMoved = hangingLoss(A, m.to);
  const recapture = !!(ctx.lastMove && ctx.lastMove.captured && ctx.lastMove.to === m.to && m.captured);
  if (m.captured) {
    const matBefore = material(B, me) - material(B, opp);
    if (m.flags.includes('e')) add('enpassant', 20);
    else if (recapture) add('recapture', 30, { piece: m.captured, sq: m.to });
    else if (VAL[m.captured] === VAL[m.piece] && afterLossMoved > 0) {
      add('trade', 18, { piece: m.captured, sq: m.to });
      if (matBefore >= 2) add('tradeAhead', 14);
      if (matBefore <= -2) add('tradeBehind', 12, { neg: true });
    } else if (VAL[m.captured] > VAL[m.piece] && afterLossMoved > 0) add('winExchange', 40, { piece: m.captured, sq: m.to, mover: m.piece });
    else add('capture', 20 + VAL[m.captured] * 4, { piece: m.captured, sq: m.to });
    if (m.piece === 'b' && m.captured === 'n' && pieces(B, me).filter((p) => p.type === 'b').length === 2) add('givePair', 6, { neg: true });
  }

  // ---------- check
  if (A.inCheck()) {
    const ks = findKing(A, opp);
    const checkers = A.attackers(ks, me);
    if (checkers.length >= 2) add('doubleCheck', 35);
    else if (checkers[0] && checkers[0] !== m.to) add('discoveredCheck', 35, { piece: A.get(checkers[0]).type });
    else add('check', 12);
  }

  // ---------- new attacks by the moved piece (fork / attack)
  const targets = [];
  for (const t of attackedBy(A, m.to)) {
    if (t.type === 'k') continue;
    if (B.get(m.from) && B.attackers(t.square, me).includes(m.from) && m.piece !== 'p') continue;
    const defended = A.attackers(t.square, opp).length > 0;
    if (!defended || VAL[t.type] > VAL[m.piece]) targets.push({ piece: t.type, sq: t.square });
  }
  if (A.inCheck() && targets.length >= 1 && m.piece !== 'p') add('fork', 45, { targets: [{ piece: 'k' }, ...targets] });
  else if (targets.length >= 2) add('fork', 45, { targets });
  else if (targets.length === 1 && !m.captured) add('attack', 14 + VAL[targets[0].piece], targets[0]);

  // ---------- atac descoperit
  if (!A.inCheck() || !out.some((x) => x.t === 'discoveredCheck')) {
    for (const p of pieces(A, me)) {
      if (p.square === m.to || !'bqr'.includes(p.type)) continue;
      for (const t of attackedBy(A, p.square)) {
        if (t.type === 'k') continue;
        if (B.attackers(t.square, me).includes(p.square)) continue;
        const defended = A.attackers(t.square, opp).length > 0;
        if (!defended || VAL[t.type] > VAL[p.type]) {
          add('discovered', 35, { piece: p.type, target: t.type, sq: t.square });
          break;
        }
      }
      if (out.some((x) => x.t === 'discovered')) break;
    }
  }

  // ---------- pins and skewers
  const beforeLines = new Set(linePressure(B, me).map(key));
  const meaningfulPin = (x) => x.absolute ? x.front.type !== 'p' || x.byType !== 'q' : x.front.type !== 'p' && VAL[x.back.type] >= 5;
  for (const x of linePressure(A, me)) {
    if (beforeLines.has(key(x))) continue;
    if (x.kind === 'pin' && !meaningfulPin(x)) continue;
    if (x.kind === 'pin' && out.some((y) => y.t === 'pin' && y.pinnedSq === x.front.square)) continue;
    if (x.kind === 'pin') add('pin', x.absolute ? 30 : 22, { pinned: x.front.type, pinnedSq: x.front.square, behind: x.back.type, absolute: x.absolute });
    else add('skewer', 35, { front: x.front.type, back: x.back.type, frontSq: x.front.square });
  }
  // atac asupra unei piese legate
  // (pins made by the moved piece itself are already reported as 'pin')
  const oppPinned = linePressure(A, me).filter((x) => x.kind === 'pin' && x.by !== m.to).map((x) => x.front.square);
  for (const t of attackedBy(A, m.to)) {
    if (oppPinned.includes(t.square) && VAL[t.type] > (m.piece === 'p' ? 1 : VAL[m.piece] - 1)) {
      add('hitPinned', 34, { piece: t.type, sq: t.square });
      break;
    }
  }
  // walking into a pin?
  const oppLinesBefore = new Set(linePressure(B, opp).map(key));
  for (const x of linePressure(A, opp)) {
    if (oppLinesBefore.has(key(x))) continue;
    if (x.kind === 'pin' && meaningfulPin(x) && x.front.type !== 'p') {
      add('getPinned', 22, { neg: true, pinned: x.front.type, pinnedSq: x.front.square, behind: x.back.type, absolute: x.absolute });
      break;
    }
    if (x.kind === 'skewer') {
      add('getSkewered', 30, { neg: true, front: x.front.type, back: x.back.type });
      break;
    }
  }

  // ---------- removing the defender
  if (m.captured) {
    for (const p of pieces(A, opp)) {
      if (p.type === 'k' || p.type === 'p') continue;
      const before = hangingLoss(B, p.square);
      const after = hangingLoss(A, p.square);
      if (before === 0 && after >= 3) {
        add('removeDefender', 30, { piece: p.type, sq: p.square });
        break;
      }
    }
  }

  // ---------- saving / defending
  if (!m.captured && m.piece !== 'k' && hangingLoss(B, m.from) >= 1 && afterLossMoved === 0) add('escape', 22, { piece: m.piece });
  if (!m.captured) {
    for (const p of pieces(B, me)) {
      if (p.square === m.from || p.type === 'k') continue;
      const now = A.get(p.square);
      if (!now || now.color !== me) continue;
      if (hangingLoss(B, p.square) >= 1 && hangingLoss(A, p.square) === 0) {
        add('defend', 18, { piece: p.type, sq: p.square });
        break;
      }
    }
  }

  // ---------- dezvoltare, centru, rege
  if (/[kq]/.test(m.flags)) add('castle', 22, { side: m.flags.includes('k') ? 'kingside' : 'queenside' });
  else if (m.piece === 'k') {
    const rights = B.getCastlingRights(me);
    if ((rights.k || rights.q) && ph !== 'endgame') add('loseCastle', 20, { neg: true });
    else if (ph === 'endgame') {
      const dist = (sq) => Math.max(Math.abs(fileOf(sq) - 3.5), Math.abs(rankOf(sq) - 3.5));
      if (dist(m.to) < dist(m.from)) add('kingActive', 16);
    }
  } else if (m.piece === 'r' && ph !== 'endgame') {
    const rights = B.getCastlingRights(me);
    const home = me === 'w' ? '1' : '8';
    if ((m.from === `h${home}` && rights.k) || (m.from === `a${home}` && rights.q)) add('loseCastleSide', 6, { neg: true });
  }

  if ((m.piece === 'n' || m.piece === 'b') && m.from[1] === (me === 'w' ? '1' : '8') && ph !== 'endgame') add('develop', 14, { piece: m.piece });
  if (m.piece === 'b' && ['g2', 'b2', 'g7', 'b7'].includes(m.to) && m.from[1] === (me === 'w' ? '1' : '8')) add('fianchetto', 10);
  if (m.piece === 'p' && moveNo <= 12 && !m.captured) {
    if (CENTER.includes(m.to)) add('center', 12);
    else if (['c4', 'c5', 'f4', 'f5'].includes(m.to)) add('centerFight', 9);
  }
  if (['n', 'b', 'q'].includes(m.piece) && !CENTER.includes(m.from) && !WIDE_CENTER.includes(m.from) && (CENTER.includes(m.to) || WIDE_CENTER.includes(m.to)) && !m.captured && !out.some((x) => x.t === 'develop')) {
    add('centralize', 7, { piece: m.piece });
  }

  // queen out early
  if (m.piece === 'q' && moveNo <= 7 && !m.captured && undeveloped(B, me) >= 3) add('queenEarly', 14, { neg: true });
  // same piece twice in the opening
  if (moveNo <= 10 && !m.captured && m.piece !== 'p' && m.piece !== 'k' && undeveloped(B, me) >= 2 && !out.some((x) => x.t === 'escape')) {
    if ((ctx.myPrevMoves || []).some((pm) => pm.to === m.from)) add('samePieceTwice', 12, { neg: true, piece: m.piece });
  }
  // knight on the rim
  if (m.piece === 'n' && (m.to[0] === 'a' || m.to[0] === 'h') && !m.captured) add('knightRim', 8, { neg: true });
  // knight on an outpost
  if (m.piece === 'n' && isOutpost(A, m.to, me)) add('outpost', 16, { sq: m.to });
  // rook on an open file / the 7th rank
  if (m.piece === 'r' && !/[kq]/.test(m.flags)) {
    const st = fileState(A, fileOf(m.to), me);
    if (st === 'open' && fileState(B, fileOf(m.from), me) !== 'open') add('openFile', 13, { file: m.to[0] });
    else if (st === 'semi' && fileOf(m.to) !== fileOf(m.from)) add('semiOpenFile', 9, { file: m.to[0] });
    if (rankOf(m.to) === (me === 'w' ? 6 : 1)) add('seventh', 15);
  }

  // scutul regelui
  const shieldBefore = shieldPawns(B, me);
  if (m.piece === 'p' && shieldBefore.includes(m.from)) {
    const luft = (m.to[0] === 'h' || m.to[0] === 'a') && Math.abs(rankOf(m.to) - rankOf(m.from)) === 1 && backRankWeak(B, me);
    if (luft) add('luft', 10);
    else if (ph !== 'endgame') add('weakenKing', 16, { neg: true, sq: m.from });
  }

  // pawn structure
  const pb = pawnInfo(B, me);
  const pa = pawnInfo(A, me);
  if (pa.passed.length > pb.passed.length) add('createPassed', 18);
  else if (m.piece === 'p' && pa.passed.includes(m.to) && !m.promotion) add('pushPassed', 14 + rankOf(me === 'w' ? m.to : `${m.to[0]}${9 - Number(m.to[1])}`) * 2);
  if (pa.doubled > pb.doubled) add('doubled', 8, { neg: true });
  if (pa.isolated.length > pb.isolated.length) add('isolated', 7, { neg: true });
  const ob = pawnInfo(B, opp);
  const oa = pawnInfo(A, opp);
  if (oa.doubled > ob.doubled) add('oppDoubled', 7);

  // activitate
  const mobB = mobility(B, me);
  const mobA = mobility(A, me);
  if (mobB !== null && mobA !== null && !A.inCheck()) {
    if (mobA - mobB >= 7) add('activate', 6, { gain: mobA - mobB });
    else if (mobB - mobA >= 7 && !m.captured && !out.some((x) => ['escape', 'castle', 'defend'].includes(x.t))) add('passive', 6, { neg: true, loss: mobB - mobA });
  }

  // ---------- material mistakes
  const capVal = m.captured ? VAL[m.captured] : 0;
  if (m.piece !== 'k' && afterLossMoved - capVal >= 1) add('hangs', 50 + VAL[m.piece] * 3, { neg: true, piece: m.piece, sq: m.to });
  for (const p of pieces(A, me)) {
    if (p.square === m.to || p.type === 'k') continue;
    const now = hangingLoss(A, p.square);
    if (now >= (p.type === 'p' ? 1 : 2) && hangingLoss(B, p.square) === 0) {
      add('leaves', p.type === 'p' ? 14 : 40 + VAL[p.type] * 2, { neg: true, piece: p.type, sq: p.square });
    }
  }
  if (backRankWeak(A, me) && !backRankWeak(B, me) && ph !== 'opening') add('backRank', 12, { neg: true });

  out.sort((a, b) => b.w - a.w);
  return { m, motifs: out, A };
}
