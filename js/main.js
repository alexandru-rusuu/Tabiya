// Tabiya — the game flow: you move, Stockfish analyses, Tabiya explains and replies.
import { Chess } from '../vendor/chess.js';
import { Engine } from './engine.js';
import { Board, parseFen, pieceImg, pieceSrc, setPieceSet } from './board.js';
import {
  CLASS_INFO, CLASS_ORDER, BAD, VAL, classify, detectSacrifice, moverWin, whiteWin, formatScore,
  accuracyFromLoss, uciToObj, moveToUci, other, safeMove, mateFor,
} from './analysis.js';
import { flipTurn, findKing, uciToSan } from './chesslib.js';
import { explainUserMove, explainCoachMove, threatInfo, negativeText, hintText, describe, motifsText, formatLine } from './explain.js';
import { bookLookup } from './openings.js';
import { chooseBotMove, guessable } from './bot.js';
import { Sounds } from './sound.js';
import './life.js';
import * as speech from './speech.js';
import * as fx from './fx.js';
import { askThreat, askScore, askPlan } from './ask.js';
import { readPGN, reviewGame } from './importer.js';
import { rateGame, level, bandHTML } from './estimate.js';
import { finish as finishLesson, load as loadCourse } from './course.js';
import { faceSVG, faceImg, warmFaces, dress, botParams, tierName, ratingLabel, voice, RATING_MIN, RATING_MAX } from './tabiya.js';
import {
  loadHistory, saveRecord, buildRecord, toMistake, newGameId, aggregate, sparklineSVG,
  loadPuzzleState, puzzleList, dueCount, pickNext, markPuzzle,
} from './history.js';

const SF_URL = 'vendor/stockfish/stockfish-19-lite-single.js';
const START_FEN = new Chess().fen();
const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const BOARD_THEMES = [
  ['mat', 'Club mat'], ['nuc', 'Walnut'], ['marmura', 'Marble'], ['ocean', 'Ocean'], ['corai', 'Coral'], ['ardezie', 'Slate'],
  ['lavanda', 'Lavender'], ['cires', 'Cherry'], ['salvie', 'Sage'], ['noapte', 'Night'],
];
const PIECE_SETS = [
  ['cburnett', 'Classic'], ['merida', 'Merida'], ['chessnut', 'Chessnut'], ['fantasy', 'Fantasy'], ['papercut', 'Papercut'],
  ['pixel', 'Pixel'],
];

const DEFAULTS = {
  rating: 800, color: 'w', depth: 14, pause: true, threats: true, mind: false, sound: true,
  board: 'mat', pieces: 'cburnett', theme: 'auto', coords: true, dots: true, anim: true,
};
const clampRating = (r) => Math.max(RATING_MIN, Math.min(RATING_MAX, Number(r) || DEFAULTS.rating));

/** Damaged or blocked storage must never stop the app from starting. */
function loadSettings() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem('tabiya.settings.v3') || '{}') || {};
  } catch {
    /* fall back to the defaults */
  }
  const s = { ...DEFAULTS, ...saved };
  s.rating = clampRating(s.rating);
  if (!PIECE_SETS.some(([k]) => k === s.pieces)) s.pieces = DEFAULTS.pieces;
  if (!BOARD_THEMES.some(([k]) => k === s.board)) s.board = DEFAULTS.board;
  return s;
}
const settings = loadSettings();
const saveSettings = () => {
  try {
    localStorage.setItem('tabiya.settings.v3', JSON.stringify(settings));
  } catch {
    /* storage full or blocked: the settings last until the page closes */
  }
};

const S = {
  chess: new Chess(),
  userColor: 'w',
  rating: 800,
  history: [],
  feed: [],
  gen: 0,
  phase: 'idle', // idle | user | analyzing | decide | bot | over
  cache: new Map(),
  view: null,
  hint: 0,
  arrows: [],
  evalScore: { cp: 20 },
  liveActions: [],
  started: false,
  result: null,
  mood: 'neutral',
  mode: 'game', // game | replay (a finished game from history) | train (puzzles from your mistakes)
  gameId: null,
  from: 0, // a game started from the middle of another one: your first own ply
  chair: null, // 'mine' (you took the other side) | 'again' (same side, another try)
  mind: { asked: 0, hits: 0, last: 0 }, // Read my mind
  helped: [], // plies played after a hint
  record: null, // this game as it went into the history, once it is over
  retried: [], // mistakes you took back in this game: they still become puzzles
  replay: null,
  lesson: null, // the course square this game is for
  branch: null, // your own idea, tried out in a finished game: { chess, moves, score, best, item }
};

let analyzer;
let botEngine;
let board;
let V = voice(1200);

// ================================================================ boot
/** play.html?rating=800&lesson=h6: opened from a lesson of the course. */
const asked = (() => {
  const q = new URLSearchParams(location.search);
  const r = Number(q.get('rating'));
  return { mind: q.has('mind'), rating: r ? clampRating(r) : 0, lesson: /^[a-h][1-8]$/.test(q.get('lesson') || '') ? q.get('lesson') : null };
})();

async function boot() {
  const course = loadCourse();
  dress(course.done, course.crown);
  analyzer = new Engine(SF_URL);
  botEngine = new Engine(SF_URL);
  setPieceSet(settings.pieces);
  board = new Board($('board'), { canSelect, targets, onMove: onBoardMove });
  board.setPosition(START_FEN);
  applyLook(true);
  $('brand-face').innerHTML = faceSVG('happy', { small: true });
  setMood('neutral');
  await sleep(0); // a breath, so that a slow phone can answer a touch in between
  setupUI();
  firstView();
  replayEarly();
  await (globalThis.tabiyaBusy = loadEngines()); // pwa.js waits for it too
  // Only now, so that the pictures don't slow the engine down.
  if (!navigator.connection?.saveData) warmFaces();
}

// Stockfish loads behind the page. What is asked of it meanwhile waits in its queue, so a game can start right away.
let engines = null; // the promise of the current attempt: true once they run, false if they could not start
let enginesUp = false;
function loadEngines() {
  $('engine-note').classList.add('hidden');
  return (engines ||= Promise.allSettled([analyzer.init(), botEngine.init()]).then((all) => {
    const failed = all.find((x) => x.status === 'rejected');
    if (!failed) return (enginesUp = true);
    console.error(failed.reason);
    engines = null;
    $('engine-note').classList.remove('hidden');
    return false;
  }));
}
/** What the status line says while Stockfish works, or while it is still on its way. */
const working = (text) => setStatus(enginesUp ? text : 'Waiting for Stockfish to load', true);

/** Buttons pressed and settings changed while the scripts were still on their way (see the end of play.html). */
function replayEarly() {
  const early = window.tabiyaEarly?.stop() || [];
  for (const { el, value, checked } of early) {
    if (value === undefined) el.click();
    else {
      Object.assign(el, { value, checked });
      el.dispatchEvent(new Event('input'));
    }
  }
}

/** Where this visit starts: play.html shows the same dialog before the scripts arrive. */
function firstView() {
  const query = new URLSearchParams(location.search);
  const train = query.has('train') && loadHistory().length;
  if (query.has('review') || train) {
    // If the saved game is waiting for Tabiya's move, that comes first: only then can it be set aside.
    if (restoreGame() && ['analyzing', 'bot'].includes(S.phase)) return canLeaveGame();
    return train && !query.has('review') ? startTraining() : openImport();
  }
  if (asked.mind && !asked.rating) {
    restoreGame();
    openSetup();
  } else if (asked.rating) {
    // A game in progress stays there behind the dialog; the one for this very lesson simply goes on.
    if (restoreGame() && asked.lesson && S.lesson === asked.lesson) return;
    settings.rating = asked.rating;
    openSetup();
  } else if (!restoreGame()) openSetup();
}

// ================================================================ look
function applyLook(starting = false) {
  const root = document.documentElement;
  root.dataset.board = settings.board;
  if (settings.theme === 'auto') delete root.dataset.theme;
  else root.dataset.theme = settings.theme;
  setPieceSet(settings.pieces);
  if (!board) return;
  board.animate = settings.anim;
  board.el.classList.toggle('no-coords', !settings.coords);
  board.el.classList.toggle('hide-dots', !settings.dots);
  if (!starting) board.refreshPieces();
  document.querySelectorAll('#color-seg img').forEach((img, i) => (img.src = pieceSrc(i === 0 ? 'w' : 'b', 'k')));
  if (S.started) {
    renderPlayers();
    renderSheet();
  }
}

function setMood(mood, status) {
  S.mood = mood;
  $('coach-portrait').innerHTML = faceSVG(mood);
  if (status !== undefined) setStatus(status);
}

function setStatus(text, busy = false) {
  $('coach-status').innerHTML = busy ? `<span class="dots"><span></span><span></span><span></span></span>${esc(text)}` : esc(text);
}

function renderCoachCard() {
  const guest = S.mode === 'replay' && S.replay?.opponent; // a game played somewhere else: nobody here has a rating
  $('coach-rating').textContent = guest ? '' : ratingLabel(S.rating);
  $('coach-rating').classList.toggle('hidden', !!guest);
  $('coach-tier').textContent = guest ? 'Going through your game' : tierName(S.rating);
}

// ================================================================ board
function canSelect(sq) {
  if (canTry()) { const c = desk(); return c.get(sq)?.color === c.turn(); }
  if (S.phase === 'guess' && S.view === null) return S.chess.get(sq)?.color === other(S.userColor);
  if (S.phase !== 'user' || S.view !== null) return false;
  const p = S.chess.get(sq);
  return !!p && p.color === S.userColor;
}

function targets(sq) {
  return [...new Set((canTry() ? desk() : S.chess).moves({ square: sq, verbose: true }).map((m) => m.to))];
}

async function onBoardMove(from, to, { dragged }) {
  if (canTry()) return tryMove(from, to, !dragged);
  const moves = S.chess.moves({ square: from, verbose: true }).filter((m) => m.to === to);
  if (!moves.length) return;
  if (S.phase === 'guess') return S.guess?.({ from, to });
  let promotion;
  if (moves.some((m) => m.promotion)) {
    const gen = S.gen;
    promotion = await choosePromotion(S.userColor);
    if (gen !== S.gen || S.phase !== 'user') return; // the game moved on while the picker was open
    if (!promotion) return refreshBoard();
  }
  if (S.mode === 'train') trainMove({ from, to, promotion }, !dragged);
  else userMove({ from, to, promotion }, !dragged);
}

function choosePromotion(color) {
  return new Promise((resolve) => {
    const el = $('promo');
    el.innerHTML = '';
    for (const t of ['q', 'r', 'b', 'n']) {
      const btn = document.createElement('button');
      btn.innerHTML = pieceImg(color, t);
      btn.onclick = (e) => {
        e.stopPropagation();
        el.classList.add('hidden');
        resolve(t);
      };
      el.appendChild(btn);
    }
    el.onclick = () => {
      el.classList.add('hidden');
      resolve(null);
    };
    el.classList.remove('hidden');
  });
}

function animFor(move) {
  if (!move) return [];
  const a = [{ from: move.from, to: move.to }];
  const r = move.color === 'w' ? '1' : '8';
  if (move.flags.includes('k')) a.push({ from: `h${r}`, to: `f${r}` });
  if (move.flags.includes('q')) a.push({ from: `a${r}`, to: `d${r}` });
  return a;
}

function currentView() {
  if (S.branch?.moves.length) {
    const move = S.branch.moves.at(-1);
    return { fen: S.branch.chess.fen(), entry: { by: 'idea', from: move.from, to: move.to, move, evalAfter: S.branch.score } };
  }
  if (S.view === null) return { fen: S.chess.fen(), entry: S.history[S.history.length - 1] || null };
  if (S.view === -1) return { fen: START_FEN, entry: null };
  const entry = S.history[S.view];
  return { fen: entry.fenAfter, entry };
}

function refreshBoard(anim = []) {
  if (S.mode === 'train') return trainRender(anim);
  const { fen, entry } = currentView();
  const tmp = new Chess(fen);
  board.setPosition(fen, {
    lastMove: entry ? { from: entry.from, to: entry.to } : null,
    checkSq: tmp.inCheck() ? findKing(tmp, tmp.turn()) : null,
    anim,
  });
  board.setBadge(entry && (entry.cls || entry.pending) ? { sq: entry.to, cls: entry.cls, pending: !!entry.pending } : null);
  if (S.branch) board.setArrows(S.branch.best ? [{ from: S.branch.best.slice(0, 2), to: S.branch.best.slice(2, 4), color: 'best' }] : []);
  else if (S.view === null) board.setArrows(S.arrows);
  else {
    board.setArrows(entry && entry.by === 'user' && BAD.has(entry.cls) ? bestArrows(entry) : []);
    board.setMarks([]);
  }
  renderPlayers();
  renderSheet();
  renderEval();
  renderFeedActive();
}

function bestArrows(entry) {
  const arrows = [];
  const best = entry.pre?.lines[0]?.move;
  if (best) arrows.push({ from: best.slice(0, 2), to: best.slice(2, 4), color: 'best' });
  const ref = entry.postLine?.move;
  if (ref) arrows.push({ from: ref.slice(0, 2), to: ref.slice(2, 4), color: 'threat' });
  return arrows;
}

// ================================================================ players, eval, graph
const START_COUNT = { p: 8, n: 2, b: 2, r: 2, q: 1 };

