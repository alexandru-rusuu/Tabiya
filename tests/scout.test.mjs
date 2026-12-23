import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../vendor/chess.js';
import { splitPGN, readGame, mainPlayer, speedOf, fetchGames, gamesFromText } from '../js/accounts.js';
import { damage, report, openings } from '../js/dossier.js';

const pgn = (o = {}) => `[Event "rated blitz game"]
[Site "https://lichess.org/game/${o.id || 'AbCd1234'}"]
[Date "2026.11.0${o.day || 1}"]
[White "${o.w || 'Ana'}"]
[Black "${o.b || 'Bob'}"]
[Result "${o.r || '1-0'}"]
[UTCDate "2026.11.0${o.day || 1}"]
[UTCTime "10:00:00"]
[WhiteElo "1500"]
[BlackElo "1480"]
[Variant "${o.v || 'Standard'}"]
[TimeControl "${o.tc || '300+0'}"]

1. e4 { [%clk 0:05:00] } 1... e5 { [%clk 0:05:00] } 2. Nf3 { [%clk 0:04:58] } 2... Nc6 { [%clk 0:04:50] } 3. Bc4 { [%clk 0:04:50] } 3... Nd4 { [%clk 0:04:40] } 4. Nxe5 { [%clk 0:04:30] } 4... Qg5 { [%clk 0:04:39] } 5. Nxf7 { [%clk 0:01:00] } 5... Qxg2 { [%clk 0:04:30] } 6. Rf1 { [%clk 0:00:30] } 6... Qxe4+ { [%clk 0:04:20] } 7. Be2 { [%clk 0:00:15] } 7... Nf3# { [%clk 0:04:15] } ${o.r || '1-0'}`;

test('a game is read from the side of the person asked about', () => {
  const g = readGame(pgn({ r: '0-1' }), 'ana');
  assert.equal(g.color, 'w');
  assert.equal(g.rating, 1500);
  assert.equal(g.speed, 'blitz');
  assert.equal(g.link, 'https://lichess.org/game/AbCd1234');
  assert.equal(g.clocks.length, 14);
  assert.equal(g.clocks[8], 0.2); // one of five minutes left after 5.Nxf7
  assert.ok(!g.pgn.includes('clk'));
  assert.equal(readGame(pgn(), 'BOB').color, 'b');
});

test('other kinds of chess, strangers and stubs are left out', () => {
  assert.equal(readGame(pgn({ v: 'Atomic' }), 'ana'), null);
  assert.equal(readGame(pgn(), 'carol'), null);
  assert.equal(readGame('[White "Ana"]\n\n1. e4 e5 *', 'ana'), null);
  assert.equal(readGame(pgn().replace('[Date', '[FEN "8/8/8/8/8/8/8/8 w - - 0 1"]\n[Date'), 'ana'), null);
  assert.equal(readGame(pgn().replace('https://lichess.org/game/AbCd1234', 'javascript:alert(1)'), 'ana').link, '');
});

test('files with many games: split, find the owner, newest first', () => {
  const text = [pgn({ id: 'aaaaaaaa', day: 1 }), pgn({ id: 'bbbbbbbb', day: 3, w: 'Cy', b: 'Ana' }), pgn({ id: 'cccccccc', day: 2, w: 'Dee', b: 'Ana' })].join('\n\n\n');
  assert.equal(splitPGN(text.replace(/\n/g, '\r\n')).length, 3);
  assert.equal(mainPlayer(splitPGN(text)), 'Ana');
  const { name, games } = gamesFromText(text);
  assert.equal(name, 'Ana');
  assert.deepEqual(games.map((g) => g.id), ['lichess-org-game-bbbbbbbb', 'lichess-org-game-cccccccc', 'lichess-org-game-aaaaaaaa']);
  assert.throws(() => gamesFromText('hello'), /found no games/);
});

test('speeds', () => {
  assert.deepEqual(['60+0', '180+2', '600+0', '1800', '1/86400', '-'].map(speedOf), ['bullet', 'blitz', 'rapid', 'classical', 'slow', 'slow']);
});

