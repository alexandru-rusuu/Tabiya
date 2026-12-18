// Explicații în limba română. Vorbitorul e mereu Tabiya: "tu" = jucătorul, "eu" = Tabiya.
import { Chess } from '../vendor/chess.js';
import { other, uciToObj, uciToSan, safeMove, materialOutcome, netPieces } from './chesslib.js';
import { analyzeMove } from './motifs.js';
import { mateFor, formatScore, moverWin } from './analysis.js';

// ------------------------------------------------------------------ gramatică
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
const ag = (t, base) => (NAMES[t].f ? `${base}ă` : base); // acord: atacat / atacată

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
  parts = [...new Set(parts.filter(Boolean))];
  if (parts.length <= 1) return parts[0] || '';
  return `${parts.slice(0, -1).join(', ')} și ${parts[parts.length - 1]}`;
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

/** Cum arată poziția pentru cineva, în cuvinte. */
export function winLabel(win) {
  if (win >= 97) return 'câștigată';
  if (win >= 80) return 'mult mai bună';
  if (win >= 62) return 'mai bună';
  if (win >= 38) return 'cam egală';
  if (win >= 20) return 'mai slabă';
  if (win >= 3) return 'mult mai slabă';
  return 'pierdută';
}

// ------------------------------------------------------------------ motive -> text
const SKIP_WITH = {
  check: ['fork', 'mate', 'doubleCheck', 'discoveredCheck'],
  capture: ['winExchange', 'recapture', 'trade', 'enpassant'],
  develop: ['castle'],
  centralize: ['outpost'],
  attack: ['fork', 'hitPinned'],
  activate: ['castle', 'develop', 'openFile', 'outpost'],
};