function renderPlayers() {
  const { fen } = currentView();
  const pcs = Object.values(parseFen(fen));
  const turn = fen.split(' ')[1];
  const bottom = board.orientation;
  for (const [id, color] of [['player-bottom', bottom], ['player-top', other(bottom)]]) {
    const opp = other(color);
    const count = { p: 0, n: 0, b: 0, r: 0, q: 0 };
    pcs.filter((p) => p.color === opp && p.type !== 'k').forEach((p) => count[p.type]++);
    const caps = [];
    for (const t of ['q', 'r', 'b', 'n', 'p']) for (let i = 0; i < Math.max(0, START_COUNT[t] - count[t]); i++) caps.push(t);
    const mat = (c) => pcs.filter((p) => p.color === c).reduce((s, p) => s + VAL[p.type], 0);
    const adv = mat(color) - mat(opp);
    const isUser = color === S.userColor;
    const guest = !isUser && S.mode === 'replay' && S.replay?.opponent;
    const on = S.started && turn === color && (S.mode === 'train' ? S.phase === 'user' : ['user', 'bot', 'analyzing'].includes(S.phase)) && S.view === null;
    const el = $(id);
    el.className = `player${on ? ' on' : ''}`;
    el.innerHTML = `
      <div class="pav">${isUser || guest ? `<img src="${pieceSrc(color, 'k')}" alt="" width="30" height="30" style="display:block">` : faceSVG(S.mood, { small: true })}</div>
      <div>
        <div class="pname">${isUser ? 'You' : guest ? esc(guest) : 'Tabiya'}<small>${isUser || guest ? (color === 'w' ? 'white' : 'black') : ratingLabel(S.rating)}</small></div>
        <div class="caps">${caps.map((t) => pieceImg(opp, t)).join('')}${adv > 0 ? `<span class="adv">+${adv}</span>` : ''}</div>
      </div>
      <span class="turn">${on ? (isUser ? 'Your move' : 'Thinking') : S.phase === 'decide' && isUser ? 'Your call' : ''}</span>`;
  }
}

function renderEval() {
  const { entry } = currentView();
  const score = S.branch ? S.branch.score || S.branch.from : S.view === null ? S.evalScore : entry?.evalAfter || { cp: 20 };
  const w = whiteWin(score);
  const meter = $('meter-fill').parentElement;
  meter.classList.toggle('flip', S.userColor === 'b');
  $('meter-fill').style.width = `${S.userColor === 'w' ? w : 100 - w}%`;
  $('meter-fill').style.background = S.userColor === 'w' ? '#f4efe6' : '#20292b';
  meter.style.background = S.userColor === 'w' ? '#20292b' : '#f4efe6';
  $('meter-val').textContent = formatScore(score, S.userColor);
  drawGraph();
}

let graphWidth = 300; // kept by a ResizeObserver: asking the page each time would force a layout
function drawGraph() {
  const svg = $('graph');
  const W = graphWidth;
  const H = 60;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const pts = [{ i: -1, w: 50 }];
  S.history.forEach((e, i) => {
    if (e.evalAfter) pts.push({ i, w: whiteWin(e.evalAfter), e });
  });
  const n = Math.max(S.history.length, 24);
  const X = (i) => ((i + 1) / n) * (W - 8) + 4;
  const userUp = S.userColor === 'w';
  const Y = (w) => {
    const v = userUp ? w : 100 - w;
    return H - 4 - (v / 100) * (H - 8);
  };
  const ink = 'var(--ink)';
  let d = `M${X(-1)} ${H - 4}`;
  pts.forEach((p) => (d += ` L${X(p.i)} ${Y(p.w)}`));
  d += ` L${X(pts[pts.length - 1].i)} ${H - 4} Z`;
  const line = pts.map((p, k) => `${k ? 'L' : 'M'}${X(p.i)} ${Y(p.w)}`).join(' ');
  const cur = S.view === null ? S.history.length - 1 : S.view;
  const marks = pts.filter((p) => p.e && ['brilliant', 'great', 'inaccuracy', 'mistake', 'miss', 'blunder'].includes(p.e.cls))
    .map((p) => `<circle cx="${X(p.i)}" cy="${Y(p.w)}" r="${p.e.by === 'user' ? 4.5 : 3}" fill="${CLASS_INFO[p.e.cls].color}" stroke="var(--bg2)" stroke-width="1.5"/>`).join('');
  svg.innerHTML = `
    <rect x="0" y="0" width="${W}" height="${H}" rx="8" fill="var(--bg3)"/>
    <path d="${d}" fill="var(--teal)" opacity=".28"/>
    <path d="${line}" fill="none" stroke="var(--teal)" stroke-width="2" stroke-linejoin="round"/>
    <line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" stroke="${ink}" stroke-opacity=".18" stroke-dasharray="3 4"/>
    ${S.history.length ? `<line x1="${X(cur)}" x2="${X(cur)}" y1="2" y2="${H - 2}" stroke="var(--accent)" stroke-width="2"/>` : ''}
    ${marks}
    <text x="8" y="13" font-size="10" fill="${ink}" fill-opacity=".55" font-family="Archivo">your advantage ↑</text>`;
  svg.onclick = (ev) => {
    if (!S.history.length) return;
    const rect = svg.getBoundingClientRect();
    const x = ((ev.clientX - rect.left) / rect.width) * W;
    const i = Math.round(((x - 4) / (W - 8)) * n - 1);
    enterView(Math.max(-1, Math.min(S.history.length - 1, i)));
  };
}

// ================================================================ feed (Tabiya's commentary)
let feedId = 0;
function pushFeed(item) {
  item.id = ++feedId;
  S.feed.push(item);
  const el = $('feed');
  if (S.feed.length === 1) el.innerHTML = '';
  el.insertAdjacentHTML('beforeend', feedHTML(item));
  bindMsg(el.lastElementChild);
  if (S.view === null) el.scrollTop = el.scrollHeight;
  return item;
}

function bindMsg(node) {
  if (!node?.classList.contains('click')) return;
  node.onclick = () => {
    const it = S.feed.find((x) => x.id === Number(node.dataset.id));
    if (it?.ply != null && !it.retracted) enterView(it.ply);
  };
}

function feedHTML(it) {
  const info = it.cls ? CLASS_INFO[it.cls] : null;
  const head = it.kind === 'user' && (info || it.pending)
    ? `<div class="mhead">${info ? `<span class="tag" style="background:${info.color}">${info.icon}</span><span>${info.label}</span>` : '<span class="tag" style="background:#6b7c80">…</span><span>Analysing…</span>'}<span>· ${esc(it.san)}</span><span class="ev">${esc(it.ev || '')}</span></div>`
    : '';
  const cls = ['msg', it.kind === 'coach' ? 'coach-move' : '', it.ply != null ? 'click' : '', it.retracted ? 'retracted' : ''].join(' ');
  return `<div class="${cls}" data-id="${it.id}"><div class="mav">${faceImg(it.mood || 'neutral')}</div><div class="mbody">${head}${it.html}</div></div>`;
}

function renderFeed() {
  const el = $('feed');
  el.innerHTML = S.feed.length ? S.feed.map(feedHTML).join('') : '<div class="empty">Tabiya\'s commentary appears here.</div>';
  el.querySelectorAll('.msg.click').forEach(bindMsg);
  renderFeedActive();
  if (S.view === null && S.feed.length) el.scrollTo({ top: el.scrollHeight, behavior: 'instant' });
}

function renderFeedActive() {
  const active = S.view;
  document.querySelectorAll('#feed .msg').forEach((m) => {
    const it = S.feed.find((x) => x.id === Number(m.dataset.id));
    m.classList.toggle('active', active !== null && it?.ply === active && !it.retracted);
  });
  // Only the commentary scrolls, never the page: on a phone the board must stay in sight.
  const m = active !== null && document.querySelector('#feed .msg.active');
  if (m) $('feed').scrollTo({ top: m.offsetTop - $('feed').offsetTop - 14, behavior: 'smooth' });
}

/** Redraw a single message instead of the whole feed. */
function updateFeed(item) {
  const node = $('feed').querySelector(`.msg[data-id="${item.id}"]`);
  if (!node) return renderFeed();
  const atBottom = $('feed').scrollHeight - $('feed').scrollTop - $('feed').clientHeight < 40;
  node.outerHTML = feedHTML(item);
  const fresh = $('feed').querySelector(`.msg[data-id="${item.id}"]`);
  bindMsg(fresh);
  renderFeedActive();
  if (atBottom && S.view === null) $('feed').scrollTop = $('feed').scrollHeight;
}

// ================================================================ move sheet
function renderSheet() {
  const el = $('sheet');
  if (el.classList.contains('hidden')) return; // drawn when its tab is opened
  if (S.mode === 'train') {
    el.innerHTML = '<div class="empty">Training position: there is no move list here.<br>Exit training to get back to your game.</div>';
    return;
  }
  if (!S.history.length) {
    el.innerHTML = '<div class="empty">No moves yet.</div>';
    return;
  }
  const active = S.view === null ? S.history.length - 1 : S.view;
  const opening = openingOf(S.history.map((h) => h.san));
  let rows = '';
  for (let i = 0; i < S.history.length; i += 2) {
    const cell = (j) => {
      const e = S.history[j];
      if (!e) return '<td></td>';
      const info = e.cls ? CLASS_INFO[e.cls] : null;
      const ci = e.pending ? '<span class="ci" style="background:#6b7c80">…</span>' : info ? `<span class="ci" style="background:${info.color}" title="${info.label}">${info.icon}</span>` : '<span class="ci"></span>';
      return `<td><button class="mv${j === active ? ' active' : ''}" data-i="${j}"${j === active ? ' aria-current="true"' : ''}>${ci}${esc(e.san)}</button></td>`;
    };
    rows += `<tr><td class="no">${i / 2 + 1}.</td>${cell(i)}${cell(i + 1)}</tr>`;
  }
  el.innerHTML = `${opening ? `<div class="opening">${esc(opening)}</div>` : ''}<table>${rows}</table>`;
  el.querySelectorAll('.mv').forEach((d) => (d.onclick = () => enterView(Number(d.dataset.i))));
}

/** The deepest opening name that matches the moves. */
function openingOf(sans) {
  for (let n = sans.length; n > 0; n--) {
    const name = bookLookup(sans.slice(0, n));
    if (name) return name;
  }
  return null;
}

// ================================================================ actions
function setActions(list) {
  S.liveActions = list;
  renderActions();
}

function renderActions() {
  const el = $('actions');
  el.innerHTML = '';
  const list = S.branch ? [{ label: 'Take that back', on: () => navStep(-1) }, { label: 'Back to the game', cls: 'accent', on: () => { leaveBranch(); refreshBoard(true); } }]
    : S.mode === 'replay' ? replayActions()
    : S.view !== null ? [...(S.phase === 'over' ? mistakeActions() : []), { label: 'Back to game', cls: S.phase === 'over' ? '' : 'accent', on: exitView }] : S.liveActions;
  for (const a of list) {
    const btn = document.createElement('button');
    btn.className = `btn ${a.cls || ''}`;
    btn.textContent = a.label;
    btn.onclick = a.on;
    el.appendChild(btn);
  }
}

function updateTools() {
  document.body.classList.toggle('stepping', S.history.length > 0 && (S.mode === 'replay' || (S.mode === 'game' && (S.phase === 'over' || S.view !== null))));
  $('btn-ask').disabled = !(S.mode === 'game' && S.phase === 'user' && S.view === null);
  if (S.mode !== 'game') {
    $('btn-hint').disabled = !(S.mode === 'train' && S.phase === 'user' && !T.done);
    $('btn-undo').disabled = true;
    $('btn-resign').disabled = true;
    $('btn-pgn').disabled = S.mode !== 'replay';
    return;
  }
  const userMoves = S.history.some((e, i) => e.by === 'user' && i >= S.from);
  $('btn-hint').disabled = !(S.phase === 'user' && S.view === null);
  $('btn-undo').disabled = !(userMoves && ['user', 'decide', 'over'].includes(S.phase));
  $('btn-resign').disabled = !S.started || ['over', 'idle'].includes(S.phase);
  $('btn-pgn').disabled = !S.history.length;
}

// ================================================================ sound
const sfx = new Sounds();
const tone = (type) => {
  sfx.enabled = settings.sound;
  sfx.play(type);
};
const moveSound = (m, volume) => {
  sfx.enabled = settings.sound;
  if (volume) sfx.play(m.captured ? 'capture' : m.flags.includes('k') || m.flags.includes('q') ? 'castle' : 'move', { volume });
  else sfx.move(m);
};

// ================================================================ game
/**
 * The same game again from one of its moves. chair 'mine': you sit down on the other side, right after the mistake,
 * and have to punish it yourself. chair 'again': same side, just before it.
 */
function startFrom(ply, chair) {
  if (parked?.started && parked.phase !== 'over') return toast('Finish our game first, then we can go back to this one.');
  const n = chair === 'mine' ? ply + 1 : ply;
  const color = chair === 'mine' ? other(S.userColor) : S.userColor;
  const hist = S.history.slice(0, n).map((e) => ({
    by: e.color === color ? 'user' : 'coach', color: e.color, san: e.san, uci: e.uci, from: e.from, to: e.to,
    fenBefore: e.fenBefore, fenAfter: e.fenAfter, move: { ...e.move }, cls: null, evalAfter: e.evalAfter || null,
  }));
  startGame({ hist, color, chair, bad: S.history[ply] });
}

