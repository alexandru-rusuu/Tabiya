#!/usr/bin/env node
// Checks every exercise of the course: legal positions, answers that exist, and (for "find the best move"
// steps) that Stockfish agrees and nothing left out of the answers is just as good.  node scripts/check-lessons.mjs
import { spawn } from 'node:child_process';
import { Chess } from '../vendor/chess.js';
import { LESSONS } from '../js/lessons.js';
import { PUZZLES } from '../js/puzzles.js';

const p = spawn(process.execPath, ['node_modules/stockfish/bin/stockfish-19-lite-single.js'], { stdio: ['pipe', 'pipe', 'ignore'] });
let buf = ''; let on = () => {};
p.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { on(buf.slice(0, i).trim()); buf = buf.slice(i + 1); } });
p.stdin.write('uci\n');
const go = (fen, depth = 16, k = 6) => new Promise((res) => {
  const L = [];
  on = (l) => {
    if (l.startsWith('bestmove')) return res(L.filter(Boolean));
    const m = /multipv (\d+) score (cp|mate) (-?\d+).* pv (.+)$/.exec(l);
    if (m) L[m[1] - 1] = { uci: m[4].split(' ')[0], v: m[2] === 'mate' ? (m[3] > 0 ? 10000 - m[3] : -10000 - m[3]) : +m[3] };
  };
  p.stdin.write(`setoption name MultiPV value ${k}\nposition fen ${fen}\ngo depth ${depth}\n`);
});
const bad = [];
let n = 0;
for (const l of LESSONS) {
  for (const [si, s] of l.steps.entries()) {
    n++;
    const fail = (m) => bad.push(`${l.sq} "${l.title}" step ${si + 1} (${s.t}): ${m}`);
    try {
      if (s.t === 'theme') { const c = PUZZLES.filter((q) => q.themes.includes(s.k)).length; if (c < s.n * 2) fail(`only ${c} puzzles for ${s.k}`); continue; }
      if (s.t === 'line') { const c = new Chess(); for (const m of s.moves) c.move(m); continue; }
      if (!s.fen) continue;
      const loose = !/k/.test(s.fen.split(' ')[0]) || !/K/.test(s.fen.split(' ')[0]);
      const c = new Chess(s.fen, { skipValidation: loose });
      if (s.t === 'take') { // solvable within max?
        const left = (s.fen.split(' ')[0].match(/[a-z]/g) || []).length;
        const rec = (fen, d, k) => { if (!k) return true; if (!d) return false; const x = new Chess(fen, { skipValidation: true }); return x.moves({ verbose: true }).filter((m) => m.captured).some((m) => { const y = new Chess(fen, { skipValidation: true }); y.move(m); const f = y.fen().split(' '); f[1] = 'w'; return rec(f.join(' '), d - 1, k - 1); }); };
        if (!rec(s.fen, s.max, left)) fail('cannot be solved'); continue;
      }
      if (s.t === 'play') { const [a] = await go(s.fen, 22, 1); if (s.goal === 'hold' ? a.v < -120 : a.v < 400) fail(`eval ${a.v} for goal ${s.goal}`); continue; }
      if (s.t !== 'move') continue;
      const mates = c.moves().filter((m) => m.endsWith('#'));
      if (s.ok === '#') { if (!mates.length) fail('no mate in one'); continue; }
      for (const m of s.ok) if (!c.moves().includes(m)) fail(`${m} is not legal: ${c.moves().join(' ')}`);
      if (s.line) { const x = new Chess(s.fen); for (const m of s.line) x.move(m); }
      if (s.any) continue;
      const lines = (await go(s.fen)).map((x) => ({ ...x, san: new Chess(s.fen).move({ from: x.uci.slice(0, 2), to: x.uci.slice(2, 4), promotion: x.uci[4] }).san }));
      if (!s.ok.includes(lines[0].san)) fail(`engine prefers ${lines.slice(0, 3).map((x) => `${x.san} ${x.v}`).join(', ')}`);
      const rival = lines.find((x) => !s.ok.includes(x.san));
      if (rival && lines[0].v - rival.v < 80) fail(`${rival.san} (${rival.v}) is about as good as ${lines[0].san} (${lines[0].v})`);
    } catch (e) { fail(e.message); }
  }
}
for (const q of PUZZLES) { const c = new Chess(q.fen); try { for (const u of q.line) c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); if (q.mate && !c.isCheckmate()) throw new Error('not mate'); } catch (e) { bad.push(`puzzle ${q.fen}: ${e.message}`); } }
p.kill();
console.log(bad.length ? bad.join('\n') : `All ${n} lesson steps and ${PUZZLES.length} puzzles check out.`);
process.exit(bad.length ? 1 : 0);
