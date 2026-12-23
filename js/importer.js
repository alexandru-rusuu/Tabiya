// Reviewing a game played somewhere else: read the PGN, let Stockfish look at every position on this
// device, and turn it into the same kind of record as a game against Tabiya.
import { Chess } from '../vendor/chess.js';
import { classify, detectSacrifice, moverWin, accuracyFromLoss } from './analysis.js';
import { bookLookup } from './openings.js';
import { explainUserMove } from './explain.js';
import { buildRecord, newGameId } from './history.js';
import { moveToUci, flipTurn } from './chesslib.js';

const MAX_PLIES = 400;
const START = new Chess().fen();

const GLYPH = { '♔': 'K', '♕': 'Q', '♖': 'R', '♗': 'B', '♘': 'N', '♙': '', '♚': 'K', '♛': 'Q', '♜': 'R', '♝': 'B', '♞': 'N', '♟': '' };
/** Things real files contain and chess.js does not read: several comments in a row, "e.p.", "%" lines, figurines, quotes in names. */
function clean(text) {
  const tags = [];
  const body = [];
  for (const line of text.split('\n')) {
    if (line.startsWith('%')) continue;
    if (!body.length && /^\s*\[\w+\s+".*"\]\s*$/.test(line)) tags.push(line.trim().replace(/\\"/g, "'"));
    else if (body.length || line.trim()) body.push(line);
  }
  const moves = body.join('\n').split(/(\{[^}]*\})/).map((s, i) => (i % 2 ? s : s
    .replace(/[♔-♟]\uFE0E?/g, (c) => GLYPH[c[0]]).replace(/\s*\be\.\s?p\.?/g, '').replace(/(^|\s)(\d+)\s+(?=[a-hKQRBNO])/g, '$1$2. '))).join('')
    .replace(/\}\s*\{/g, ' ');
  return `${tags.join('\n')}${tags.length ? '\n\n' : ''}${moves}`;
}
/** What is wrong with it, as exactly as I can tell. */
function whyNot(text) {
  if (/^https?:\/\/\S+$/.test(text)) return 'That is a link. I need the moves themselves: copy the PGN, or type the username above.';
  if (/^([pnbrqkPNBRQK1-8]+\/){7}[pnbrqkPNBRQK1-8]+ [wb] /.test(text)) return 'That is a single position (FEN). I need the whole game, with its moves.';
  if (/\[Variant "(?!Standard|Chess|From Position)/i.test(text)) return 'That is a chess variant. I only know normal chess.';
  if (/\b[SDTL][a-h]?x?[a-h][1-8]/.test(text)) return 'The moves are written with letters from another language. I need the English ones: K, Q, R, B, N.';
  return 'I could not read that game. Copy the whole PGN, moves included.';
}

/** Throws an Error whose message can be shown to the person. */
export function readPGN(text) {
  const all = String(text || '').replace(/\r\n?/g, '\n').trim();
  if (!all) throw new Error('Paste a game first.');
  // Several games in one file: take the first one.
  const start = all.search(/^(?!\s*(\[|%|$))/m); // where the moves begin
  const next = start < 0 ? -1 : all.slice(start).search(/\n\s*\[\w+ "/);
  const one = clean(next > 0 ? all.slice(0, start + next) : all);
  const c = new Chess();
  try {
    c.loadPgn(one);
  } catch {
    throw new Error(whyNot(all));
  }
  const h = c.getHeaders();
  const moves = c.history({ verbose: true });
  if (!moves.length) throw new Error('There are no moves in there.');
  if (moves[0].before !== START) throw new Error('That game starts from a special position. I can only review normal games.');
  if (moves.length > MAX_PLIES) throw new Error('That game is too long for me: 200 moves at most.');
  const name = (x, d) => (x && x !== '?' ? x : d);
  return {
    moves, white: name(h.White, 'White'), black: name(h.Black, 'Black'),
    result: ['1-0', '0-1', '1/2-1/2'].includes(h.Result) ? h.Result : null,
    date: Date.parse((h.UTCDate || h.Date || '').replaceAll('.', '-')) || null, pgn: one,
  };
}

/** engines: one or two ready engines. onProgress(done, total). stopped(): true to give up (returns null). */
export async function reviewGame(game, color, { engines, voice, depth = 12, onProgress = () => {}, stopped = () => false }) {
  const { moves } = game;
  const fens = [...moves.map((m) => m.before), moves[moves.length - 1].after];
  const lines = Array(fens.length).fill(null);
  let next = 0;
  let done = 0;
  await Promise.all(engines.map(async (eng) => {
    while (next < fens.length && !stopped()) {
      const i = next++;
      const c = new Chess(fens[i]);
      if (!c.isGameOver()) {
        const r = await eng.analyze(fens[i], { depth, multipv: 3, movetime: 3000 });
        lines[i] = r?.lines || null;
      }
      onProgress(++done, fens.length);
    }
  }));
  if (stopped()) return null;

  const last = new Chess(fens[fens.length - 1]);
  const final = last.isCheckmate() ? { mate: moves[moves.length - 1].color === 'w' ? 1 : -1 } : last.isGameOver() ? { cp: 0 } : null;
  const scoreAt = (i) => (i === fens.length - 1 && final) || lines[i]?.[0]?.score || null;
  const history = [];
  const notes = new Map();
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    const uci = moveToUci(m);
    const e = { by: m.color === color ? 'user' : 'coach', color: m.color, san: m.san, uci, from: m.from, to: m.to, fenBefore: m.before, fenAfter: m.after, move: m, cls: null, evalAfter: scoreAt(i + 1) };
    history.push(e);
    const pre = lines[i]?.length ? { fen: m.before, lines: lines[i] } : null;
    if (!pre || !e.evalAfter) continue;
    const bookName = bookLookup(history.map((x) => x.san));
    const before = i >= 2 ? history[i - 2].evalAfter : null;
    const postLine = lines[i + 1]?.[0] || null;
    const prev = history[i - 1];
    const r = classify({
      color: m.color, uci, pre, postScore: e.evalAfter, isBook: !!bookName, sacrifice: detectSacrifice(m.before, m, postLine),
      prevWin: before ? moverWin(m.color, before) : null, legalCount: new Chess(m.before).moves().length,
      isRecapture: !!(prev?.move.captured && m.captured && prev.to === m.to),
    });
    Object.assign(e, { cls: r.cls, loss: r.loss, pre });
    if (e.by !== 'user') continue;
    const threat = prev && !new Chess(m.before).inCheck() ? await threatOf(engines[0], m.before, stopped) : null;
    if (stopped()) return null;
    const x = explainUserMove({
      cls: r.cls, move: m, fenBefore: m.before, fenAfter: m.after, pre, postLine, postScore: e.evalAfter, color: m.color,
      ctx: { lastMove: prev?.move || null, myPrevMoves: history.slice(0, i).filter((y) => y.color === m.color).map((y) => y.move) }, bookName, voice, second: pre.lines[1], threatBefore: threat, newThreat: null, repetition: false, prevCoach: null,
    });
    notes.set(i, { html: x.html, mood: x.mood });
  }
  const mine = history.filter((e) => e.by === 'user' && e.cls);
  const counts = {};
  for (const e of mine) counts[e.cls] = (counts[e.cls] || 0) + 1;
  const acc = mine.length ? mine.reduce((s, e) => s + accuracyFromLoss(e.cls === 'book' ? 0 : e.loss), 0) / mine.length : null;
  // The board has the last word; the header fills in resignations and time.
  const res = last.isCheckmate() ? (last.turn() === 'b' ? '1-0' : '0-1') : last.isGameOver() ? '1/2-1/2' : game.result;
  const outcome = !res ? 'open' : res === '1/2-1/2' ? 'draw' : (res === '1-0') === (color === 'w') ? 'win' : 'lose';
  let opening = null;
  for (let i = Math.min(moves.length, 24); i > 0 && !opening; i--) opening = bookLookup(moves.slice(0, i).map((m) => m.san));
  const rec = buildRecord({
    id: newGameId(), rating: 1200, userColor: color, result: outcome,
    reason: last.isCheckmate() ? 'Checkmate' : res ? 'imported game' : 'no result given', opening, pgn: game.pgn, history, acc, counts,
  });
  if (game.date) rec.played = game.date;
  rec.opponent = (color === 'w' ? game.black : game.white).slice(0, 40);
  return { rec, notes, history };
}

async function threatOf(engine, fen, stopped) {
  if (stopped()) return null;
  const flipped = flipTurn(fen);
  const r = await engine.analyze(flipped, { depth: 8, multipv: 1, movetime: 800 });
  return r?.lines[0] ? { fen: flipped, line: r.lines[0] } : null;
}
