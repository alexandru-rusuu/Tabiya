// "You played like 1320": a rating from the moves alone, and what to work on.
// Every constant here was fitted on 6,521 sides of rated Lichess rapid and classical games (November 2026)
// that Lichess had analysed. How, and how far off it is: docs/estimate.md.
import { Chess } from '../vendor/chess.js';
import { moverWin, mateFor } from './analysis.js';
import { phase } from './chesslib.js';
import { bookLookup } from './openings.js';

export const MIN_MOVES = 8; // fewer real decisions than this say nothing
const LEVEL_GAMES = 20;
const START = { cp: 18 };

// Average winning chances lost per move, by phase -> a score; the score -> a rating, with its spread.
const FIT = { base: 1825, o: -64.1, m: -26.7, e: -6.1, long: 5.52, a: 1106, b: 0.2598, sd: 720 };
const TYPICAL = { o: 5, m: 6, e: 6 };
const PRIOR = { mean: 1300, sd: 450 }; // before I have seen a move of yours

/**
 * Your decisions in a game: { ply, san, loss, best, ph, gift, slip }. loss: winning chances given away (0-100).
 * Book moves, moves played with a hint, and positions already decided don't count. A mistake you took back does.
 */
export function decisions(rec) {
  const sans = rec.moves ? rec.moves.split(' ') : [];
  const c = new Chess();
  const out = [];
  let last = null; // your previous move: { after: your chances after it, loss }
  let sinceSlip = 9;
  for (let i = 0; i < sans.length; i++) {
    const color = c.turn();
    const ph = phase(c)[0];
    try { c.move(sans[i]); } catch { break; }
    if (color !== rec.userColor) continue;
    const pre = i ? rec.ev?.[i - 1] : START;
    const post = c.isCheckmate() ? { mate: color === 'w' ? 1 : -1 } : rec.ev?.[i];
    if (!pre || !post) { last = null; continue; }
    const best = moverWin(color, pre);
    const after = moverWin(color, post);
    let loss = Math.max(0, best - after);
    if (mateFor(color, pre) && mateFor(color, post)) loss = Math.min(loss, 1);
    for (const r of rec.retried || []) if (r.ply === i) loss = Math.max(loss, r.loss);
    const book = i < 24 && bookLookup(sans.slice(0, i + 1));
    if (i >= (rec.from || 0) && !book && best >= 4 && best <= 96 && !rec.helped?.includes(i)) {
      out.push({ ply: i, san: sans[i], loss, best, ph, gift: !!last && best - last.after >= 10, slip: sinceSlip < 2 });
    }
    sinceSlip = loss >= 10 ? 0 : sinceSlip + 1;
    last = { after };
  }
  return out;
}

/** One game as a single noisy reading of a rating. */
function reading(list) {
  let z = FIT.base + FIT.long * Math.min(list.length, 40);
  for (const p of 'ome') {
    const l = list.filter((d) => d.ph === p);
    z += FIT[p] * ((l.reduce((s, d) => s + d.loss, 0) + TYPICAL[p] * 4) / (l.length + 4));
  }
  return (z - FIT.a) / FIT.b;
}

const round = (r) => Math.round(Math.max(400, Math.min(2600, r)) / 10) * 10;

/** Readings of one or more games -> { rating, lo, hi }. The truth is between lo and hi about two times out of three. */
function pool(readings) {
  const n = readings.length;
  const v = 1 / (1 / PRIOR.sd ** 2 + n / FIT.sd ** 2);
  const m = v * (PRIOR.mean / PRIOR.sd ** 2 + readings.reduce((a, b) => a + b, 0) / FIT.sd ** 2);
  const sd = Math.sqrt(v);
  return { rating: round(m), lo: round(m - sd), hi: round(m + sd) };
}

