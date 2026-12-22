// Tabiya: the character (a pawn with personality, no gender), playing strength by rating and way of talking.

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
// Tabiya is the spare pawn of a club set: the h-pawn got lost and somebody turned a new one by hand.
// Same ink outline as the pieces on the board. The details: a chip in the head held by a brass
// staple, a stub of pencil behind the ear that isn't there, and a scarf that gets a yellow stripe for
// every row of the course you finish. The expression still has to read at 32px.
const INK = '#14272a';
const WOOD = '#f6e3bd';
const SHADE = '#e2c48f';
const GRAIN = '#c99f63';
const BRASS = '#ffc21a';
const SCARF = 'var(--collar, #e4412b)';
const L = 65; // left eye
const R = 95; // right eye
const EY = 61;

const ln = (d, w = 4) => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const shape = (d, fill, w = 3) => `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="${w}" stroke-linejoin="round"/>`;
/** An open eye: the pupil sits in .pup so life.js can make it look around. */
const eye = (x, y, r = 5.4) => `<g class="pup"><circle cx="${x}" cy="${y}" r="${r}" fill="${INK}"/><circle cx="${x - r * 0.35}" cy="${y - r * 0.4}" r="${r * 0.3}" fill="#fff"/></g>`;
const big = (x, y, r = 9, p = 4) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" stroke="${INK}" stroke-width="3"/><g class="pup"><circle cx="${x}" cy="${y}" r="${p}" fill="${INK}"/></g>`;
const closed = (x, y, up) => ln(up ? `M${x - 7} ${y + 3} Q${x} ${y - 6} ${x + 7} ${y + 3}` : `M${x - 7} ${y - 1} Q${x} ${y + 5} ${x + 7} ${y - 1}`);
const brows = (a, b2) => `<g class="brow">${ln(a, 3.6)}${ln(b2, 3.6)}</g>`;
const open = (s) => `<g class="lids">${s}</g>`;
const drop = `<path d="M45 38 Q38 50 45 53 Q52 50 45 38Z" fill="#8fd0e8" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>`;

// tilt: how the head is held, in degrees. face: brows, eyes and mouth. over: anything outside the face.
const FACES = {
  neutral: { tilt: 0, face: brows('M58 48 Q65 45 71 48', 'M89 48 Q96 45 102 48') + open(eye(L, EY) + eye(R, EY)) + ln('M73 79 Q80 83 88 78') },
  happy: { tilt: -3, blush: 1, face: brows('M57 47 Q64 42 71 46', 'M89 46 Q96 42 103 47') + closed(L, EY, true) + closed(R, EY, true) + ln('M68 74 Q80 88 92 74') },
  proud: { tilt: -6, blush: 1, face: brows('M57 48 Q64 43 71 47', 'M89 44 Q96 39 103 43') + closed(L, EY, false) + closed(R, EY, false) + ln('M69 76 Q82 86 92 73') },
  wow: { tilt: -2, blush: 1, face: brows('M56 41 Q64 35 72 40', 'M88 40 Q96 35 104 41') + open(big(L, EY, 9.5, 5) + big(R, EY, 9.5, 5)) + shape('M69 76 Q80 74 91 76 Q89 91 80 91 Q71 91 69 76Z', '#7a1f1c') + '<path d="M75 88 Q80 83 85 88 Q80 91 75 88Z" fill="#ef7f74"/>' },
  think: { tilt: 5, face: brows('M58 49 L71 50', 'M89 43 Q96 38 103 43') + open(eye(L + 2, EY - 2) + eye(R + 2, EY - 2)) + ln('M75 80 Q82 77 89 79') },
  worried: { tilt: 3, over: drop, face: brows('M58 50 Q64 44 71 43', 'M89 43 Q96 44 102 50') + open(eye(L, EY + 1) + eye(R, EY + 1)) + ln('M70 82 Q75 76 80 80 Q85 84 90 79') },
  shock: { tilt: -4, over: drop, face: brows('M56 41 Q63 34 70 37', 'M90 37 Q97 34 104 41') + open(big(L, EY, 10, 2.8) + big(R, EY, 10, 2.8)) + `<ellipse cx="80" cy="84" rx="6" ry="7" fill="#7a1f1c" stroke="${INK}" stroke-width="3"/>` },
  smug: { tilt: 6, face: brows('M57 51 L72 52', 'M89 44 Q97 37 104 44') + `<path d="M57 59 H73 M87 59 H103" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>` + `<g class="pup"><path d="M60 60 A6 6 0 0 0 72 60Z M90 60 A6 6 0 0 0 102 60Z" fill="${INK}"/></g>` + ln('M73 80 Q84 84 92 74') },
  wink: { tilt: 5, blush: 1, face: brows('M57 46 Q64 41 71 45', 'M89 51 Q96 48 103 51') + open(eye(L, EY)) + closed(R, EY + 1, true) + ln('M70 76 Q82 87 92 74') },
  sleepy: { tilt: 11, face: brows('M58 51 Q65 49 71 51', 'M89 51 Q95 49 102 51') + closed(L, EY + 2, false) + closed(R, EY + 2, false) + `<ellipse cx="81" cy="81" rx="3.6" ry="4.4" fill="#7a1f1c" stroke="${INK}" stroke-width="2.6"/>`,
    over: `<g class="zz" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M34 40 h9 l-9 10 h9"/><path d="M24 24 h7 l-7 8 h7"/></g>` },
};
export const MOODS = Object.keys(FACES);

