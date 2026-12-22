// How the bot picks its move for a given rating.
import { Chess } from '../vendor/chess.js';
import { moveToUci, moverWin } from './analysis.js';

function scoreForMover(score, stm) {
  let v;
  if (score.mate !== undefined) v = score.mate > 0 ? 3000 - score.mate * 10 : -3000 - score.mate * 10;
  else v = score.cp;
  return stm === 'w' ? v : -v;
}

function weightedPick(items) {
  const total = items.reduce((s, i) => s + i.w, 0);
  let r = Math.random() * total;
  for (const it of items) {
    r -= it.w;
    if (r <= 0) return it.v;
  }
  return items[items.length - 1].v;
}

export function chooseBotMove(result, fen, params) {
  const chess = new Chess(fen);
  const legal = chess.moves({ verbose: true });
  if (!legal.length) return null;
  const stm = chess.turn();

  // Sometimes it plays "like a human": a plausible but uncalculated move.
  if (params.random > 0 && Math.random() < params.random) {
    const items = legal.map((m) => {
      let w = 1;
      if (m.captured) w += 2;
      if (m.san.includes('+')) w += 1;
      if (m.piece === 'k' && !/[kq]/.test(m.flags)) w *= 0.3;
      return { v: moveToUci(m), w };
    });
    return weightedPick(items);
  }

  const lines = (result?.lines || []).filter((l) => l.move);
  if (!lines.length) return result?.bestmove || moveToUci(legal[0]);
  const scored = lines.map((l) => ({ move: l.move, s: scoreForMover(l.score, stm) }));
  const best = Math.max(...scored.map((x) => x.s));
  const temp = Math.max(1, params.temp);
  return weightedPick(scored.map((x) => ({ v: x.move, w: Math.exp((x.s - best) / temp) })));
}

const MOST_GUESSES = 5;
/**
 * Read my mind: is this reply one you could see coming? Either it stands out from the other moves, or it is a sound
 * capture or check that is not a plain recapture. The longer I have not asked, the less it has to stand out.
 */
export function guessable({ chess, lines, uci, ply, last = 0, asked = 0, prev = null }) {
  const since = ply - (last || 2);
  if (asked >= MOST_GUESSES || ply < 6 || since < 6 || chess.moves().length < 5) return false;
  const to = uci.slice(2, 4);
  if (prev?.captured && prev.to === to) return false;
  const me = chess.turn();
  const win = (l) => moverWin(me, l.score);
  const best = lines[0];
  const mine = lines.find((l) => l.move === uci);
  if (!best || !mine || win(best) - win(mine) > 4) return false; // a slip of mine is nobody's to guess
  const m = chess.moves({ verbose: true }).find((x) => moveToUci(x) === uci);
  if (m.captured || /[+#]/.test(m.san)) return true;
  return mine === best && !!lines[1] && win(best) - win(lines[1]) >= Math.max(1.5, 8 - since / 2);
}