/** What one game looked like, or null when there is too little to go on. worst: the move that cost most. */
export function rateGame(rec) {
  const list = decisions(rec);
  if (list.length < MIN_MOVES) return null;
  const out = pool([reading(list)]);
  const w = list.reduce((a, b) => (b.loss > a.loss ? b : a));
  if (w.loss >= 10) out.worst = { ply: w.ply, san: w.san, without: pool([reading(list.map((d) => (d === w ? { ...d, loss: 0 } : d)))]).rating };
  return out;
}

// Average loss of people rated r is exp(a + b * r) in each of these; sd is relative, for one move.
export const SKILLS = [
  { key: 'opening', name: 'Opening', a: 2.5841, b: -0.000848, sd: 2.07, of: (d) => d.ph === 'o', tip: 'The first ten moves cost you more than they should.', go: 'b6' },
  { key: 'middle', name: 'Middlegame', a: 2.6683, b: -0.000571, sd: 2.3, of: (d) => d.ph === 'm', tip: 'You lose most when the board is full. Look for what is loose before every move.', go: 'g3' },
  { key: 'ending', name: 'Ending', a: 2.0546, b: -0.000437, sd: 3.26, of: (d) => d.ph === 'e', tip: 'With few pieces left, one step of the king decides. That can be learned.', go: 'a7' },
  { key: 'punish', name: 'Taking gifts', a: 3.0743, b: -0.00045, sd: 1.49, of: (d) => d.gift, tip: 'The other side slips and you play on as if nothing happened. Ask what their last move left behind.', go: 'a3' },
  { key: 'slip', name: 'After a slip', a: 2.7883, b: -0.000501, sd: 1.7, of: (d) => d.slip, tip: 'One mistake brings the next. After a bad move, sit on your hands and look at the board as if it were new.', go: 'd3' },
  { key: 'winning', name: 'Winning won games', a: 2.8697, b: -0.00071, sd: 4.03, of: (d) => d.best >= 80, tip: 'You get the better game and let it go again. Trade pieces and keep it simple.', go: 'g8' },
];

/**
 * Your level over the last games, and how each part of your play compares with people of that rating.
 * skills: { key, name, n, ratio, verdict: better | even | worse | few }; focus: the clearest weak spot, or null.
 */
export function level(games) {
  const lists = games.filter((g) => !g.from).slice(-LEVEL_GAMES).map(decisions).filter((l) => l.length >= MIN_MOVES);
  if (!lists.length) return null;
  const out = { ...pool(lists.map(reading)), games: lists.length };
  const all = lists.flat();
  out.skills = SKILLS.map((s) => {
    const l = all.filter(s.of);
    const ratio = l.length ? l.reduce((t, d) => t + d.loss, 0) / l.length / Math.exp(s.a + s.b * out.rating) : 1;
    const z = (ratio - 1) / (s.sd / Math.sqrt(l.length || 1));
    return { key: s.key, name: s.name, n: l.length, ratio, z, verdict: l.length < 12 ? 'few' : z > 1 ? 'worse' : z < -1 ? 'better' : 'even' };
  });
  const weak = out.skills.filter((s) => s.verdict === 'worse').sort((a, b) => b.z - a.z)[0];
  out.focus = weak ? SKILLS.find((s) => s.key === weak.key) : null;
  return out;
}

/** Ten squares from 400 to 2400: the likely range is lit, and `face` stands on the estimate. */
export function bandHTML({ rating, lo, hi }, face) {
  const at = (r) => Math.max(0, Math.min(100, ((r - 400) / 2000) * 100));
  return `<div class="band" role="img" aria-label="About ${rating}, probably between ${lo} and ${hi}"><div class="band-row">${Array.from({ length: 10 }, (_, i) => `<i class="${i % 2 ? 'l' : 'd'}"></i>`).join('')}<u style="left:${at(lo)}%;right:${100 - at(hi)}%"></u><span style="left:${at(rating)}%">${face}</span></div><div class="band-n"><small>400</small><small>1400</small><small>2400</small></div></div>`;
}
