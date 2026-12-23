// Tabiya: the character (the club's spare pawn, no gender), playing strength by rating and way of talking.

// The slider is calibrated against Stockfish's UCI_Elo anchors (CCRL Blitz engine scale) with real
// games: see docs/calibration.md and scripts/calibrate.mjs. Engine-scale numbers are not FIDE or
// online ratings, and below 1320 (Stockfish's weakest setting) they are extrapolated.
export const RATING_MIN = 400;
export const RATING_MAX = 3000;

const TIERS = [
  { max: 699, name: 'Beginner' },
  { max: 1099, name: 'Casual' },
  { max: 1499, name: 'Club player' },
  { max: 1899, name: 'Advanced' },
  { max: 2299, name: 'Expert' },
  { max: 2699, name: 'Master' },
  { max: 2999, name: 'Grandmaster' },
  { max: Infinity, name: 'Engine' },
];

export const tierName = (r) => TIERS.find((t) => r <= t.max).name;
export const ratingLabel = (r) => (r >= RATING_MAX ? `${RATING_MAX}+` : String(r));

// Measured strength -> search settings. Each knot is a setting whose rating was measured in
// automated games (the 3000 knot is stronger than our strongest reliable anchor, hence "3000+").
// depth/multipv go to Stockfish; temp (centipawns) is the softmax temperature over the MultiPV
// lines and random the chance of a plausible but uncalculated move (see bot.js).
const KNOTS = [
  { r: 400, depth: 1, multipv: 6, temp: 340, random: 0.5 },
  { r: 470, depth: 1, multipv: 6, temp: 300, random: 0.37 },
  { r: 630, depth: 1, multipv: 6, temp: 255, random: 0.25 },
  { r: 880, depth: 2, multipv: 6, temp: 209, random: 0.195 },
  { r: 1000, depth: 3, multipv: 6, temp: 164, random: 0.145 },
  { r: 1300, depth: 4, multipv: 6, temp: 107, random: 0.069 },
  { r: 1600, depth: 6, multipv: 5, temp: 54, random: 0.021 },
  { r: 2150, depth: 7, multipv: 5, temp: 40, random: 0.016 },
  { r: 2590, depth: 9, multipv: 5, temp: 27, random: 0.01 },
  { r: 2890, depth: 11, multipv: 4, temp: 14, random: 0.003 },
  { r: 3000, depth: 16, multipv: 1, temp: 1, random: 0 },
];

/** The bot's search parameters for a rating (interpolated between measured knots). */
export function botParams(rating) {
  const r = Math.max(RATING_MIN, Math.min(RATING_MAX, rating));
  let i = 1;
  while (i < KNOTS.length - 1 && KNOTS[i].r < r) i++;
  const a = KNOTS[i - 1];
  const b = KNOTS[i];
  const t = Math.max(0, Math.min(1, (r - a.r) / (b.r - a.r)));
  const lin = (x, y) => x + (y - x) * t;
  return {
    depth: Math.round(lin(a.depth, b.depth)),
    multipv: Math.round(lin(a.multipv, b.multipv)),
    temp: Math.exp(lin(Math.log(a.temp), Math.log(b.temp))),
    random: lin(a.random, b.random),
  };
}

// ------------------------------------------------------------------ voice
export const LINES = {
  soft: {
    intro: ['Hi! I\'m Tabiya. Let\'s play calmly: after every move I\'ll tell you what went well and what we can improve.'],
    book: ['Straight out of the book!', 'Nice start.'],
    brilliant: ['Wow! I didn\'t see that coming!', 'Incredible, what a sacrifice!'],
    great: ['Very well found!', 'Exactly the move that was needed!'],
    best: ['Well done!', 'Perfect!', 'Great!'],
    excellent: ['very good!', 'nicely played!'],
    inaccuracy: ['Not bad, but there was something better.', 'Almost!'],
    mistake: ['Oops, that helps me.', 'Hmm, let\'s see why that isn\'t good.'],
    blunder: ['Ouch! That one costs you.', 'Oh no, you missed something important here.'],
    miss: ['you missed a lovely chance!'],
    winning: ['You\'re on your way to winning!'],
    win: 'You won! I\'m proud of you. One more game?',
    lose: 'I won this time, but you learned a lot. Let\'s look at the game together!',
    draw: 'A draw! Nobody lost.',
  },
  coach: {
    intro: ['Hi, I\'m Tabiya. I play at the level you picked and comment on every move.'],
    book: ['Solid theory.', 'Well known.'],
    brilliant: ['Brilliant move!', 'That is a beautiful combination!'],
    great: ['The only good move, and you found it!', 'Excellent find!'],
    best: ['Exactly what I would have played.', 'Correct.', 'Very precise.'],
    excellent: ['very good.', 'precise.'],
    inaccuracy: ['Playable, but not your best.', 'It works, but there is something better.'],
    mistake: ['That gives me a chance.', 'I was hoping for that.'],
    blunder: ['That is the chance I was waiting for.', 'This loses a lot.'],
    miss: ['you let a chance slip away.'],
    winning: ['The position is winning: keep it simple and safe.'],
    win: 'The win is yours, well played! Review the marked moments of the game.',
    lose: 'The game is mine. Look at the marked moments: that is where you improve.',
    draw: 'A draw, a balanced game.',
  },
  pro: {
    intro: ['Tabiya. I play seriously, but I explain everything. Let\'s begin.'],
    book: ['Theory.', 'Main line.'],
    brilliant: ['Remarkable. A sound sacrifice.', 'A top-level move.'],
    great: ['The only move. Found it.', 'Precision.'],
    best: ['Correct.', 'No argument from me.'],
    excellent: ['precise.', 'very good.'],
    inaccuracy: ['It costs a little.', 'There was something more exact.'],
    mistake: ['Now I have something to work with.', 'That changes the evaluation.'],
    blunder: ['I will not need a second one.', 'That loses.'],
    miss: ['a missed chance.'],
    winning: ['Convert the advantage.'],
    win: 'Congratulations. You played at a very good level.',
    lose: 'Thanks for the game. Study the critical moments.',
    draw: 'A draw. A fair result.',
  },
};

