#!/usr/bin/env node
// Calibrates Tabiya's rating slider with real games.
//
//   node scripts/calibrate.mjs [--set before|after] [--levels 400,800,...] [--games 24]
//                              [--concurrency 8] [--nodes 150000] [--fit-only] [--parallel N]
//
// "Tabiya at rating R" is reproduced exactly as the app plays it (main.js botTurn):
//   the same Stockfish 19 lite single-threaded WASM build the browser loads, Hash 32,
//   one engine per game that keeps its hash between moves (no ucinewgame), `position fen`,
//   `go depth D movetime 6000` with MultiPV from botParams(R), the same info-line parsing as
//   js/engine.js, and the real chooseBotMove() from js/bot.js.
//
// It plays reference opponents of known strength:
//   * Stockfish 19 (full NNUE, single thread) with UCI_LimitStrength + UCI_Elo. Stockfish's
//     UCI_Elo is calibrated to the CCRL 40/4 scale (range 1320..3190) at 60s+0.6s on native
//     hardware. Here it gets a fixed node budget (--nodes, x3 for anchors >= 2500) so results do
//     not depend on CPU load. With UCI_LimitStrength, Stockfish commits to its (randomised) move
//     at iteration depth 1 + skill level, so as long as the budget reaches that depth the anchor
//     plays exactly as in its calibration; only the strongest anchors (skill level >= ~14) are
//     cut short by the budget, play below nominal, and make Tabiya's top ratings look too HIGH.
//   * Below Stockfish's 1320 floor: a random-legal-move player and a 1-ply greedy material
//     player. Their ratings are not fixed; they are fitted from the games like everything else,
//     linked to the Stockfish scale through Tabiya levels that play both.
//
// NOTE: CCRL/UCI_Elo numbers are an engine scale. They are not FIDE, chess.com or lichess
// ratings; at the low end engine-scale and human online ratings can differ by hundreds of points.
//
// Ratings are estimated with a joint maximum-likelihood (Bradley-Terry / logistic Elo) fit over
// all games, with the Stockfish anchors fixed at their nominal UCI_Elo. Each Tabiya level plays
// chunks of 4 games (2 openings x 2 colours) against an anchor that is chosen adaptively: after a
// chunk scoring >= 75% the next anchor is one step stronger, <= 25% one step weaker.
//
// Results are appended to docs/calibration-games.jsonl, so an interrupted run resumes where it
// stopped (finished games are never replayed).

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from '../vendor/chess.js';
import { chooseBotMove } from '../js/bot.js';
import { botParams as currentBotParams } from '../js/tabiya.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Same build as vendor/stockfish/stockfish-19-lite-single.{js,wasm} (identical .wasm; the npm copy of the
// .js loader runs under Node, the vendored one is treated as ESM because of package.json "type": "module").
const LITE = path.join(ROOT, 'node_modules/stockfish/bin/stockfish-19-lite-single.js');
const FULL = path.join(ROOT, 'node_modules/stockfish/bin/stockfish-19-single.js');
const OUT = path.resolve(ROOT, process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : 'docs/calibration-games.jsonl');

// ------------------------------------------------------------------ args
const args = Object.fromEntries(
  process.argv.slice(2).map((a, i, all) => (a.startsWith('--') ? [a.slice(2), all[i + 1]?.startsWith('--') || all[i + 1] === undefined ? true : all[i + 1]] : null)).filter(Boolean),
);
const SET = args.set || 'before';
const LEVELS = String(args.levels || (SET === 'before' ? '250,400,800,1200,1600,2000,2400,2800,3200' : '400,800,1200,1600,2000,2400')).split(',').map(Number);
const GAMES = Number(args.games || 24);
const CONCURRENCY = Number(args.concurrency || 8);
const REF_NODES = Number(args.nodes || 150000);
const TABIYA_MOVETIME = Number(args.movetime || 6000); // the app's cap; depth is what limits it in practice

