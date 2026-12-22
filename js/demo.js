// The short game on the front page: what a review looks like, played out on a real board.
import { Chess } from '../vendor/chess.js';
import { Board } from './board.js';
import { CLASS_INFO } from './analysis.js';
import { cheer, topple } from './fx.js';

export const OPENING = ['e4', 'e5', 'Nf3', 'd6', 'Bc4', 'Bg4', 'Nc3'];
export const STEPS = [
  { say: 'An old trap, older than me. Black has just pinned the knight on f3 and feels safe.' },
  { san: 'g6', cls: 'mistake', say: 'Too slow. The pin looks solid. It isn\'t.' },
  { san: 'Nxe5', cls: 'brilliant', say: 'The pinned knight moves anyway. The queen is bait.' },
  { san: 'Bxd1', cls: 'blunder', say: 'Took the bait. Letting her go costs one pawn. This costs the king.' },
  { san: 'Bxf7+', cls: 'best', say: 'Check, and there is only one square to run to.' },
  { san: 'Ke7', say: 'This one.' },
  { san: 'Nd5#', cls: 'best', say: 'Mate. Three small pieces did it, without a queen.' },
];

export function runDemo({ boardEl, sayEl, button }) {
  const board = new Board(boardEl, { canSelect: () => false, targets: () => [], onMove: () => {} });
  board.grid.tabIndex = -1; // a picture of a game, not something to play on
  let c;
  let at;
  let timer = 0;
  const label = () => { button.textContent = timer ? 'Pause' : at === STEPS.length - 1 ? 'Play it again' : 'Go on'; };
  const show = () => {
    const s = STEPS[at];
    const mv = s.san ? c.move(s.san) : null;
    const check = c.inCheck() ? c.board().flat().find((p) => p && p.type === 'k' && p.color === c.turn()).square : null;
    board.setPosition(c.fen(), { lastMove: mv, checkSq: check, anim: !!mv });
    board.setBadge(s.cls ? { sq: mv.to, cls: s.cls } : null);
    const info = CLASS_INFO[s.cls];
    sayEl.innerHTML = `${mv ? `<b>${info ? `<i style="background:${info.color}">${info.icon}</i>` : ''}${mv.san}${info ? ` <small>${info.label}</small>` : ''}</b>` : '<b>Your move, Black</b>'}<span>${s.say}</span>`;
    if (c.isCheckmate()) { topple(board, check); setTimeout(() => cheer(boardEl), 500); }
  };
  const reset = () => {
    c = new Chess();
    for (const m of OPENING) c.move(m);
    at = 0;
    show();
  };
  const tick = () => {
    at++;
    show();
    timer = at < STEPS.length - 1 ? setTimeout(tick, 2900) : 0;
    label();
  };
  const play = () => {
    if (at === STEPS.length - 1) reset();
    timer = setTimeout(tick, 1600);
    label();
  };
  button.onclick = () => {
    if (!timer) return play();
    clearTimeout(timer);
    timer = 0;
    label();
  };
  reset();
  label();
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) play();
}
