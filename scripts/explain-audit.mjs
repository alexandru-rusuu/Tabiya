// Explanation audit: plays through a corpus of games (well-known openings and traps, extended by
// Stockfish self-play with injected mistakes, plus hand-made endgame/tactic positions) and, for many
// plies, produces the coach's explanation exactly the way the app does. The plain-text report is what
// a human reviewer reads to find wrong claims and clumsy English.
//
//   node scripts/explain-audit.mjs                # writes .audit/report.txt and .audit/report.json
//   node scripts/explain-audit.mjs --out=before    # writes .audit/before.txt / before.json
//   node scripts/explain-audit.mjs --diff=before   # also writes .audit/diff.txt (items whose text changed)
//
// Engine results are cached in .audit/cache.json, so re-running after an explain.js change is instant.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from '../vendor/chess.js';
import { classify, detectSacrifice, moverWin, formatScore } from '../js/analysis.js';
import { flipTurn, uciToSan } from '../js/chesslib.js';
import { explainUserMove, explainCoachMove, threatInfo, negativeText, hintText } from '../js/explain.js';
import { bookLookup } from '../js/openings.js';
import { voice } from '../js/tabiya.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT_DIR = path.join(ROOT, '.audit');
const CACHE_FILE = path.join(OUT_DIR, 'cache.json');
const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const [k, v] = a.replace(/^--/, '').split('=');
  return [k, v ?? true];
}));
const OUT_NAME = args.out || 'report';
const DEPTH = 12;
const MAX_PLY = Number(args.plies || 90);
const WORKERS = Number(args.workers || 8);

// ------------------------------------------------------------------ deterministic randomness
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (s) => [...s].reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0, 7);

// ------------------------------------------------------------------ engine pool
const require = createRequire(import.meta.url);
const SF = require('stockfish').findEngine('lite-single');

class UciEngine {
  constructor() {
    this.proc = spawn(process.execPath, [SF], { stdio: 'pipe' });
    this.buf = '';
    this.listener = null;
    this.proc.stdout.on('data', (d) => {
      this.buf += d;
      let i;
      while ((i = this.buf.indexOf('\n')) >= 0) {
        const line = this.buf.slice(0, i).trim();
        this.buf = this.buf.slice(i + 1);
        if (this.listener) this.listener(line);
      }
    });
    this.dead = false;
    this.abort = null;
    this.proc.on('exit', () => {
      this.dead = true;
      if (this.abort) this.abort();
    });
    this.proc.stdin.on('error', () => {});
    this.ready = this.cmdUntil('uci\nsetoption name Hash value 16\nisready', (l) => l === 'readyok');
  }

  cmdUntil(cmd, pred, onLine) {
    return new Promise((resolve) => {
      if (this.dead) return resolve(null);
      const timer = setTimeout(() => this.proc.kill(), 120000);
      this.abort = () => {
        clearTimeout(timer);
        this.listener = null;
        resolve(null);
      };
      this.listener = (l) => {
        if (onLine) onLine(l);
        if (pred(l)) {
          clearTimeout(timer);
          this.listener = null;
          this.abort = null;
          resolve(l);
        }
      };
      this.proc.stdin.write(`${cmd}\n`);
    });
  }

  async analyze(fen, depth, multipv) {
    await this.ready;
    const stm = fen.split(' ')[1];
    const lines = new Map();
    const onLine = (line) => {
      if (!line.startsWith('info ') || !line.includes(' pv ')) return;
      const t = line.split(' ');
      if (t.includes('lowerbound') || t.includes('upperbound')) return;
      const get = (k) => {
        const i = t.indexOf(k);
        return i >= 0 ? t[i + 1] : undefined;
      };
      const si = t.indexOf('score');
      if (si < 0) return;
      let score = t[si + 1] === 'mate' ? { mate: Number(t[si + 2]) } : { cp: Number(t[si + 2]) };
      if (stm === 'b') score = score.mate !== undefined ? { mate: -score.mate } : { cp: -score.cp };
      const pv = t.slice(t.indexOf('pv') + 1).filter(Boolean);
      lines.set(Number(get('multipv') || 1), { move: pv[0], pv, score, depth: Number(get('depth')) });
    };
    const done = await this.cmdUntil(`setoption name MultiPV value ${multipv}\nposition fen ${fen}\ngo depth ${depth}`, (l) => l.startsWith('bestmove'), onLine);
    if (!done) {
      console.warn(`  engine died on ${fen}`);
      return { fen, lines: [], crashed: true };
    }
    return { fen, lines: [...lines.entries()].sort((a, b) => a[0] - b[0]).map((e) => e[1]) };
  }

