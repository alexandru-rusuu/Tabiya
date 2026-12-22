// Small rewards for things that went well: wood chips, a falling king, a piece that lands on its square.
// Everything is short, never blocks a click, and is off when the visitor asks for less motion.
const still = matchMedia('(prefers-reduced-motion: reduce)');
let off = false;
export const setFx = (on) => { off = !on; };
const calm = () => off || still.matches;

const WOOD = ['#f6e3bd', '#e2c48f', '#c99f63', '#ffc21a'];
const rand = (a, b) => a + Math.random() * (b - a);

/** Chips flying from a point of `box` (0 to 1 across and down). */
export function chips(box, x, y, n = 10, { spread = 1, colors = WOOD } = {}) {
  if (calm()) return;
  const size = box.clientWidth / 8;
  for (let i = 0; i < n; i++) {
    const c = document.createElement('i');
    c.className = 'woodchip';
    c.style.cssText = `left:${x * 100}%;top:${y * 100}%;width:${rand(0.07, 0.17) * size}px;height:${rand(0.03, 0.07) * size}px;background:${colors[i % colors.length]}`;
    box.append(c);
    const dx = rand(-1, 1) * size * 1.3 * spread;
    const up = rand(0.4, 1.5) * size * spread;
    const turn = rand(-540, 540);
    c.animate([
      { transform: 'translate(-50%, -50%)', opacity: 1, easing: 'cubic-bezier(.1, .7, .4, 1)' },
      { transform: `translate(${dx * 0.6}px, ${-up}px) rotate(${turn * 0.5}deg)`, opacity: 1, offset: 0.4, easing: 'cubic-bezier(.5, 0, .9, .6)' },
      { transform: `translate(${dx}px, ${size * 1.1 * spread}px) rotate(${turn}deg)`, opacity: 0 },
    ], { duration: rand(550, 900) * Math.sqrt(spread) }).onfinish = () => c.remove();
  }
}
/** Chips from the middle of a square. */
export function chipsAt(board, sq, n, opts) {
  const [c, r] = board.pos(sq);
  chips(board.el, (c + 0.5) / 8, (r + 0.5) / 8, n, opts);
}
/** The big one: a lesson finished, a game won, a new best. */
export function cheer(box) {
  [0.2, 0.5, 0.8].forEach((x, i) => setTimeout(() => chips(box, x, 0.55, 16, { spread: 2.4 }), i * 110));
}
export function shake(el) {
  if (!calm()) el.animate([0, -7, 6, -4, 2, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 260 });
}
/** "+5 s" rising from an element. */
export function float(el, text, bad = false) {
  const t = document.createElement('span');
  t.className = `float${bad ? ' bad' : ''}`;
  t.textContent = text;
  el.append(t);
  t.animate(calm() ? [{ opacity: 1 }, { opacity: 0 }] : [{ transform: 'translateY(0) scale(1.3)', opacity: 1 }, { transform: 'translateY(-30px)', opacity: 0 }], { duration: 900, easing: 'ease-out' }).onfinish = () => t.remove();
}
/** The mated king tips over and stays down until the position changes. */
export function topple(board, sq) {
  const pc = board.cells[sq]?.querySelector('.pc');
  if (!pc) return;
  pc.classList.add('fallen');
  if (calm()) return;
  pc.animate([
    { transform: 'rotate(0)', easing: 'ease-in' }, { transform: 'rotate(-9deg)', offset: 0.18, easing: 'ease-in' },
    { transform: 'rotate(84deg)', offset: 0.62, easing: 'ease-out' }, { transform: 'rotate(70deg)', offset: 0.78, easing: 'ease-in' },
    { transform: 'rotate(84deg)' },
  ], { duration: 720 });
  setTimeout(() => chipsAt(board, sq, 8), 450);
}
/** A lesson's piece drops onto the board, big, with the name of the square. */
export function award(box, src, sq) {
  if (calm()) return;
  const a = document.createElement('div');
  a.className = 'award';
  a.setAttribute('aria-hidden', 'true');
  a.innerHTML = `<div class="${(sq.charCodeAt(0) + Number(sq[1])) % 2 ? 'l' : 'd'}"><img src="${src}" alt=""><b>${sq}</b></div>`;
  box.append(a);
  a.firstChild.animate([{ transform: 'scale(.6)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 180, easing: 'ease-out' });
  a.querySelector('img').animate([
    { transform: 'translateY(-160%) rotate(-14deg)', easing: 'cubic-bezier(.5, 0, .9, .5)' }, { transform: 'none', offset: 0.55, easing: 'ease-out' },
    { transform: 'translateY(-9%) rotate(3deg)', offset: 0.75, easing: 'ease-in' }, { transform: 'none' },
  ], { duration: 640, delay: 120, fill: 'backwards' });
  setTimeout(() => cheer(box), 460);
  a.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, delay: 1500, fill: 'forwards' }).onfinish = () => a.remove();
}