function motifText(x, person) {
  const you = person === 'you';
  const own = you ? 'tău' : 'meu';
  const theirs = you ? 'meu' : 'tău';
  const Y = (a, m) => (you ? a : m);
  switch (x.t) {
    case 'mate': return Y(`dai șah mat${x.pattern ? ` (mat ${x.pattern})` : ''}`, `îți dau șah mat${x.pattern ? ` (mat ${x.pattern})` : ''}`);
    case 'stalemate': return Y('dai pat: adversarul nu mai are nicio mutare legală, deci e remiză', 'fac pat, deci e remiză');
    case 'insufficient': return 'rămâne prea puțin material pentru mat, deci e remiză';
    case 'repetition': return Y('repeți poziția a treia oară, deci e remiză', 'repet poziția a treia oară, deci e remiză');
    case 'onlyMove': return 'era singura mutare legală';
    case 'escapeCheck':
      if (x.how === 'king') return Y('ieși din șah mutând regele', 'ies din șah mutând regele');
      if (x.how === 'captureChecker') return Y('ieși din șah luând piesa care dădea șah', 'ies din șah luând piesa care dădea șah');
      return Y('parezi șahul punând o piesă la mijloc', 'parez șahul punând o piesă la mijloc');
    case 'promote': return Y(`transformi pionul în ${NAMES[x.piece].n}${x.under ? ' (sub-promovare!)' : ''}`, `îmi transform pionul în ${NAMES[x.piece].n}`);
    case 'enpassant': return Y('iei pionul meu en passant', 'iau pionul tău en passant');
    case 'recapture': return Y(`recuperezi materialul luând ${poss(x.piece, theirs)}`, `recuperez materialul luând ${poss(x.piece, theirs)}`);
    case 'trade': return Y(`faci un schimb, luând ${poss(x.piece, theirs)}`, `fac un schimb, luând ${poss(x.piece, theirs)}`);
    case 'tradeAhead': return Y('simplifici poziția: cu material în plus, fiecare schimb te apropie de victorie', 'simplific poziția, pentru că am material în plus');
    case 'tradeBehind': return Y('schimbi piese deși ai mai puțin material, iar asta îți scade șansele', 'schimb piese deși am mai puțin material');
    case 'winExchange': return Y(`câștigi material: dai ${indef(x.mover)} pe ${poss(x.piece, theirs)}`, `câștig material: dau ${indef(x.mover)} pe ${poss(x.piece, theirs)}`);
    case 'capture': return Y(`iei ${poss(x.piece, theirs)} de pe ${x.sq}`, `iau ${poss(x.piece, theirs)} de pe ${x.sq}`);
    case 'givePair': return Y('renunți la perechea de nebuni', 'renunț la perechea de nebuni');
    case 'doubleCheck': return Y('dai șah dublu, iar regele e obligat să fugă', 'îți dau șah dublu, iar regele e obligat să fugă');
    case 'discoveredCheck': return Y(`dai șah descoperit cu ${art(x.piece)}`, `îți dau șah descoperit cu ${art(x.piece)}`);
    case 'check': return Y('dai șah', 'îți dau șah');
    case 'fork': {
      const list = joinAnd(x.targets.map((t) => (t.sq ? `${poss(t.piece, theirs)} de pe ${t.sq}` : poss(t.piece, theirs))));
      return Y(`faci o furculiță: ataci simultan ${list}`, `fac o furculiță: atac simultan ${list}`);
    }
    case 'attack': return Y(`ataci ${poss(x.piece, theirs)} de pe ${x.sq}`, `atac ${poss(x.piece, theirs)} de pe ${x.sq}`);
    case 'discovered': return Y(`faci un atac descoperit: acum ${poss(x.piece, own)} atacă ${poss(x.target, theirs)}`, `fac un atac descoperit: acum ${poss(x.piece, own)} atacă ${poss(x.target, theirs)}`);
    case 'pin':
      return x.absolute
        ? Y(`legi ${poss(x.pinned, theirs)} de rege, așa că nu se mai poate mișca`, `îți leg ${art(x.pinned)} de rege, așa că nu se mai poate mișca`)
        : Y(`legi ${poss(x.pinned, theirs)} de ${poss(x.behind, theirs)}`, `îți leg ${art(x.pinned)} de ${NAMES[x.behind].n}`);
    case 'skewer': return Y(`faci o frigăruie: ${poss(x.front, theirs)} trebuie să fugă și lasă descoperit${NAMES[x.back].f ? 'ă' : ''} ${poss(x.back, theirs)} din spate`, `fac o frigăruie: ${poss(x.front, theirs)} trebuie să fugă și lasă descoperit${NAMES[x.back].f ? 'ă' : ''} ${poss(x.back, theirs)} din spate`);
    case 'hitPinned': return Y(`ataci ${poss(x.piece, theirs)}, care e ${ag(x.piece, 'legat')} și nu poate fugi`, `atac ${poss(x.piece, theirs)}, care e ${ag(x.piece, 'legat')} și nu poate fugi`);
    case 'getPinned': return Y(`te lași legat: ${poss(x.pinned, own)} rămâne ${ag(x.pinned, 'legat')} de ${x.absolute ? 'rege' : poss(x.behind, own)}`, 'mă las legat');
    case 'getSkewered': return Y(`îți aliniezi ${art(x.front)} și ${art(x.back)} pe aceeași linie cu piesele mele`, 'îmi aliniez piesele');
    case 'removeDefender': return Y(`elimini apărătorul: acum ${poss(x.piece, theirs)} de pe ${x.sq} nu mai e ${ag(x.piece, 'apărat')}`, `elimin apărătorul: acum ${poss(x.piece, theirs)} de pe ${x.sq} nu mai e ${ag(x.piece, 'apărat')}`);
    case 'escape': return Y(`îți salvezi ${art(x.piece)}, care era ${ag(x.piece, 'atacat')}`, `îmi retrag ${art(x.piece)} din atac`);
    case 'defend': return Y(`aperi ${poss(x.piece, own)} de pe ${x.sq}`, `îmi apăr ${art(x.piece)} de pe ${x.sq}`);
    case 'castle': return Y(`faci rocada ${x.side} și îți pui regele la adăpost`, `fac rocada ${x.side} ca să-mi pun regele la adăpost`);
    case 'loseCastle': return Y('muți regele și pierzi dreptul la rocadă', 'îmi mut regele');
    case 'loseCastleSide': return Y('muți turnul și pierzi rocada pe partea aceea', 'îmi mut turnul');
    case 'kingActive': return Y('îți activezi regele (în final, regele e o piesă de atac)', 'îmi activez regele, pentru că în final regele e o piesă de atac');
    case 'develop': return Y(`îți dezvolți ${art(x.piece)}`, `îmi dezvolt ${art(x.piece)}`);
    case 'fianchetto': return Y('pui nebunul în fianchetto, pe diagonala lungă', 'îmi pun nebunul în fianchetto, pe diagonala lungă');
    case 'center': return Y('ocupi centrul cu un pion', 'ocup centrul cu un pion');
    case 'centerFight': return Y('lupți pentru controlul centrului', 'lupt pentru controlul centrului');
    case 'centralize': return Y(`îți centralizezi ${art(x.piece)}`, `îmi centralizez ${art(x.piece)}`);
    case 'queenEarly': return Y('scoți dama devreme, înainte să-ți dezvolți piesele', 'îmi scot dama devreme');
    case 'samePieceTwice': return Y(`muți ${art(x.piece)} a doua oară în deschidere, în loc să aduci o piesă nouă în joc`, `îmi mut din nou ${art(x.piece)}`);
    case 'knightRim': return Y('duci calul la margine, unde controlează puține câmpuri', 'îmi duc calul la margine');
    case 'outpost': return Y(`pui calul pe avanpostul de pe ${x.sq}, de unde pionii mei nu-l pot alunga`, `îmi pun calul pe avanpostul de pe ${x.sq}, de unde pionii tăi nu-l pot alunga`);
    case 'openFile': return Y(`pui turnul pe coloana deschisă ${x.file}`, `îmi pun turnul pe coloana deschisă ${x.file}`);
    case 'semiOpenFile': return Y(`pui turnul pe coloana semideschisă ${x.file}`, `îmi pun turnul pe coloana semideschisă ${x.file}`);
    case 'seventh': return Y('îți duci turnul pe linia a 7-a, în tabăra mea', 'îmi duc turnul adânc în tabăra ta');
    case 'luft': return Y('faci loc regelui (luft), ca să nu primești mat pe ultima linie', 'îi fac loc regelui (luft), ca să nu primesc mat pe ultima linie');
    case 'weakenKing': return Y('împingi un pion din fața regelui și îi slăbești adăpostul', 'împing un pion din fața regelui');
    case 'createPassed': return Y('îți creezi un pion liber', 'îmi creez un pion liber');
    case 'pushPassed': return Y('împingi pionul liber spre transformare', 'împing pionul liber spre transformare');
    case 'doubled': return Y('îți dublezi pionii', 'îmi dublez pionii');
    case 'isolated': return Y('rămâi cu un pion izolat', 'rămân cu un pion izolat');
    case 'oppDoubled': return Y('îmi strici structura de pioni (pioni dublați)', 'îți stric structura de pioni (pioni dublați)');
    case 'activate': return Y('îți activezi piesele', 'îmi activez piesele');
    case 'passive': return Y('îți pui piesele într-o poziție pasivă', 'mă retrag');
    case 'hangs': return Y(`îți lași ${art(x.piece)} în priză pe ${x.sq}`, `îmi las ${art(x.piece)} în priză pe ${x.sq}`);
    case 'leaves': return Y(`lași ${poss(x.piece, own)} de pe ${x.sq} fără apărare`, `las ${poss(x.piece, own)} de pe ${x.sq} fără apărare`);
    case 'backRank': return Y('regele tău rămâne fără căsuțe de scăpare pe ultima linie', 'regele meu rămâne pe ultima linie');
    default: return '';
  }
}

