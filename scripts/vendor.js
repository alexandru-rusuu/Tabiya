// Copiază în vendor/ fișierele de care are nevoie browserul (după `npm install`).
import { copyFileSync, mkdirSync } from 'node:fs';

mkdirSync('vendor/stockfish', { recursive: true });
const files = [
  ['node_modules/chess.js/dist/esm/chess.js', 'vendor/chess.js'],
  ['node_modules/chess.js/LICENSE', 'vendor/chess.js.LICENSE'],
  ['node_modules/stockfish/bin/stockfish-19-lite-single.js', 'vendor/stockfish/stockfish-19-lite-single.js'],
  ['node_modules/stockfish/bin/stockfish-19-lite-single.wasm', 'vendor/stockfish/stockfish-19-lite-single.wasm'],
  ['node_modules/stockfish/Copying.txt', 'vendor/stockfish/Copying.txt'],
];
for (const [from, to] of files) {
  copyFileSync(from, to);
  console.log(`${from} -> ${to}`);
}
