// Antrenorii: personaj, rating și parametrii de joc ai botului.
//  depth: adâncimea de căutare, multipv: câte variante ia în calcul,
//  random: șansa unei mutări "umane" aleatorii, temp: cât de des alege mutări mai slabe (cp).

export const COACHES = [
  {
    id: 'tudor', name: 'Tudor', rating: 400, title: 'Începător curios',
    avatar: { bg: '#f6c667', skin: '#f2c9a0', hair: '#6b3e1f', style: 'spiky', shirt: '#e85d4a' },
    bot: { depth: 1, multipv: 8, random: 0.3, temp: 260 },
    intro: 'Salut! Abia am învățat cum sare calul. Hai să jucăm, dar fii blând cu mine!',
    win: 'Am câștigat?! Nu-mi vine să cred! Mai jucăm?',
    lose: 'Ai câștigat! Ești foarte bun. Data viitoare mă antrenez mai mult!',
    draw: 'Remiză! Nimeni n-a pierdut, super!',
    lines: { good: ['Wow, frumos!', 'Nu m-am gândit la asta!'], bad: ['Hmm, cred că și eu aș fi făcut asta...', 'Stai, ceva nu e în regulă aici.'] },
  },
  {
    id: 'ilinca', name: 'Ilinca', rating: 700, title: 'Elevă la cercul de șah',
    avatar: { bg: '#a8d8b9', skin: '#f5d0b0', hair: '#c0392b', style: 'long', shirt: '#2e86de' },
    bot: { depth: 2, multipv: 6, random: 0.17, temp: 190 },
    intro: 'Bună! Merg de două luni la cercul de șah. Să vedem ce am învățat!',
    win: 'Yay, am câștigat! Profesorul meu o să fie mândru.',
    lose: 'Bravo! M-ai prins de câteva ori. Mai încercăm o dată?',
    draw: 'Remiză, ce meci strâns!',
    lines: { good: ['Mutare bună!', 'Ooo, asta e inteligent.'], bad: ['Hopa, cred că ai scăpat ceva din vedere.', 'Atenție la piesele tale!'] },
  },
  {
    id: 'vasile', name: 'Nea Vasile', rating: 1000, title: 'Veteranul din parc',
    avatar: { bg: '#c9b79c', skin: '#e8b98f', hair: '#d9d9d9', style: 'bald', shirt: '#6d4c41', mustache: true, cap: '#4e5d6c' },
    bot: { depth: 4, multipv: 5, random: 0.09, temp: 115 },
    intro: 'Ei, tinere! Joc șah în parc de 40 de ani. Hai la o partidă, că n-am toată ziua!',
    win: 'Ha! Experiența bate tinerețea. Dar ai jucat cinstit.',
    lose: 'Măi să fie! M-ai bătut. Vino și mâine în parc!',
    draw: 'Remiză. Să bem un ceai și mai jucăm una.',
    lines: { good: ['Așa da, mutare de om serios!', 'Bine gândit, tinere.'], bad: ['Ehe, pe vremea mea nu se juca așa...', 'Grăbit ca tinerii de azi!'] },
  },
  {
    id: 'maria', name: 'Maria', rating: 1200, title: 'Studentă pasionată',
    avatar: { bg: '#d6c4f0', skin: '#f0c8a5', hair: '#2d1b10', style: 'bun', shirt: '#8e44ad', glasses: true },
    bot: { depth: 5, multipv: 4, random: 0.05, temp: 80 },
    intro: 'Hei! Între cursuri rezolv probleme de șah. Să vedem cine are tactica mai bună!',
    win: 'Am câștigat! Hai să ne uităm împreună unde a mers prost.',
    lose: 'Felicitări, ai jucat foarte bine! Am multe de învățat de la partida asta.',
    draw: 'Remiză — un rezultat corect.',
    lines: { good: ['Foarte precis!', 'Exact ce aș fi jucat și eu.'], bad: ['Gândește-te ce amenință adversarul înainte să muți.', 'Verifică mereu: ce piese sunt neapărate?'] },
  },
  {
    id: 'radu', name: 'Radu', rating: 1500, title: 'Jucător de club',
    avatar: { bg: '#9cc5e8', skin: '#e0ac84', hair: '#3b2a1a', style: 'short', shirt: '#2c3e50', beard: true },
    bot: { depth: 7, multipv: 4, random: 0.025, temp: 50 },
    intro: 'Salut! Joc la club în fiecare joi. Hai să vedem o partidă serioasă.',
    win: 'Partidă bună! Ai avut momente foarte frumoase.',
    lose: 'Bine jucat! M-ai depășit clar azi.',
    draw: 'Remiză. Echilibru perfect.',
    lines: { good: ['Mutare solidă.', 'Bun, asta e ideea corectă.'], bad: ['Asta îmi dă ocazia pe care o așteptam.', 'Imprecis. Poziția cerea altceva.'] },
  },
  {
    id: 'elena', name: 'Elena', rating: 1800, title: 'Campioană de juniori',
    avatar: { bg: '#f3b6c4', skin: '#f2cfb3', hair: '#e1b04a', style: 'long', shirt: '#c0392b' },
    bot: { depth: 9, multipv: 3, random: 0.01, temp: 30 },
    intro: 'Bună! Am câștigat campionatul național de juniori. Nu mă menajez — dar te ajut să înveți.',
    win: 'Victorie! Dar ai avut idei bune, mai ales în deschidere.',
    lose: 'Impresionant! Puțini mă bat. Bravo!',
    draw: 'Remiză. Ai apărat foarte bine.',
    lines: { good: ['Foarte bine văzut!', 'Mutarea unui jucător puternic.'], bad: ['Prea optimist. Calculează mai adânc.', 'Asta îmi permite o combinație.'] },
  },
  {
    id: 'andrei', name: 'Andrei', rating: 2100, title: 'Maestru FIDE',
    avatar: { bg: '#b8e0d2', skin: '#d9a07a', hair: '#1a1a1a', style: 'curly', shirt: '#16a085', glasses: true },
    bot: { depth: 11, multipv: 3, random: 0, temp: 16 },
    intro: 'Salut. Sunt maestru FIDE și antrenez juniori. Joacă natural, iar eu îți explic fiecare moment.',
    win: 'Partidă instructivă. Revezi momentele critice din listă.',
    lose: 'Excelent! Ai jucat la nivel de maestru.',
    draw: 'Remiză — rezultat meritat.',
    lines: { good: ['Corect.', 'Foarte bine, asta e mutarea.'], bad: ['Neatent. Poziția cerea precizie.', 'Aceasta e o eroare tactică.'] },
  },
  {
    id: 'costin', name: 'Prof. Costin', rating: 2500, title: 'Mare maestru',
    avatar: { bg: '#e7d3a8', skin: '#ecc19c', hair: '#8a8a8a', style: 'short', shirt: '#34495e', beard: true, glasses: true },
    bot: { depth: 14, multipv: 2, random: 0, temp: 6 },
    intro: 'Bun venit. Sunt mare maestru și predau șah de 30 de ani. Fiecare greșeală e o lecție.',
    win: 'Mulțumesc pentru partidă. Studiază momentele marcate — acolo e progresul.',
    lose: 'Remarcabil! Ai jucat o partidă de mare maestru.',
    draw: 'O remiză onorabilă împotriva mea. Felicitări.',
    lines: { good: ['Mutare de calitate.', 'Excelent, exact principiul corect.'], bad: ['Aici trebuia mai multă profilaxie.', 'O eroare. Să vedem de ce.'] },
  },
  {
    id: 'robo', name: 'Stocky', rating: 3000, title: 'Robot de șah (putere maximă)',
    avatar: { robot: true, bg: '#2b3440' },
    bot: { depth: 18, multipv: 1, random: 0, temp: 1 },
    intro: 'BIP-BOP. MOTOR ACTIVAT. PROBABILITATE DE VICTORIE PENTRU TINE: 0.01%. SUCCES, OMULE.',
    win: 'CALCUL FINALIZAT. VICTORIE. VREI O REVANȘĂ?',
    lose: 'EROARE... EROARE... NU ESTE POSIBIL. FELICITĂRI, OMULE!',
    draw: 'REMIZĂ DETECTATĂ. IMPRESIONANT.',
    lines: { good: ['MUTARE OPTIMĂ CONFIRMATĂ.', 'CALCUL CORECT.'], bad: ['EROARE UMANĂ DETECTATĂ.', 'EVALUARE ÎN SCĂDERE.'] },
  },
];

