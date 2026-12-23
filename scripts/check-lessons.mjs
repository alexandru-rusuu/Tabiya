#!/usr/bin/env node
// Checks every exercise of the course: legal positions, answers that exist, and (for "find the best move"
// steps) that Stockfish agrees and nothing left out of the answers is just as good.  node scripts/check-lessons.mjs [--deep]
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
    if (m) L[m[1] - 1] = { uci: m[4].split(' ')[0], pv: m[4].split(' '), v: m[2] === 'mate' ? (m[3] > 0 ? 10000 - m[3] : -10000 - m[3]) : +m[3] };
  };
  p.stdin.write(`setoption name MultiPV value ${k}\nposition fen ${fen}\ngo depth ${depth}\n`);
});
// Questions about a position: is the marked answer true on the board? One check per question, in lesson order.
const val = async (fen, depth = 18) => { const c = new Chess(fen); if (c.isCheckmate()) return -10000; if (c.isDraw()) return 0; return (await go(fen, depth, 1))[0].v; };
const after = async (c, san) => { const x = new Chess(c.fen()); x.move(san); return -(await val(x.fen())); };
const loses = async (c, san) => (await after(c, san)) < (await val(c.fen())) - 150;
const turned = (c) => { const f = c.fen().split(' '); f[1] = f[1] === 'w' ? 'b' : 'w'; f[3] = '-'; return new Chess(f.join(' ')); };
const ASKED = {
  b2: [(c) => c.isStalemate()],
  c2: [(c) => c.getCastlingRights('w').k && !c.moves().includes('O-O')],
  d2: [(c) => !c.moves().some((m) => m.includes('x'))],
  f2: [null],
  g2: [(c) => c.isInsufficientMaterial(), async (c) => { // losing without the checks, a draw with them
    const [best] = await go(c.fen(), 22, 1);
    const x = new Chess(c.fen());
    let checks = 0;
    for (const u of best.pv.slice(0, 7)) { const m = x.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); if (m.color === 'w' && x.inCheck()) checks++; }
    const quiet = await val(turned(c).fen()); // if Black were to move
    return best.v === 0 && checks >= 2 && quiet > 500;
  }],
  b3: [(c) => loses(c, 'Rxd6')],
  c3: [(c) => loses(turned(c), 'Rxe5')],
  d3: [(c) => turned(c).moves().includes('Qxf7#')],
  g3: [(c) => loses(c, 'Nxe5'), async (c) => (await after(c, c.moves().find((m) => m.startsWith('Qxd8')))) > 400],
  a7: [async (c) => (await val(c.fen())) > 400],
  f7: [async (c) => { const v = await val(c.fen()); return Math.abs(v) < 40 && Math.abs(await after(c, 'Ra6')) < 40; }],
  b8: [(c) => [...'abcdefgh'].filter((f) => ![...'12345678'].some((r) => c.get(f + r)?.type === 'p')).join('') === 'ce'],
  c8: [(c) => c.board().flat().filter((p) => p?.color === 'w' && p.type === 'p' && 'cdef'.includes(p.square[0])).every((p) => c.squareColor(p.square) === c.squareColor('b2'))],
  d8: [async (c) => (await loses(c, 'Nxd5')) && !c.get('d4')],
};
const bad = [];
let n = 0;
for (const l of LESSONS) {
  let asked = 0;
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
      if (s.t === 'ask') {
        const check = ASKED[l.sq]?.[asked++];
        if (check === undefined) fail('this question has no check in ASKED');
        else if (check && !(await check(c))) fail(`the answer "${s.a[s.i]}" is not true here`);
        continue;
      }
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
// --deep (several minutes): every move of every puzzle is still the only one that does the job.
if (process.argv.includes('--deep')) for (const q of PUZZLES) {
  const c = new Chess(q.fen);
  for (const [i, u] of q.line.entries()) {
    if (i % 2 === 0) {
      const left = q.mate ? q.mate - i / 2 : 0;
      let a, b, ok;
      for (const depth of [17, 24]) { // a second, deeper look before calling a puzzle wrong
        [a, b] = await go(c.fen(), depth, 2);
        ok = left === 1 ? a.v === 9999 : a.uci === u && (left ? a.v === 10000 - left && !(b?.v >= a.v) : a.v >= 150 && !(b?.v > 120));
        if (ok) break;
      }
      if (!ok) bad.push(`puzzle ${q.fen} move ${i + 1}: want ${u}, engine ${a.uci} ${a.v}, then ${b?.uci} ${b?.v}`);
    }
    c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  }
}
p.kill();
console.log(bad.length ? bad.join('\n') : `All ${n} lesson steps and ${PUZZLES.length} puzzles check out.`);
process.exit(bad.length ? 1 : 0);
