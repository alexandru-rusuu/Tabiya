// The lesson and puzzle player: learn.html#e4, #practice, #practice/fork, #daily.
import { Chess } from '../vendor/chess.js';
import { Board, pieceImg, setPieceSet } from './board.js';
import { Sounds } from './sound.js';
import { faceSVG, warmFaces, dress } from './tabiya.js';
import './life.js';
import * as speech from './speech.js';
import { uciToObj, moveToUci } from './chesslib.js';
import { LESSONS, RANKS, lessonAt } from './lessons.js';
import { load, update, finish, today, seeded, shuffle, pieceOf } from './course.js';
import * as fx from './fx.js';
import { loadHistory, puzzleList } from './history.js';

// Not every lesson needs these, so they come when they are asked for (see route).
let PUZZLES = [];
let THEMES = [];
let G = null; // js/games.js: Today's three and the time scramble
const needPuzzles = async () => { if (!PUZZLES.length) ({ PUZZLES, THEMES } = await import('./puzzles.js')); };
const needGames = async () => { [G] = await Promise.all([import('./games.js'), needPuzzles()]); };

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const rich = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pick = (a) => a[Math.floor(Math.random() * a.length)];

let prefs = {};
try { prefs = JSON.parse(localStorage.getItem('tabiya.settings.v3') || '{}') || {}; } catch { /* defaults */ }
if (['cburnett', 'merida', 'chessnut', 'fantasy', 'papercut', 'pixel'].includes(prefs.pieces)) setPieceSet(prefs.pieces);
document.documentElement.dataset.board = prefs.board || 'mat';

const sfx = new Sounds();
sfx.enabled = prefs.sound !== false;
let engine = null;
const getEngine = () => (engine ||= (async () => {
  const { Engine } = await import('./engine.js');
  const e = new Engine('vendor/stockfish/stockfish-19-lite-single.js');
  await e.init();
  return e;
})().catch((e) => { engine = null; throw e; }));

// ---------------------------------------------------------------- state
let R = null; // what is running: { steps, at, title, … }
let C = new Chess(); // position on the board
let st = {}; // per-step state
let gen = 0; // anything async from an older step gives up

const board = new Board($('board'), {
  canSelect: (sq) => st.on && !st.tap && C.get(sq)?.color === st.side,
  targets: (sq) => [...new Set(C.moves({ square: sq, verbose: true }).map((m) => m.to))],
  onMove: userMove,
  onTap: (sq) => {
    if (!st.tap) return false;
    if (st.on) tapped(sq);
    return true;
  },
});
fx.setFx(prefs.anim !== false);
board.animate = prefs.anim !== false && !matchMedia('(prefers-reduced-motion: reduce)').matches;

const animOf = (m) => {
  const a = [{ from: m.from, to: m.to }];
  const r = m.color === 'w' ? 1 : 8;
  if (m.flags.includes('k')) a.push({ from: `h${r}`, to: `f${r}` });
  if (m.flags.includes('q')) a.push({ from: `a${r}`, to: `d${r}` });
  return a;
};
const kingSq = () => C.board().flat().find((p) => p && p.type === 'k' && p.color === C.turn())?.square;
function show(m = null, anim = m ? animOf(m) : false) {
  board.setPosition(C.fen(), { lastMove: m, checkSq: C.inCheck() ? kingSq() : null, anim });
  if (m && C.isCheckmate()) { const g = gen; setTimeout(() => { if (g === gen) fx.topple(board, kingSq()); }, 260); }
}

let introRead = null; // the lesson whose introduction was already read aloud
function say(html, mood = 'neutral', kind = '') {
  const intro = R && introRead !== R && !$('intro').classList.contains('quiet') ? $('intro').innerHTML : '';
  introRead = R;
  if (html !== '&nbsp;') speech.say(`<p>${intro}</p><p>${html}</p>`, { fresh: true });
  $('say').innerHTML = html;
  $('say').className = `say ${kind}`;
  $('face').innerHTML = faceSVG(mood);
}
function buttons(list) {
  $('acts').innerHTML = '';
  for (const [label, fn, main] of list) {
    const x = document.createElement(typeof fn === 'string' ? 'a' : 'button');
    x.className = main ? 'btn accent big' : 'btn';
    x.textContent = label;
    if (typeof fn === 'string') x.href = fn;
    else x.onclick = fn;
    $('acts').append(x);
  }
}

