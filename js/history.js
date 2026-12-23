// Game history, progress stats and "puzzles from your mistakes" (spaced repetition).
// Everything lives in localStorage; the functions take an optional storage so they can run in Node.
import { uciToSan } from './chesslib.js';

export const HISTORY_KEY = 'tabiya.history.v1';
export const PUZZLE_KEY = 'tabiya.puzzles.v1';
export const MAX_GAMES = 200;
export const PUZZLE_CLASSES = new Set(['mistake', 'blunder', 'miss']);

const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;
/** Leitner boxes: how long a puzzle rests after being solved from box n. */
const INTERVALS = [0, 1 * DAY, 3 * DAY, 7 * DAY, 21 * DAY, 60 * DAY];
/** A failed puzzle comes back in the same session, after a few others. */
const RETRY_AFTER = 3 * MIN;

const store = (s) => s || globalThis.localStorage;

function readJSON(key, fallback, storage) {
  try {
    const v = JSON.parse(store(storage).getItem(key) || 'null');
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

const isQuota = (e) => e && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22 || e.code === 1014);

// ------------------------------------------------------------------ games
const list_ = (x) => (Array.isArray(x) ? x.filter((m) => m && typeof m.fen === 'string' && typeof m.best === 'string') : []);
export function loadHistory(storage) {
  const list = readJSON(HISTORY_KEY, [], storage);
  return Array.isArray(list) ? list.filter((g) => g && g.id && typeof g.moves === 'string').map((g) => ({
    ...g, mistakes: list_(g.mistakes), retried: list_(g.retried), cls: Array.isArray(g.cls) ? g.cls : [], ev: Array.isArray(g.ev) ? g.ev : [],
  })) : [];
}

/** Writes the list, dropping the oldest games while the browser says the storage is full. */
function writeHistory(list, storage) {
  let games = list.slice(-MAX_GAMES);
  while (games.length) {
    try {
      store(storage).setItem(HISTORY_KEY, JSON.stringify(games));
      return games;
    } catch (e) {
      if (!isQuota(e)) {
        console.warn('Could not save game history', e);
        return games;
      }
      games = games.slice(Math.max(1, Math.floor(games.length * 0.2)));
    }
  }
  try {
    store(storage).removeItem(HISTORY_KEY);
  } catch {
    /* nothing more to do */
  }
  return games;
}

/** Adds a finished game, or replaces it when the same game ends again (after a takeback). */
export function saveRecord(rec, storage) {
  const list = loadHistory(storage).filter((g) => g.id !== rec.id);
  list.push(rec);
  list.sort((a, b) => a.date - b.date);
  return writeHistory(list, storage);
}

export const newGameId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/** A puzzle from one of your moves, or null if it was not a mistake worth practising. */
export function toMistake(e, ply, prevUci = null) {
  if (e.by !== 'user' || !PUZZLE_CLASSES.has(e.cls)) return null;
  const best = e.pre?.lines?.[0];
  if (!best?.move || best.move === e.uci) return null;
  return {
    ply,
    fen: e.fenBefore,
    san: e.san,
    uci: e.uci,
    best: best.move,
    bestSan: safeSan(e.fenBefore, best.move),
    pv: (best.pv || [best.move]).slice(0, 6),
    cls: e.cls,
    loss: Math.round((e.loss || 0) * 10) / 10,
    prev: prevUci,
  };
}

/**
 * Compact record of a finished game.
 * history: main.js history entries; opening: name or null; acc: user accuracy or null; counts: per class;
 * retried: mistakes you took back during the game (they are not in the moves, but still make puzzles).
 */
export function buildRecord({ id, rating, userColor, result, reason, opening, pgn, history, acc, counts, retried = [], date = Date.now() }) {
  const mistakes = history.map((e, ply) => toMistake(e, ply, ply > 0 ? history[ply - 1].uci : null)).filter(Boolean);
  return {
    id,
    date,
    rating,
    userColor,
    result,
    reason,
    opening: opening || null,
    pgn,
    moves: history.map((e) => e.san).join(' '),
    cls: history.map((e) => e.cls || null),
    ev: history.map((e) => compactScore(e.evalAfter)),
    acc: acc == null ? null : Math.round(acc * 10) / 10,
    counts: { ...counts },
    mistakes,
    retried,
  };
}

function safeSan(fen, uci) {
  try {
    return uciToSan(fen, uci);
  } catch {
    return uci;
  }
}

function compactScore(s) {
  if (!s) return null;
  if (s.mate !== undefined) return { mate: s.mate };
  return { cp: Math.max(-3000, Math.min(3000, Math.round(s.cp))) };
}

// ------------------------------------------------------------------ progress
export function aggregate(games) {
  const out = { games: games.length, w: 0, d: 0, l: 0, avgAcc: null, series: [], cls: {} };
  let sum = 0;
  let n = 0;
  for (const g of games) {
    if (g.result === 'win') out.w++;
    else if (g.result === 'lose') out.l++;
    else if (g.result === 'draw') out.d++;
    if (typeof g.acc === 'number') {
      sum += g.acc;
      n++;
      out.series.push(g.acc);
    }
    for (const [k, v] of Object.entries(g.counts || {})) out.cls[k] = (out.cls[k] || 0) + v;
  }
  if (n) out.avgAcc = sum / n;
  return out;
}

/** Accuracy over time, as an inline SVG (the last `max` games). The first/last values are labelled outside it, in HTML. */
export function sparklineSVG(values, { max = 30, w = 420, h = 90 } = {}) {
  const vals = values.slice(-max);
  if (!vals.length) return '';
  const padL = 12;
  const padR = 12;
  const padY = 12;
  const lo = Math.max(0, Math.min(...vals) - 5);
  const hi = Math.min(100, Math.max(...vals) + 5);
  const span = Math.max(10, hi - lo);
  const X = (i) => (vals.length === 1 ? (padL + w - padR) / 2 : padL + (i / (vals.length - 1)) * (w - padL - padR));
  const Y = (v) => h - padY - ((v - lo) / span) * (h - 2 * padY);
  const pts = vals.map((v, i) => [X(i), Y(v)]);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const area = `${line} L${pts[pts.length - 1][0].toFixed(1)} ${h - 4} L${pts[0][0].toFixed(1)} ${h - 4} Z`;
  const first = pts[0];
  const last = pts[pts.length - 1];
  const label = (v) => `${Math.round(v)}%`;
  const dots = pts.map(([x, y]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.2" fill="var(--teal)"/>`).join('');
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" role="img" aria-label="Accuracy over your last ${vals.length} games, from ${label(vals[0])} to ${label(vals[vals.length - 1])}">
    <rect x="0" y="0" width="${w}" height="${h}" rx="10" fill="var(--bg3)"/>
    <path d="${area}" fill="var(--teal)" opacity=".16"/>
    <path d="${line}" fill="none" stroke="var(--teal)" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>
    ${dots}
    <circle cx="${first[0].toFixed(1)}" cy="${first[1].toFixed(1)}" r="4" fill="var(--bg2)" stroke="var(--teal)" stroke-width="2"/>
    <circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="4.5" fill="var(--accent)" stroke="var(--bg2)" stroke-width="2"/>
  </svg>`;
}

// ------------------------------------------------------------------ puzzles
export function loadPuzzleState(storage) {
  const s = readJSON(PUZZLE_KEY, {}, storage);
  return s && typeof s === 'object' && !Array.isArray(s) ? s : {};
}

function savePuzzleState(state, storage) {
  try {
    store(storage).setItem(PUZZLE_KEY, JSON.stringify(state));
  } catch (e) {
    console.warn('Could not save puzzle progress', e);
  }
}

/** Every mistake from the stored games, newest game first, with its repetition state. */
export function puzzleList(games, state = {}) {
  const out = [];
  for (const g of [...games].reverse()) {
    const seen = new Set(); // one puzzle per position, even if you got it wrong several times
    for (const [m, tag] of [...(g.mistakes || []).map((x) => [x, '']), ...(g.retried || []).map((x) => [x, ':r'])]) {
      if (seen.has(m.fen)) continue;
      seen.add(m.fen);
      const id = `${g.id}:${m.ply}${tag}`;
      const st = state[id] || { box: 0, due: 0, solved: 0, failed: 0 };
      out.push({ ...m, id, gameId: g.id, date: g.date, rating: g.rating, opening: g.opening, st });
    }
  }
  return out;
}

export const dueCount = (puzzles, now = Date.now()) => puzzles.filter((p) => p.st.due <= now).length;

/** The next puzzle: due ones first (lowest box, then oldest due); otherwise the one due soonest. */
export function pickNext(puzzles, { now = Date.now(), skip = null } = {}) {
  let pool = puzzles.filter((p) => p.id !== skip);
  if (!pool.length) pool = puzzles;
  if (!pool.length) return null;
  const due = pool.filter((p) => p.st.due <= now);
  const list = due.length ? due : pool;
  return [...list].sort((a, b) => (due.length ? a.st.box - b.st.box : 0) || a.st.due - b.st.due)[0];
}

/** Records an attempt. Solved: up one box. Failed: back to box 0, returns in a few minutes. */
export function markPuzzle(id, ok, { now = Date.now(), storage } = {}) {
  const state = loadPuzzleState(storage);
  const st = state[id] || { box: 0, due: 0, solved: 0, failed: 0 };
  if (ok) {
    st.box = Math.min(INTERVALS.length - 1, st.box + 1);
    st.solved++;
    st.due = now + INTERVALS[st.box];
  } else {
    st.box = 0;
    st.failed++;
    st.due = now + RETRY_AFTER;
  }
  st.last = now;
  state[id] = st;
  savePuzzleState(state, storage);
  return st;
}
