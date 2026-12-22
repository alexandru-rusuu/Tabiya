#!/usr/bin/env node
// Makes Tabiya's own puzzle set: club-level bots play each other, Stockfish looks for positions where
// exactly one move wins, and the motif engine names the idea. Nothing is copied from another site.
//   node scripts/mine-puzzles.mjs [--minutes 8] [--workers 12] [--rare]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { Chess } from '../vendor/chess.js';
import { chooseBotMove } from '../js/bot.js';
import { botParams } from '../js/tabiya.js';
import { describe } from '../js/explain.js';
import { uciToObj, matePattern } from '../js/chesslib.js';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const END = Date.now() + arg('minutes', 8) * 60000;
const OUT = 'docs/mined-puzzles.jsonl';
// --rare: keep only longer checkmates and the less common tactics.
const RARE = process.argv.includes('--rare');
const WANT = new Set(['fork', 'pin', 'skewer', 'discoveredCheck', 'doubleCheck', 'removeDefender', 'trap']);
const seen = new Set(fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l).fen.split(' ')[0]) : []);

function engine() {
  const p = spawn(process.execPath, ['node_modules/stockfish/bin/stockfish-19-lite-single.js'], { stdio: ['pipe', 'pipe', 'ignore'] });
  let buf = '';
  let on = () => {};
  p.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { on(buf.slice(0, i).trim()); buf = buf.slice(i + 1); } });
  p.stdin.write('uci\nsetoption name Hash value 32\n');
  // Scores from the mover's side.
  const go = (fen, depth, multipv) => new Promise((res) => {
    const L = [];
    on = (l) => {
      if (l.startsWith('bestmove')) return res(L.filter(Boolean));
      const m = /multipv (\d+) score (cp|mate) (-?\d+)(?! \w*bound).* pv (.+)$/.exec(l);
      if (m) { const v = +m[3]; L[m[1] - 1] = { move: m[4].split(' ')[0], pv: m[4].split(' '), mate: m[2] === 'mate' ? v : null, cp: m[2] === 'mate' ? (v > 0 ? 10000 - v : -10000 - v) : v }; }
    };
    p.stdin.write(`setoption name MultiPV value ${multipv}\nposition fen ${fen}\ngo depth ${depth}\n`);
  });
  return { go, kill: () => p.kill() };
}
const forced = (L) => {
  if (!L[0]) return false;
  if (L.length < 2) return L[0].cp > 200;
  if (L[0].mate === 1) return true; // any mate in one is accepted by the player
  if (L[0].mate > 0) return L[0].mate <= 3 && !(L[1].mate > 0 && L[1].mate <= L[0].mate); // the only fastest mate
  return L[0].cp >= 180 && L[1].cp <= 60 && L[0].cp - L[1].cp >= 200;
};
const play = (c, u) => c.move(uciToObj(u));

async function solve(e, fen, L) {
  // Follow the line while the solver's move stays the only good one.
  const c = new Chess(fen);
  const line = [];
  for (let n = 0; n < 4; n++) {
    if (n) { L = await e.go(c.fen(), 15, 2); if (!forced(L)) break; }
    line.push(L[0].move);
    play(c, L[0].move);
    if (c.isGameOver()) break;
    const r = await e.go(c.fen(), 15, 1);
    line.push(r[0].move);
    play(c, r[0].move);
    if (c.isGameOver()) break;
  }
  if (line.length % 2 === 0) line.pop();
  return line;
}

async function worker() {
  const e = engine();
  while (Date.now() < END) {
    const c = new Chess();
    const P = botParams(RARE ? 500 + Math.random() * 1100 : 900 + Math.random() * 900);
    let prev = 0;
    for (let ply = 0; ply < 130 && !c.isGameOver() && Date.now() < END; ply++) {
      const fen = c.fen();
      const L = await e.go(fen, 11, 2);
      if (ply > 7 && forced(L) && (L[0].mate > 0 || -prev < 500) && !seen.has(fen.split(' ')[0])) {
        const D = await e.go(fen, 17, 2);
        if (forced(D) && D[0].move === L[0].move) {
          const line = await solve(e, fen, D);
          const last = c.history({ verbose: true }).at(-1);
          const recapture = last?.captured && line[0].slice(2, 4) === last.to;
          const d = describe(fen, uciToObj(line[0]), 'you', {}, D[0].pv.slice(1));
          const end = new Chess(fen);
          let lm; for (const u of line) lm = play(end, u);
          let level = 1;
          for (; level < 9; level++) if ((await e.go(fen, level, 1))[0]?.move === line[0]) break;
          const wanted = !RARE || (end.isCheckmate() && line.length > 1) || d.motifs.some((m) => WANT.has(m.t));
          if (wanted && !(recapture && line.length === 1)) {
            seen.add(fen.split(' ')[0]);
            fs.appendFileSync(OUT, `${JSON.stringify({ fen, line, mate: end.isCheckmate() ? (line.length + 1) / 2 : 0, pattern: end.isCheckmate() ? String(matePattern(end, lm) || '') : '', themes: d.motifs.map((m) => m.t), gain: D[0].cp, level, prev: last ? last.from + last.to : null })}\n`);
          }
        }
      }
      prev = L[0]?.cp ?? 0;
      const lines = (await e.go(fen, P.depth, P.multipv)).map((l) => ({ move: l.move, score: { cp: c.turn() === 'w' ? l.cp : -l.cp } }));
      play(c, chooseBotMove({ lines }, fen, P));
      prev = L[0]?.cp ?? 0;
    }
  }
  e.kill();
}
await Promise.all(Array.from({ length: arg('workers', 12) }, worker));
const all = fs.readFileSync(OUT, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const n = {}; for (const p of all) for (const t of p.mate ? [`mate${p.mate}`, p.pattern] : p.themes) n[t] = (n[t] || 0) + 1;
console.log(all.length, n);
