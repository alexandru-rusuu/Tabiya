import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../vendor/chess.js';
import { pack, unpack, read, write, arrive, newId, letterLink } from '../js/letters.js';

const play = (...m) => { const c = new Chess(); m.forEach((x) => c.move(x)); return c; };

test('a game survives the trip, promotions and castling included', () => {
  const c = play('e4', 'd5', 'exd5', 'c6', 'dxc6', 'Nf6', 'cxb7', 'Bd7', 'bxa8=N', 'e5', 'Nf3', 'Bd6', 'Be2', 'O-O', 'O-O');
  const back = unpack(pack(c.history({ verbose: true })));
  assert.equal(back.fen(), c.fen());
  assert.deepEqual(back.history(), c.history());
});

test('random games survive too', () => {
  let s = 7;
  for (let g = 0; g < 25; g++) {
    const c = new Chess();
    for (let n = 0; n < 160 && !c.isGameOver(); n++) { s = (s * 16807) % 2147483647; const l = c.moves(); c.move(l[s % l.length]); }
    assert.equal(unpack(pack(c.history({ verbose: true }))).fen(), c.fen());
  }
});

test('the link carries the name and the line, and nothing else gets in', () => {
  const moves = pack(play('e4').history({ verbose: true }));
  const x = { id: newId(), moves, from: 'Zoë / "x"', msg: 'Your move <b>now</b>! (really)...' };
  const y = read(`#${write(x)}`);
  assert.deepEqual([y.id, y.moves, y.from, y.msg, y.up], [x.id, moves, x.from, x.msg, null]);
  assert.match(letterLink(x), /[A-Za-z0-9]{6}$/); // no punctuation at the end for an app to cut off
  assert.equal(read(write({ id: newId(), moves: '', msg: 'x'.repeat(500) })).msg.length, 140);
  for (const bad of ['', '#', '#a/b', '#AA/-///abcdef', '#MM/-///abcdef', '#-/-///abc', '#-/x///abcdef', '#%E0%A4%A/-///abcdef', '#M/-///abcdef']) assert.equal(read(bad), null, bad);
});

test('what a card means next to what I remember', () => {
  const m = (...x) => pack(play(...x).history({ verbose: true }));
  const mine = { moves: m('e4', 'e5'), up: null };
  assert.equal(arrive({ moves: m('e4') }, undefined), 'new');
  assert.equal(arrive({ moves: m('e4', 'e5', 'Nf3') }, mine), 'next');
  assert.equal(arrive({ moves: m('e4') }, mine), 'old');
  assert.equal(arrive({ moves: mine.moves }, mine), 'old');
  assert.equal(arrive({ moves: mine.moves, up: 'w' }, mine), 'next');
  assert.equal(arrive({ moves: m('d4', 'd5') }, mine), 'odd');
});
