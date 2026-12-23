// The report somebody would want before playing you: which squares you lose things on, which openings go
// wrong, what the clock does to you. accounts.js brings the games, scout.js draws the page.
import { Chess } from '../vendor/chess.js';
import { classify, detectSacrifice, moverWin, accuracyFromLoss } from './analysis.js';
import { bookLookup } from './openings.js';
import { buildRecord } from './history.js';
import { moveToUci, uciToObj, safeMove, findKing, VAL } from './chesslib.js';
import { analyzeMove } from './motifs.js';
import { decisions, level } from './estimate.js';

const QUICK = { depth: 10, multipv: 1, movetime: 1200 };
const SURE = { depth: 14, multipv: 3, movetime: 3000 };

/**
 * Grades one game on one engine. A quick look at every position, then a proper one wherever it seems to go wrong,
 * so nobody is accused of a blunder on a shallow guess.
 */
export async function gradeGame(game, engine, stopped = () => false) {
  const { moves, color } = game;
  const fens = [...moves.map((m) => m.before), moves[moves.length - 1].after];
  const end = new Chess(fens[fens.length - 1]);
  const final = end.isCheckmate() ? { mate: end.turn() === 'b' ? 1 : -1 } : end.isGameOver() ? { cp: 0 } : null;
  const lines = [];
  const look = async (i, how) => { if (!(final && i === fens.length - 1)) lines[i] = (await engine.analyze(fens[i], how))?.lines || lines[i]; };
  const at = (i) => (i === fens.length - 1 && final) || lines[i]?.[0]?.score || null;
  for (let i = 0; i < fens.length && !stopped(); i++) await look(i, QUICK);
  for (let i = 0; i < moves.length && !stopped(); i++) {
    if (moves[i].color !== color || !at(i) || !at(i + 1)) continue;
    if (moverWin(color, at(i)) - moverWin(color, at(i + 1)) < 8) continue;
    await look(i, SURE);
    await look(i + 1, SURE);
  }
  if (stopped()) return null;

  const history = [];
  const sans = moves.map((m) => m.san);
  let opening = null;
  for (let i = Math.min(moves.length, 24); i > 0 && !opening; i--) opening = bookLookup(sans.slice(0, i));
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    const e = { by: m.color === color ? 'user' : 'coach', color: m.color, san: m.san, uci: moveToUci(m), from: m.from, to: m.to, fenBefore: m.before, fenAfter: m.after, move: m, cls: null, evalAfter: at(i + 1) };
    history.push(e);
    if (e.by !== 'user' || !lines[i]?.length || !e.evalAfter) continue;
    const post = lines[i + 1]?.[0] || null;
    const prev = history[i - 1];
    Object.assign(e, classify({
      color, uci: e.uci, pre: { fen: m.before, lines: lines[i] }, postScore: e.evalAfter, isBook: i < 24 && !!bookLookup(sans.slice(0, i + 1)), sacrifice: detectSacrifice(m.before, m, post),
      prevWin: i >= 2 ? moverWin(color, history[i - 2].evalAfter) : null, legalCount: new Chess(m.before).moves().length, isRecapture: !!(prev?.move.captured && m.captured && prev.to === m.to),
    }), { pre: { lines: lines[i] } });
  }
  const mine = history.filter((e) => e.cls);
  const counts = {};
  for (const e of mine) counts[e.cls] = (counts[e.cls] || 0) + 1;
  const res = end.isCheckmate() ? (end.turn() === 'b' ? '1-0' : '0-1') : game.result;
  const rec = buildRecord({
    id: game.id, rating: 1200, userColor: color, result: !res ? 'open' : res === '1/2-1/2' ? 'draw' : (res === '1-0') === (color === 'w') ? 'win' : 'lose',
    reason: end.isCheckmate() ? 'Checkmate' : 'imported game', opening, pgn: game.pgn, history, date: game.date, counts,
    acc: mine.length ? mine.reduce((s, e) => s + accuracyFromLoss(e.cls === 'book' ? 0 : e.loss), 0) / mine.length : null,
  });
  for (const k of rec.mistakes) k.reply = (lines[k.ply + 1]?.[0]?.pv || []).slice(0, 7);
  return { ...rec, opponent: (color === 'w' ? game.black : game.white).slice(0, 40), link: game.link, elo: game.rating, speed: game.speed, clocks: game.clocks };
}

