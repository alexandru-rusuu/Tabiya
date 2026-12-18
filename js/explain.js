// Explicații în limba română pentru mutări. Vorbitorul e mereu antrenorul:
// "tu" = jucătorul, "eu" = antrenorul.
import { Chess } from '../vendor/chess.js';
import {
  VAL, other, uciToObj, uciToSan, safeMove, hangingLoss, materialOutcome, mateFor, formatScore,
} from './analysis.js';

const NAMES = {
  p: { n: 'pion', a: 'pionul', pl: 'pioni', f: false, pf: false },
  n: { n: 'cal', a: 'calul', pl: 'cai', f: false, pf: false },
  b: { n: 'nebun', a: 'nebunul', pl: 'nebuni', f: false, pf: false },
  r: { n: 'turn', a: 'turnul', pl: 'turnuri', f: false, pf: true },
  q: { n: 'damă', a: 'dama', pl: 'dame', f: true, pf: true },
  k: { n: 'rege', a: 'regele', pl: 'regi', f: false, pf: false },
};

export const art = (t) => NAMES[t].a;
export const indef = (t) => (NAMES[t].f ? 'o ' : 'un ') + NAMES[t].n;
const fem = (t, base) => (NAMES[t].f ? `${base}ă` : base);

/** "calul meu", "dama ta" ... whose: 'meu' | 'tău' */
export function poss(t, whose) {
  const f = NAMES[t].f;
  const w = whose === 'meu' ? (f ? 'mea' : 'meu') : f ? 'ta' : 'tău';
  return `${NAMES[t].a} ${w}`;
}

function countOf(t, k) {
  if (k === 1) return indef(t);
  const num = k === 2 ? (NAMES[t].pf ? 'două' : 'doi') : String(k);
  return `${num} ${NAMES[t].pl}`;
}

export function joinAnd(parts) {
  parts = parts.filter(Boolean);
  if (parts.length <= 1) return parts[0] || '';
  return `${parts.slice(0, -1).join(', ')} și ${parts[parts.length - 1]}`;
}

/** Elimină piesele de același tip care apar în ambele liste (schimburi egale). */
export function netPieces(gained, lost) {
  const g = [...gained];
  const l = [];
  for (const t of lost) {
    const i = g.indexOf(t);
    if (i >= 0) g.splice(i, 1);
    else l.push(t);
  }
  return { gained: g, lost: l };
}

export function listPieces(types) {
  const c = {};
  types.forEach((t) => (c[t] = (c[t] || 0) + 1));
  return joinAnd(['q', 'r', 'b', 'n', 'p'].filter((t) => c[t]).map((t) => countOf(t, c[t])));
}

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const b = (s) => `<b>${s}</b>`;

/** Variantă formatată: "12. Nxe5 dxe5 13. Qh5" */
export function formatLine(fen, pv, n) {
  const c = new Chess(fen);
  let moveNo = Number(fen.split(' ')[5]);
  let out = [];
  pv.slice(0, n).forEach((u, i) => {
    const turn = c.turn();
    const m = safeMove(c, uciToObj(u));
    if (!m) return;
    if (turn === 'w') out.push(`${moveNo}. ${m.san}`);
    else out.push(i === 0 ? `${moveNo}... ${m.san}` : m.san);
    if (turn === 'b') moveNo++;
  });
  return `<span class="line">${out.join(' ')}</span>`;
}

function isPassed(chess, sq, color) {
  const f = sq.charCodeAt(0);
  const r = Number(sq[1]);
  for (const row of chess.board()) {
    for (const p of row) {
      if (!p || p.type !== 'p' || p.color === color) continue;
      const pf = p.square.charCodeAt(0);
      const pr = Number(p.square[1]);
      if (Math.abs(pf - f) <= 1 && (color === 'w' ? pr > r : pr < r)) return false;
    }
  }
  return true;
}

const NEG = new Set(['hangs', 'leaves']);