function pickMotifs(motifs, { neg = false, max = 3 } = {}) {
  const list = motifs.filter((x) => !!x.neg === neg && x.t !== 'onlyMove');
  const ts = new Set(list.map((x) => x.t));
  return list.filter((x) => !(SKIP_WITH[x.t] || []).some((t) => ts.has(t))).slice(0, max);
}

export function motifsText(motifs, person, opts) {
  return joinAnd(pickMotifs(motifs, opts).map((x) => motifText(x, person)));
}

function genericMove(m, person) {
  const you = person === 'you';
  if (m.piece === 'p') return you ? `avansezi pionul pe ${m.to}` : `împing pionul pe ${m.to}`;
  if (m.piece === 'k') return you ? `muți regele pe ${m.to}` : `îmi mut regele pe ${m.to}`;
  return you ? `îți repoziționezi ${art(m.piece)} pe ${m.to}` : `îmi repoziționez ${art(m.piece)} pe ${m.to}`;
}

/** Ce face o mutare, în cuvinte (cu rezervă generică). */
export function describe(fen, move, person, ctx) {
  const { m, motifs } = analyzeMove(fen, move, ctx);
  if (!m) return { m, motifs: [], text: '' };
  const t = motifsText(motifs, person);
  return { m, motifs, text: t || genericMove(m, person) };
}

