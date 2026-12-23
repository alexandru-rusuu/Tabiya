// The front page: the course drawn as one chess board that fills up as you learn.
import { faceSVG, dress, tierName, ratingLabel } from './tabiya.js';
import './life.js';
import { LESSONS, RANKS } from './lessons.js';
import { load, update, nextLesson, today, backup, restore, pieceOf } from './course.js';
import { streak, week } from './games.js';
import { cheer } from './fx.js';

const $ = (id) => document.getElementById(id);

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
      a.innerHTML = l === here ? `<span class="me">${faceSVG('happy', { small: true })}</span>` : `<img src="${pieceOf(l)}" alt="" draggable="false">`;
      a.style.setProperty('--i', 7 - r + f);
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

/** The two big buttons, and the staircase of levels with Tabiya standing on one of the steps. */
const LEVELS = [400, 800, 1200, 1600, 2000, 2400, 2800, 3000];
function drawPlay() {
  let going = false;
  let level = 800;
  try {
    going = !!JSON.parse(localStorage.getItem('tabiya.game.v3') || 'null')?.history?.length;
    level = JSON.parse(localStorage.getItem('tabiya.settings.v3') || 'null')?.rating || level;
  } catch { /* nothing readable saved: the defaults are fine */ }
  $('play-face').innerHTML = faceSVG('happy');
  $('play-word').textContent = going ? 'Keep playing' : 'Play';
  let mine0 = null;
  try { mine0 = JSON.parse(localStorage.getItem('tabiya.level.v1') || 'null'); } catch { /* damaged: leave it out */ }
  $('play-note').textContent = going ? 'Our game is still on the board' : mine0?.rating ? `You play like ${mine0.rating}` : 'Me, at any level';
  const mine = LEVELS.reduce((a, b) => (Math.abs(b - level) < Math.abs(a - level) ? b : a));
  $('steps').innerHTML = LEVELS.map((r, i) => `<a href="play.html?rating=${r}" aria-label="Play at ${ratingLabel(r)}, ${tierName(r)}"><span class="stand"></span>${Array.from({ length: i + 1 }, (_, k) => `<i class="${(i + k) % 2 ? 'l' : 'd'}">${k === 0 ? ratingLabel(r) : ''}</i>`).join('')}</a>`).join('');
  const steps = [...$('steps').children];
  const stand = (i) => {
    steps.forEach((s, k) => { s.classList.toggle('on', k === i); s.firstChild.innerHTML = k === i ? faceSVG(i < 2 ? 'happy' : i < 5 ? 'neutral' : i < 7 ? 'think' : 'smug') : ''; });
    $('step-name').textContent = `${ratingLabel(LEVELS[i])} · ${tierName(LEVELS[i])}`;
  };
  steps.forEach((s, i) => {
    s.onpointerenter = (e) => { if (e.pointerType === 'mouse') stand(i); };
    s.onfocus = () => stand(i);
  });
  stand(LEVELS.indexOf(mine));
}

/** Today's three, the last seven days, and the scramble record. */
function drawToday() {
  const n = streak(state.days);
  const did = state.days[today()];
  $('week').innerHTML = week(state.days).map((d, i) => `<li class="${i % 2 ? 'l' : 'd'}${d.today ? ' is-today' : ''}"><span>${d.done ? '<img src="assets/pieces/cburnett/wP.svg" alt="done">' : ''}</span><small>${d.today ? 'Today' : d.name}</small></li>`).join('');
  $('today-title').textContent = n > 1 ? `${n} days in a row` : did ? 'Done for today' : 'Three puzzles a day';
  $('today-note').textContent = did ? 'New ones tomorrow. Miss a day now and then, I won\'t tell anybody.' : n > 1 ? 'Today\'s three are waiting. One day off a week doesn\'t break the row.' : 'The same three for everyone. It takes about two minutes.';
  $('today-go').textContent = did ? 'See them again' : 'Play today\'s three';
  $('scramble-note').textContent = state.best ? `Your best is ${state.best}. Three minutes, one more try?` : 'Three minutes. As many positions as you can. Good moves in a row win you time.';
}