/** botParams exactly as shipped before calibration (frozen here so the "before" set is reproducible). */
function originalBotParams(r) {
  if (r >= 3000) return { depth: 18, multipv: 1, random: 0, temp: 1 };
  const depth = r < 500 ? 1 : Math.max(1, Math.min(16, Math.round(1 + (r - 350) / 160)));
  const multipv = r < 1000 ? 6 : r < 1600 ? 5 : r < 2200 ? 4 : 3;
  const temp = Math.max(2, 300 * Math.exp(-(r - 300) / 520));
  const random = Math.max(0, 0.32 * Math.exp(-(r - 300) / 330));
  return { depth, multipv, random, temp };
}
// Any set other than "before" uses the botParams currently in js/tabiya.js (each game records its params).
const paramsFor = (set) => (set === 'before' ? originalBotParams : currentBotParams);

// ------------------------------------------------------------------ openings (balanced, both colours)
const OPENINGS = [
  'e4 e5 Nf3 Nc6', 'd4 d5 c4 e6', 'e4 c5 Nf3 d6', 'd4 Nf6 c4 g6', 'e4 e6 d4 d5',
  'c4 e5 Nc3 Nf6', 'e4 c6 d4 d5', 'Nf3 d5 g3 Nf6', 'd4 Nf6 c4 e6', 'e4 e5 Nf3 Nf6',
  'e4 c5 Nc3 Nc6', 'd4 d5 Nf3 Nf6',
];

// ------------------------------------------------------------------ anchors
const SF_LADDER = [1320, 1500, 1700, 1900, 2100, 2300, 2500, 2700, 2900, 3190];
const LADDER = ['random', 'greedy', ...SF_LADDER.map((e) => `sf${e}`)];
const fixedElo = (id) => (id.startsWith('sf') ? Number(id.slice(2)) : null);

// ------------------------------------------------------------------ UCI engine in a child process
class Uci {
  constructor(file) {
    this.proc = spawn(process.execPath, [file], { stdio: ['pipe', 'pipe', 'ignore'] });
    this.handlers = new Set();
    let buf = '';
    this.proc.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        for (const h of [...this.handlers]) h(line);
      }
    });
    this.proc.on('error', () => {});
  }
  send(c) { this.proc.stdin.write(`${c}\n`); }
  waitFor(pred, timeout = 0) {
    return new Promise((resolve) => {
      let timer;
      const h = (l) => { if (pred(l)) { clearTimeout(timer); this.handlers.delete(h); resolve(l); } };
      this.handlers.add(h);
      if (timeout) timer = setTimeout(() => { this.handlers.delete(h); resolve(null); }, timeout);
    });
  }
  async init(options = {}) {
    this.send('uci');
    if (!(await this.waitFor((l) => l === 'uciok', 30000))) throw new Error('engine did not start');
    this.send('setoption name Hash value 32'); // as js/engine.js
    for (const [k, v] of Object.entries(options)) this.send(`setoption name ${k} value ${v}`);
    this.send('isready');
    await this.waitFor((l) => l === 'readyok');
  }
  /** Mirrors js/engine.js _pump(): scores from WHITE's point of view, bound lines skipped. */
  async analyze(fen, { depth, multipv = 1, movetime = 0, nodes = 0 }) {
    const stm = fen.split(' ')[1];
    const lines = new Map();
    const onInfo = (line) => {
      if (!line.startsWith('info ') || !line.includes(' pv ')) return;
      const t = line.split(' ');
      const get = (key) => { const i = t.indexOf(key); return i >= 0 ? t[i + 1] : undefined; };
      if (t.includes('lowerbound') || t.includes('upperbound')) return;
      const k = Number(get('multipv') || 1);
      const d = Number(get('depth') || 0);
      const si = t.indexOf('score');
      if (si < 0) return;
      const kind = t[si + 1];
      const val = Number(t[si + 2]);
      let score = kind === 'mate' ? { mate: val } : { cp: val };
      if (stm === 'b') score = score.mate !== undefined ? { mate: -score.mate } : { cp: -score.cp };
      const pv = t.slice(t.indexOf('pv') + 1).filter(Boolean);
      lines.set(k, { move: pv[0], pv, score, depth: d });
    };
    this.handlers.add(onInfo);
    this.send(`setoption name MultiPV value ${multipv}`);
    this.send(`position fen ${fen}`);
    let go = 'go';
    if (depth) go += ` depth ${depth}`;
    if (movetime) go += ` movetime ${movetime}`;
    if (nodes) go += ` nodes ${nodes}`;
    this.send(go);
    let bm = await this.waitFor((l) => l.startsWith('bestmove'), (movetime || 60000) + 4000);
    if (!bm) { this.send('stop'); bm = await this.waitFor((l) => l.startsWith('bestmove'), 3000); }
    this.handlers.delete(onInfo);
    const bestmove = bm ? bm.split(' ')[1] : lines.get(1)?.move;
    return {
      fen,
      bestmove: bestmove && bestmove !== '(none)' ? bestmove : null,
      lines: [...lines.entries()].sort((a, b) => a[0] - b[0]).map((e) => e[1]),
    };
  }
  quit() { try { this.send('quit'); } catch {} setTimeout(() => this.proc.kill(), 200); }
}

