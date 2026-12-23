// Makes the app icons from Tabiya's portrait: assets/icon.svg and the PNG sizes, on the green of the board.
// Needs Chrome (set CHROME to its path if it is not in the usual place). Run with: npm run icons
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { crc32, deflateSync, inflateSync } from 'node:zlib';

const GREEN = '#17603f';
const data = (f) => `data:image/webp;base64,${readFileSync(`assets/tabiya/${f}.webp`).toString('base64')}`;
// The vector icon carries the small picture inside it, because an icon may not load other files.
writeFileSync('assets/icon.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160"><rect width="160" height="160" fill="${GREEN}"/><image href="${data('happy-s')}" x="-14" y="-3" width="196" height="172.48"/></svg>\n`);

const chrome = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find((p) => p && existsSync(p));
if (!chrome) throw new Error('Chrome not found: set CHROME to its path');
const dir = mkdtempSync(join(tmpdir(), 'tabiya-icons-'));
const layer = (f) => `<image href="${data(f)}" x="-72" y="-72" width="1104" height="1104"/>`;
const art = `${layer('body')}${layer('head')}<image href="${data('happy')}" x="396" y="340" width="448" height="344"/>`;
// The maskable icon keeps the whole head inside the middle circle, so a round mask never cuts the face.
for (const [name, size, box] of [['icon-192', 192, '50 -70 900 900'], ['icon-512', 512, '50 -70 900 900'], ['apple-touch-icon', 180, '30 -90 940 940'], ['maskable-512', 512, '-90 -190 1180 1180']]) {
  const html = join(dir, `${name}.html`);
  const png = join(dir, `${name}.png`);
  writeFileSync(html, `<style>body{margin:0;background:${GREEN}}svg{display:block;width:${size}px;height:${size}px}</style><svg viewBox="${box}">${art}</svg>`);
  execFileSync(chrome, ['--headless=new', `--user-data-dir=${join(dir, 'profile')}`, '--hide-scrollbars', '--force-device-scale-factor=1', `--window-size=${size},${size}`, `--screenshot=${png}`, pathToFileURL(html).href], { stdio: 'ignore' });
  if (!existsSync(png)) throw new Error(`Chrome did not draw ${name}`);
  const small = to256(readPNG(readFileSync(png)));
  writeFileSync(`assets/icons/${name}.png`, small);
  console.log(name, small.length);
}

/** Reads the kind of PNG that Chrome writes: 8 bits, RGB or RGBA, not interlaced. */
function readPNG(b) {
  let p = 8;
  let w; let h; let n;
  const parts = [];
  while (p < b.length) {
    const len = b.readUInt32BE(p);
    const type = b.toString('latin1', p + 4, p + 8);
    const d = b.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); n = d[9] === 6 ? 4 : 3; }
    if (type === 'IDAT') parts.push(d);
    p += len + 12;
  }
  const raw = inflateSync(Buffer.concat(parts));
  const row = w * n;
  const out = new Uint8Array(row * h);
  for (let y = 0; y < h; y++) {
    const kind = raw[y * (row + 1)];
    for (let x = 0; x < row; x++) {
      const i = y * row + x;
      const a = x >= n ? out[i - n] : 0;
      const u = y ? out[i - row] : 0;
      const c = x >= n && y ? out[i - row - n] : 0;
      const [pa, pb, pc] = [Math.abs(u - c), Math.abs(a - c), Math.abs(a + u - 2 * c)];
      const guess = [0, a, u, (a + u) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? u : c][kind];
      out[i] = raw[y * (row + 1) + 1 + x] + guess;
    }
  }
  return { w, h, n, px: out };
}

/** Writes a PNG with a palette of 256 colours (median cut, then a light Floyd-Steinberg dither). */
function to256({ w, h, n, px }) {
  const all = Array.from({ length: w * h }, (_, i) => [px[i * n], px[i * n + 1], px[i * n + 2]]);
  const measure = (list) => {
    let best = { span: -1, ch: 0 };
    for (let ch = 0; ch < 3; ch++) { let lo = 255; let hi = 0; for (const c of list) { lo = Math.min(lo, c[ch]); hi = Math.max(hi, c[ch]); } if (hi - lo > best.span) best = { span: hi - lo, ch }; }
    return { list, ...best, score: best.span * Math.sqrt(list.length) };
  };
  const boxes = [measure(all)];
  while (boxes.length < 256) {
    boxes.sort((a, b) => b.score - a.score);
    const { list, ch, span } = boxes[0];
    if (!span) break;
    list.sort((a, b) => a[ch] - b[ch]);
    let cut = list.length >> 1;
    while (cut < list.length && list[cut][ch] === list[cut - 1][ch]) cut++;
    if (cut === list.length) { cut = list.length >> 1; while (cut > 1 && list[cut][ch] === list[cut - 1][ch]) cut--; }
    boxes.splice(0, 1, measure(list.slice(0, cut)), measure(list.slice(cut)));
  }
  const pal = boxes.map(({ list }) => [0, 1, 2].map((c) => Math.round(list.reduce((s, v) => s + v[c], 0) / list.length)));
  const err = new Float32Array((w + 2) * (h + 1) * 3);
  const rows = Buffer.alloc((w + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const e = (y * (w + 2) + x + 1) * 3;
    const c = [0, 1, 2].map((k) => px[(y * w + x) * n + k] + err[e + k] * 0.6);
    let best = 0; let far = Infinity;
    pal.forEach((q, i) => { const d = (q[0] - c[0]) ** 2 * 2 + (q[1] - c[1]) ** 2 * 4 + (q[2] - c[2]) ** 2 * 3; if (d < far) { far = d; best = i; } });
    rows[y * (w + 1) + 1 + x] = best;
    for (let k = 0; k < 3; k++) {
      const d = c[k] - pal[best][k];
      const down = e + (w + 2) * 3 + k;
      err[e + 3 + k] += (d * 7) / 16; err[down - 3] += (d * 3) / 16; err[down] += (d * 5) / 16; err[down + 3] += d / 16;
    }
  }
  const chunk = (type, d) => { const t = Buffer.concat([Buffer.from(type, 'latin1'), d]); const o = Buffer.alloc(8 + t.length); o.writeUInt32BE(d.length); t.copy(o, 4); o.writeUInt32BE(crc32(t), 4 + t.length); return o; };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 3;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('PLTE', Buffer.from(pal.flat())), chunk('IDAT', deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