// ---------------------------------------------------------------- moving through a lesson
const puzzlesFor = (k) => PUZZLES.filter((p) => p.themes.includes(k));
const pid = (p) => p.fen.split(' ').slice(0, 2).join(' ');
const asStep = (p, ask) => ({ t: 'puzzle', p, ask });

function expand(lesson) {
  const out = [];
  for (const s of lesson.steps) {
    if (s.t !== 'theme') { out.push(s); continue; }
    const used = new Set(out.filter((x) => x.p).map((x) => pid(x.p)));
    const pool = puzzlesFor(s.k).filter((p) => !used.has(pid(p))).sort((a, b) => a.level - b.level);
    const easy = pool.slice(0, Math.max(s.n * 3, Math.ceil(pool.length / 2)));
    for (const p of shuffle(easy, Math.random).slice(0, s.n).sort((a, b) => a.level - b.level)) out.push(asStep(p, s.ask));
  }
  return out;
}

function openLesson(l) {
  R = { lesson: l, title: l.title, kicker: `${l.sq} · ${RANKS[l.rank][0]}`, steps: expand(l), at: 0, clean: true };
  step();
}
function openSet(title, kicker, steps, extra = {}) {
  R = { title, kicker, steps, at: 0, clean: true, ...extra };
  $('intro').textContent = '';
  head();
  step();
}
function head() {
  document.title = `${R.title} · Tabiya`;
  $('title').textContent = R.title;
  $('kicker').textContent = R.kicker;
  $('lesson').classList.remove('hidden');
  $('pick').classList.add('hidden');
  $('stage').classList.remove('hidden');
}
function ticks() {
  $('ticks').innerHTML = R.endless ? '' : R.steps.map((_, i) => `<i class="${i < R.at ? 'past' : i === R.at ? 'cur' : ''}"></i>`).join('');
  $('ticks').setAttribute('aria-label', R.endless ? '' : `Step ${Math.min(R.at + 1, R.steps.length)} of ${R.steps.length}`);
}

function step() {
  gen++;
  engine?.then((e) => e.cancelAll()).catch(() => {});
  if (R.endless && R.at >= R.steps.length) R.steps.push(R.more());
  ticks();
  if (R.at >= R.steps.length) return done();
  const s = R.steps[R.at];
  st = { s, on: false, tries: 0, hints: 0, n: 0 };
  board.setArrows([]);
  board.setMarks([]);
  board.setBadge(null);
  board.clearSelection();
  $('opts').innerHTML = '';
  $('intro').classList.toggle('quiet', R.at > 0);
  ({ take: startTake, tap: startTap, ask: startAsk, move: startMove, puzzle: startPuzzle, play: startPlay, line: startLine, game: startGame })[s.t](s);
}
const next = () => { R.at++; step(); };

function pass(why) {
  st.on = false;
  const at = C.history({ verbose: true }).at(-1)?.to || board.lastMove?.to;
  if (at) fx.chipsAt(board, at, 9);
  sfx.play('great');
  const word = pick(['Yes.', 'Exactly.', 'That\'s it.', 'Good.', 'Right.']);
  say(`<b>${word}</b> ${rich(why || '')}`, 'happy', 'good');
  const last = R.at === R.steps.length - 1 && !R.endless;
  buttons([[last ? 'Finish' : 'Next', next, true]]);
  $('acts').firstChild.focus({ preventScroll: true });
}
function nope(text) {
  st.tries++;
  R.clean = false;
  sfx.play('bad');
  fx.shake(board.el);
  say(`<b>Not that.</b> ${rich(text || 'Look again.')}`, 'worried', 'bad');
}
function pos(fen, side, last = null) {
  C = new Chess(fen, { skipValidation: true });
  st.side = side || C.turn();
  if (!R.keepSide || !st.s.p) board.setOrientation(st.side);
  show(null);
  if (last) board.setPosition(fen, { lastMove: last, checkSq: C.inCheck() ? kingSq() : null });
}