// ------------------------------------------------------------------ players
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const toUci = (m) => m.from + m.to + (m.promotion || '');

async function makePlayer(id, set) {
  if (id === 'random') {
    return { id, strong: false, async move(chess) { const ms = chess.moves({ verbose: true }); return { uci: toUci(ms[Math.floor(Math.random() * ms.length)]) }; }, quit() {} };
  }
  if (id === 'greedy') {
    return {
      id, strong: false,
      async move(chess) {
        let best = -Infinity; let pick = [];
        for (const m of chess.moves({ verbose: true })) {
          let g = (m.captured ? VAL[m.captured] : 0) + (m.promotion ? VAL[m.promotion] - 1 : 0);
          if (m.san.endsWith('#')) g += 1000;
          g += Math.random() * 1e-3; // random tie-break
          if (g > best + 1e-2) { best = g; pick = [m]; } else if (Math.abs(g - best) <= 1e-2) pick.push(m);
        }
        return { uci: toUci(pick[Math.floor(Math.random() * pick.length)]) };
      },
      quit() {},
    };
  }
  if (id.startsWith('sf')) {
    const eng = new Uci(FULL);
    await eng.init({ UCI_LimitStrength: 'true', UCI_Elo: id.slice(2) });
    return {
      id, strong: true,
      async move(chess) {
        const res = await eng.analyze(chess.fen(), { nodes: Number(id.slice(2)) >= 2500 ? 3 * REF_NODES : REF_NODES });
        return { uci: res.bestmove, eval: res.lines[0]?.score };
      },
      quit() { eng.quit(); },
    };
  }
  // Tabiya at rating R: t<R>
  const r = Number(id.slice(1));
  const params = paramsFor(set)(r);
  const eng = new Uci(LITE);
  await eng.init();
  const p = {
    id, params, strong: params.random <= 0.08 && params.depth >= 4, thinkMs: [],
    async move(chess) {
      const fen = chess.fen();
      const t0 = Date.now();
      const res = await eng.analyze(fen, { depth: params.depth, multipv: params.multipv, movetime: TABIYA_MOVETIME });
      p.thinkMs.push(Date.now() - t0);
      return { uci: chooseBotMove(res, fen, params), eval: res.lines[0]?.score };
    },
    quit() { eng.quit(); },
  };
  return p;
}

// ------------------------------------------------------------------ a game
const whiteCp = (s) => (s.mate !== undefined ? (s.mate > 0 ? 10000 : -10000) : s.cp);
function materialDiff(chess) {
  let d = 0;
  for (const row of chess.board()) for (const sq of row) if (sq) d += (sq.color === 'w' ? 1 : -1) * VAL[sq.type];
  return d;
}

