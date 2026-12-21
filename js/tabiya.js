// Tabiya: the character (a pawn with personality), her playing strength by rating and her voice.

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
const LINES = {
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
    inaccuracy: ['A small inaccuracy.', 'It works, but there is something better.'],
    mistake: ['That gives me a chance.', 'A mistake I can use.'],
    blunder: ['That is a serious error.', 'This loses a lot.'],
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
    best: ['Correct.', 'The engine move.'],
    excellent: ['precise.', 'very good.'],
    inaccuracy: ['Imprecise.', 'There was something more exact.'],
    mistake: ['An error.', 'That changes the evaluation.'],
    blunder: ['A decisive error.', 'That loses.'],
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
// Tabiya is a pawn: a round head on a simple body, with a band in the accent colour.
// The expression lives in the eyes and mouth so it still reads at 32px.
const INK = '#14272a';
const L = 64; // left eye
const R = 96; // right eye
const EY = 60;

const dot = (x, y, r = 5.5) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${INK}"/>`;
const arc = (x, y, up = true) => `<path d="M${x - 7} ${y + (up ? 3 : -2)} Q${x} ${y + (up ? -6 : 6)} ${x + 7} ${y + (up ? 3 : -2)}" class="ln"/>`;
const line = (x1, y1, x2, y2) => `<path d="M${x1} ${y1} L${x2} ${y2}" class="ln"/>`;

const FACES = {
  neutral: () => dot(L, EY) + dot(R, EY) + `<path d="M72 79 Q80 83 88 79" class="ln"/>`,
  happy: () => arc(L, EY) + arc(R, EY) + `<path d="M70 76 Q80 87 90 76" class="ln"/>`,
  wow: () => dot(L, EY - 1, 7) + dot(R, EY - 1, 7) + `<circle cx="${L - 2}" cy="${EY - 3}" r="2" fill="#fff"/><circle cx="${R - 2}" cy="${EY - 3}" r="2" fill="#fff"/>` +
    `<path d="M71 75 Q80 74 89 75 Q88 88 80 88 Q72 88 71 75Z" fill="${INK}"/>`,
  think: () => dot(L + 3, EY - 3) + dot(R + 3, EY - 3) + line(56, 48, 70, 47) + `<path d="M74 80 L88 78" class="ln"/>`,
  worried: () => dot(L, EY + 1) + dot(R, EY + 1) + line(56, 52, 70, 47) + line(104, 52, 90, 47) + `<path d="M71 82 Q75 78 80 81 Q85 84 89 80" class="ln"/>`,
  shock: () => `<circle cx="${L}" cy="${EY}" r="8" fill="#fff" stroke="${INK}" stroke-width="3.5"/><circle cx="${R}" cy="${EY}" r="8" fill="#fff" stroke="${INK}" stroke-width="3.5"/>` +
    dot(L, EY, 2.8) + dot(R, EY, 2.8) + `<ellipse cx="80" cy="82" rx="5" ry="6.5" fill="${INK}"/>`,
  smug: () => line(57, EY, 71, EY) + line(89, EY, 103, EY) + dot(L + 2, EY + 3, 3.6) + dot(R + 2, EY + 3, 3.6) + `<path d="M72 80 Q82 83 90 76" class="ln"/>`,
};

export function faceSVG(mood = 'neutral', { small = false } = {}) {
  const face = (FACES[mood] || FACES.neutral)();
  return `<svg viewBox="${small ? '28 20 104 104' : '0 0 160 160'}" class="face" role="img" aria-label="Tabiya">
  <ellipse cx="80" cy="150" rx="44" ry="6" fill="#000" opacity=".16"/>
  <path d="M50 150 C50 128 60 112 66 100 L94 100 C100 112 110 128 110 150Z" fill="#efe8dc"/>
  <path d="M84 100 L94 100 C100 112 110 128 110 150 L92 150 C94 132 90 114 84 100Z" fill="#000" opacity=".07"/>
  <rect x="56" y="96" width="48" height="11" rx="5.5" fill="var(--accent, #e4572e)"/>
  <circle cx="80" cy="64" r="38" fill="#f7f2e9"/>
  <path d="M100 32 A38 38 0 0 1 80 102 A44 44 0 0 0 100 32Z" fill="#000" opacity=".06"/>
  <ellipse cx="57" cy="74" rx="6" ry="3.5" fill="var(--accent, #e4572e)" opacity="${mood === 'happy' || mood === 'wow' ? '.35' : '0'}"/>
  <ellipse cx="103" cy="74" rx="6" ry="3.5" fill="var(--accent, #e4572e)" opacity="${mood === 'happy' || mood === 'wow' ? '.35' : '0'}"/>
  <g class="mood">${face}</g>
</svg>`;
}