// ---------------------------------------------------------------- step types
function startTake(s) {
  pos(s.fen, 'w');
  st.on = true;
  say(rich(s.ask));
  buttons([]);
}
function startTap(s) {
  pos(s.fen, 'w');
  Object.assign(st, { tap: true, on: true, hit: new Set() });
  board.el.classList.toggle('quiz', R.lesson?.sq === 'a1' && R.at > 0); // the first one is there to be read off
  say(rich(s.ask), 'think');
  buttons([['Show me', () => { R.clean = false; board.setMarks(s.sq); pass(s.why); }]]);
}
function tapped(sq) {
  const s = st.s;
  if (!s.sq.includes(sq)) {
    st.tries++;
    R.clean = false;
    sfx.play('bad');
    say(`That is <b>${sq}</b>. ${rich(s.ask)}`, 'worried', 'bad');
    return;
  }
  st.hit.add(sq);
  board.setMarks([...st.hit]);
  if (st.hit.size === s.sq.length) pass(s.why);
  else sfx.play('move');
}
function startAsk(s) {
  pos(s.fen, new Chess(s.fen, { skipValidation: true }).turn());
  say(rich(s.ask), 'think');
  buttons([]);
  s.a.forEach((a, i) => {
    const x = document.createElement('button');
    x.className = 'opt';
    x.textContent = a;
    x.onclick = () => {
      $('opts').querySelectorAll('button').forEach((y, j) => { y.disabled = true; y.classList.toggle('right', j === s.i); });
      if (i === s.i) return pass(s.why);
      x.classList.add('wrong');
      nope(s.why);
      buttons([['Got it', next, true]]);
    };
    $('opts').append(x);
  });
}
function startMove(s) {
  pos(s.fen);
  st.on = true;
  say(rich(s.ask), 'think');
  buttons([['Hint', hint]]);
}
function startPuzzle(s) {
  const p = s.p;
  pos(p.fen, null, p.prev ? { from: p.prev.slice(0, 2), to: p.prev.slice(2, 4) } : null);
  st.on = true;
  say(`${st.side === 'w' ? 'White' : 'Black'} to move. ${rich(s.ask || 'Find the best move.')}`, 'think');
  buttons([['Hint', hint]]);
}
function startLine(s) {
  pos(new Chess().fen(), s.side);
  st.k = 0;
  say(s.side === 'w' ? 'Play the moves on the board. I\'ll take the other side.' : 'You are Black. I start.');
  lineNext();
}
async function lineNext() {
  const s = st.s;
  const g = gen;
  if (st.k >= s.moves.length) return pass(s.notes[st.k - 1] || 'That is the setup.');
  if (C.turn() !== s.side) {
    await sleep(500);
    if (g !== gen) return;
    show(C.move(s.moves[st.k++]));
    sfx.play('move');
    return lineNext();
  }
  const m = new Chess(C.fen()).move(s.moves[st.k]);
  st.want = m;
  st.on = true;
  board.setArrows([{ from: m.from, to: m.to, color: 'alt' }]);
  $('say').insertAdjacentHTML('beforeend', `<p>Play <b>${esc(m.san)}</b>.</p>`);
  buttons([]);
}
function startGame(s) {
  C = new Chess();
  board.setOrientation('w');
  show(null);
  const done = load().done[R.lesson.sq];
  say(done ? 'You have played this one. Again?' : 'Play it to the end and this square is yours. If it goes badly, resign and try again: it still counts once you have made ten moves.', 'happy');
  buttons([['Play', `play.html?rating=${s.rating}&lesson=${R.lesson.sq}`, true]]);
}
async function startPlay(s) {
  const g = gen;
  pos(s.fen);
  say(rich(s.ask), 'think');
  buttons([['Hint', hint], ['Start over', step]]);
  try {
    st.eng = await getEngine();
  } catch {
    if (g === gen) { say('Stockfish could not start here. You can skip this one.', 'worried', 'bad'); buttons([['Skip', next, true]]); }
    return;
  }
  if (g === gen) st.on = true;
}

// ---------------------------------------------------------------- the user moves
function choosePromotion(color) {
  return new Promise((resolve) => {
    const el = $('promo');
    const done = (t) => { el.classList.add('hidden'); resolve(t); };
    el.innerHTML = '';
    for (const [t, name] of [['q', 'Queen'], ['r', 'Rook'], ['b', 'Bishop'], ['n', 'Knight']]) {
      const x = document.createElement('button');
      x.innerHTML = pieceImg(color, t);
      x.setAttribute('aria-label', name);
      x.onclick = (e) => { e.stopPropagation(); done(t); };
      el.append(x);
    }
    el.onclick = () => done(null);
    el.onkeydown = (e) => { if (e.key === 'Escape') done(null); };
    el.classList.remove('hidden');
    el.firstChild.focus();
  });
}

