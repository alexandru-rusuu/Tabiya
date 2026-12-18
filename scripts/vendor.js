// Copiază în vendor/ fișierele de care are nevoie browserul (după `npm install`).
import { copyFileSync, mkdirSync } from 'node:fs';

mkdirSync('vendor/stockfish', { recursive: true });
mkdirSync('assets/fonts', { recursive: true });
const files = [
  ['node_modules/chess.js/dist/esm/chess.js', 'vendor/chess.js'],
  ['node_modules/chess.js/LICENSE', 'vendor/chess.js.LICENSE'],
  ['node_modules/stockfish/bin/stockfish-19-lite-single.js', 'vendor/stockfish/stockfish-19-lite-single.js'],
  ['node_modules/stockfish/bin/stockfish-19-lite-single.wasm', 'vendor/stockfish/stockfish-19-lite-single.wasm'],
  ['node_modules/stockfish/Copying.txt', 'vendor/stockfish/Copying.txt'],
  ...['sora', 'inter'].flatMap((f) => ['latin', 'latin-ext'].map((sub) => [
    `node_modules/@fontsource-variable/${f}/files/${f}-${sub}-wght-normal.woff2`,
    `assets/fonts/${f}-${sub}-wght-normal.woff2`,
  ])),
];
for (const [from, to] of files) {
  copyFileSync(from, to);
  console.log(`${from} -> ${to}`);
}
