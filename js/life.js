import { say } from './speech.js';

// Small signs of life for Tabiya: the eyes follow the pointer. Off when the visitor asks for less motion.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const setCalm = () => document.documentElement.classList.toggle('alive', !calm.matches);
setCalm();
calm.addEventListener('change', setCalm);

let at = null;
let queued = false;
function look() {
  queued = false;
  if (!at) return;
  for (const el of document.querySelectorAll('.face')) {
    const r = el.getBoundingClientRect();
    if (r.width < 48 || r.bottom < 0 || r.top > innerHeight) continue; // too small to notice, or off screen
    const dx = at.x - (r.x + r.width / 2);
    const dy = at.y - (r.y + r.height * 0.38);
    const d = Math.hypot(dx, dy) || 1;
    const k = Math.min(1, d / 160) * 3.2;
    el.style.setProperty('--lx', `${((dx / d) * k).toFixed(1)}px`);
    el.style.setProperty('--ly', `${((dy / d) * k).toFixed(1)}px`);
  }
}
const follow = (e) => {
  at = { x: e.clientX, y: e.clientY };
  if (queued || calm.matches) return;
  queued = true;
  requestAnimationFrame(look);
};
addEventListener('pointermove', follow, { passive: true });
addEventListener('pointerdown', follow, { passive: true });

// Poke Tabiya and Tabiya answers.
export const QUIPS = ['Careful. The staple is original.', 'That tickles. I think. I\'m made of wood.', 'Touch move! Now you have to play me.', 'Yes, the scarf is wool. No, you can\'t have it.', 'Stop that. I\'m calculating.', 'Poke a bishop. They love attention.', 'One square forward. That\'s all I ask.', 'If I fall off this table again, I\'m blaming you.', 'You know there is a whole board next to me?', 'I was a table leg once. Almost.'];
let poked = Math.floor(Math.random() * QUIPS.length);
let bubble = null;
addEventListener('click', (e) => {
  const f = e.target.closest?.('.face');
  if (!f || f.closest('a, button') || f.clientWidth < 48) return;
  const q = QUIPS[poked++ % QUIPS.length];
  if (!calm.matches) f.animate([0, -9, 7, -5, 3, 0].map((d) => ({ transform: `rotate(${d}deg)` })), { duration: 520, easing: 'ease-out' });
  bubble?.remove();
  const b = document.createElement('div');
  bubble = b;
  b.className = 'quip';
  b.setAttribute('role', 'status');
  b.textContent = q;
  document.body.append(b);
  const r = f.getBoundingClientRect();
  b.style.left = `${Math.max(8, Math.min(innerWidth - b.offsetWidth - 8, r.left + r.width / 2 - b.offsetWidth / 2))}px`;
  b.style.top = `${Math.max(8, r.top - b.offsetHeight - 8)}px`;
  say(`<p>${q}</p>`, { fresh: true });
  setTimeout(() => b.remove(), 2600);
});