async function userMove(from, to, { dragged }) {
  if (!st.on) return;
  const g = gen;
  let promotion;
  if (C.moves({ square: from, verbose: true }).some((m) => m.to === to && m.promotion)) {
    promotion = await choosePromotion(st.side);
    if (!promotion && g === gen) return show(null);
  }
  if (g !== gen || !st.on) return;
  const before = C.fen();
  const m = C.move({ from, to, promotion });
  board.setArrows([]);
  board.setMarks([]);
  show(m, dragged ? false : animOf(m));
  sfx.move(m);
  const back = async (text) => {
    nope(text);
    st.on = false;
    await sleep(600);
    if (g !== gen) return;
    C = new Chess(before, { skipValidation: true });
    show(null, [{ from: m.to, to: m.from }]);
    st.on = true;
  };
  const s = st.s;

  if (s.t === 'take') {
    st.n++;
    const left = C.board().flat().filter((p) => p && p.color === 'b').length;
    if (!left) return pass(`${st.n} moves.`);
    if (!m.captured || st.n >= s.max) {
      st.on = false;
      nope(m.captured ? 'Out of moves.' : 'Every move has to take something.');
      await sleep(900);
      if (g === gen) { st.n = 0; pos(s.fen, 'w'); st.on = true; }
      return;
    }
    const f = C.fen().split(' ');
    f[1] = 'w';
    f[3] = '-';
    C = new Chess(f.join(' '), { skipValidation: true });
    return;
  }
  if (s.t === 'line') {
    if (m.san !== st.want.san) return back(`This line goes ${st.want.san}.`).then(() => g === gen && board.setArrows([{ from: st.want.from, to: st.want.to, color: 'alt' }]));
    st.on = false;
    const note = s.notes[st.k++];
    say(note ? rich(note) : '&nbsp;', 'happy');
    return lineNext();
  }
  if (s.t === 'play') return playOn(m, g);
  if (R.run) return runMove(m, g);

  // move and puzzle steps
  const line = s.t === 'puzzle' ? s.p.line : s.line;
  const uci = moveToUci(m);
  const wantUci = line && (s.t === 'puzzle' ? line[st.n] : sanAt(before, line[st.n]));
  const good = C.isCheckmate() || (st.n === 0 && s.t === 'move' ? (s.ok === '#' ? false : s.ok.includes(m.san)) : uci === wantUci);
  if (!good) {
    if (s.t === 'puzzle') miss(s.p);
    return back(C.isStalemate() ? 'That is stalemate: a draw.' : s.ok === '#' || s.p?.mate ? 'The king can still get out.' : m.san.includes('+') ? 'The king walks away from the check and nothing happens.' : 'There is something better.');
  }
  st.n++;
  if (!line || st.n >= line.length || C.isCheckmate()) return solved(s);
  st.on = false;
  say(pick(['Good. And now?', 'Yes. Keep going.', 'Right. Finish it.']), 'happy');
  await sleep(450);
  if (g !== gen) return;
  const r = C.move(s.t === 'puzzle' ? uciToObj(line[st.n]) : line[st.n]);
  st.n++;
  show(r);
  sfx.move(r);
  if (st.n >= line.length) return solved(s);
  st.on = true;
}
const sanAt = (fen, san) => moveToUci(new Chess(fen, { skipValidation: true }).move(san));

async function solved(s) {
  st.on = false;
  if (s.t !== 'puzzle') return pass(s.why);
  const p = s.p;
  const g = gen;
  const { describe } = p.mate ? {} : await import('./explain.js').catch(() => ({}));
  if (g !== gen) return;
  const clean = !st.tries && !st.hints;
  update((c) => {
    c.tried++;
    if (clean) c.solved++;
    if (clean) c.missed = c.missed.filter((x) => x !== pid(p));
  });
  R.marks?.push(clean);
  if (R.streak !== undefined) R.streak = clean ? R.streak + 1 : 0;
  const idea = !describe ? '' : describe(p.fen, uciToObj(p.line[0]), 'you', {}, p.line.slice(1)).text;
  pass(p.mate ? 'Checkmate.' : idea ? `${idea[0].toUpperCase()}${idea.slice(1)}.` : '');
  if (R.streak > 1) $('say').insertAdjacentHTML('beforeend', `<p>${R.streak} in a row.</p>`);
}
const miss = (p) => update((c) => { if (!c.missed.includes(pid(p))) c.missed = [...c.missed, pid(p)].slice(-200); });