/** What a mistake cost: { sq, piece, how }: where the punishment lands, what falls, and the trick that does it. */
export function damage(k) {
  const c = new Chess(k.fen);
  const m = safeMove(c, uciToObj(k.uci));
  if (!m) return null;
  const me = m.color;
  const after = c.fen();
  const king = findKing(c, me);
  const line = [];
  for (const u of k.reply || []) { const x = safeMove(c, uciToObj(u)); if (!x) break; line.push(x); }
  const how = line[0] ? analyzeMove(after, line[0], { lastMove: m }).motifs.map((x) => x.t).find((t) => HOW[t]) || null : null;
  if (c.isCheckmate() && c.turn() === me) return { sq: findKing(c, me), piece: 'k', how: 'mate' };
  // What is gone when the dust settles: even trades cancel out, and so does a piece that can be taken back at once.
  const lost = line.filter((x) => x.color !== me && x.captured).map((x) => ({ sq: x.to, piece: x.captured }));
  const won = [m, ...line].filter((x) => x.color === me && x.captured).map((x) => VAL[x.captured]);
  const last = line[line.length - 1];
  if (last && last.color !== me && last.captured && c.moves({ verbose: true }).some((x) => x.to === last.to)) won.push(VAL[last.piece]);
  const net = lost.reduce((t, x) => t + VAL[x.piece], 0) - won.reduce((t, x) => t + x, 0);
  if (net > 0) {
    const left = [...lost];
    for (const v of won) { const i = left.findIndex((x) => VAL[x.piece] === v); if (i >= 0) left.splice(i, 1); }
    const worst = (left.length ? left : lost).reduce((x, y) => (VAL[y.piece] > VAL[x.piece] ? y : x));
    return { sq: worst.sq, piece: worst.piece, how: how || (line[0].captured && line[0].to === worst.sq ? 'taken' : null) };
  }
  return { sq: line.some((x) => x.color !== me && x.san.includes('+')) ? king : m.to, piece: null, how: null };
}

export const HOW = {
  mate: 'They get mated', fork: 'Forks', pin: 'Pins', skewer: 'Skewers', discovered: 'Discovered attacks', discoveredCheck: 'Discovered attacks', doubleCheck: 'Discovered attacks',
  trap: 'Trapped pieces', removeDefender: 'A missing guard', taken: 'Things left hanging',
};
const PLAN = { 'They get mated': 'Go for the king', Forks: 'Fork them', Pins: 'Pin something', Skewers: 'Skewer them', 'Discovered attacks': 'Hide one attack behind another', 'Trapped pieces': 'Set a trap', 'A missing guard': 'Take the guard first', 'Things left hanging': 'Wait for presents' };
/** The place on this site that treats it: [practice theme or lesson square, what the button says]. */
const CURE = {
  mate: ['c6', 'Tuck him in'], fork: ['practice/fork', 'Practise forks'], pin: ['practice/pin', 'Practise pins'], skewer: ['practice/skewer', 'Practise skewers'],
  discovered: ['practice/discovered', 'Practise discovered attacks'], discoveredCheck: ['practice/discovered', 'Practise discovered attacks'], doubleCheck: ['f5', 'The double check lesson'],
  trap: ['practice/trap', 'Practise trapped pieces'], removeDefender: ['practice/removeDefender', 'Practise removing the guard'], taken: ['practice/free', 'Practise free pieces'],
};
const NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
const POINT = { win: 1, draw: 0.5, lose: 0 };