/** Ideile unei mutări (ce face concret). */
export function analyzeIdeas(fenBefore, moveInput, lastMove) {
  const before = new Chess(fenBefore);
  const after = new Chess(fenBefore);
  const m = safeMove(after, moveInput);
  if (!m) return { m: null, ideas: [] };
  const me = m.color;
  const opp = other(me);
  const ideas = [];
  const moveNo = Number(fenBefore.split(' ')[5]);

  if (after.isCheckmate()) return { m, ideas: [{ t: 'mate' }] };
  if (/[kq]/.test(m.flags)) ideas.push({ t: 'castle' });
  if (m.promotion) ideas.push({ t: 'promote', piece: m.promotion });

  const afterLossMoved = hangingLoss(after, m.to);
  if (m.captured) {
    const recap = lastMove && lastMove.captured && lastMove.to === m.to;
    if (recap) ideas.push({ t: 'recapture', piece: m.captured, sq: m.to });
    else if (VAL[m.captured] === VAL[m.piece] && afterLossMoved > 0) ideas.push({ t: 'trade', piece: m.captured, sq: m.to });
    else ideas.push({ t: 'capture', piece: m.captured, sq: m.to });
  }
  if (after.inCheck()) ideas.push({ t: 'check' });
  if ((m.piece === 'n' || m.piece === 'b') && m.from[1] === (me === 'w' ? '1' : '8') && moveNo <= 15) {
    ideas.push({ t: 'develop', piece: m.piece });
  }
  if (m.piece === 'p' && moveNo <= 12 && !m.captured) {
    if (['d4', 'e4', 'd5', 'e5'].includes(m.to)) ideas.push({ t: 'center' });
    else if (['c4', 'c5', 'f4', 'f5'].includes(m.to)) ideas.push({ t: 'centerFight' });
  }
  if (m.piece === 'p' && !m.promotion && (me === 'w' ? Number(m.to[1]) >= 5 : Number(m.to[1]) <= 4) && isPassed(after, m.to, me)) {
    ideas.push({ t: 'passed' });
  }

  // a salvat o piesă atacată?
  if (!m.captured && m.piece !== 'k' && hangingLoss(before, m.from) >= 1 && afterLossMoved === 0) {
    ideas.push({ t: 'escape', piece: m.piece });
  }
  // a apărat o altă piesă?
  if (!m.captured) {
    for (const row of before.board()) {
      for (const p of row) {
        if (!p || p.color !== me || p.square === m.from || p.type === 'k') continue;
        const now = after.get(p.square);
        if (!now || now.color !== me) continue;
        if (hangingLoss(before, p.square) >= 1 && hangingLoss(after, p.square) === 0) {
          ideas.push({ t: 'defend', piece: p.type, sq: p.square });
          break;
        }
      }
      if (ideas.some((i) => i.t === 'defend')) break;
    }
  }

  // atacuri noi ale piesei mutate
  const targets = [];
  for (const row of after.board()) {
    for (const p of row) {
      if (!p || p.color !== opp || p.type === 'k') continue;
      if (!after.attackers(p.square, me).includes(m.to)) continue;
      if (before.get(m.from) && before.attackers(p.square, me).includes(m.from)) continue;
      const defended = after.attackers(p.square, opp).length > 0;
      if (!defended || VAL[p.type] > VAL[m.piece]) targets.push({ piece: p.type, sq: p.square });
    }
  }
  if (after.inCheck() && targets.length >= 1 && m.piece !== 'p') {
    ideas.push({ t: 'fork', targets: [{ piece: 'k' }, ...targets] });
  } else if (targets.length >= 2) {
    ideas.push({ t: 'fork', targets });
  } else if (targets.length === 1 && !m.captured) {
    ideas.push({ t: 'attack', ...targets[0] });
  }

  // lucruri negative
  const capVal = m.captured ? VAL[m.captured] : 0;
  if (m.piece !== 'k' && afterLossMoved - capVal >= 1) {
    ideas.push({ t: 'hangs', piece: m.piece, sq: m.to });
  }
  for (const row of after.board()) {
    for (const p of row) {
      if (!p || p.color !== me || p.square === m.to || p.type === 'k' || p.type === 'p') continue;
      if (hangingLoss(after, p.square) >= 2 && hangingLoss(before, p.square) === 0) {
        ideas.push({ t: 'leaves', piece: p.type, sq: p.square });
      }
    }
  }
  return { m, ideas };
}