async function hint() {
  if (!st.on) return;
  const s = st.s;
  const g = gen;
  R.clean = false;
  let u;
  if (s.t === 'puzzle') { u = s.p.line[st.n]; miss(s.p); } else if (s.t === 'move') {
    u = s.ok === '#' ? moveToUci(C.moves({ verbose: true }).find((m) => m.san.endsWith('#'))) : sanAt(C.fen(), st.n ? s.line[st.n] : s.ok[0]);
  } else {
    const fen = C.fen();
    const r = await st.eng.analyze(fen, { depth: 16, multipv: s.goal === 'promote' ? 4 : 1, movetime: 1500 });
    if (g !== gen || C.fen() !== fen) return;
    // Several moves win a pawn race; suggest the one that shows progress.
    const won = (l) => (l.score.mate ?? l.score.cp / 500) * (st.side === 'w' ? 1 : -1) >= 1;
    const push = s.goal === 'promote' && r?.lines.find((l) => C.get(l.move.slice(0, 2))?.type === 'p' && won(l));
    u = push ? push.move : r?.bestmove;
  }
  if (!u) return;
  if (st.hints++ % 2 === 0) board.setMarks([u.slice(0, 2)]);
  else board.setArrows([{ from: u.slice(0, 2), to: u.slice(2, 4), color: 'alt' }]);
}

// ---------------------------------------------------------------- playing it out against Stockfish
const enough = (c) => c.board().flat().some((p) => p && p.color === st.side && 'qrp'.includes(p.type));
async function playOn(m, g) {
  const s = st.s;
  st.on = false;
  st.n++;
  const fail = (text) => { nope(text); buttons([['Try again', step, true]]); };
  if (C.isCheckmate()) return pass(`Checkmate in ${st.n} moves.`);
  if (C.isDraw() || C.isStalemate()) return s.goal === 'hold' ? pass('A draw. Exactly what you wanted.') : fail(C.isStalemate() ? 'Stalemate. No legal move and no check, so it is a draw.' : 'That is a draw now.');
  const r = await st.eng.analyze(C.fen(), { depth: 14, movetime: 900 });
  if (g !== gen) return;
  if (!r?.bestmove) { say('The engine lost its place. Start over?', 'worried'); return buttons([['Start over', step, true]]); }
  await sleep(250);
  if (g !== gen) return;
  const x = C.move(uciToObj(r.bestmove));
  show(x);
  sfx.move(x);
  if (C.isCheckmate()) return fail('That was checkmate, on you.');
  const sc = r.lines[0]?.score || { cp: 0 };
  const sign = st.side === 'w' ? 1 : -1;
  const v = sign * (sc.mate !== undefined ? (sc.mate > 0 ? 9999 : -9999) : sc.cp);
  if (s.goal === 'promote' && (st.up || m.promotion)) {
    if (x.captured && (x.to === m.to || x.to === st.up)) return fail('It got taken.');
    return pass('One of us made it.');
  }
  if (s.goal === 'hold') {
    if (v < -350) return fail('Now the other side is winning. That last move let them in.');
    if (st.n >= s.n || C.isDraw()) return pass('You held it. Half a point, well earned.');
  } else if (C.isDraw() || !enough(C) || v < 120) return fail(C.isDraw() ? 'It is a draw now.' : 'The win is gone. That last move let them off.');
  st.on = true;
  say(s.goal === 'hold' ? `${s.n - st.n} more ${s.n - st.n === 1 ? 'move' : 'moves'}.` : rich(s.ask), 'think');
}

// ---------------------------------------------------------------- the end of a lesson or set
function done() {
  st = { on: false };
  $('opts').innerHTML = '';
  sfx.play('great');
  if (R.lesson) {
    const l = R.lesson;
    if (l.steps.at(-1).t !== 'game') finish(l.sq);
    try { sessionStorage.setItem('tabiya.won', l.sq); } catch { /* blocked storage: no show at home */ }
    fx.award($('stage'), pieceOf(l), l.sq);
    const n = LESSONS[l.i + 1];
    say(`<b class="own">${l.sq} is yours.</b> <span class="keep">${rich(l.keep)}</span>`, 'wow', 'good');
    buttons([...(n ? [[`Next: ${n.title}`, `#${n.sq}`, true]] : []), ['Back to the board', './']]);
    return;
  }
  if (R.daily) return dailyDone();
  say('<b>That\'s all of them.</b>', 'happy', 'good');
  buttons([['Back to the board', './', true], ['More practice', '#practice']]);
}
function dailyDone() {
  // The first go of the day is the one that counts; playing them again changes nothing.
  const c = update((x) => {
    if (x.days[R.day]) return;
    x.days[R.day] = R.clean ? 2 : 1;
    x.daily = { day: R.day, marks: R.marks, secs: Math.round((Date.now() - R.t0) / 1000) };
  });
  const n = G.streak(c.days);
  fx.cheer($('stage'));
  say(`<b>Done for today.</b> ${R.clean ? 'All three, first try.' : 'The ones you missed are waiting in Practice.'} New ones tomorrow.`, R.clean ? 'proud' : 'happy', 'good');
  if (n > 1) $('say').insertAdjacentHTML('beforeend', `<p><b>${n} days in a row.</b></p>`);
  buttons([...(c.daily?.day === R.day ? [['Share the result', () => send(G.dailyText(c.daily, n)), true]] : []), ['Time scramble', '#scramble'], ['Back to the board', './']]);
}

