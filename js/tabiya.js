// Tabiya: personajul (un pion cu personalitate), forța de joc după rating și vocea ei.

export const RATING_MIN = 250;
export const RATING_MAX = 3200;

const TIERS = [
  { max: 699, name: 'Începător' },
  { max: 1099, name: 'Amator' },
  { max: 1499, name: 'Jucător de club' },
  { max: 1899, name: 'Avansat' },
  { max: 2299, name: 'Expert' },
  { max: 2699, name: 'Maestru' },
  { max: 2999, name: 'Mare maestru' },
  { max: Infinity, name: 'Motor' },
];

export const tierName = (r) => TIERS.find((t) => r <= t.max).name;
export const ratingLabel = (r) => (r >= RATING_MAX ? `${RATING_MAX}+` : String(r));

/** Parametrii de căutare ai botului pentru un rating. */
export function botParams(r) {
  if (r >= 3000) return { depth: 18, multipv: 1, random: 0, temp: 1 };
  const depth = r < 500 ? 1 : Math.max(1, Math.min(16, Math.round(1 + (r - 350) / 160)));
  const multipv = r < 1000 ? 6 : r < 1600 ? 5 : r < 2200 ? 4 : 3;
  const temp = Math.max(2, 300 * Math.exp(-(r - 300) / 520));
  const random = Math.max(0, 0.32 * Math.exp(-(r - 300) / 330));
  return { depth, multipv, random, temp };
}

// ------------------------------------------------------------------ vocea
const LINES = {
  soft: {
    intro: ['Bună! Eu sunt Tabiya. Hai să jucăm liniștit: după fiecare mutare îți spun ce a fost bine și ce putem îmbunătăți.'],
    book: ['Exact ca la carte!', 'Bun început.'],
    brilliant: ['Uau! N-am văzut asta venind!', 'Incredibil, ce sacrificiu!'],
    great: ['Foarte bine găsit!', 'Exact mutarea de care era nevoie!'],
    best: ['Bravo!', 'Perfect!', 'Super!'],
    excellent: ['foarte bine!', 'frumos jucat!'],
    inaccuracy: ['Nu e rău, dar se putea mai bine.', 'Aproape!'],
    mistake: ['Hopa, asta mă ajută pe mine.', 'Hmm, hai să vedem de ce nu e bine.'],
    blunder: ['Oops! Asta te costă.', 'Of, aici ai scăpat ceva important.'],
    miss: ['ai ratat o ocazie frumoasă!'],
    winning: ['Ești pe drumul cel bun spre victorie!'],
    win: 'Ai câștigat! Sunt mândră de tine. Mai jucăm una?',
    lose: 'De data asta am câștigat eu, dar ai învățat multe. Hai să ne uităm împreună peste partidă!',
    draw: 'Remiză! Nimeni n-a pierdut.',
  },
  coach: {
    intro: ['Salut, eu sunt Tabiya. Joc la nivelul ales și îți comentez fiecare mutare.'],
    book: ['Teorie solidă.', 'Bine cunoscut.'],
    brilliant: ['Mutare briliantă!', 'Asta e o combinație de toată frumusețea!'],
    great: ['Singura mutare bună, și ai găsit-o!', 'Excelent găsit!'],
    best: ['Exact ce aș fi jucat și eu.', 'Corect.', 'Foarte precis.'],
    excellent: ['foarte bine.', 'precis.'],
    inaccuracy: ['O mică imprecizie.', 'Merge, dar există ceva mai bun.'],
    mistake: ['Asta îmi dă o ocazie.', 'O greșeală pe care o pot folosi.'],
    blunder: ['Asta e o eroare serioasă.', 'Aici pierzi mult.'],
    miss: ['ai lăsat să-ți scape o ocazie.'],
    winning: ['Poziția e câștigată: joacă simplu și sigur.'],
    win: 'Victoria e a ta, bine jucat! Revezi momentele marcate din partidă.',
    lose: 'Partida e a mea. Uită-te la momentele marcate: acolo e progresul.',
    draw: 'Remiză, o partidă echilibrată.',
  },
  pro: {
    intro: ['Tabiya. Joc serios, dar explic tot. Să începem.'],
    book: ['Teorie.', 'Linie principală.'],
    brilliant: ['Remarcabil. Sacrificiu corect.', 'Mutare de nivel înalt.'],
    great: ['Singura mutare. Găsită.', 'Precizie.'],
    best: ['Corect.', 'Mutarea motorului.'],
    excellent: ['precis.', 'foarte bine.'],
    inaccuracy: ['Imprecis.', 'Se putea mai exact.'],
    mistake: ['Eroare.', 'Asta schimbă evaluarea.'],
    blunder: ['Eroare decisivă.', 'Asta pierde.'],
    miss: ['ocazie ratată.'],
    winning: ['Realizează avantajul.'],
    win: 'Felicitări. Ai jucat la un nivel foarte bun.',
    lose: 'Mulțumesc pentru partidă. Analizează momentele critice.',
    draw: 'Remiză. Rezultat corect.',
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

// ------------------------------------------------------------------ portretul
// Tabiya e un pion: un cap rotund pe un trunchi simplu, cu o bandă în culoarea accentului.
// Expresia stă în ochi și gură, ca să se citească și la 32px.
const INK = '#14272a';
const L = 64; // ochiul stâng
const R = 96; // ochiul drept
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
