// Makes the app icons from Tabiya's portrait: assets/icon.svg and the PNG sizes.
// Needs Chrome (set CHROME to its path if it is not in the usual place). Run with: npm run icons
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const data = (f) => `data:image/webp;base64,${readFileSync(`assets/tabiya/${f}.webp`).toString('base64')}`;
// The vector icon carries the small picture inside it, because an icon may not load other files.
writeFileSync('assets/icon.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160"><image href="${data('neutral-s')}" width="160" height="160"/></svg>\n`);

const chrome = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find((p) => p && existsSync(p));
if (!chrome) throw new Error('Chrome not found: set CHROME to its path');
const dir = mkdtempSync(join(tmpdir(), 'tabiya-icons-'));
// The maskable icon keeps the whole picture, so a round mask never cuts the face.
for (const [name, size, box] of [['icon-192', 192, '150 30 780 780'], ['icon-512', 512, '150 30 780 780'], ['apple-touch-icon', 180, '150 30 780 780'], ['maskable-512', 512, '0 0 1024 1024']]) {
  const html = join(dir, `${name}.html`);
  const png = join(dir, `${name}.png`);
  writeFileSync(html, `<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style><svg viewBox="${box}"><image href="${data('neutral')}" width="1024" height="1024"/></svg>`);
  execFileSync(chrome, ['--headless=new', `--user-data-dir=${join(dir, 'profile')}`, '--hide-scrollbars', '--force-device-scale-factor=1', `--window-size=${size},${size}`, `--screenshot=${png}`, pathToFileURL(html).href], { stdio: 'ignore' });
  if (!existsSync(png)) throw new Error(`Chrome did not draw ${name}`);
  copyFileSync(png, `assets/icons/${name}.png`);
}
console.log('Icons written.');
