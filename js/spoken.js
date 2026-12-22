// What Tabiya says aloud. A written comment is full of squares, lines and numbers; this turns it into
// short spoken phrases, each of which was recorded once (scripts/build-voice.mjs) and lives in assets/voice.
const PIECE = { K: 'King', Q: 'Queen', R: 'Rook', B: 'Bishop', N: 'Knight' };
const SAN = /(?:O-O-O|O-O|[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8](?:=[QRBN])?|[a-h][18]=[QRBN]|[a-h][1-8])[+#]?/;
const M = `(${SAN.source})`;
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** "Nbxd7+" -> ["Knight takes d7.", "Check."] */
export function sayMove(san) {
  const out = [];
  const m = /^([KQRBN])?[a-h]?[1-8]?(x)?([a-h][1-8])(?:=([QRBN]))?/.exec(san);
  if (/^O-O-O/.test(san)) out.push('Castles queenside.');
  else if (/^O-O/.test(san)) out.push('Castles kingside.');
  else if (m) {
    const [, p, x, to, promo] = m;
    out.push(`${p ? `${PIECE[p]} ` : x ? 'Pawn ' : 'Pawn to '}${x ? 'takes ' : p ? 'to ' : ''}${to}.`);
    if (promo) out.push(`Promoting to a ${PIECE[promo].toLowerCase()}.`);
  }
  if (/#/.test(san)) out.push('Checkmate!');
  else if (/\+/.test(san)) out.push('Check.');
  return out;
}

const WORTH = ['king', 'queen', 'rook', 'bishop', 'knight', 'pawn'];
/** One clause, "you take my knight on e5" -> "You take my knight." Null when there is nothing worth saying. */
export function clause(text) {
  let t = text.trim().replace(/[.!]+$/, '');
  if (/^(you|I) (push|move) (the|my|your) \w+ to [a-h][1-8]$/i.test(t)) return null; // the move was just named
  t = t.replace(/ on [a-h][1-8]/g, '').replace(/ the (half-open|open) [a-h]-file/, ' the $1 file').replace(/ \([^)]*\)/g, '');
  const fork = /^(you|I) fork: \1 attack (.*) at the same time$/.exec(t);
  if (fork) {
    const list = fork[2].split(/, | and /).sort((a, b) => WORTH.indexOf(a.split(' ')[1]) - WORTH.indexOf(b.split(' ')[1]));
    t = list.length === 2 ? `${fork[1]} fork ${list.join(' and ')}` : `${fork[1]} attack ${list.length > 2 ? 'three pieces' : 'two pieces'} at once`;
  }
  t = t.replace(/^(you|I) attack (my|your) (\w+)(?: with a pawn)?, and it can't simply step away.*$/, '$1 attack $2 pinned $3');
  return `${cap(t)}.`;
}
export const clauses = (text) => text.split(/, and (?=you |I )|, (?=you |I )/).map(clause).filter(Boolean);

const pieces = (list) => (/^(?:a|two|three) \w+$/.test(list) || /^a \w+ and a pawn$/.test(list) ? list : 'material');
/** "<b>Qg5</b>, which wins a rook" / "mate in 2, starting with Qg5" */
function threat(t) {
  let m = new RegExp(`^${M}, which wins (.*)$`).exec(t);
  if (m) return [...sayMove(m[1]), `That wins ${pieces(m[2])}.`];
  m = new RegExp(`^mate in (\\w+)(?: with|, starting with) ${M}$`).exec(t);
  return m ? [...sayMove(m[2]), m[1] === 'one' ? 'That is mate in one.' : `That is mate in ${m[1]}.`] : [];
}

const R = (src, fn) => [new RegExp(`^${src.replaceAll('SAN', M)}$`), fn];
// Written sentence -> spoken phrases. The first rule that fits wins. An empty list means: better left unsaid.
const RULES = [
  R('SAN[!?]* is (an inaccuracy|a mistake|a blunder|the best move)', (m) => [...sayMove(m[1]), `That is ${m[2]}.`]),
  R('SAN is a book move(?: from the (.*))?', (m) => [...sayMove(m[1]), 'That is a book move.', ...(m[2] ? [`${m[2]}.`] : [])]),
  R('SAN is a good move: (.*)', (m) => [...sayMove(m[1]), 'That is a good move.', ...clauses(m[2])]),
  R('SAN: (.*)', (m) => [...sayMove(m[1]), `${cap(m[2])}.`]),
  R('SAN[!?]*', (m) => sayMove(m[1])),
  R('I play SAN(?: \\(book: .*?\\))?: (.*)', (m) => ['My move.', ...sayMove(m[1]), ...clauses(m[2])]),
  R('Watch out, I threaten (.*)', (m) => ['Watch out, I have a threat.', ...threat(m[1])]),
  R('You missed my threat: (.*)', (m) => ['You missed my threat.', ...threat(m[1])]),
  R('Good job stopping my threat: .*', () => ['Good job, you stopped my threat.']),
  R('Now you threaten (.*)', (m) => ['Now you have a threat of your own.', ...threat(m[1])]),
  R('I would like to play (.*)', (m) => ['I have something in mind.', ...threat(m[1])]),
  R('The strongest reply is SAN(?: \\((.*?)\\))?(?:, and (you lose .*))?(?:, and (my pawn) gets.*)?', (m) => ['The strongest reply?', ...sayMove(m[1]), ...(m[2] ? clauses(m[2]) : []), ...(m[3] ? loss(m[3]) : []), ...(m[4] ? ['And my pawn gets through to promote.'] : [])]),
  R('After .* (you lose .*)', (m) => loss(m[1])),
  R('After .* you would have won back .*', () => ['You would have won it back, and more.']),
  R('After .* you would have won the material back', () => ['You would have won the material back.']),
  R('After .* you would have won (.*?)(?: for .*)?', (m) => [`You would have won ${pieces(m[1])}.`]),
  R('After .* you would have made a new queen', () => ['You would have made a new queen.']),
  R('After .* my pawn promotes', () => ['And my pawn gets through to promote.']),
  R('(Better was|Slightly more precise was|You could have played) SAN(.*)', ([, how, ...m]) => {
    m.unshift('');
    const rest = m[2].replace(/, while your move has a drawback:.*$/, '').replace(/, keeping you .*$/, '');
    const mate = /^, with mate in (\d+)/.exec(rest);
    return [how === 'Better was' ? 'This was better.' : `${how} this.`, ...sayMove(m[1]), ...(mate ? [`With mate in ${mate[1]}.`] : rest.startsWith(', which does') ? ['It does the same job, a little better.'] : rest.startsWith(': ') ? clauses(rest.slice(2)) : [])];
  }),
  R('The best move is SAN(?:, with mate in (\\d+))?: (.*)', (m) => ['The best move?', ...sayMove(m[1]), ...(m[2] ? [`With mate in ${m[2]}.`] : clauses(m[3]))]),
  R('Hint: look at your (\\w+) on [a-h][1-8]', (m) => [`Look at your ${m[1]}.`]),
  R('This allows mate(?: in (\\d+))?.*', (m) => [m[1] ? `This allows mate in ${m[1]}.` : 'This allows mate.']),
  R('You had a forced mate.*', () => ['You had a forced mate, and let it go.']),
  R('The idea is clear.*', () => ['The idea is clear, but there is a problem.']),
  R('It looks like you are giving material away.*', () => ['It looks like you are giving material away, but it works.']),
  R('It was the only good move.*', () => ['It was the only good move.']),
  R('My previous move.*', () => ['My last move was a mistake.']),
  R('You don\'t lose material, but.*', () => ['You don\'t lose material, but your position gets weaker.']),
  R('You don\'t lose material right away.*', () => ['You don\'t lose material right away, but your position gets worse.']),
  R('The material ends up level.*', () => ['The material ends up level, but your position gets worse.']),
  R('You miss a chance to win material.*', () => ['You miss a chance to win material.']),
  R('You miss the chance to push.*', () => ['You miss the chance to promote your pawn.']),
  R('You don\'t take back.*', () => ['You don\'t take back.']),
  R('(Your \\w+) on [a-h][1-8] was already under attack.*', (m) => [`${m[1]} was already under attack.`]),
  R('(?:The problem|On top of that)[:,] (.*?)(?:, even though you were better)?', (m) => clauses(m[1])),
  R('One thing to watch: (.*)', (m) => ['One thing to watch.', ...clauses(m[1])]),
  R('Careful: (.*?), even though.*', (m) => ['Careful!', ...clauses(m[1])]),
  R('Keep an eye on your (.*?): .*', (m) => m[1].split(/, | and /).map((x) => `Keep an eye on your ${x.replace(/ on [a-h][1-8]/, '')}.`)),
  R('This line goes SAN', (m) => ['This line goes another way.', ...sayMove(m[1])]),
  R('That is [a-h][1-8]', () => []),
  R('(?:The engine slightly preferred|Both moves mate|Lucky for you|The plan would have been|SAN was quicker).*', () => []),
  R('((?:you|You|I|Your|My|my|the|The|it|It|there|There) .*)', (m) => clauses(m[1])),
];
function loss(t) {
  const m = /^you lose (.*?)(?: and get only .* back)?$/.exec(t);
  return m ? [`You lose ${pieces(m[1])}.`] : [];
}

const plain = (html) => html.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const GRADE = new RegExp(`${M}[!?]{1,2}(?=[ :])(?! [A-Z])`, 'g');
/** Splits at sentence ends, but not inside "12. Nf3", "Nf3?? is" or a quoted question. */
export const sentences = (t) => t.replace(GRADE, '$1').replace(/(?<![a-h\d])(\d+)(?:\.|…)+\s*(?=[a-hKQRBNO])/g, '$1: ')
  .split(/(?<=[.!?]["')]?)\s+/).map((x) => x.trim()).filter(Boolean);

/** The text of a recorded phrase, exactly as it was sent to the voice. */
export const normal = (t) => plain(t).replace(/\*\*/g, '').replace(/"/g, '').replace(/…/g, '...').replace(/\?\.$/, '?').replace(/\?,/g, ',');

/** html -> phrases to play. has(text): was it recorded? miss(text) hears about what had to be left out. */
export function script(html, has, miss = () => {}) {
  const out = [];
  const paras = html.replace(/<p class="muted">[\s\S]*?<\/p>/g, '').replace(/ <span class="muted">\([\s\S]*?\)<\/span>/g, '').split(/<\/p>/);
  for (const p of paras) {
    const text = plain(p).replace(/^Lesson: /, '');
    if (!text) continue;
    const list = sentences(text);
    for (let i = 0; i < list.length;) {
      // The longest run of sentences recorded in one go sounds best.
      let j = list.length;
      while (j > i && !has(normal(list.slice(i, j).join(' ')))) j--;
      if (j > i) { out.push(normal(list.slice(i, j).join(' '))); i = j; continue; }
      const s = list[i++];
      const bare = s.replace(/[.!?]+$/, '');
      const rule = RULES.map(([re, fn]) => { const m = re.exec(bare); return m && (() => fn(m)); }).find(Boolean);
      if (!rule) { miss(s); continue; }
      for (const x of rule()) {
        const n = normal(x);
        const alt = [n, n.replace(/\.$/, '!'), n.replace(/!$/, '.')].find(has);
        if (alt) out.push(alt);
        else miss(n);
      }
    }
  }
  return out.filter((x, i) => x !== out[i - 1]);
}

/** Short file name for a phrase. */
export function clipId(text) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  return (h >>> 0).toString(36).padStart(7, '0');
}