function startGame(back = null) {
  dropParkedGame();
  S.gen++;
  $('promo').classList.add('hidden');
  S.gameId = newGameId();
  S.lesson = back ? null : asked.lesson;
  S.branch = null;
  tone('start');
  analyzer.cancelAll();
  botEngine.cancelAll();
  S.rating = settings.rating;
  V = voice(S.rating);
  S.userColor = back ? back.color : settings.color === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : settings.color;
  S.chess = new Chess();
  S.history = back ? back.hist : [];
  for (const e of S.history) S.chess.move(e.san);
  S.from = S.history.length;
  S.chair = back?.chair || null;
  S.mind = { asked: 0, hits: 0, last: 0 };
  S.helped = [];
  S.record = null;
  S.retried = [];
  S.feed = [];
  S.cache.clear();
  S.view = null;
  S.arrows = [];
  S.evalScore = S.history.at(-1)?.evalAfter || { cp: 20 };
  S.started = true;
  S.result = null;
  S.phase = 'idle';
  board.setOrientation(S.userColor);
  board.setMarks([]);
  renderCoachCard();
  setMood('happy', 'Ready to play');
  if (back) {
    const sc = S.history.at(-1)?.evalAfter;
    pushFeed({ kind: 'note', mood: 'smug', html: back.chair === 'mine'
      ? `<p><b>You are in the other chair now.</b> <b>${esc(back.bad.san)}</b> was just played against you. Show what was wrong with it.</p>${sc ? `<p class="muted">Your side stands at ${formatScore(sc, S.userColor)}. I play the rest at ${ratingLabel(S.rating)}.</p>` : ''}`
      : `<p><b>Another try.</b> Last time you played <b>${esc(back.bad.san)}</b> here. What else is there?</p>` });
  } else pushFeed({ kind: 'note', mood: 'happy', html: `<p>${V.say('intro')}</p><p class="muted">You play ${S.userColor === 'w' ? 'white' : 'black'} against Tabiya (${ratingLabel(S.rating)}, ${tierName(S.rating).toLowerCase()}).</p>` });
  setActions([]);
  refreshBoard();
  saveGame();
  if (S.chess.turn() !== S.userColor) botTurn();
  else userTurn();
}

function preAnalysis(fen) {
  if (!S.cache.has(fen)) {
    const p = analyzer.analyze(fen, { depth: settings.depth, multipv: 3, movetime: 8000 }).then((r) => {
      if (!r) S.cache.delete(fen);
      return r;
    });
    S.cache.set(fen, p);
  }
  return S.cache.get(fen);
}

function userTurn() {
  if (gameOverCheck()) return;
  S.phase = 'user';
  S.hint = 0;
  setStatus('Your move');
  updateTools();
  renderPlayers();
  preAnalysis(S.chess.fen());
}

function ctxFor(idx, color) {
  return {
    lastMove: idx > 0 ? S.history[idx - 1].move : null,
    myPrevMoves: S.history.slice(0, idx).filter((e) => e.color === color).map((e) => e.move),
  };
}

async function userMove(mv, animate) {
  const gen = S.gen;
  const fenBefore = S.chess.fen();
  const legalCount = S.chess.moves().length;
  const move = safeMove(S.chess, mv);
  if (!move) return;
  S.phase = 'analyzing';
  S.arrows = [];
  board.setMarks([]);
  const idx = S.history.length;
  const entry = {
    by: 'user', color: move.color, san: move.san, uci: moveToUci(move), from: move.from, to: move.to,
    fenBefore, fenAfter: S.chess.fen(), move: { ...move }, pending: true,
  };
  S.history.push(entry);
  saveGame();
  speech.hush();
  moveSound(move);
  board.announceMove('user', move.san);
  const item = pushFeed({ kind: 'user', ply: idx, san: move.san, html: '', pending: true, mood: 'think' });
  refreshBoard(animate ? animFor(move) : []);
  updateTools();
  setActions([]);
  setMood('think');
  working('Analysing your move');

  const prevCoach = idx >= 1 && S.history[idx - 1].by === 'coach' ? S.history[idx - 1] : null;
  if (prevCoach?.threatPromise) await prevCoach.threatPromise;
  const pre = await preAnalysis(fenBefore);
  if (gen !== S.gen) return;

  let postScore;
  let postLine = null;
  let newThreat = null;
  if (S.chess.isCheckmate()) postScore = { mate: move.color === 'w' ? 1 : -1 };
  else if (S.chess.isDraw()) postScore = { cp: 0 };
  else {
    const post = await analyzer.analyze(entry.fenAfter, { depth: settings.depth, multipv: 1, movetime: 8000 });
    if (gen !== S.gen) return;
    postLine = post?.lines[0] || null;
    postScore = postLine ? postLine.score : pre?.lines[0]?.score || { cp: 0 };
    if (!S.chess.inCheck()) {
      const flipped = flipTurn(entry.fenAfter);
      const t = await analyzer.analyze(flipped, { depth: 9, multipv: 1, movetime: 1500 });
      if (gen !== S.gen) return;
      if (t?.lines[0]) newThreat = { fen: flipped, line: t.lines[0] };
    }
  }

  const ctx = ctxFor(idx, move.color);
  if (pre?.lines.length) {
    const bookName = bookLookup(S.history.map((h) => h.san));
    const prevUser = idx >= 2 ? S.history[idx - 2] : null;
    const prevWin = prevUser?.evalAfter ? moverWin(move.color, prevUser.evalAfter) : null;
    const isRecapture = !!(ctx.lastMove?.captured && move.captured && ctx.lastMove.to === move.to);
    const sacrifice = detectSacrifice(fenBefore, mv, postLine);
    const r = classify({ color: move.color, uci: entry.uci, pre, postScore, isBook: !!bookName, sacrifice, prevWin, legalCount, isRecapture });
    classifyCoachMove(idx - 1, pre);
    Object.assign(entry, { cls: r.cls, loss: r.loss, pre, postLine, evalAfter: postScore });
    const ex = explainUserMove({
      cls: r.cls, move, fenBefore, fenAfter: entry.fenAfter, pre, postLine, postScore, color: move.color, ctx, bookName,
      voice: V, second: pre.lines[1], threatBefore: prevCoach?.threat || null, newThreat,
      repetition: S.chess.isThreefoldRepetition(),
      prevCoach: prevCoach && r.cls === 'miss' ? { san: prevCoach.san, negText: negativeText(prevCoach.fenBefore, prevCoach.move, ctxFor(idx - 1, prevCoach.color)) } : null,
    });
    entry.explanation = ex.html;
    entry.mood = ex.mood;
  } else {
    Object.assign(entry, { cls: null, pre, postLine, evalAfter: postScore, explanation: `<p>You played <b>${esc(move.san)}</b>.</p>`, mood: 'neutral' });
  }
  await sleep(0); // explaining takes a while on a slow phone: let it catch up before drawing
  if (gen !== S.gen) return;
  entry.pending = false;
  S.evalScore = postScore;
  Object.assign(item, { pending: false, cls: entry.cls, html: entry.explanation, mood: entry.mood, ev: formatScore(postScore, S.userColor) });
  updateFeed(item);
  if (entry.cls) board.announce(`${CLASS_INFO[entry.cls].label}. ${plain(entry.explanation)}`);
  setMood(entry.mood);
  speech.say(entry.explanation, { fresh: true });
  if (['brilliant', 'great'].includes(entry.cls)) { tone('great'); fx.chipsAt(board, move.to, entry.cls === 'brilliant' ? 26 : 14, { spread: 1.5 }); }
  else if (['blunder', 'mistake', 'miss'].includes(entry.cls)) tone('bad');
  if (S.view !== null) S.view = null;
  refreshBoard();
  saveGame();
  if (gameOverCheck()) return;

  if (BAD.has(entry.cls) && settings.pause) pauseOnMistake(entry);
  else {
    await sleep(380);
    if (gen !== S.gen) return;
    botTurn();
  }
}

function pauseOnMistake(entry) {
  S.phase = 'decide';
  setStatus('Waiting for you');
  updateTools();
  renderPlayers();
  setActions([
    { label: 'Retry', cls: 'warn', on: retry },
    { label: 'Show best move', on: () => toggleBest(entry) },
    { label: 'Continue', cls: 'accent', on: () => { S.arrows = []; setActions([]); botTurn(); } },
  ]);
}

/** Tabiya's move is graded only after you reply, so the badge doesn't give the mistakes away. */
function classifyCoachMove(idx, preNext) {
  const e = S.history[idx];
  if (!e || e.by !== 'coach' || !preNext?.lines.length) return;
  e.evalAfter = preNext.lines[0].score;
  const book = bookLookup(S.history.slice(0, idx + 1).map((h) => h.san));
  const prevUser = S.history[idx - 1];
  if (!prevUser?.postLine) {
    if (book) e.cls = 'book';
    return;
  }
  const r = classify({
    color: e.color, uci: e.uci, pre: { lines: [prevUser.postLine] }, postScore: preNext.lines[0].score,
    isBook: !!book, sacrifice: false, prevWin: null, legalCount: 2, isRecapture: true,
  });
  e.cls = r.cls;
  e.loss = r.loss;
}

function toggleBest(entry) {
  S.arrows = S.arrows.length ? [] : bestArrows(entry);
  board.setArrows(S.arrows);
}

/** Taking a mistake back must not make it vanish from your training. */
function keepMistake(e, ply) {
  const m = toMistake(e, ply, S.history[ply - 1]?.uci || null);
  if (m && !S.retried.some((x) => x.fen === m.fen)) S.retried.push(m);
}

function retry() {
  if (S.phase !== 'decide') return;
  const e = S.history.pop();
  keepMistake(e, S.history.length);
  S.chess.undo();
  S.arrows = [];
  S.evalScore = e.pre?.lines[0]?.score || S.evalScore;
  const it = [...S.feed].reverse().find((x) => x.ply === S.history.length && x.kind === 'user');
  if (it) {
    it.retracted = true;
    it.ply = null;
  }
  setActions([]);
  pushFeed({ kind: 'note', mood: 'neutral', html: `<p>OK, try something other than <b>${esc(e.san)}</b>.</p><p class="muted">Check in this order: what does your opponent threaten? Which of your pieces are undefended? Do you have a check, a capture or an attack?</p>` });
  setMood('neutral');
  refreshBoard([{ from: e.to, to: e.from }]);
  saveGame();
  userTurn();
}

async function botTurn() {
  if (gameOverCheck()) return;
  const gen = S.gen;
  S.phase = 'bot';
  S.view = null;
  updateTools();
  renderActions();
  setMood('think');
  working('Thinking');
  renderPlayers();
  const fen = S.chess.fen();
  const t0 = performance.now();
  const params = botParams(S.rating);
  const res = await botEngine.analyze(fen, { depth: params.depth, multipv: params.multipv, movetime: 6000 });
  if (gen !== S.gen) return;
  const uci = chooseBotMove(res, fen, params);
  const wait = 350 + Math.random() * 650 - (performance.now() - t0);
  if (wait > 0) await sleep(wait);
  if (gen !== S.gen || !uci) return;
  if (settings.mind && worthGuessing(res, uci)) {
    await askMind(uci);
    if (gen !== S.gen) return;
  }

  const idx = S.history.length;
  const move = safeMove(S.chess, uciToObj(uci));
  if (!move) {
    console.error('Illegal move', uci);
    return;
  }
  const entry = {
    by: 'coach', color: move.color, san: move.san, uci, from: move.from, to: move.to,
    fenBefore: fen, fenAfter: S.chess.fen(), move: { ...move },
  };
  S.history.push(entry);
  // If I announced a stronger reply after your mistake and play something else, I say so.
  const prevUser = S.history[idx - 1];
  // Only when the move I chose is clearly weaker than the one I announced (not just a different way to win).
  const announced = prevUser?.by === 'user' && BAD.has(prevUser.cls) ? prevUser.postLine : null;
  const scoreOf = (u) => res?.lines.find((l) => l.move === u)?.score;
  const chosenScore = scoreOf(uci);
  const bestScore = announced && (scoreOf(announced.move) || announced.score);
  const missedRefutation = announced?.move && announced.move !== uci && bestScore
    && (!chosenScore || moverWin(move.color, bestScore) - moverWin(move.color, chosenScore) >= 10)
    ? uciToSan(fen, announced.move) : null;
  const ex = explainCoachMove({ fenBefore: fen, move, ctx: ctxFor(idx, move.color), bookName: bookLookup(S.history.map((h) => h.san)), missedRefutation });
  entry.explanation = ex.html;
  const item = pushFeed({ kind: 'coach', ply: idx, san: move.san, html: ex.html, mood: ex.mood });
  moveSound(move);
  board.announceMove('coach', move.san);
  S.arrows = [];
  setMood(ex.mood);
  refreshBoard(animFor(move));
  if (gameOverCheck()) return;
  if (S.chess.inCheck()) speech.say(ex.html);

  // The threat: what would I play if I could move again? (queued before your analysis)
  if (!S.chess.inCheck()) {
    const flipped = flipTurn(entry.fenAfter);
    entry.threatPromise = analyzer.analyze(flipped, { depth: 10, multipv: 1, movetime: 2000 }).then((t) => {
      delete entry.threatPromise;
      if (gen !== S.gen || !t?.lines[0]) return;
      entry.threat = { fen: flipped, line: t.lines[0] };
      const info = settings.threats ? threatInfo(flipped, t.lines[0], move.color) : null;
      if (info) {
        const again = explainCoachMove({ fenBefore: fen, move, ctx: ctxFor(idx, move.color), bookName: bookLookup(S.history.slice(0, idx + 1).map((h) => h.san)), threat: info, missedRefutation });
        entry.explanation = again.html;
        Object.assign(item, { html: again.html, mood: 'smug' });
        updateFeed(item);
        if (S.history[S.history.length - 1] === entry) setMood('smug');
      }
      if (S.history[S.history.length - 1] === entry) speech.say(entry.explanation);
      saveGame();
    });
  }
  saveGame();
  userTurn();
}

