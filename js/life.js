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
