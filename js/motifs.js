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

/**
 * The piece on `sq` (its side to move) has no move that keeps it: every quiet move leaves it en prise.
 * With quietOnly, captures don't count as escapes (used for desperado: what if it doesn't capture?).
 */
function noSafeSquare(pos, sq, quietOnly = false) {
  const p = pos.get(sq);
  if (!p || pos.turn() !== p.color) return false;
  for (const mv of pos.moves({ square: sq, verbose: true })) {
    if (mv.captured && quietOnly) continue;
    if (mv.captured && VAL[mv.captured] >= VAL[p.type]) return false;
    const c = new Chess(pos.fen());
    c.move(mv);
    if (hangingLoss(c, mv.to) < 2) return false;
  }
  return true;
}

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
  // Taking back on the square where you were just captured (and not winning more than you lost).
  const recapture = !!(ctx.lastMove && ctx.lastMove.captured && ctx.lastMove.to === m.to && m.captured && VAL[m.captured] <= VAL[ctx.lastMove.captured]);
  if (m.captured) {
    const matBefore = material(B, me) - material(B, opp);
    if (m.flags.includes('e')) add('enpassant', 20);
    else if (recapture) add('recapture', 30, { piece: m.captured, sq: m.to, partial: VAL[m.captured] < VAL[ctx.lastMove.captured] });
    else if (VAL[m.captured] === VAL[m.piece] && afterLossMoved > 0) {
      add('trade', 18, { piece: m.captured, sq: m.to });
      if (matBefore >= 2) add('tradeAhead', 14);
      if (matBefore <= -2) add('tradeBehind', 12, { neg: true });
    } else if (VAL[m.captured] > VAL[m.piece] && afterLossMoved > 0) add('winExchange', 40, { piece: m.captured, sq: m.to, mover: m.piece });
    else add('capture', 30 + VAL[m.captured] * 4, { piece: m.captured, sq: m.to });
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
  // A target only counts if taking it would really win material (static exchange), and a fork only
  // counts if the forking piece itself can't simply be taken.
  const forkerSafe = afterLossMoved === 0;
  const targets = [];
  for (const t of attackedBy(A, m.to)) {
    if (t.type === 'k') continue;
    if (B.get(m.from) && B.attackers(t.square, me).includes(m.from) && m.piece !== 'p') continue;
    if (hangingLoss(A, t.square) >= 1 || VAL[t.type] > VAL[m.piece]) targets.push({ piece: t.type, sq: t.square });
  }
  const bigTargets = targets.filter((t) => t.piece !== 'p');
  if (A.inCheck() && bigTargets.length >= 1 && m.piece !== 'p' && forkerSafe && !A.isCheckmate()) add('fork', 45, { targets: [{ piece: 'k' }, ...bigTargets] });
  else if (bigTargets.length >= 2 && (forkerSafe || m.piece === 'p')) add('fork', 45, { targets: bigTargets });
  else if (targets.length >= 1 && !m.captured) {
    const t = [...targets].sort((x, y) => VAL[y.piece] - VAL[x.piece])[0];
    add('attack', 14 + VAL[t.piece], t);
  }

  // ---------- discovered attack: a line piece that now hits something it could not reach before
  if (!out.some((x) => x.t === 'discoveredCheck' || x.t === 'doubleCheck')) {
    for (const p of pieces(A, me)) {
      if (p.square === m.to || !'bqr'.includes(p.type)) continue;
      for (const t of attackedBy(A, p.square)) {
        if (t.type === 'k' || t.square === m.to) continue;
        if (B.attackers(t.square, me).includes(p.square)) continue;
        if (hangingLoss(A, t.square) >= (t.type === 'p' ? 1 : 2) || VAL[t.type] > VAL[p.type]) {
          add('discovered', 35, { piece: p.type, target: t.type, sq: t.square });
          break;
        }
      }
      if (out.some((x) => x.t === 'discovered')) break;
    }
  }

  // ---------- pins and skewers
  // A line only matters if the piece in front can't simply take the attacker without losing material.
  const harmless = (pos, x, owner) => {
    const front = pos.get(x.front.square);
    const canTake = pos.turn() !== owner
      ? pos.moves({ square: x.front.square, verbose: true }).some((mv) => mv.to === x.by)
      : false;
    if (!canTake) return false;
    const byDefended = pos.attackers(x.by, owner).length > 0;
    return !byDefended || VAL[front.type] <= VAL[x.byType];
  };
  const frozen = (x) => {
    const diag = fileOf(x.by) !== fileOf(x.front.square) && rankOf(x.by) !== rankOf(x.front.square);
    const t = x.front.type;
    return t === 'n' || (t === 'b' && !diag) || (t === 'r' && diag);
  };
  const meaningfulPin = (x) => x.front.type !== 'p' && (x.absolute || VAL[x.back.type] >= 5);
  const beforeLines = new Set(linePressure(B, me).map(key));
  const myLines = linePressure(A, me);
  for (const x of myLines) {
    if (beforeLines.has(key(x))) continue;
    if (x.kind === 'pin' && !meaningfulPin(x)) continue;
    if (harmless(A, x, me) || hangingLoss(A, x.by) >= 2) continue;
    if (x.kind === 'pin' && out.some((y) => y.t === 'pin' && y.pinnedSq === x.front.square)) continue;
    if (x.kind === 'pin') add('pin', x.absolute ? 30 : 22, { pinned: x.front.type, pinnedSq: x.front.square, behind: x.back.type, absolute: x.absolute, frozen: frozen(x), by: x.by });
    else if (x.back.type !== 'p' && (A.attackers(x.back.square, opp).length === 0 || VAL[x.back.type] > VAL[x.byType])) {
      add('skewer', 35, { front: x.front.type, back: x.back.type, frontSq: x.front.square });
    }
  }
  // attacking a pinned piece (pinned by something other than the piece that just moved)
  const oppPinned = myLines.filter((x) => x.kind === 'pin' && x.by !== m.to && x.front.type !== 'p' && !harmless(A, x, me));
  for (const t of attackedBy(A, m.to)) {
    const pinX = oppPinned.find((x) => x.front.square === t.square);
    if (pinX && VAL[t.type] > (m.piece === 'p' ? 1 : VAL[m.piece] - 1) && !out.some((y) => y.t === 'pin' && y.pinnedSq === t.square)) {
      add('hitPinned', 34, { piece: t.type, sq: t.square, absolute: pinX.absolute, behind: pinX.back.type, pawn: m.piece === 'p' });
      break;
    }
  }
  // walking into a pin?
  const oppLinesBefore = new Set(linePressure(B, opp).map(key));
  for (const x of linePressure(A, opp)) {
    if (oppLinesBefore.has(key(x))) continue;
    if (x.kind === 'pin' && meaningfulPin(x)) {
      add('getPinned', 22, { neg: true, pinned: x.front.type, pinnedSq: x.front.square, behind: x.back.type, absolute: x.absolute });
      break;
    }
    if (x.kind === 'skewer' && x.back.type !== 'p') {
      add('getSkewered', 30, { neg: true, front: x.front.type, back: x.back.type });
      break;
    }
  }

  // ---------- removing the defender: the piece just taken was guarding something that now falls
  if (m.captured) {
    for (const p of pieces(A, opp)) {
      if (p.type === 'k' || p.type === 'p') continue;
      if (!B.attackers(p.square, opp).includes(m.to)) continue;
      if (!A.attackers(p.square, me).some((s) => s !== m.to) || A.attackers(p.square, opp).length) continue;
      if (hangingLoss(B, p.square) === 0 && hangingLoss(A, p.square) >= 2) {
        add('removeDefender', 30, { piece: p.type, sq: p.square });
        break;
      }
    }
  }

  // ---------- trapping a piece: it is attacked and every square it can go to loses it too
  if (!A.inCheck() && !B.inCheck()) {
    const pinnedNow = new Set(myLines.filter((x) => x.kind === 'pin').map((x) => x.front.square));
    for (const p of pieces(A, opp)) {
      if ('kp'.includes(p.type) || pinnedNow.has(p.square)) continue;
      if (hangingLoss(A, p.square) < 2 || hangingLoss(B, p.square) >= 2) continue;
      if (noSafeSquare(A, p.square)) {
        add('trap', 38, { piece: p.type, sq: p.square });
        break;
      }
    }
  }

  // ---------- desperado: a piece that was trapped anyway takes something on its way out
  if (m.captured && m.piece !== 'k' && VAL[m.captured] < VAL[m.piece] && !recapture
    && hangingLoss(B, m.from) >= 2 && afterLossMoved >= VAL[m.piece] - 1 && noSafeSquare(B, m.from, true)) {
    add('desperado', 24, { piece: m.piece });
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
  if (m.piece === 'b' && !m.captured && ph !== 'endgame' && ['g2', 'b2', 'g7', 'b7'].includes(m.to) && m.from[1] === (me === 'w' ? '1' : '8')) add('fianchetto', 10);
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
    // Follow the piece back through your moves to count how often it has moved already.
    let at = m.from;
    let times = 0;
    for (const pm of [...(ctx.myPrevMoves || [])].reverse()) {
      if (pm.to !== at) continue;
      at = pm.from;
      times++;
    }
    if (times) add('samePieceTwice', 12, { neg: true, piece: m.piece, again: times > 1 });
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
    const luft = (m.to[0] === 'h' || m.to[0] === 'a') && Math.abs(rankOf(m.to) - rankOf(m.from)) === 1 && backRankWeak(B, me) && !backRankWeak(A, me);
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
  if (mobB !== null && mobA !== null && !A.inCheck() && !m.captured && !m.promotion && !B.inCheck()) {
    if (mobA - mobB >= 7) add('activate', 6, { gain: mobA - mobB });
    else if (mobB - mobA >= 7 && !m.captured && !out.some((x) => ['escape', 'castle', 'defend'].includes(x.t))) add('passive', 6, { neg: true, loss: mobB - mobA });
  }

  // ---------- material mistakes
  const capVal = m.captured ? VAL[m.captured] : 0;
  if (m.piece !== 'k' && afterLossMoved - capVal >= 1 && !out.some((x) => x.t === 'desperado')) add('hangs', 50 + VAL[m.piece] * 3, { neg: true, piece: m.piece, sq: m.to });
  for (const p of pieces(A, me)) {
    if (p.square === m.to || p.type === 'k') continue;
    const now = hangingLoss(A, p.square);
    if (now >= (p.type === 'p' ? 1 : 2) && hangingLoss(B, p.square) === 0) {
      add('leaves', p.type === 'p' ? 14 : 40 + VAL[p.type] * 2, { neg: true, piece: p.type, sq: p.square, guarded: A.attackers(p.square, me).length > 0 });
    }
  }
  const oppHeavy = pieces(A, opp).some((p) => p.type === 'r' || p.type === 'q');
  if (oppHeavy && backRankWeak(A, me) && !backRankWeak(B, me) && ph !== 'opening') add('backRank', 12, { neg: true });

  // ---------- endgame ideas
  const onlyKP = pieces(A).every((p) => p.type === 'k' || p.type === 'p');
  if (onlyKP && m.piece === 'k') {
    // Opposition: kings face each other with one square between them, and the opponent must give way.
    const ok = findKing(A, opp);
    const df = Math.abs(fileOf(m.to) - fileOf(ok));
    const dr = Math.abs(rankOf(m.to) - rankOf(ok));
    const mid = String.fromCharCode(97 + (fileOf(m.to) + fileOf(ok)) / 2) + ((rankOf(m.to) + rankOf(ok)) / 2 + 1);
    if (((df === 0 && dr === 2) || (dr === 0 && df === 2)) && !A.get(mid) && A.moves({ verbose: true }).every((x) => x.piece === 'k')) add('opposition', 16);
  }
  if (m.piece === 'r' && !m.captured) {
    // A rook behind a passed pawn (yours, to push it; mine, to stop it).
    const behind = (pawnSq, color) => {
      if (fileOf(pawnSq) !== fileOf(m.to)) return false;
      const up = color === 'w' ? 1 : -1;
      if ((rankOf(pawnSq) - rankOf(m.to)) * up <= 0) return false;
      for (let r = rankOf(m.to) + up; r !== rankOf(pawnSq); r += up) if (A.get(String.fromCharCode(97 + fileOf(pawnSq)) + (r + 1))) return false;
      return true;
    };
    const wasBehind = (pawnSq) => fileOf(m.from) === fileOf(pawnSq);
    const myP = pawnInfo(A, me).passed.find((sq) => behind(sq, me) && !wasBehind(sq));
    const theirP = pawnInfo(A, opp).passed.find((sq) => behind(sq, opp) && !wasBehind(sq));
    if (myP) add('rookBehind', 15, { whose: 'own', sq: myP });
    else if (theirP) add('rookBehind', 15, { whose: 'opp', sq: theirP });
  }
  if (m.captured) {
    // Trading down into opposite-coloured bishops: famous for being drawish.
    const only = (c) => pieces(A, c).filter((p) => p.type !== 'k' && p.type !== 'p');
    const mine = only(me);
    const theirs = only(opp);
    const sqColor = (sq) => (fileOf(sq) + rankOf(sq)) % 2;
    if (mine.length === 1 && theirs.length === 1 && mine[0].type === 'b' && theirs[0].type === 'b' && sqColor(mine[0].square) !== sqColor(theirs[0].square)) {
      const diff = material(A, me) - material(A, opp);
      add('oppBishops', 14, { ahead: diff >= 1, behind: diff <= -1, neg: diff >= 1 });
    }
  }

  out.sort((a, b) => b.w - a.w);
  return { m, motifs: out, A };
}
