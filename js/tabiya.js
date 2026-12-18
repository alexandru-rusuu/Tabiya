// Tabiya: personajul (o bufniță-profesor), forța de joc după rating și vocea ei.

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
// Lumina vine din stânga sus. Fiecare formă: bază, plan de umbră, margine luminată.
const EYES = {
  neutral: (x) => `<circle cx="${x}" cy="66" r="12" fill="#f2b445"/><circle cx="${x + 1}" cy="67" r="6.5" fill="#1d140f"/><circle cx="${x - 2}" cy="63" r="2.2" fill="#fff"/>`,
  happy: (x) => `<path d="M${x - 11} 69 Q${x} 56 ${x + 11} 69" fill="none" stroke="#1d140f" stroke-width="4" stroke-linecap="round"/>`,
  wow: (x) => `<circle cx="${x}" cy="65" r="14.5" fill="#f2b445"/><circle cx="${x}" cy="65" r="8" fill="#1d140f"/><circle cx="${x - 3}" cy="61" r="3" fill="#fff"/><circle cx="${x + 3}" cy="69" r="1.4" fill="#fff"/>`,
  think: (x) => `<circle cx="${x}" cy="66" r="12" fill="#f2b445"/><circle cx="${x + 4}" cy="61" r="6" fill="#1d140f"/><circle cx="${x + 2}" cy="59" r="2" fill="#fff"/>`,
  worried: (x) => `<circle cx="${x}" cy="67" r="11" fill="#f2b445"/><circle cx="${x}" cy="69" r="5" fill="#1d140f"/><circle cx="${x - 2}" cy="66" r="1.8" fill="#fff"/>`,
  shock: (x) => `<circle cx="${x}" cy="65" r="14" fill="#fff8ec"/><circle cx="${x}" cy="65" r="4" fill="#1d140f"/>`,
  smug: (x) => `<circle cx="${x}" cy="67" r="12" fill="#f2b445"/><circle cx="${x + 1}" cy="69" r="6" fill="#1d140f"/><path d="M${x - 13} 67 Q${x} 52 ${x + 13} 67 L${x + 13} 56 L${x - 13} 56Z" fill="#9b6a47"/><path d="M${x - 13} 67 Q${x} 61 ${x + 13} 67" fill="none" stroke="#5c3a24" stroke-width="2"/>`,
};

const BROWS = {
  neutral: '',
  happy: '',
  wow: '<path d="M44 44 Q56 36 68 42" class="brow"/><path d="M92 42 Q104 36 116 44" class="brow"/>',
  think: '<path d="M46 47 L68 47" class="brow"/><path d="M92 42 Q104 35 116 40" class="brow"/>',
  worried: '<path d="M46 50 Q58 42 68 44" class="brow"/><path d="M92 44 Q102 42 114 50" class="brow"/>',
  shock: '<path d="M44 42 Q56 34 68 40" class="brow"/><path d="M92 40 Q104 34 116 42" class="brow"/>',
  smug: '<path d="M46 50 L68 52" class="brow"/><path d="M92 52 L114 50" class="brow"/>',
};

export function owlSVG(mood = 'neutral') {
  const eyes = EYES[mood] || EYES.neutral;
  const beakOpen = mood === 'shock' || mood === 'wow';
  return `<svg viewBox="0 0 160 160" class="owl" role="img" aria-label="Tabiya">
  <defs>
    <clipPath id="owl-body"><path d="M28 160 C20 112 38 70 80 68 C122 70 140 112 132 160Z"/></clipPath>
    <clipPath id="owl-head"><ellipse cx="80" cy="64" rx="52" ry="44"/></clipPath>
  </defs>
  <ellipse cx="80" cy="156" rx="54" ry="7" fill="#000" opacity=".18"/>
  <path d="M28 160 C20 112 38 70 80 68 C122 70 140 112 132 160Z" fill="#8f5f3e"/>
  <g clip-path="url(#owl-body)"><path d="M96 60 C140 80 150 130 140 170 L170 170 L170 60Z" fill="#6f4529"/></g>
  <path d="M36 140 C34 112 44 90 62 80" fill="none" stroke="#b07d55" stroke-width="3" stroke-linecap="round"/>
  <ellipse cx="80" cy="124" rx="32" ry="32" fill="#f2e1c6"/>
  <g fill="none" stroke="#d6b88f" stroke-width="2.2" stroke-linecap="round">
    <path d="M62 112 q6 6 12 0 M78 112 q6 6 12 0"/><path d="M70 124 q6 6 12 0 M86 124 q5 5 10 0 M56 124 q5 5 10 0"/><path d="M62 136 q6 6 12 0 M78 136 q6 6 12 0"/>
  </g>
  <path d="M26 128 C14 112 18 92 34 86 C34 104 36 118 44 134Z" fill="#7a4d30"/>
  <path d="M134 128 C146 112 142 92 126 86 C126 104 124 118 116 134Z" fill="#5f3a22"/>
  <path d="M44 100 C60 110 100 110 116 100 L118 110 C100 120 60 120 42 110Z" fill="var(--accent, #e4572e)"/>
  <path d="M100 110 L112 136 L98 132 L94 114Z" fill="var(--accent, #e4572e)"/>
  <path d="M100 110 L112 136 L106 134Z" fill="#000" opacity=".18"/>
  <path d="M34 34 L46 54 L56 40Z" fill="#7a4d30"/>
  <path d="M126 34 L114 54 L104 40Z" fill="#5f3a22"/>
  <ellipse cx="80" cy="64" rx="52" ry="44" fill="#9b6a47"/>
  <g clip-path="url(#owl-head)"><path d="M104 18 C140 34 146 90 120 112 L170 112 L170 10Z" fill="#7d5134"/></g>
  <path d="M36 70 C34 50 46 32 66 25" fill="none" stroke="#c2906a" stroke-width="3" stroke-linecap="round"/>
  <circle cx="58" cy="66" r="23" fill="#f6e8d4"/>
  <circle cx="102" cy="66" r="23" fill="#ecdcc4"/>
  ${eyes(58)}${eyes(102)}
  <g class="brows">${BROWS[mood] || ''}</g>
  ${beakOpen
    ? '<path d="M72 80 L88 80 L80 96Z" fill="#ef8a3a"/><path d="M75 84 L85 84 L80 92Z" fill="#5a2410"/>'
    : '<path d="M72 80 L88 80 L80 94Z" fill="#ef8a3a"/><path d="M80 80 L88 80 L80 94Z" fill="#c9641f"/>'}
  ${mood === 'think' ? '<circle cx="130" cy="30" r="4" fill="var(--ink2, #ccc)"/><circle cx="140" cy="18" r="6" fill="var(--ink2, #ccc)"/>' : ''}
  ${mood === 'wow' ? '<path d="M18 30 l4 10 l10 4 l-10 4 l-4 10 l-4 -10 l-10 -4 l10 -4z" fill="#f2b445"/>' : ''}
</svg>`;
}
