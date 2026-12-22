#!/usr/bin/env node
// docs/mined-puzzles.jsonl -> js/puzzles.js: sorts the mined positions into themes and drops dull ones.
import fs from 'node:fs';
import { Chess } from '../vendor/chess.js';
import { detectSacrifice } from '../js/analysis.js';
import { uciToObj, VAL } from '../js/chesslib.js';

const out = [];
for (const l of fs.readFileSync('docs/mined-puzzles.jsonl', 'utf8').trim().split('\n')) {
  const p = JSON.parse(l);
  const c = new Chess(p.fen);
  const m = c.move(uciToObj(p.line[0]));
  const t = new Set();
  const has = (...k) => k.some((x) => p.themes.includes(x));
  const guarded = new Chess(p.fen).attackers(m.to, m.color === 'w' ? 'b' : 'w').length > 0;
  if (p.mate) {
    t.add(`mate${Math.min(3, p.mate)}`);
    if (p.pattern === 'back-rank mate') t.add('backrank');
    if (p.pattern.startsWith('queen mate')) t.add('queenmate');
  } else {
    if (has('fork')) t.add(m.piece === 'n' ? 'nfork' : 'fork');
    if (has('pin')) t.add('pin');
    if (has('skewer')) t.add('skewer');
    if (has('discovered', 'discoveredCheck', 'doubleCheck')) t.add('discovered');
    if (has('removeDefender')) t.add('removeDefender');
    if (has('trap')) t.add('trap');
    if (has('promote', 'createPassed', 'pushPassed')) t.add('pawns');
    if (!t.size && m.captured && !guarded && VAL[m.captured] >= 3) t.add('free');
    if (!t.size && m.captured) t.add('exchange');
  }
  if ((p.mate > 1 || p.line.length > 2) && detectSacrifice(p.fen, uciToObj(p.line[0]), { pv: p.line.slice(1) })) t.add('sac');
  if (!t.size) { if (p.line.length > 1) t.add('quiet'); else continue; }
  if (p.level <= 3) t.add('mix');
  const level = Math.min(9, p.level + (p.line.length - 1) / 2);
  out.push([p.fen, p.line.join(' '), [...t].join(' '), level, p.prev || '', p.mate || 0]);
}
// Not more than 90 of the commonest kinds, so practice stays varied.
const n = {};
const keep = out.filter((p) => { const k = p[2].split(' ')[0]; n[k] = (n[k] || 0) + 1; return n[k] <= 110; });
fs.writeFileSync('js/puzzles.js', `// Made by scripts/mine-puzzles.mjs and scripts/build-puzzles.mjs from games between Tabiya's own bots.
// [position, solution, themes, difficulty 1-9, move played just before, mate in n]
const P = ${JSON.stringify(keep).replace(/\],\[/g, '],\n[')};
export const PUZZLES = P.map(([fen, line, themes, level, prev, mate]) => ({ fen, line: line.split(' '), themes: themes.split(' '), level, prev, mate }));
export const THEMES = [
  ['free', 'Free pieces'], ['mate1', 'Mate in one'], ['mate2', 'Mate in two'], ['mate3', 'Mate in three'], ['nfork', 'Knight forks'], ['fork', 'Other forks'],
  ['pin', 'Pins'], ['skewer', 'Skewers'], ['discovered', 'Discovered attacks'], ['removeDefender', 'Removing the guard'], ['trap', 'Trapped pieces'],
  ['backrank', 'Back row'], ['queenmate', 'Queen at the door'], ['sac', 'Sacrifices'], ['exchange', 'Winning trades'], ['pawns', 'Passed pawns'], ['quiet', 'Quiet moves'],
];
`);
const c = {}; for (const p of keep) for (const t of p[2].split(' ')) c[t] = (c[t] || 0) + 1;
console.log(keep.length, c);
