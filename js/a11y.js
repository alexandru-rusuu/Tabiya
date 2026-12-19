// Accessibility glue that works by watching the DOM, so the game code doesn't have to know about it:
// dialogs (role, focus in/out, focus trap), tabs (aria-selected, arrow keys), toggle groups (aria-pressed),
// and the promotion picker (labels, focus, Escape).

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';
const visible = (el) => !el.classList.contains('hidden') && el.offsetParent !== null;
const focusables = (root) => [...root.querySelectorAll(FOCUSABLE)].filter((el) => el.offsetParent !== null || el.getClientRects().length);

// ---------------------------------------------------------------- dialogs
const returnTo = new WeakMap();

function labelDialog(modal) {
  const h = modal.querySelector('h2, .sum-title');
  if (h) {
    if (!h.id) h.id = `${modal.id}-title`;
    modal.setAttribute('aria-labelledby', h.id);
  }
}

function onModalOpen(modal) {
  labelDialog(modal);
  const active = document.activeElement;
  if (active && !modal.contains(active)) returnTo.set(modal, active);
  // after the game code has filled it in
  requestAnimationFrame(() => {
    if (modal.classList.contains('hidden') || modal.contains(document.activeElement)) return;
    const box = modal.querySelector('.sheet-box') || modal;
    const first = modal.querySelector('.btn.accent') || focusables(box)[0];
    if (first) first.focus({ preventScroll: true });
    else {
      box.tabIndex = -1;
      box.focus({ preventScroll: true });
    }
  });
}

function onModalClose(modal) {
  const back = returnTo.get(modal);
  returnTo.delete(modal);
  // only if focus was inside the dialog (or lost to <body>)
  if (!modal.contains(document.activeElement) && document.activeElement !== document.body) return;
  const target = back && document.contains(back) && back.offsetParent !== null ? back : document.querySelector('#board .grid');
  target?.focus({ preventScroll: true });
}

function setupModals() {
  for (const modal of document.querySelectorAll('.modal')) {
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    let open = !modal.classList.contains('hidden');
    if (open) onModalOpen(modal);
    new MutationObserver(() => {
      const now = !modal.classList.contains('hidden');
      if (now === open) return;
      open = now;
      if (now) onModalOpen(modal);
      else onModalClose(modal);
    }).observe(modal, { attributes: true, attributeFilter: ['class'] });
  }
  // keep Tab inside the open dialog
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const modal = [...document.querySelectorAll('.modal')].find(visible);
    if (!modal) return;
    const items = focusables(modal);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (!modal.contains(document.activeElement)) {
      e.preventDefault();
      first.focus();
    } else if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });
}

// ---------------------------------------------------------------- tabs
function setupTabs() {
  const list = document.querySelector('.tabs[role=tablist]');
  if (!list) return;
  list.setAttribute('aria-label', 'Side panel');
  const tabs = [...list.querySelectorAll('.tab')];
  const sync = () => {
    for (const t of tabs) {
      const sel = t.classList.contains('sel');
      t.setAttribute('aria-selected', String(sel));
      t.tabIndex = sel ? 0 : -1;
    }
  };
  for (const t of tabs) {
    const panel = document.getElementById(t.dataset.tab);
    t.id ||= `tab-${t.dataset.tab}`;
    if (panel) {
      t.setAttribute('aria-controls', panel.id);
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-labelledby', t.id);
      panel.tabIndex = 0;
    }
    new MutationObserver(sync).observe(t, { attributes: true, attributeFilter: ['class'] });
  }
  sync();
  list.addEventListener('keydown', (e) => {
    const i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    let j = null;
    if (e.key === 'ArrowLeft') j = (i + tabs.length - 1) % tabs.length;
    else if (e.key === 'ArrowRight') j = (i + 1) % tabs.length;
    else if (e.key === 'Home') j = 0;
    else if (e.key === 'End') j = tabs.length - 1;
    if (j === null) return;
    e.preventDefault();
    e.stopPropagation(); // not move navigation
    tabs[j].focus();
    tabs[j].click();
  });
}

// ---------------------------------------------------------------- toggle groups (class "sel" -> aria-pressed)
function syncPressed(root = document) {
  for (const b of root.querySelectorAll('.seg button, .chip, .swatch')) {
    const v = String(b.classList.contains('sel'));
    if (b.getAttribute('aria-pressed') !== v) b.setAttribute('aria-pressed', v);
  }
  for (const s of root.querySelectorAll('.swatch:not([aria-label])')) {
    const name = s.textContent.trim();
    if (name) s.setAttribute('aria-label', name);
  }
}

function setupPressed() {
  syncPressed();
  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      syncPressed();
    });
  }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
}

// ---------------------------------------------------------------- promotion picker
function setupPromo() {
  const promo = document.getElementById('promo');
  if (!promo) return;
  promo.setAttribute('role', 'dialog');
  promo.setAttribute('aria-label', 'Promote pawn to');
  const names = ['Queen', 'Rook', 'Bishop', 'Knight'];
  let shown = false;
  new MutationObserver(() => {
    [...promo.querySelectorAll('button')].forEach((b, i) => b.getAttribute('aria-label') || b.setAttribute('aria-label', names[i] || 'Piece'));
    const now = !promo.classList.contains('hidden');
    if (now && !shown) requestAnimationFrame(() => promo.querySelector('button')?.focus({ preventScroll: true }));
    if (!now && shown && (promo.contains(document.activeElement) || document.activeElement === document.body)) {
      document.querySelector('#board .grid')?.focus({ preventScroll: true });
    }
    shown = now;
  }).observe(promo, { attributes: true, attributeFilter: ['class'], childList: true });
  promo.addEventListener('keydown', (e) => {
    const btns = [...promo.querySelectorAll('button')];
    const i = btns.indexOf(document.activeElement);
    if (e.key === 'Escape') promo.click(); // cancels the promotion
    else if (['ArrowLeft', 'ArrowUp'].includes(e.key) && i >= 0) btns[(i + btns.length - 1) % btns.length].focus();
    else if (['ArrowRight', 'ArrowDown'].includes(e.key) && i >= 0) btns[(i + 1) % btns.length].focus();
    else return;
    e.preventDefault();
    e.stopPropagation();
  });
}

// ---------------------------------------------------------------- misc labels
function setupLabels() {
  const set = (sel, attr, val) => document.querySelectorAll(sel).forEach((el) => el.hasAttribute(attr) || el.setAttribute(attr, val));
  set('.ico', 'aria-hidden', 'true');
  set('#toast', 'role', 'status');
  set('#loading', 'role', 'status');
  set('#feed', 'aria-label', 'Commentary');
  set('#sheet', 'aria-label', 'Moves');
}

function init() {
  setupLabels();
  setupModals();
  setupTabs();
  setupPressed();
  setupPromo();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