async function playGame(job) {
  const [wId, bId] = job.white === job.a ? [job.a, job.b] : [job.b, job.a];
  const white = await makePlayer(wId, job.set);
  const black = await makePlayer(bId, job.set);
  const chess = new Chess();
  for (const san of OPENINGS[job.opening].split(' ')) chess.move(san);
  const evalAdj = white.strong && black.strong;
  const evals = []; // white-POV cp from strong engines, one per ply
  let matStreak = 0;
  let result = null; let reason = '';
  try {
    while (!result) {
      if (chess.isCheckmate()) { result = chess.turn() === 'w' ? '0-1' : '1-0'; reason = 'mate'; break; }
      if (chess.isStalemate()) { result = '1/2-1/2'; reason = 'stalemate'; break; }
      if (chess.isInsufficientMaterial()) { result = '1/2-1/2'; reason = 'material'; break; }
      if (chess.isThreefoldRepetition()) { result = '1/2-1/2'; reason = 'threefold'; break; }
      if (chess.isDraw()) { result = '1/2-1/2'; reason = '50-move'; break; }
      if (chess.moveNumber() > 150) { result = '1/2-1/2'; reason = 'move-150'; break; }
      const side = chess.turn() === 'w' ? white : black;
      const { uci, eval: ev } = await side.move(chess);
      let mv = null;
      try { mv = uci && chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] }); } catch {}
      if (!mv) { result = chess.turn() === 'w' ? '0-1' : '1-0'; reason = `illegal ${uci}`; break; }
      // Early adjudication: |eval| > 800cp from both engines for 8 consecutive plies.
      if (evalAdj && ev) {
        evals.push(whiteCp(ev));
        const last = evals.slice(-8);
        if (last.length === 8 && (last.every((v) => v > 800) || last.every((v) => v < -800))) {
          result = last[0] > 0 ? '1-0' : '0-1'; reason = 'adjudicated-eval';
        }
      }
      // Games with weak players are played out, except a crushing material lead (15+) held 20 plies.
      const md = materialDiff(chess);
      matStreak = Math.abs(md) >= 15 ? (Math.sign(md) === Math.sign(matStreak) || !matStreak ? matStreak + Math.sign(md) : Math.sign(md)) : 0;
      if (!result && Math.abs(matStreak) >= 20) { result = matStreak > 0 ? '1-0' : '0-1'; reason = 'adjudicated-material'; }
    }
  } finally {
    white.quit(); black.quit();
  }
  const tab = [white, black].filter((p) => p.thinkMs);
  return {
    ...job, whiteId: wId, blackId: bId, result, reason, plies: chess.history().length,
    params: Object.fromEntries(tab.map((p) => [p.id, p.params])),
    think: Object.fromEntries(tab.map((p) => [p.id, { avg: Math.round(p.thinkMs.reduce((s, x) => s + x, 0) / Math.max(1, p.thinkMs.length)), max: Math.max(0, ...p.thinkMs), n: p.thinkMs.length }])),
    moves: chess.history({ verbose: true }).map(toUci).join(' '),
  };
}

