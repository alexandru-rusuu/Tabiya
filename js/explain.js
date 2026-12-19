// Explanations in English. The speaker is always Tabiya: "you" = the player, "I" = Tabiya.
import { Chess } from '../vendor/chess.js';
import { other, uciToObj, uciToSan, safeMove, materialOutcome, netPieces } from './chesslib.js';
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
  capture: ['winExchange', 'recapture', 'trade', 'enpassant'],
  develop: ['castle'],
  centralize: ['outpost'],
  attack: ['fork', 'hitPinned'],
  activate: ['castle', 'develop', 'openFile', 'outpost'],
};

/** person: 'you' (the player's move) or 'me' (Tabiya's move). */
function motifText(x, person) {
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
    case 'recapture': return Y(`you win the material back by taking ${poss(x.piece, theirs)}`, `I win the material back by taking ${poss(x.piece, theirs)}`);
    case 'trade': return Y(`you trade, taking ${poss(x.piece, theirs)}`, `I trade, taking ${poss(x.piece, theirs)}`);
    case 'tradeAhead': return Y('you simplify: when you are ahead in material, every trade brings you closer to winning', 'I simplify, because I am ahead in material');
    case 'tradeBehind': return Y('you trade pieces while behind in material, which lowers your chances', 'I trade pieces even though I am behind in material');
    case 'winExchange': return Y(`you win material: you give ${indef(x.mover)} for ${poss(x.piece, theirs)}`, `I win material: I give ${indef(x.mover)} for ${poss(x.piece, theirs)}`);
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
    case 'pin':
      return x.absolute
        ? Y(`you pin ${poss(x.pinned, theirs)} to the king, so it can't move`, `I pin ${poss(x.pinned, theirs)} to your king, so it can't move`)
        : Y(`you pin ${poss(x.pinned, theirs)} to ${poss(x.behind, theirs)}`, `I pin ${poss(x.pinned, theirs)} to ${poss(x.behind, theirs)}`);
    case 'skewer': return Y(`you skewer: ${poss(x.front, theirs)} has to move and leaves ${poss(x.back, theirs)} behind it exposed`, `I skewer: ${poss(x.front, theirs)} has to move and leaves ${poss(x.back, theirs)} behind it exposed`);
    case 'hitPinned': return Y(`you attack ${poss(x.piece, theirs)}, which is pinned and can't run`, `I attack ${poss(x.piece, theirs)}, which is pinned and can't run`);
    case 'getPinned': return Y(`you walk into a pin: ${poss(x.pinned, own)} is now pinned to ${x.absolute ? 'your king' : poss(x.behind, own)}`, 'I walk into a pin');
    case 'getSkewered': return Y(`you line up ${poss(x.front, own)} and ${poss(x.back, own)} with my pieces`, 'I line up my pieces');
    case 'removeDefender': return Y(`you remove the defender: ${poss(x.piece, theirs)} on ${x.sq} is no longer protected`, `I remove the defender: ${poss(x.piece, theirs)} on ${x.sq} is no longer protected`);
    case 'escape': return Y(`you save ${poss(x.piece, own)}, which was under attack`, `I move ${poss(x.piece, own)} out of the attack`);
    case 'defend': return Y(`you defend ${poss(x.piece, own)} on ${x.sq}`, `I defend ${poss(x.piece, own)} on ${x.sq}`);
    case 'castle': return Y(`you castle ${x.side} and tuck your king away`, `I castle ${x.side} to tuck my king away`);
    case 'loseCastle': return Y('you move the king and lose the right to castle', 'I move my king');
    case 'loseCastleSide': return Y('you move the rook and lose castling on that side', 'I move my rook');
    case 'kingActive': return Y('you activate your king, because in the endgame the king is an attacking piece', 'I activate my king, because in the endgame the king is an attacking piece');
    case 'develop': return Y(`you develop ${poss(x.piece, own)}`, `I develop ${poss(x.piece, own)}`);
    case 'fianchetto': return Y('you fianchetto the bishop on the long diagonal', 'I fianchetto my bishop on the long diagonal');
    case 'center': return Y('you take the centre with a pawn', 'I take the centre with a pawn');
    case 'centerFight': return Y('you fight for the centre', 'I fight for the centre');
    case 'centralize': return Y(`you centralise ${poss(x.piece, own)}`, `I centralise ${poss(x.piece, own)}`);
    case 'queenEarly': return Y('you bring the queen out early, before developing your pieces', 'I bring my queen out early');
    case 'samePieceTwice': return Y(`you move ${poss(x.piece, own)} a second time in the opening instead of bringing a new piece into play`, `I move ${poss(x.piece, own)} again`);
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
    case 'leaves': return Y(`you leave ${poss(x.piece, own)} on ${x.sq} undefended`, `I leave ${poss(x.piece, own)} on ${x.sq} undefended`);
    case 'backRank': return Y('your king has no escape squares on the back rank', 'my king is stuck on the back rank');
    default: return '';
  }
}

