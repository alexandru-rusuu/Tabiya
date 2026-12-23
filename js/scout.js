// The scouting page: a name goes in, twenty games come back, and out comes the report an opponent would want.
import { Chess } from '../vendor/chess.js';
import { Board, setPieceSet } from './board.js';
import { Engine } from './engine.js';
import { faceSVG, dress } from './tabiya.js';
import './life.js';
import { uciToObj, uciToSan, safeMove, findKing } from './chesslib.js';
import { CLASS_INFO } from './analysis.js';
import { fetchGames, gamesFromText, SITES } from './accounts.js';
import { gradeGame, report, loadFiles, saveFile, dropFile } from './dossier.js';
import { loadHistory, saveRecord } from './history.js';
import { load as loadCourse } from './course.js';
import { SITE, share } from './games.js';
import { drawPoster } from './poster.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

let prefs = {};
try { prefs = JSON.parse(localStorage.getItem('tabiya.settings.v3') || '{}') || {}; } catch { /* defaults */ }
if (['cburnett', 'merida', 'chessnut', 'fantasy', 'papercut', 'pixel'].includes(prefs.pieces)) setPieceSet(prefs.pieces);
document.documentElement.dataset.board = prefs.board || 'mat';
if (['light', 'dark'].includes(prefs.theme)) document.documentElement.dataset.theme = prefs.theme;
{ const c = loadCourse(); dress(c.done, c.crown); }
$('brand-face').innerHTML = faceSVG('happy', { small: true });
$('ask-face').innerHTML = faceSVG('smug', { wide: true });

let F = null; // the file on the desk: { site, name, recs, me, at }
let R = null; // its report
let job = null; // { stop } while reading
let show = null; // { list, i, title, gen } while the board replays a moment
let site = prefs.scoutSite === 'chesscom' ? 'chesscom' : 'lichess';

const board = new Board($('board'), { canSelect: () => false, targets: () => [], onMove: () => {}, onTap: (sq) => { if (!show && R) openSquare(sq); return true; } });
board.animate = !still && prefs.anim !== false;

// ---------------------------------------------------------------- the engines: a few, never all the cores
let pool = null;
const getPool = () => (pool ||= (async () => {
  const cores = navigator.hardwareConcurrency || 2;
  const n = Math.max(1, Math.min(matchMedia('(pointer: coarse)').matches ? 2 : 4, cores - 2));
  const list = Array.from({ length: n }, () => new Engine('vendor/stockfish/stockfish-19-lite-single.js'));
  await Promise.all(list.map((e) => e.init()));
  return list;
})().catch((e) => { pool = null; throw e; }));
const closePool = async () => { const p = pool; pool = null; for (const e of await p) e.worker.terminate(); };

// ---------------------------------------------------------------- the form
const setSite = (v) => {
  site = v;
  for (const b of $('site').children) { b.classList.toggle('sel', b.dataset.v === v); b.setAttribute('aria-pressed', b.dataset.v === v); }
};
for (const b of $('site').children) b.onclick = () => setSite(b.dataset.v);
setSite(site);

const note = (t) => { $('note').textContent = t; };
$('form').onsubmit = async (e) => {
  e.preventDefault();
  if (job) return;
  const name = $('name').value.trim();
  if (!name) { $('name').focus(); return note('Whose games?'); }
  try { localStorage.setItem('tabiya.settings.v3', JSON.stringify({ ...prefs, scoutSite: site })); } catch { /* not remembered */ }
  await start(() => fetchGames(site, name), { site, name: name.replace(/^@/, '') });
};
$('open').onclick = () => $('file').click();
$('file').onchange = async () => {
  const f = $('file').files[0];
  $('file').value = '';
  if (!f) return;
  const text = await f.text();
  const typed = $('name').value.trim();
  let name = typed;
  await start(async () => { const g = gamesFromText(text, typed); name = g.name; return g.games; }, { site: 'file', get name() { return name; } });
};

