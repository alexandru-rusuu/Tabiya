// Tabla: randare, click & drag, animații, săgeți, insigne de clasificare.
import { CLASS_INFO } from './analysis.js';

const FILES = 'abcdefgh';
export let PIECE_SET = 'staunty';
export const setPieceSet = (s) => (PIECE_SET = s);
export const pieceSrc = (color, type, set = PIECE_SET) => `assets/pieces/${set}/${color}${type.toUpperCase()}.svg`;
export const pieceImg = (color, type, set) => `<img src="${pieceSrc(color, type, set)}" alt="" draggable="false" decoding="sync">`;

export function parseFen(fen) {
  const map = {};
  fen.split(' ')[0].split('/').forEach((row, i) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) f += Number(ch);
      else {
        map[FILES[f] + (8 - i)] = { color: ch === ch.toUpperCase() ? 'w' : 'b', type: ch.toLowerCase() };
        f++;
      }
    }
  });
  return map;
}

export class Board {
  /** opts: canSelect(sq), targets(sq), onMove(from, to, {dragged}) */
  constructor(el, opts) {
    this.el = el;
    this.opts = opts;
    this.orientation = 'w';
    this.pieces = {};
    this.selected = null;
    this.targetSqs = [];
    this.lastMove = null;
    this.checkSq = null;
    this.badge = null;
    this.arrows = [];
    this.marks = new Set();
    this.drag = null;
    this.animate = true;

    el.classList.add('board');
    this.grid = document.createElement('div');
    this.grid.className = 'grid';
    el.appendChild(this.grid);
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svg.setAttribute('class', 'arrows');
    this.svg.setAttribute('viewBox', '0 0 8 8');
    el.appendChild(this.svg);
    this.build();

    el.addEventListener('pointerdown', (e) => this.onDown(e));
    window.addEventListener('pointermove', (e) => this.onPointerMove(e));
    window.addEventListener('pointerup', (e) => this.onUp(e));
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  squareAt(r, c) {
    return this.orientation === 'w' ? FILES[c] + (8 - r) : FILES[7 - c] + (r + 1);
  }

  pos(sq) {
    const f = FILES.indexOf(sq[0]);
    const r = Number(sq[1]);
    return this.orientation === 'w' ? [f, 8 - r] : [7 - f, r - 1];
  }

  build() {
    this.grid.innerHTML = '';
    this.cells = {};
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const sq = this.squareAt(r, c);
        const div = document.createElement('div');
        const light = (FILES.indexOf(sq[0]) + Number(sq[1])) % 2 === 1;
        div.className = `sq ${light ? 'light' : 'dark'}`;
        let coords = '';
        if (c === 0) coords += `<span class="coord rank">${sq[1]}</span>`;
        if (r === 7) coords += `<span class="coord file">${sq[0]}</span>`;
        div.innerHTML = `${coords}<div class="pc"></div>`;
        this.grid.appendChild(div);
        this.cells[sq] = div;
      }
    }
    this.render();
    this.renderArrows();
  }

  setOrientation(color) {
    if (color === this.orientation) return;
    this.orientation = color;
    this.build();
  }

  refreshPieces() {
    for (const div of Object.values(this.cells)) div.querySelector('.pc').dataset.k = '';
    this.render();
  }

  /** anim: true (sau o listă nevidă) = animează trecerea de la poziția veche la cea nouă */
  setPosition(fen, { lastMove = null, checkSq = null, anim = false } = {}) {
    const old = this.pieces;
    this.pieces = parseFen(fen);
    this.lastMove = lastMove;
    this.checkSq = checkSq;
    this.selected = null;
    this.targetSqs = [];
    this.render();
    const want = anim === true || (Array.isArray(anim) && anim.length);
    if (this.animate && want && !matchMedia('(prefers-reduced-motion: reduce)').matches) this.transition(old, this.pieces, Array.isArray(anim) ? anim : []);
  }

  /** Potrivește piesele dispărute cu cele apărute și le mută lin; capturile se estompează. */
  transition(old, now, hints) {
    const key = (p) => p && p.color + p.type;
    const gone = [];
    const came = [];
    for (const sq of new Set([...Object.keys(old), ...Object.keys(now)])) {
      if (key(old[sq]) === key(now[sq])) continue;
      if (old[sq]) gone.push({ sq, p: old[sq] });
      if (now[sq]) came.push({ sq, p: now[sq] });
    }
    if (gone.length + came.length > 24) return; // salt mare (partidă nouă): fără animație
    const dist = (a, b) => {
      const [ax, ay] = this.pos(a);
      const [bx, by] = this.pos(b);
      return Math.hypot(ax - bx, ay - by);
    };
    const moves = [];
    // întâi indiciile (rocadă, mutarea jucată), apoi cea mai apropiată piesă de același fel
    for (const h of hints) {
      const g = gone.findIndex((x) => x.sq === h.from);
      const c = came.findIndex((x) => x.sq === h.to);
      if (g < 0 || c < 0) continue;
      moves.push({ from: h.from, to: h.to });
      gone.splice(g, 1);
      came.splice(c, 1);
    }
    for (let i = came.length - 1; i >= 0; i--) {
      const c = came[i];
      let best = -1;
      let bd = Infinity;
      gone.forEach((g, j) => {
        const same = key(g.p) === key(c.p) || (g.p.type === 'p' && g.p.color === c.p.color && /[18]/.test(c.sq[1]));
        if (same && dist(g.sq, c.sq) < bd) {
          bd = dist(g.sq, c.sq);
          best = j;
        }
      });
      if (best < 0) continue;
      moves.push({ from: gone[best].sq, to: c.sq });
      gone.splice(best, 1);
      came.splice(i, 1);
    }
    const size = this.grid.getBoundingClientRect().width / 8;
    let longest = 0;
    for (const { from, to } of moves) {
      const el = this.cells[to]?.querySelector('.pc');
      if (!el) continue;
      const [fx, fy] = this.pos(from);
      const [tx, ty] = this.pos(to);
      const d = Math.hypot(fx - tx, fy - ty);
      const duration = Math.round(150 + 45 * Math.sqrt(d));
      longest = Math.max(longest, duration);
      el.style.zIndex = 5;
      el.style.willChange = 'transform';
      el.getAnimations().forEach((x) => x.cancel());
      const a = el.animate(
        [
          { transform: `translate(${(fx - tx) * size}px, ${(fy - ty) * size}px)` },
          { transform: 'translate(0, 0)' },
        ],
        { duration, easing: 'cubic-bezier(.2, .8, .25, 1)' },
      );
      a.onfinish = a.oncancel = () => {
        el.style.zIndex = '';
        el.style.willChange = '';
      };
    }
    // piesele capturate rămân o clipă și se estompează când sosește atacatorul
    for (const g of gone) {
      const fx = document.createElement('div');
      fx.className = 'fx-piece';
      const [x, y] = this.pos(g.sq);
      fx.style.left = `${x * 12.5}%`;
      fx.style.top = `${y * 12.5}%`;
      fx.innerHTML = pieceImg(g.p.color, g.p.type);
      this.el.appendChild(fx);
      const a = fx.animate(
        [{ opacity: 1, transform: 'scale(1)' }, { opacity: 1, transform: 'scale(1)', offset: 0.55 }, { opacity: 0, transform: 'scale(.82)' }],
        { duration: Math.max(longest, 200) + 60, easing: 'ease-in' },
      );
      a.onfinish = a.oncancel = () => fx.remove();
    }
    for (const c of came) {
      const el = this.cells[c.sq]?.querySelector('.pc');
      el?.animate([{ opacity: 0, transform: 'scale(.85)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: 'ease-out' });
    }
  }

  /** Piesa lăsată pe o căsuță ilegală se întoarce lin la locul ei. */
  snapBack(sq, x, y) {
    const el = this.cells[sq]?.querySelector('.pc');
    if (!el || !this.animate) return;
    const r = el.getBoundingClientRect();
    const dx = x - (r.left + r.width / 2);
    const dy = y - (r.top + r.height / 2);
    el.style.zIndex = 5;
    const a = el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }], { duration: 180, easing: 'cubic-bezier(.2, .8, .25, 1)' });
    a.onfinish = a.oncancel = () => (el.style.zIndex = '');
  }

  setBadge(badge) {
    this.badge = badge;
    this.render();
  }

  setArrows(arrows) {
    this.arrows = arrows || [];
    this.renderArrows();
  }

  setMarks(sqs) {
    this.marks = new Set(sqs);
    this.render();
  }

  clearSelection() {
    this.selected = null;
    this.targetSqs = [];
    this.render();
  }

  render() {
    for (const [sq, div] of Object.entries(this.cells)) {
      const p = this.pieces[sq];
      const pc = div.querySelector('.pc');
      const k = p ? `${p.color}${p.type}${PIECE_SET}` : '';
      if (pc.dataset.k !== k) {
        pc.innerHTML = p ? pieceImg(p.color, p.type) : '';
        pc.dataset.k = k;
      }
      const cl = div.classList;
      cl.toggle('last', !!this.lastMove && (this.lastMove.from === sq || this.lastMove.to === sq));
      cl.toggle('check', this.checkSq === sq);
      cl.toggle('selected', this.selected === sq);
      cl.toggle('target', this.targetSqs.includes(sq) && !p);
      cl.toggle('target-cap', this.targetSqs.includes(sq) && !!p);
      cl.toggle('mark', this.marks.has(sq));
      cl.toggle('dragging-from', !!this.drag?.ghost && this.drag.from === sq);
      div.querySelector('.badge')?.remove();
      if (this.badge?.sq === sq) {
        const info = CLASS_INFO[this.badge.cls];
        if (info || this.badge.pending) {
          const b = document.createElement('div');
          b.className = `badge${this.badge.pending ? ' pending' : ''}`;
          if (info) {
            b.style.background = info.color;
            b.title = info.label;
          }
          b.textContent = this.badge.pending ? '…' : info.icon;
          div.appendChild(b);
        }
      }
    }
  }

  renderArrows() {
    const colors = { best: '#2fb37a', hint: '#3d8bfd', threat: '#e5383b', alt: '#f0a92e' };
    let defs = '<defs>';
    for (const [k, c] of Object.entries(colors)) {
      defs += `<marker id="ah-${k}" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="2.4" markerHeight="2.4" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10z" fill="${c}"/></marker>`;
    }
    defs += '</defs>';
    let body = '';
    for (const a of this.arrows) {
      const [x1, y1] = this.pos(a.from).map((v) => v + 0.5);
      const [x2, y2] = this.pos(a.to).map((v) => v + 0.5);
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy) || 1;
      const key = a.color in colors ? a.color : 'best';
      body += `<line x1="${x1}" y1="${y1}" x2="${x2 - (dx / len) * 0.3}" y2="${y2 - (dy / len) * 0.3}" stroke="${colors[key]}" stroke-width="0.17" stroke-linecap="round" opacity="0.85" marker-end="url(#ah-${key})"/>`;
    }
    this.svg.innerHTML = defs + body;
  }

  squareFromPoint(x, y) {
    const rect = this.grid.getBoundingClientRect();
    if (x < rect.left || y < rect.top || x >= rect.right || y >= rect.bottom) return null;
    const size = rect.width / 8;
    return this.squareAt(Math.floor((y - rect.top) / size), Math.floor((x - rect.left) / size));
  }

  select(sq) {
    this.selected = sq;
    this.targetSqs = this.opts.targets(sq);
    this.render();
  }

  onDown(e) {
    if (e.button !== 0) return;
    const sq = this.squareFromPoint(e.clientX, e.clientY);
    if (!sq) return;
    if (this.selected && this.targetSqs.includes(sq)) {
      const from = this.selected;
      this.clearSelection();
      this.opts.onMove(from, sq, { dragged: false });
      return;
    }
    if (this.pieces[sq] && this.opts.canSelect(sq)) {
      e.preventDefault();
      this.select(sq);
      this.drag = { from: sq, x: e.clientX, y: e.clientY, ghost: null };
    } else this.clearSelection();
  }

  onPointerMove(e) {
    const d = this.drag;
    if (!d) return;
    if (!d.ghost && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) {
      const size = this.grid.getBoundingClientRect().width / 8;
      const g = document.createElement('div');
      g.className = 'drag-ghost';
      g.style.width = g.style.height = `${size}px`;
      const p = this.pieces[d.from];
      g.innerHTML = pieceImg(p.color, p.type);
      document.body.appendChild(g);
      d.ghost = g;
      d.size = size;
      this.render();
    }
    if (d.ghost) {
      d.ghost.style.left = `${e.clientX - d.size / 2}px`;
      d.ghost.style.top = `${e.clientY - d.size / 2}px`;
    }
  }

  onUp(e) {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    if (!d.ghost) return;
    d.ghost.remove();
    const sq = this.squareFromPoint(e.clientX, e.clientY);
    if (sq && sq !== d.from && this.targetSqs.includes(sq)) {
      this.clearSelection();
      this.opts.onMove(d.from, sq, { dragged: true });
      return;
    }
    if (sq !== d.from) this.clearSelection();
    else this.render();
    if (sq !== d.from) this.snapBack(d.from, e.clientX, e.clientY);
  }
}