  kill() {
    this.proc.kill();
  }
}

let cache = {};
try {
  cache = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
} catch { /* first run */ }
for (const f of fs.existsSync(OUT_DIR) ? fs.readdirSync(OUT_DIR) : []) {
  if (f.startsWith('cache-shard-')) Object.assign(cache, JSON.parse(fs.readFileSync(path.join(OUT_DIR, f), 'utf8')));
}
const SHARD = args.shard ? args.shard.split('/').map(Number) : null;
const fresh = {};
let dirty = 0;
const engines = [];
const idle = [];
const waiting = [];
let engineCalls = 0;

function getEngine() {
  if (idle.length) return Promise.resolve(idle.pop());
  if (engines.length < WORKERS) {
    const e = new UciEngine();
    engines.push(e);
    return Promise.resolve(e);
  }
  return new Promise((r) => waiting.push(r));
}
function release(e) {
  if (e.dead) {
    engines.splice(engines.indexOf(e), 1);
    const w = waiting.shift();
    if (w) getEngine().then(w);
    return;
  }
  const w = waiting.shift();
  if (w) w(e);
  else idle.push(e);
}

async function analyze(fen, depth, multipv) {
  const k = `${fen}|${depth}|${multipv}`;
  if (cache[k]) return cache[k];
  const e = await getEngine();
  try {
    engineCalls++;
    const r = await e.analyze(fen, depth, multipv);
    cache[k] = r;
    fresh[k] = r;
    if (++dirty % 200 === 0) saveCache();
    return r;
  } finally {
    release(e);
  }
}
function saveCache() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  if (SHARD) fs.writeFileSync(path.join(OUT_DIR, `cache-shard-${SHARD[0]}.json`), JSON.stringify(fresh));
  else fs.writeFileSync(CACHE_FILE, JSON.stringify(cache));
}