/** Back from a lesson: its piece drops onto the board and Tabiya hops to the next square. */
function welcomeBack() {
  let sq = null;
  try { sq = sessionStorage.getItem('tabiya.won'); sessionStorage.removeItem('tabiya.won'); } catch { /* blocked storage: no show */ }
  const l = LESSONS.find((x) => x.sq === sq);
  const box = $('course');
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (!l) return box.classList.add('deal');
  const a = tiles.get(l);
  const row = LESSONS.slice(l.rank * 8, l.rank * 8 + 8);
  a.querySelector('img')?.animate([{ transform: 'translateY(-150%) rotate(-12deg)', easing: 'cubic-bezier(.5, 0, .9, .5)' }, { transform: 'none', offset: .6 }, { transform: 'translateY(-10%)', offset: .8 }, { transform: 'none' }], { duration: 620 });
  const me = box.querySelector('.me');
  if (me) {
    const p = a.getBoundingClientRect();
    const q = me.parentElement.getBoundingClientRect();
    const dx = p.x - q.x;
    const dy = p.y - q.y;
    me.parentElement.style.zIndex = 3;
    me.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: `translate(${dx / 2}px, ${dy / 2 - p.width * 0.8}px) rotate(8deg)`, offset: .5 }, { transform: 'none', offset: .85 }, { transform: 'scale(1.08, .9)', offset: .92 }, { transform: 'none' }], { duration: 760, delay: 420, fill: 'backwards', easing: 'ease-in-out' }).onfinish = () => { me.parentElement.style.zIndex = ''; };
  }
  if (row.every((x) => state.done[x.sq])) {
    row.forEach((x, i) => tiles.get(x).querySelector('img, .me')?.animate([{ transform: 'none' }, { transform: 'translateY(-28%)' }, { transform: 'none' }], { duration: 420, delay: 700 + i * 70, easing: 'ease-in-out' }));
    setTimeout(() => cheer(box), 800);
  }
}

/** An example of the scouting map: a made-up player who keeps losing things around the king. */
function drawSpy() {
  const heat = { f7: 1, g7: .55, h7: .35, e6: .5, d5: .7, c6: .3, b7: .45, f6: .25, d8: .3, c3: .2 };
  const fell = { f7: 'P', d5: 'N', e6: 'B', b7: 'R', g7: 'P' };
  $('spy-map').innerHTML = Array.from({ length: 64 }, (_, i) => {
    const f = i % 8;
    const r = 8 - Math.floor(i / 8);
    const sq = 'abcdefgh'[f] + r;
    return `<i class="${(r + f) % 2 ? 'd' : 'l'}"${heat[sq] ? ` style="--h:${heat[sq]}"` : ''}>${fell[sq] ? `<img src="assets/pieces/cburnett/w${fell[sq]}.svg" alt="" loading="lazy">` : ''}</i>`;
  }).join('');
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
  $('who-face').innerHTML = faceSVG(stripes === 8 ? 'proud' : 'neutral', { wide: true });
  if (stripes) $('who-scarf').textContent = `Draughty club. ${stripes === 8 ? 'All eight yellow stripes are yours, one for each row.' : `It gets a yellow stripe for every row you finish. You have earned ${stripes} so far.`}`;
  chosen = null;
  drawBoard();
  drawRows();
  drawSpy();
  const l = nextLesson(state);
  if (l) choose(l);
  else promotion();
  drawToday();
  drawPlay();
}
draw();
welcomeBack();
addEventListener('pageshow', (e) => { if (e.persisted) { draw(); welcomeBack(); } });

// The example review waits until somebody scrolls to it.
new IntersectionObserver((seen, io) => {
  if (!seen.some((x) => x.isIntersecting)) return;
  io.disconnect();
  import('./demo.js').then((m) => m.runDemo({ boardEl: $('demo'), sayEl: $('demo-say'), button: $('demo-btn') }));
}, { threshold: .35 }).observe($('demo'));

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
