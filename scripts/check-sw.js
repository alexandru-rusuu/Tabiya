// Checks that sw.js precaches files that exist, and every JS module the app ships.
// Run with: node scripts/check-sw.js (the Pages workflow runs it before deploying).
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const src = readFileSync('sw.js', 'utf8');
const block = src.slice(src.indexOf('const SHELL = ['), src.indexOf('];', src.indexOf('const SHELL = [')));
const paths = [...block.matchAll(/'([^']+)'/g)].map((m) => m[1]).filter((p) => !/^([wb][KQRBNP]|[a-z]+)$/.test(p));
const pieces = /\.map\(\(p\) => `assets\/pieces\/(\w+)\/\$\{p\}\.svg`\)/.exec(block);
if (pieces) for (const p of ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP']) paths.push(`assets/pieces/${pieces[1]}/${p}.svg`);

const problems = [];
for (const p of paths) if (p !== './' && !existsSync(p)) problems.push(`listed but missing: ${p}`);
for (const f of readdirSync('js').filter((f) => f.endsWith('.js'))) {
  if (!paths.includes(`js/${f}`)) problems.push(`not precached: js/${f}`);
}
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`sw.js precache list OK (${paths.length} entries)`);
