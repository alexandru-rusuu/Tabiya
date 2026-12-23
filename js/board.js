// The board: rendering, click & drag, animations, arrows, classification badges.
import { CLASS_INFO } from './analysis.js';
import { isLight } from './chesslib.js';
import { chipsAt } from './fx.js';

const FILES = 'abcdefgh';
export let PIECE_SET = 'cburnett';
export const setPieceSet = (s) => (PIECE_SET = s);
export const pieceSrc = (color, type, set = PIECE_SET) => `assets/pieces/${set}/${color}${type.toUpperCase()}.svg`;
export const pieceImg = (color, type, set) => `<img src="${pieceSrc(color, type, set)}" alt="" draggable="false" decoding="sync">`;

const PIECE_NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const COLOR_NAMES = { w: 'white', b: 'black' };

/** Turn SAN into words a screen reader says well: "Nxf3+" -> "knight takes f3, check". */
export function sanToWords(san) {
  if (!san) return '';
  let s = String(san).replace(/[!?]+$/, '');
  let tail = '';
  if (s.endsWith('#')) { tail = ', checkmate'; s = s.slice(0, -1); }
  else if (s.endsWith('+')) { tail = ', check'; s = s.slice(0, -1); }
  if (/^O-O-O/.test(s)) return `castles queenside${tail}`;
  if (/^O-O/.test(s)) return `castles kingside${tail}`;
  const m = s.match(/^([NBRQK])?([a-h])?([1-8])?(x)?([a-h][1-8])(?:=([NBRQ]))?$/);
  if (!m) return san;
  const [, pc, df, dr, cap, to, promo] = m;
  let out = pc ? PIECE_NAMES[pc.toLowerCase()] : 'pawn';
  if (df || dr) out += ` from ${df || ''}${dr || ''}`;
  out += cap ? ` takes ${to}` : ` to ${to}`;
  if (promo) out += `, promotes to ${PIECE_NAMES[promo.toLowerCase()]}`;
  return out + tail;
}

