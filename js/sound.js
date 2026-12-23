// Tabiya's sounds, synthesised (no audio files).
// A wooden piece on the board = a few damped resonances + a short click on impact.
// Each sound has several slightly different variants so it never sounds mechanical.

const VARIANTS = 4;

/** Damped resonances: [frequency Hz, amplitude, decay time s] */
function modal(data, sr, start, modes, { click = 0.25, clickMs = 1.4, pitch = 1 } = {}) {
  const s0 = Math.floor(start * sr);
  for (const [f, amp, decay] of modes) {
    const w = (2 * Math.PI * f * pitch) / sr;
    const n = Math.min(data.length - s0, Math.floor(decay * 7 * sr));
    const phase = Math.random() * Math.PI;
    // exp(-t / decay) * sin(w * i + phase), each sample from the two before it: no exp or sin per sample.
    const fall = Math.exp(-1 / (sr * decay));
    const a = 2 * fall * Math.cos(w);
    const b = fall * fall;
    let y = Math.sin(phase);
    let before = Math.sin(phase - w) / fall;
    const attack = sr * 0.0006;
    for (let i = 0; i < n; i++) {
      data[s0 + i] += amp * (i < attack ? i / attack : 1) * y;
      [before, y] = [y, a * y - b * before];
    }
  }
  // the contact click: a very short noise burst through a simple high-pass filter
  const cn = Math.floor((clickMs / 1000) * sr);
  let prev = 0;
  for (let i = 0; i < cn && s0 + i < data.length; i++) {
    const x = (Math.random() * 2 - 1) * (1 - i / cn) ** 2;
    data[s0 + i] += click * (x - prev);
    prev = x;
  }
}

/** Marimba note: the fundamental plus partials 4 and 10, which die away fast. */
function marimba(data, sr, start, f, amp = 0.35, len = 0.9) {
  modal(data, sr, start, [
    [f, amp, len * 0.32],
    [f * 3.93, amp * 0.28, len * 0.07],
    [f * 9.9, amp * 0.08, len * 0.02],
  ], { click: 0.04, clickMs: 0.8 });
}

/** Bell: inharmonic partials, long decay. */
function bell(data, sr, start, f, amp = 0.12) {
  modal(data, sr, start, [
    [f, amp, 0.42],
    [f * 2.76, amp * 0.45, 0.2],
    [f * 5.4, amp * 0.2, 0.09],
  ], { click: 0 });
}

const wood = (p = 1, heavy = 0) => [
  [190 * p, 0.55 + heavy * 0.3, 0.05 + heavy * 0.03],
  [640 * p, 0.42, 0.032],
  [1480 * p, 0.26, 0.016],
  [2950 * p, 0.12, 0.007],
];

const NOTE = (n) => 440 * 2 ** ((n - 69) / 12); // MIDI → Hz