let toastT;
async function send(text) {
  if (await G.share(text) === 'copied') toast('Copied. Paste it to a friend.');
}
let told = false;
document.addEventListener('tabiya:unsaved', () => {
  if (!told) toast('This browser won\'t let me save. Progress lasts until you close the page');
  told = true;
});
function toast(text) {
  $('toast').textContent = text;
  $('toast').classList.remove('hidden');
  clearTimeout(toastT);
  toastT = setTimeout(() => $('toast').classList.add('hidden'), 2400);
}

// ---------------------------------------------------------------- the time scramble
let timer = null;
function stopRun() {
  clearInterval(timer);
  timer = null;
  document.body.classList.remove('running');
  $('run').classList.add('hidden');
}
function openScramble(ch) {
  stopRun();
  gen++;
  const best = load().best;
  const seed = ch?.seed || G.newSeed();
  R = { title: 'Time scramble', kicker: 'Three minutes', steps: [], at: 0, clean: true, run: { seed, beat: ch?.beat ?? null, list: G.runPuzzles(seed, PUZZLES), i: 0, score: 0, combo: 0, top: 0, missed: 0 } };
  st = { on: false, s: {} };
  $('intro').textContent = '';
  $('ticks').innerHTML = '';
  $('opts').innerHTML = '';
  head();
  board.setArrows([]);
  board.setMarks([]);
  board.setOrientation('w');
  C = new Chess();
  show();
  say(`${R.run.beat === null ? '' : `<b>${R.run.beat} to beat.</b> `}<span>Solve as many positions as you can in three minutes. Good moves in a row win you time. A wrong one costs ten seconds.</span>${best ? `<p>Your best is ${best}.</p>` : ''}`, R.run.beat === null ? 'wink' : 'smug');
  buttons([['Start the clock', startRun, true]]);
  $('acts').firstChild.focus({ preventScroll: true });
}
function startRun() {
  const r = R.run;
  speech.hush();
  sfx.play('start');
  r.ends = performance.now() + G.RUN_MS;
  document.body.classList.add('running');
  $('run').classList.remove('hidden');
  buttons([]);
  timer = setInterval(drawClock, 100);
  runNext();
  drawClock();
  drawCombo();
}
function drawClock() {
  const left = R.run.ends - performance.now();
  $('run-clock').textContent = G.clock(left);
  $('run').classList.toggle('hot', left < 10000);
  if (left <= 0) runOver();
}
function drawCombo() {
  const r = R.run;
  const full = r.combo && r.combo % 5 === 0 ? 5 : r.combo % 5;
  [...$('run-combo').children].forEach((x, i) => x.classList.toggle('on', i < full));
  $('run-score').textContent = r.score;
}
function runNext() {
  gen++;
  const p = R.run.list[R.run.i++];
  if (!p) return runOver();
  st = { s: { t: 'puzzle', p }, on: false, tries: 0, hints: 0, n: 0 };
  pos(p.fen, null, p.prev ? { from: p.prev.slice(0, 2), to: p.prev.slice(2, 4) } : null);
  st.on = true;
  $('say').innerHTML = `<b>${st.side === 'w' ? 'White' : 'Black'} to move.</b>`;
  $('say').className = 'say';
}
async function runMove(m, g) {
  const r = R.run;
  const { p } = st.s;
  st.on = false;
  if (moveToUci(m) !== p.line[st.n] && !C.isCheckmate()) {
    r.combo = 0;
    r.missed++;
    r.ends -= G.SLIP_MS;
    miss(p);
    sfx.play('bad', { volume: 0.7 });
    fx.shake(board.el);
    fx.float($('run'), '−10 s', true);
    $('face').innerHTML = faceSVG('shock');
    drawCombo();
    drawClock();
    if (!timer) return;
    // Show what it should have been, briefly.
    C.undo();
    const u = p.line[st.n];
    show();
    board.setArrows([{ from: u.slice(0, 2), to: u.slice(2, 4), color: 'best' }]);
    await sleep(650);
    if (g !== gen) return;
    board.setArrows([]);
    return runNext();
  }
  st.n++;
  r.combo++;
  r.top = Math.max(r.top, r.combo);
  // Each good move in a row sounds a step higher.
  sfx.play('good', { volume: 0.6, rate: 2 ** ([0, 2, 4, 7, 9, 12, 14, 16][Math.min(7, Math.floor(r.combo / 2))] / 12) });
  fx.chipsAt(board, m.to, 4 + Math.min(10, r.combo));
  const won = G.bonus(r.combo);
  if (won) { r.ends += won * 1000; fx.float($('run'), `+${won} s`); }
  const over = st.n >= p.line.length || C.isCheckmate();
  if (over) r.score++;
  if (over || won) $('face').innerHTML = faceSVG(r.combo >= 15 ? 'wow' : r.combo >= 5 ? 'proud' : 'happy');
  drawCombo();
  await sleep(over ? 260 : 200);
  if (g !== gen) return;
  if (over) return runNext();
  const x = C.move(uciToObj(p.line[st.n++]));
  show(x);
  sfx.move(x);
  st.on = true;
}
function runOver() {
  const r = R.run;
  stopRun();
  gen++;
  st.on = false;
  $('promo').classList.add('hidden');
  board.clearSelection();
  const old = load().best;
  const record = r.score > old;
  update((c) => { c.runs++; c.best = Math.max(c.best, r.score); });
  const beat = r.beat === null ? null : Math.sign(r.score - r.beat);
  const good = beat === null ? record : beat > 0;
  sfx.play(good ? 'win' : 'great');
  if (good) fx.cheer($('stage'));
  const line = beat === 1 ? 'You beat them. Send it back.' : beat === 0 ? 'A draw. That settles nothing.' : beat === -1 ? 'They keep the lead. Same positions, one more go?' : record ? 'A new best.' : 'Flag down. One more?';
  say(`<b class="own">${r.score} solved</b> <p>${line}</p>`, good ? 'proud' : 'wink', good ? 'good' : '');
  $('say').insertAdjacentHTML('beforeend', `<p>${r.beat === null ? `Best: ${Math.max(old, r.score)}` : `${r.score} against ${r.beat}`} · longest row of good moves: ${r.top}</p>`);
  const challenge = ['Challenge a friend', () => send(G.scrambleText(r.seed, r.score))];
  // After a loss the same positions again are the fair rematch; otherwise fresh ones.
  const again = ['One more', () => openScramble(beat !== null && beat < 1 ? { seed: r.seed, beat: r.beat } : null), true];
  buttons([again, ...(r.score ? [challenge] : []), ...(r.missed ? [['See the ones I missed', '#practice/again']] : []), ['Back to the board', './']]);
}