/** Right button: orange. Shift green, Ctrl red, Alt blue, as on the big sites. */
const PENS = { orange: '#ff9d1f', green: '#6fae2e', red: '#e5383b', blue: '#2f9fe0' };
const penColor = (e) => (e.shiftKey ? 'green' : e.ctrlKey || e.metaKey ? 'red' : e.altKey ? 'blue' : 'orange');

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
    this.drawn = []; // yours, from the right mouse button: { from, to, color }; from === to is a marked square
    this.pen = null;
    this.marks = new Set();
    this.drag = null;
    this.animate = true;

    this.focusSq = 'e2';

    el.classList.add('board');
    this.grid = document.createElement('div');
    this.grid.className = 'grid';
    // One tab stop; arrow keys move a roving "focus square" (aria-activedescendant).
    this.grid.setAttribute('role', 'grid');
    this.grid.setAttribute('aria-label', 'Chess board');
    this.grid.setAttribute('aria-roledescription', 'chess board');
    this.grid.tabIndex = 0;
    el.appendChild(this.grid);
    this.live = document.createElement('div');
    this.live.className = 'sr-only';
    this.live.setAttribute('aria-live', 'polite');
    this.live.setAttribute('aria-atomic', 'true');
    document.body.appendChild(this.live);
    this.svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.svg.setAttribute('class', 'arrows');
    this.svg.setAttribute('viewBox', '0 0 8 8');
    el.appendChild(this.svg);
    this.build();

    el.addEventListener('pointerdown', (e) => this.onDown(e));
    window.addEventListener('pointermove', (e) => this.onPointerMove(e));
    window.addEventListener('pointerup', (e) => this.onUp(e));
    // A call or a system gesture can take the finger away mid-drag: put the piece back.
    window.addEventListener('pointercancel', () => { this.dropDrag(); this.pen = null; this.renderArrows(); });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    this.grid.addEventListener('keydown', (e) => this.onKey(e));
    this.grid.addEventListener('focus', () => this.render());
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
      const row = document.createElement('div');
      row.className = 'row';
      row.setAttribute('role', 'row');
      this.grid.appendChild(row);
      for (let c = 0; c < 8; c++) {
        const sq = this.squareAt(r, c);
        const div = document.createElement('div');
        const light = isLight(sq);
        div.className = `sq ${light ? 'light' : 'dark'}`;
        let coords = '';
        if (c === 0) coords += `<span class="coord rank">${sq[1]}</span>`;
        if (r === 7) coords += `<span class="coord file">${sq[0]}</span>`;
        div.innerHTML = `${coords}<div class="pc"></div>`;
        div.id = `${this.idPrefix()}-${sq}`;
        div.setAttribute('role', 'gridcell');
        row.appendChild(div);
        this.cells[sq] = div;
      }
    }
    this.render();
    this.renderArrows();
    this.grid.setAttribute('aria-activedescendant', this.cells[this.focusSq].id);
  }

  idPrefix() {
    if (!this._id) this._id = this.el.id ? `${this.el.id}-sq` : `board${Math.random().toString(36).slice(2, 7)}-sq`;
    return this._id;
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

  /** anim: true (or a non-empty list) = animate from the old position to the new one */
  setPosition(fen, { lastMove = null, checkSq = null, anim = false } = {}) {
    const old = this.pieces;
    this.pieces = parseFen(fen);
    // A move was made, or another position came up: your arrows were about the old one.
    if (Object.keys({ ...old, ...this.pieces }).some((s) => old[s]?.type !== this.pieces[s]?.type || old[s]?.color !== this.pieces[s]?.color)) this.wipe();
    this.lastMove = lastMove;
    this.checkSq = checkSq;
    this.selected = null;
    this.targetSqs = [];
    this.grid.querySelector('.fallen')?.classList.remove('fallen');
    this.render();
    const want = anim === true || (Array.isArray(anim) && anim.length);
    if (this.animate && want && !matchMedia('(prefers-reduced-motion: reduce)').matches) this.transition(old, this.pieces, Array.isArray(anim) ? anim : []);
  }

  /** Match vanished pieces with appeared ones and slide them; captured pieces fade out. */
  transition(old, now, hints) {
    const key = (p) => p && p.color + p.type;
    const gone = [];
    const came = [];
    for (const sq of new Set([...Object.keys(old), ...Object.keys(now)])) {
      if (key(old[sq]) === key(now[sq])) continue;
      if (old[sq]) gone.push({ sq, p: old[sq] });
      if (now[sq]) came.push({ sq, p: now[sq] });
    }
    if (gone.length + came.length > 24) return; // big jump (new game): no animation
    const dist = (a, b) => {
      const [ax, ay] = this.pos(a);
      const [bx, by] = this.pos(b);
      return Math.hypot(ax - bx, ay - by);
    };
    const moves = [];
    // hints first (castling, the move played), then the nearest piece of the same kind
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
    // captured pieces linger and fade as the attacker arrives
    for (const g of gone) {
      const fx = document.createElement('div');
      fx.className = 'fx-piece';
      const [x, y] = this.pos(g.sq);
      fx.style.left = `${x * 12.5}%`;
      fx.style.top = `${y * 12.5}%`;
      fx.innerHTML = pieceImg(g.p.color, g.p.type);
      this.el.appendChild(fx);
      if (gone.length === 1 && moves.length) setTimeout(() => chipsAt(this, g.sq, 5), longest * 0.8);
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

  /** A piece dropped on an illegal square slides back home. */
  snapBack(sq, x, y) {
    const el = this.cells[sq]?.querySelector('.pc');
    if (!el || !this.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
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

  /** Rubs out the arrows and squares you drew. */
  wipe() {
    if (!this.drawn.length && !this.pen) return;
    this.drawn = [];
    this.pen = null;
    this.renderArrows();
  }

  /** Right button let go on `to`: draw it, change its colour, or rub it out if it was there already. */
  stroke(from, to, color) {
    const i = this.drawn.findIndex((a) => a.from === from && a.to === to);
    const same = i >= 0 && this.drawn[i].color === color;
    if (i >= 0) this.drawn.splice(i, 1);
    if (!same) this.drawn.push({ from, to, color });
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
      cl.toggle('kfocus', this.focusSq === sq);
      const label = this.squareLabel(sq);
      if (div.getAttribute('aria-label') !== label) div.setAttribute('aria-label', label);
      div.setAttribute('aria-selected', this.selected === sq ? 'true' : 'false');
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

  /** "e4, white knight, selected" — the name a screen reader gives the square. */
  squareLabel(sq) {
    const p = this.pieces[sq];
    const parts = [sq, p ? `${COLOR_NAMES[p.color]} ${PIECE_NAMES[p.type]}` : 'empty'];
    if (this.selected === sq) parts.push('selected');
    if (this.targetSqs.includes(sq)) parts.push(p ? 'can capture' : 'legal move');
    if (this.lastMove && (this.lastMove.from === sq || this.lastMove.to === sq)) parts.push('last move');
    if (this.checkSq === sq) parts.push('in check');
    if (this.marks.has(sq)) parts.push('marked');
    return parts.join(', ');
  }

  renderArrows() {
    const colors = { best: '#2fb37a', hint: '#3d8bfd', threat: '#e5383b', alt: '#f0a92e', ...PENS };
    let defs = '<defs>';
    for (const [k, c] of Object.entries(colors)) {
      defs += `<marker id="ah-${k}" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="2.4" markerHeight="2.4" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10z" fill="${c}"/></marker>`;
    }
    defs += '</defs>';
    let body = '';
    const mine = this.pen?.to ? [...this.drawn, this.pen] : this.drawn;
    for (const [sq, div] of Object.entries(this.cells)) {
      const m = mine.findLast((a) => a.from === sq && a.to === sq);
      div.classList.toggle('pen', !!m);
      div.style.setProperty('--pen', m ? PENS[m.color] : '');
    }
    for (const a of [...this.arrows, ...mine]) {
      if (a.from === a.to) continue;
      const [x1, y1] = this.pos(a.from).map((v) => v + 0.5);
      const [x2, y2] = this.pos(a.to).map((v) => v + 0.5);
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy) || 1;
      const key = a.color in colors ? a.color : 'best';
      // A knight's arrow turns the corner, long side first.
      const lo = Math.min(Math.abs(dx), Math.abs(dy));
      const hi = Math.max(Math.abs(dx), Math.abs(dy));
      if (a.color in PENS && lo === 1 && hi === 2) {
        const [cx, cy] = Math.abs(dx) > Math.abs(dy) ? [x2, y1] : [x1, y2];
        body += `<polyline points="${x1},${y1} ${cx},${cy} ${x2 - (x2 - cx) * 0.3},${y2 - (y2 - cy) * 0.3}" fill="none" stroke="${colors[key]}" stroke-width="0.17" stroke-linecap="round" stroke-linejoin="round" opacity="0.85" marker-end="url(#ah-${key})"/>`;
        continue;
      }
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

  // ------------------------------------------------------------ accessibility

  /** Say something through the board's polite live region. */
  announce(text) {
    if (!text) return;
    clearTimeout(this._liveT);
    this.live.textContent = '';
    // a fresh text node after a tick makes repeated messages be read again
    this._liveT = setTimeout(() => (this.live.textContent = text), 60);
  }

  /** by: 'user' | 'coach' (or any name); san: the move in SAN. */
  announceMove(by, san) {
    const who = by === 'user' ? 'You played' : by === 'coach' ? 'Tabiya played' : `${by} played`;
    this.announce(`${who} ${sanToWords(san)}`);
  }

  setFocusSq(sq, render = true) {
    this.focusSq = sq;
    if (this.cells[sq]) this.grid.setAttribute('aria-activedescendant', this.cells[sq].id);
    if (render) this.render();
  }

  pieceName(sq) {
    const p = this.pieces[sq];
    return p ? PIECE_NAMES[p.type] : '';
  }

  onKey(e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const [c, r] = this.pos(this.focusSq);
    const go = (nc, nr) => this.setFocusSq(this.squareAt(Math.max(0, Math.min(7, nr)), Math.max(0, Math.min(7, nc))));
    const rankRow = (rank) => (this.orientation === 'w' ? 8 - rank : rank - 1);
    const fileCol = (f) => (this.orientation === 'w' ? f : 7 - f);
    let handled = true;
    switch (e.key) {
      case 'ArrowLeft': go(c - 1, r); break;
      case 'ArrowRight': go(c + 1, r); break;
      case 'ArrowUp': go(c, r - 1); break;
      case 'ArrowDown': go(c, r + 1); break;
      case 'Home': go(fileCol(0), r); break;
      case 'End': go(fileCol(7), r); break;
      case 'PageUp': go(c, rankRow(8)); break;
      case 'PageDown': go(c, rankRow(1)); break;
      case 'Enter':
      case ' ':
        if (!e.repeat) this.activate(this.focusSq);
        break;
      case 'Escape':
        if (this.selected) {
          this.clearSelection();
          this.announce('Selection cleared');
        } else handled = false;
        break;
      default:
        handled = false;
    }
    if (handled) {
      this.grid.classList.add('kbd');
      e.preventDefault();
      // keep main.js's document-level ←/→ (move navigation) from firing while the board has focus
      e.stopPropagation();
    }
  }

  /** Enter/Space on a square: same path as a click. */
  activate(sq) {
    if (this.opts.onTap?.(sq)) return;
    if (this.selected && this.targetSqs.includes(this.landing(this.selected, sq))) {
      const from = this.selected;
      const to = this.landing(from, sq);
      this.clearSelection();
      this.opts.onMove(from, to, { dragged: false });
      return;
    }
    if (this.selected === sq) {
      this.clearSelection();
      this.announce('Selection cleared');
      return;
    }
    if (this.pieces[sq] && this.opts.canSelect(sq)) {
      this.select(sq);
      const n = this.targetSqs.length;
      this.announce(`${this.pieceName(sq)} on ${sq} selected. ${n ? `${n} legal move${n > 1 ? 's' : ''}: ${this.targetSqs.join(', ')}` : 'No legal moves'}`);
      return;
    }
    if (this.selected) {
      this.announce(`${this.pieceName(this.selected)} on ${this.selected} can't move to ${sq}`);
      return;
    }
    this.announce(this.pieces[sq] ? `You can't move the ${this.pieceName(sq)} on ${sq} now` : `${sq} is empty`);
  }

  onDown(e) {
    if (e.button === 2) {
      const from = this.squareFromPoint(e.clientX, e.clientY);
      if (from) this.pen = { from, to: null, color: penColor(e) };
      return;
    }
    if (e.button !== 0) return;
    this.wipe();
    this.grid.classList.remove('kbd');
    const sq = this.squareFromPoint(e.clientX, e.clientY);
    if (!sq) return;
    this.setFocusSq(sq, false);
    if (this.opts.onTap?.(sq)) return;
    if (this.selected && this.targetSqs.includes(this.landing(this.selected, sq))) {
      const from = this.selected;
      const to = this.landing(from, sq);
      this.clearSelection();
      this.opts.onMove(from, to, { dragged: false });
      return;
    }
    if (this.pieces[sq] && this.opts.canSelect(sq)) {
      e.preventDefault();
      this.select(sq);
      this.drag = { from: sq, x: e.clientX, y: e.clientY, ghost: null };
    } else this.clearSelection();
  }

  onPointerMove(e) {
    if (this.pen) {
      const to = this.squareFromPoint(e.clientX, e.clientY);
      if (to !== this.pen.to) {
        this.pen.to = to === this.pen.from ? null : to;
        this.renderArrows();
      }
    }
    const d = this.drag;
    if (!d) return;
    // Right click while holding a piece puts it back. A second button arrives as a move, not as a press.
    if (e.buttons & 2) return this.dropDrag();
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

  /** The king put on its own rook means castling, as people are used to from other sites. */
  landing(from, sq) {
    const k = this.pieces[from];
    const r = this.pieces[sq];
    if (k?.type !== 'k' || r?.type !== 'r' || r.color !== k.color || from[1] !== sq[1]) return sq;
    const to = (sq > from ? 'g' : 'c') + from[1];
    return this.targetSqs.includes(to) ? to : sq;
  }

  dropDrag() {
    if (!this.drag) return;
    this.drag.ghost?.remove();
    this.drag = null;
    this.clearSelection();
  }

  onUp(e) {
    if (this.pen && e.button !== 2) this.pen = null;
    if (this.pen) {
      const { from, color } = this.pen;
      const to = this.squareFromPoint(e.clientX, e.clientY);
      this.pen = null;
      if (to) this.stroke(from, to, color);
      this.renderArrows();
      return;
    }
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    if (!d.ghost) return;
    d.ghost.remove();
    const sq = this.landing(d.from, this.squareFromPoint(e.clientX, e.clientY));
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