// ------------------------------------------------------------------ amenințări
/** Ce ar face `color` dacă ar muta din nou (linia vine din poziția cu rândul întors). */
export function threatInfo(fenFlipped, line, color) {
  if (!line?.move) return null;
  const san = uciToSan(fenFlipped, line.move);
  const mate = mateFor(color, line.score);
  if (mate && mate <= 3) return { san, mate, move: line.move, text: mate === 1 ? `mat imediat cu ${b(san)}` : `mat în ${mate}, începând cu ${b(san)}` };
  const out = materialOutcome(fenFlipped, line.pv, color, 5);
  const n = netPieces(out.gained, out.lost);
  if (out.net >= 2 && n.gained.length) {
    return { san, gain: n.gained, move: line.move, text: `${b(san)}, care câștigă ${listPieces(n.gained)}` };
  }
  return null;
}

// ------------------------------------------------------------------ lecții
const LESSONS = {
  mateAllowed: 'Când regele are puține căsuțe libere, orice șah poate fi mortal. Înainte să muți, verifică toate șahurile pe care le poate da adversarul.',
  ignoredThreat: 'După fiecare mutare a adversarului, întreabă-te întâi „ce vrea să facă?” și abia apoi caută-ți propriul plan.',
  hangs: 'Regula de aur: înainte de fiecare mutare, întreabă-te „ce poate lua adversarul după mutarea mea?”.',
  fork: 'Atenție la piesele aflate la o săritură de cal una de alta și la piesele neapărate: sunt ținte perfecte pentru furculițe.',
  pin: 'Nu-ți alinia regele sau dama pe aceeași linie cu nebunii, turnurile sau dama adversarului: așa apar legăturile.',
  skewer: 'Piesele valoroase aliniate pe aceeași linie sunt vulnerabile la frigărui.',
  missed: 'Când adversarul greșește, caută forțat, în ordinea asta: șahuri, capturi, amenințări.',
  queenEarly: 'În deschidere, dezvoltă întâi caii și nebunii. Dama scoasă devreme pierde timp fugind de atacuri.',
  samePieceTwice: 'În deschidere, fiecare mutare ar trebui să aducă o piesă nouă în joc.',
  loseCastle: 'Rocada e cea mai rapidă cale să-ți pui regele la adăpost și să-ți activezi turnul.',
  weakenKing: 'Pionii din fața regelui rocat sunt scutul lui: mută-i doar cu un motiv clar.',
  knightRim: 'Un cal la margine controlează doar jumătate din câmpurile pe care le-ar controla în centru.',
  structure: 'Pionii dublați sau izolați devin ținte ușoare, mai ales în final.',
  tradeBehind: 'Când ai mai puțin material, evită schimburile. Când ai mai mult, caută-le.',
  backRank: 'Un pion mutat în fața regelui (luft) previne matul pe ultima linie.',
  stalemate: 'Când câștigi, verifică mereu că adversarul are măcar o mutare legală.',
  repetition: 'Când ești în avantaj, evită să repeți poziția: a treia repetare înseamnă remiză.',
  passive: 'Piesele active, centralizate și cu multe mutări posibile, valorează mai mult decât cele pasive.',
  positional: 'Nu orice greșeală pierde material imediat. Uneori mutarea mai bună doar îți păstrează piesele mai active și regele mai sigur.',
  endgameKing: 'În final, regele devine o piesă de atac: adu-l spre centru.',
};