/** Everything the page shows. recs: graded games. Findings only appear with enough moves behind them. */
export function report(recs) {
  const moments = [];
  const all = [];
  const heat = {};
  for (const g of recs) {
    const ds = decisions(g);
    for (const d of ds) all.push({ ...d, clock: g.clocks ? g.clocks[d.ply - 2] ?? 1 : null });
    for (const k of g.mistakes) {
      const d = damage(k);
      if (!d) continue;
      moments.push({ ...k, ...d, game: g, clock: g.clocks?.[k.ply - 2] ?? null });
      if (d.piece) heat[d.sq] = (heat[d.sq] || 0) + Math.min(40, k.loss);
    }
  }
  moments.sort((a, b) => b.loss - a.loss);
  // A single small slip somewhere is noise; the map shows where it keeps happening.
  const peak = Math.max(0, ...Object.values(heat));
  for (const s of Object.keys(heat)) if (heat[s] < peak * 0.2) delete heat[s];
  const points = recs.filter((g) => g.result in POINT);
  const out = {
    games: recs.length, moves: all.length, moments, heat, findings: [],
    score: points.length ? mean(points.map((g) => POINT[g.result])) : null, elo: [...recs].sort((a, b) => b.date - a.date).find((g) => g.elo)?.elo || null,
    w: recs.filter((g) => g.result === 'win').length, d: recs.filter((g) => g.result === 'draw').length, l: recs.filter((g) => g.result === 'lose').length,
  };
  const add = (key, title, text, list = [], cure = null) => out.findings.push({ key, title, text, moments: list, cure });

  // The square
  const [sq, sum] = Object.entries(heat).sort((a, b) => b[1] - a[1])[0] || [];
  const there = moments.filter((k) => k.sq === sq && k.piece);
  out.square = there.length >= 2 ? sq : null;
  if (out.square) {
    const what = [...new Set(there.map((k) => k.piece).filter(Boolean))].map((p) => NAMES[p]);
    add('square', `Aim at ${sq}`, `It went wrong there ${times(there.length)}, more than on any other square.${what.length ? ` What fell: ${what.join(', ')}.` : ''}`, there);
  }

  // The trick
  const tricks = {};
  for (const k of moments) if (k.how) (tricks[HOW[k.how]] ||= []).push(k);
  const [name, hit] = Object.entries(tricks).sort((a, b) => b[1].length - a[1].length)[0] || [];
  if (hit?.length >= 3) {
    const text = { [HOW.mate]: `The king was mated, or about to be, ${times(hit.length)}. Bring your pieces to that side.`, [HOW.taken]: `${cap(times(hit.length))} something stood where it could simply be taken. Keep making threats and wait.` }[name]
      || `They missed ${hit.length} of them. Set one up and see if it is noticed.`;
    add('trick', PLAN[name] || name, text, hit, CURE[hit[0].how]);
  }

  // The clock: the same person, with time and without it
  const timed = all.filter((d) => d.clock != null);
  const low = timed.filter((d) => d.clock < 0.15);
  const calm = timed.filter((d) => d.clock >= 0.15);
  if (low.length >= 15 && calm.length >= 30) {
    const x = mean(low.map((d) => d.loss)) / Math.max(0.5, mean(calm.map((d) => d.loss)));
    const list = moments.filter((k) => k.clock != null && k.clock < 0.15);
    if (x >= 1.4) add('clock', 'Let the clock do it', `With little time left, each move costs them ${x >= 1.9 ? `about ${Math.round(x)} times as much as` : 'half as much again as'} before. Keep the position full.`, list);
    else if (x <= 0.8) add('clock', 'Do not count on the clock', 'Short of time they play as well as ever, even a little better. Win it earlier.', []);
  }

  // Won games that were not won
  const up = recs.filter((g) => decisions(g).some((d) => d.best >= 90));
  const slipped = up.filter((g) => g.result === 'draw' || g.result === 'lose');
  if (up.length >= 4 && slipped.length >= 2 && slipped.length / up.length >= 0.25) {
    const list = moments.filter((k) => slipped.includes(k.game));
    add('winning', 'Never resign', `They had ${up.length} games in their pocket and let ${slipped.length} of them go. Stay in it.`, list, ['g8', 'Winning a won game']);
  }

  // Openings, from where they stand after ten moves
  out.openings = openings(recs);
  const bad = out.openings.filter((o) => o.n >= 3 && o.after != null && o.after <= 42).sort((a, b) => a.after - b.after)[0];
  if (bad) {
    const list = moments.filter((k) => bad.recs.includes(k.game) && k.ply < 24);
    add('opening', `Give them the ${bad.name}`, `As ${bad.color === 'w' ? 'White' : 'Black'} they stand worse after ten moves, and scored ${half(bad.points)} out of ${bad.n}.`, list, ['b6', 'Get everybody out']);
  }

  // The part of the game that lags behind the rest
  const lv = level(recs);
  out.skills = lv?.skills || [];
  if (lv?.focus && lv.focus.key !== 'winning') {
    const plan = { opening: ['Start quickly', 'They lose more in the first moves than the rest of their play deserves.'], middle: ['Keep the pieces on', 'The full board is where they lose their way.'], ending: ['Trade down', 'The ending is the weakest part of their game. Take everything off and walk your king in.'], punish: ['Take risks', 'When you slip, they often do not see it.'], slip: ['Hit twice', 'One mistake of theirs tends to bring the next one. Do not slow down after the first.'] }[lv.focus.key];
    if (plan) add('focus', ...plan, [], [lv.focus.go, 'The lesson for it']);
  }
  const order = ['opening', 'square', 'trick', 'focus', 'clock', 'winning'];
  out.findings.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  return out;
}
const times = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const half = (p) => `${p >= 1 || p === 0 ? Math.floor(p) : ''}${p % 1 ? '½' : ''}`;

/** Per colour and opening family: games, points, and the winning chances after ten moves each. */
export function openings(recs) {
  const by = new Map();
  for (const g of recs) {
    const name = (g.opening || 'Own way').split(':')[0];
    const key = `${g.userColor}${name}`;
    if (!by.has(key)) by.set(key, { color: g.userColor, name, n: 0, points: 0, ends: [], recs: [] });
    const o = by.get(key);
    o.n++;
    o.points += POINT[g.result] || 0;
    const ev = g.ev[Math.min(19, g.ev.length - 1)];
    if (ev) o.ends.push(moverWin(g.userColor, ev));
    o.recs.push(g);
  }
  return [...by.values()].map(({ ends, ...o }) => ({ ...o, after: ends.length ? mean(ends) : null })).sort((a, b) => b.n - a.n);
}

// ---------------------------------------------------------------- the last few reports stay on the device
const KEY = 'tabiya.scout.v1';
const KEEP = 4;
export function loadFiles() {
  try { const f = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(f) ? f.filter((x) => x?.name && Array.isArray(x.recs)) : []; } catch { return []; }
}
export function saveFile(file) {
  let files = [file, ...loadFiles().filter((f) => f.site !== file.site || f.name.toLowerCase() !== file.name.toLowerCase())].slice(0, KEEP);
  while (files.length) {
    try { localStorage.setItem(KEY, JSON.stringify(files)); return; } catch { files = files.slice(0, -1); } // full: the oldest goes
  }
}
export function dropFile(site, name) {
  try { localStorage.setItem(KEY, JSON.stringify(loadFiles().filter((f) => f.site !== site || f.name !== name))); } catch { /* nothing to forget then */ }
}