function drawOld() {
  const files = loadFiles();
  $('old').innerHTML = files.length ? `<h2>On my desk</h2>${files.map((f, i) => `<div class="old-row"><button class="link" data-i="${i}"><b>${esc(f.name)}</b></button><span>${f.recs.length} games${SITES[f.site] ? ` from ${SITES[f.site]}` : ''}, read ${new Date(f.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</span><button class="link" data-x="${i}" aria-label="Throw away the file on ${esc(f.name)}">Throw away</button></div>`).join('')}` : '';
  $('old').querySelectorAll('[data-i]').forEach((b) => (b.onclick = () => openFile(files[b.dataset.i])));
  $('old').querySelectorAll('[data-x]').forEach((b) => (b.onclick = () => { const f = files[b.dataset.x]; dropFile(f.site, f.name); drawOld(); }));
}

// ---------------------------------------------------------------- reading
async function start(getGames, who) {
  const my = (job = { stop: false });
  $('go').disabled = true;
  note('Asking for the games…');
  try {
    const [games, engines] = await Promise.all([getGames(), getPool()]);
    if (my.stop) return;
    note('');
    const before = loadFiles().find((f) => f.site === who.site && f.name.toLowerCase() === who.name.toLowerCase());
    const known = new Map((before?.recs || []).map((r) => [r.id, r]));
    // Their own spelling of the name, from the games.
    F = { site: who.site, name: games[0][games[0].color === 'w' ? 'white' : 'black'], me: before?.me ?? null, at: Date.now(), recs: games.filter((g) => known.has(g.id)).map((g) => known.get(g.id)) };
    const todo = games.filter((g) => !known.has(g.id));
    desk(false);
    progress(games.length);
    let next = 0;
    await Promise.all(engines.map(async (eng) => {
      while (next < todo.length && !my.stop) {
        const rec = await gradeGame(todo[next++], eng, () => my.stop);
        if (!rec || my.stop) return;
        F.recs.push(rec);
        progress(games.length);
        // A breath between games, so the page answers to the finger.
        await new Promise((r) => setTimeout(r));
      }
    }));
    if (my.stop) return;
    F.recs.sort((a, b) => b.date - a.date);
    saveFile(F);
    job = null;
    openFile(F);
  } catch (e) {
    if (my.stop) return;
    console.warn(e);
    desk(true);
    note(e.message || 'Something went wrong. Please try again.');
  } finally {
    if (job === my) job = null;
    $('go').disabled = false;
    if (pool && !job) closePool().catch(() => {});
  }
}

const desk = (on) => { $('ask').classList.toggle('hidden', !on); $('report').classList.toggle('hidden', on); if (on) drawOld(); scrollTo(0, 0); };

/** While reading: one tick per game, and the board starts to burn. */
function progress(total) {
  const n = F.recs.length;
  R = report(F.recs);
  $('kicker').textContent = `Game ${Math.min(n + 1, total)} of ${total}`;
  $('title').textContent = `Reading ${F.name}`;
  $('ticks').classList.remove('hidden');
  $('ticks').innerHTML = Array.from({ length: total }, (_, i) => `<i class="${i < n ? 'past' : i === n ? 'cur' : ''}"></i>`).join('');
  $('ticks').setAttribute('aria-valuenow', n);
  $('ticks').setAttribute('aria-valuemax', total);
  $('plan').innerHTML = '';
  $('after').innerHTML = `<p>${n < 3 ? 'I look at every position in every game. The first ones take the longest.' : R.moments.length ? `${R.moments.length} ${R.moments.length === 1 ? 'mistake' : 'mistakes'} so far. The board shows where they hurt.` : 'Clean so far. Hm.'}</p><p><button class="btn" id="stop">Stop</button></p>`;
  $('stop').onclick = () => { job.stop = true; job = null; $('go').disabled = false; closePool().catch(() => {}); desk(true); };
  drawMap();
}

// ---------------------------------------------------------------- the report
function openFile(f) {
  F = f;
  R = report(F.recs);
  show = null;
  desk(false);
  $('ticks').classList.add('hidden');
  $('kicker').textContent = `${F.recs.length} games${SITES[F.site] ? ` on ${SITES[F.site]}` : ''} · ${R.w} won, ${R.d} drawn, ${R.l} lost${R.elo ? ` · rated ${R.elo}` : ''}`;
  $('title').innerHTML = `How to beat ${esc(F.name)}`;
  $('plan').innerHTML = R.findings.length ? R.findings.map((x, i) => `<li><b>${esc(x.title)}</b><p>${esc(x.text)}</p>${x.moments.length ? `<button class="btn" data-i="${i}">Show me${x.moments.length > 1 ? `, ${x.moments.length} positions` : ''}</button>` : ''}${F.me && x.cure ? ` <a class="btn sun" href="learn.html#${x.cure[0]}">${esc(x.cure[1])}</a>` : ''}</li>`).join('')
    : `<li class="none"><b>I found no pattern.</b><p>${R.moments.length ? 'There are mistakes, but no two alike. Look at the board: every marked square opens.' : 'These games are clean. Bring somebody who makes mistakes.'}</p></li>`;
  $('plan').querySelectorAll('button').forEach((b) => (b.onclick = () => { const x = R.findings[b.dataset.i]; openMoments(x.moments, x.title); }));
  drawAfter();
  drawMap();
}

function drawAfter() {
  const o = R.openings.filter((x) => x.n >= 2).slice(0, 8);
  const strength = Math.round(Math.max(400, Math.min(3000, R.elo || 1200)) / 50) * 50;
  $('after').innerHTML = `
    ${F.me === null ? '<div class="focus"><b>Is this you?</b><span>Then I put these mistakes into your practice, and tell you what to do about each point.</span><p class="show-acts"><button class="btn" id="me">Yes, that is me</button><button class="btn" id="rival">No, somebody I will play</button></p></div>' : ''}
    ${F.me === true ? `<div class="focus"><b>${R.moments.length} positions from your own games</b><span>They are in your practice now. Each one comes back until you find the move.</span><a class="btn" href="play.html?train">Practise my mistakes</a></div>` : ''}
    ${F.me === false ? `<div class="focus"><b>Warm up</b><span>I can play at about their strength. The number is my own scale, so take it as a rough guess.</span><a class="btn" href="play.html?rating=${strength}">Play me at ${strength}</a></div>` : ''}
    ${o.length ? `<h2>What they play</h2><table class="ops"><thead><tr><th>Opening</th><th>Games</th><th>Points</th><th>After ten moves</th></tr></thead><tbody>${o.map((x) => `<tr><td><i class="tint ${x.color}" title="${x.color === 'w' ? 'White' : 'Black'}"></i><span class="sr-only">${x.color === 'w' ? 'White' : 'Black'}: </span>${esc(x.name)}</td><td>${x.n}</td><td>${String(x.points).replace(/^0\.5$/, '½').replace('.5', '½')}</td><td>${x.after == null ? '' : `<span class="after ${x.after < 45 ? 'bad' : x.after > 55 ? 'good' : ''}">${x.after < 45 ? 'worse' : x.after > 55 ? 'better' : 'level'}</span>`}</td></tr>`).join('')}</tbody></table>` : ''}
    <p class="show-acts"><button class="btn" id="poster">Share this page as a picture</button><button class="btn" id="fresh">Read somebody else</button></p>
    <p class="fine">Based on ${R.moves} decisions in ${R.games} games, checked by Stockfish on this device. Twenty games show habits, not a whole player.</p>`;
  const who = (me) => () => {
    F.me = me;
    if (me) { const have = new Set(loadHistory().map((g) => g.id)); for (const r of [...F.recs].reverse()) if (!have.has(r.id)) saveRecord(slim(r)); }
    saveFile(F);
    openFile(F);
  };
  if ($('me')) { $('me').onclick = who(true); $('rival').onclick = who(false); }
  $('fresh').onclick = () => { F = R = show = null; $('name').value = ''; desk(true); if (matchMedia('(hover: hover)').matches) $('name').focus(); };
  $('poster').onclick = poster;
}
const slim = ({ clocks, link, elo, speed, ...rec }) => ({ ...rec, mistakes: rec.mistakes.map(({ reply, ...k }) => k) });

async function poster() {
  const blob = await drawPoster({ name: F.name, heat: R.heat, findings: R.findings, games: R.games, face: `assets/tabiya/portrait.webp` });
  const file = new File([blob], `how-to-beat-${F.name}.png`, { type: 'image/png' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], text: `How to beat ${F.name}. Get yours: ${SITE}scout.html` }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast('The picture is in your downloads.');
}
let toastT = 0;
function toast(t) { $('toast').textContent = t; $('toast').classList.remove('hidden'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.add('hidden'), 3500); }

// ---------------------------------------------------------------- the map: where things fall
function drawMap() {
  const top = Math.max(1, ...Object.values(R.heat));
  const fell = {};
  for (const k of R.moments) if (k.piece && R.heat[k.sq]) { (fell[k.sq] ||= {})[k.piece] = (fell[k.sq][k.piece] || 0) + 1; }
  let fen = '';
  for (let r = 8; r >= 1; r--) {
    let gap = 0;
    for (const f of 'abcdefgh') {
      const p = fell[f + r] && Object.entries(fell[f + r]).sort((a, b) => b[1] - a[1])[0][0];
      if (!p) { gap++; continue; }
      fen += `${gap || ''}${p.toUpperCase()}`;
      gap = 0;
    }
    fen += `${gap || ''}${r > 1 ? '/' : ''}`;
  }
  $('board').classList.add('map-on');
  board.setOrientation('w');
  board.setArrows([]);
  board.setBadge(null);
  board.setPosition(`${fen} w - - 0 1`, {});
  heatOn(top);
  const n = R.moments.length;
  $('cap').innerHTML = job ? '' : `<p>${n ? `Every fallen piece is one they gave away. The redder the square, the more it cost. ${R.square ? `Worst: <b>${R.square}</b>. ` : ''}Tap a square to see what happened.` : 'Nothing fell.'}</p>`;
}
function heatOn(top) {
  for (const [sq, div] of Object.entries(board.cells)) div.style.backgroundImage = top && R.heat[sq] ? `linear-gradient(rgba(208, 38, 20, ${(0.4 + 0.56 * (R.heat[sq] / top)).toFixed(2)}) 0 0)` : '';
}
function openSquare(sq) {
  const list = R.moments.filter((k) => k.sq === sq && k.piece);
  if (list.length) openMoments(list, `On ${sq}`);
}

// ---------------------------------------------------------------- one mistake, played out on the board
const wait = (ms) => new Promise((r) => setTimeout(r, still ? Math.min(ms, 400) : ms));
function openMoments(list, title) {
  show = { list, i: 0, title, gen: 0 };
  heatOn(0);
  $('board').classList.remove('map-on');
  playMoment();
  if (matchMedia('(max-width: 860px)').matches) $('board').scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' });
}
async function playMoment() {
  const s = show;
  const gen = ++s.gen;
  const k = s.list[s.i];
  const c = new Chess(k.fen);
  const no = `${Math.floor(k.ply / 2) + 1}${k.ply % 2 ? '…' : '.'}`;
  const info = CLASS_INFO[k.cls];
  const lost = k.how === 'mate' ? 'and it is mate.' : k.piece ? `and the ${NAMES[k.piece]} on ${k.sq} goes.` : 'and the position is gone.';
  const rows = [];
  const text = (state) => {
    $('cap').innerHTML = `<p class="kicker">${esc(s.title)} · ${s.i + 1} of ${s.list.length} · against ${esc(k.game.opponent)}</p>
      <p><span class="pill" style="background:${info.color}">${info.icon}</span> <b>${no} ${esc(k.san)}</b> ${rows.length ? `then ${rows.map(esc).join(' ')}` : ''}${state === 'done' ? `, ${lost}` : ''}</p>
      <p>Better: <b>${esc(k.bestSan)}</b> (green).</p>
      <p class="show-acts"><button class="btn" id="m-back">Back to the map</button>${s.list.length > 1 ? '<button class="btn accent" id="m-next">Next</button>' : ''}<button class="btn" id="m-again">Again</button>${k.game.link ? `<a class="btn" href="${esc(k.game.link)}" target="_blank" rel="noopener noreferrer">The game</a>` : ''}</p>`;
    $('m-back').onclick = () => { s.gen++; show = null; drawMap(); };
    if ($('m-next')) $('m-next').onclick = () => { s.i = (s.i + 1) % s.list.length; playMoment(); };
    $('m-again').onclick = playMoment;
  };
  const best = { from: k.best.slice(0, 2), to: k.best.slice(2, 4), color: 'best' };
  board.setOrientation(k.game.userColor);
  board.setBadge(null);
  board.setArrows([best]);
  board.setPosition(k.fen, { lastMove: k.prev ? { from: k.prev.slice(0, 2), to: k.prev.slice(2, 4) } : null });
  text();
  await wait(1100);
  for (const [n, u] of [k.uci, ...(k.reply || []).slice(0, 6)].entries()) {
    if (show !== s || s.gen !== gen) return;
    const san = uciToSan(c.fen(), u);
    const m = safeMove(c, uciToObj(u));
    if (!m) break;
    if (n) { rows.push(san); board.setArrows([]); }
    board.setPosition(c.fen(), { lastMove: m, checkSq: c.inCheck() ? findKing(c, c.turn()) : null, anim: [{ from: m.from, to: m.to }] });
    board.setBadge(n ? null : { sq: m.to, cls: k.cls });
    text();
    // Stop where the damage is done.
    if (n && (c.isGameOver() || (k.piece && m.to === k.sq && m.captured && m.color !== k.game.userColor))) break;
    await wait(n ? 850 : 1300);
  }
  if (show === s && s.gen === gen) text('done');
}

// ---------------------------------------------------------------- scout.html#lichess/name fills in the form, and leaves the decision to you
drawOld();
{
  const m = /^#(lichess|chesscom)\/([\w-]{2,30})$/.exec(location.hash);
  if (m) { setSite(m[1]); $('name').value = m[2]; note('Ready when you are.'); }
}