function pickMotifs(motifs, { neg = false, max = 3 } = {}) {
  const list = motifs.filter((x) => !!x.neg === neg && x.t !== 'onlyMove');
  const ts = new Set(list.map((x) => x.t));
  return list.filter((x) => !(SKIP_WITH[x.t] || []).some((t) => ts.has(t))).slice(0, max);
}

export function motifsText(motifs, person, opts) {
  return joinClauses(pickMotifs(motifs, opts).map((x) => motifText(x, person)));
}

function genericMove(m, person) {
  const you = person === 'you';
  if (m.piece === 'p') return you ? `you push the pawn to ${m.to}` : `I push my pawn to ${m.to}`;
  if (m.piece === 'k') return you ? `you move the king to ${m.to}` : `I move my king to ${m.to}`;
  return you ? `you reposition your ${name(m.piece)} on ${m.to}` : `I reposition my ${name(m.piece)} on ${m.to}`;
}

/** What a move does, in words (with a generic fallback). */
export function describe(fen, move, person, ctx) {
  const { m, motifs } = analyzeMove(fen, move, ctx);
  if (!m) return { m, motifs: [], text: '' };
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
    return { san, gain: n.gained, move: line.move, text: `${b(san)}, which wins ${listPieces(n.gained)}` };
  }
  return null;
}

// ------------------------------------------------------------------ lessons
const LESSONS = {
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
};

const lessonFor = (issue) => (LESSONS[issue] ? `<p class="lesson"><b>Lesson:</b> ${LESSONS[issue]}</p>` : '');

// ------------------------------------------------------------------ the player's move
/**
 * c: { cls, move, fenBefore, fenAfter, pre, postLine, postScore, color, ctx, bookName, voice,
 *      second, threatBefore: {fen, line}, newThreat: {fen, line}, prevCoach: {san, negText}, repetition }
 * Returns { html, mood }.
 */
