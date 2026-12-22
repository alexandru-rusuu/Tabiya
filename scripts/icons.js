// Renders the PWA PNG icons from the pawn-character design in assets/icon.svg.
// No dependencies: shapes are rasterised by hand (4x4 supersampling) and
// encoded with Node's built-in zlib. Run with: node scripts/icons.js
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const TEAL = hex('#17603f');
const BODY = hex('#dfe8db');
const COLLAR = hex('#ffc21a');
const HEAD = hex('#f7faf4');
const INK = hex('#14272a');

// --- geometry helpers, all in the 64x64 units of icon.svg -----------------
const cubic = (p0, p1, p2, p3, n = 24) => Array.from({ length: n + 1 }, (_, i) => {
  const t = i / n, u = 1 - t;
  return [
    u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
    u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
  ];
});
const quad = (p0, p1, p2, n = 16) => Array.from({ length: n + 1 }, (_, i) => {
  const t = i / n, u = 1 - t;
  return [u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]];
});
function inPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function distToSeg(x, y, [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
}
const inRoundRect = (x, y, rx0, ry0, w, h, r) => {
  if (x < rx0 || y < ry0 || x > rx0 + w || y > ry0 + h) return false;
  const cx = Math.max(rx0 + r, Math.min(rx0 + w - r, x));
  const cy = Math.max(ry0 + r, Math.min(ry0 + h - r, y));
  return Math.hypot(x - cx, y - cy) <= r;
};

// The pawn: body path "M20 58 C20 49 24 43 27 38 L37 38 C40 43 44 49 44 58 Z".
const bodyPoly = [...cubic([20, 58], [20, 49], [24, 43], [27, 38]), ...cubic([37, 38], [40, 43], [44, 49], [44, 58])];
const mouth = quad([29, 30], [32, 32], [35, 30]);

// Colour of the character at (x, y) in icon units, or null for background.
function character(x, y) {
  if (Math.hypot(x - 26.5, y - 23) <= 2.4 || Math.hypot(x - 37.5, y - 23) <= 2.4) return INK;
  for (let i = 1; i < mouth.length; i++) if (distToSeg(x, y, mouth[i - 1], mouth[i]) <= 1) return INK;
  if (Math.hypot(x - 32, y - 24) <= 15) return HEAD;
  if (inRoundRect(x, y, 22, 36, 20, 5, 2.5)) return COLLAR;
  if (inPoly(x, y, bodyPoly)) return BODY;
  return null;
}

// --- rendering -----------------------------------------------------------
// maskable: full-bleed background, character shrunk into the 80% safe zone.
function render(size, { maskable = false } = {}) {
  const px = Buffer.alloc(size * size * 4);
  const SS = 4;
  const scale = maskable ? 0.72 : 1; // character scale around the centre
  for (let py = 0; py < size; py++) {
    for (let pxl = 0; pxl < size; pxl++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const x = ((pxl + (sx + 0.5) / SS) / size) * 64;
          const y = ((py + (sy + 0.5) / SS) / size) * 64;
          const bgOn = maskable || inRoundRect(x, y, 0, 0, 64, 64, 16);
          if (!bgOn) continue;
          // Maskable icons get the character centred a touch lower so the pawn reads balanced.
          const cx = 32 + (x - 32) / scale, cy = (maskable ? 34 : 32) + (y - 32) / scale;
          const c = character(cx, cy) || TEAL;
          r += c[0]; g += c[1]; b += c[2]; a += 255;
        }
      }
      const n = SS * SS, i = (py * size + pxl) * 4;
      // Store premultiplied-then-unpremultiplied colour so edges don't darken.
      const cov = a / 255;
      px[i] = cov ? Math.round(r / cov) : 0;
      px[i + 1] = cov ? Math.round(g / cov) : 0;
      px[i + 2] = cov ? Math.round(b / cov) : 0;
      px[i + 3] = Math.round(a / n);
    }
  }
  return png(size, size, px);
}

// --- PNG encoder ---------------------------------------------------------
const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync('assets/icons', { recursive: true });
const out = [
  ['assets/icons/icon-192.png', render(192)],
  ['assets/icons/icon-512.png', render(512)],
  ['assets/icons/maskable-512.png', render(512, { maskable: true })],
  ['assets/icons/apple-touch-icon.png', render(180, { maskable: true })], // iOS rounds corners itself
];
for (const [file, buf] of out) {
  writeFileSync(file, buf);
  console.log(`${file} (${buf.length} bytes)`);
}