const lessonFor = (issue) => (LESSONS[issue] ? `<p class="lesson"><b>Lecție:</b> ${LESSONS[issue]}</p>` : '');

// ------------------------------------------------------------------ explicația pentru jucător
/**
 * c: { cls, move, fenBefore, fenAfter, pre, postLine, postScore, color, ctx, bookName, voice,
 *      second, threatBefore: {fen, line}, newThreat: {fen, line}, prevCoach: {san, negText}, repetition }
 * Returnează { html, mood }.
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
      P.push(`${san} e o mutare de teorie${c.bookName ? ` din <i>${c.bookName}</i>` : ''}. ${v.say('book')}`);
      P.push(`${cap(did)}.`);
      break;
    case 'brilliant':
      P.push(`${san}!! ${v.say('brilliant')}`);
      P.push(`${cap(did)}.`);
      if (c.postLine?.pv?.length) P.push(`Pare că dai material degeaba, dar după ${formatLine(c.fenAfter, c.postLine.pv, 5)} poziția ta e ${winLabel(winAfter)}.`);
      break;
    case 'great':
      P.push(`${san}! ${v.say('great')}`);
      P.push(`${cap(did)}.`);
      if (c.second) {
        const sSan = uciToSan(c.fenBefore, c.second.move);
        P.push(`Era singura mutare bună: de exemplu, ${b(sSan)} ar fi lăsat poziția ${winLabel(moverWin(c.color, c.second.score))}, iar acum e ${winLabel(winAfter)}.`);
      }
      break;
    case 'best':
      P.push(`${san} e cea mai bună mutare. ${v.say('best')}`);
      P.push(`${cap(did)}.`);
      break;
    case 'excellent':
      P.push(`${san}: ${v.say('excellent')} ${cap(did)}.`);
      P.push(`Motorul prefera la limită ${b(bestSan)}, dar diferența e neglijabilă.`);
      break;
    case 'good':
      P.push(`${san} e o mutare bună: ${did}.`);
      P.push(betterPart(c, 'Puțin mai precis era', motifs));
      break;
    case 'miss':
      P.push(`${san}: ${v.say('miss')}`);
      if (c.prevCoach) P.push(`Mutarea mea anterioară, ${b(c.prevCoach.san)}, a fost o greșeală${c.prevCoach.negText ? `: ${c.prevCoach.negText}` : ''}.`);
      P.push(betterPart(c, 'Puteai juca', motifs, true));
      if (negs.length) P.push(`Pe deasupra, ${motifsText(motifs, 'you', { neg: true, max: 2 })}.`);
      issue = 'missed';
      break;
    default: {
      const word = { inaccuracy: 'o imprecizie', mistake: 'o greșeală', blunder: 'o gafă' }[c.cls];
      const mark = { inaccuracy: '?!', mistake: '?', blunder: '??' }[c.cls];
      P.push(`${san}${mark} e ${word}. ${v.say(c.cls)}`);
      if (alreadyLost) P.push('Poziția era deja foarte grea, așa că diferența contează mai puțin, dar merită văzut ce era mai bine.');
      if (special) {
        P.push(`Problema: ${motifText(special, 'you')}${winBest > 70 ? ', deși erai în avantaj' : ''}.`);
        issue = special.t === 'insufficient' ? 'positional' : special.t;
      } else {
        const posText = motifsText(motifs.filter((x) => !['activate'].includes(x.t)), 'you');
        if (posText && !negs.length) P.push(`Ideea ta e clară (${posText}), dar are o problemă.`);
        const ref = refutationPart(c, motifs, ignored ? threatB : null);
        P.push(ref.html);
        issue = ref.issue;
      }
      P.push(betterPart(c, 'Mai bine era', motifs));
    }
  }

  if (special && !['inaccuracy', 'mistake', 'blunder'].includes(c.cls)) {
    const t = motifText(special, 'you');
    if (winBest > 70 && (special.t === 'stalemate' || special.t === 'repetition')) {
      P.push(`Atenție: ${t}, deși erai în avantaj!`);
      issue = special.t;
    } else P.push(`${cap(t)}.`);
  }

  if (!['inaccuracy', 'mistake', 'blunder'].includes(c.cls)) {
    if (parried && threatB) P.push(`Bine că ai oprit amenințarea mea: ${threatB.text}.`);
    if (myThreat && !alreadyWon) P.push(`Acum ameninți ${myThreat.text}.`);
    if (negs.length && c.cls !== 'miss' && winAfter > 30) P.push(`Un singur lucru de urmărit: ${motifsText(motifs, 'you', { neg: true, max: 2 })}.`);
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

/** De ce e greșită mutarea: răspunsul meu și ce pierzi. */
function refutationPart(c, playedMotifs, ignoredThreat) {
  const ref = c.postLine;
  const opp = other(c.color);
  const negs = pickMotifs(playedMotifs, { neg: true, max: 2 });
  let html = '';
  let issue = null;

  if (ignoredThreat) {
    html += `N-ai observat amenințarea mea: ${ignoredThreat.text}. `;
    issue = 'ignoredThreat';
  }
  if (!ref?.move) return { html: html || 'Poziția ta se înrăutățește.', issue: issue || 'positional' };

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
    html += `Asta îmi permite să-ți dau mat${mate > 1 ? ` în ${mate} mutări` : ''}${pattern ? ` (mat ${pattern})` : ''}: ${formatLine(c.fenAfter, ref.pv, mate * 2 - 1)}.`;
    return { html, issue: issue || (pattern === 'pe ultima linie' ? 'backRank' : 'mateAllowed') };
  }

  const out = materialOutcome(c.fenAfter, ref.pv, c.color, 7);
  const n = netPieces(out.gained, out.lost);
  const refD = analyzeMove(c.fenAfter, uciToObj(ref.move), { lastMove: c.move });
  const refText = motifsText(refD.motifs, 'me');
  const tactic = refD.motifs.find((x) => ['fork', 'pin', 'skewer', 'discovered', 'discoveredCheck', 'doubleCheck', 'hitPinned', 'removeDefender'].includes(x.t));

  if (negs.length && !ignoredThreat) html += `${cap(motifsText(playedMotifs, 'you', { neg: true, max: 2 }))}. `;
  if (out.net <= -1 && n.lost.length) {
    html += `Pot răspunde cu ${b(refSan)}${refText ? `: ${refText}` : ''}. După ${formatLine(c.fenAfter, ref.pv, out.plies)} pierzi ${listPieces(n.lost)}${n.gained.length ? ` și primești doar ${listPieces(n.gained)}` : ''}.`;
    if (!issue) {
      if (tactic?.t === 'fork') issue = 'fork';
      else if (tactic && ['pin', 'hitPinned'].includes(tactic.t)) issue = 'pin';
      else if (tactic?.t === 'skewer') issue = 'skewer';
      else issue = 'hangs';
    }
  } else if (out.moves.some((m) => m.promotion && m.color === opp)) {
    html += `Pot răspunde cu ${b(refSan)}, iar pionul meu ajunge la transformare: ${formatLine(c.fenAfter, ref.pv, out.plies)}.`;
    issue = issue || 'positional';
  } else {
    const before = winLabel(moverWin(c.color, c.pre.lines[0].score));
    const after = winLabel(moverWin(c.color, c.postScore));
    const evals = `${formatScore(c.pre.lines[0].score, c.color)} → ${formatScore(c.postScore, c.color)}`;
    html += before === after
      ? `Nu pierzi material, dar îți slăbești poziția (evaluare ${evals}).`
      : `Nu pierzi material imediat, dar poziția ta trece de la <i>${before}</i> la <i>${after}</i> (${evals}).`;
    html += ` Cel mai bun răspuns al meu e ${b(refSan)}${refText ? `: ${refText}` : ''}.`;
    issue = issue || 'positional';
  }
  return { html, issue };
}

