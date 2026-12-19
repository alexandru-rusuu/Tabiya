// How the bot picks its move for a given rating.
import { Chess } from '../vendor/chess.js';
import { moveToUci } from './analysis.js';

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