// ------------------------------------------------------------------ results store + Elo fit
const loadGames = () => (fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
const key = (set, id) => (id.startsWith('t') ? `${set}:${id}` : id);

/** Score of player `p` in game g (1 / 0.5 / 0). */
function scoreOf(g, pid) {
  if (g.result === '1/2-1/2') return 0.5;
  const whiteWon = g.result === '1-0';
  return (g.whiteId === pid) === whiteWon ? 1 : 0;
}

/** Joint logistic-Elo MLE with Stockfish anchors fixed. 0.5-game virtual draw per pairing keeps 0%/100% finite. */
export function fitElo(games) {
  const pairs = new Map(); // "A|B" -> {n, s (score of A)}
  for (const g of games) {
    const A = key(g.set, g.a); const B = key(g.set, g.b);
    const k = A < B ? `${A}|${B}` : `${B}|${A}`;
    const first = A < B ? g.a : g.b;
    const e = pairs.get(k) || { n: 0, s: 0 };
    e.n += 1; e.s += scoreOf(g, first);
    pairs.set(k, e);
  }
  const players = new Set();
  for (const k of pairs.keys()) k.split('|').forEach((p) => players.add(p));
  const R = {};
  for (const p of players) R[p] = fixedElo(p) ?? 1200;
  const exp = (a, b) => 1 / (1 + 10 ** ((b - a) / 400));
  const C = Math.LN10 / 400;
  for (let it = 0; it < 500; it++) {
    for (const p of players) {
      if (fixedElo(p) !== null) continue;
      let grad = 0; let info = 0;
      for (const [k, e] of pairs) {
        const [A, B] = k.split('|');
        if (A !== p && B !== p) continue;
        const o = A === p ? B : A;
        const sp = (A === p ? e.s : e.n - e.s) + 0.25; const n = e.n + 0.5;
        const ex = exp(R[p], R[o]);
        grad += sp - n * ex; info += n * ex * (1 - ex);
      }
      if (info > 0) R[p] += Math.max(-200, Math.min(200, grad / (C * info)));
    }
  }
  // 95% CI for each free player, holding the others fixed (Fisher information).
  const out = {};
  for (const p of players) {
    let info = 0; let n = 0; let s = 0;
    for (const [k, e] of pairs) {
      const [A, B] = k.split('|');
      if (A !== p && B !== p) continue;
      const o = A === p ? B : A;
      const ex = exp(R[p], R[o]);
      info += e.n * ex * (1 - ex) * C * C;
      n += e.n; s += A === p ? e.s : e.n - e.s;
    }
    out[p] = { elo: Math.round(R[p]), ci: fixedElo(p) !== null ? 0 : Math.round(1.96 / Math.sqrt(Math.max(info, 1e-9))), n, score: s };
  }
  return out;
}

function printTable(games, set) {
  const fit = fitElo(games);
  const rows = [];
  for (const [p, v] of Object.entries(fit).sort((a, b) => a[1].elo - b[1].elo)) {
    const mine = games.filter((g) => key(g.set, g.a) === p || key(g.set, g.b) === p);
    const opp = {};
    for (const g of mine) {
      const pid = key(g.set, g.a) === p ? g.a : g.b; const o = pid === g.a ? g.b : g.a;
      opp[o] = opp[o] || [0, 0]; opp[o][0] += scoreOf(g, pid); opp[o][1] += 1;
    }
    const thinks = mine.map((g) => g.think?.[p.split(':')[1]]).filter(Boolean);
    const avgThink = thinks.length ? Math.round(thinks.reduce((s, t) => s + t.avg * t.n, 0) / thinks.reduce((s, t) => s + t.n, 0)) : '';
    const maxThink = thinks.length ? Math.max(...thinks.map((t) => t.max)) : '';
    rows.push(`${p.padEnd(14)} ${String(v.elo).padStart(5)} ±${String(v.ci).padEnd(4)} n=${String(v.n).padEnd(3)} ${(avgThink !== '' ? `think ${avgThink}/${maxThink}ms` : '').padEnd(20)} ${Object.entries(opp).map(([o, [s, n]]) => `${o}:${s}/${n}`).join(' ')}`);
  }
  console.log(`\n=== ${new Date().toLocaleTimeString()}  (${games.length} games, set=${set}) ===\n${rows.join('\n')}`);
}

// ------------------------------------------------------------------ scheduler
function semaphore(n) {
  let active = 0; const q = [];
  const next = () => { if (active < n && q.length) { active++; q.shift()(); } };
  return async (fn) => { await new Promise((r) => { q.push(r); next(); }); try { return await fn(); } finally { active--; next(); } };
}

function hash(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); }

/** Initial anchor guess for a Tabiya level: the ladder rung nearest its label (never above sf1320 below 1000). */
function initialAnchor(r) {
  if (r < 600) return LADDER.indexOf('greedy');
  let best = 2;
  for (let i = 2; i < LADDER.length; i++) if (Math.abs(fixedElo(LADDER[i]) - r) < Math.abs(fixedElo(LADDER[best]) - r)) best = i;
  return best;
}