// ---- Read my mind: before a reply that matters, you say what I am about to play
const worthGuessing = (res, uci) => guessable({ chess: S.chess, lines: res?.lines || [], uci, ply: S.history.length, last: S.mind.last, asked: S.mind.times || 0, prev: S.history.at(-1)?.move });

async function askMind(uci) {
  S.mind.last = S.history.length;
  S.mind.times = (S.mind.times || 0) + 1;
  S.phase = 'guess';
  setMood('smug');
  setStatus('What will I play?');
  updateTools();
  pushFeed({ kind: 'note', mood: 'smug', html: '<p><b>Read my mind.</b> I know my reply. Play it for me on the board, if you see it.</p>' });
  board.announce('Read my mind. Play the move you expect from me.');
  const g = await new Promise((done) => {
    S.guess = done;
    setActions([{ label: 'Just play it', on: () => done(null) }]);
  });
  S.guess = null;
  if (S.phase !== 'guess') return;
  S.phase = 'bot';
  setActions([]);
  board.clearSelection();
  if (!g) return;
  S.mind.asked++;
  const hit = g.from + g.to === uci.slice(0, 4);
  const near = !hit && (g.from === uci.slice(0, 2) || g.to === uci.slice(2, 4));
  if (hit) { S.mind.hits++; tone('great'); fx.chipsAt(board, g.to, 16, { spread: 1.4 }); }
  pushFeed({ kind: 'note', mood: hit ? 'shock' : near ? 'think' : 'happy', html: `<p><b>${hit ? 'Get out of my head.' : near ? 'Warm.' : 'No.'}</b> ${hit ? 'That was it.' : `You said ${esc(uciToSan(S.chess.fen(), withPromo(g)))}, I had <b>${esc(uciToSan(S.chess.fen(), uci))}</b> in mind.`}</p><p class="muted">${S.mind.hits} of ${S.mind.asked} so far.</p>` });
  setMood(hit ? 'shock' : 'smug');
  await sleep(500);
}
const withPromo = (g) => g.from + g.to + (S.chess.moves({ square: g.from, verbose: true }).some((m) => m.to === g.to && m.promotion) ? 'q' : '');

function gameOverCheck() {
  if (S.mode !== 'game') return false;
  const c = S.chess;
  if (!c.isGameOver()) return false;
  let result;
  let reason;
  if (c.isCheckmate()) {
    result = c.turn() === S.userColor ? 'lose' : 'win';
    reason = 'Checkmate';
  } else {
    result = 'draw';
    if (c.isStalemate()) reason = 'Stalemate';
    else if (c.isThreefoldRepetition()) reason = 'Threefold repetition';
    else if (c.isInsufficientMaterial()) reason = 'Insufficient material';
    else reason = '50-move rule';
  }
  endGame(result, reason);
  return true;
}

/** A move whose analysis was interrupted (resign, new game) must not stay as "…" forever. */
function settlePending() {
  for (const e of S.history) {
    if (!e.pending) continue;
    e.pending = false;
    e.explanation = '<p class="muted">Analysis stopped.</p>';
  }
  for (const it of S.feed) {
    if (!it.pending) continue;
    it.pending = false;
    it.html = '<p class="muted">Analysis stopped.</p>';
    updateFeed(it);
  }
}

function endGame(result, reason) {
  if (S.phase === 'over' || S.mode !== 'game') return;
  S.phase = 'over';
  S.result = { result, reason };
  settlePending();
  recordGame();
  updateTools();
  const mood = result === 'win' ? 'proud' : result === 'lose' ? 'smug' : 'neutral';
  setMood(mood, 'Game over');
  speech.say(`<p>${esc(reason)}. ${V.end(result)}</p>`);
  pushFeed({ kind: 'note', mood, html: `<p><b>${esc(reason)}.</b> ${V.end(result)}</p>` });
  const played = S.history.length > 0;
  setActions([
    ...(played ? [{ label: 'Review this game', cls: 'accent', on: startReview }, { label: 'Summary', on: showSummary }] : []),
    { label: 'New game', cls: played ? '' : 'accent', on: openSetup },
  ]);
  refreshBoard();
  tone(result);
  try { localStorage.removeItem('tabiya.game.v3'); } catch { /* blocked storage: there was nothing in it */ }
  const mated = reason === 'Checkmate';
  if (mated) fx.topple(board, S.chess.board().flat().find((p) => p && p.type === 'k' && p.color === S.chess.turn()).square);
  if (result === 'win') setTimeout(() => fx.cheer($('board')), mated ? 500 : 0);
  const gen = S.gen;
  if (played) setTimeout(() => { if (gen === S.gen && !S.branch) showSummary(); }, mated ? 1900 : 900);
}

function stats(by) {
  const list = S.history.filter((e) => e.by === by && e.cls);
  const counts = {};
  for (const e of list) counts[e.cls] = (counts[e.cls] || 0) + 1;
  const losses = list.map((e) => (e.cls === 'book' ? 0 : e.loss)).filter((l) => typeof l === 'number');
  const acc = losses.length ? losses.reduce((s, l) => s + accuracyFromLoss(l), 0) / losses.length : null;
  return { counts, acc };
}

const chairLine = (result) => (S.chair === 'mine'
  ? { win: 'You punished your own mistake. You will not play that one again.', lose: 'So it was not that easy to punish. Worth knowing.', draw: 'Half a punishment. Something slipped on the way.' }
  : { win: 'Second time lucky. Except it was not luck.', lose: 'Still a hard position. Have a look at what else was there.', draw: 'Better than last time.' })[result];

function showSummary() {
  if (!S.result || S.mode !== 'game') return;
  const { result, reason } = S.result;
  const you = stats('user');
  const coach = stats('coach');
  const title = result === 'win' ? 'You won!' : result === 'lose' ? 'Tabiya won' : 'Draw';
  const fmt = (a) => (a === null ? '–' : `${a.toFixed(1)}%`);
  const rows = CLASS_ORDER.filter((k) => you.counts[k] || coach.counts[k]).map((k) => {
    const info = CLASS_INFO[k];
    return `<div class="cls-row"><span class="ci" style="background:${info.color}">${info.icon}</span><span>${info.label}</span><span class="n">${you.counts[k] || 0}</span><span class="n">${coach.counts[k] || 0}</span></div>`;
  }).join('');
  const moments = S.history.map((e, i) => ({ e, i })).filter(({ e }) => e.by === 'user' && BAD.has(e.cls)).sort((a, b) => b.e.loss - a.e.loss).slice(0, 3);
  const bad = badPlies().length;
  const mood = result === 'win' ? 'proud' : result === 'lose' ? 'smug' : 'neutral';
  $('summary-box').innerHTML = `
    <div class="sum-head"><div class="setup-face">${faceSVG(mood)}</div><div><p class="sum-title">${title}</p><div class="sum-reason">${esc(reason)} · Tabiya ${ratingLabel(S.rating)}</div></div></div>
    ${S.chair ? `<div class="sum-quote">${chairLine(result)}</div>` : `${ratingHTML(S.record)}`}
    ${S.mind.asked ? `<p class="mind-line"><b>${S.mind.hits} of ${S.mind.asked}</b> times you read my mind.</p>` : ''}
    <div class="acc-row">
      <div class="acc me"><div class="v">${fmt(you.acc)}</div><div class="l">Your accuracy</div></div>
      <div class="acc"><div class="v">${fmt(coach.acc)}</div><div class="l">Tabiya's accuracy</div></div>
    </div>
    <details class="sum-more"><summary>Every kind of move, counted</summary><div class="cls-rows"><div class="cls-row headrow"><span></span><span></span><span class="n">You</span><span class="n">Tabiya</span></div>${rows}</div></details>
    ${moments.length ? `<div class="moments"><h3>Moments to review</h3>${moments.map(({ e, i }) => `<button class="moment" data-i="${i}"><span class="ci" style="background:${CLASS_INFO[e.cls].color};width:24px;height:24px;border-radius:2px;display:grid;place-items:center;color:#fff;font:800 10px Archivo">${CLASS_INFO[e.cls].icon}</span><b>${Math.floor(i / 2) + 1}${e.color === 'w' ? '.' : '…'} ${esc(e.san)}</b><span style="color:var(--ink2)">${CLASS_INFO[e.cls].label}</span></button>`).join('')}</div>` : ''}
    <div class="modal-actions">
      <button class="btn accent big wide" id="sum-review">${bad ? `Review the game: ${bad} ${bad === 1 ? 'mistake' : 'mistakes'}` : 'Review the game'}</button>
      <button class="btn ghost" id="sum-pgn">Copy PGN</button>
      <button class="btn" id="sum-rematch">Rematch</button>
      <button class="btn" id="sum-new">New game</button>
    </div>`;
  $('summary').classList.remove('hidden');
  countUp($('summary-box').querySelector('.est-n'));
  const close = () => $('summary').classList.add('hidden');
  $('summary-box').querySelectorAll('.moment').forEach((b) => (b.onclick = () => { close(); enterView(Number(b.dataset.i)); }));
  $('sum-pgn').onclick = copyPGN;
  $('sum-review').onclick = () => { close(); startReview(); };
  $('sum-rematch').onclick = () => { close(); startGame(); };
  $('sum-new').onclick = () => { close(); openSetup(); };
}

// ================================================================ tools
function takeback() {
  if (S.phase === 'decide') return retry();
  if (!['user', 'over'].includes(S.phase)) return;
  if (!S.history.some((e, i) => e.by === 'user' && i >= S.from)) return;
  S.gen++;
  analyzer.cancelAll();
  botEngine.cancelAll();
  S.cache.clear();
  S.branch = null;
  $('summary').classList.add('hidden');
  $('promo').classList.add('hidden');
  while (S.history.length > S.from) {
    const e = S.history.pop();
    keepMistake(e, S.history.length);
    S.chess.undo();
    if (e.by === 'user') break;
  }
  const n = S.history.length;
  S.feed.forEach((it) => {
    if (it.ply != null && it.ply >= n) {
      it.retracted = true;
      it.ply = null;
    }
  });
  S.feed = S.feed.filter((it) => !(it.retracted && it.kind === 'coach'));
  S.view = null;
  S.arrows = [];
  S.result = null;
  const last = [...S.history].reverse().find((e) => e.evalAfter);
  S.evalScore = last?.evalAfter || { cp: 20 };
  pushFeed({ kind: 'note', mood: 'neutral', html: '<p>Move taken back. Your turn, think it over!</p>' });
  setActions([]);
  setMood('neutral');
  refreshBoard(true);
  saveGame();
  userTurn();
}

async function hint() {
  if (S.phase !== 'user' || S.view !== null) return;
  const gen = S.gen;
  const fen = S.chess.fen();
  working('Looking for a hint');
  const pre = await preAnalysis(fen);
  setStatus('Your move');
  if (gen !== S.gen || S.chess.fen() !== fen || !pre?.lines.length) return;
  S.hint = Math.min(2, S.hint + 1);
  if (!S.helped.includes(S.history.length)) S.helped.push(S.history.length);
  const line = pre.lines[0];
  if (S.hint === 1) board.setMarks([line.move.slice(0, 2)]);
  else {
    board.setMarks([]);
    S.arrows = [{ from: line.move.slice(0, 2), to: line.move.slice(2, 4), color: 'hint' }];
    board.setArrows(S.arrows);
  }
  const ctx = ctxFor(S.history.length, S.userColor);
  const text = hintText(fen, line, S.hint, ctx);
  speech.say(text, { fresh: true });
  setMood('wink');
  pushFeed({ kind: 'note', mood: 'wink', html: text + (S.hint === 1 ? '<p class="muted">Press Hint again to see the move.</p>' : '') });
}

/** Questions about the position on the board. Each answer is worked out from it when you ask. */
function ask() {
  if (S.phase !== 'user' || S.view !== null || S.mode !== 'game') return;
  if (S.liveActions.length) return setActions([]);
  const answer = (question, make) => async () => {
    setActions([]);
    const gen = S.gen;
    const fen = S.chess.fen();
    working('Let me look');
    const last = S.history[S.history.length - 1];
    if (last?.threatPromise) await last.threatPromise;
    const pre = await preAnalysis(fen);
    if (gen !== S.gen || S.chess.fen() !== fen) return;
    setStatus('Your move');
    const html = make(fen, pre, last);
    setMood('neutral');
    speech.say(html, { fresh: true });
    pushFeed({ kind: 'note', mood: 'neutral', html: `<p class="muted">${question}</p>${html}` });
  };
  const me = S.userColor;
  setActions([
    { label: 'What are you up to?', on: answer('What are you up to?', (fen, pre, last) => askThreat(fen, me, last?.threat ? threatInfo(last.threat.fen, last.threat.line, other(me)) : null)) },
    { label: 'Who is better?', on: answer('Who is better?', (fen, pre) => askScore(fen, me, pre?.lines[0]?.score || S.evalScore)) },
    { label: 'What should I look at?', on: answer('What should I look at?', (fen, pre) => askPlan(fen, me, pre?.lines?.[0] ? { ...pre.lines[0], second: pre.lines[1]?.score } : null)) },
  ]);
}

