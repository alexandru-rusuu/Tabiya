// Explanations in English. The speaker is always Tabiya: "you" = the player, "I" = Tabiya.
import { Chess } from '../vendor/chess.js';
import { VAL, other, uciToObj, uciToSan, safeMove, materialOutcome, netPieces, hangingLoss, material } from './chesslib.js';
import { analyzeMove } from './motifs.js';
import { mateFor, formatScore, moverWin } from './analysis.js';

// ------------------------------------------------------------------ grammar
const NAMES = {
  p: { n: 'pawn', pl: 'pawns' },
  n: { n: 'knight', pl: 'knights' },
  b: { n: 'bishop', pl: 'bishops' },
  r: { n: 'rook', pl: 'rooks' },
  q: { n: 'queen', pl: 'queens' },
  k: { n: 'king', pl: 'kings' },
};
export const art = (t) => `the ${NAMES[t].n}`;
export const indef = (t) => `a ${NAMES[t].n}`;
const name = (t) => NAMES[t].n;

/** "your knight" / "my queen" */
export function poss(t, whose) {
  return `${whose === 'mine' ? 'my' : 'your'} ${NAMES[t].n}`;
}

const WORDS = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'];
function countOf(t, k) {
  if (k === 1) return indef(t);
  return `${WORDS[k] || k} ${NAMES[t].pl}`;
}

