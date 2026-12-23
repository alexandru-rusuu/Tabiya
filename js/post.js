// The page for chess by post. The link is the game: see letters.js.
import { Chess } from '../vendor/chess.js';
import { Board, pieceImg, setPieceSet } from './board.js';
import { Sounds } from './sound.js';
import { faceSVG, dress } from './tabiya.js';
import './life.js';
import { findKing } from './chesslib.js';
import { pack, unpack, newId, read, letterLink, arrive, loadPost, savePost } from './letters.js';
import { load as loadCourse } from './course.js';
import * as fx from './fx.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
let prefs = {};
try { prefs = JSON.parse(localStorage.getItem('tabiya.settings.v3') || '{}') || {}; } catch { /* defaults */ }
if (['cburnett', 'merida', 'chessnut', 'fantasy', 'papercut', 'pixel'].includes(prefs.pieces)) setPieceSet(prefs.pieces);
document.documentElement.dataset.board = prefs.board || 'mat';
{ const c = loadCourse(); dress(c.done, c.crown); }
$('brand-face').innerHTML = faceSVG('happy', { small: true });
$('desk-face').innerHTML = faceSVG('wink', { wide: true });
const sfx = new Sounds();
sfx.enabled = prefs.sound !== false;
fx.setFx(prefs.anim !== false);

let post = loadPost();
let G = null; // the open game: { id, color, moves, up, them, at, sent }; sent: my last card went out
let C = new Chess();
let draft = null; // my move, not sent yet
let card = null; // the card that brought us here

const over = () => G.up || C.isGameOver();
const board = new Board($('board'), {
  canSelect: (sq) => !!G && !draft && !over() && C.turn() === G.color && C.get(sq)?.color === G.color,
  targets: (sq) => [...new Set(C.moves({ square: sq, verbose: true }).map((m) => m.to))],
  onMove: async (from, to, { dragged }) => {
    const opts = C.moves({ square: from, verbose: true }).filter((m) => m.to === to);
    if (!opts.length) return;
    const m = C.move({ from, to, promotion: opts[0].promotion ? await promote() : undefined });
    draft = m;
    sfx.move(m);
    draw(dragged ? false : steps(m));
  },
});
board.animate = prefs.anim !== false && !matchMedia('(prefers-reduced-motion: reduce)').matches;

function promote() {
  const box = $('promo');
  box.innerHTML = ['q', 'r', 'b', 'n'].map((t) => `<button data-t="${t}" aria-label="${{ q: 'queen', r: 'rook', b: 'bishop', n: 'knight' }[t]}">${pieceImg(G.color, t)}</button>`).join('');
  box.classList.remove('hidden');
  box.firstChild.focus();
  return new Promise((ok) => box.querySelectorAll('button').forEach((b) => (b.onclick = () => { box.classList.add('hidden'); ok(b.dataset.t); })));
}
const steps = (m) => {
  const r = m.color === 'w' ? 1 : 8;
  return [{ from: m.from, to: m.to }, ...(m.flags.includes('k') ? [{ from: `h${r}`, to: `f${r}` }] : []), ...(m.flags.includes('q') ? [{ from: `a${r}`, to: `d${r}` }] : [])];
};
const place = (m, anim) => board.setPosition(C.fen(), { lastMove: m, checkSq: C.inCheck() ? findKing(C, C.turn()) : null, anim });

// ---------------------------------------------------------------- opening a card, or an old game
function openGame(g, brought = null) {
  G = g;
  card = brought;
  draft = null;
  C = unpack(g.moves) || new Chess();
  $('desk').classList.add('hidden');
  $('card').classList.remove('hidden');
  board.setOrientation(G.color);
  $('from').value = post.name;
  $('write').value = '';
  const h = C.history({ verbose: true });
  const last = h[h.length - 1];
  if (last && last.color !== G.color && !G.up) {
    // Their move arrives in front of you, not before you look.
    const p = C;
    C = new Chess(last.before);
    place(h[h.length - 2], false);
    C = p;
    setTimeout(() => { if (G === g && !draft) { place(last, steps(last)); sfx.move(last); if (C.isCheckmate()) fx.topple(board, findKing(C, C.turn())); } }, 700);
    draw(null);
  } else draw(false);
}