/** Ce era mai bine și de ce. */
function betterPart(c, intro, playedMotifs, emphasizeGain = false) {
  const best = c.pre.lines[0];
  const bestSan = uciToSan(c.fenBefore, best.move);
  const mate = mateFor(c.color, best.score);
  if (mate) return `${intro} ${b(bestSan)}, cu mat în ${mate}: ${formatLine(c.fenBefore, best.pv, mate * 2 - 1)}!`;
  const bd = analyzeMove(c.fenBefore, uciToObj(best.move), c.ctx);
  const bestText = motifsText(bd.motifs, 'you');
  let s = `${intro} ${b(bestSan)}${bestText ? `: ${bestText}` : bd.m ? `, adică ${genericMove(bd.m, 'you')}` : ''}`;
  const out = materialOutcome(c.fenBefore, best.pv, c.color, 7);
  const n = netPieces(out.gained, out.lost);
  if (out.net >= 1 && n.gained.length) {
    s += `. După ${formatLine(c.fenBefore, best.pv, out.plies)} câștigai ${listPieces(n.gained)}${n.lost.length ? ` pentru ${listPieces(n.lost)}` : ''}`;
  } else if (out.promoted) {
    s += `. După ${formatLine(c.fenBefore, best.pv, out.plies)} îți făceai damă`;
  } else if (!emphasizeGain) {
    const bestNeg = new Set(bd.motifs.filter((x) => x.neg).map((x) => x.t));
    const avoided = playedMotifs.find((x) => x.neg && !bestNeg.has(x.t));
    if (avoided) s += `, iar așa nu ${motifText(avoided, 'you')}`;
    if (best.pv.length >= 3) s += `. Planul ar fi fost ${formatLine(c.fenBefore, best.pv, 3)}`;
  }
  return `${s}.`;
}