/** Transformă o idee în text. person: 'you' (jucătorul) | 'me' (antrenorul) */
function renderIdea(i, person) {
  const you = person === 'you';
  const own = you ? 'tău' : 'meu';
  const theirs = you ? 'meu' : 'tău';
  switch (i.t) {
    case 'mate': return you ? 'dai șah mat' : 'îți dau șah mat';
    case 'castle': return you ? 'faci rocada și îți pui regele la adăpost' : 'fac rocada ca să-mi pun regele la adăpost';
    case 'promote': return you ? `transformi pionul în ${NAMES[i.piece].n}` : `îmi transform pionul în ${NAMES[i.piece].n}`;
    case 'capture': return you ? `iei ${poss(i.piece, theirs)} de pe ${i.sq}` : `iau ${poss(i.piece, theirs)} de pe ${i.sq}`;
    case 'recapture': return you ? `recuperezi materialul luând ${poss(i.piece, theirs)}` : `recuperez materialul luând ${poss(i.piece, theirs)}`;
    case 'trade': return you ? `faci un schimb, luând ${poss(i.piece, theirs)}` : `fac un schimb, luând ${poss(i.piece, theirs)}`;
    case 'check': return you ? 'dai șah' : 'îți dau șah';
    case 'develop': return you ? `îți dezvolți ${art(i.piece)}` : `îmi dezvolt ${art(i.piece)}`;
    case 'center': return you ? 'ocupi centrul cu un pion' : 'ocup centrul cu un pion';
    case 'centerFight': return you ? 'lupți pentru controlul centrului' : 'lupt pentru controlul centrului';
    case 'passed': return you ? 'împingi un pion liber spre transformare' : 'împing pionul liber spre transformare';
    case 'escape': return you ? `îți salvezi ${art(i.piece)}, care era ${fem(i.piece, 'atacat')}` : `îmi retrag ${art(i.piece)} din atac`;
    case 'defend': return you ? `aperi ${poss(i.piece, own)} de pe ${i.sq}` : `îmi apăr ${art(i.piece)} de pe ${i.sq}`;
    case 'attack': return you ? `ataci ${poss(i.piece, theirs)} de pe ${i.sq}` : `atac ${poss(i.piece, theirs)} de pe ${i.sq}`;
    case 'fork': {
      const list = joinAnd(i.targets.map((t) => (t.sq ? `${poss(t.piece, theirs)} de pe ${t.sq}` : poss(t.piece, theirs))));
      return you ? `faci o furculiță: ataci simultan ${list}` : `fac o furculiță: atac simultan ${list}`;
    }
    case 'hangs': return you ? `îți lași ${art(i.piece)} în priză pe ${i.sq}` : `îmi las ${art(i.piece)} în priză pe ${i.sq}`;
    case 'leaves': return you ? `lași ${poss(i.piece, own)} de pe ${i.sq} fără apărare` : `las ${poss(i.piece, own)} de pe ${i.sq} fără apărare`;
    default: return '';
  }
}

export function ideasText(ideas, person) {
  return joinAnd(ideas.slice(0, 3).map((i) => renderIdea(i, person)));
}

const positive = (ideas) => ideas.filter((i) => !NEG.has(i.t));
const negative = (ideas) => ideas.filter((i) => NEG.has(i.t));

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

function genericMove(m, person) {
  const you = person === 'you';
  if (m.piece === 'p') return you ? `avansezi pionul pe ${m.to}` : `împing pionul pe ${m.to}`;
  if (m.piece === 'k') return you ? `muți regele pe ${m.to}` : `îmi mut regele pe ${m.to}`;
  return you ? `îți repoziționezi ${art(m.piece)} pe ${m.to}` : `îmi repoziționez ${art(m.piece)} pe ${m.to}`;
}

/** Ce face cea mai bună mutare (pentru "Mai bine era ..."). */
function describeBest(c) {
  const best = c.pre.lines[0];
  const bestSan = uciToSan(c.fenBefore, best.move);
  const { m, ideas } = analyzeIdeas(c.fenBefore, uciToObj(best.move), c.lastMove);
  const mate = mateFor(c.color, best.score);
  if (mate) return `Aveai mat în ${mate}: ${formatLine(c.fenBefore, best.pv, mate * 2 - 1)}!`;
  const out = materialOutcome(c.fenBefore, best.pv, c.color, 7);
  const pos = positive(ideas);
  let s = `Mai bine era ${b(bestSan)}`;
  s += pos.length ? `: ${ideasText(pos, 'you')}` : m ? ` — ${genericMove(m, 'you')}` : '';
  const nb = netPieces(out.gained, out.lost);
  if (out.net >= 1 && nb.gained.length) {
    s += `. După ${formatLine(c.fenBefore, best.pv, out.plies)} câștigai ${listPieces(nb.gained)}`;
    if (nb.lost.length) s += ` pentru ${listPieces(nb.lost)}`;
  } else if (out.promoted) {
    s += `. După ${formatLine(c.fenBefore, best.pv, out.plies)} îți făceai damă`;
  }
  return `${s}.`;
}