export function voice(rating) {
  const L = rating < 1100 ? LINES.soft : rating < 1900 ? LINES.coach : LINES.pro;
  return {
    say: (k) => {
      const v = L[k];
      return Array.isArray(v) ? v[Math.floor(Math.random() * v.length)] : v || '';
    },
    end: (result) => L[result === 'win' ? 'win' : result === 'lose' ? 'lose' : 'draw'],
  };
}

// ------------------------------------------------------------------ portrait
// Tabiya's hair is white on one side and dark red on the other, like the two sides of a board, and the gold eyes have
// rings. One painting, cut out of its background (assets/tabiya, see its README) in two layers, the head over the scarf,
// with only the eyes, brows and mouth redrawn for each expression. On top of it: a yellow stripe on the scarf for every
// finished row of the course, and the crown at the end. life.js takes the same layers and makes them move.
export const MOODS = ['neutral', 'happy', 'proud', 'wow', 'think', 'worried', 'shock', 'smug', 'wink', 'sleepy'];
export const DIR = 'assets/tabiya/';
/** Where the pictures lie, in the units of the painting: x, y, width, height. */
export const AT = { layer: [-72, -72, 1104, 1104], face: [396, 340, 448, 344], crown: [404, -166, 330, 230] };

const wear = { stripes: 0, crown: false };
export function dress(done = {}, crown = null) {
  wear.stripes = [1, 2, 3, 4, 5, 6, 7, 8].filter((r) => [...'abcdefgh'].every((f) => done[f + r])).length;
  wear.crown = !!crown;
  return wear.stripes;
}

/** Stripes knitted across the front of the scarf, following its folds: the path, and the two strokes it is drawn with. */
export const stripePath = (n) => Array.from({ length: n }, (_, i) => `M${520 + i * 33} ${716 + i * 12}q${13 - i} 30 ${-2 - i * 2} 70`).join('');
export const YARN = [['#7c1410', 17, 0.55, []], ['#f2b021', 13, 1, [7, 2.4]]];
const stripesSVG = (n) => (n ? `<g class="stripes" fill="none">${YARN.map(([c, w, o, d]) => `<path d="${stripePath(n)}" stroke="${c}" stroke-width="${w}" opacity="${o}"${d.length ? ` stroke-dasharray="${d.join(' ')}"` : ''}/>`).join('')}</g>` : '');
const Z = 'M846 -6h54l-54 64h54M930 -84h38l-38 46h38';
const zz = `<g class="zz" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="${Z}" stroke="#10231b" stroke-width="30"/><path d="${Z}" stroke="#ffc21a" stroke-width="15"/></g>`;
const img = (file, [x, y, w, h]) => `<image href="${DIR}${file}.webp" x="${x}" y="${y}" width="${w}" height="${h}"/>`;

/**
 * The figure has no background and stands on the lower edge of its box; the hair may stick out on the other sides.
 * small: one light picture of the head, for sizes where only the eyes and mouth can be read. wide: down to the coat.
 */
export function faceSVG(mood = 'neutral', { small = false, wide = false, stripes = wear.stripes, crown = wear.crown } = {}) {
  const m = MOODS.includes(mood) ? mood : 'neutral';
  const open = (cls, data = '') => `<span class="face${cls}" role="img" aria-label="Tabiya" data-mood="${m}"${data}>`;
  if (small) return `${open(' small')}<svg viewBox="12 0 176 176" preserveAspectRatio="xMidYMax meet"><image href="${DIR}${m}-s.webp" width="200" height="176"/></svg></span>`;
  return `${open('', ` data-stripes="${stripes}" data-crown="${crown ? 1 : 0}"`)}<svg viewBox="${wide ? '0 -25 1000 1000' : '55 0 900 900'}" preserveAspectRatio="xMidYMax meet"><g class="pic">${img('body', AT.layer)}${stripesSVG(stripes)}${img('head', AT.layer)}${img(m, AT.face)}${crown ? img('crown', AT.crown) : ''}</g>${m === 'sleepy' ? zz : ''}</svg></span>`;
}

/** The small face as a plain picture, for the many comments of a long game. */
export const faceImg = (mood = 'neutral') => `<img src="${DIR}${MOODS.includes(mood) ? mood : 'neutral'}-s.webp" alt="Tabiya" draggable="false">`;

/** Fetches the expressions ahead of time, so the face never blinks out when the mood changes. */
export function warmFaces() {
  const load = () => ['body', 'head', 'blink', ...MOODS].forEach((m) => { new Image().src = `${DIR}${m}.webp`; });
  if (window.requestIdleCallback) requestIdleCallback(load, { timeout: 4000 }); else setTimeout(load, 1500);
}
