// The report as one picture, for people who like to be laughed at by their friends.
const W = 1080;
const H = 1350;
export async function drawPoster({ name, heat, findings, games, face }) {
  await document.fonts.load('850 80px Archivo').catch(() => {});
  const cv = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const c = cv.getContext('2d');
  c.fillStyle = '#17603f';
  c.fillRect(0, 0, W, H);
  c.fillStyle = '#ffffff';
  const fit = (text, size, max) => { do c.font = `850 ${size}px Archivo, sans-serif`; while (c.measureText(text).width > max && (size -= 2) > 20); };
  c.font = '850 58px Archivo, sans-serif';
  c.fillText('How to beat', 60, 112);
  fit(name, 104, W - 410);
  c.fillText(name, 60, 212);
  const img = new Image();
  img.src = face;
  try { await img.decode(); c.drawImage(img, W - 330, 6, 284, 284 * (img.height / img.width)); } catch { /* the board says enough */ }
  const S = 77;
  const X = 60;
  const Y = 290;
  const top = Math.max(1, ...Object.values(heat));
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    const sq = 'abcdefgh'[f] + (8 - r);
    c.fillStyle = (r + f) % 2 ? '#2c7b55' : '#f1f5e6';
    c.fillRect(X + f * S, Y + r * S, S, S);
    if (heat[sq]) { c.fillStyle = `rgba(208, 38, 20, ${0.4 + 0.56 * (heat[sq] / top)})`; c.fillRect(X + f * S, Y + r * S, S, S); }
    c.fillStyle = heat[sq] ? '#fff' : (r + f) % 2 ? '#f1f5e6' : '#2c7b55';
    c.font = '700 17px Archivo, sans-serif';
    c.fillText(sq, X + f * S + 7, Y + r * S + 22);
  }
  // The legend stands beside the board, like a margin note.
  c.fillStyle = '#ffc21a';
  c.fillRect(X + 8 * S + 24, Y, W - 60 - (X + 8 * S + 24), 8 * S);
  c.fillStyle = '#10231b';
  const worst = Object.entries(heat).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
  c.font = '850 150px Archivo, sans-serif';
  c.fillText(worst, X + 8 * S + 48, Y + 150);
  wrap(c, worst ? 'is where it hurts the most.' : 'Nothing fell.', X + 8 * S + 50, Y + 210, 270, 38, '700 31px Archivo, sans-serif');
  wrap(c, `Red squares are where pieces were given away in the last ${games} games.`, X + 8 * S + 50, Y + 8 * S - 146, 265, 32, '500 24px Archivo, sans-serif');
  let y = Y + 8 * S + 74;
  findings.slice(0, 4).forEach((x, i) => {
    c.fillStyle = '#ffc21a';
    c.font = '850 44px Archivo, sans-serif';
    c.fillText(String(i + 1), 60, y);
    c.fillStyle = '#fff';
    fit(x.title, 44, W - 190);
    c.fillText(x.title, 112, y);
    y += 68;
  });
  c.fillStyle = 'rgba(255, 255, 255, .85)';
  c.font = '600 28px Archivo, sans-serif';
  c.fillText('alexandrusu.me/Tabiya', 60, H - 48);
  return new Promise((ok, no) => cv.toBlob((b) => (b ? ok(b) : no(new Error('No picture'))), 'image/png'));
}
function wrap(c, text, x, y, max, step, font) {
  c.font = font;
  let line = '';
  for (const w of text.split(' ')) {
    if (line && c.measureText(`${line} ${w}`).width > max) { c.fillText(line, x, y); y += step; line = w; } else line = line ? `${line} ${w}` : w;
  }
  c.fillText(line, x, y);
}