test('fetching: which addresses are asked, and what goes wrong is said plainly', async (t) => {
  const seen = [];
  const reply = (status, body) => ({ status, ok: status < 400, text: async () => body, json: async () => body });
  let next;
  t.mock.method(globalThis, 'fetch', async (url) => { seen.push(url); return next(url); });
  next = () => reply(200, Array.from({ length: 6 }, (_, i) => pgn({ id: `abcdefg${i}`, day: i + 1 })).join('\n\n\n'));
  assert.equal((await fetchGames('lichess', ' @Ana ', 5)).length, 5);
  assert.match(seen[0], /^https:\/\/lichess\.org\/api\/games\/user\/Ana\?max=10&/);
  next = (url) => (url.endsWith('archives') ? reply(200, { archives: ['https://api.chess.com/pub/player/ana/games/2026/11', 'https://evil.example/x'] }) : reply(200, { games: [{ rules: 'chess', pgn: pgn() }, { rules: 'chess960', pgn: pgn({ id: 'x' }) }] }));
  seen.length = 0;
  await assert.rejects(fetchGames('chesscom', 'Ana'), /no games/); // the odd address stops the walk
  assert.ok(!seen.some((u) => u.includes('evil')));
  next = () => reply(404, {});
  await assert.rejects(fetchGames('lichess', 'nobody'), /nobody called nobody/);
  next = () => reply(429, {});
  await assert.rejects(fetchGames('lichess', 'ana'), /slow down/);
  next = () => { throw new TypeError('offline'); };
  await assert.rejects(fetchGames('lichess', 'ana'), /could not reach/);
  seen.length = 0;
  await assert.rejects(fetchGames('lichess', '../x?y'), /username/);
  assert.equal(seen.length, 0);
});

const slip = (fen, uci, reply) => ({ fen, uci, reply, cls: 'blunder', loss: 40, ply: 20, best: 'a2a3', bestSan: 'a3', san: 'x' });
test('damage: what falls, where, and by which trick', () => {
  // 1...Nd4?? forks nothing: here White's queen steps onto a square a knight fork hits.
  const fork = damage(slip('4k3/8/8/8/3n4/8/8/R3K2Q w - - 0 1', 'h1h6', ['d4c2', 'e1d2', 'c2a1']));
  assert.deepEqual([fork.sq, fork.piece, fork.how], ['a1', 'r', 'fork']);
  const free = damage(slip('4k3/8/8/3p4/8/8/8/2B1K3 w - - 0 1', 'c1f4', ['d5d4']));
  assert.equal(free.piece, null); // nothing falls
  const hung = damage(slip('4k3/8/8/6p1/8/8/8/2B1K3 w - - 0 1', 'c1f4', ['g5f4']));
  assert.deepEqual([hung.sq, hung.piece], ['f4', 'b']);
  // Trades cancel out: queen for queen, and what is left is the rook.
  const trade = damage(slip('4k3/8/3q4/8/4N3/3Q4/P7/4K3 w - - 0 1', 'a2a3', ['d6d3', 'e4d2']));
  assert.deepEqual([trade.sq, trade.piece], ['d3', 'q']);
  const even = damage(slip('4k3/3r4/3q4/8/8/3Q4/P7/3RK3 w - - 0 1', 'a2a3', ['d6d3', 'd1d3', 'd7d3']));
  assert.deepEqual([even.sq, even.piece], ['d3', 'r']);
  const mate = damage(slip('6k1/5ppp/8/8/8/8/r4PPP/1R4K1 w - - 0 1', 'b1b7', ['a2a1', 'b7b1', 'a1b1']));
  assert.deepEqual([mate.sq, mate.how], ['g1', 'mate']);
});

test('the report finds the weak square and stays quiet without evidence', () => {
  const c = new Chess();
  for (const m of ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nd4', 'Nxe5', 'Qg5']) c.move(m);
  const sans = c.history();
  const g = (id, mistakes) => ({ id, date: 1, userColor: 'w', result: 'lose', opening: 'Italian Game: Blackburne', moves: sans.join(' '), ev: sans.map(() => ({ cp: 20 })), mistakes, retried: [], opponent: 'X', clocks: null, elo: 1500 });
  const hung = slip('4k3/8/8/6p1/8/8/8/2B1K3 w - - 0 1', 'c1f4', ['g5f4']);
  const r = report([g('1', [hung]), g('2', [hung]), g('3', [])]);
  assert.equal(r.square, 'f4');
  assert.equal(r.findings[0].key, 'square');
  assert.equal(r.score, 0);
  const none = report([g('1', []), g('2', [])]);
  assert.deepEqual(none.findings, []);
  assert.equal(openings([g('1', []), g('2', [])])[0].name, 'Italian Game');
});