export function explainUserMove(c) {
  const { motifs } = analyzeMove(c.fenBefore, c.move, { ...c.ctx, repetition: c.repetition });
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

  const threatB = c.threatBefore ? threatInfo(c.threatBefore.fen, c.threatBefore.line, opp) : null;
  const refMove = c.postLine?.move;
  const ignored = !!(threatB && refMove && refMove === threatB.move);
  const parried = !!(threatB && !ignored && !(threatB.mate && mateFor(opp, c.postScore)));
  const myThreat = c.newThreat ? threatInfo(c.newThreat.fen, c.newThreat.line, c.color) : null;

  const negs = pickMotifs(motifs, { neg: true, max: 2 });
  const special = motifs.find((x) => ['stalemate', 'repetition', 'insufficient'].includes(x.t));
  const alreadyLost = winBest < 8;
  const alreadyWon = winBest > 96 && winAfter > 90;

  switch (c.cls) {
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
      P.push(`${san}! ${v.say('great')}`);
      P.push(`${cap(did)}.`);
      if (c.second) {
        const sSan = uciToSan(c.fenBefore, c.second.move);
        P.push(`It was the only good move: ${b(sSan)}, for example, would have left you ${winLabel(moverWin(c.color, c.second.score))}, and now you are ${winLabel(winAfter)}.`);
      }
      break;
    case 'best':
      P.push(`${san} is the best move. ${v.say('best')}`);
      P.push(`${cap(did)}.`);
      break;
    case 'excellent':
      P.push(`${san}: ${v.say('excellent')} ${cap(did)}.`);
      P.push(`The engine slightly preferred ${b(bestSan)}, but the difference is negligible.`);
      break;
    case 'good':
      P.push(`${san} is a good move: ${did}.`);
      P.push(betterPart(c, 'Slightly more precise was', motifs));
      break;
    case 'miss':
      P.push(`${san}: ${v.say('miss')}`);
      if (c.prevCoach) P.push(`My previous move, ${b(c.prevCoach.san)}, was a mistake${c.prevCoach.negText ? `: ${c.prevCoach.negText}` : ''}.`);
      P.push(betterPart(c, 'You could have played', motifs, true));
      if (negs.length) P.push(`On top of that, ${motifsText(motifs, 'you', { neg: true, max: 2 })}.`);
      issue = 'missed';
      break;
    default: {
      const word = { inaccuracy: 'an inaccuracy', mistake: 'a mistake', blunder: 'a blunder' }[c.cls];
      const mark = { inaccuracy: '?!', mistake: '?', blunder: '??' }[c.cls];
      P.push(`${san}${mark} is ${word}. ${v.say(c.cls)}`);
      if (alreadyLost) P.push('The position was already very difficult, so it matters less, but it is worth seeing what was better.');
      if (special) {
        P.push(`The problem: ${motifText(special, 'you')}${winBest > 70 ? ', even though you were better' : ''}.`);
        issue = special.t === 'insufficient' ? 'positional' : special.t;
      } else {
        const posText = motifsText(motifs.filter((x) => !['activate'].includes(x.t)), 'you');
        if (posText && !negs.length) P.push(`The idea is clear (${posText}), but there is a problem.`);
        const ref = refutationPart(c, motifs, ignored ? threatB : null);
        P.push(ref.html);
        issue = ref.issue;
      }
      P.push(betterPart(c, 'Better was', motifs));
    }
  }

  if (special && !['inaccuracy', 'mistake', 'blunder'].includes(c.cls)) {
    const t = motifText(special, 'you');
    if (winBest > 70 && (special.t === 'stalemate' || special.t === 'repetition')) {
      P.push(`Careful: ${t}, even though you were better!`);
      issue = special.t;
    } else P.push(`${cap(t)}.`);
  }

  if (!['inaccuracy', 'mistake', 'blunder'].includes(c.cls)) {
    if (parried && threatB) P.push(`Good job stopping my threat: ${threatB.text}.`);
    if (myThreat && !alreadyWon) P.push(`Now you threaten ${myThreat.text}.`);
    if (negs.length && c.cls !== 'miss' && winAfter > 30) P.push(`One thing to watch: ${motifsText(motifs, 'you', { neg: true, max: 2 })}.`);
  }
  if (alreadyWon && ['best', 'excellent', 'good', 'great'].includes(c.cls)) P.push(v.say('winning'));

  if (!issue) {
    const map = { queenEarly: 'queenEarly', samePieceTwice: 'samePieceTwice', loseCastle: 'loseCastle', weakenKing: 'weakenKing', knightRim: 'knightRim', doubled: 'structure', isolated: 'structure', tradeBehind: 'tradeBehind', backRank: 'backRank', passive: 'passive', hangs: 'hangs', leaves: 'hangs', getPinned: 'pin', getSkewered: 'skewer' };
    if (negs[0] && ['inaccuracy', 'mistake', 'blunder', 'good'].includes(c.cls)) issue = map[negs[0].t];
    if (!issue && motifs.some((x) => x.t === 'kingActive') && c.cls !== 'blunder') issue = 'endgameKing';
  }
  const showLesson = ['inaccuracy', 'mistake', 'blunder', 'miss'].includes(c.cls) || (issue && c.cls === 'good');
  const html = P.filter(Boolean).map((p) => `<p>${p}</p>`).join('') + (showLesson ? lessonFor(issue || 'positional') : '');

  const mood = {
    brilliant: 'wow', great: 'happy', best: 'happy', excellent: 'happy', good: 'neutral', book: 'neutral',
    inaccuracy: 'think', mistake: 'worried', miss: 'think', blunder: 'shock',
  }[c.cls] || 'neutral';
  return { html, mood };
}