// ---- walking through your own mistakes, in a finished game or a replay
// (in a stored game only those with something to show for them: small slips are not kept)
const badPlies = () => S.history.map((e, i) => (e.by === 'user' && BAD.has(e.cls) && (S.mode !== 'replay' || e.pre) ? i : -1)).filter((i) => i >= 0);

function mistakeActions() {
  const bad = badPlies();
  if (!bad.length) return [];
  const here = S.view;
  const chairs = bad.includes(here) && !new Chess(S.history[here].fenAfter).isGameOver()
    ? [{ label: 'Switch chairs', on: () => startFrom(here, 'mine') }, { label: 'Another try', on: () => startFrom(here, 'again') }] : [];
  return [...nextMistake(bad), ...chairs];
}

function nextMistake(bad) {
  const k = bad.findIndex((i) => i > (S.view ?? S.history.length));
  return [k < 0 ? { label: 'Back to the first mistake', on: () => enterView(bad[0]) }
    : { label: `${k ? 'Next' : 'First'} mistake (${k + 1} of ${bad.length})`, cls: 'accent', on: () => enterView(bad[k]) }];
}

function startReview() {
  const bad = badPlies();
  if (!bad.length) toast('No mistakes to show. Step through with the arrows.');
  enterView(bad.length ? bad[0] : 0);
  scrollTo({ top: 0 });
}

function enterView(i) {
  if (!S.history.length) return;
  leaveBranch();
  if (i >= S.history.length - 1 && S.view === null) return;
  const prev = S.view === null ? S.history.length - 1 : S.view;
  S.view = Math.max(-1, Math.min(S.history.length - 1, i));
  const anim = S.view === prev + 1 && S.history[S.view] ? animFor(S.history[S.view].move) : true;
  if (S.view === prev + 1 && S.history[S.view]) moveSound(S.history[S.view].move, 0.55);
  updateTools();
  renderActions();
  refreshBoard(anim);
}

function exitView() {
  leaveBranch();
  const prev = S.view;
  S.view = null;
  updateTools();
  renderActions();
  const lastI = S.history.length - 1;
  refreshBoard(prev === lastI - 1 ? animFor(S.history[lastI]?.move) : true);
  $('feed').scrollTop = $('feed').scrollHeight;
}

function navStep(d) {
  if (!S.history.length) return;
  if (S.branch) {
    if (d > 0) return;
    const m = S.branch.moves.pop();
    S.branch.chess.undo();
    if (!S.branch.moves.length) leaveBranch();
    else lookAtBranch();
    return refreshBoard([{ from: m.to, to: m.from }]);
  }
  const cur = S.view === null ? S.history.length - 1 : S.view;
  const next = cur + d;
  if (next < -1) return;
  if (next >= S.history.length - 1) {
    if (S.view !== null) exitView();
  } else enterView(next);
}

// ---- your own ideas, in a finished game: put any piece anywhere it may go and see what comes of it
const canTry = () => (S.mode === 'replay' || (S.mode === 'game' && S.phase === 'over')) && S.history.length > 0;
const desk = () => S.branch?.chess || new Chess(currentView().fen);

async function tryMove(from, to, animate) {
  const chess = desk();
  let promotion;
  if (chess.moves({ square: from, verbose: true }).some((m) => m.to === to && m.promotion)) {
    promotion = await choosePromotion(chess.turn());
    if (!promotion || !canTry()) return refreshBoard();
  }
  if (!S.branch) {
    const now = currentView();
    // The move that was played anyway is no idea of yours: just step on.
    const ply = (S.view ?? S.history.length - 1) + 1;
    const real = S.history[ply];
    if (real && real.uci === from + to + (promotion || '')) return navStep(1);
    S.branch = { chess, moves: [], score: null, from: now.entry?.evalAfter || { cp: 20 }, best: null, item: null, gen: 0 };
    S.branch.item = pushFeed({ kind: 'note', mood: 'think', html: '' });
  }
  const move = safeMove(S.branch.chess, { from, to, promotion });
  if (!move) return;
  S.branch.moves.push(move);
  moveSound(move);
  lookAtBranch();
  refreshBoard(animate ? animFor(move) : []);
}

async function lookAtBranch() {
  const b = S.branch;
  const g = ++b.gen;
  const { chess } = b;
  const fen = chess.fen();
  const line = `<p><b>Your idea:</b> ${esc(movesText(b.moves))}</p>`;
  const tell = (html) => { b.item.html = line + html; updateFeed(b.item); $('feed').scrollTop = $('feed').scrollHeight; };
  b.score = b.best = null;
  analyzer.cancelAll();
  renderActions();
  if (chess.isGameOver()) {
    const mate = chess.isCheckmate();
    b.score = mate ? { mate: chess.turn() === 'b' ? 1 : -1 } : { cp: 0 };
    return tell(`<p>${mate ? 'And that is mate.' : 'A draw.'}</p>`);
  }
  tell('<p class="muted">Let me look…</p>');
  const r = await analyzer.analyze(fen, { depth: 16, multipv: 1, movetime: 3000 });
  const top = r?.lines[0];
  if (S.branch !== b || g !== b.gen || !top) return;
  Object.assign(b, { score: top.score, best: top.move });
  tell(`<p><b>${formatScore(top.score, S.userColor)}</b> for you. ${chess.turn() === S.userColor ? 'Next I would play' : 'The best answer is'} <b>${esc(uciToSan(fen, top.move))}</b>.</p><p class="muted">${formatLine(fen, top.pv, 6)}</p>`);
  refreshBoard();
}

/** "14… Nf6 15. Bg5" from verbose moves. */
const movesText = (moves) => moves.map((m, i) => {
  const no = m.before.split(' ')[5];
  return `${m.color === 'w' ? `${no}. ` : i ? '' : `${no}… `}${m.san}`;
}).join(' ');

function leaveBranch() {
  if (!S.branch) return;
  const { item } = S.branch;
  S.branch = null;
  analyzer.cancelAll();
  S.feed = S.feed.filter((f) => f !== item);
  renderFeed();
  renderActions();
}

function buildPGN() {
  if (S.mode === 'replay' && S.replay) return S.replay.pgn;
  const c = new Chess();
  const res = S.result ? (S.result.result === 'draw' ? '1/2-1/2' : (S.result.result === 'win') === (S.userColor === 'w') ? '1-0' : '0-1') : '*';
  c.setHeader('Event', 'Game with Tabiya');
  c.setHeader('Date', new Date().toLocaleDateString('sv').replaceAll('-', '.'));
  c.setHeader('White', S.userColor === 'w' ? 'You' : `Tabiya (${ratingLabel(S.rating)})`);
  c.setHeader('Black', S.userColor === 'b' ? 'You' : `Tabiya (${ratingLabel(S.rating)})`);
  c.setHeader('Result', res);
  for (const e of S.history) c.move(e.san);
  return `${c.pgn()}${res === '*' ? '' : ` ${res}`}`.replace(/ (1-0|0-1|1\/2-1\/2|\*) (1-0|0-1|1\/2-1\/2)$/, ' $2');
}

async function copyPGN() {
  const pgn = buildPGN();
  try {
    await navigator.clipboard.writeText(pgn);
    toast('PGN copied to clipboard');
  } catch {
    prompt('Copy the PGN:', pgn);
  }
}

let toastTimer;
function toast(text, ms = 2200) {
  const el = $('toast');
  el.textContent = text;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), ms);
}

// ================================================================ saving
const plain = (html) => new DOMParser().parseFromString(html || '', 'text/html').body.textContent.replace(/\s+/g, ' ').trim();
/** Commentary read back from storage may come from somebody else's save file: keep our own simple markup, nothing that can run. */
const KEEP = new Set(['P', 'B', 'I', 'EM', 'STRONG', 'BR', 'SPAN', 'SMALL', 'UL', 'LI']);
function safeHTML(html) {
  const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
  for (const el of [...doc.body.querySelectorAll('*')]) {
    if (!KEEP.has(el.tagName)) { el.replaceWith(doc.createTextNode(el.textContent)); continue; }
    for (const a of [...el.attributes]) if (a.name !== 'class') el.removeAttribute(a.name);
  }
  return doc.body.innerHTML;
}

let told = false;
function unsaved() {
  if (told) return;
  told = true;
  toast('This browser won\'t let me save. Your progress lasts until you close the page.', 6000);
}
document.addEventListener('tabiya:unsaved', unsaved);

// The same game open in a second tab: the tab you come back to picks up what was played in the other one.
let elsewhere = false;
addEventListener('storage', (e) => { if (e.key === 'tabiya.game.v3') elsewhere = true; });
addEventListener('focus', () => { if (elsewhere && S.mode === 'game' && !importing) location.replace(location.pathname); });

function saveGame() {
  if (!S.started || S.phase === 'over' || S.mode !== 'game' || elsewhere) return;
  const last = S.history.at(-1);
  const data = {
    gameId: S.gameId, rating: S.rating, userColor: S.userColor, evalScore: S.evalScore, retried: S.retried,
    from: S.from, chair: S.chair, mind: S.mind, helped: S.helped, lesson: S.lesson,
    // Your move that is still being looked at: after a reload it is simply played again.
    now: last?.pending ? { from: last.from, to: last.to, promotion: last.move.promotion } : null,
    history: S.history.filter((e) => !e.pending).map(({ threatPromise, ...e }) => e),
    feed: S.feed.filter((f) => !f.pending && !f.transient),
  };
  try {
    localStorage.setItem('tabiya.game.v3', JSON.stringify(data));
  } catch {
    unsaved();
  }
}

function restoreGame() {
  let data;
  try {
    data = JSON.parse(localStorage.getItem('tabiya.game.v3') || 'null');
  } catch {
    return false;
  }
  if (!Array.isArray(data?.history) || !['w', 'b'].includes(data.userColor)) return false;
  const c = new Chess();
  for (const e of data.history) if (!e || !safeMove(c, e.san)) return false;
  S.chess = c;
  S.rating = clampRating(data.rating);
  S.gameId = data.gameId || newGameId();
  V = voice(S.rating);
  S.userColor = data.userColor;
  S.history = data.history.map((e) => ({ ...e, explanation: safeHTML(e.explanation) }));
  S.retried = Array.isArray(data.retried) ? data.retried : [];
  S.from = Number(data.from) || 0;
  S.lesson = /^[a-h][1-8]$/.test(data.lesson) ? data.lesson : null;
  S.chair = data.chair || null;
  S.mind = data.mind || { asked: 0, hits: 0, last: 0 };
  S.helped = Array.isArray(data.helped) ? data.helped : [];
  S.feed = (Array.isArray(data.feed) ? data.feed : []).filter((f) => f && Number.isInteger(f.id)).map((f) => ({ ...f, html: safeHTML(f.html), mood: /^\w+$/.test(f.mood) ? f.mood : 'neutral' }));
  feedId = S.feed.reduce((m, f) => Math.max(m, f.id || 0), 0);
  S.evalScore = data.evalScore || { cp: 20 };
  S.started = true;
  S.view = null;
  board.setOrientation(S.userColor);
  renderCoachCard();
  setMood('happy');
  S.feed.push({ id: ++feedId, kind: 'note', mood: 'happy', transient: true, html: '<p>Picked up the game where you left off.</p>' });
  renderFeed();
  setActions([]);
  refreshBoard();
  if (gameOverCheck()) return true;
  const last = S.history[S.history.length - 1];
  if (S.chess.turn() === S.userColor) {
    userTurn();
    if (data.now && S.phase === 'user') userMove(data.now, false);
  } else if (last?.by === 'user' && BAD.has(last.cls) && settings.pause) pauseOnMistake(last);
  else botTurn();
  return true;
}

// ================================================================ history and progress
function recordGame() {
  if (S.mode !== 'game' || !S.result || !S.history.some((e, i) => e.by === 'user' && i >= S.from)) return;
  if (S.lesson && (S.history.length >= 20 || S.result.result !== 'lose')) {
    const course = finishLesson(S.lesson);
    dress(course.done, course.crown);
    pushFeed({ kind: 'note', mood: 'wow', html: `<p><b>${S.lesson} is yours.</b> <a href="./">Back to the board</a></p>` });
  }
  try {
    const you = stats('user');
    if (!S.gameId) S.gameId = newGameId();
    const rec = buildRecord({
      id: S.gameId, rating: S.rating, userColor: S.userColor, result: S.result.result, reason: S.result.reason,
      opening: openingOf(S.history.map((h) => h.san)), pgn: buildPGN(), history: S.history, acc: you.acc, counts: you.counts, retried: S.retried,
    });
    if (S.from) Object.assign(rec, { from: S.from, chair: S.chair });
    if (S.helped.length) rec.helped = S.helped;
    saveRecord(rec);
    S.record = rec;
    keepLevel();
  } catch (e) {
    console.warn('Could not record the game', e);
  }
}

const RESULT_INFO = { win: ['W', 'Win'], lose: ['L', 'Loss'], draw: ['D', 'Draw'], open: ['–', 'No result'] };
const rival = (g) => (g.opponent ? esc(g.opponent) : `Tabiya ${ratingLabel(g.rating)}`);
const fmtDate = (t) => {
  const d = new Date(t);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
};
const fmtAcc = (a) => (typeof a === 'number' ? `${Math.round(a)}%` : '–');
const ICON_TRAIN = '<svg viewBox="0 0 24 24" class="ico"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/></svg>';