// ------------------------------------------------------------------ corpus
const GAMES = [
  ['Opera game', 'e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Nf6 Qb3 Qe7 Nc3 c6 Bg5 b5 Nxb5 cxb5 Bxb5+ Nbd7 O-O-O Rd8 Rxd7 Rxd7 Rd1 Qe6 Bxd7+ Nxd7 Qb8+ Nxb8 Rd8#'],
  ["Legal's mate", 'e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1 Bxf7+ Ke7 Nd5#'],
  ['Early queen', 'e4 e5 Bc4 Nc6 Qh5 g6 Qf3 Nf6 Qb3 Qe7 Nc3 Nd4 Qa4 c6 Nf3 b5'],
  ['Berlin', 'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6 Bxc6 dxc6 dxe5 Nf5 Qxd8+ Kxd8 Nc3 Ke8 h3 h5'],
  ['Najdorf English Attack', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3 Be7 Qd2 O-O O-O-O Nbd7 g4 b5 g5 b4 Ne2 Ne8 f4 a5 f5 a4 Nbd4 exd4 Nxd4'],
  ['QGD Tartakower', 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6 cxd5 Nxd5 Bxe7 Qxe7 Nxd5 exd5 Rc1 Be6'],
  ["King's Indian", 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6 d5 Ne7 Ne1 Nd7 Nd3 f5 Bd2 Nf6 f3 f4 g4 g5'],
  ['French Winawer', 'e4 e6 d4 d5 Nc3 Bb4 e5 c5 a3 Bxc3+ bxc3 Ne7 Qg4 Qc7 Qxg7 Rg8 Qxh7 cxd4 Ne2 Nbc6 f4 Bd7'],
  ['Caro-Kann Classical', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7 Bd3 Bxd3 Qxd3 e6 Bd2 Ngf6 O-O-O Be7'],
  ['Fried Liver', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+ Ke6 Nc3 Ncb4 a3 Nxc3 dxc3 Nd5'],
  ["King's Gambit", 'e4 e5 f4 exf4 Nf3 g5 h4 g4 Ne5 Nf6 Bc4 d5 exd5 Bd6 d4 Nh5'],
  ['London', 'd4 d5 Bf4 Nf6 e3 c5 c3 Nc6 Nd2 e6 Ngf3 Bd6 Bg3 O-O Bd3 b6 Ne5 Bb7 f4'],
  ['English reversed Sicilian', 'c4 e5 Nc3 Nf6 g3 d5 cxd5 Nxd5 Bg2 Nb6 Nf3 Nc6 O-O Be7 d3 O-O a3 Be6 b4'],
  ['Scandinavian', 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 Bf5 Bc4 e6 Bd2 c6 Qe2 Bb4 O-O-O Nbd7'],
  ['Dutch Ilyin-Zhenevsky', 'd4 f5 g3 Nf6 Bg2 e6 Nf3 Be7 O-O O-O c4 d6 Nc3 Qe8 Re1 Qg6 e4 fxe4 Nxe4 Nxe4 Rxe4'],
  ['Pirc Austrian', 'e4 d6 d4 Nf6 Nc3 g6 f4 Bg7 Nf3 c5 Bb5+ Bd7 e5 Ng4 e6 fxe6 Ng5 Bxb5 Nxe6 Bxd4 Nxd8 Bf2+ Kd2 Be3+ Ke1 Bf2+'],
  ['Evans Gambit', 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4 exd4 O-O Nge7 cxd4 d5 exd5 Nxd5 Ba3'],
  ['Petrov trap', 'e4 e5 Nf3 Nf6 Nxe5 Nxe4 Qe2 Nf6 Nc6+ Qe7 Nxe7 Bxe7'],
  ['Blackburne Shilling', 'e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5 Nxf7 Qxg2 Rf1 Qxe4+ Be2 Nf3#'],
  ['Englund trap', 'd4 e5 dxe5 Nc6 Nf3 Qe7 Bf4 Qb4+ Bd2 Qxb2 Bc3 Bb4 Qd2 Bxc3 Qxc3 Qc1#'],
  ['Elephant trap', 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Nbd7 cxd5 exd5 Nxd5 Nxd5 Bxd8 Bb4+ Qd2 Bxd2+ Kxd2 Kxd8'],
  ["Noah's Ark", 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 d6 d4 b5 Bb3 Nxd4 Nxd4 exd4 Qxd4 c5 Qd5 Be6 Qc6+ Bd7 Qd5 c4'],
  ['Damiano', 'e4 e5 Nf3 f6 Nxe5 fxe5 Qh5+ Ke7 Qxe5+ Kf7 Bc4+ d5 Bxd5+ Kg6 h4 h5 Bxb7 Bxb7 Qf5+ Kh6 d4+ g5 Qf7'],
  ['Catalan', 'd4 Nf6 c4 e6 g3 d5 Bg2 Be7 Nf3 O-O O-O dxc4 Qc2 a6 Qxc4 b5 Qc2 Bb7 Bd2 Be4 Qc1'],
  ['Grunfeld Exchange', 'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7 Bc4 c5 Ne2 Nc6 Be3 O-O O-O cxd4 cxd4 Bg4 f3 Na5 Bd3 Be6'],
  ['Nimzo Classical', 'd4 Nf6 c4 e6 Nc3 Bb4 Qc2 O-O a3 Bxc3+ Qxc3 b6 Bg5 Bb7 f3 h6 Bh4 d5 e3 Nbd7'],
  ['Alekhine Four Pawns', 'e4 Nf6 e5 Nd5 d4 d6 c4 Nb6 f4 dxe5 fxe5 Nc6 Be3 Bf5 Nc3 e6 Nf3 Be7'],
  ['Budapest', 'd4 Nf6 c4 e5 dxe5 Ng4 Bf4 Nc6 Nf3 Bb4+ Nbd2 Qe7 e3 Ngxe5 Nxe5 Nxe5 Be2 O-O O-O'],
  ['Vienna', 'e4 e5 Nc3 Nf6 f4 d5 fxe5 Nxe4 Nf3 Be7 d4 O-O Bd3 f5 exf6 Bxf6 O-O Nc6'],
  ["From's Gambit", 'f4 e5 fxe5 d6 exd6 Bxd6 Nf3 g5 g3 g4 Nh4 Ne7 d4 Ng6 Nxg6 hxg6 Qd3 Rxh2 Rxh2 Bxg3+ Kd1 Bxh2'],
  ['Scotch', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5 Qe7 Qe2 Nd5 c4 Ba6'],
  ['Self-play A', 'e4 e5'],
  ['Self-play B', 'd4 d5'],
  ['Self-play C', 'e4 c5'],
  ['Self-play D', 'c4 e5'],
];

// Hand-made positions: [name, fen, moves to audit (SAN)].
const POSITIONS = [
  ['Q+K stalemate trap', '7k/8/5K2/8/8/8/8/6Q1 w - - 0 60', ['Qg6', 'Qg7#', 'Qb1']],
  ['Back-rank mate available', '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 30', ['Rd8#', 'h3', 'Kf1']],
  ['Back-rank mate allowed', '3r2k1/5ppp/8/8/8/8/5PPP/2R3K1 w - - 0 30', ['Rc7', 'g3', 'Kf1']],
  ['Making luft', '6k1/5ppp/8/8/8/8/5PPP/3R2K1 b - - 0 30', ['h6', 'Kf8', 'f6']],
  ['K+P opposition', '8/8/8/4k3/8/4K3/4P3/8 w - - 0 50', ['Kd3', 'Kf3', 'Kd2', 'Kf2']],
  ['K+P key squares', '8/8/4k3/8/4P3/4K3/8/8 b - - 0 50', ['Ke7', 'Kd6', 'Ke5', 'Kf6']],
  ['Philidor defence', '4k3/8/8/4PK2/8/8/r7/7R b - - 0 50', ['Ra6', 'Rf2+', 'Kd7', 'Ra5']],
  ['Rook behind passed pawn', 'r7/5k2/8/P7/8/8/6K1/R7 w - - 0 45', ['a6', 'Kf3', 'Rb1']],
  ['Opposite-coloured bishops', '8/5k2/4b3/8/1P6/2B5/5K2/8 w - - 0 50', ['b5', 'Ke3', 'Bd4']],
  ['Promotion', '8/4P3/8/8/8/8/k7/5K2 w - - 0 60', ['e8=Q', 'e8=R', 'e8=N', 'Ke1']],
  ["Fool's mate", 'rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2', ['g4', 'e4', 'Kf2']],
  ["Fool's mate delivered", 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2', ['Qh4#', 'd5']],
  ['Pinned knight hit by pawn', 'r1bqk2r/pppp1ppp/2n2n2/4p3/1bB1P3/2NP1N2/PPP2PPP/R1BQK2R b KQkq - 0 5', ['Bxc3+', 'd5', 'O-O', 'Na5']],
  ['Knight fork allowed', 'r3k2r/ppp2ppp/2n5/3q4/3P4/2P2N2/PP3PPP/R2QKB1R w KQkq - 0 10', ['c4', 'Be2', 'Qa4']],
  ['Hanging queen', 'rnb1kbnr/pppp1ppp/8/4p3/4P2q/2N5/PPPP1PPP/R1BQKBNR w KQkq - 2 3', ['Nf3', 'g3', 'Qe2', 'Nd5']],
  ['Trapped bishop', 'rn1qkbnr/pp2pppp/2p5/3p4/3P2b1/4PN1P/PPP2PP1/RNBQKB1R b KQkq - 0 4', ['Bh5', 'Bxf3', 'Bf5']],
  ['Poisoned b-pawn', 'rn2kbnr/ppp1pppp/8/3q4/3P2b1/2N2N2/PPP2PPP/R1BQKB1R b KQkq - 1 5', ['Qa5', 'Qd8', 'Qxd4']],
  ['Desperado', 'r1b1k2r/pppp1ppp/2n5/4q3/1b2n3/2N2N2/PPPPBPPP/R1BQ1RK1 b kq - 0 7', ['Nxc3', 'Qe7', 'Nd6']],
  ['Overloaded defender', '2r3k1/5ppp/8/8/8/1Q6/5PPP/2R3K1 w - - 0 30', ['Rxc8+', 'Qb8', 'Qb7']],
  ['Back-rank threat ignored', '2r3k1/5ppp/8/8/8/8/1q3PPP/3R1QK1 w - - 0 30', ['Qd3', 'h3', 'Rd8+']],
  ['Lucena', '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 60', ['Rd1+', 'Rc4', 'Rh1']],
  ['Queen vs pawn', '8/6Q1/8/8/8/1K6/1p6/k7 w - - 0 70', ['Qxb2#', 'Qa7+', 'Kc3']],
];

const verbose = (fen, san) => {
  try {
    return new Chess(fen).move(san);
  } catch {
    return null;
  }
};

// A simple, independent "does this move leave the moved piece en prise" test (used to pick bad moves).
function looksHanging(fenAfter, sq) {
  const c = new Chess(fenAfter);
  const p = c.get(sq);
  if (!p || p.type === 'k' || p.type === 'p') return false;
  const att = c.attackers(sq, c.turn());
  if (!att.length) return false;
  return c.attackers(sq, p.color).length === 0 || att.some((s) => ({ p: 1, n: 3, b: 3, r: 5, q: 9, k: 99 })[c.get(s).type] < ({ n: 3, b: 3, r: 5, q: 9 })[p.type]);
}

// ------------------------------------------------------------------ the app's pipeline for one move
async function auditMove({ id, fenBefore, san, hist, prev, prevWin, tag }) {
  const chess = new Chess();
  for (const h of hist) chess.move(h);
  if (chess.fen() !== fenBefore) chess.load(fenBefore);
  const legalCount = chess.moves().length;
  const move = chess.move(san);
  const fenAfter = chess.fen();
  const repetition = chess.isThreefoldRepetition();
  const color = move.color;
  const pre = await analyze(fenBefore, DEPTH, 3);
  if (!pre.lines.length) return null;
  let postScore;
  let postLine = null;
  let newThreat = null;
  if (chess.isCheckmate()) postScore = { mate: color === 'w' ? 1 : -1 };
  else if (chess.isDraw()) postScore = { cp: 0 };
  else {
    const post = await analyze(fenAfter, DEPTH, 1);
    postLine = post.lines[0] || null;
    postScore = postLine ? postLine.score : pre.lines[0].score;
    if (!chess.inCheck()) {
      const flipped = flipTurn(fenAfter);
      const t = await analyze(flipped, 9, 1);
      if (t.lines[0]) newThreat = { fen: flipped, line: t.lines[0] };
    }
  }
  // The coach's threat after its previous move (the position before this move, turn flipped).
  let threatBefore = null;
  if (prev && !new Chess(fenBefore).inCheck()) {
    const flipped = flipTurn(fenBefore);
    try {
      const t = await analyze(flipped, 10, 1);
      if (t.lines[0]) threatBefore = { fen: flipped, line: t.lines[0] };
    } catch { /* illegal flipped position */ }
  }
  const ctx = {
    lastMove: hist.length ? prev?.move || null : null,
    myPrevMoves: (() => {
      const c = new Chess();
      const ms = [];
      for (const h of hist) {
        const m = c.move(h);
        if (m.color === color) ms.push(m);
      }
      return ms;
    })(),
  };
  const sans = [...hist, move.san];
  const bookName = tag ? null : bookLookup(sans);
  const isRecapture = !!(ctx.lastMove?.captured && move.captured && ctx.lastMove.to === move.to);
  const uci = move.from + move.to + (move.promotion || '');
  const sacrifice = detectSacrifice(fenBefore, { from: move.from, to: move.to, promotion: move.promotion }, postLine);
  const r = classify({ color, uci, pre, postScore, isBook: !!bookName, sacrifice, prevWin, legalCount, isRecapture });
  Math.random = rng(hash(id));
  const V = voice(1500);
  const ex = explainUserMove({
    cls: r.cls, move, fenBefore, fenAfter, pre, postLine, postScore, color, ctx, bookName,
    voice: V, second: pre.lines[1], threatBefore, newThreat, repetition,
    prevCoach: prev && r.cls === 'miss' ? { san: prev.move.san, negText: negativeText(prev.fenBefore, prev.move, prev.ctx) } : null,
  });
  const best = pre.lines[0];
  const head = `${move.color === 'w' ? `${fenBefore.split(' ')[5]}.` : `${fenBefore.split(' ')[5]}…`} ${move.san}`;
  return {
    id,
    head: `${head}  [${r.cls}${tag ? `, injected: ${tag}` : ''}]  loss ${r.loss.toFixed(1)}  eval ${formatScore(best.score, color)} → ${formatScore(postScore, color)}  best ${uciToSan(fenBefore, best.move)}`,
    fen: fenBefore,
    cls: r.cls,
    text: strip(ex.html),
    mood: ex.mood,
    hint: tag ? '' : strip(hintText(fenBefore, best, 2, ctx)),
  };
}

function strip(html) {
  return html.replace(/<\/p>/g, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
}

// Self-play move: one of the near-best moves, sometimes a plain mistake.
async function selfPlayMove(fen, rand) {
  const r = await analyze(fen, 6, 4);
  if (!r.lines.length) return null;
  const c = new Chess(fen);
  const best = r.lines[0];
  const roll = rand();
  if (roll < 0.07) {
    const legal = c.moves();
    return legal[Math.floor(rand() * legal.length)];
  }
  const ok = r.lines.filter((l) => Math.abs(moverWin(c.turn(), l.score) - moverWin(c.turn(), best.score)) < 6);
  const pick = ok[Math.floor(rand() * ok.length)] || best;
  return uciToSan(fen, pick.move);
}

async function auditGame(gi, [name, line]) {
  const rand = rng(1000 + gi);
  const results = [];
  const c = new Chess();
  const scripted = line.split(/\s+/).filter(Boolean);
  const hist = [];
  const entries = []; // { fenBefore, move, ctx }
  // 1. Build the main line (scripted moves, then self-play).
  const key = `game:${gi}:${name}`;
  let moves = cache[key];
  if (!moves) {
    moves = [];
    for (const s of scripted) {
      const m = verbose(c.fen(), s);
      if (!m) {
        console.warn(`  ${name}: illegal scripted move ${s} after ${moves.join(' ')}`);
        break;
      }
      c.move(s);
      moves.push(m.san);
    }
    while (!c.isGameOver() && moves.length < MAX_PLY) {
      const s = await selfPlayMove(c.fen(), rand);
      if (!s) break;
      c.move(s);
      moves.push(s);
    }
    cache[key] = moves;
    fresh[key] = moves;
  }
  // 2. Audit plies of the main line, plus injected alternatives.
  const g = new Chess();
  const evalAfter = [];
  for (let i = 0; i < moves.length; i++) {
    const fenBefore = g.fen();
    const m = g.move(moves[i]);
    const myPrev = (() => {
      const cc = new Chess();
      const out = [];
      for (const h of hist) {
        const x = cc.move(h);
        if (x.color === m.color) out.push(x);
      }
      return out;
    })();
    entries.push({ fenBefore, move: m, ctx: { lastMove: entries[i - 1]?.move || null, myPrevMoves: myPrev } });
    hist.push(m.san);
  }
  g.reset();
  for (let i = 0; i < moves.length; i++) {
    const e = entries[i];
    const fenBefore = e.fenBefore;
    const histBefore = moves.slice(0, i);
    const prev = entries[i - 1] || null;
    // win% for this side after its previous move: the eval of the position after it.
    let prevWin = null;
    if (i >= 2) {
      const p = await analyze(entries[i - 1].fenBefore, DEPTH, 3);
      if (p.lines[0]) prevWin = moverWin(e.move.color, p.lines[0].score);
    }
    const base = { fenBefore, hist: histBefore, prev, prevWin };
    const res = await auditMove({ ...base, id: `${gi}:${i}`, san: e.move.san });
    if (res) {
      // The same move as if Tabiya had played it (with her threat, as the app shows it).
      const after = new Chess(e.move.after);
      let threat = null;
      if (!after.inCheck() && !after.isGameOver()) {
        const flipped = flipTurn(e.move.after);
        const t = await analyze(flipped, 10, 1);
        if (t.lines[0]) threat = threatInfo(flipped, t.lines[0], e.move.color);
      }
      Math.random = rng(hash(`c${res.id}`));
      res.coach = strip(explainCoachMove({ fenBefore, move: e.move, ctx: e.ctx, bookName: bookLookup(moves.slice(0, i + 1)), threat }).html);
      results.push(res);
    }

    // Injected alternatives every third ply (and wherever a mate or stalemate is on the board).
    const pre = await analyze(fenBefore, DEPTH, 3);
    const legal = new Chess(fenBefore).moves({ verbose: true });
    const alts = [];
    const stale = legal.find((mv) => new Chess(mv.after).isStalemate());
    if (stale) alts.push([stale.san, 'stalemate']);
    const hasMate = pre.lines[0]?.score?.mate !== undefined && (pre.lines[0].score.mate > 0) === (e.move.color === 'w');
    if (hasMate || i % 3 === 0) {
      const strat = (i / 3 + gi) % 4;
      let alt = null;
      if (strat === 0 || hasMate) alt = [legal[Math.floor(rand() * legal.length)].san, 'random'];
      else if (strat === 1) {
        const h = legal.filter((mv) => looksHanging(mv.after, mv.to));
        if (h.length) alt = [h[Math.floor(rand() * h.length)].san, 'hangs a piece'];
      } else if (strat === 2 && pre.lines[2]) alt = [uciToSan(fenBefore, pre.lines[2].move), 'third choice'];
      else if (strat === 3) {
        const q = legal.filter((mv) => !mv.captured && mv.piece !== 'k');
        if (q.length) alt = [q[Math.floor(rand() * q.length)].san, 'random quiet'];
      }
      if (alt) alts.push(alt);
    }
    for (const [san, tag] of alts) {
      if (san === e.move.san) continue;
      const r2 = await auditMove({ ...base, id: `${gi}:${i}:${tag}`, san, tag });
      if (r2) results.push(r2);
    }
  }
  return { name, moves, results };
}

async function auditPosition(pi, [name, fen, sans]) {
  const results = [];
  for (const san of sans) {
    if (!verbose(fen, san)) {
      console.warn(`  ${name}: illegal move ${san}`);
      continue;
    }
    const r = await auditMove({ id: `p${pi}:${san}`, fenBefore: fen, san, hist: [], prev: null, prevWin: null, tag: 'position' });
    if (r) results.push(r);
  }
  return { name, moves: [], results };
}

// ------------------------------------------------------------------ run
const t0 = Date.now();
const TASKS = [...GAMES.map((g, i) => () => auditGame(i, g)), ...POSITIONS.map((p, i) => () => auditPosition(i, p))];
let chunks;
if (SHARD) {
  // A child process: audit every N-th task and hand the results back through a file.
  const mine = TASKS.map((f, i) => [f, i]).filter(([, i]) => i % SHARD[1] === SHARD[0]);
  const res = await Promise.all(mine.map(async ([f, i]) => ({ i, chunk: await f() })));
  saveCache();
  for (const e of engines) e.kill();
  fs.writeFileSync(path.join(OUT_DIR, `shard-${SHARD[0]}.json`), JSON.stringify(res));
  process.exit(0);
} else {
  // The explanation code is single-threaded and slow-ish, so split the corpus over child processes.
  const N = Number(args.jobs || 8);
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const self = fileURLToPath(import.meta.url);
  await Promise.all(Array.from({ length: N }, (_, k) => new Promise((resolve) => {
    const ch = spawn(process.execPath, [self, `--shard=${k}/${N}`, `--workers=${Math.max(1, Math.ceil(WORKERS / N))}`], { stdio: ['ignore', 'inherit', 'inherit'] });
    ch.on('exit', resolve);
  })));
  chunks = [];
  for (let k = 0; k < N; k++) {
    const f = path.join(OUT_DIR, `shard-${k}.json`);
    for (const { i, chunk } of JSON.parse(fs.readFileSync(f, 'utf8'))) chunks[i] = chunk;
    fs.unlinkSync(f);
    const cf = path.join(OUT_DIR, `cache-shard-${k}.json`);
    if (fs.existsSync(cf)) {
      Object.assign(cache, JSON.parse(fs.readFileSync(cf, 'utf8')));
      fs.unlinkSync(cf);
    }
  }
  chunks = chunks.filter(Boolean);
  saveCache();
}

const counts = {};
const all = {};
let txt = `Tabiya explanation audit — ${new Date().toISOString().slice(0, 10)}\n`;
for (const ch of chunks) {
  txt += `\n\n######## ${ch.name}${ch.moves.length ? `\n${ch.moves.join(' ')}` : ''}\n`;
  for (const r of ch.results) {
    counts[r.cls] = (counts[r.cls] || 0) + 1;
    all[r.id] = r;
    txt += `\n--- [${r.id}] ${r.head}  (${r.mood})\nFEN ${r.fen}\n${r.text}\n${r.hint ? `HINT: ${r.hint}\n` : ''}${r.coach ? `COACH: ${r.coach.replace(/\n/g, ' ')}\n` : ''}`;
  }
}
txt = `${txt.split('\n')[0]}\nItems: ${Object.keys(all).length}  ${JSON.stringify(counts)}\n${txt.split('\n').slice(1).join('\n')}`;
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, `${OUT_NAME}.txt`), txt);
fs.writeFileSync(path.join(OUT_DIR, `${OUT_NAME}.json`), JSON.stringify(all, null, 1));

if (args.diff) {
  const old = JSON.parse(fs.readFileSync(path.join(OUT_DIR, `${args.diff}.json`), 'utf8'));
  let d = '';
  let n = 0;
  for (const [id, r] of Object.entries(all)) {
    const o = old[id];
    if (!o || (o.text === r.text && (o.coach || '') === (r.coach || ''))) continue;
    n++;
    d += `\n=== [${id}] ${r.head}\nFEN ${r.fen}\n--- before (${o.cls})\n${o.text}\n${o.coach ? `COACH: ${o.coach}\n` : ''}+++ after (${r.cls})\n${r.text}\n${r.coach ? `COACH: ${r.coach}\n` : ''}`;
  }
  fs.writeFileSync(path.join(OUT_DIR, 'diff.txt'), `${n} changed\n${d}`);
  console.log(`${n} explanations changed -> .audit/diff.txt`);
}
console.log(`${Object.keys(all).length} explanations, ${engineCalls} engine calls, ${((Date.now() - t0) / 1000).toFixed(0)}s`, counts);