export function joinAnd(parts) {
  parts = [...new Set(parts.filter(Boolean))];
  if (parts.length <= 1) return parts[0] || '';
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`;
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/** Joins whole clauses: "A, and B" / "A, B, and C". */
function joinClauses(parts) {
  parts = [...new Set(parts.filter(Boolean))];
  if (parts.length <= 1) return parts[0] || '';
  return `${parts.slice(0, -1).join(', ')}, and ${parts[parts.length - 1]}`;
}

export function listPieces(types) {
  const c = {};
  types.forEach((t) => (c[t] = (c[t] || 0) + 1));
  return joinAnd(['q', 'r', 'b', 'n', 'p'].filter((t) => c[t]).map((t) => countOf(t, c[t])));
}

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const b = (s) => `<b>${s}</b>`;

/** Formatted line: "12. Nxe5 dxe5 13. Qh5" */
export function formatLine(fen, pv, n) {
  const more = n > 9 && pv.length > 9;
  n = Math.min(n, 9);
  const c = new Chess(fen);
  let moveNo = Number(fen.split(' ')[5]);
  const out = [];
  pv.slice(0, n).forEach((u, i) => {
    const turn = c.turn();
    const m = safeMove(c, uciToObj(u));
    if (!m) return;
    if (turn === 'w') out.push(`${moveNo}. ${m.san}`);
    else out.push(i === 0 ? `${moveNo}… ${m.san}` : m.san);
    if (turn === 'b') moveNo++;
  });
  return out.length ? `<span class="line">${out.join(' ')}${more ? ' …' : ''}</span>` : '';
}

/** How a position looks for someone, in words. */
export function winLabel(win) {
  if (win >= 97) return 'winning';
  if (win >= 80) return 'much better';
  if (win >= 62) return 'better';
  if (win >= 38) return 'roughly equal';
  if (win >= 20) return 'worse';
  if (win >= 3) return 'much worse';
  return 'lost';
}

// ------------------------------------------------------------------ motifs -> text
const SKIP_WITH = {
  check: ['fork', 'mate', 'doubleCheck', 'discoveredCheck'],
  capture: ['winExchange', 'recapture', 'trade', 'enpassant', 'desperado'],
  develop: ['castle', 'fianchetto'],
  centralize: ['outpost', 'attack', 'fork', 'trap'],
  attack: ['fork', 'hitPinned', 'trap', 'pin', 'skewer'],
  activate: ['castle', 'develop', 'openFile', 'outpost', 'centralize', 'kingActive', 'center', 'rookBehind', 'seventh', 'semiOpenFile', 'escape', 'attack', 'fork', 'pin', 'promote'],
  hitPinned: ['fork'],
  removeDefender: ['fork', 'trap'],
  trap: ['fork'],
  kingActive: ['opposition'],
  pushPassed: ['promote'],
  semiOpenFile: ['rookBehind', 'seventh'],
  openFile: ['seventh'],
  samePieceTwice: ['queenEarly'],
};
const CAPTURES = ['capture', 'recapture', 'trade', 'winExchange', 'enpassant', 'desperado'];
const MATERIAL_NEG = ['hangs', 'leaves', 'getPinned', 'getSkewered'];

/** person: 'you' (the player's move) or 'me' (Tabiya's move). */
export function motifText(x, person) {
  const you = person === 'you';
  const own = you ? 'yours' : 'mine';
  const theirs = you ? 'mine' : 'yours';
  const Y = (a, m) => (you ? a : m);
  const pat = x.pattern ? ` (${x.pattern})` : '';
  switch (x.t) {
    case 'mate': return Y(`you deliver checkmate${pat}`, `I checkmate you${pat}`);
    case 'stalemate': return Y('you stalemate me (I have no legal move left), so it is a draw', 'I stalemate you, so it is a draw');
    case 'insufficient': return 'there is too little material left to mate, so it is a draw';
    case 'repetition': return Y('you repeat the position for the third time, so it is a draw', 'I repeat the position for the third time, so it is a draw');
    case 'onlyMove': return 'it was the only legal move';
    case 'escapeCheck':
      if (x.how === 'king') return Y('you get out of check by moving the king', 'I get out of check by moving the king');
      if (x.how === 'captureChecker') return Y('you get out of check by taking the checking piece', 'I get out of check by taking the checking piece');
      return Y('you block the check', 'I block the check');
    case 'promote': return Y(x.under ? `you underpromote the pawn to ${indef(x.piece)}` : `you promote the pawn to ${indef(x.piece)}`, `I promote my pawn to ${indef(x.piece)}`);
    case 'enpassant': return Y('you take my pawn en passant', 'I take your pawn en passant');
    case 'recapture':
      if (x.partial) return motifText({ ...x, t: 'capture' }, person); // a pawn for a knight is not "the material back"
      return Y(`you win the material back by taking ${poss(x.piece, theirs)}`, `I win the material back by taking ${poss(x.piece, theirs)}`);
    case 'trade': return Y(`you trade, taking ${poss(x.piece, theirs)}`, `I trade, taking ${poss(x.piece, theirs)}`);
    case 'tradeAhead': return Y('you simplify: when you are ahead in material, every trade brings you closer to winning', 'I simplify, because I am ahead in material');
    case 'tradeBehind': return Y('you trade pieces while behind in material, which lowers your chances', 'I trade pieces even though I am behind in material');
    case 'winExchange': return Y(`you win material: your ${name(x.mover)} for ${poss(x.piece, theirs)}`, `I win material: my ${name(x.mover)} for ${poss(x.piece, theirs)}`);
    case 'capture': return Y(`you take ${poss(x.piece, theirs)} on ${x.sq}`, `I take ${poss(x.piece, theirs)} on ${x.sq}`);
    case 'givePair': return Y('you give up the bishop pair', 'I give up the bishop pair');
    case 'doubleCheck': return Y('you give double check, so the king has to move', 'I give you double check, so your king has to move');
    case 'discoveredCheck': return Y(`you give a discovered check with ${art(x.piece)}`, `I give you a discovered check with ${art(x.piece)}`);
    case 'check': return Y('you give check', 'I give you check');
    case 'fork': {
      const list = joinAnd(x.targets.map((t) => (t.sq ? `${poss(t.piece, theirs)} on ${t.sq}` : poss(t.piece, theirs))));
      return Y(`you fork: you attack ${list} at the same time`, `I fork: I attack ${list} at the same time`);
    }
    case 'attack': return Y(`you attack ${poss(x.piece, theirs)} on ${x.sq}`, `I attack ${poss(x.piece, theirs)} on ${x.sq}`);
    case 'discovered': return Y(`you uncover an attack: now ${poss(x.piece, own)} hits ${poss(x.target, theirs)}`, `I uncover an attack: now ${poss(x.piece, own)} hits ${poss(x.target, theirs)}`);
    case 'pin': {
      const tail = x.absolute ? (x.frozen ? ' king, so it can\'t move' : ' king') : ` ${name(x.behind)}`;
      return Y(`you pin ${poss(x.pinned, theirs)} to my${tail}`, `I pin ${poss(x.pinned, theirs)} to your${tail}`);
    }
    case 'skewer': return Y(`you skewer: ${poss(x.front, theirs)} has to move and leaves ${poss(x.back, theirs)} behind it exposed`, `I skewer: ${poss(x.front, theirs)} has to move and leaves ${poss(x.back, theirs)} behind it exposed`);
    case 'hitPinned': {
      const why = x.absolute ? 'it is pinned to the king' : `it is pinned to ${poss(x.behind, theirs)}`;
      return Y(`you attack ${poss(x.piece, theirs)} on ${x.sq}${x.pawn ? ' with a pawn' : ''}, and it can't simply step away because ${why}`,
        `I attack ${poss(x.piece, theirs)} on ${x.sq}${x.pawn ? ' with a pawn' : ''}, and it can't simply step away because ${why}`);
    }
    case 'trap': return Y(`you trap ${poss(x.piece, theirs)} on ${x.sq}: it is attacked and has no safe square`, `I trap ${poss(x.piece, theirs)} on ${x.sq}: it is attacked and has no safe square`);
    case 'desperado': return Y(`${poss(x.piece, own)} was lost anyway, so you grab something for it first`, `${poss(x.piece, own)} was lost anyway, so I grab something for it first`);
    case 'opposition': return Y('you take the opposition: the kings stand face to face and my king has to give way', 'I take the opposition, so your king has to give way');
    case 'rookBehind': return x.whose === 'own'
      ? Y('you put your rook behind your passed pawn, where it supports the pawn all the way', 'I put my rook behind my passed pawn')
      : Y('you put your rook behind my passed pawn, the best place to stop it', 'I put my rook behind your passed pawn');
    case 'oppBishops':
      if (x.ahead) return Y('you trade into opposite-coloured bishops, which are often a draw even with extra pawns', 'I trade into opposite-coloured bishops, which are often drawn');
      if (x.behind) return Y('you trade into opposite-coloured bishops, which gives you good drawing chances', 'I trade into opposite-coloured bishops, which gives me drawing chances');
      return Y('the bishops left are on opposite colours, which makes a draw more likely', 'the bishops left are on opposite colours, which makes a draw more likely');
    case 'getPinned': return Y(`you walk into a pin: ${poss(x.pinned, own)} is now pinned to ${x.absolute ? 'your king' : poss(x.behind, own)}`, `I walk into a pin: ${poss(x.pinned, own)} is pinned to ${x.absolute ? 'my king' : poss(x.behind, own)}`);
    case 'getSkewered': return Y(`you line up ${poss(x.front, own)} and ${poss(x.back, own)} on one line, ready for a skewer`, 'I line up my pieces');
    case 'removeDefender': return Y(`you remove the defender: ${poss(x.piece, theirs)} on ${x.sq} is no longer protected`, `I remove the defender: ${poss(x.piece, theirs)} on ${x.sq} is no longer protected`);
    case 'escape': return Y(`you move ${poss(x.piece, own)} out of danger`, `I move ${poss(x.piece, own)} out of danger`);
    case 'defend': return Y(`you defend ${poss(x.piece, own)} on ${x.sq}`, `I defend ${poss(x.piece, own)} on ${x.sq}`);
    case 'castle': return Y(`you castle ${x.side} and tuck your king away`, `I castle ${x.side} to tuck my king away`);
    case 'loseCastle': return Y('you move the king and lose the right to castle', 'I move my king');
    case 'loseCastleSide': return Y('you move the rook and lose castling on that side', 'I move my rook');
    case 'kingActive': return Y('you activate your king, a strong piece in the endgame', 'I activate my king, a strong piece in the endgame');
    case 'develop': return Y(`you develop ${poss(x.piece, own)}`, `I develop ${poss(x.piece, own)}`);
    case 'fianchetto': return Y('you fianchetto the bishop on the long diagonal', 'I fianchetto my bishop on the long diagonal');
    case 'center': return Y('you take the centre with a pawn', 'I take the centre with a pawn');
    case 'centerFight': return Y('you fight for the centre', 'I fight for the centre');
    case 'centralize': return Y(`you centralise ${poss(x.piece, own)}`, `I centralise ${poss(x.piece, own)}`);
    case 'queenEarly': return Y('you bring the queen out early, before developing your pieces', 'I bring my queen out early');
    case 'samePieceTwice': return Y(`you move ${poss(x.piece, own)} ${x.again ? 'yet again' : 'a second time'} in the opening instead of bringing a new piece into play`, `I move ${poss(x.piece, own)} again`);
    case 'knightRim': return Y('you put the knight on the rim, where it controls few squares', 'I put my knight on the rim');
    case 'outpost': return Y(`you plant the knight on the outpost on ${x.sq}, where my pawns can't chase it`, `I plant my knight on the outpost on ${x.sq}, where your pawns can't chase it`);
    case 'openFile': return Y(`you put the rook on the open ${x.file}-file`, `I put my rook on the open ${x.file}-file`);
    case 'semiOpenFile': return Y(`you put the rook on the half-open ${x.file}-file`, `I put my rook on the half-open ${x.file}-file`);
    case 'seventh': return Y('you put your rook on the 7th rank, deep in my camp', 'I put my rook deep in your camp');
    case 'luft': return Y('you make luft for the king, so you can\'t be mated on the back rank', 'I make luft for my king, so I can\'t be mated on the back rank');
    case 'weakenKing': return Y('you push a pawn in front of your king and weaken its shelter', 'I push a pawn in front of my king');
    case 'createPassed': return Y('you create a passed pawn', 'I create a passed pawn');
    case 'pushPassed': return Y('you push the passed pawn towards promotion', 'I push my passed pawn towards promotion');
    case 'doubled': return Y('you double your pawns', 'I double my pawns');
    case 'isolated': return Y('you are left with an isolated pawn', 'I am left with an isolated pawn');
    case 'oppDoubled': return Y('you spoil my pawn structure with doubled pawns', 'I spoil your pawn structure with doubled pawns');
    case 'activate': return Y('you activate your pieces', 'I activate my pieces');
    case 'passive': return Y('you put your pieces on passive squares', 'I retreat');
    case 'hangs': return Y(`you leave ${poss(x.piece, own)} hanging on ${x.sq}`, `I leave ${poss(x.piece, own)} hanging on ${x.sq}`);
    case 'leaves':
      if (x.guarded) return motifText({ ...x, t: 'hangs' }, person); // protected, but not enough
      return Y(`you leave ${poss(x.piece, own)} on ${x.sq} undefended`, `I leave ${poss(x.piece, own)} on ${x.sq} undefended`);
    case 'backRank': return Y('your king has no escape squares on the back rank', 'my king is stuck on the back rank');
    default: return '';
  }
}