/** Ce pot face eu (antrenorul) ca răspuns la o mutare slabă. */
function describeRefutation(c) {
  const ref = c.postLine;
  if (!ref || !ref.move) return '';
  const opp = other(c.color);
  const refSan = uciToSan(c.fenAfter, ref.move);
  const mate = mateFor(opp, ref.score);
  if (mate) {
    return `Problema: asta îmi permite să-ți dau mat${mate > 1 ? ` în ${mate}` : ''}: ${formatLine(c.fenAfter, ref.pv, mate * 2 - 1)}.`;
  }
  const out = materialOutcome(c.fenAfter, ref.pv, c.color, 7);
  const refIdeas = positive(analyzeIdeas(c.fenAfter, uciToObj(ref.move), c.move).ideas);
  const neg = negative(c.ideas);
  let s = '';
  if (neg.length) s += `${cap(ideasText(neg, 'you'))}. `;
  const nr = netPieces(out.gained, out.lost);
  if (out.net <= -1 && nr.lost.length) {
    s += `Pot răspunde cu ${b(refSan)}${refIdeas.length ? ` — ${ideasText(refIdeas, 'me')}` : ''}. După ${formatLine(c.fenAfter, ref.pv, out.plies)} pierzi ${listPieces(nr.lost)}`;
    if (nr.gained.length) s += ` și primești doar ${listPieces(nr.gained)}`;
    s += '.';
  } else if (out.net <= -1 && out.promoted === false && out.moves.some((m) => m.promotion && m.color === opp)) {
    s += `Pot răspunde cu ${b(refSan)} și îmi fac damă: ${formatLine(c.fenAfter, ref.pv, out.plies)}.`;
  } else {
    s += `Nu pierzi material imediat, dar poziția ta se înrăutățește (evaluare ${formatScore(c.pre.lines[0].score, c.color)} → ${formatScore(ref.score, c.color)}).`;
    s += ` Cel mai bun răspuns al meu ar fi ${b(refSan)}${refIdeas.length ? `, cu ideea că ${ideasText(refIdeas, 'me')}` : ''}.`;
  }
  return s;
}

/**
 * Explicația pentru mutarea jucătorului.
 * c: {cls, move, fenBefore, fenAfter, pre, postLine, postScore, color, lastMove, bookName, coach, second}
 */
