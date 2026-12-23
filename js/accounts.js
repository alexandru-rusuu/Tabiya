// Public games of a Lichess or Chess.com player, or a PGN file with many games in it.
// The request goes from this browser straight to that site; there is nothing of ours in between.
import { readPGN } from './importer.js';

export const SITES = { lichess: 'Lichess', chesscom: 'Chess.com' };
const NAME = /^[A-Za-z0-9][\w-]{1,29}$/;
const STANDARD = /^(standard|chess|from position)$/i;

/** Several games in one text -> one text per game. */
export function splitPGN(text) {
  return String(text || '').replace(/\r\n?/g, '\n').split(/\n(?=\[Event )/).map((s) => s.trim()).filter(Boolean);
}
const tag = (pgn, name) => new RegExp(`^\\[${name} "([^"]*)"\\]`, 'm').exec(pgn)?.[1] || '';

/** "600+5" -> seconds each side gets for the game; 0 when there is no such clock (a game by post). */
const budget = (tc) => { const m = /^(\d+)(?:\+(\d+))?$/.exec(tc); return m ? Number(m[1]) + 40 * Number(m[2] || 0) : 0; };
export function speedOf(tc) {
  const s = budget(tc);
  return !s ? 'slow' : s < 180 ? 'bullet' : s < 480 ? 'blitz' : s < 1500 ? 'rapid' : 'classical';
}

/** Share of the starting time left after each move, or null when the game has no (complete) clock. */
function clocks(pgn, plies, tc) {
  const base = Number(/^\d+/.exec(tc)?.[0] || 0);
  const all = [...pgn.matchAll(/\[%clk (\d+):(\d+):(\d+(?:\.\d+)?)\]/g)].map((m) => m[1] * 3600 + m[2] * 60 + Number(m[3]));
  return base && !tc.includes('/') && all.length === plies ? all.map((s) => Math.round((s / base) * 1000) / 1000) : null;
}

/** One PGN -> a game seen from `user`'s side, or null when it is not one I can use. */
export function readGame(pgn, user) {
  const variant = tag(pgn, 'Variant');
  if ((variant && !STANDARD.test(variant)) || tag(pgn, 'FEN')) return null;
  let g;
  try { g = readPGN(pgn); } catch { return null; }
  const me = user.toLowerCase();
  const color = g.white.toLowerCase() === me ? 'w' : g.black.toLowerCase() === me ? 'b' : null;
  if (!color || g.moves.length < 12) return null;
  const tc = tag(pgn, 'TimeControl');
  const link = [tag(pgn, 'Link'), tag(pgn, 'Site')].find((u) => /^https:\/\/(lichess\.org|www\.chess\.com)\/[\w/-]+$/.test(u)) || '';
  const at = Date.parse(`${(tag(pgn, 'UTCDate') || tag(pgn, 'Date')).replaceAll('.', '-')}T${tag(pgn, 'UTCTime') || '12:00:00'}Z`);
  return {
    ...g, color, link, id: link ? link.replace(/^https:\/\/(?:www\.)?/, '').replace(/\W+/g, '-') : `pgn-${hash(g.moves.map((m) => m.san).join(' ') + tag(pgn, 'Date'))}`,
    rating: Number(tag(pgn, color === 'w' ? 'WhiteElo' : 'BlackElo')) || null, speed: speedOf(tc), clocks: clocks(pgn, g.moves.length, tc),
    date: at || g.date || Date.now(), pgn: pgn.replace(/\s*\{[^}]*\}/g, '').replace(/ \d+\.\.\./g, ''),
  };
}
function hash(s) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0).toString(36);
}

/** The player a file is about: whoever is in most of the games. */
export function mainPlayer(pgns) {
  const n = {};
  for (const p of pgns) for (const c of [tag(p, 'White'), tag(p, 'Black')]) if (c && c !== '?') n[c] = (n[c] || 0) + 1;
  return Object.entries(n).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
}

const lost = (site) => new Error(`I could not reach ${SITES[site]}. Check your connection, or bring me the games as a file.`);
async function get(site, url, accept, name) {
  let r;
  try { r = await fetch(url, { headers: accept ? { Accept: accept } : {} }); } catch { throw lost(site); }
  if (r.status === 404) throw new Error(`${SITES[site]} has nobody called ${name}. Is it spelled right?`);
  if (r.status === 429) throw new Error(`${SITES[site]} asks me to slow down. Try again in a minute.`);
  if (!r.ok) throw lost(site);
  return r;
}

/** The latest `max` normal games, newest first. Bullet only counts when there is nothing slower. */
export async function fetchGames(site, user, max = 20) {
  const name = user.trim().replace(/^@/, '');
  if (!NAME.test(name)) throw new Error('That does not look like a username. Letters, digits, - and _ only.');
  const slow = [];
  const fast = [];
  const take = (pgns) => { for (const p of pgns) { const g = readGame(p, name); if (g) (g.speed === 'bullet' ? fast : slow).push(g); } };
  if (site === 'lichess') {
    const ask = async (perfs) => splitPGN(await (await get(site, `https://lichess.org/api/games/user/${name}?max=${max + 5}&clocks=true&perfType=${perfs}`, 'application/x-chess-pgn', name)).text());
    take(await ask('blitz,rapid,classical,correspondence'));
    if (slow.length < 5) take(await ask('bullet'));
  } else {
    const { archives = [] } = await (await get(site, `https://api.chess.com/pub/player/${name.toLowerCase()}/games/archives`, '', name)).json();
    // One file per month, newest last. Six months back is enough to know somebody.
    for (const url of archives.slice(-6).reverse()) {
      if (slow.length >= max || !url.startsWith('https://api.chess.com/pub/player/')) break;
      const { games = [] } = await (await get(site, url, '', name)).json();
      take(games.filter((g) => g.rules === 'chess' && g.pgn).map((g) => g.pgn).reverse().slice(0, max * 4));
    }
  }
  const games = (slow.length >= 5 ? slow : [...slow, ...fast]).sort((a, b) => b.date - a.date).slice(0, max);
  if (!games.length) throw new Error(`${name} has no games I can use yet. I need normal chess, six moves or longer.`);
  return games;
}

/** The same from a file or pasted text. `user` may be empty: then it is whoever plays in most games. */
export function gamesFromText(text, user = '', max = 20) {
  const pgns = splitPGN(text);
  const name = user || mainPlayer(pgns);
  const games = name ? pgns.slice(0, 400).map((p) => readGame(p, name)).filter(Boolean).sort((a, b) => b.date - a.date).slice(0, max) : [];
  if (!games.length) throw new Error('I found no games in there that I can use. It should be a PGN file with the players\' names in it.');
  return { name, games };
}