const RECIPES = {
  move: { len: 0.32, draw(d, sr, v) { modal(d, sr, 0, wood(v)); } },
  capture: {
    len: 0.42,
    draw(d, sr, v) {
      modal(d, sr, 0, wood(v * 1.15).map(([f, a, t]) => [f, a * 0.35, t * 0.6]), { click: 0.15 });
      modal(d, sr, 0.026, wood(v * 0.9, 1), { click: 0.45, clickMs: 2.2 });
    },
  },
  castle: {
    len: 0.5,
    draw(d, sr, v) {
      modal(d, sr, 0, wood(v));
      modal(d, sr, 0.12, wood(v * 0.94));
    },
  },
  check: {
    len: 0.8,
    draw(d, sr, v) {
      modal(d, sr, 0, wood(v));
      bell(d, sr, 0.02, 1318 * (1 + (v - 1) * 0.3));
    },
  },
  promote: {
    len: 0.9,
    draw(d, sr, v) {
      modal(d, sr, 0, wood(v));
      marimba(d, sr, 0.06, NOTE(79), 0.22);
      marimba(d, sr, 0.15, NOTE(84), 0.22);
    },
  },
  great: {
    len: 1.2,
    draw(d, sr) {
      [72, 76, 79, 84].forEach((n, i) => marimba(d, sr, i * 0.075, NOTE(n), 0.24));
    },
  },
  good: { len: 0.8, draw(d, sr) { marimba(d, sr, 0, NOTE(76), 0.2); marimba(d, sr, 0.08, NOTE(81), 0.18); } },
  bad: {
    len: 1.1,
    draw(d, sr) {
      marimba(d, sr, 0, NOTE(67), 0.24, 1.1);
      marimba(d, sr, 0.14, NOTE(63), 0.24, 1.3);
    },
  },
  start: { len: 0.9, draw(d, sr) { marimba(d, sr, 0, NOTE(72), 0.2); marimba(d, sr, 0.1, NOTE(79), 0.2); } },
  win: { len: 1.8, draw(d, sr) { [60, 64, 67, 72, 76].forEach((n, i) => marimba(d, sr, i * 0.09, NOTE(n), 0.22, 1.5)); } },
  lose: { len: 1.8, draw(d, sr) { [67, 63, 60, 55].forEach((n, i) => marimba(d, sr, i * 0.14, NOTE(n), 0.22, 1.5)); } },
  draw: { len: 1.4, draw(d, sr) { [64, 67, 64].forEach((n, i) => marimba(d, sr, i * 0.12, NOTE(n), 0.2, 1.2)); } },
};

export class Sounds {
  constructor() {
    this.enabled = true;
    this.ctx = null;
    this.bufs = {};
  }

  init() {
    if (this.ctx) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 3;
    const tone = this.ctx.createBiquadFilter();
    tone.type = 'lowshelf';
    tone.frequency.value = 220;
    tone.gain.value = 2;
    this.out = this.ctx.createGain();
    this.out.gain.value = 0.9;
    this.out.connect(tone).connect(comp).connect(this.ctx.destination);
  }

  make(type) {
    const r = RECIPES[type];
    const sr = this.ctx.sampleRate;
    const buf = this.ctx.createBuffer(1, Math.floor(r.len * sr), sr);
    const d = buf.getChannelData(0);
    r.draw(d, sr, 1 + (Math.random() - 0.5) * 0.08);
    let peak = 0;
    for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
    const g = peak > 0.9 ? 0.9 / peak : 1;
    const fade = Math.floor(0.01 * sr);
    for (let i = 0; i < d.length; i++) d[i] *= g * Math.min(1, (d.length - i) / fade);
    return buf;
  }

  /** One variant right now, the others one by one afterwards, so that the first sound never holds up a move. */
  buffers(type) {
    if (this.bufs[type]) return this.bufs[type];
    const list = (this.bufs[type] = [this.make(type)]);
    const more = () => {
      list.push(this.make(type));
      if (list.length < VARIANTS) setTimeout(more, 300);
    };
    setTimeout(more, 300);
    return list;
  }

  play(type, { volume = 1, rate = 1 } = {}) {
    if (!this.enabled || !RECIPES[type]) return;
    try {
      this.init();
      if (!this.ctx) return;
      if (this.ctx.state === 'suspended') this.ctx.resume();
      const list = this.buffers(type);
      const src = this.ctx.createBufferSource();
      src.buffer = list[Math.floor(Math.random() * list.length)];
      src.playbackRate.value = rate;
      const g = this.ctx.createGain();
      g.gain.value = volume;
      src.connect(g).connect(this.out);
      src.start();
    } catch {
      /* no sound */
    }
  }

  /** The right sound for a chess.js move */
  move(m) {
    if (m.san.includes('#')) return this.play('check');
    if (m.san.includes('+')) return this.play('check');
    if (m.promotion) return this.play('promote');
    if (m.flags.includes('k') || m.flags.includes('q')) return this.play('castle');
    if (m.captured) return this.play('capture');
    this.play('move');
  }
}
