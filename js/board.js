// Tabla de șah: randare, click & drag, săgeți, insigne de clasificare.
import { pieceSVG } from './pieces.js';
import { CLASS_INFO } from './analysis.js';

const FILES = 'abcdefgh';

export function parseFen(fen) {
  const map = {};
  const rows = fen.split(' ')[0].split('/');
  rows.forEach((row, i) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) f += Number(ch);
      else {
        const color = ch === ch.toUpperCase() ? 'w' : 'b';
        map[FILES[f] + (8 - i)] = { color, type: ch.toLowerCase() };
        f++;
      }
    }
  });
  return map;
}

export class Board {
  /**
   * opts.canSelect(sq) -> bool, opts.targets(sq) -> [sq], opts.onMove(from, to)
   */
  constructor(el, opts) {
    this.el = el;
    this.opts = opts;
    this.orientation = 'w';
    this.pieces = {};
    this.selected = null;
    this.targetSqs = [];
    this.lastMove = null;
    this.checkSq = null;
    this.badge = null; // {sq, cls}
    this.arrows = [];
    this.marks = new Set();
    this.drag = null;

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

  center(sq) {
    const f = FILES.indexOf(sq[0]);
    const r = Number(sq[1]);
    return this.orientation === 'w' ? [f + 0.5, 8 - r + 0.5] : [7 - f + 0.5, r - 1 + 0.5];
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
        div.dataset.sq = sq;
        let coords = '';
        if (c === 0) coords += `<span class="coord rank">${sq[1]}</span>`;
        if (r === 7) coords += `<span class="coord file">${sq[0]}</span>`;
        div.innerHTML = `${coords}<div class="pc"></div>`;
        this.grid.appendChild(div);
        this.cells[sq] = div;
      }
    }
    this.render();
  }

  setOrientation(color) {
    if (color === this.orientation) return;
    this.orientation = color;
    this.build();
  }

  setPosition(fen, { lastMove = null, checkSq = null } = {}) {
    this.pieces = parseFen(fen);
    this.lastMove = lastMove;
    this.checkSq = checkSq;
    this.clearSelection();
  }

  setBadge(badge) {
    this.badge = badge;
    this.render();
  }

  setArrows(arrows) {
    this.arrows = arrows;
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
      const html = p ? pieceSVG(p.color, p.type) : '';
      if (pc.dataset.k !== (p ? p.color + p.type : '')) {
        pc.innerHTML = html;
        pc.dataset.k = p ? p.color + p.type : '';
      }
      div.classList.toggle('last', !!this.lastMove && (this.lastMove.from === sq || this.lastMove.to === sq));
      div.classList.toggle('check', this.checkSq === sq);
      div.classList.toggle('selected', this.selected === sq);
      div.classList.toggle('target', this.targetSqs.includes(sq) && !p);
      div.classList.toggle('target-cap', this.targetSqs.includes(sq) && !!p);
      div.classList.toggle('mark', this.marks.has(sq));
      div.classList.toggle('dragging-from', !!this.drag?.ghost && this.drag.from === sq);
      const old = div.querySelector('.badge');
      if (old) old.remove();
      if (this.badge && this.badge.sq === sq) {
        const info = CLASS_INFO[this.badge.cls];
        if (info) {
          const b = document.createElement('div');
          b.className = 'badge';
          b.style.background = info.color;
          b.title = info.label;
          b.textContent = this.badge.pending ? '…' : info.icon;
          if (this.badge.pending) b.classList.add('pending');
          div.appendChild(b);
        }
      }
    }
  }

  renderArrows() {
    const colors = { best: '#5fbf4a', hint: '#4a90e2', threat: '#e5484d', alt: '#f2a33a' };
    let defs = '<defs>';
    for (const [k, c] of Object.entries(colors)) {
      defs += `<marker id="ah-${k}" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="2.6" markerHeight="2.6" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10z" fill="${c}"/></marker>`;
    }
    defs += '</defs>';
    let body = '';
    for (const a of this.arrows) {
      const [x1, y1] = this.center(a.from);
      const [x2, y2] = this.center(a.to);
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy) || 1;
      const ex = x2 - (dx / len) * 0.32;
      const ey = y2 - (dy / len) * 0.32;
      const c = colors[a.color] || colors.best;
      body += `<line x1="${x1}" y1="${y1}" x2="${ex}" y2="${ey}" stroke="${c}" stroke-width="0.17" stroke-linecap="round" opacity="0.85" marker-end="url(#ah-${a.color in colors ? a.color : 'best'})"/>`;
    }
    this.svg.innerHTML = defs + body;
  }

  squareFromPoint(x, y) {
    const rect = this.grid.getBoundingClientRect();
    if (x < rect.left || y < rect.top || x >= rect.right || y >= rect.bottom) return null;
    const size = rect.width / 8;
    const c = Math.floor((x - rect.left) / size);
    const r = Math.floor((y - rect.top) / size);
    return this.squareAt(r, c);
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
      this.opts.onMove(from, sq);
      return;
    }
    const p = this.pieces[sq];
    if (p && this.opts.canSelect(sq)) {
      e.preventDefault();
      this.select(sq);
      this.drag = { from: sq, x: e.clientX, y: e.clientY, ghost: null };
    } else {
      this.clearSelection();
    }
  }

  onPointerMove(e) {
    const d = this.drag;
    if (!d) return;
    if (!d.ghost && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) {
      const size = this.grid.getBoundingClientRect().width / 8;
      const g = document.createElement('div');
      g.className = 'ghost';
      g.style.width = g.style.height = `${size}px`;
      const p = this.pieces[d.from];
      g.innerHTML = pieceSVG(p.color, p.type);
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
    if (d.ghost) {
      d.ghost.remove();
      const sq = this.squareFromPoint(e.clientX, e.clientY);
      if (sq && sq !== d.from && this.targetSqs.includes(sq)) {
        this.clearSelection();
        this.opts.onMove(d.from, sq);
        return;
      }
      if (sq !== d.from) this.clearSelection();
      else this.render();
    }
  }
}