/** The front page shows your level without having to work it out. */
function keepLevel() {
  const l = level(loadHistory());
  try { if (l) localStorage.setItem('tabiya.level.v1', JSON.stringify({ rating: l.rating, games: l.games })); } catch { /* storage full */ }
  return l;
}

const moveNo = (ply, san) => `${Math.floor(ply / 2) + 1}${ply % 2 ? '…' : '.'} ${esc(san)}`;

/** The estimate for one game, as it appears in the summary. */
function ratingHTML(rec) {
  const r = rec && rateGame(rec);
  if (!r) return '<div class="est"><p class="est-t">Too short for a rating. I need at least eight real decisions of yours.</p></div>';
  const l = level(loadHistory());
  return `<div class="est">
    <div class="est-top"><b class="est-n" data-n="${r.rating}">${r.rating}</b><span>is what this game looked like.<small>One game says little: probably ${r.lo} to ${r.hi}.</small></span></div>
    ${bandHTML(r, faceSVG('happy', { small: true }))}
    ${r.worst && r.worst.without - r.rating >= 20 ? `<p class="est-t">Without <b>${moveNo(r.worst.ply, r.worst.san)}</b> it would have been <b>${r.worst.without}</b>.</p>` : ''}
    ${l && l.games > 1 ? `<p class="est-t">Your last ${l.games} games together: <b>${l.rating}</b>, ${l.lo} to ${l.hi}.</p>` : ''}
    <p class="est-s">On the scale of Lichess rapid ratings, from your moves alone.</p>
  </div>`;
}

/** Counts up from 400, once. */
function countUp(el) {
  const to = Number(el?.dataset.n);
  if (!to || !settings.anim || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - t0) / 900);
    el.textContent = Math.round((400 + (to - 400) * (1 - (1 - k) ** 3)) / 10) * 10;
    if (k < 1 && el.isConnected) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

const VERDICT = { better: 'better than your rating', even: 'about right for your rating', worse: 'weaker than your rating', few: 'not enough moves yet' };
function levelHTML(l) {
  if (!l) return '<div class="est"><p class="est-t">Play a full game and I will guess your rating here.</p></div>';
  const x = (r) => Math.max(4, Math.min(96, 50 - Math.log2(Math.max(0.2, r)) * 34));
  return `<div class="est level">
    <div class="est-top"><b class="est-n" data-n="${l.rating}">${l.rating}</b><span>is about how you play.<small>Probably ${l.lo} to ${l.hi}, from ${l.games} ${l.games === 1 ? 'game' : 'games'}. The more you play, the narrower it gets.</small></span></div>
    ${bandHTML(l, faceSVG('happy', { small: true }))}
    <div class="focus"><b>${l.focus ? `Work on this first: ${l.focus.name.toLowerCase()}` : 'Nothing sticks out yet'}</b><span>${l.focus ? l.focus.tip : 'No part of your play is clearly behind the rest. A few more games and I may see something.'}</span>${l.focus ? `<a class="btn accent" href="learn.html#${l.focus.go}">Open the lesson</a>` : ''}</div>
    <ul class="skills">${l.skills.map((s) => `<li class="${s.verdict}"><b>${s.name}</b><span class="sk" aria-hidden="true">${s.verdict === 'few' ? '' : `<i style="left:${x(s.ratio)}%"></i>`}</span><small>${VERDICT[s.verdict]}</small></li>`).join('')}</ul>
    <p class="est-s">Compared with people of your rating on Lichess, by what each move cost.</p>
  </div>`;
}

function gameRow(g) {
  const [letter, word] = RESULT_INFO[g.result] || RESULT_INFO.draw;
  return `<button class="game-row" data-id="${esc(g.id)}" title="Review this game">
        <span class="res ${g.result}" aria-label="${word}">${letter}</span>
        <span class="gmain"><b>${esc(g.opening || 'Unnamed opening')}</b><small>${fmtDate(g.played || g.date)} · ${rival(g)} · ${g.userColor === 'w' ? 'white' : 'black'} · ${g.chair ? (g.chair === 'mine' ? 'switched chairs' : 'another try') : esc(g.reason || '')}</small></span>
        <span class="gacc">${fmtAcc(g.acc)}<small>accuracy</small></span>
      </button>`;
}

function openProgress() {
  const games = loadHistory();
  const box = $('progress-box');
  if (!games.length) {
    box.innerHTML = `
      <div class="sum-head"><div class="setup-face">${faceSVG('neutral')}</div><div><h2>Your progress</h2>
      <p class="sub">No finished games yet. Play a game to the end (or resign) and it shows up here, with your accuracy, your results and the mistakes you can practise.</p></div></div>
      <div class="modal-actions"><button class="btn ghost" id="prog-close">Close</button><button class="btn" id="prog-import">Review a game from elsewhere</button><button class="btn accent" id="prog-play">Play a game</button></div>`;
    $('progress').classList.remove('hidden');
    $('prog-close').onclick = closeProgress;
    $('prog-import').onclick = () => { $('progress').classList.add('hidden'); openImport(); };
    $('prog-play').onclick = () => { $('progress').classList.add('hidden'); openSetup(); };
    return;
  }
  const own = games.filter((g) => !g.from); // games restarted from the middle don't count as results
  const a = aggregate(own.length ? own : games);
  const puzzles = puzzleList(games, loadPuzzleState());
  const due = dueCount(puzzles);
  const solved = puzzles.filter((p) => p.st.solved > 0).length;
  const badKinds = ['blunder', 'mistake', 'miss', 'inaccuracy'].map((k) => [k, a.cls[k] || 0]).sort((x, y) => y[1] - x[1]);
  const maxBad = Math.max(1, ...badKinds.map((x) => x[1]));
  const series = a.series;
  const recent = [...games].reverse().slice(0, 40);
  box.innerHTML = `
    <h2>Your progress</h2>
    <p class="sub">${a.games} finished ${a.games === 1 ? 'game' : 'games'}, stored on this device.</p>
    ${levelHTML(keepLevel())}
    <div class="stat-row">
      <div class="acc"><div class="v">${a.games}</div><div class="l">Games played</div></div>
      <div class="acc"><div class="v wdl"><span class="w">${a.w}</span><i>/</i><span>${a.d}</span><i>/</i><span class="ls">${a.l}</span></div><div class="l">Won / drawn / lost</div></div>
      <div class="acc me"><div class="v">${fmtAcc(a.avgAcc)}</div><div class="l">Average accuracy</div></div>
    </div>
    <h3>Accuracy over time</h3>
    ${series.length >= 2 ? `<div class="spark-wrap">${sparklineSVG(series)}<div class="spark-cap"><span>${series.length <= 30 ? 'First game' : '30 games ago'} <b>${fmtAcc(series[Math.max(0, series.length - 30)])}</b></span><span>Latest <b class="last">${fmtAcc(series[series.length - 1])}</b></span></div></div>`
      : '<p class="muted-note">Finish at least two games to see a trend.</p>'}
    <h3>Most common mistakes</h3>
    <div class="bad-bars">${badKinds.map(([k, n]) => {
      const info = CLASS_INFO[k];
      return `<div class="bad-bar"><span class="ci" style="background:${info.color}">${info.icon}</span><span class="bl">${info.label}</span><span class="track"><span style="width:${(n / maxBad) * 100}%;background:${info.color}"></span></span><span class="n">${n}</span><span class="pg">${(n / a.games).toFixed(1)}/game</span></div>`;
    }).join('')}</div>
    <div class="train-card">
      <div class="train-ico">${ICON_TRAIN}</div>
      <div class="train-txt"><b>Puzzles from your mistakes</b><span>${puzzles.length ? `${puzzles.length} positions from your games · ${solved} solved at least once${due ? '' : ' · nothing due right now'}` : 'Mistakes and blunders from your games turn into puzzles here.'}</span></div>
      <button class="btn accent" id="prog-train" ${puzzles.length ? '' : 'disabled'}>${due || !puzzles.length ? `Practise your mistakes (${due})` : 'Review early'}</button>
    </div>
    <h3>Recent games</h3>
    <div class="game-list">${recent.map(gameRow).join('')}</div>
    <div class="modal-actions"><button class="btn" id="prog-import">Review a game from elsewhere</button><button class="btn accent big" id="prog-close">Done</button></div>`;
  $('progress').classList.remove('hidden');
  countUp(box.querySelector('.est-n'));
  $('prog-close').onclick = closeProgress;
  $('prog-import').onclick = () => { $('progress').classList.add('hidden'); openImport(); };
  $('prog-train').onclick = startTraining;
  box.querySelectorAll('.game-row').forEach((b) => (b.onclick = () => {
    const rec = games.find((g) => g.id === b.dataset.id);
    if (rec) openReplay(rec);
  }));
}

// ================================================================ a game played somewhere else
const EXAMPLE = '[White "Me"]\n[Black "Somebody greedy"]\n\n1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Nd5# 1-0';
let importing = null; // { stop } while a review is running
function openImport() {
  if (!canLeaveGame()) return;
  let game = null;
  const read = () => {
    const text = $('imp-text').value;
    $('imp-sides').classList.add('hidden');
    $('imp-go').disabled = true;
    game = null;
    if (!text.trim()) return void ($('imp-note').textContent = '');
    try {
      game = readPGN(text);
      $('imp-note').textContent = `${Math.ceil(game.moves.length / 2)} ${game.moves.length < 3 ? 'move' : 'moves'}. Which side were you?`;
      $('imp-w').textContent = `White: ${game.white}`;
      $('imp-b').textContent = `Black: ${game.black}`;
      $('imp-sides').classList.remove('hidden');
      side('w');
      $('imp-go').disabled = false;
    } catch (e) {
      $('imp-note').textContent = e.message;
    }
  };
  let color = 'w';
  const side = (c) => {
    color = c;
    $('imp-w').classList.toggle('sel', c === 'w');
    $('imp-b').classList.toggle('sel', c === 'b');
  };
  $('imp-w').onclick = () => side('w');
  $('imp-b').onclick = () => side('b');
  $('imp-text').value = '';
  $('imp-text').disabled = false;
  $('imp-text').oninput = read;
  $('imp-file').onchange = async () => {
    const f = $('imp-file').files[0];
    $('imp-file').value = '';
    if (!f) return;
    $('imp-text').value = await f.text();
    read();
  };
  importByName((g) => { $('imp-text').value = g.pgn; read(); if (game) { side(g.color); $('imp-go').click(); } });
  $('imp-open').onclick = () => $('imp-file').click();
  const put = (text) => { $('imp-text').value = text; read(); };
  $('imp-paste').onclick = async () => {
    try { put(await navigator.clipboard.readText()); } catch { $('imp-text').focus(); $('imp-note').textContent = 'I may not look at the clipboard here. Press and hold in the box, or Ctrl+V.'; }
  };
  $('imp-try').onclick = () => put(EXAMPLE);
  const mine = loadHistory().slice(-3).reverse();
  $('imp-mine').classList.toggle('hidden', !mine.length);
  $('imp-list').innerHTML = mine.map(gameRow).join('');
  $('imp-list').querySelectorAll('.game-row').forEach((b, i) => (b.onclick = () => { $('import').classList.add('hidden'); openReplay(mine[i]); }));
  $('imp-bar').classList.add('hidden');
  $('imp-cancel').onclick = closeImport;
  $('imp-go').onclick = async () => {
    if (!game || importing) return;
    const job = (importing = { stop: false });
    $('imp-go').disabled = $('imp-text').disabled = true;
    $('imp-sides').classList.add('hidden');
    $('imp-bar').classList.remove('hidden');
    $('imp-note').textContent = 'Reading your game…';
    parkGame();
    try {
      const out = await reviewGame(game, color, {
        engines: [analyzer, botEngine], voice: voice(1200), stopped: () => job.stop,
        onProgress: (n, total) => { if (!job.stop) { $('imp-fill').style.width = `${(n / total) * 100}%`; $('imp-note').textContent = n < total ? `Position ${n} of ${total}` : 'Writing my notes…'; } },
      });
      if (!out || job.stop) return;
      saveRecord(out.rec);
      keepLevel();
      importing = null;
      $('import').classList.add('hidden');
      openReplay(out.rec, out.notes, out.history);
    } catch (e) {
      console.error(e);
      importing = null;
      $('imp-note').textContent = 'Something went wrong while I was reading that game. Please try again.';
      $('imp-text').disabled = false;
      $('imp-go').disabled = false;
    }
  };
  // A game carried over from chess by post.
  try {
    const b = JSON.parse(sessionStorage.getItem('tabiya.bring') || 'null');
    sessionStorage.removeItem('tabiya.bring');
    if (b?.pgn) { $('imp-text').value = b.pgn; read(); if (game) side(b.color === 'b' ? 'b' : 'w'); }
  } catch { /* nothing carried over */ }
  if (!game) read();
  $('import').classList.remove('hidden');
  if (matchMedia('(hover: hover)').matches) $(game ? 'imp-go' : 'imp-name').focus();
}

