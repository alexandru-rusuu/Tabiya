// Course progress. Everything stays in this browser; there is no account and nothing is sent anywhere.
import { LESSONS } from './lessons.js';

const KEY = 'tabiya.course.v1';
const blank = () => ({ done: {}, solved: 0, tried: 0, missed: [], days: {}, daily: null, best: 0, runs: 0, crown: null });

export function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    return s && typeof s === 'object' && s.done ? { ...blank(), ...s } : blank();
  } catch {
    return blank();
  }
}
export function save(s) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* private window or full storage: progress lasts until the page closes */
  }
  return s;
}
export function update(fn) {
  const s = load();
  fn(s);
  return save(s);
}
export const finish = (sq) => update((s) => { s.done[sq] ||= Date.now(); });
// One piece per lesson, a1 to h1, then a2 to h2 and so on. Lower case is black.
const PIECES = 'PRBQKNPk' + 'QkRPqQrK' + 'nRPqQRbP' + 'RQRrNBQQ' + 'NPBRBNBr' + 'PNKQBPpB' + 'PKKkRrRP' + 'NRBPRQRQ';
export const pieceOf = (l) => { const p = PIECES[l.i]; return `assets/pieces/cburnett/${p === p.toUpperCase() ? 'w' : 'b'}${p.toUpperCase()}.svg`; };

/** The first square not finished yet, or null when the board is full. */
export const nextLesson = (s = load()) => LESSONS.find((l) => !s.done[l.sq]) || null;

export const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Small seeded generator, so everybody gets the same daily puzzles. */
export function seeded(text) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) + 0x9e3779b9;
    h ^= h >>> 13;
    return (h >>> 0) / 4294967296;
  };
}
export function shuffle(list, rnd) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------------------------------------------------------------- moving to another device
const OWN = /^tabiya\.[\w.]+$/;
export function backup() {
  const data = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (OWN.test(k)) data[k] = localStorage.getItem(k);
  }
  return JSON.stringify({ app: 'tabiya', version: 1, saved: new Date().toISOString(), data });
}
/** Throws if the file is not a Tabiya backup. Only our own keys with valid JSON are written. */
export function restore(text) {
  const f = JSON.parse(text);
  if (f?.app !== 'tabiya' || typeof f.data !== 'object' || !f.data) throw new Error('Not a Tabiya file');
  const items = Object.entries(f.data).filter(([k, v]) => OWN.test(k) && typeof v === 'string');
  for (const [, v] of items) JSON.parse(v);
  for (const [k, v] of items) localStorage.setItem(k, v);
  return items.length;
}