// ---------------------------------------------------------------- practice
function practiceMenu() {
  gen++;
  document.title = 'Practice · Tabiya';
  $('lesson').classList.add('hidden');
  $('stage').classList.add('hidden');
  $('pick').classList.remove('hidden');
  const c = load();
  const again = c.missed.length;
  const own = puzzleList(loadHistory(), {}).length;
  $('pick').innerHTML = `<h1>Practice</h1>
    <p class="lead">${PUZZLES.length} positions from games between my own practice bots. Every one has a single best move, checked by Stockfish.</p>
    <a class="rush" href="#scramble"><span class="big-clock" aria-hidden="true">3:00</span><span><b>Time scramble</b><span>${c.best ? `Your best is ${c.best}.` : 'As many as you can in three minutes.'}</span></span></a>
    <ul class="themes">
      ${own ? `<li><a href="play.html?train"><b>Mistakes from your own games</b><span>${own}</span></a></li>` : ''}
      ${again ? `<li><a href="#practice/again"><b>The ones you missed</b><span>${again}</span></a></li>` : ''}
      <li><a href="#practice/all"><b>A bit of everything</b><span>${PUZZLES.length}</span></a></li>
      ${THEMES.map(([k, name]) => [k, name, puzzlesFor(k).length]).filter((x) => x[2]).map(([k, name, n]) => `<li><a href="#practice/${k}"><b>${name}</b><span>${n}</span></a></li>`).join('')}
    </ul>
    ${c.tried ? `<p class="lead">You have solved ${c.solved} of ${c.tried} on the first try.</p>` : ''}`;
}
function practise(k) {
  const missed = new Set(load().missed);
  const pool = k === 'again' ? PUZZLES.filter((p) => missed.has(pid(p))) : k === 'all' ? PUZZLES : puzzlesFor(k);
  if (!pool.length) return location.replace('#practice');
  const name = k === 'again' ? 'The ones you missed' : k === 'all' ? 'A bit of everything' : THEMES.find((t) => t[0] === k)?.[1] || 'Practice';
  if (k === 'again') return openSet(name, 'Practice', shuffle(pool, Math.random).slice(0, 10).map((p) => asStep(p)));
  let bag = [];
  let level = 2;
  const more = () => {
    // Drift towards harder ones while you are getting them right.
    level = Math.max(1, Math.min(9, level + (R?.streak ? 0.6 : -0.5)));
    if (!bag.length) bag = shuffle(pool, Math.random);
    bag.sort((a, b) => Math.abs(a.level - level) - Math.abs(b.level - level));
    return asStep(bag.splice(Math.floor(Math.random() * Math.min(5, bag.length)), 1)[0]);
  };
  R = null;
  openSet(name, 'Practice', [more()], { endless: true, more, streak: 0 });
}
function daily() {
  const day = today();
  const rnd = seeded(day);
  const steps = [[1, 2], [3, 4], [5, 9]].map(([a, b]) => pick2(PUZZLES.filter((p) => p.level >= a && p.level <= b), rnd)).filter(Boolean).map((p) => asStep(p));
  R = null;
  openSet('Today\'s three', new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }), steps, { daily: true, day, marks: [], t0: Date.now() });
}
const pick2 = (a, rnd) => a[Math.floor(rnd() * a.length)];

