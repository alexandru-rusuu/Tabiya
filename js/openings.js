// Mică carte de deschideri (SAN). O mutare e "de teorie" cât timp partida urmează una dintre linii.
// Fiecare linie: [nume, mutări, de la a câta mutare (semimutare) i se aplică numele].
const BOOK = [
  ['Deschidere cu pionul regelui', 'e4', 1],
  ['Deschidere cu pionul damei', 'd4', 1],
  ['Partidă deschisă', 'e4 e5', 2],
  ['Partidă închisă', 'd4 d5', 2],
  ['Apărare indiană', 'd4 Nf6', 2],
  ['Partida italiană', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 cxd4 Bb4+', 5],
  ['Partida italiană – Giuoco Pianissimo', 'e4 e5 Nf3 Nc6 Bc4 Bc5 d3 Nf6 c3 d6 O-O O-O', 7],
  ['Gambitul Evans', 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4 c3 Ba5 d4', 7],
  ['Apărarea celor doi cai', 'e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Na5 Bb5+ c6', 6],
  ['Apărarea celor doi cai', 'e4 e5 Nf3 Nc6 Bc4 Nf6 d3 Be7 O-O O-O', 6],
  ['Partida spaniolă', 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3', 5],
  ['Partida spaniolă – Apărarea berlineză', 'e4 e5 Nf3 Nc6 Bb5 Nf6 O-O Nxe4 d4 Nd6 Bxc6 dxc6 dxe5 Nf5', 6],
  ['Partida spaniolă – Varianta de schimb', 'e4 e5 Nf3 Nc6 Bb5 a6 Bxc6 dxc6 O-O f6', 7],
  ['Partida scoțiană', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6 Nxc6 bxc6 e5', 5],
  ['Partida scoțiană', 'e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5 Nb3 Bb6', 5],
  ['Partida celor patru cai', 'e4 e5 Nf3 Nc6 Nc3 Nf6 Bb5 Bb4 O-O O-O', 6],
  ['Apărarea Petrov', 'e4 e5 Nf3 Nf6 Nxe5 d6 Nf3 Nxe4 d4 d5 Bd3', 4],
  ['Apărarea Philidor', 'e4 e5 Nf3 d6 d4 Nf6 Nc3 Nbd7', 4],
  ['Gambitul regelui', 'e4 e5 f4 exf4 Nf3 g5 h4', 3],
  ['Partida vieneză', 'e4 e5 Nc3 Nf6 f4 d5', 3],
  ['Partida vieneză', 'e4 e5 Nc3 Nc6 Bc4 Bc5', 3],
  ['Apărarea siciliană', 'e4 c5', 2],
  ['Apărarea siciliană – Najdorf', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5', 10],
  ['Apărarea siciliană – Dragon', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6 Be3 Bg7 f3 O-O', 10],
  ['Apărarea siciliană – Sveșnikov', 'e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5 Ndb5 d6', 10],
  ['Apărarea siciliană – Taimanov', 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 Nc6 Nc3 Qc7', 8],
  ['Apărarea siciliană – Kan', 'e4 c5 Nf3 e6 d4 cxd4 Nxd4 a6 Bd3', 8],
  ['Apărarea siciliană – Alapin', 'e4 c5 c3 Nf6 e5 Nd5 d4 cxd4 Nf3', 3],
  ['Apărarea siciliană – Alapin', 'e4 c5 c3 d5 exd5 Qxd5 d4', 3],
  ['Apărarea siciliană închisă', 'e4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7 d3 d6', 3],
  ['Apărarea siciliană – Rossolimo', 'e4 c5 Nf3 Nc6 Bb5 g6 O-O Bg7', 5],
  ['Apărarea franceză', 'e4 e6 d4 d5', 2],
  ['Apărarea franceză – Winawer', 'e4 e6 d4 d5 Nc3 Bb4 e5 c5 a3', 6],
  ['Apărarea franceză – clasică', 'e4 e6 d4 d5 Nc3 Nf6 Bg5 Be7', 6],
  ['Apărarea franceză – Avans', 'e4 e6 d4 d5 e5 c5 c3 Nc6 Nf3 Qb6', 5],
  ['Apărarea franceză – Tarrasch', 'e4 e6 d4 d5 Nd2 Nf6 e5 Nfd7', 5],
  ['Apărarea franceză – Schimb', 'e4 e6 d4 d5 exd5 exd5 Bd3', 5],
  ['Apărarea Caro-Kann', 'e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6', 2],
  ['Apărarea Caro-Kann – Avans', 'e4 c6 d4 d5 e5 Bf5 Nf3 e6', 5],
  ['Apărarea Caro-Kann – Schimb', 'e4 c6 d4 d5 exd5 cxd5 Bd3 Nc6', 5],
  ['Apărarea scandinavă', 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3', 2],
  ['Apărarea scandinavă', 'e4 d5 exd5 Nf6 d4 Nxd5', 2],
  ['Apărarea Pirc', 'e4 d6 d4 Nf6 Nc3 g6 Nf3 Bg7 Be2 O-O', 2],
  ['Apărarea Alehin', 'e4 Nf6 e5 Nd5 d4 d6 Nf3', 2],
  ['Apărarea modernă', 'e4 g6 d4 Bg7 Nc3 d6', 2],
  ['Gambitul damei', 'd4 d5 c4', 3],
  ['Gambitul damei acceptat', 'd4 d5 c4 dxc4 Nf3 Nf6 e3 e6 Bxc4 c5', 4],
  ['Gambitul damei refuzat', 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3', 4],
  ['Apărarea slavă', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 dxc4 a4 Bf5', 4],
  ['Apărarea semi-slavă', 'd4 d5 c4 c6 Nf3 Nf6 Nc3 e6 e3 Nbd7', 8],
  ['Sistemul Londra', 'd4 d5 Bf4 Nf6 e3 e6 Nf3 c5 c3 Nc6 Nbd2', 3],
  ['Sistemul Londra', 'd4 Nf6 Bf4 g6 e3 Bg7 Nf3 O-O', 3],
  ['Partida pionului de damă', 'd4 d5 Nf3 Nf6 e3 e6 Bd3', 3],
  ['Apărarea est-indiană', 'd4 Nf6 c4 g6 Nc3 Bg7 e4 d6 Nf3 O-O Be2 e5 O-O Nc6', 6],
  ['Apărarea Grünfeld', 'd4 Nf6 c4 g6 Nc3 d5 cxd5 Nxd5 e4 Nxc3 bxc3 Bg7', 6],
  ['Apărarea nimzo-indiană', 'd4 Nf6 c4 e6 Nc3 Bb4 e3 O-O Bd3 d5', 6],
  ['Apărarea nimzo-indiană', 'd4 Nf6 c4 e6 Nc3 Bb4 Qc2 O-O a3', 6],
  ['Apărarea damă-indiană', 'd4 Nf6 c4 e6 Nf3 b6 g3 Ba6', 6],
  ['Deschiderea catalană', 'd4 Nf6 c4 e6 g3 d5 Bg2 Be7 Nf3 O-O O-O', 5],
  ['Apărarea olandeză', 'd4 f5 g3 Nf6 Bg2 e6 Nf3', 2],
  ['Apărarea Benoni modernă', 'd4 Nf6 c4 c5 d5 e6 Nc3 exd5 cxd5 d6 e4 g6', 4],
  ['Gambitul Benko', 'd4 Nf6 c4 c5 d5 b5 cxb5 a6', 6],
  ['Deschiderea engleză', 'c4 e5 Nc3 Nf6 g3 d5 cxd5 Nxd5 Bg2', 1],
  ['Deschiderea engleză', 'c4 c5 Nc3 Nc6 g3 g6 Bg2 Bg7', 1],
  ['Deschiderea engleză', 'c4 Nf6 Nc3 e6 e4 d5', 1],
  ['Deschiderea Réti', 'Nf3 d5 c4 e6 g3 Nf6 Bg2', 1],
  ['Deschiderea Réti', 'Nf3 Nf6 g3 g6 Bg2 Bg7 O-O O-O', 1],
  ['Deschiderea Bird', 'f4 d5 Nf3 Nf6 e3 g6', 1],
  ['Deschiderea Larsen', 'b3 e5 Bb2 Nc6 e3 d5', 1],
];

const LINES = BOOK.map(([name, moves, from]) => ({ name, moves: moves.split(' '), from }));
const clean = (s) => s.replace(/[+#?!]/g, '');

/**
 * Dacă toată partida (lista SAN) e încă în carte, returnează numele cel mai specific
 * al deschiderii; altfel null.
 */
export function bookLookup(sans) {
  if (sans.length === 0) return null;
  const seq = sans.map(clean);
  const prefixOf = (l, n) => n <= l.moves.length && seq.slice(0, n).every((m, i) => m === clean(l.moves[i]));
  if (!LINES.some((l) => prefixOf(l, seq.length))) return null;
  // Numele: linia care se potrivește cu cel mai lung prefix "cu nume" al partidei.
  let best = null;
  for (const l of LINES) {
    if (l.from <= seq.length && prefixOf(l, l.from) && (!best || l.from > best.from)) best = l;
  }
  return best ? best.name : 'Deschidere';
}