// The outfit comes from the course: stripes (0 to 8 finished rows) and a paper crown after the promotion.
const wear = { stripes: 0, crown: false };
export function dress(done = {}, crown = null) {
  wear.stripes = [1, 2, 3, 4, 5, 6, 7, 8].filter((r) => [...'abcdefgh'].every((f) => done[f + r])).length;
  wear.crown = !!crown;
  return wear.stripes;
}

const pencil = `<g transform="rotate(38 112 36)">${shape('M107 20 H117 V52 H107Z', BRASS, 2.6)}${shape('M107 20 L112 9 L117 20Z', WOOD, 2.6)}<path d="M110.4 12.6 L112 9 L113.6 12.6Z" fill="${INK}"/><path d="M112 21 V50" stroke="${INK}" stroke-width="1.4" opacity=".45"/></g>`;
const crownSVG = shape('M56 34 L52 12 L66 22 L80 6 L94 22 L108 12 L104 34 Q80 24 56 34Z', BRASS) + `<path d="M60 28 Q80 20 100 28" fill="none" stroke="${INK}" stroke-width="1.6" stroke-dasharray="3 3" opacity=".6"/>`;

function scarf(stripes) {
  let rows = '';
  for (let i = 0; i < stripes; i++) {
    const y = 114.5 + i * 3.6;
    rows += `<path d="M${(63.4 - i * 0.42).toFixed(1)} ${y.toFixed(1)} l13.6 1.6" stroke="${BRASS}" stroke-width="2.1"/>`;
  }
  const knit = [58, 66, 74, 82, 90, 98].map((x) => `M${x} ${(104 + 4 * (1 - ((x - 78) / 22) ** 2)).toFixed(1)} l3 3.4 l3 -3.4`).join(' ');
  return shape('M64 108 L58.5 145 L73 147 L78 110Z', SCARF, 2.8) + rows
    + `<path d="M60.5 146 l-1 6 M64.6 147 l-.8 6 M68.8 147.4 l-.4 6 M72.4 147.4 l0 6" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>`
    + shape('M52 97 Q80 109 108 97 Q112 103 108 109 Q80 122 52 109 Q48 103 52 97Z', SCARF, 3)
    + `<path d="${knit}" fill="none" stroke="${INK}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" opacity=".5"/>`;
}

export function faceSVG(mood = 'neutral', { small = false, stripes = wear.stripes, crown = wear.crown } = {}) {
  const f = FACES[mood] || FACES.neutral;
  const body = small ? shape('M58 160 C66 132 67 118 67 104 L93 104 C93 118 94 132 102 160Z', WOOD)
    : `<ellipse cx="80" cy="153" rx="46" ry="5" fill="#000" opacity=".18"/>
  ${shape('M42 146 H118 V152 H42Z', '#2b7a53', 2.6)}
  ${shape('M44 146 C44 137 51 133 59 131 C65 122 67 114 67 102 L93 102 C93 114 95 122 101 131 C109 133 116 137 116 146Z', WOOD)}
  <path d="M90 108 C91 118 94 125 99 131 C106 133 113 137 114 144 L98 144 C99 130 92 124 90 108Z" fill="${SHADE}"/>
  <path d="M57 132 Q80 137 103 132 M50 139 Q80 144 110 139" fill="none" stroke="${GRAIN}" stroke-width="2" stroke-linecap="round"/>`;
  return `<svg viewBox="${small ? '26 14 108 108' : '0 0 160 160'}" class="face" role="img" aria-label="Tabiya" data-mood="${mood}">
  ${body}
  ${scarf(stripes)}
  <g class="head" style="--tilt:${f.tilt}deg">
    ${crown ? '' : pencil}
    <circle cx="80" cy="63" r="38" fill="${WOOD}" stroke="${INK}" stroke-width="3.2"/>
    <path d="M103 35 A36.4 36.4 0 0 1 66 96.6 A46 46 0 0 0 103 35Z" fill="${SHADE}"/>
    <path d="M50 66 Q48 56 53 47 M55 73 Q54 70 53.6 68 M106 84 Q111 76 112 67 M101 90 Q103 88 104.4 86.6" fill="none" stroke="${GRAIN}" stroke-width="1.8" stroke-linecap="round"/>
    <path d="M100 73 h.1 M105 70 h.1 M104 76 h.1" stroke="${GRAIN}" stroke-width="3" stroke-linecap="round"/>
    ${crown ? crownSVG : `<path d="M75 25.5 L71.5 31 L78 35 L74.5 41.5" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M66 32.5 V36 M66 34 L84 31.5 M84 30 V33.5" fill="none" stroke="${INK}" stroke-width="5.6" stroke-linecap="round"/><path d="M66 32.5 V36 M66 34 L84 31.5 M84 30 V33.5" fill="none" stroke="${BRASS}" stroke-width="2.6" stroke-linecap="round"/>`}
    ${f.blush ? `<ellipse cx="55" cy="74" rx="6" ry="3.6" fill="${SCARF}" opacity=".32"/><ellipse cx="105" cy="74" rx="6" ry="3.6" fill="${SCARF}" opacity=".32"/>` : ''}
    <g class="mood">${f.face}</g>
    ${f.over || ''}
  </g>
</svg>`;
}