export function explainUserMove(c) {
  const { ideas } = analyzeIdeas(c.fenBefore, c.move, c.lastMove);
  c.ideas = ideas;
  const pos = positive(ideas);
  const san = b(c.move.san);
  const did = pos.length ? ideasText(pos, 'you') : genericMove(c.move, 'you');
  const best = c.pre.lines[0];
  const bestSan = uciToSan(c.fenBefore, best.move);
  const lines = c.coach.lines || {};
  const parts = [];

  switch (c.cls) {
    case 'book':
      parts.push(`${san} este o mutare de teorie${c.bookName ? ` — <i>${c.bookName}</i>` : ''}.`);
      parts.push(`Cu ea ${did}.`);
      break;
    case 'brilliant': {
      parts.push(`${san}!! ${pick(lines.brilliant || ['Uau, ce sacrificiu!', 'Mutare briliantă!'])}`);
      parts.push(`${cap(did)}.`);
      const ref = c.postLine;
      if (ref?.pv?.length) {
        parts.push(`Pare că pierzi material, dar după ${formatLine(c.fenAfter, ref.pv, 5)} poziția rămâne a ta (evaluare ${formatScore(c.postScore, c.color)}).`);
      }
      break;
    }
    case 'great': {
      parts.push(`${san}! ${pick(lines.great || ['Singura mutare bună din poziție!'])}`);
      parts.push(`${cap(did)}.`);
      if (c.second) {
        parts.push(`Alternativa ${b(uciToSan(c.fenBefore, c.second.move))} ar fi dat doar ${formatScore(c.second.score, c.color)}, față de ${formatScore(best.score, c.color)}.`);
      }
      break;
    }
    case 'best':
      parts.push(`${san} este cea mai bună mutare. ${pick(lines.good || ['Bravo!'])}`);
      parts.push(`${cap(did)}.`);
      break;
    case 'excellent':
      parts.push(`${san} — excelent! ${cap(did)}.`);
      parts.push(`Motorul prefera puțin ${b(bestSan)}, dar diferența e foarte mică.`);
      break;
    case 'good':
      parts.push(`${san} e o mutare bună: ${did}.`);
      parts.push(describeBest(c).replace('Mai bine era', 'Puțin mai precis era'));
      break;
    case 'inaccuracy':
      parts.push(`${san} e o imprecizie. ${cap(did)}, dar există ceva mai bun.`);
      parts.push(describeRefutation(c));
      parts.push(describeBest(c));
      break;
    case 'mistake':
      parts.push(`${san} e o greșeală. ${pick(lines.bad || ['Hmm...'])}`);
      parts.push(describeRefutation(c));
      parts.push(describeBest(c));
      break;
    case 'blunder':
      parts.push(`${san}?? e o gafă! ${pick(lines.bad || ['Oops!'])}`);
      parts.push(describeRefutation(c));
      parts.push(describeBest(c));
      break;
    case 'miss':
      parts.push(`${san} — ai ratat o ocazie! Mutarea mea anterioară a fost o greșeală pe care o puteai pedepsi.`);
      parts.push(describeBest(c));
      break;
    default:
      parts.push(`${san}: ${did}.`);
  }
  return parts.filter(Boolean).map((p) => `<p>${p}</p>`).join('');
}

/** Explicația pentru mutarea antrenorului. */
export function explainCoachMove({ fenBefore, move, lastMove, bookName }) {
  const { ideas } = analyzeIdeas(fenBefore, move, lastMove);
  const pos = positive(ideas);
  const text = pos.length ? ideasText(pos, 'me') : genericMove(move, 'me');
  const book = bookName ? ` <span class="muted">(teorie — <i>${bookName}</i>)</span>` : '';
  return `<p>Eu joc ${b(move.san)}${book}: ${text}.</p>`;
}

/** Text pentru o amenințare (mutarea pe care aș juca-o dacă ar fi din nou rândul meu). */
export function explainThreat(fenFlipped, line, coachColor) {
  if (!line || !line.move) return '';
  const mate = mateFor(coachColor, line.score);
  const san = uciToSan(fenFlipped, line.move);
  if (mate && mate <= 3) {
    return `<p class="threat">⚠️ Atenție: amenint mat${mate > 1 ? ` în ${mate}` : ''}, începând cu ${b(san)}.</p>`;
  }
  const out = materialOutcome(fenFlipped, line.pv, coachColor, 5);
  const nt = netPieces(out.gained, out.lost);
  if (out.net >= 2 && nt.gained.length) {
    const { ideas } = analyzeIdeas(fenFlipped, uciToObj(line.move), null);
    const pos = positive(ideas);
    return `<p class="threat">⚠️ Atenție: amenint ${b(san)}${pos.length ? ` — ${ideasText(pos, 'me')}` : ''}. Ai putea pierde ${listPieces(nt.gained)}.</p>`;
  }
  return '';
}

export function hintText(fen, line, level, lastMove) {
  const c = new Chess(fen);
  const mv = uciToObj(line.move);
  const p = c.get(mv.from);
  if (level === 1) {
    return `<p>💡 Uită-te la ${art(p.type)} de pe ${mv.from}. Ce poate face de acolo?</p>`;
  }
  const san = uciToSan(fen, line.move);
  const { m, ideas } = analyzeIdeas(fen, mv, lastMove);
  const pos = positive(ideas);
  const mate = mateFor(c.turn(), line.score);
  let s = `💡 Cea mai bună mutare e ${b(san)}`;
  if (mate) s += ` — duce la mat în ${mate}!`;
  else s += pos.length ? `: ${ideasText(pos, 'you')}.` : m ? `: ${genericMove(m, 'you')}.` : '.';
  return `<p>${s}</p>`;
}
