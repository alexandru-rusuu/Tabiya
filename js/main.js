// Tabiya — fluxul jocului: tu muți, Stockfish analizează, antrenorul explică și răspunde.
import { Chess } from '../vendor/chess.js';
import { Engine } from './engine.js';
import { Board, parseFen } from './board.js';
import { pieceSVG } from './pieces.js';
import { COACHES, avatarSVG } from './coaches.js';
import {
  CLASS_INFO, CLASS_ORDER, BAD, VAL, classify, detectSacrifice, moverWin, whiteWin, formatScore,
  accuracyFromLoss, uciToObj, moveToUci, other, safeMove,
} from './analysis.js';
import { explainUserMove, explainCoachMove, explainThreat, hintText } from './explain.js';
import { bookLookup } from './openings.js';
import { chooseBotMove } from './bot.js';

const SF_URL = 'vendor/stockfish/stockfish-19-lite-single.js';
const START_FEN = new Chess().fen();
const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const settings = Object.assign(
  { coachId: 'vasile', color: 'w', depth: 14, pause: true, threats: true, sound: true },
  JSON.parse(localStorage.getItem('tabiya.settings') || '{}'),
);
const saveSettings = () => localStorage.setItem('tabiya.settings', JSON.stringify(settings));

const S = {
  chess: new Chess(),
  userColor: 'w',
  coach: COACHES[2],
  history: [],
  gen: 0,
  phase: 'idle', // idle | user | analyzing | decide | bot | over
  cache: new Map(),
  view: null, // index în history când revezi partida (-1 = poziția inițială)
  hint: 0,
  arrows: [],
  evalScore: { cp: 20 },
  liveBubble: null,
  liveActions: [],
  started: false,
};

let analyzer;
let botEngine;
let board;

// ---------------------------------------------------------------- pornire
async function boot() {
  board = new Board($('board'), { canSelect, targets, onMove: onBoardMove });
  board.setPosition(START_FEN);
  setupUI();
  try {
    analyzer = new Engine(SF_URL);
    botEngine = new Engine(SF_URL);
    await Promise.all([analyzer.init(), botEngine.init()]);
  } catch (e) {
    console.error(e);
    $('loading').querySelector('.spinner').classList.add('hidden');
    $('loading-text').innerHTML = 'Nu am putut porni Stockfish.<br>Deschide aplicația prin serverul local: rulează <b>start.bat</b> (sau <code>npm start</code>) și intră pe <b>http://localhost:8080</b>.';
    return;
  }
  $('loading').classList.add('hidden');
  openSetup();
}

// ---------------------------------------------------------------- tabla
function canSelect(sq) {
  if (S.phase !== 'user' || S.view !== null) return false;
  const p = S.chess.get(sq);
  return !!p && p.color === S.userColor;
}

function targets(sq) {
  return [...new Set(S.chess.moves({ square: sq, verbose: true }).map((m) => m.to))];
}

async function onBoardMove(from, to) {
  const moves = S.chess.moves({ square: from, verbose: true }).filter((m) => m.to === to);
  if (!moves.length) return;
  let promotion;
  if (moves.some((m) => m.promotion)) {
    promotion = await choosePromotion(S.userColor);
    if (!promotion) {
      refreshBoard();
      return;
    }
  }
  userMove({ from, to, promotion });
}