export function avatarSVG(a) {
  if (a.robot) {
    return `<svg viewBox="0 0 100 100" class="avatar-svg">
      <rect width="100" height="100" fill="${a.bg}"/>
      <path d="M16 100 Q20 76 50 74 Q80 76 84 100Z" fill="#5b6b7c"/>
      <line x1="50" y1="12" x2="50" y2="24" stroke="#9aa7b4" stroke-width="3"/>
      <circle cx="50" cy="10" r="5" fill="#ff5d5d"/>
      <rect x="26" y="24" width="48" height="44" rx="10" fill="#9aa7b4"/>
      <rect x="32" y="34" width="36" height="16" rx="6" fill="#1b2530"/>
      <circle cx="42" cy="42" r="4.5" fill="#4fe3ff"/><circle cx="58" cy="42" r="4.5" fill="#4fe3ff"/>
      <rect x="38" y="56" width="24" height="5" rx="2" fill="#1b2530"/>
      <rect x="20" y="38" width="6" height="14" rx="2" fill="#7c8a98"/><rect x="74" y="38" width="6" height="14" rx="2" fill="#7c8a98"/>
    </svg>`;
  }
  const { bg, skin, hair, style, shirt } = a;
  let back = '';
  let front = '';
  switch (style) {
    case 'long':
      back = `<path d="M27 46 Q25 18 50 18 Q75 18 73 46 L76 82 L24 82Z" fill="${hair}"/>`;
      front = `<path d="M29 42 Q30 22 50 22 Q70 22 71 42 Q62 30 46 31 Q35 33 29 42Z" fill="${hair}"/>`;
      break;
    case 'bun':
      back = `<circle cx="50" cy="17" r="9" fill="${hair}"/>`;
      front = `<path d="M29 44 Q28 23 50 23 Q72 23 71 44 Q66 32 50 31 Q34 32 29 44Z" fill="${hair}"/>`;
      break;
    case 'curly':
      front = [30, 38, 46, 54, 62, 70].map((x, i) => `<circle cx="${x}" cy="${i % 2 ? 26 : 29}" r="8" fill="${hair}"/>`).join('')
        + `<circle cx="29" cy="37" r="6" fill="${hair}"/><circle cx="71" cy="37" r="6" fill="${hair}"/>`;
      break;
    case 'spiky':
      front = `<path d="M28 42 L30 26 L36 30 L39 18 L45 27 L50 15 L55 27 L61 18 L64 30 L70 26 L72 42 Q64 32 50 32 Q36 32 28 42Z" fill="${hair}"/>`;
      break;
    case 'bald':
      front = `<path d="M28 50 Q27 40 31 35 L32 50Z" fill="${hair}"/><path d="M72 50 Q73 40 69 35 L68 50Z" fill="${hair}"/>`;
      break;
    default: // short
      front = `<path d="M28 44 Q28 21 50 20 Q72 21 72 44 Q67 31 50 31 Q35 31 28 44Z" fill="${hair}"/>`;
  }
  let extra = '';
  if (a.beard) extra += `<path d="M31 52 Q32 72 50 74 Q68 72 69 52 Q66 62 58 63 Q50 60 42 63 Q34 62 31 52Z" fill="${hair}"/>`;
  if (a.mustache) extra += `<path d="M41 58 Q50 53 59 58 Q50 57 41 58Z" fill="${hair}" stroke="${hair}" stroke-width="2"/>`;
  if (a.glasses) {
    extra += `<g fill="none" stroke="#222" stroke-width="1.8"><circle cx="42" cy="47" r="6"/><circle cx="58" cy="47" r="6"/><line x1="48" y1="47" x2="52" y2="47"/></g>`;
  }
  if (a.cap) {
    extra += `<path d="M27 38 Q28 20 50 20 Q72 20 73 38Z" fill="${a.cap}"/><rect x="24" y="35" width="40" height="5" rx="2.5" fill="${a.cap}"/>`;
  }
  return `<svg viewBox="0 0 100 100" class="avatar-svg">
    <rect width="100" height="100" fill="${bg}"/>
    ${back}
    <path d="M16 100 Q20 76 50 74 Q80 76 84 100Z" fill="${shirt}"/>
    <rect x="43" y="62" width="14" height="14" fill="${skin}"/>
    <ellipse cx="50" cy="47" rx="21" ry="24" fill="${skin}"/>
    <circle cx="42" cy="47" r="2.6" fill="#2b2b2b"/><circle cx="58" cy="47" r="2.6" fill="#2b2b2b"/>
    <path d="M38 41 Q42 39 46 41" stroke="#3a2a20" stroke-width="1.6" fill="none"/>
    <path d="M54 41 Q58 39 62 41" stroke="#3a2a20" stroke-width="1.6" fill="none"/>
    <path d="M44 60 Q50 64 56 60" stroke="#7a3b2e" stroke-width="2" fill="none" stroke-linecap="round"/>
    ${front}
    ${extra}
  </svg>`;
}
