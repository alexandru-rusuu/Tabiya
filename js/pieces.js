// Piese desenate în SVG (design propriu, simplu și plat).

const BASE = '<rect x="24" y="80" width="52" height="10" rx="4"/>';

const SHAPES = {
  p: `${BASE}
    <path d="M34 80 Q35 60 46 52 L54 52 Q65 60 66 80Z"/>
    <rect x="38" y="47" width="24" height="7" rx="3.5"/>
    <circle cx="50" cy="34" r="13"/>`,
  r: `${BASE}
    <path d="M33 80 L35 42 H65 L67 80Z"/>
    <rect x="29" y="36" width="42" height="8" rx="2"/>
    <path d="M27 16 H37 V23 H45 V16 H55 V23 H63 V16 H73 V37 H27Z"/>`,
  n: `${BASE}
    <path d="M31 80 C31 68 36 60 44 52 C38 54 31 57 26 54 C21 50 23 43 29 39 L42 27 C44 21 48 16 53 14 L55 7 L60 15 C73 19 79 34 77 52 C76 64 71 73 71 80Z"/>
    <circle class="d" cx="53" cy="27" r="2.8"/>
    <path class="l" d="M63 22 C70 32 71 46 66 62" fill="none"/>`,
  b: `${BASE}
    <path d="M33 80 Q33 62 42 54 H58 Q67 62 67 80Z"/>
    <rect x="37" y="49" width="26" height="7" rx="3.5"/>
    <path d="M50 15 Q68 30 61 50 H39 Q32 30 50 15Z"/>
    <circle cx="50" cy="12" r="4.5"/>
    <path class="l" d="M47 26 L56 37" fill="none"/>`,
  q: `${BASE}
    <path d="M29 80 L35 50 H65 L71 80Z"/>
    <rect x="32" y="46" width="36" height="7" rx="3"/>
    <path d="M24 26 L35 48 H65 L76 26 L64 38 L58 20 L50 38 L42 20 L36 38Z"/>
    <circle cx="24" cy="25" r="4.5"/><circle cx="42" cy="18" r="4.5"/>
    <circle cx="58" cy="18" r="4.5"/><circle cx="76" cy="25" r="4.5"/>
    <circle cx="50" cy="33" r="4"/>`,
  k: `${BASE}
    <path d="M31 80 Q33 58 40 50 H60 Q67 58 69 80Z"/>
    <rect x="34" y="46" width="32" height="7" rx="3"/>
    <path d="M33 47 Q27 30 50 30 Q73 30 67 47Z"/>
    <rect x="46.5" y="6" width="7" height="24" rx="1.5"/>
    <rect x="40" y="12" width="20" height="7" rx="1.5"/>`,
};

export function pieceSVG(color, type) {
  const cls = color === 'w' ? 'pc-w' : 'pc-b';
  return `<svg class="piece ${cls}" viewBox="0 0 100 100" aria-hidden="true">${SHAPES[type]}</svg>`;
}
