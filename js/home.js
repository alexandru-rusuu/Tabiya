// The front page: the course drawn as one chess board that fills up as you learn.
import { faceSVG, dress } from './tabiya.js';
import './life.js';
import { LESSONS, RANKS } from './lessons.js';
import { load, update, nextLesson, today, backup, restore } from './course.js';

const $ = (id) => document.getElementById(id);
// One piece per lesson, a1 to h1, then a2 to h2 and so on. Lower case is black.
const PIECES = 'PRBQKNPk' + 'QkRPqQrK' + 'nRPqQRbP' + 'RQRrNBQQ' + 'NPBRBNBr' + 'PNKQBPpB' + 'PKKkRrRP' + 'NRBPRQRQ';
const img = (l) => { const p = PIECES[l.i]; return `assets/pieces/cburnett/${p === p.toUpperCase() ? 'w' : 'b'}${p.toUpperCase()}.svg`; };

let state = load();

const tiles = new Map();
function drawBoard() {
  const box = $('course');
  box.innerHTML = '';
  const here = nextLesson(state);
  for (let r = 7; r >= 0; r--) {
    for (let f = 0; f < 8; f++) {
      const l = LESSONS[r * 8 + f];
      const a = document.createElement('a');
      a.href = `learn.html#${l.sq}`;
      a.className = `t ${(r + f) % 2 ? 'l' : 'd'}${state.done[l.sq] ? ' done' : ''}${l === here ? ' here' : ''}`;
      a.setAttribute('aria-label', `${l.sq}: ${l.title}${state.done[l.sq] ? ', finished' : ''}`);
      a.innerHTML = l === here ? `<span class="me">${faceSVG('happy', { small: true })}</span>` : `<img src="${img(l)}" alt="" draggable="false">`;
      if (f === 0) a.insertAdjacentHTML('beforeend', `<i class="rk" aria-hidden="true">${r + 1}</i>`);
      if (r === 0) a.insertAdjacentHTML('beforeend', `<i class="fl" aria-hidden="true">${'abcdefgh'[f]}</i>`);
      const on = () => choose(l);
      a.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') on(); });
      a.addEventListener('focus', () => { if (a.matches(':focus-visible')) on(); });
      // On a touch screen the first tap shows what the lesson is, the second opens it.
      a.addEventListener('click', (e) => { if (matchMedia('(hover: none)').matches && chosen !== l) { e.preventDefault(); on(); } });
      a.addEventListener('keydown', (e) => {
        const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: 8, ArrowDown: -8 }[e.key];
        const to = d && LESSONS[l.i + d];
        if (to) { e.preventDefault(); tiles.get(to).focus(); }
      });
      tiles.set(l, a);
      box.append(a);
    }
  }
}

let chosen = null;
function choose(l) {
  if (chosen === l) return;
  tiles.get(chosen)?.classList.remove('on');
  chosen = l;
  tiles.get(l).classList.add('on');
  const n = Object.keys(state.done).length;
  const verb = state.done[l.sq] ? 'Do it again' : n === 0 && l.i === 0 ? 'Start here' : 'Open';
  $('now').innerHTML = `<span class="sq">${l.sq}</span><div><b>${l.title}</b><span>${RANKS[l.rank][0]}${n ? ` · ${n} of 64 squares are yours` : ''}</span><a class="btn accent big" href="learn.html#${l.sq}">${verb}</a></div>`;
}

function drawRows() {
  $('rows').innerHTML = RANKS.map(([name, sub], r) => {
    const ls = LESSONS.slice(r * 8, r * 8 + 8);
    return `<li><span class="num" aria-hidden="true">${r + 1}</span><div><h3>${name}</h3><p>${sub}</p></div><p class="list">${ls.map((l) => `<a href="learn.html#${l.sq}"${state.done[l.sq] ? ' class="done"' : ''}>${l.title}</a>`).join('')}</p></li>`;
  }).join('');
}

/** All 64 done: the pawn has reached the last row. */
function promotion() {
  const crown = { q: 'queen', r: 'rook', b: 'bishop', n: 'knight' };
  const say = (t) => { $('now').innerHTML = `<img class="crown" src="assets/pieces/cburnett/w${t.toUpperCase()}.svg" alt=""><div><b>Tabiya is a ${crown[t]} now.</b><span>All 64 squares are yours. Thank you for the walk.</span><a class="btn accent big" href="play.html">Play again</a></div>`; };
  if (state.crown) return say(state.crown);
  $('now').innerHTML = `<div><b>I made it across.</b><span>All 64 squares. You know the rule: pick what I become.</span><p class="promote">${Object.keys(crown).map((t) => `<button class="btn" data-t="${t}" aria-label="${crown[t]}"><img src="assets/pieces/cburnett/w${t.toUpperCase()}.svg" alt=""></button>`).join('')}</p></div>`;
  $('now').querySelectorAll('button').forEach((x) => (x.onclick = () => { state = update((s) => { s.crown = x.dataset.t; }); draw(); }));
}

function draw() {
  state = load();
  const stripes = dress(state.done, state.crown);
  $('brand-face').innerHTML = faceSVG('happy', { small: true });
  $('who-face').innerHTML = faceSVG(stripes === 8 ? 'proud' : 'neutral');
  if (stripes) $('who-scarf').textContent = `Draughty club. ${stripes === 8 ? 'All eight yellow stripes are yours, one for each row.' : `It gets a yellow stripe for every row you finish. You have earned ${stripes} so far.`}`;
  chosen = null;
  drawBoard();
  drawRows();
  const l = nextLesson(state);
  if (l) choose(l);
  else promotion();
  if (state.days[today()]) $('daily-note').textContent = state.days[today()] === 2 ? 'Done, all three on the first try. New ones tomorrow.' : 'Done for today. New ones tomorrow.';
}
draw();
addEventListener('pageshow', (e) => { if (e.persisted) draw(); });

$('save').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([backup()], { type: 'application/json' }));
  a.download = `tabiya-${today()}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
$('open').onclick = () => $('file').click();
$('file').onchange = async () => {
  const f = $('file').files[0];
  $('file').value = '';
  if (!f) return;
  try {
    const text = await f.text();
    if (Object.keys(state.done).length && !confirm('This replaces the progress in this browser with the one from the file. Go ahead?')) return;
    restore(text);
    draw();
    $('moved').textContent = 'Done. Your squares are back.';
  } catch {
    $('moved').textContent = 'That file is not a Tabiya save.';
  }
};