function pickMotifs(motifs, { neg = false, max = 3 } = {}) {
  const list = motifs.filter((x) => !!x.neg === neg && x.t !== 'onlyMove');
  const ts = new Set(list.map((x) => x.t));
  const hasCapture = CAPTURES.some((t) => ts.has(t));
  const kept = list.filter((x) => !(SKIP_WITH[x.t] || []).some((t) => ts.has(t)))
    // "you get out of check by taking the checking piece" says nothing new next to "you take ..."
    .filter((x) => !(x.t === 'escapeCheck' && x.how === 'captureChecker' && hasCapture));
  // Lead with the capture: "you take my knight, and you fork ..." reads better than the other way round.
  kept.sort((a, b2) => (CAPTURES.includes(b2.t) ? 1 : 0) - (CAPTURES.includes(a.t) ? 1 : 0));
  const mate = kept.find((x) => x.t === 'mate');
  return (mate ? [mate] : kept).slice(0, max);
}

/**
 * Keep only the claims the engine's line backs up. `fen` is the position after the move, `pv` the
 * engine's continuation from there (the opponent moves first). A piece we call "hanging" must
 * actually be taken in the first moves of the line; a fork or trap must actually win something.
 */
function verified(motifs, fen, pv) {
  if (!pv?.length || !fen) return motifs;
  const line = [];
  const c = new Chess(fen);
  for (const u of pv.slice(0, 6)) {
    const mm = safeMove(c, uciToObj(u));
    if (!mm) break;
    line.push(mm);
  }
  const oppTakes = (sq) => line.slice(0, 4).some((mm, i) => i % 2 === 0 && mm.captured && mm.to === sq);
  const iTake = (squares) => line.some((mm, i) => i % 2 === 1 && mm.captured && squares.includes(mm.to));
  return motifs.filter((x) => {
    if (x.t === 'hangs' || x.t === 'leaves') return oppTakes(x.sq);
    if (line.length < 2) return true; // too short to confirm or refute a tactic
    if (x.t === 'trap') return iTake([x.sq]) || line.some((mm, i) => i % 2 === 1 && mm.captured === x.piece);
    if (x.t === 'fork') {
      const sqs = x.targets.filter((t) => t.sq).map((t) => t.sq);
      return iTake(sqs) || line.some((mm, i) => i % 2 === 1 && mm.captured && x.targets.some((t) => t.piece === mm.captured));
    }
    return true;
  });
}