/** Why the move is wrong: the best reply and what you lose. */
function refutationPart(c, playedMotifs, ignoredThreat) {
  const ref = c.postLine;
  const opp = other(c.color);
  const negs = pickMotifs(playedMotifs, { neg: true, max: 2 });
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

  const out = materialOutcome(c.fenAfter, ref.pv, c.color, 7);
  const n = netPieces(out.gained, out.lost);
  const refD = analyzeMove(c.fenAfter, uciToObj(ref.move), { lastMove: c.move });
  const refText = motifsText(refD.motifs, 'me');
  const tactic = refD.motifs.find((x) => ['fork', 'pin', 'skewer', 'discovered', 'discoveredCheck', 'doubleCheck', 'hitPinned', 'removeDefender'].includes(x.t));

  if (negs.length && !ignoredThreat) html += `${cap(motifsText(playedMotifs, 'you', { neg: true, max: 2 }))}. `;
  if (out.net <= -1 && n.lost.length) {
    html += `The strongest reply is ${b(refSan)}${refText ? ` (${refText})` : ''}. After ${formatLine(c.fenAfter, ref.pv, out.plies)} you lose ${listPieces(n.lost)}${n.gained.length ? ` and get only ${listPieces(n.gained)} back` : ''}.`;
    if (!issue) {
      if (tactic?.t === 'fork') issue = 'fork';
      else if (tactic && ['pin', 'hitPinned'].includes(tactic.t)) issue = 'pin';
      else if (tactic?.t === 'skewer') issue = 'skewer';
      else issue = 'hangs';
    }
  } else if (out.moves.some((m) => m.promotion && m.color === opp)) {
    html += `The strongest reply is ${b(refSan)}, and my pawn gets through to promote: ${formatLine(c.fenAfter, ref.pv, out.plies)}.`;
    issue = issue || 'positional';
  } else {
    const before = winLabel(moverWin(c.color, c.pre.lines[0].score));
    const after = winLabel(moverWin(c.color, c.postScore));
    const evals = `${formatScore(c.pre.lines[0].score, c.color)} → ${formatScore(c.postScore, c.color)}`;
    html += before === after
      ? `You don't lose material, but your position gets weaker (eval ${evals}).`
      : `You don't lose material right away, but your position goes from <i>${before}</i> to <i>${after}</i> (${evals}).`;
    html += ` The strongest reply is ${b(refSan)}${refText ? ` (${refText})` : ''}.`;
    issue = issue || 'positional';
  }
  return { html, issue };
}

/** What was better and why. */
function betterPart(c, intro, playedMotifs, emphasizeGain = false) {
  const best = c.pre.lines[0];
  const bestSan = uciToSan(c.fenBefore, best.move);
  const mate = mateFor(c.color, best.score);
  if (mate) return `${intro} ${b(bestSan)}, with mate in ${mate}: ${formatLine(c.fenBefore, best.pv, mate * 2 - 1)}!`;
  const bd = analyzeMove(c.fenBefore, uciToObj(best.move), c.ctx);
  const bestText = motifsText(bd.motifs, 'you');
  let s = `${intro} ${b(bestSan)}${bestText ? `: ${bestText}` : bd.m ? `: ${genericMove(bd.m, 'you')}` : ''}`;
  const out = materialOutcome(c.fenBefore, best.pv, c.color, 7);
  const n = netPieces(out.gained, out.lost);
  if (out.net >= 1 && n.gained.length) {
    s += `. After ${formatLine(c.fenBefore, best.pv, out.plies)} you would have won ${listPieces(n.gained)}${n.lost.length ? ` for ${listPieces(n.lost)}` : ''}`;
  } else if (out.promoted) {
    s += `. After ${formatLine(c.fenBefore, best.pv, out.plies)} you would have made a new queen`;
  } else if (!emphasizeGain) {
    const bestNeg = new Set(bd.motifs.filter((x) => x.neg).map((x) => x.t));
    const avoided = playedMotifs.find((x) => x.neg && !bestNeg.has(x.t));
    if (avoided) s += `. It also avoids the problem that ${motifText(avoided, 'you')}`;
    if (best.pv.length >= 3) s += `. The plan would have been ${formatLine(c.fenBefore, best.pv, 3)}`;
  }
  return `${s}.`;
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

/** The negative side of a move, in the first person (for "Missed win"). */
export function negativeText(fenBefore, move, ctx) {
  const { motifs } = analyzeMove(fenBefore, move, ctx);
  const negs = pickMotifs(motifs, { neg: true, max: 1 });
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
  const { text } = describe(fen, mv, 'you', ctx);
  const mate = mateFor(c.turn(), line.score);
  return `<p>The best move is ${b(san)}${mate ? `, with mate in ${mate}` : ''}: ${text}.</p>`;
}