/** anim: null leaves the board alone. */
function draw(anim) {
  const h = C.history({ verbose: true });
  if (anim !== null) place(h[h.length - 1], anim);
  const them = G.them || 'your friend';
  const mine = C.turn() === G.color;
  const done = over();
  const won = G.up ? G.up !== G.color : C.isCheckmate() ? !mine : null;
  $('kicker').textContent = `You have ${G.color === 'w' ? 'White' : 'Black'} · move ${Math.max(1, Math.ceil(h.length / 2))}`;
  const lastSan = h[h.length - 1]?.san;
  $('title').textContent = done && !draft ? (won === null ? 'A draw.' : won ? (G.up ? `${cap(them)} gave up. You win.` : 'Checkmate. You win.') : G.up ? 'You gave up.' : 'Checkmate. This one is lost.')
    : draft ? `${lastSan}${C.isCheckmate() ? ' And that is mate.' : '. Send it?'}` : mine ? (h.length ? `${cap(them)} played ${lastSan}.` : 'You begin.') : `Waiting for ${them}.`;
  const reading = !draft && card && card.msg && mine;
  $('postcard').classList.toggle('hidden', !draft && !reading);
  $('msg').classList.toggle('hidden', !reading);
  $('msg').textContent = reading ? card.msg : '';
  $('write').classList.toggle('hidden', !draft);
  $('from').classList.toggle('hidden', !draft);
  $('to').textContent = draft ? `To ${G.them || 'your friend'}` : '';
  document.querySelector('.addr-side label').textContent = reading ? `From ${G.them || 'your friend'}` : 'From';
  const stampOf = draft || h[h.length - 1];
  $('stamp').innerHTML = stampOf ? pieceImg(stampOf.color, stampOf.promotion || stampOf.piece) : '';
  $('moves').textContent = h.map((m, i) => (i % 2 ? m.san : `${i / 2 + 1}. ${m.san}`)).join(' ');
  const acts = [];
  if (draft) acts.push(['Send the card', send, 'accent big'], ['Another move', () => { C.undo(); draft = null; draw(false); }]);
  else if (done) acts.push(...(G.up === G.color && !G.sent ? [['Tell them', send, 'accent big']] : []), ...(!mine && G.sent && !G.up ? [['Send the card again', send]] : []), ...(h.length > 3 ? [['Go through the game', toReview, G.sent === false ? '' : 'accent big']] : []), ['A new game', () => openGame(fresh(G.color === 'w' ? 'b' : 'w'))]);
  else if (mine && h.length > 1) acts.push(['Give up', giveUp]);
  else if (!mine) acts.push(['Send the card again', send, 'accent big']);
  acts.push(['All my games', home]);
  $('acts').innerHTML = '';
  for (const [t, f, c = ''] of acts) { const b = document.createElement('button'); b.className = `btn ${c}`; b.textContent = t; b.onclick = f; $('acts').append(b); }
  if (!mine && !done && !draft) $('acts').insertAdjacentHTML('beforeend', '<p class="fine">Their answer comes as a new link, wherever you two write to each other. Open it and we go on.</p>');
}
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const fresh = (color) => ({ id: newId(), color, moves: '', up: null, them: '', at: Date.now(), sent: false });
const keep = () => { G.at = Date.now(); post.games[G.id] = { ...G }; if (!savePost(post)) toast('This browser won\'t let me remember games. Keep the links.'); };

let armed = 0;
function giveUp(e) {
  // One tap is an accident, two are a decision.
  if (!armed) { e.target.textContent = 'Really give up?'; armed = setTimeout(() => { armed = 0; if (e.target.isConnected) e.target.textContent = 'Give up'; }, 3000); return; }
  clearTimeout(armed);
  armed = 0;
  G.up = G.color;
  G.sent = false;
  keep();
  draw(false);
}