function choosePromotion(color) {
  return new Promise((resolve) => {
    const el = $('promo');
    el.innerHTML = '';
    for (const t of ['q', 'r', 'b', 'n']) {
      const btn = document.createElement('button');
      btn.innerHTML = pieceSVG(color, t);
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

function kingSquare(chess, color) {
  for (const row of chess.board()) for (const p of row) if (p && p.type === 'k' && p.color === color) return p.square;
  return null;
}

function refreshBoard() {
  let fen;
  let entry;
  if (S.view === null) {
    fen = S.chess.fen();
    entry = S.history[S.history.length - 1];
  } else if (S.view === -1) {
    fen = START_FEN;
    entry = null;
  } else {
    entry = S.history[S.view];
    fen = entry.fenAfter;
  }
  const tmp = new Chess(fen);
  board.setPosition(fen, {
    lastMove: entry ? { from: entry.from, to: entry.to } : null,
    checkSq: tmp.inCheck() ? kingSquare(tmp, tmp.turn()) : null,
  });
  if (entry && (entry.cls || entry.pending)) board.setBadge({ sq: entry.to, cls: entry.cls || 'good', pending: !!entry.pending });
  else board.setBadge(null);

  if (S.view === null) board.setArrows(S.arrows);
  else board.setArrows(entry && entry.by === 'user' && BAD.has(entry.cls) ? bestArrows(entry) : []);
  if (S.view !== null) board.setMarks([]);

  renderPlayers(fen);
  renderMoves();
  renderEval(S.view === null ? S.evalScore : entry?.evalAfter || { cp: 20 });
}

function bestArrows(entry) {
  const arrows = [];
  const best = entry.pre?.lines[0]?.move;
  if (best) arrows.push({ from: best.slice(0, 2), to: best.slice(2, 4), color: 'best' });
  const ref = entry.postLine?.move;
  if (ref) arrows.push({ from: ref.slice(0, 2), to: ref.slice(2, 4), color: 'threat' });
  return arrows;
}

// ---------------------------------------------------------------- jucători, evaluare, mutări
const START_COUNT = { p: 8, n: 2, b: 2, r: 2, q: 1 };

function capturedBy(fen, color) {
  // piesele adversarului care lipsesc de pe tablă = capturate de `color`
  const opp = other(color);
  const count = { p: 0, n: 0, b: 0, r: 0, q: 0 };
  for (const p of Object.values(parseFen(fen))) if (p.color === opp && p.type !== 'k') count[p.type]++;
  const out = [];
  for (const t of ['q', 'r', 'b', 'n', 'p']) for (let i = 0; i < Math.max(0, START_COUNT[t] - count[t]); i++) out.push(t);
  return out;
}

function materialSum(fen, color) {
  return Object.values(parseFen(fen)).filter((p) => p.color === color).reduce((s, p) => s + VAL[p.type], 0);
}

function renderPlayers(fen) {
  const turn = fen.split(' ')[1];
  const bottom = board.orientation;
  for (const [id, color] of [['player-bottom', bottom], ['player-top', other(bottom)]]) {
    const isUser = color === S.userColor;
    const caps = capturedBy(fen, color);
    const adv = materialSum(fen, color) - materialSum(fen, other(color));
    const avatar = isUser
      ? `<div class="avatar" style="background:#3d434a;display:flex;align-items:center;justify-content:center;font-size:20px">🙂</div>`
      : `<div class="avatar">${avatarSVG(S.coach.avatar)}</div>`;
    const name = isUser ? 'Tu' : `${S.coach.name}<span class="prating">(${ratingText(S.coach)})</span>`;
    $(id).className = `player${turn === color && S.phase !== 'over' ? ' to-move' : ''}`;
    $(id).innerHTML = `${avatar}<div><div class="pname">${name}</div>
      <div class="captured">${caps.map((t) => pieceSVG(other(color), t)).join('')}${adv > 0 ? `<span class="adv">+${adv}</span>` : ''}</div></div>
      <span class="clock-dot"></span>`;
  }
}

const ratingText = (c) => (c.rating >= 3000 ? '3000+' : String(c.rating));

function renderEval(score) {
  const bar = $('evalbar');
  const w = whiteWin(score);
  const flipped = board.orientation === 'b';
  bar.classList.toggle('flipped', flipped);
  $('evalbar-fill').style.height = `${w}%`;
  const txt = $('evalbar-text');
  txt.textContent = formatScore(score).replace('+', '').replace('-', '');
  // textul stă pe partea celui care e mai bine
  const whiteBetter = w >= 50;
  txt.classList.toggle('top', whiteBetter === flipped);
  txt.style.color = whiteBetter ? '#333' : '#ddd';
}

function renderMoves() {
  const el = $('moves');
  if (!S.history.length) {
    el.innerHTML = '<div class="empty">Încă nu s-a mutat nimic.</div>';
    return;
  }
  const active = S.view === null ? S.history.length - 1 : S.view;
  let html = '';
  for (let i = 0; i < S.history.length; i += 2) {
    html += `<div class="no">${i / 2 + 1}.</div>`;
    for (const j of [i, i + 1]) {
      const e = S.history[j];
      if (!e) {
        html += '<div></div>';
        continue;
      }
      const info = e.cls ? CLASS_INFO[e.cls] : null;
      const icon = e.pending ? '<span class="ci" style="background:#777">…</span>' : info ? `<span class="ci" style="background:${info.color}" title="${info.label}">${info.icon}</span>` : '';
      html += `<div class="mv${j === active ? ' active' : ''}" data-i="${j}">${icon}<span>${e.san}</span></div>`;
    }
  }
  el.innerHTML = html;
  el.querySelectorAll('.mv').forEach((d) => (d.onclick = () => enterView(Number(d.dataset.i))));
  const act = el.querySelector('.mv.active');
  if (act && S.view === null) act.scrollIntoView({ block: 'nearest' });
}

// ---------------------------------------------------------------- balonul antrenorului
function bubbleHead(entry, color) {
  if (!entry?.cls) return null;
  return { cls: entry.cls, ev: entry.evalAfter ? formatScore(entry.evalAfter, color) : '' };
}

function setBubble(b, live = true) {
  if (live) S.liveBubble = b;
  if (live && S.view !== null) return;
  const head = $('bubble-head');
  if (b.head) {
    const info = CLASS_INFO[b.head.cls];
    head.innerHTML = `<span class="ico" style="background:${info.color}">${info.icon}</span><span style="color:${info.color}">${info.label}</span><span class="ev">${b.head.ev || ''}</span>`;
    head.classList.remove('hidden');
  } else head.classList.add('hidden');
  $('bubble-body').innerHTML = b.body;
}

function setActions(list, live = true) {
  if (live) S.liveActions = list;
  if (live && S.view !== null) return;
  const el = $('actions');
  el.innerHTML = '';
  for (const a of list) {
    const btn = document.createElement('button');
    btn.className = `btn ${a.cls || ''}`;
    btn.textContent = a.label;
    btn.onclick = a.on;
    el.appendChild(btn);
  }
}

function setThinking(on) {
  $('thinking').classList.toggle('hidden', !on);
}

function showEntryBubble(entry, live = true) {
  setBubble({ head: entry.by === 'user' ? bubbleHead(entry, S.userColor) : null, body: entry.explanation || '' }, live);
}

function renderCoach() {
  $('coach-avatar').innerHTML = avatarSVG(S.coach.avatar);
  $('coach-name').textContent = `${S.coach.name} (${ratingText(S.coach)})`;
  $('coach-title').textContent = S.coach.title;
}

function updateButtons() {
  const userMoves = S.history.some((e) => e.by === 'user');
  $('btn-hint').disabled = !(S.phase === 'user' && S.view === null);
  $('btn-undo').disabled = !(userMoves && ['user', 'decide', 'over'].includes(S.phase));
  $('btn-resign').disabled = !S.started || S.phase === 'over' || S.phase === 'idle';
  $('nav-live').classList.toggle('hidden', S.view === null);
}

// ---------------------------------------------------------------- sunet
let actx;
function sound(move) {
  if (!settings.sound) return;
  try {
    actx = actx || new AudioContext();
    const o = actx.createOscillator();
    const g = actx.createGain();
    o.type = 'triangle';
    o.frequency.value = move.captured ? 300 : 520;
    g.gain.setValueAtTime(0.12, actx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + 0.12);
    o.connect(g).connect(actx.destination);
    o.start();
    o.stop(actx.currentTime + 0.13);
  } catch {
    /* fără sunet */
  }
}

// ---------------------------------------------------------------- partida
function startGame() {
  S.gen++;
  analyzer.cancelAll();
  botEngine.cancelAll();
  S.coach = COACHES.find((c) => c.id === settings.coachId) || COACHES[2];
  S.userColor = settings.color === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : settings.color;
  S.chess = new Chess();
  S.history = [];
  S.cache.clear();
  S.view = null;
  S.arrows = [];
  S.evalScore = { cp: 20 };
  S.started = true;
  S.phase = 'idle';
  board.setOrientation(S.userColor);
  board.setMarks([]);
  renderCoach();
  setBubble({ body: `<p>${S.coach.intro}</p><p class="muted">Joci cu ${S.userColor === 'w' ? 'albele' : 'negrele'}. După fiecare mutare îți spun cât de bună a fost și de ce.</p>` });
  setActions([]);
  refreshBoard();
  if (S.userColor === 'b') botTurn();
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
  setThinking(false);
  updateButtons();
  refreshBoard();
  preAnalysis(S.chess.fen());
}

async function userMove(mv) {
  const gen = S.gen;
  const fenBefore = S.chess.fen();
  const legalCount = S.chess.moves().length;
  const move = safeMove(S.chess, mv);
  if (!move) return;
  S.phase = 'analyzing';
  S.arrows = [];
  board.setMarks([]);
  const entry = {
    by: 'user', color: move.color, san: move.san, uci: moveToUci(move), from: move.from, to: move.to,
    fenBefore, fenAfter: S.chess.fen(), move, pending: true,
  };
  S.history.push(entry);
  sound(move);
  refreshBoard();
  updateButtons();
  setBubble({ body: '<p class="muted">Mă uit la mutarea ta…</p>' });
  setActions([]);
  setThinking(true);

  const pre = await preAnalysis(fenBefore);
  if (gen !== S.gen) return;

  let postScore;
  let postLine = null;
  if (S.chess.isCheckmate()) postScore = { mate: move.color === 'w' ? 1 : -1 };
  else if (S.chess.isDraw()) postScore = { cp: 0 };
  else {
    const post = await analyzer.analyze(entry.fenAfter, { depth: settings.depth, multipv: 1, movetime: 8000 });
    if (gen !== S.gen) return;
    postLine = post?.lines[0] || null;
    postScore = postLine ? postLine.score : pre?.lines[0]?.score || { cp: 0 };
  }

  const idx = S.history.length - 1;
  const lastMove = idx >= 1 ? S.history[idx - 1].move : null;
  if (pre && pre.lines.length) {
    const bookName = bookLookup(S.history.map((h) => h.san));
    const prevUser = idx >= 2 ? S.history[idx - 2] : null;
    const prevWin = prevUser?.evalAfter ? moverWin(move.color, prevUser.evalAfter) : null;
    const isRecapture = !!(lastMove && lastMove.captured && move.captured && lastMove.to === move.to);
    const sacrifice = detectSacrifice(fenBefore, mv, postLine);
    const r = classify({ color: move.color, uci: entry.uci, pre, postScore, isBook: !!bookName, sacrifice, prevWin, legalCount, isRecapture });
    classifyCoachMove(idx - 1, pre);
    Object.assign(entry, { cls: r.cls, loss: r.loss, pre, postLine, evalAfter: postScore });
    entry.explanation = explainUserMove({
      cls: r.cls, move, fenBefore, fenAfter: entry.fenAfter, pre, postLine, postScore, color: move.color,
      lastMove, bookName, coach: S.coach, second: pre.lines[1],
    });
  } else {
    Object.assign(entry, { cls: null, pre, postLine, evalAfter: postScore, explanation: `<p>Ai jucat <b>${move.san}</b>.</p>` });
  }
  entry.pending = false;
  S.evalScore = postScore;
  setThinking(false);
  if (S.view !== null) S.view = null;
  showEntryBubble(entry);
  refreshBoard();
  if (gameOverCheck()) return;

  if (BAD.has(entry.cls) && settings.pause) {
    S.phase = 'decide';
    updateButtons();
    setActions([
      { label: '↺ Reîncearcă', cls: 'retry', on: retry },
      { label: 'Arată cea mai bună', on: () => toggleBest(entry) },
      { label: 'Continuă ▶', cls: 'primary', on: () => { S.arrows = []; setActions([]); botTurn(); } },
    ]);
  } else {
    await sleep(450);
    if (gen !== S.gen) return;
    botTurn();
  }
}

/** Clasifică mutarea antrenorului abia după ce jucătorul a mutat (ca să nu-i dăm de gol greșelile). */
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

function retry() {
  if (S.phase !== 'decide') return;
  const e = S.history.pop();
  S.chess.undo();
  S.arrows = [];
  S.evalScore = e.pre?.lines[0]?.score || S.evalScore;
  setActions([]);
  setBubble({ body: `<p>Bine, mai încearcă! ${e.san} nu era cea mai bună.</p><p class="muted">Întreabă-te: ce amenință adversarul? Ce piese sunt neapărate? Există un șah, o captură sau un atac?</p>` });
  userTurn();
}

async function botTurn() {
  if (gameOverCheck()) return;
  const gen = S.gen;
  S.phase = 'bot';
  S.view = null;
  updateButtons();
  setThinking(true);
  const fen = S.chess.fen();
  const t0 = performance.now();
  const p = S.coach.bot;
  const res = await botEngine.analyze(fen, { depth: p.depth, multipv: p.multipv, movetime: 6000 });
  if (gen !== S.gen) return;
  const uci = chooseBotMove(res, fen, p);
  const wait = 450 + Math.random() * 700 - (performance.now() - t0);
  if (wait > 0) await sleep(wait);
  if (gen !== S.gen || !uci) return;

  const lastMove = S.history[S.history.length - 1]?.move || null;
  const move = safeMove(S.chess, uciToObj(uci));
  if (!move) {
    console.error('Mutare invalidă de la bot', uci);
    return;
  }
  const entry = {
    by: 'coach', color: move.color, san: move.san, uci, from: move.from, to: move.to,
    fenBefore: fen, fenAfter: S.chess.fen(), move,
  };
  const prevEntry = S.history[S.history.length - 1];
  S.history.push(entry);
  entry.explanation = explainCoachMove({ fenBefore: fen, move, lastMove, bookName: bookLookup(S.history.map((h) => h.san)) });
  sound(move);
  S.arrows = [];
  setThinking(false);
  // Păstrăm în balon și feedback-ul pentru mutarea ta, apoi răspunsul meu.
  const userPart = prevEntry?.by === 'user' && prevEntry.explanation ? `${prevEntry.explanation}<div class="sep"></div>` : '';
  const head = prevEntry?.by === 'user' ? bubbleHead(prevEntry, S.userColor) : null;
  setBubble({ head, body: userPart + entry.explanation });
  setActions([]);
  refreshBoard();
  if (gameOverCheck()) return;

  // Amenințarea: ce aș juca dacă aș muta din nou? (pornită înaintea analizei pentru jucător)
  let threatP = null;
  let flipped = null;
  if (settings.threats && !S.chess.inCheck()) {
    const parts = entry.fenAfter.split(' ');
    parts[1] = other(parts[1]);
    parts[3] = '-';
    flipped = parts.join(' ');
    threatP = analyzer.analyze(flipped, { depth: 10, multipv: 1, movetime: 2000 });
  }
  userTurn();
  if (threatP) {
    const t = await threatP;
    if (gen !== S.gen || !t?.lines[0]) return;
    const txt = explainThreat(flipped, t.lines[0], move.color);
    if (!txt) return;
    entry.explanation += txt;
    if (S.history[S.history.length - 1] === entry && S.phase === 'user') setBubble({ head, body: userPart + entry.explanation });
  }
}

function gameOverCheck() {
  const c = S.chess;
  if (!c.isGameOver()) return false;
  let result;
  let reason;
  if (c.isCheckmate()) {
    result = c.turn() === S.userColor ? 'lose' : 'win';
    reason = 'Șah mat';
  } else {
    result = 'draw';
    if (c.isStalemate()) reason = 'Pat';
    else if (c.isThreefoldRepetition()) reason = 'Repetarea poziției';
    else if (c.isInsufficientMaterial()) reason = 'Material insuficient';
    else reason = 'Regula celor 50 de mutări';
  }
  endGame(result, reason);
  return true;
}

function endGame(result, reason) {
  if (S.phase === 'over') return;
  S.phase = 'over';
  setThinking(false);
  updateButtons();
  refreshBoard();
  const msg = result === 'win' ? S.coach.lose : result === 'lose' ? S.coach.win : S.coach.draw;
  const cur = S.liveBubble?.body || '';
  setBubble({ head: S.liveBubble?.head || null, body: `${cur}<p><b>${reason}.</b> ${msg}</p>` });
  setActions([
    { label: 'Rezumat', on: () => showSummary(result, reason, msg) },
    { label: 'Joc nou', cls: 'primary', on: openSetup },
  ]);
  setTimeout(() => showSummary(result, reason, msg), 700);
}

function stats(by) {
  const list = S.history.filter((e) => e.by === by && e.cls);
  const counts = {};
  for (const e of list) counts[e.cls] = (counts[e.cls] || 0) + 1;
  const withLoss = list.map((e) => (e.cls === 'book' ? 0 : e.loss)).filter((l) => typeof l === 'number');
  const acc = withLoss.length ? withLoss.reduce((s, l) => s + accuracyFromLoss(l), 0) / withLoss.length : null;
  return { counts, acc };
}

function showSummary(result, reason, msg) {
  const you = stats('user');
  const coach = stats('coach');
  const title = result === 'win' ? '🏆 Ai câștigat!' : result === 'lose' ? 'Ai pierdut' : '½ Remiză';
  const rows = CLASS_ORDER.map((k) => {
    const info = CLASS_INFO[k];
    return `<tr><td><span class="ci" style="display:inline-flex;width:20px;height:20px;border-radius:50%;background:${info.color};color:#fff;font-size:10px;font-weight:800;align-items:center;justify-content:center;margin-right:8px">${info.icon}</span>${info.label}</td>
      <td class="n">${you.counts[k] || 0}</td><td class="n">${coach.counts[k] || 0}</td></tr>`;
  }).join('');
  const fmtAcc = (a) => (a === null ? '–' : `${a.toFixed(1)}%`);
  $('summary-box').innerHTML = `
    <p class="summary-result">${title}</p>
    <div class="muted" style="color:var(--muted)">${reason} · ${S.coach.name} (${ratingText(S.coach)})</div>
    <div class="summary-coach"><div class="avatar">${avatarSVG(S.coach.avatar)}</div><div class="bubble">${msg}</div></div>
    <div class="acc-row">
      <div class="acc"><div class="v">${fmtAcc(you.acc)}</div><div class="l">Precizia ta</div></div>
      <div class="acc"><div class="v">${fmtAcc(coach.acc)}</div><div class="l">Precizia lui ${S.coach.name}</div></div>
    </div>
    <table class="cls-table"><tr><td></td><td class="n">Tu</td><td class="n">${S.coach.name}</td></tr>${rows}</table>
    <div class="modal-actions">
      <button class="btn" id="sum-review">Revezi partida</button>
      <button class="btn" id="sum-rematch">Revanșă</button>
      <button class="btn primary" id="sum-new">Joc nou</button>
    </div>`;
  $('summary').classList.remove('hidden');
  $('sum-review').onclick = () => $('summary').classList.add('hidden');
  $('sum-rematch').onclick = () => {
    $('summary').classList.add('hidden');
    startGame();
  };
  $('sum-new').onclick = () => {
    $('summary').classList.add('hidden');
    openSetup();
  };
}

// ---------------------------------------------------------------- acțiuni
function takeback() {
  if (S.phase === 'decide') return retry();
  if (!['user', 'over'].includes(S.phase)) return;
  if (!S.history.some((e) => e.by === 'user')) return;
  S.gen++;
  analyzer.cancelAll();
  S.cache.clear();
  $('summary').classList.add('hidden');
  while (S.history.length) {
    const e = S.history.pop();
    S.chess.undo();
    if (e.by === 'user') break;
  }
  S.view = null;
  S.arrows = [];
  const last = [...S.history].reverse().find((e) => e.evalAfter);
  S.evalScore = last?.evalAfter || { cp: 20 };
  setActions([]);
  setBubble({ body: '<p>Am luat mutarea înapoi. E rândul tău — gândește-te bine!</p>' });
  userTurn();
}

async function hint() {
  if (S.phase !== 'user' || S.view !== null) return;
  const gen = S.gen;
  const fen = S.chess.fen();
  setThinking(true);
  const pre = await preAnalysis(fen);
  setThinking(false);
  if (gen !== S.gen || S.chess.fen() !== fen || !pre?.lines.length) return;
  S.hint = Math.min(2, S.hint + 1);
  const line = pre.lines[0];
  if (S.hint === 1) {
    board.setMarks([line.move.slice(0, 2)]);
  } else {
    board.setMarks([]);
    S.arrows = [{ from: line.move.slice(0, 2), to: line.move.slice(2, 4), color: 'hint' }];
    board.setArrows(S.arrows);
  }
  setBubble({ body: hintText(fen, line, S.hint, S.history[S.history.length - 1]?.move) + (S.hint === 1 ? '<p class="muted">Apasă din nou pe Indiciu ca să vezi mutarea.</p>' : '') });
}

function enterView(i) {
  if (!S.history.length) return;
  if (i >= S.history.length - 1) return exitView();
  S.view = Math.max(-1, i);
  const e = S.view >= 0 ? S.history[S.view] : null;
  if (e) {
    showEntryBubble(e, false);
    if (e.by === 'coach' && e.cls) {
      const info = CLASS_INFO[e.cls];
      $('bubble-body').innerHTML = `<p class="muted">Mutarea mea a fost: <b style="color:${info.color}">${info.label}</b>.</p>${e.explanation}`;
    }
  } else setBubble({ body: '<p class="muted">Poziția inițială.</p>' }, false);
  setActions([], false);
  updateButtons();
  refreshBoard();
}

function exitView() {
  S.view = null;
  if (S.liveBubble) setBubble(S.liveBubble);
  setActions(S.liveActions);
  updateButtons();
  refreshBoard();
}

function navStep(d) {
  const cur = S.view === null ? S.history.length - 1 : S.view;
  const next = cur + d;
  if (next < -1) return;
  if (next >= S.history.length - 1) exitView();
  else enterView(next);
}

// ---------------------------------------------------------------- setări
function openSetup() {
  const grid = $('coach-grid');
  grid.innerHTML = '';
  for (const c of COACHES) {
    const b = document.createElement('button');
    b.className = `coach-opt${c.id === settings.coachId ? ' sel' : ''}`;
    b.innerHTML = `<div class="avatar">${avatarSVG(c.avatar)}</div><div><b>${c.name}</b><span class="r">${ratingText(c)}</span><div class="t">${c.title}</div></div>`;
    b.onclick = () => {
      settings.coachId = c.id;
      grid.querySelectorAll('.coach-opt').forEach((x) => x.classList.remove('sel'));
      b.classList.add('sel');
    };
    b.ondblclick = () => $('setup-start').click();
    grid.appendChild(b);
  }
  const seg = (id, key, cast = (v) => v) => {
    const el = $(id);
    el.querySelectorAll('button').forEach((btn) => {
      btn.classList.toggle('sel', String(settings[key]) === btn.dataset.v);
      btn.onclick = () => {
        settings[key] = cast(btn.dataset.v);
        el.querySelectorAll('button').forEach((x) => x.classList.toggle('sel', x === btn));
      };
    });
  };
  seg('color-seg', 'color');
  seg('depth-seg', 'depth', Number);
  $('opt-pause').checked = settings.pause;
  $('opt-threats').checked = settings.threats;
  $('opt-sound').checked = settings.sound;
  $('setup-cancel').classList.toggle('hidden', !S.started);
  $('setup').classList.remove('hidden');
}

function setupUI() {
  $('btn-new').onclick = openSetup;
  $('setup-cancel').onclick = () => $('setup').classList.add('hidden');
  $('setup-start').onclick = () => {
    settings.pause = $('opt-pause').checked;
    settings.threats = $('opt-threats').checked;
    settings.sound = $('opt-sound').checked;
    saveSettings();
    $('setup').classList.add('hidden');
    startGame();
  };
  $('btn-hint').onclick = hint;
  $('btn-undo').onclick = takeback;
  $('btn-flip').onclick = () => {
    board.setOrientation(other(board.orientation));
    refreshBoard();
  };
  $('btn-resign').onclick = () => {
    if (S.phase === 'over' || !S.started) return;
    if (confirm('Sigur abandonezi partida?')) {
      S.gen++;
      analyzer.cancelAll();
      botEngine.cancelAll();
      endGame('lose', 'Abandon');
    }
  };
  $('nav-prev').onclick = () => navStep(-1);
  $('nav-next').onclick = () => navStep(1);
  $('nav-live').onclick = exitView;
  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || !$('setup').classList.contains('hidden')) return;
    if (e.key === 'ArrowLeft') navStep(-1);
    else if (e.key === 'ArrowRight') navStep(1);
    else if (e.key === 'h' || e.key === 'H') hint();
    else if (e.key === 'f' || e.key === 'F') $('btn-flip').click();
  });
  updateButtons();
  renderMoves();
}

boot();
