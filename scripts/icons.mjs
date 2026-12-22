// Draws the app icons from the character in js/tabiya.js: assets/icon.svg and the PNG sizes.
// Needs Chrome (set CHROME to its path if it is not in the usual place). Run with: npm run icons
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { faceSVG } from '../js/tabiya.js';

const inner = faceSVG('happy', { small: true, stripes: 0, crown: false }).replace(/^<svg[^>]*>|<\/svg>$/g, '').replace('style="--tilt:-3deg"', 'transform="rotate(-3 80 100)"').replaceAll('var(--collar, #e4412b)', '#e4412b');
const icon = (pad) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${26 - pad} ${14 - pad} ${108 + 2 * pad} ${108 + 2 * pad}"><path d="M${26 - pad} ${14 - pad}h${108 + 2 * pad}v${108 + 2 * pad}h-${108 + 2 * pad}z" fill="#17603f"/>${inner}</svg>`;
writeFileSync('assets/icon.svg', `${icon(0)}\n`);

const chrome = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find((p) => p && existsSync(p));
if (!chrome) throw new Error('Chrome not found: set CHROME to its path');
const dir = mkdtempSync(join(tmpdir(), 'tabiya-icons-'));
for (const [name, size, pad] of [['icon-192', 192, 0], ['icon-512', 512, 0], ['apple-touch-icon', 180, 0], ['maskable-512', 512, 20]]) {
  // The body goes on past the bottom edge, so the padded icon still looks whole.
  const html = join(dir, `${name}.html`);
  const png = join(dir, `${name}.png`);
  writeFileSync(html, `<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${icon(pad)}`);
  execFileSync(chrome, ['--headless=new', `--user-data-dir=${join(dir, 'profile')}`, '--hide-scrollbars', '--force-device-scale-factor=1', `--window-size=${size},${size}`, `--screenshot=${png}`, pathToFileURL(html).href], { stdio: 'ignore' });
  if (!existsSync(png)) throw new Error(`Chrome did not draw ${name}`);
  copyFileSync(png, `assets/icons/${name}.png`);
}
console.log('Icons written.');