export function motifsText(motifs, person, opts) {
  return joinClauses(pickMotifs(motifs, opts).map((x) => motifText(x, person)));
}

function genericMove(m, person) {
  const you = person === 'you';
  if (m.piece === 'p') return you ? `you push the pawn to ${m.to}` : `I push my pawn to ${m.to}`;
  if (m.piece === 'k') return you ? `you move the king to ${m.to}` : `I move my king to ${m.to}`;
  return you ? `you move your ${name(m.piece)} to ${m.to}` : `I move my ${name(m.piece)} to ${m.to}`;
}

/** What a move does, in words (with a generic fallback). */
export function describe(fen, move, person, ctx, pv) {
  const { m, motifs: raw, A } = analyzeMove(fen, move, ctx);
  if (!m) return { m, motifs: [], text: '' };
  const motifs = pv ? verified(raw, A.fen(), pv) : raw;
  const t = motifsText(motifs, person);
  return { m, motifs, text: t || genericMove(m, person) };
}

// ------------------------------------------------------------------ threats
/** What `color` would do if it could move again (the line comes from the position with the turn flipped). */
export function threatInfo(fenFlipped, line, color) {
  if (!line?.move) return null;
  const san = uciToSan(fenFlipped, line.move);
  const mate = mateFor(color, line.score);
  if (mate && mate <= 3) return { san, mate, move: line.move, text: mate === 1 ? `mate in one with ${b(san)}` : `mate in ${mate}, starting with ${b(san)}` };
  const out = materialOutcome(fenFlipped, line.pv, color, 5);
  const n = netPieces(out.gained, out.lost);
  if (out.net >= 2 && n.gained.length) {
    return { san, gain: n.gained, move: line.move, text: `${b(san)}, which wins ${listPieces(n.gained)}${n.lost.length ? ` for ${listPieces(n.lost)}` : ''}` };
  }
  return null;
}

// ------------------------------------------------------------------ lessons
export const LESSONS = {
  mateAllowed: 'When your king has few free squares, any check can be deadly. Before you move, look at every check your opponent could give.',
  ignoredThreat: 'After every opponent move, first ask "what do they want to do?", and only then look for your own plan.',
  hangs: 'The golden rule: before every move, ask yourself "what can my opponent take after this?".',
  fork: 'Watch out for pieces a knight\'s jump apart and for undefended pieces: they are perfect fork targets.',
  pin: 'Don\'t line up your king or queen with the opponent\'s bishops, rooks or queen: that is how pins happen.',
  skewer: 'Valuable pieces standing on the same line are vulnerable to skewers.',
  missed: 'When your opponent slips, look for forcing moves in this order: checks, captures, threats.',
  queenEarly: 'In the opening, develop knights and bishops first. A queen that comes out early wastes time running from attacks.',
  samePieceTwice: 'In the opening, every move should bring a new piece into play.',
  loseCastle: 'Castling is the fastest way to put your king in safety and activate your rook.',
  weakenKing: 'The pawns in front of a castled king are its shield: move them only for a clear reason.',
  knightRim: 'A knight on the rim controls only half the squares it would control in the centre.',
  structure: 'Doubled or isolated pawns become easy targets, especially in the endgame.',
  tradeBehind: 'When you are behind in material, avoid trades. When you are ahead, look for them.',
  backRank: 'One pawn move in front of the king (luft) prevents back-rank mates.',
  stalemate: 'When you are winning, always check that your opponent still has a legal move.',
  repetition: 'When you are ahead, avoid repeating the position: the third repetition is a draw.',
  passive: 'Active, centralised pieces with lots of moves are worth more than passive ones.',
  positional: 'Not every mistake loses material right away. Sometimes the better move simply keeps your pieces more active and your king safer.',
  endgameKing: 'In the endgame the king becomes an attacking piece: bring it towards the centre.',
  oppBishops: 'With opposite-coloured bishops, each side can blockade on its own colour, so extra pawns often are not enough to win.',
};

const lessonFor = (issue) => (LESSONS[issue] ? `<p class="lesson"><b>Lesson:</b> ${LESSONS[issue]}</p>` : '');

// ------------------------------------------------------------------ the player's move
const BAD_CLS = ['inaccuracy', 'mistake', 'blunder'];
const uciOf = (m) => m.from + m.to + (m.promotion || '');

/** Is the threat still on after the player's move? (the engine merely preferred something else) */
function threatStillOn(threat, fenAfter) {
  if (!threat?.move) return false;
  const c = new Chess(fenAfter);
  const mm = safeMove(c, uciToObj(threat.move));
  if (!mm) return false;
  if (threat.mate === 1) return c.isCheckmate();
  if (threat.mate) return false; // longer mates: trust the engine's verdict (handled by the caller)
  if (!mm.captured) return false;
  c.undo();
  return hangingLoss(c, mm.to) >= 2;
}

/**
 * Is "now you threaten X" true? `t` is what you would play if I passed, but I move next: a threat you
 * already had is not new, and one that my best capture or check wipes off the board is not a threat.
 */