/** Your latest games straight from Lichess or Chess.com. The request goes from this browser to them, nothing passes through us. */
function importByName(choose) {
  let from = settings.who?.site === 'chesscom' ? 'chesscom' : 'lichess';
  let run = 0;
  const pick = (v) => {
    from = v;
    for (const b of $('imp-site').children) b.classList.toggle('sel', b.dataset.v === v);
  };
  for (const b of $('imp-site').children) b.onclick = () => pick(b.dataset.v);
  pick(from);
  $('imp-name').value = typeof settings.who?.name === 'string' ? settings.who.name.slice(0, 30) : '';
  $('imp-found').innerHTML = '';
  $('imp-who-note').textContent = '';
  $('imp-who').onsubmit = async (e) => {
    e.preventDefault();
    const name = $('imp-name').value.trim();
    if (!name || importing) return $('imp-name').focus();
    const me = ++run;
    const say = (t) => { $('imp-who-note').textContent = t; };
    say('Asking for your games…');
    $('imp-found').innerHTML = '';
    try {
      const { fetchGames } = await import('./accounts.js');
      const games = await fetchGames(from, name, 10);
      if (me !== run) return;
      say('Pick one and I will go through it.');
      settings.who = { site: from, name };
      saveSettings();
      const res = (g) => (g.result === '1/2-1/2' ? 'draw' : !g.result ? 'open' : (g.result === '1-0') === (g.color === 'w') ? 'win' : 'lose');
      $('imp-found').innerHTML = games.map((g) => {
        const [letter, word] = RESULT_INFO[res(g)] || RESULT_INFO.draw;
        return `<button class="game-row" type="button"><span class="res ${res(g)}" aria-label="${word}">${letter}</span><span class="gmain"><b>${esc(g.color === 'w' ? g.black : g.white)}</b><small>${fmtDate(g.date)} · ${g.color === 'w' ? 'white' : 'black'} · ${g.speed} · ${Math.ceil(g.moves.length / 2)} moves</small></span></button>`;
      }).join('');
      $('imp-found').querySelectorAll('.game-row').forEach((b, i) => (b.onclick = () => { if (!importing) choose(games[i]); }));
    } catch (err) {
      if (me === run) say(err.message);
    }
  };
}

function closeImport() {
  $('import').classList.add('hidden');
  if (importing) {
    importing.stop = true;
    importing = null;
    botEngine.cancelAll();
  }
  if (parked) unparkGame();
  else if (!S.started) openSetup();
}

/** Without a game in progress, closing the progress view goes back to the setup. */
function closeProgress() {
  $('progress').classList.add('hidden');
  if (!S.started) openSetup();
}

// ================================================================ parking the live game (replay / training)
let parked = null; // the live game, set aside while you replay an old game or train

function canLeaveGame() {
  if (S.mode === 'game' && ['analyzing', 'bot'].includes(S.phase)) {
    toast('Wait until it is your move');
    return false;
  }
  return true;
}

/** Stops whatever is running and sets the live game aside, untouched. */
function parkGame() {
  leaveBranch();
  S.gen++;
  analyzer.cancelAll();
  if (S.mode !== 'game') return; // already parked: just switching between replay and training
  botEngine.cancelAll();
  saveGame();
  $('summary').classList.add('hidden');
  parked = {
    chess: S.chess, userColor: S.userColor, rating: S.rating, history: S.history, feed: S.feed, evalScore: S.evalScore,
    started: S.started, result: S.result, phase: S.phase, arrows: S.arrows, cache: S.cache, mood: S.mood,
    liveActions: S.liveActions, gameId: S.gameId, retried: S.retried, from: S.from, chair: S.chair, mind: S.mind, helped: S.helped, lesson: S.lesson, V, orientation: board.orientation,
  };
  S.cache = new Map();
}

function dropParkedGame() {
  parked = null;
  S.mode = 'game';
  S.replay = null;
  document.body.classList.remove('mode-replay', 'mode-train');
  board?.setBadge(null);
}

/** Back to the game exactly as it was (or to the setup if there was none). */
function unparkGame() {
  if (elsewhere) return location.replace(location.pathname);
  leaveBranch();
  S.gen++;
  analyzer.cancelAll();
  const g = parked;
  dropParkedGame();
  S.view = null;
  board.setMarks([]);
  if (!g || !g.started) {
    Object.assign(S, { chess: new Chess(), history: [], feed: [], started: false, result: null, phase: 'idle', arrows: [], evalScore: { cp: 20 } });
    S.rating = settings.rating;
    board.setOrientation(settings.color === 'b' ? 'b' : 'w');
    renderCoachCard();
    setMood('neutral', 'Ready to play');
    setActions([]);
    renderFeed();
    refreshBoard(true);
    updateTools();
    openSetup();
    return;
  }
  Object.assign(S, {
    chess: g.chess, userColor: g.userColor, rating: g.rating, history: g.history, feed: g.feed, evalScore: g.evalScore,
    started: g.started, result: g.result, phase: g.phase, arrows: g.arrows, cache: g.cache, gameId: g.gameId, retried: g.retried,
    from: g.from, chair: g.chair, mind: g.mind, helped: g.helped, lesson: g.lesson,
  });
  V = g.V;
  board.setOrientation(g.orientation);
  renderCoachCard();
  setMood(g.mood);
  renderFeed();
  setActions(g.liveActions);
  refreshBoard(true);
  if (g.phase === 'user') userTurn();
  else if (g.phase === 'guess') botTurn();
  else if (g.phase === 'decide') pauseOnMistake(S.history[S.history.length - 1]);
  else {
    setStatus(g.phase === 'over' ? 'Game over' : 'Ready to play');
    updateTools();
  }
}

// ================================================================ replay of a stored game
function openReplay(rec, notes = null, full = null) {
  if (!canLeaveGame()) return;
  const c = new Chess();
  const hist = [];
  const sans = rec.moves ? rec.moves.split(' ') : [];
  for (let i = 0; i < sans.length; i++) {
    const fenBefore = c.fen();
    const m = safeMove(c, sans[i]);
    if (!m) break;
    const entry = {
      by: m.color === rec.userColor ? 'user' : 'coach', color: m.color, san: m.san, uci: moveToUci(m), from: m.from, to: m.to,
      fenBefore, fenAfter: c.fen(), move: { ...m }, cls: rec.cls?.[i] || null, evalAfter: rec.ev?.[i] || null,
    };
    const mk = rec.mistakes?.find((x) => x.ply === i);
    if (full?.[i]?.pre) entry.pre = full[i].pre;
    else if (mk) entry.pre = { lines: [{ move: mk.best, pv: mk.pv }] };
    hist.push(entry);
  }
  $('progress').classList.add('hidden');
  parkGame();
  S.mode = 'replay';
  document.body.classList.remove('mode-train');
  document.body.classList.add('mode-replay');
  Object.assign(S, {
    chess: c, history: hist, feed: [], userColor: rec.userColor, rating: rec.rating, result: null, phase: 'replay', started: true,
    arrows: [], view: hist.length > 1 ? -1 : null, replay: rec,
  });
  S.evalScore = [...hist].reverse().find((e) => e.evalAfter)?.evalAfter || { cp: 20 };
  V = voice(rec.rating);
  board.setOrientation(rec.userColor);
  board.setMarks([]);
  renderCoachCard();
  const second = badPlies().length;
  setMood(rec.result === 'win' ? 'wow' : rec.result === 'lose' ? 'smug' : 'neutral', 'Replaying a game');
  pushFeed({
    kind: 'note', mood: 'happy',
    html: `<p><b>${{ win: 'You won', lose: 'You lost', draw: 'A draw' }[rec.result] || 'Unfinished'}</b> with ${rec.userColor === 'w' ? 'White' : 'Black'} against ${rival(rec)}, ${fmtDate(rec.played || rec.date)}.${rec.opening ? ` It was the <i>${esc(rec.opening)}</i>.` : ''}</p>
      <p>${second ? `${second === 1 ? 'One move is' : `${second} moves are`} worth a second look.` : 'No big mistakes in this one.'}${rec.mistakes?.length ? ' What went wrong waits in <a href="learn.html#practice">Practice</a> too.' : ''}${notes ? ' I talk as your opponent here, so "I" means them.' : ''}</p>
      <p class="muted">Step through with the arrows, or move a piece at any point to try your own idea.</p>`,
  });
  if (!rec.from) pushFeed({ kind: 'note', mood: 'think', html: ratingHTML(rec) });
  for (const [ply, note] of notes || []) {
    const e = hist[ply];
    pushFeed({ kind: 'user', ply, san: `${Math.floor(ply / 2) + 1}${ply % 2 ? '…' : '.'} ${e.san}`, cls: e.cls, mood: note.mood, html: note.html, ev: formatScore(e.evalAfter, rec.userColor) });
  }
  for (const mk of notes ? [] : rec.mistakes || []) {
    const no = `${Math.floor(mk.ply / 2) + 1}${mk.ply % 2 ? '…' : '.'}`;
    const better = describe(mk.fen, uciToObj(mk.best), 'you', {}, mk.pv?.slice(1)).text;
    pushFeed({
      kind: 'user', ply: mk.ply, san: `${no} ${mk.san}`, cls: mk.cls, mood: 'think',
      html: `<p>Better was <b>${esc(mk.bestSan || mk.best)}</b>${better ? `: ${better}` : ''}.</p><p class="muted">${formatLine(mk.fen, mk.pv, 6)}</p>`,
    });
  }
  renderFeed();
  updateTools();
  renderActions();
  refreshBoard(true);
}

function replayActions() {
  return [...mistakeActions(), { label: parked?.started ? 'Back to game' : 'Close review', on: unparkGame }];
}

// ================================================================ training: puzzles from your mistakes
let T = { puzzle: null, done: false, marked: false, hint: 0, last: null, badge: null, pre: null, count: 0 };

function startTraining() {
  if (!canLeaveGame()) return;
  if (!puzzleList(loadHistory(), {}).length) return toast('No mistakes saved yet');
  $('progress').classList.add('hidden');
  parkGame();
  S.mode = 'train';
  S.replay = null;
  document.body.classList.remove('mode-replay');
  document.body.classList.add('mode-train');
  T.count = 0;
  T.puzzle = null;
  nextPuzzle();
}

function nextPuzzle() {
  S.gen++;
  analyzer.cancelAll();
  const list = puzzleList(loadHistory(), loadPuzzleState());
  const p = pickNext(list, { skip: T.puzzle?.id });
  if (!p) return unparkGame();
  const due = dueCount(list);
  T = { puzzle: p, done: false, marked: false, hint: 0, badge: null, count: T.count + 1, last: p.prev ? { from: p.prev.slice(0, 2), to: p.prev.slice(2, 4) } : null };
  T.pre = analyzer.analyze(p.fen, { depth: 12, multipv: 3, movetime: 4000 });
  Object.assign(S, {
    chess: new Chess(p.fen), history: [], feed: [], view: null, arrows: [], phase: 'user', started: true, result: null,
    rating: p.rating, evalScore: { cp: 20 },
  });
  S.userColor = S.chess.turn();
  board.setOrientation(S.userColor);
  board.setMarks([]);
  renderCoachCard();
  const info = CLASS_INFO[p.cls];
  pushFeed({
    kind: 'note', mood: 'think',
    html: `<p><b>Puzzle ${T.count}</b> <span class="muted">· ${due ? `${due} due` : 'review'} · ${list.length} in total</span></p>
      <p>In this position you played <b>${esc(p.san)}</b>${info ? ` <span class="pill" style="background:${info.color}">${info.label}</span>` : ''}. Find the better move.</p>
      <p class="muted">${S.userColor === 'w' ? 'White' : 'Black'} to move · from your game of ${fmtDate(p.date)}${p.opening ? `, ${esc(p.opening)}` : ''}.</p>`,
  });
  renderFeed();
  setMood('think', 'Your move');
  trainActions();
  updateTools();
  trainRender(true);
  T.pre.then((r) => {
    if (r?.lines[0] && T.puzzle === p) {
      S.evalScore = r.lines[0].score;
      renderEval();
    }
  });
}

function trainRender(anim = []) {
  const fen = S.chess.fen();
  const tmp = new Chess(fen);
  board.setPosition(fen, { lastMove: T.last, checkSq: tmp.inCheck() ? findKing(tmp, tmp.turn()) : null, anim });
  board.setBadge(T.badge);
  board.setArrows(S.arrows);
  renderPlayers();
  renderSheet();
  renderEval();
}

function trainActions() {
  const exit = { label: 'Exit training', on: unparkGame };
  if (T.done) setActions([exit, { label: 'Next puzzle', cls: 'accent', on: nextPuzzle }]);
  else setActions([{ label: 'Hint', on: trainHint }, { label: 'Show solution', on: showSolution }, { label: 'Next puzzle', on: nextPuzzle }, exit]);
}

function markOnce(ok) {
  if (T.marked) return;
  T.marked = true;
  markPuzzle(T.puzzle.id, ok);
}

function trainHint() {
  if (S.mode !== 'train' || T.done || S.phase !== 'user') return;
  const p = T.puzzle;
  T.hint++;
  board.setMarks([p.best.slice(0, 2)]);
  if (T.hint === 1) pushFeed({ kind: 'note', mood: 'think', html: hintText(p.fen, { move: p.best, pv: p.pv }, 1, {}) });
}

