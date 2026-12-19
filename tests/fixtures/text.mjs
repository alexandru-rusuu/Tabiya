// Shared checks for the English text produced by explain.js.
import assert from 'node:assert/strict';

/** HTML -> plain text, one entry per paragraph. */
export function paragraphs(html) {
  return html
    .split(/<\/p>/)
    .map((p) => p.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim())
    .filter(Boolean);
}

const strip = (html) => html.replace(/<[^>]+>/g, '');

// A sentence may start with a SAN pawn move ("e4 is a book move"), a move number or a quote.
const okStart = (s) => /^[A-Z0-9"'(…]/.test(s) || /^[a-h](x[a-h])?[1-8]/.test(s);

// "Qg4??", "Nc7+!" and move numbers like "12." end in punctuation but do not end a sentence.
const SAN_MARK = /^([KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](=[QRBN])?|O-O(-O)?)[+#]?[!?]+$/;
const MOVE_NO = /^\d+\.$/;

/** Split a paragraph into sentences. */
export function sentences(p) {
  const out = [];
  let cur = [];
  for (const tok of p.split(/\s+/).filter(Boolean)) {
    cur.push(tok);
    if (/[.!?]["')]?$/.test(tok) && !SAN_MARK.test(tok) && !MOVE_NO.test(tok)) {
      out.push(cur.join(' '));
      cur = [];
    }
  }
  if (cur.length) out.push(cur.join(' '));
  return out;
}

/** Throws if the text has an obvious grammar or templating problem. */
export function assertCleanText(html, label = '') {
  const where = label ? ` [${label}]` : '';
  assert.equal(typeof html, 'string', `not a string${where}`);
  const text = strip(html);
  for (const bad of ['undefined', 'null', 'NaN', '[object Object]']) {
    assert.ok(!new RegExp(`\\b${bad.replace(/[[\]]/g, '\\$&')}`).test(text), `"${bad}" in text${where}: ${text}`);
  }
  assert.ok(!/ {2}/.test(text), `double space${where}: ${text}`);
  assert.ok(!/ [,.;:!?]/.test(text), `space before punctuation${where}: ${text}`);
  assert.ok(!/,,|\.\.(?!\.)|,\.|\.,|: \./.test(text), `doubled punctuation${where}: ${text}`);
  assert.ok(!/\([^()]*\(/.test(text), `nested parentheses${where}: ${text}`);
  assert.equal((text.match(/\(/g) || []).length, (text.match(/\)/g) || []).length, `unbalanced parentheses${where}: ${text}`);
  assert.ok(!/[ăâîșțşţĂÂÎȘȚŞŢ]/.test(text), `Romanian diacritics${where}: ${text}`);
  assert.ok(!/\b(the|a|an|my|your) (the|a|an|my|your)\b/i.test(text), `doubled determiner${where}: ${text}`);
  for (const p of paragraphs(html)) {
    for (const s of sentences(p)) assert.ok(okStart(s), `sentence should start uppercase${where}: "${s}" in "${p}"`);
  }
}