function realThreat(t, c) {
  const works = (fen) => {
    const pos = new Chess(fen);
    const loot = hangingLoss(pos, t.move.slice(2, 4));
    const mm = safeMove(pos, uciToObj(t.move));
    if (!mm) return false;
    if (t.mate) return t.mate === 1 && pos.isCheckmate();
    return !!mm.captured && loot >= 2;
  };
  if (works(c.fenBefore) || c.pre.lines[0].move === t.move) return false; // you could have played it just now
  if (!c.postLine?.move) return true;
  const pos = new Chess(c.fenAfter);
  const reply = safeMove(pos, uciToObj(c.postLine.move));
  if (!reply || !(reply.captured || pos.inCheck())) return true;
  return works(pos.fen());
}

/**
 * c: { cls, move, fenBefore, fenAfter, pre, postLine, postScore, color, ctx, bookName, voice,
 *      second, threatBefore: {fen, line}, newThreat: {fen, line}, prevCoach: {san, negText}, repetition }
 * Returns { html, mood }.
 */
export function explainUserMove(c) {
  const { motifs: raw } = analyzeMove(c.fenBefore, c.move, { ...c.ctx, repetition: c.repetition });
  const motifs = verified(raw, c.fenAfter, c.postLine?.pv);
  const san = b(c.move.san);
  const did = motifsText(motifs, 'you') || genericMove(c.move, 'you');
  const best = c.pre.lines[0];
  const bestSan = uciToSan(c.fenBefore, best.move);
  const opp = other(c.color);
  const winBest = moverWin(c.color, best.score);
  const winAfter = moverWin(c.color, c.postScore);
  const v = c.voice;
  const P = [];
  let issue = null;

  const gameOver = motifs.some((x) => ['mate', 'stalemate', 'insufficient', 'repetition'].includes(x.t));
  const threatB = c.threatBefore ? threatInfo(c.threatBefore.fen, c.threatBefore.line, opp) : null;
  const refMove = c.postLine?.move;
  const ignored = !!(threatB && refMove && refMove === threatB.move);
  const forced = new Chess(c.fenBefore).moves().length === 1;
  const kept = c.postLine?.pv ? materialOutcome(c.fenBefore, [uciOf(c.move), ...c.postLine.pv], c.color, 8).net > -2 : true;
  const parried = !!(threatB && kept && !forced && !motifs.some((x) => x.t === 'desperado') && !ignored && !(threatB.mate && mateFor(opp, c.postScore)) && !threatStillOn(threatB, c.fenAfter));
  let myThreat = c.newThreat && !gameOver ? threatInfo(c.newThreat.fen, c.newThreat.line, c.color) : null;
  if (myThreat && !realThreat(myThreat, c)) myThreat = null;

  const negs = pickMotifs(motifs, { neg: true, max: 2 });
  const special = motifs.find((x) => ['stalemate', 'repetition', 'insufficient'].includes(x.t));
  const alreadyLost = winBest < 8;
  const alreadyWon = winBest > 96 && winAfter > 90;
  const bestMate = mateFor(c.color, best.score);
  const nowMate = mateFor(c.color, c.postScore);
  // Counted from before your move, like bestMate.
  const yourMate = motifs.some((x) => x.t === 'mate') ? 1 : nowMate + 1;
  let watchSkip = null; // a weakness already mentioned in the "better was" part

  switch (forced && c.cls !== 'book' ? 'forced' : c.cls) {
    case 'forced': // nothing to praise and nothing to blame
      P.push(`${san}: it was the only legal move.`);
      P.push(`${cap(did)}.`);
      break;
    case 'book':
      P.push(`${san} is a book move${c.bookName ? ` from the <i>${c.bookName}</i>` : ''}. ${v.say('book')}`);
      P.push(`${cap(did)}.`);
      break;
    case 'brilliant':
      P.push(`${san}!! ${v.say('brilliant')}`);
      P.push(`${cap(did)}.`);
      if (c.postLine?.pv?.length) P.push(`It looks like you are giving material away, but after ${formatLine(c.fenAfter, c.postLine.pv, 5)} your position is ${winLabel(winAfter)}.`);
      break;
    case 'great':
    {
      const cheer = v.say('great');
      P.push(`${san}! ${cheer}`);
      P.push(`${cap(did)}.`);
      if (c.second) {
        const sSan = uciToSan(c.fenBefore, c.second.move);
        const [then, now] = [winLabel(moverWin(c.color, c.second.score)), winLabel(winAfter)];
        const said = /only/i.test(cheer); // "The only good move, and you found it!"
        const contrast = then === now ? '' : `${b(sSan)}, for example, would have left you ${then}, and now you are ${now}.`;
        if (said) P.push(contrast);
        else P.push(contrast ? `It was the only good move: ${contrast}` : 'It was the only good move.');
      }
      break;
    }
    case 'best':
      P.push(`${san} is the best move. ${v.say('best')}`);
      P.push(`${cap(did)}.`);
      break;
    case 'excellent':
      P.push(`${san}: ${v.say('excellent')} ${cap(did)}.`);
      if (bestMate && nowMate) P.push(mateNote(bestSan, bestMate, yourMate));
      else if (winBest - winAfter >= 1) P.push(`The engine slightly preferred ${b(bestSan)}.`);
      break;
    case 'good': {
      P.push(`${san} is a good move: ${did}.`);
      if (bestMate && nowMate) P.push(mateNote(bestSan, bestMate, yourMate));
      else {
        const bp = betterPart(c, 'Slightly more precise was', motifs, { avoidOK: true });
        watchSkip = bp.avoided;
        P.push(bp.text);
      }
      break;
    }
    case 'miss':
      P.push(`${san}: ${v.say('miss')}`);
      if (c.prevCoach) P.push(`My previous move, ${b(c.prevCoach.san)}, was a mistake${c.prevCoach.negText ? `: ${c.prevCoach.negText}` : ''}.`);
      P.push(betterPart(c, 'You could have played', motifs, { emphasizeGain: true }).text);
      if (negs.length) P.push(`On top of that, ${motifsText(motifs, 'you', { neg: true, max: 2 })}.`);
      issue = 'missed';
      break;
    default: {
      const word = { inaccuracy: 'an inaccuracy', mistake: 'a mistake', blunder: 'a blunder' }[c.cls];
      const mark = { inaccuracy: '?!', mistake: '?', blunder: '??' }[c.cls];
      // "is an inaccuracy. A small inaccuracy." says it twice.
      const remark = v.say(c.cls);
      P.push(`${san}${mark} is ${word}.${/inaccura|imprecise|error|mistake/i.test(remark) ? '' : ` ${remark}`}`);
      if (alreadyLost) P.push('The position was already very difficult, so it matters less, but it is worth seeing what was better.');
      const missedMate = bestMate && !nowMate;
      if (special) {
        P.push(`The problem: ${motifText(special, 'you')}${winBest > 70 ? ', even though you were better' : ''}.`);
        issue = special.t === 'insufficient' ? 'positional' : special.t;
      } else {
        if (missedMate) {
          P.push(`You had a forced mate${bestMate > 1 ? ` in ${bestMate}` : ''} and let it go.`);
          issue = 'missed';
        }
        if (!missedMate || mateFor(opp, c.postScore) || winAfter < 60) {
          const posText = motifsText(motifs.filter((x) => !['activate', 'escapeCheck', 'check', 'onlyMove', 'centralize'].includes(x.t)), 'you', { max: 2 });
          if (posText && !negs.length && !missedMate) P.push(`The idea is clear (${posText}), but there is a problem.`);
          const ref = refutationPart(c, motifs, ignored ? threatB : null);
          P.push(ref.html);
          issue = issue || ref.issue;
        }
      }
      P.push(betterPart(c, 'Better was', motifs).text);
    }
  }

  if (special && !BAD_CLS.includes(c.cls)) {
    const t = motifText(special, 'you');
    if (winBest > 70 && (special.t === 'stalemate' || special.t === 'repetition')) {
      P.push(`Careful: ${t}, even though you were better!`);
      issue = special.t;
    } else P.push(`${cap(t)}.`);
  }

  if (!BAD_CLS.includes(c.cls) && !gameOver) {
    if (parried && threatB) P.push(`Good job stopping my threat: ${threatB.text}.`);
    if (myThreat && !alreadyWon) P.push(`Now you threaten ${myThreat.text}.`);
    // Small warnings only where they help: never on the best move (that is the price of the best move).
    if (['good', 'excellent'].includes(c.cls) && winAfter > 30) {
      const watch = negs.filter((x) => x.t !== watchSkip && (c.cls === 'good' || MATERIAL_NEG.includes(x.t) || ['weakenKing', 'doubled', 'isolated', 'oppBishops'].includes(x.t)));
      if (watch.length) P.push(`One thing to watch: ${joinClauses(watch.map((x) => motifText(x, 'you')))}.`);
    }
  }
  if (alreadyWon && !gameOver && ['best', 'excellent', 'good', 'great'].includes(c.cls)) P.push(v.say('winning'));

  if (!issue) {
    const map = { queenEarly: 'queenEarly', samePieceTwice: 'samePieceTwice', loseCastle: 'loseCastle', weakenKing: 'weakenKing', knightRim: 'knightRim', doubled: 'structure', isolated: 'structure', tradeBehind: 'tradeBehind', backRank: 'backRank', passive: 'passive', hangs: 'hangs', leaves: 'hangs', getPinned: 'pin', getSkewered: 'skewer', oppBishops: 'oppBishops' };
    if (negs[0] && [...BAD_CLS, 'good'].includes(c.cls)) issue = map[negs[0].t];
    if (!issue && motifs.some((x) => x.t === 'kingActive') && c.cls !== 'blunder') issue = 'endgameKing';
  }
  const showLesson = [...BAD_CLS, 'miss'].includes(c.cls) || (issue && c.cls === 'good');
  const html = P.filter(Boolean).map((p) => `<p>${p}</p>`).join('') + (showLesson ? lessonFor(issue || 'positional') : '');

  const mood = forced && !gameOver ? 'neutral' : {
    brilliant: 'wow', great: 'happy', best: 'happy', excellent: 'happy', good: 'neutral', book: 'neutral',
    inaccuracy: 'think', mistake: 'worried', miss: 'think', blunder: 'shock',
  }[c.cls] || 'neutral';
  return { html, mood };
}