// ------------------------------------------------------------------ explicația pentru mutarea lui Tabiya
export function explainCoachMove({ fenBefore, move, ctx, bookName, threat }) {
  const { m, motifs } = analyzeMove(fenBefore, move, ctx);
  const pos = pickMotifs(motifs, { neg: false, max: 3 });
  const text = pos.length ? joinAnd(pos.map((x) => motifText(x, 'me'))) : genericMove(m, 'me');
  const book = bookName ? ` <span class="muted">(teorie: <i>${bookName}</i>)</span>` : '';
  let html = `<p>Eu joc ${b(move.san)}${book}: ${text}.</p>`;
  if (threat) html += `<p class="threat">Atenție, amenint ${threat.text}.</p>`;
  const mate = motifs.some((x) => x.t === 'mate');
  return { html, mood: mate || threat ? 'smug' : 'neutral' };
}

/** Partea negativă a unei mutări, la persoana I (pentru "Ocazie ratată"). */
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
    let clue = 'Ce poate face de acolo?';
    if (kinds.includes('mate')) clue = 'Există un mat!';
    else if (kinds.some((t) => ['fork', 'pin', 'skewer', 'discovered', 'discoveredCheck', 'doubleCheck', 'hitPinned'].includes(t))) clue = 'Caută o tactică.';
    else if (kinds.some((t) => ['capture', 'winExchange', 'removeDefender'].includes(t))) clue = 'Poți câștiga material.';
    else if (kinds.includes('escape')) clue = 'E în pericol.';
    else if (kinds.includes('castle')) clue = 'Gândește-te la siguranța regelui.';
    else if (kinds.includes('develop')) clue = 'Încă nu ai toate piesele în joc.';
    return `<p>Indiciu: uită-te la ${art(p.type)} de pe ${mv.from}. ${clue}</p>`;
  }
  const san = uciToSan(fen, line.move);
  const { text } = describe(fen, mv, 'you', ctx);
  const mate = mateFor(c.turn(), line.score);
  return `<p>Cea mai bună mutare e ${b(san)}${mate ? `, cu mat în ${mate}` : ''}: ${text}.</p>`;
}
