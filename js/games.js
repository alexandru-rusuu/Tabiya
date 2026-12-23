// The reasons to come back: the three-minute time scramble, day counting, and results you can send to a friend.
// No server: a challenge is just a link that carries the seed, so both of you get the same positions.
import { seeded, shuffle, today } from './course.js';

export const SITE = 'https://alexandrusu.me/Tabiya/';
export const RUN_MS = 180000;
export const SLIP_MS = 10000;

/** The positions of a run, easy first. The same seed always gives the same list. */
export function runPuzzles(seed, pool) {
  const rnd = seeded(`scramble ${seed}`);
  const mixed = shuffle(pool, rnd);
  const of = (a, b) => mixed.filter((p) => p.level >= a && p.level <= b);
  const first = [...of(1, 1).slice(0, 10), ...of(2, 2).slice(0, 12), ...of(3, 3).slice(0, 14), ...of(4, 4).slice(0, 16), ...of(5, 9)];
  const used = new Set(first);
  return [...first, ...mixed.filter((p) => !used.has(p))];
}
export const newSeed = () => Math.floor(Math.random() * 36 ** 5).toString(36).padStart(5, '0');

/** Seconds won when the run of correct moves reaches this length (every fifth move pays, up to 10 s). */
export const bonus = (combo) => (combo && combo % 5 === 0 ? [3, 5, 7][combo / 5 - 1] || 10 : 0);

/** "scramble/k3f9a/17" -> { seed, beat }; anything else that starts with scramble is a fresh run. */
export function readChallenge(hash) {
  const m = /^scramble\/([a-z0-9]{5})(?:\/(\d{1,3}))?$/.exec(hash);
  return m ? { seed: m[1], beat: m[2] === undefined ? null : Number(m[2]) } : null;
}
export const challengeLink = (seed, score) => `${SITE}learn.html#scramble/${seed}/${score}`;
export const scrambleText = (seed, score) => `I solved ${score} chess ${score === 1 ? 'position' : 'positions'} in Tabiya's time scramble. Same positions, three minutes, your turn:\n${challengeLink(seed, score)}`;

/**
 * Days in a row with Today's three. One missed day a week is forgiven, so a bad Tuesday doesn't undo a month.
 * Today only counts once it is done, but not having done it yet breaks nothing.
 */
export function streak(days, now = new Date()) {
  const at = (back) => today(new Date(now.getFullYear(), now.getMonth(), now.getDate() - back));
  let n = 0;
  let sinceRest = 7;
  let back = [0, 1].find((b) => days[at(b)]);
  if (back === undefined) { // yesterday was missed: that can be the one day forgiven, as long as today is still open
    if (!days[at(2)]) return 0;
    back = 2;
    sinceRest = 0;
  }
  for (; ; back++) {
    if (days[at(back)]) { n++; sinceRest++; } else if (n && sinceRest >= 7 && days[at(back + 1)]) sinceRest = 0;
    else break;
  }
  return n;
}
/** The last seven days, oldest first. */
export const week = (days, now = new Date()) => [6, 5, 4, 3, 2, 1, 0].map((back) => {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back);
  return { name: d.toLocaleDateString('en-GB', { weekday: 'short' }), done: days[today(d)] || 0, today: !back };
});

export const clock = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
export function dailyText({ day, marks, secs }, n) {
  const d = new Date(`${day}T12:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  return `Tabiya, ${d}\n${marks.map((ok) => (ok ? '🟩' : '🟨')).join('')} ${clock(secs * 1000)}${n > 1 ? ` · ${n} days` : ''}\n${SITE}learn.html#daily`;
}

/** Phone: the share sheet. Computer: the clipboard. Resolves to what happened. */
export async function share(text) {
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ text }); return 'shared'; } catch (e) { if (e.name === 'AbortError') return ''; }
  }
  try { await navigator.clipboard.writeText(text); return 'copied'; } catch { prompt('Copy this:', text); return ''; }
}