function mateNote(bestSan, bestMate, yourMate) {
  if (yourMate <= bestMate) return `Both moves mate: ${b(bestSan)} does it just as fast.`;
  return `${b(bestSan)} was quicker (mate in ${bestMate}${bestMate === 1 ? ', right away' : ''}), but your move keeps a forced mate in ${yourMate}.`;
}

/** Why the move is wrong: the best reply and what you lose. */
function refutationPart(c, playedMotifs, ignoredThreat) {
  const ref = c.postLine;
  const opp = other(c.color);
  let html = '';
  let issue = null;

  if (ignoredThreat) {
    html += `You missed my threat: ${ignoredThreat.text}. `;
    issue = 'ignoredThreat';
  }
  if (!ref?.move) return { html: html || 'Your position gets worse.', issue: issue || 'positional' };

  const refSan = uciToSan(c.fenAfter, ref.move);
  const mate = mateFor(opp, ref.score);
  if (mate) {
    const sim = new Chess(c.fenAfter);
    let pattern = '';
    for (const u of ref.pv.slice(0, mate * 2 - 1)) {
      const before = sim.fen();
      const mm = safeMove(sim, uciToObj(u));
      if (!mm) break;
      if (sim.isCheckmate()) pattern = analyzeMove(before, mm.san).motifs.find((x) => x.t === 'mate')?.pattern || '';
    }
    html += `This allows mate${mate > 1 ? ` in ${mate}` : ''}${pattern ? ` (${pattern})` : ''}: ${formatLine(c.fenAfter, ref.pv, mate * 2 - 1)}.`;
    return { html, issue: issue || (pattern === 'back-rank mate' ? 'backRank' : 'mateAllowed') };
  }

  // Material from before your move, so a piece you just took counts too.
  const out = materialOutcome(c.fenBefore, [uciOf(c.move), ...ref.pv], c.color, 8);
  const n = netPieces(out.gained, out.lost);
  const replyPlies = Math.max(1, out.plies - 1);
  const refD = analyzeMove(c.fenAfter, uciToObj(ref.move), { lastMove: c.move });
  const refMotifs = verified(refD.motifs, refD.A ? refD.A.fen() : null, ref.pv.slice(1));
  const refText = motifsText(refMotifs, 'me');
  const tactic = refMotifs.find((x) => ['fork', 'pin', 'skewer', 'discovered', 'discoveredCheck', 'doubleCheck', 'hitPinned', 'removeDefender', 'trap'].includes(x.t));
  const lostMaterial = out.net <= -1 && n.lost.length;
  const reply = refD.m;

  // What went wrong, in your move itself. Only claims the engine line confirms.
  const negs = pickMotifs(playedMotifs, { neg: true, max: 2 }).filter((x) => (lostMaterial ? MATERIAL_NEG.includes(x.t) : x.t !== 'backRank'));
  // A piece that was already attacked before your move, and is now taken.
  let alreadyAttacked = null;
  if (reply?.captured && !ignoredThreat && reply.to !== c.move.to) {
    const B = new Chess(c.fenBefore);
    const mine = B.get(reply.to);
    if (mine && mine.color === c.color && mine.type !== 'p' && hangingLoss(B, reply.to) >= 2 && !negs.some((x) => x.sq === reply.to)) alreadyAttacked = { piece: mine.type, sq: reply.to };
  }
  if (alreadyAttacked) {
    html += `${cap(poss(alreadyAttacked.piece, 'yours'))} on ${alreadyAttacked.sq} was already under attack, and this move does nothing about it. `;
    issue = issue || 'ignoredThreat';
  } else if (negs.length && !ignoredThreat) html += `${cap(joinClauses(negs.map((x) => motifText(x, 'you'))))}. `;

  const sameAsThreat = ignoredThreat && ref.move === ignoredThreat.move;
  const intro = sameAsThreat ? '' : `The strongest reply is ${b(refSan)}${refText ? ` (${refText})` : ''}`;
  if (lostMaterial) {
    const loss = `you lose ${listPieces(n.lost)}${n.gained.length ? ` and get only ${listPieces(n.gained)} back` : ''}`;
    if (sameAsThreat) html += `After ${formatLine(c.fenAfter, ref.pv, replyPlies)} ${loss}.`;
    else if (replyPlies === 1) html += `${intro}, and ${loss}.`;
    else html += `${intro}. After ${formatLine(c.fenAfter, ref.pv, replyPlies)} ${loss}.`;
    if (!issue) {
      if (tactic?.t === 'fork') issue = 'fork';
      else if (tactic && ['pin', 'hitPinned'].includes(tactic.t)) issue = 'pin';
      else if (tactic?.t === 'skewer') issue = 'skewer';
      else issue = 'hangs';
    }
  } else if (out.oppPromoted) {
    html += `${intro || `After ${formatLine(c.fenAfter, ref.pv, replyPlies)}`}${intro ? `, and my pawn gets through to promote: ${formatLine(c.fenAfter, ref.pv, replyPlies)}` : ' my pawn promotes'}.`;
    issue = issue || 'positional';
  } else {
    const before = winLabel(moverWin(c.color, c.pre.lines[0].score));
    const after = winLabel(moverWin(c.color, c.postScore));
    const evals = `${formatScore(c.pre.lines[0].score, c.color)} → ${formatScore(c.postScore, c.color)}`;
    const best = c.pre.lines[0];
    const bestOut = best?.pv?.length ? materialOutcome(c.fenBefore, best.pv, c.color, 7) : { net: 0 };
    const bestNet = bestOut.net;
    const bestPromotes = bestOut.promoted && !bestOut.gained?.length;
    const last = c.ctx?.lastMove;
    const owed = last && last.captured && last.color !== c.color ? VAL[last.captured] : 0;
    if (bestNet - out.net >= 2 && !reply?.captured) {
      const Bp = new Chess(c.fenBefore);
      const down = material(Bp, c.color) - material(Bp, opp) < 0;
      html += owed && down && bestNet >= 1
        ? `You don't take back on ${last.to}, so my capture there goes unanswered (${evals}).`
        : bestPromotes ? `You miss the chance to push your pawn through to promotion (${evals}).` : `You miss a chance to win material (${evals}).`;
      if (intro) html += ` ${intro}.`;
      issue = issue || 'missed';
    } else if (reply?.captured && out.net === 0) {
      html += `${intro ? `${intro}. ` : ''}The material ends up level, but your position ${before === after ? 'gets weaker' : `goes from <i>${before}</i> to <i>${after}</i>`} (${evals}).`;
    } else {
      html += before === after
        ? `You don't lose material, but your position gets weaker (${evals}).`
        : `You don't lose material right away, but your position goes from <i>${before}</i> to <i>${after}</i> (${evals}).`;
      if (intro) html += ` ${intro}.`;
    }
    issue = issue || 'positional';
  }
  return { html, issue };
}

