// Chess by post: a whole game inside a link. Two characters per move, no server anywhere.
import { Chess } from '../vendor/chess.js';
import { SITE } from './games.js';

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const num = (sq) => (Number(sq[1]) - 1) * 8 + sq.charCodeAt(0) - 97;
const name = (n) => 'abcdefgh'[n % 8] + (Math.floor(n / 8) + 1);
const MAX = 600;

/** Verbose moves -> text: from, to, and the piece when a pawn promotes. */
export const pack = (moves) => moves.map((m) => ABC[num(m.from)] + ABC[num(m.to)] + (m.promotion || '')).join('');

/** Text -> a Chess with the moves played, or null when it is not a legal game. */
export function unpack(text) {
  const c = new Chess();
  let n = 0;
  for (let i = 0; i < text.length;) {
    const a = ABC.indexOf(text[i]);
    const b = ABC.indexOf(text[i + 1] || ' ');
    if (a < 0 || b < 0 || ++n > MAX) return null;
    const m = { from: name(a), to: name(b) };
    i += 2;
    const p = c.get(m.from);
    if (p?.type === 'p' && '18'.includes(m.to[1])) m.promotion = text[i++];
    try { c.move(m); } catch { return null; }
  }
  return c;
}

export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (x) => ABC[x % 62]).join('');
const clean = (s, n) => String(s || '').replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim().slice(0, n);

/** { id, moves, up: 'w' | 'b' | null (who gave up), from, msg } <-> the part of the link after #. The id goes last: apps like to eat a dot at the end. */
export const write = ({ id, moves, up = null, from = '', msg = '' }) => [moves || '-', up || '-', clean(from, 20), clean(msg, 140), id].map(encodeURIComponent).join('/').replace(/[()'!*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`);
export function read(hash) {
  const parts = String(hash).replace(/^#/, '').split('/');
  if (parts.length !== 5) return null;
  let p;
  try { p = parts.map(decodeURIComponent); } catch { return null; }
  const [moves, up, from, msg, id] = p;
  if (!/^[A-Za-z0-9]{6}$/.test(id) || !/^[-wb]$/.test(up)) return null;
  const chess = unpack(moves === '-' ? '' : moves);
  return chess && { id, moves: moves === '-' ? '' : moves, up: up === '-' ? null : up, from: clean(from, 20), msg: clean(msg, 140), chess };
}
export const letterLink = (x) => `${SITE}post.html#${write(x)}`;

/**
 * What to do with a card that arrives, given what I remember of that game.
 * -> 'new' (never seen: I am the side to move), 'next' (their answer), 'old' (I am further already), 'odd' (a different game under the same number)
 */
export function arrive(card, mine) {
  if (!mine) return 'new';
  if (card.moves === mine.moves) return card.up && !mine.up ? 'next' : 'old';
  if (card.moves.startsWith(mine.moves)) return 'next';
  return mine.moves.startsWith(card.moves) ? 'old' : 'odd';
}

const KEY = 'tabiya.post.v1';
export function loadPost() {
  try { const p = JSON.parse(localStorage.getItem(KEY) || '{}'); return p && typeof p === 'object' && p.games ? p : { name: '', games: {} }; } catch { return { name: '', games: {} }; }
}
export function savePost(p) {
  // Thirty games are plenty: the ones untouched the longest go first.
  p.games = Object.fromEntries(Object.entries(p.games).sort((a, b) => b[1].at - a[1].at).slice(0, 30));
  try { localStorage.setItem(KEY, JSON.stringify(p)); return true; } catch { return false; }
}