async function trainMove(mv, animate) {
  if (S.mode !== 'train' || T.done || S.phase !== 'user') return;
  const gen = S.gen;
  const p = T.puzzle;
  const color = S.chess.turn();
  const move = safeMove(S.chess, mv);
  if (!move) return;
  const uci = moveToUci(move);
  S.phase = 'analyzing';
  S.arrows = [];
  board.setMarks([]);
  const prevLast = T.last;
  T.last = { from: move.from, to: move.to };
  T.badge = { sq: move.to, pending: true };
  moveSound(move);
  trainRender(animate ? animFor(move) : []);
  updateTools();
  setMood('think');
  working('Checking your move');

  // Correct if it is the engine's move, or if a quick check says it loses less than 3% win chance.
  let ok = false;
  let reply = null;
  let loss = null;
  if (uci === p.best || S.chess.isCheckmate()) ok = true;
  else if (uci !== p.uci) {
    const pre = await T.pre;
    if (gen !== S.gen) return;
    const best = pre?.lines[0];
    let post = pre?.lines.find((l) => l.move === uci) || null;
    let postScore = post?.score;
    if (post) reply = { fen: S.chess.fen(), pv: post.pv.slice(1) };
    else if (S.chess.isDraw()) postScore = { cp: 0 };
    else {
      const r = await analyzer.analyze(S.chess.fen(), { depth: 12, multipv: 1, movetime: 4000 });
      if (gen !== S.gen) return;
      post = r?.lines[0];
      postScore = post?.score;
      if (post) reply = { fen: S.chess.fen(), pv: post.pv };
    }
    if (best && postScore) {
      loss = Math.max(0, moverWin(color, best.score) - moverWin(color, postScore));
      if (mateFor(color, best.score) && mateFor(color, postScore)) loss = 0;
      ok = loss < 3;
    }
  }
  if (gen !== S.gen) return;
  markOnce(ok);
  const san = move.san;
  if (ok) {
    T.done = true;
    T.badge = { sq: move.to, cls: uci === p.best ? 'best' : 'excellent' };
    const d = describe(p.fen, mv, 'you', {}, uci === p.best ? p.pv?.slice(1) : reply?.pv).text;
    let html;
    if (uci === p.best) html = `<p><b>Correct!</b> ${esc(san)}${d ? `: ${d}` : ''}.</p>`;
    else {
      const bd = describe(p.fen, uciToObj(p.best), 'you', {}, p.pv?.slice(1)).text;
      html = `<p><b>Good find.</b> ${esc(san)} works too${d ? `: ${d}` : ''}.</p><p class="muted">My first choice was <b>${esc(p.bestSan || p.best)}</b>${bd ? `: ${bd}` : ''}.</p>`;
    }
    html += `<p class="muted">In the game you played ${esc(p.san)}. The idea: ${formatLine(p.fen, p.pv, 6)}</p>`;
    pushFeed({ kind: 'note', mood: 'happy', html });
    tone('great');
    setMood('happy', 'Solved');
    S.phase = 'over';
  } else {
    T.badge = { sq: move.to, cls: 'mistake' };
    let html;
    if (uci === p.uci) html = `<p>That is <b>${esc(san)}</b> again, the move you played in the game. Look for something better.</p>`;
    else {
      const neg = motifsText(describe(p.fen, mv, 'you').motifs, 'you', { neg: true, max: 1 });
      const line = reply?.pv?.length ? formatLine(reply.fen, reply.pv, 4) : '';
      html = `<p><b>${esc(san)}</b> is not it${neg ? `: ${neg}` : loss != null ? `, it gives away about ${Math.round(loss)}% of your winning chances` : ''}.</p>${line ? `<p class="muted">I would answer ${line}</p>` : ''}`;
    }
    pushFeed({ kind: 'note', mood: 'worried', html: `${html}<p class="muted">Try again, ask for a hint, or see the solution.</p>` });
    tone('bad');
    setMood('worried', 'Try again');
    await sleep(1100);
    if (gen !== S.gen) return;
    S.chess.undo();
    T.last = prevLast;
    T.badge = null;
    S.phase = 'user';
    trainRender([{ from: move.to, to: move.from }]);
  }
  trainActions();
  updateTools();
  renderPlayers();
}

function showSolution() {
  if (S.mode !== 'train' || T.done || S.phase !== 'user') return;
  const p = T.puzzle;
  markOnce(false);
  T.done = true;
  S.phase = 'over';
  board.setMarks([]);
  const mv = uciToObj(p.best);
  const d = describe(p.fen, mv, 'you', {}, p.pv?.slice(1)).text;
  const move = safeMove(S.chess, mv);
  if (move) {
    T.last = { from: move.from, to: move.to };
    T.badge = { sq: move.to, cls: 'best' };
    moveSound(move);
  }
  pushFeed({ kind: 'note', mood: 'neutral', html: `<p>The better move was <b>${esc(p.bestSan || p.best)}</b>${d ? `: ${d}` : ''}.</p><p class="muted">${formatLine(p.fen, p.pv, 6)}</p><p class="muted">This one comes back soon, so you can try it again.</p>` });
  setMood('neutral', 'Solution shown');
  trainRender(move ? animFor(move) : []);
  trainActions();
  updateTools();
}

// ================================================================ dialogs
// Choices made in the setup only count once you press Start; cancelling leaves the settings alone.
let draft = {};

function openSetup() {
  draft = { rating: settings.rating, color: settings.color, depth: settings.depth };
  const slider = $('r-slider');
  const sync = () => {
    const r = Number(slider.value);
    draft.rating = r;
    $('r-value').textContent = ratingLabel(r);
    $('r-tier').textContent = tierName(r);
    slider.style.setProperty('--pct', `${((r - RATING_MIN) / (RATING_MAX - RATING_MIN)) * 100}%`);
    $('setup-face').innerHTML = faceSVG(r < 900 ? 'happy' : r < 2000 ? 'neutral' : r < 2900 ? 'think' : 'smug');
    document.querySelectorAll('#r-presets .chip').forEach((c) => c.classList.toggle('sel', Number(c.dataset.v) === r));
  };
  slider.value = settings.rating;
  slider.oninput = sync;
  $('r-presets').querySelectorAll('.chip').forEach((c) => (c.onclick = () => { slider.value = c.dataset.v; sync(); }));
  sync();
  segment('color-seg', 'color', String, null, draft);
  segment('depth-seg', 'depth', Number, null, draft);
  $('opt-pause').checked = settings.pause;
  $('opt-threats').checked = settings.threats;
  $('opt-mind').checked = settings.mind || asked.mind;
  const live = parked || S;
  const midGame = live.started && live.phase !== 'over' && live.history.some((e, i) => e.by === 'user' && i >= live.from);
  $('setup-leave').classList.toggle('hidden', !midGame);
  $('setup-cancel').textContent = midGame ? 'Keep playing' : 'Cancel';
  $('setup-start').textContent = midGame ? 'Drop it, start new' : 'Start game';
  $('setup-cancel').classList.toggle('hidden', !S.started);
  $('setup-progress').classList.toggle('hidden', S.started || !loadHistory().length);
  $('setup').classList.remove('hidden');
}

function segment(id, key, cast = (v) => v, after = null, store = settings) {
  const el = $(id);
  el.querySelectorAll('button').forEach((btn) => {
    btn.classList.toggle('sel', String(store[key]) === btn.dataset.v);
    btn.onclick = () => {
      store[key] = cast(btn.dataset.v);
      el.querySelectorAll('button').forEach((x) => x.classList.toggle('sel', x === btn));
      after?.();
    };
  });
}

function openLook() {
  $('board-themes').innerHTML = BOARD_THEMES.map(([k, name]) => {
    const cells = Array.from({ length: 16 }, (_, i) => `<i style="background:var(${(Math.floor(i / 4) + i) % 2 ? '--sq-d' : '--sq-l'})"></i>`).join('');
    return `<button class="swatch${settings.board === k ? ' sel' : ''}" data-v="${k}"><span class="mini" data-board="${k}">${cells}</span>${name}</button>`;
  }).join('');
  $('piece-sets').innerHTML = PIECE_SETS.map(([k, name]) => `<button class="swatch${settings.pieces === k ? ' sel' : ''}" data-v="${k}"><span class="pp">${pieceImg('w', 'n', k)}${pieceImg('b', 'q', k)}</span>${name}</button>`).join('');
  const bind = (id, key) => $(id).querySelectorAll('.swatch').forEach((b) => (b.onclick = () => {
    settings[key] = b.dataset.v;
    $(id).querySelectorAll('.swatch').forEach((x) => x.classList.toggle('sel', x === b));
    saveSettings();
    applyLook();
  }));
  bind('board-themes', 'board');
  bind('piece-sets', 'pieces');
  segment('theme-seg', 'theme', String, () => { saveSettings(); applyLook(); });
  for (const [id, key] of [['opt-coords', 'coords'], ['opt-dots', 'dots'], ['opt-anim', 'anim'], ['opt-sound', 'sound']]) {
    $(id).checked = settings[key];
    $(id).onchange = () => { settings[key] = $(id).checked; saveSettings(); applyLook(); };
  }
  $('look').classList.remove('hidden');
}

/** Left waiting long enough, Tabiya nods off. Any sign of life is enough to wake up. */
function napping() {
  const NAP = 150_000;
  let timer;
  let asleep = false;
  const wake = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (S.phase !== 'user' || S.mode !== 'game' || S.view !== null) return wake();
      asleep = true;
      setMood('sleepy', 'Zzz. Take your time.');
    }, NAP);
    if (!asleep) return;
    asleep = false;
    if (S.phase === 'user' && S.mode === 'game') setMood('wow', 'I was awake. Your move');
  };
  for (const ev of ['pointermove', 'pointerdown', 'keydown']) addEventListener(ev, wake, { passive: true });
  wake();
}

function setupUI() {
  $('btn-new').onclick = openSetup;
  $('btn-look').onclick = openLook;
  $('look-close').onclick = () => $('look').classList.add('hidden');
  $('setup-cancel').onclick = () => $('setup').classList.add('hidden');
  $('engine-retry').onclick = loadEngines;
  $('setup-start').onclick = async () => {
    // It failed before: no game without it, but this is a good moment to try again.
    if (!engines) {
      const label = $('setup-start').textContent;
      $('setup-start').textContent = 'Loading Stockfish…';
      const ok = await loadEngines();
      $('setup-start').textContent = label;
      if (!ok || $('setup').classList.contains('hidden')) return;
    }
    Object.assign(settings, draft);
    settings.pause = $('opt-pause').checked;
    settings.threats = $('opt-threats').checked;
    settings.mind = $('opt-mind').checked;
    saveSettings();
    $('setup').classList.add('hidden');
    startGame();
  };
  for (const id of ['setup', 'look', 'summary', 'progress', 'import']) {
    $(id).addEventListener('click', (e) => {
      if (e.target !== $(id)) return;
      if (id === 'progress') closeProgress();
      else if (id === 'import') { if (!importing && !$('imp-text').value.trim()) closeImport(); }
      else if (id !== 'setup' || S.started) $(id).classList.add('hidden');
    });
  }
  document.querySelectorAll('.tab').forEach((t) => (t.onclick = () => {
    document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('sel', x === t));
    $('feed').classList.toggle('hidden', t.dataset.tab !== 'feed');
    $('sheet').classList.toggle('hidden', t.dataset.tab !== 'sheet');
    renderSheet();
  }));
  $('btn-hint').onclick = () => (S.mode === 'train' ? trainHint() : hint());
  $('btn-ask').onclick = ask;
  speech.voiceButton($('btn-voice'), (on) => { if (on) speech.say(S.history[S.history.length - 1]?.explanation || '<p>Good, now you can hear me.</p>', { fresh: true }); });
  $('setup-import').onclick = () => { $('setup').classList.add('hidden'); openImport(); };
  napping();
  $('nav-review').onclick = (e) => {
    e.preventDefault();
    if (!canLeaveGame()) return;
    $('setup').classList.add('hidden');
    openImport();
  };
  $('btn-progress').onclick = () => { $('setup').classList.add('hidden'); openProgress(); };
  $('setup-progress').onclick = () => { $('setup').classList.add('hidden'); openProgress(); };
  $('btn-undo').onclick = takeback;
  $('btn-flip').onclick = () => { board.setOrientation(other(board.orientation)); refreshBoard(); };
  $('step-first').onclick = () => enterView(-1);
  $('step-back').onclick = () => navStep(-1);
  $('step-next').onclick = () => navStep(1);
  $('step-last').onclick = () => { leaveBranch(); if (S.view !== null) exitView(); };
  $('btn-pgn').onclick = copyPGN;
  $('btn-resign').onclick = () => {
    if (!S.started || ['over', 'idle'].includes(S.phase) || S.mode !== 'game') return;
    const btn = $('btn-resign');
    if (!btn.classList.contains('armed')) {
      btn.classList.add('armed');
      btn.querySelector('span').textContent = 'Sure?';
      toast('Press Resign again to confirm');
      setTimeout(() => { btn.classList.remove('armed'); btn.querySelector('span').textContent = 'Resign'; }, 3000);
      return;
    }
    btn.classList.remove('armed');
    btn.querySelector('span').textContent = 'Resign';
    $('toast').classList.add('hidden');
    {
      S.gen++;
      analyzer.cancelAll();
      botEngine.cancelAll();
      endGame('lose', 'Resignation');
    }
  };
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('import').classList.contains('hidden')) return closeImport();
    if (e.target.tagName === 'INPUT' || document.querySelector('.modal:not(.hidden)')) {
      if (e.key === 'Escape') document.querySelectorAll('.modal').forEach((m) => (S.started || m.id !== 'setup') && m.classList.add('hidden'));
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return; // the browser's own shortcuts
    if (e.key === 'ArrowLeft') navStep(-1);
    else if (e.key === 'ArrowRight') navStep(1);
    else if (e.key.toLowerCase() === 'h') $('btn-hint').click();
    else if (e.key.toLowerCase() === 'f') $('btn-flip').click();
  });
  new ResizeObserver(([e]) => {
    graphWidth = e.contentRect.width || 300;
    drawGraph();
  }).observe($('graph'));
  updateTools();
  renderPlayers();
}

boot();