/** What was better and why. Returns { text, avoided } (avoided: the weakness it sidesteps, if named). */
function betterPart(c, intro, playedMotifs, { emphasizeGain = false, avoidOK = false } = {}) {
  const best = c.pre.lines[0];
  const bestSan = uciToSan(c.fenBefore, best.move);
  const mate = mateFor(c.color, best.score);
  if (mate) return { text: `${intro} ${b(bestSan)}, with mate in ${mate}: ${formatLine(c.fenBefore, best.pv, mate * 2 - 1)}!` };
  const bd = analyzeMove(c.fenBefore, uciToObj(best.move), c.ctx);
  const bdMotifs = bd.A ? verified(bd.motifs, bd.A.fen(), best.pv.slice(1)) : bd.motifs;
  const bestText = motifsText(bdMotifs, 'you');
  const playedText = motifsText(playedMotifs, 'you');
  let s;
  if (bestText && bestText === playedText) s = `${intro} ${b(bestSan)}, which does the same job a little better`;
  else s = `${intro} ${b(bestSan)}${bestText ? `: ${bestText}` : bd.m ? `: ${genericMove(bd.m, 'you')}` : ''}`;
  let avoided = null;
  const out = materialOutcome(c.fenBefore, best.pv, c.color, 7);
  const n = netPieces(out.gained, out.lost);
  // If my last move took something of yours, winning it back is not "winning" material.
  const last = c.ctx?.lastMove;
  const owed = last && last.captured && last.color !== c.color ? VAL[last.captured] : 0;
  if (out.net >= 1 && n.gained.length) {
    const line = formatLine(c.fenBefore, best.pv, out.plies);
    if (owed && out.net <= owed) {
      if (!bdMotifs.some((x) => x.t === 'recapture' && !x.partial)) s += `. After ${line} you would have won the material back`;
    }
    else if (owed) s += `. After ${line} you would have won back your ${name(last.captured)} and more`;
    else s += `. After ${line} you would have won ${listPieces(n.gained)}${n.lost.length ? ` for ${listPieces(n.lost)}` : ''}`;
  } else if (out.promoted) {
    s += `. After ${formatLine(c.fenBefore, best.pv, out.plies)} you would have made a new queen`;
  } else if (emphasizeGain) {
    const now = formatScore(c.postScore, c.color);
    s += `, keeping you ${winLabel(moverWin(c.color, best.score))} (${formatScore(best.score, c.color)}; after your move it is ${now})`;
  } else {
    if (avoidOK) {
      const bestNeg = new Set(bdMotifs.filter((x) => x.neg).map((x) => x.t));
      const av = playedMotifs.find((x) => x.neg && !bestNeg.has(x.t));
      if (av) {
        s += `, while your move has a drawback: ${motifText(av, 'you')}`;
        avoided = av.t;
      }
    }
    if (best.pv.length >= 3) s += `. The plan would have been ${formatLine(c.fenBefore, best.pv, 3)}`;
  }
  return { text: `${s}.`, avoided };
}

