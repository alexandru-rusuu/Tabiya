// Course progress. Everything stays in this browser; there is no account and nothing is sent anywhere.
import { LESSONS } from './lessons.js';

const KEY = 'tabiya.course.v1';
const blank = () => ({ done: {}, solved: 0, tried: 0, missed: [], days: {}, daily: null, best: 0, runs: 0, crown: null });

const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const num = (x) => (Number.isFinite(x) && x > 0 ? Math.floor(x) : 0);
/** Whatever was stored, damaged or edited by hand, comes out in the right shape. */
function tidy(s) {
  const b = blank();
  if (!isObj(s) || !isObj(s.done)) return b;
  const d = s.daily;
  return {
    ...b,
    done: Object.fromEntries(Object.entries(s.done).filter(([k, v]) => /^[a-h][1-8]$/.test(k) && v)),
    solved: num(s.solved), tried: num(s.tried), best: num(s.best), runs: num(s.runs),
    missed: Array.isArray(s.missed) ? s.missed.filter((x) => typeof x === 'string' || typeof x === 'number') : [],
    days: isObj(s.days) ? Object.fromEntries(Object.entries(s.days).filter(([k, v]) => /^\d{4}-\d\d-\d\d$/.test(k) && num(v)).map(([k, v]) => [k, num(v)])) : {},
    daily: isObj(d) && /^\d{4}-\d\d-\d\d$/.test(d.day) && Array.isArray(d.marks) ? { day: d.day, marks: d.marks.slice(0, 3).map(Boolean), secs: num(d.secs) } : null,
    crown: typeof s.crown === 'string' && /^[qrbn]$/.test(s.crown) ? s.crown : null,
  };
}

export function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    return tidy(s);
  } catch {
    return blank();
  }
}
export function save(s) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Private window or full storage: nothing is kept. The page says so (see life.js).
    globalThis.document?.dispatchEvent(new Event('tabiya:unsaved'));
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
  if (!items.length) throw new Error('Nothing in it');
  for (const [k, v] of items) {
    const x = JSON.parse(v);
    if (k === KEY && !(isObj(x) && isObj(x.done))) throw new Error('Damaged');
  }
  const old = items.map(([k]) => [k, localStorage.getItem(k)]);
  try {
    for (const [k, v] of items) localStorage.setItem(k, v);
  } catch (e) { // no room for all of it: back to what was there
    for (const [k, v] of old) { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); }
    throw e;
  }
  return items.length;
}
