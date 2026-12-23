// The coach's extras: the voice, the questions you can ask, the wardrobe, and games from other sites.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { script, sayMove, clipId } from '../js/spoken.js';
import { VOICE } from '../js/voice-index.js';
import { LESSONS } from '../js/lessons.js';
import { allLines } from '../scripts/voice-lines.mjs';
import { askPlan, askScore, askThreat } from '../js/ask.js';
import { readPGN } from '../js/importer.js';
import { faceSVG, dress, MOODS } from '../js/tabiya.js';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const bank = new Set(allLines());
const recorded = (x) => bank.has(x);
const heard = (html) => { const missing = []; const said = script(html, recorded, (x) => missing.push(x)); return { said, missing }; };

describe('voice', () => {
  test('moves are read as words', () => {
    assert.deepEqual(sayMove('Nxe5+'), ['Knight takes e5.', 'Check.']);
    assert.deepEqual(sayMove('O-O-O#'), ['Castles queenside.', 'Checkmate!']);
    assert.deepEqual(sayMove('exd8=Q'), ['Pawn takes d8.', 'Promoting to a queen.']);
    assert.deepEqual(sayMove('Rad1'), ['Rook to d1.']);
  });
  test('a comment becomes short phrases, without small print, lines or numbers', () => {
    const { said, missing } = heard('<p><b>Ba3??</b> is a blunder. That is the chance I was waiting for.</p><p>You leave your bishop hanging on a3. The strongest reply is <b>Nxa3</b> (I take your bishop on a3), and you lose a bishop.</p><p class="muted">12. Qh5 g6 (+0.5 → -0.4)</p>');
    assert.deepEqual(missing, []);
    assert.deepEqual(said, ['Bishop to a3.', 'That is a blunder.', 'That is the chance I was waiting for.', 'You leave your bishop hanging.', 'The strongest reply?', 'Knight takes a3.', 'I take your bishop.', 'You lose a bishop.']);
  });
  test('a move on its own is read too', () => {
    assert.deepEqual(heard('<p><b>Qxd4+!</b></p>'), { said: ['Queen takes d4.', 'Check.'], missing: [] });
  });
  test('every lesson can be heard from start to finish', () => {
    for (const l of LESSONS) for (const x of [l.intro, l.keep, ...l.steps.flatMap((s) => [s.ask, s.why, ...(s.notes || [])])]) {
      if (x) assert.deepEqual(heard(`<p>${x}</p>`).missing, [], `${l.sq}: ${x}`);
    }
  });
  test('so can the lines written in the pages and the questions', () => {
    for (const f of ['js/learn.js', 'js/ask.js']) {
      const src = readFileSync(f, 'utf8').replace(/^\s*\/\/.*$/gm, '').replace(/^.*(innerHTML|title) = .*$/gm, '');
      for (const [, x] of src.matchAll(/'((?:[^'\\\n]|\\.)*[.?!])'/g)) {
        const text = x.replaceAll("\\'", "'");
        if (/^[A-Z][a-z']* ?.*[a-z]/.test(text)) assert.deepEqual(heard(`<p>${text}</p>`).missing, [], `${f}: ${text}`);
      }
    }
  });
  test('every phrase has its recording, and no recording is left over', () => {
    const files = new Set(readdirSync('assets/voice'));
    for (const x of bank) assert.ok(files.has(`${clipId(x)}.mp3`) && VOICE.has(clipId(x)), `Run npm run voice: ${x}`);
    assert.equal(files.size, bank.size);
    assert.equal(VOICE.size, bank.size);
  });
});

describe('questions', () => {
  test('the plan at the start is development and castling', () => {
    assert.match(askPlan(START, 'w'), /4 of your knights and bishops/);
  });
  test('in check there is only one plan', () => {
    assert.match(askPlan('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3', 'w'), /check/);
  });
  test('says who is better, from the side of the person asking', () => {
    assert.match(askScore(START, 'b', { cp: 500 }), /I am winning/);
    assert.match(askScore(START, 'w', { mate: 3 }), /You are winning: there is a forced mate in 3/);
    assert.match(askScore(START, 'w', { cp: 10 }), /about even/);
    assert.match(askScore(START.replace('q', '1').replace('1kbnr', '1kbnr'), 'w', { cp: 900 }), /you are ahead|You are ahead/i);
  });
  test('warns about a loose piece', () => {
    assert.match(askThreat('rnb1kbnr/pppp1ppp/8/4p1q1/6N1/8/PPPPPPPP/RNBQKB1R w KQkq - 0 1', 'w', null), /knight on <b>g4<\/b>/);
  });
  test('an ending gets an ending answer', () => {
    assert.match(askPlan('4k3/8/8/3P4/8/8/8/4K3 w - - 0 1', 'w'), /passed pawn on <b>d5<\/b>/);
  });
});

describe('games from elsewhere', () => {
  const PGN = '[Event "Live Chess"]\n[Site "Chess.com"]\n[White "ana"]\n[Black "bob"]\n[Result "1-0"]\n\n1. e4 {[%clk 0:09:58]} 1... e5 {[%clk 0:09:57]} 2. Qh5 Nc6 (2... Nf6) 3. Bc4 Nf6?? 4. Qxf7# 1-0';
  test('reads clocks, variations and headers', () => {
    const g = readPGN(PGN);
    assert.equal(g.moves.length, 7);
    assert.deepEqual([g.white, g.black, g.result], ['ana', 'bob', '1-0']);
  });
  test('takes the first game of several, with Windows line ends too', () => {
    assert.equal(readPGN(`${PGN}\n\n${PGN}`).moves.length, 7);
    assert.equal(readPGN(`${PGN}\n\n${PGN}`.replaceAll('\n', '\r\n')).moves.length, 7);
  });
  test('bare moves are enough', () => assert.equal(readPGN('1. e4 e5 2. Nf3').moves.length, 3));
  test('explains what is wrong instead of crashing', () => {
    for (const [t, re] of [['', /Paste/], ['hello there', /could not read|no moves/], ['1. e4 e5 2. Ke5', /could not read/], ['[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"]\n\n1. e4', /special position/]]) assert.throws(() => readPGN(t), re, t);
  });
});

describe('the character', () => {
  test('every mood draws', () => {
    for (const m of MOODS) assert.ok(!/undefined|NaN/.test(faceSVG(m, { stripes: 8, crown: true }) + faceSVG(m, { small: true })), m);
  });
  test('every expression has its pictures, and they work offline', () => {
    const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
    for (const m of MOODS) {
      for (const f of [`${m}.webp`, `${m}-s.webp`]) assert.ok(existsSync(new URL(`../assets/tabiya/${f}`, import.meta.url)), f);
      assert.ok(sw.includes(`'${m}'`), `${m} in sw.js`);
    }
  });
  test('the scarf gets one stripe per finished row', () => {
    const row = (r) => Object.fromEntries([...'abcdefgh'].map((f) => [f + r, 1]));
    assert.equal(dress({}), 0);
    assert.equal(dress({ ...row(1), ...row(4), a2: 1 }), 2);
    dress({});
  });
});