// ------------------------------------------------------------------ Tabiya's move
/** missedRefutation: the SAN of the strongest reply I announced but did not play. */
export function explainCoachMove({ fenBefore, move, ctx, bookName, threat, missedRefutation }) {
  const { m, motifs } = analyzeMove(fenBefore, move, ctx);
  const pos = pickMotifs(motifs, { neg: false, max: 3 });
  const text = pos.length ? joinClauses(pos.map((x) => motifText(x, 'me'))) : genericMove(m, 'me');
  const book = bookName ? ` <span class="muted">(book: <i>${bookName}</i>)</span>` : '';
  let html = `<p>I play ${b(move.san)}${book}: ${text}.</p>`;
  if (missedRefutation) html += `<p class="muted">Lucky for you: I didn't find the strongest reply, ${b(missedRefutation)}.</p>`;
  if (threat) html += `<p class="threat">Watch out, I threaten ${threat.text}.</p>`;
  const mate = motifs.some((x) => x.t === 'mate');
  return { html, mood: mate || threat ? 'smug' : missedRefutation ? 'worried' : 'neutral' };
}

/** The negative side of a move, in the first person (for "Missed win"): only concrete material slips. */
export function negativeText(fenBefore, move, ctx) {
  const { motifs } = analyzeMove(fenBefore, move, ctx);
  const negs = pickMotifs(motifs, { neg: true, max: 2 }).filter((x) => x.t === 'hangs' || x.t === 'leaves');
  return negs.length ? motifText(negs[0], 'me') : '';
}

export function hintText(fen, line, level, ctx) {
  const c = new Chess(fen);
  const mv = uciToObj(line.move);
  const p = c.get(mv.from);
  if (level === 1) {
    const kinds = analyzeMove(fen, mv, ctx).motifs.map((x) => x.t);
    let clue = 'What can it do from there?';
    if (kinds.includes('mate')) clue = 'There is a mate!';
    else if (kinds.some((t) => ['fork', 'pin', 'skewer', 'discovered', 'discoveredCheck', 'doubleCheck', 'hitPinned'].includes(t))) clue = 'Look for a tactic.';
    else if (kinds.some((t) => ['capture', 'winExchange', 'removeDefender'].includes(t))) clue = 'You can win material.';
    else if (kinds.includes('escape')) clue = 'It is in danger.';
    else if (kinds.includes('castle')) clue = 'Think about your king\'s safety.';
    else if (kinds.includes('develop')) clue = 'Not all your pieces are in play yet.';
    return `<p>Hint: look at your ${name(p.type)} on ${mv.from}. ${clue}</p>`;
  }
  const san = uciToSan(fen, line.move);
  const { text } = describe(fen, mv, 'you', ctx, line.pv?.slice(1));
  const mate = mateFor(c.turn(), line.score);
  return `<p>The best move is ${b(san)}${mate ? `, with mate in ${mate}` : ''}: ${text}.</p>`;
}