let routed = 0;
async function route() {
  const mine = ++routed;
  gen++;
  st = { on: false, s: {} };
  if (R?.run?.ends && R.run.score > load().best) update((c) => { c.best = R.run.score; }); // left in the middle: it still counts
  stopRun();
  buttons([]);
  for (const id of ['opts', 'ticks', 'say', 'intro']) $(id).innerHTML = '';
  $('promo').classList.add('hidden');
  board.el.classList.remove('quiz');
  let h = location.hash.slice(1);
  try { h = decodeURIComponent(h); } catch { h = ''; }
  scrollTo(0, 0);
  document.querySelectorAll('.site-nav a').forEach((a) => a.toggleAttribute('aria-current', a.getAttribute('href').endsWith('#practice') && !/^[a-h][1-8]$/.test(h)));
  const l = lessonAt(h);
  try {
    if (l) {
      // The title and the introduction don't have to wait for the puzzles.
      R = { title: l.title, kicker: `${l.sq} · ${RANKS[l.rank][0]}` };
      $('intro').innerHTML = rich(l.intro);
      $('intro').classList.remove('quiet');
      head();
      if (l.steps.some((s) => s.t === 'theme')) await needPuzzles();
    } else await (h === 'daily' || h.startsWith('scramble') ? needGames() : needPuzzles());
  } catch (e) {
    console.error(e);
    if (mine !== routed) return;
    R = { title: 'Not loaded', kicker: '' };
    head();
    // Written, not said: without a connection its recording would not come either.
    $('say').innerHTML = 'This part did not load. Check the connection and try again.';
    $('say').className = 'say bad';
    $('face').innerHTML = faceSVG('worried');
    return buttons([['Try again', () => location.reload(), true]]);
  }
  if (mine !== routed) return;
  if (l) return openLesson(l);
  if (h === 'daily') return daily();
  if (h.startsWith('scramble')) return openScramble(G.readChallenge(h));
  if (h.startsWith('practice/')) return practise(h.slice(9));
  practiceMenu();
}
addEventListener('hashchange', route);
const course = load();
dress(course.done, course.crown);
addEventListener('load', () => { if (!navigator.connection?.saveData) warmFaces(); });
const idle = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 4000 }) : setTimeout(fn, 1500));
speech.voiceButton($('btn-voice'), (on) => { if (on) speech.say($('say').innerHTML, { fresh: true }); });
$('brand-face').innerHTML = faceSVG('happy', { small: true });
route();
idle(() => import('./explain.js').catch(() => {})); // solved() will want it