async function runTrack(track, done, run, append) {
  // track: {name, a, fixedB?, chunks, anchorIdx}
  let anchorIdx = track.anchorIdx;
  for (let c = 0; c < track.chunks; c++) {
    const ids = [0, 1, 2, 3].map((slot) => `${track.name}#${c}#${slot}`);
    const prior = ids.map((id) => done.get(id)).filter(Boolean);
    const b = prior[0]?.b ?? track.fixedB ?? LADDER[anchorIdx];
    const base = hash(track.name) + c * 2;
    const jobs = ids.map((id, slot) => ({
      id, set: track.set, a: track.a, b, opening: (base + (slot >> 1)) % OPENINGS.length, white: slot % 2 ? b : track.a,
    }));
    const results = await Promise.all(jobs.map((j) => done.get(j.id) || run(() => playGame(j)).then((g) => { append(g); return g; })));
    if (track.fixedB) continue;
    const s = results.reduce((t, g) => t + scoreOf(g, track.a), 0) / results.length;
    if (s >= 0.75 && anchorIdx < LADDER.length - 1) anchorIdx++;
    else if (s <= 0.25 && anchorIdx > 0) anchorIdx--;
  }
}

async function main() {
  const all = loadGames();
  if (args['fit-only']) { printTable(all, 'all'); return; }
  const done = new Map(all.filter((g) => g.set === SET).map((g) => [g.id, g]));
  const chunks = Math.ceil(GAMES / 4);
  const tracks = LEVELS.map((r) => ({ name: `${SET}:t${r}`, set: SET, a: `t${r}`, chunks, anchorIdx: initialAnchor(r) }));
  // --parallel N: N more independent, equally adaptive tracks of 2 chunks per level from 1200 up, to use all cores.
  for (let p = 1; p <= Number(args.parallel || 0); p++) {
    for (const r of LEVELS.filter((x) => x >= 1200)) tracks.push({ name: `${SET}:t${r}/p${p}`, set: SET, a: `t${r}`, chunks: 2, anchorIdx: initialAnchor(r) });
  }
  if (SET === 'before') {
    // Low-end chain: anchor the random/greedy players and link adjacent weak Tabiya levels.
    tracks.push({ name: 'chain:greedy-random', set: SET, a: 'greedy', fixedB: 'random', chunks: 2 });
    tracks.push({ name: 'chain:t250-t400', set: SET, a: 't250', fixedB: 't400', chunks: 2 });
    tracks.push({ name: 'chain:t400-t800', set: SET, a: 't400', fixedB: 't800', chunks: 2 });
    tracks.push({ name: 'chain:t800-sf1320', set: SET, a: 't800', fixedB: 'sf1320', chunks: 2 });
  } else {
    // The gap between the greedy player (~600) and sf1320 has no anchor: bridge it with neighbouring levels.
    for (const [a, b] of [['t400', 't600'], ['t600', 't800'], ['t800', 't1000'], ['t1000', 't1200'], ['t1200', 'sf1320']]) {
      if (LEVELS.includes(Number(a.slice(1)))) tracks.push({ name: `${SET}:chain:${a}-${b}`, set: SET, a, fixedB: b, chunks: 6 });
    }
  }
  const run = semaphore(CONCURRENCY);
  const fresh = [...all];
  let since = 0;
  const append = (g) => {
    fs.appendFileSync(OUT, `${JSON.stringify(g)}\n`);
    fresh.push(g);
    console.log(`${g.id.padEnd(28)} ${g.whiteId} - ${g.blackId}  ${g.result}  (${g.reason}, ${g.plies} plies)`);
    if (++since % 8 === 0) printTable(fresh, SET);
  };
  console.log(`set=${SET} levels=${LEVELS.join(',')} games/level=${chunks * 4} concurrency=${CONCURRENCY} refNodes=${REF_NODES}; ${done.size} games already done`);
  await Promise.all(tracks.map((t) => runTrack(t, done, run, append)));
  printTable(fresh, SET);
}

main().catch((e) => { console.error(e); process.exit(1); });
