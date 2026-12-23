// Plays Tabiya's recorded voice: short clips from assets/voice, fetched only when they are needed.

const KEY = 'tabiya.voice.v1';
const GAP = 0.14; // seconds of breath between phrases
const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
export const canSpeak = !!Ctx;

let on = (() => { try { return localStorage.getItem(KEY) === 'true'; } catch { return false; } })();
let ctx = null;
let turn = 0; // goes up when everything queued should be dropped
let tail = Promise.resolve();
let playing = null;
const ready = new Map(); // clip id -> promise of its audio

// The list of clips and the rules for finding them are only loaded for people who listen.
let words = null;
const loadWords = () => (words ||= Promise.all([import('./spoken.js'), import('./voice-index.js')]).then(([s, v]) => ({ ...s, ...v })).catch((e) => { words = null; throw e; }));
if (canSpeak && on) loadWords().catch(() => {});

const wake = () => { ctx ||= new Ctx(); if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return ctx; };
// Browsers only allow sound after a tap or a key, so the first one after loading opens the way.
if (canSpeak) for (const ev of ['pointerup', 'keydown']) addEventListener(ev, () => { if (on) wake(); }, { passive: true });

function clip(id) {
  if (!ready.has(id)) {
    if (ready.size > 120) ready.delete(ready.keys().next().value);
    ready.set(id, fetch(`assets/voice/${id}.mp3`).then((r) => { if (!r.ok) throw new Error(`No clip ${id}`); return r.arrayBuffer(); })
      .then((b) => new Promise((ok, no) => wake().decodeAudioData(b, ok, no)))
      .catch(() => { ready.delete(id); return null; })); // offline and never heard before: silence is fine
  }
  return ready.get(id);
}

export function setVoice(v) {
  on = !!v;
  try { localStorage.setItem(KEY, String(on)); } catch { /* private window: lasts until the page closes */ }
  if (on) { wake(); loadWords().catch(() => {}); } else hush();
}
export function hush() {
  turn++;
  tail = Promise.resolve();
  try { playing?.stop(); } catch { /* it had already ended */ }
  playing = null;
}

/** Says a comment. fresh: stop whatever is being said first. */
export function say(html, { fresh = false } = {}) {
  if (!canSpeak || !on) return;
  if (fresh) hush();
  const mine = turn;
  loadWords().then(({ script, clipId, VOICE }) => {
    if (mine !== turn) return;
    const lines = script(html, (t) => VOICE.has(clipId(t)), (t) => globalThis.tabiyaUnsaid?.push(t));
    const clips = lines.map((t) => clip(clipId(t))); // all requested at once, played in order
    tail = clips.reduce((before, c) => before.then(() => c).then((buf) => (buf && mine === turn ? play(buf) : null)), tail);
  }).catch(() => {}); // offline before the voice was ever used: silence is fine
}
function play(buf) {
  return new Promise((done) => {
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.connect(ctx.destination);
    s.onended = () => { if (playing === s) playing = null; setTimeout(done, GAP * 1000); };
    playing = s;
    s.start();
  });
}
if (canSpeak) addEventListener('pagehide', hush);

/** Wires a toggle button that shows whether the voice is on. */
export function voiceButton(btn, onChange) {
  if (!btn) return;
  if (!canSpeak) return btn.remove();
  const draw = () => {
    btn.setAttribute('aria-pressed', String(on));
    btn.title = on ? 'Stop reading aloud' : 'Read aloud';
    btn.innerHTML = `<svg viewBox="0 0 24 24" class="ico"><path d="M4 9.5v5h3.5L12 18V6L7.500 9.500Z"/>${on ? '<path d="M15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>' : '<path d="m16 9.500 5 5M21 9.500l-5 5"/>'}</svg><span>${on ? 'Voice on' : 'Voice off'}</span>`;
  };
  btn.onclick = () => { setVoice(!on); draw(); onChange?.(on); };
  draw();
}