async function send() {
  const from = $('from').value.trim();
  if (draft) {
    post.name = from;
    G.moves = pack(C.history({ verbose: true }));
    G.msg = $('write').value;
  }
  const url = letterLink({ id: G.id, moves: G.moves, up: G.up, from: post.name, msg: G.msg || '' });
  const n = C.history().length;
  const text = G.up ? 'I give up, well played.' : C.isCheckmate() ? 'Checkmate, I think.' : n < 2 ? 'A game of chess by post? Here is the first card:' : `Move ${Math.ceil(n / 2)}, your turn:`;
  let how = '';
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ text, url }); how = 'shared'; } catch (e) { if (e.name === 'AbortError') return; }
  }
  if (!how) { try { await navigator.clipboard.writeText(`${text}\n${url}`); how = 'copied'; } catch { prompt('Copy this link and send it:', url); } }
  if (how === 'copied') toast('Copied. Paste it to your friend.');
  // The address bar must not keep the old card, or a reload would bring it back.
  history.replaceState(null, '', location.pathname);
  draft = null;
  card = null;
  G.sent = true;
  keep();
  draw(false);
}

function toReview() {
  const c = unpack(G.moves);
  const w = G.color === 'w' ? post.name || 'Me' : G.them || 'My friend';
  const b = G.color === 'b' ? post.name || 'Me' : G.them || 'My friend';
  c.setHeader('Event', 'Chess by post');
  c.setHeader('White', w);
  c.setHeader('Black', b);
  if (G.up) c.setHeader('Result', G.up === 'w' ? '0-1' : '1-0');
  try { sessionStorage.setItem('tabiya.bring', JSON.stringify({ pgn: c.pgn(), color: G.color })); } catch { return toast('This browser blocks storage, so I can\'t carry the game over.'); }
  location.href = 'play.html?review';
}

// ---------------------------------------------------------------- the desk: every game that is under way
function home() {
  G = null;
  history.replaceState(null, '', location.pathname);
  $('card').classList.add('hidden');
  $('desk').classList.remove('hidden');
  const list = Object.values(post.games).sort((a, b) => b.at - a.at);
  $('games').innerHTML = list.length ? `<h2>On the way</h2>${list.map((g, i) => {
    const c = unpack(g.moves);
    if (!c) return '';
    const end = g.up || c.isGameOver();
    return `<div class="old-row"><button class="link" data-i="${i}"><b>${esc(g.them || 'Your friend')}</b></button><span>${end ? 'finished' : c.turn() === g.color ? '<mark>your move</mark>' : 'waiting for their card'}, ${c.history().length} moves so far</span><button class="link" data-x="${i}" aria-label="Throw away the game with ${esc(g.them || 'your friend')}">Throw away</button></div>`;
  }).join('')}` : '';
  $('games').querySelectorAll('[data-i]').forEach((b) => (b.onclick = () => openGame(list[b.dataset.i])));
  $('games').querySelectorAll('[data-x]').forEach((b) => (b.onclick = () => {
    if (b.textContent !== 'Sure?') { b.textContent = 'Sure?'; return; }
    delete post.games[list[b.dataset.x].id];
    savePost(post);
    home();
  }));
}
$('start-w').onclick = () => openGame(fresh('w'));
$('start-b').onclick = async () => {
  // An empty card: the friend opens it and has White.
  G = { ...fresh('b'), sent: true };
  C = new Chess();
  card = null;
  draft = null;
  openGame(G);
  await send();
};

let toastT = 0;
function toast(t) { $('toast').textContent = t; $('toast').classList.remove('hidden'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.add('hidden'), 4000); }

function arriveHere() {
  if (location.hash.length < 2) return home();
  const x = read(location.hash);
  if (!x) { home(); return toast('That link is damaged. Ask your friend to send it again.'); }
  post = loadPost();
  const mine = post.games[x.id];
  const what = arrive(x, mine);
  if (what === 'odd') { openGame(mine); return toast('That card belongs to another version of this game. I kept yours.'); }
  if (what === 'old') { openGame(mine, x.moves === mine.moves ? x : null); return; }
  const g = what === 'new' ? { ...fresh(x.up ? (x.up === 'w' ? 'b' : 'w') : x.chess.turn()), id: x.id } : mine;
  Object.assign(g, { moves: x.moves, up: x.up, them: x.from || g.them, sent: false });
  G = g;
  C = x.chess;
  keep();
  openGame(g, x);
}
addEventListener('hashchange', arriveHere);
arriveHere();
