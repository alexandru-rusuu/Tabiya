import { say } from './speech.js';
import { AT, DIR, YARN, stripePath } from './tabiya.js';

// Tabiya, moving. The painting is in two layers (the head over the scarf and coat); both are drawn as fine meshes with
// WebGL, so hair, bow and collar bend like cloth instead of sliding like cut paper. Springs do the acting: the head
// goes to a pose, the body carries it, and the hair and the bow arrive late. One hidden canvas draws every face on the
// page, and each face shows a copy. Small faces, visitors who asked for less motion, and browsers without WebGL 2 get
// the still picture that tabiya.js already wrote.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const setCalm = () => {
  document.documentElement.classList.toggle('alive', !calm.matches);
  if (calm.matches) for (const f of [...rigs.values()]) drop(f); else scan(document.body);
};

const TAU = Math.PI * 2;
const VIEW = [-190, -230, 1360, 1290]; // the part of the painting's plane that a face may move in
const MIN = 48; // px: below this only the eyes and mouth can be read, and the still picture is enough
const SHUT = { happy: 3, proud: 3, sleepy: 3, wink: 2 }; // eyes already closed: 1 her right, 2 her left
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];

// ------------------------------------------------------------------ acting
// x, y: where the head is; r: its tilt in degrees; p: chin up (-) or down (+); q: stretch (+) or squash (-);
// by, br: the shoulders; sh: trembling; lid: eyelids held shut; gx, gy: a look away from the pointer.
const POSE = {
  neutral: {},
  happy: { y: -6, r: -3.5, p: -0.25 },
  proud: { y: -20, r: -4.5, p: -1.3, by: -10, q: 0.015 },
  wow: { y: -15, r: -2.5, p: -0.5, q: 0.016, by: -6 },
  think: { x: 7, y: 4, r: 7.5, p: 0.2, gx: 0.5, gy: -0.8 },
  worried: { y: 26, r: -3, p: 0.55, q: -0.028, by: -14 },
  shock: { x: -18, y: -10, r: -5.5, p: -0.4, q: 0.02, br: -1.2 },
  smug: { x: 24, y: 4, r: -8.5, p: -0.7, br: 2.4 },
  wink: { x: 10, r: 6, y: -3, p: -0.2 },
  sleepy: { y: 9, r: 4, p: 0.6, by: 5 },
};
// What happens on the way to the pose: first a little the other way, then too far, then back.
const PEEK = { by: 345, y: 30, r: 5, p: -0.3 };
const ACT = {
  neutral: [[0, {}], [130, { y: 8, p: 0.35 }], [330, { y: -6 }], [560, {}]],
  happy: [[0, {}], [110, { y: 18, q: -0.04 }], [250, { y: -34, q: 0.035, r: -4, by: -8 }], [410, { y: 12, q: -0.022 }], [560, { y: -18, r: 3.5, q: 0.014 }], [700, { y: 5 }], [840, {}]],
  proud: [[0, {}], [230, { y: 32, r: 6, p: 1.3, q: -0.026, by: 10 }], [560, { y: -20, r: -3.5, p: -0.8, by: -9 }], [900, {}]],
  wow: [[0, {}], [130, { y: 40, q: -0.07, by: 18 }], [290, { x: -24, y: -72, q: 0.07, r: -7, by: -34, p: -0.6 }], [460, { x: -12, y: 24, q: -0.045, by: 14 }], [620, { y: -16, q: 0.018 }], [760, { y: 5 }], [900, {}]],
  shock: [[0, {}], [70, { x: 16, y: 10, q: -0.035 }], [190, { x: -60, y: -30, r: -11, q: 0.045, br: -4, sh: 1 }], [430, { x: -36, y: -12, r: -6, br: -2.2, sh: 0.9 }], [1000, { sh: 0.1 }], [1200, {}]],
  think: [[0, {}], [170, { x: -15, r: -6, y: -5 }], [520, { r: 4, x: 5 }], [820, {}]],
  worried: [[0, {}], [120, { y: -20, q: 0.024 }], [360, { y: 24, q: -0.045, by: -14, sh: 0.3 }], [900, { sh: 0.15 }], [1300, {}]],
  smug: [[0, {}], [210, { x: -28, r: 7, p: 0.4 }], [620, { x: 10, r: -3.5, p: -0.4 }], [920, {}]],
  wink: [[0, {}], [120, { r: -6, y: 8 }], [280, { r: 7, y: -16, x: 7, q: 0.015 }], [480, { r: -2 }], [650, {}]],
  sleepy: [[0, {}], [500, { y: 12, r: 3, p: 0.4 }], [1000, {}]],
  // up to the eyes, a look around, and then out
  enter: [[0, { by: 1080, y: 40, r: 5 }], [260, PEEK], [330, { ...PEEK, by: 362 }], [680, PEEK], [790, { by: 430, y: 60, q: -0.05, r: 3, lid: 0.9 }], [1080, { y: -46, by: -40, r: -6, q: 0.06, lid: 0.6 }], [1270, { y: 18, by: 14, r: 2.5, q: -0.035 }], [1450, { y: -7 }], [1600, {}]],
  flinch: [[0, {}], [60, { q: -0.07, y: 20, r: 6, lid: 1 }], [230, { x: -38, r: -12, y: -12, q: 0.03, lid: 1 }], [420, { x: 15, r: 6 }], [600, { x: -5, r: -2.5 }], [780, {}]],
  shake: [[0, {}], [90, { x: -22, r: -5 }], [230, { x: 24, r: 5.5, lid: 0.5 }], [370, { x: -19, r: -5, lid: 0.5 }], [510, { x: 12, r: 3 }], [700, {}]],
  bop: [[0, {}], [70, { y: 38, q: -0.09, p: 0.9, lid: 1 }], [260, { y: -22, q: 0.04, p: -0.4 }], [430, { y: 8 }], [600, {}]],
};
const KEYS = ['x', 'y', 'r', 'p', 'q', 'by', 'br', 'sh', 'lid'];
const ease = (t) => t * t * (3 - 2 * t);
function frame(track, ms) {
  let i = 1;
  while (i < track.length && track[i][0] < ms) i++;
  if (i >= track.length) return null;
  const [t0, a] = track[i - 1];
  const [t1, b] = track[i];
  const k = ease(clamp((ms - t0) / (t1 - t0), 0, 1));
  const o = {};
  for (const n of KEYS) o[n] = (a[n] || 0) + ((b[n] || 0) - (a[n] || 0)) * k;
  return o;
}

/** A row of springs that chase the same number of targets. */
class Springs {
  constructor(n, stiff, damp) { this.v = new Float32Array(n); this.d = new Float32Array(n); this.k = stiff; this.c = damp * 2 * Math.sqrt(stiff); }
  step(to, dt) { for (let i = 0; i < this.v.length; i++) { this.d[i] += ((to[i] - this.v[i]) * this.k - this.d[i] * this.c) * dt; this.v[i] += this.d[i] * dt; } }
  set(to) { this.v.set(to); this.d.fill(0); }
}

// ------------------------------------------------------------------ drawing
const VS = `#version 300 es
in vec2 unit; out vec2 p;
uniform vec4 view, box; uniform vec4 head, lag, tip, body, bow; // x, y, tilt, stretch
uniform vec3 turn; uniform float t, layer;
vec2 put(vec2 q, vec4 m, vec2 c) {
  q = (q - c) * vec2(1. - m.w * .6, 1. + m.w);
  float s = sin(m.z), k = cos(m.z);
  return vec2(k * q.x - s * q.y, s * q.x + k * q.y) + c + m.xy;
}
vec2 trunk(vec2 q, vec4 m) {
  // Going up, the coat stretches from the lower edge of the box, so there is never a gap under it.
  float up = clamp((1010. - q.y) / 330., 0., 1.);
  float s = m.z * clamp((1010. - q.y) / 1000., 0., 1.);
  return q + vec2(m.x - s * -1000. * .35, m.y > 0. ? m.y : m.y * up) + vec2((q.x - 440.) * m.w * .5 * up, 0.);
}
void main() {
  vec2 a = box.xy + unit * box.zw;
  p = a; vec2 q = a;
  vec2 neck = vec2(500., 700.);
  if (layer < .5) {
    float w = pow(clamp((172. - q.x) / 215., 0., 1.), 1.35) * smoothstep(690., 745., q.y);
    vec2 b = put(q, vec4(bow.x, bow.y > 0. ? bow.y : bow.y, bow.z, bow.w), vec2(185., 775.)) - q;
    vec2 m = trunk(q, body);
    vec2 h = put(q, head, neck) - q;
    q = m + w * (b + vec2(5. * sin(t * 1.3 + q.y * .012), 9. * sin(t * 1.7 - q.x * .017) + 5. * sin(t * 2.9 - q.x * .03 + q.y * .01)));
    // the collar gives way to the chin, and the neck goes with the head
    float c = mix(.3 * smoothstep(860., 690., a.y) * smoothstep(120., 330., a.x), 1., smoothstep(690., 560., a.y) * step(a.y, 700.));
    q += h * c;
  } else {
    vec2 f = (a - vec2(605., 470.)) / vec2(270., 290.);
    float z = exp(-dot(f, f));
    q += turn.xy * (z * vec2(15., 13.) - (1. - z) * vec2(5., 4.));
    q.y += turn.y * 7. * (a.x < 400. ? 1. : 0.) * smoothstep(400., 250., a.x) * smoothstep(200., 400., a.y);
    float l = pow(clamp((312. - a.x) / 300., 0., 1.), 1.45) * smoothstep(90., 380., a.y);
    float n = clamp((a.y - 545.) / 150., 0., 1.) * (1. - smoothstep(392., 428., a.x));
    float r = pow(clamp((a.x - 775.) / 230., 0., 1.), 1.5) * smoothstep(130., 520., a.y);
    float u = clamp((a.y - 610.) / 130., 0., 1.) * smoothstep(690., 800., a.x + (a.y - 620.) * 1.1);
    float w = clamp(max(max(l, n * .5), max(r, u * .6)), 0., 1.);
    vec2 s0 = put(q, head, neck), s1 = put(q, lag, neck), s2 = put(q, tip, neck);
    vec2 s = mix(mix(s0, s1, smoothstep(0., .5, w)), s2, smoothstep(.4, 1., w) * .8);
    float gust = .62 + .38 * sin(t * .43 + 1.) * sin(t * .27);
    vec2 wind = a.x < 500.
      ? vec2(6. * sin(t * 1.1 + a.y * .01), 15. * sin(t * 1.45 + a.x * .013 + a.y * .005) + 6. * sin(t * 3.1 + a.x * .035 - a.y * .02))
      : vec2(13. * sin(t * 1.3 - a.y * .009) + 5. * sin(t * 2.9 - a.y * .026 + a.x * .02), 5. * sin(t * 1.6 + a.x * .02));
    q = trunk(s + wind * gust * w, body);
  }
  gl_Position = vec4((q.x - view.x) / view.z * 2. - 1., 1. - (q.y - view.y) / view.w * 2., 0., 1.);
}`;
const FS = `#version 300 es
precision highp float;
in vec2 p; out vec4 o;
uniform sampler2D art, was, now, shut;
uniform vec4 box, face; uniform float layer, blend; uniform vec2 gaze, lid, open0, open1, eyes;
vec4 at(sampler2D s, vec2 q) { return textureLod(s, clamp((q - face.xy) / face.zw, .004, .996), 0.); }
vec4 looks(vec2 q) { return mix(at(was, q), at(now, q), blend); }
void main() {
  o = texture(art, (p - box.xy) / box.zw, -.7);
  if (abs(layer - 1.) > .5) return;
  vec2 e = min(p - face.xy, face.xy + face.zw - p);
  float in_ = smoothstep(0., 7., min(e.x, e.y));
  if (in_ <= 0.) return;
  vec4 c = looks(p);
  for (int i = 0; i < 2; i++) {
    vec2 m = i == 0 ? vec2(516., 451.) : vec2(733., 491.);
    vec2 r = i == 0 ? vec2(74., 62.) : vec2(66., 62.);
    float able = mix(open0[i], open1[i], step(.5, blend));
    vec2 k = (p - m) / r;
    float inside = 1. - smoothstep(.8, 1.12, length(k));
    if (inside <= 0. || able < .5) continue;
    float b = lid[i], y = i == 0 ? 478. : 512.;
    // the eye closes downwards: the open eye is squeezed onto the line of the lashes, over the closed one
    float s = 1. - b * .86;
    vec2 q = vec2(p.x, y + (p.y - y) / s);
    float w = 1. - smoothstep(.36, .98, length((q - m) / r));
    vec4 eye = looks(q - gaze * w);
    vec2 k4 = (q - m) / r; k4 *= k4; k4 *= k4;
    float seen = (1. - smoothstep(.82, 1.02, sqrt(sqrt(k4.x + k4.y)))) * (1. - smoothstep(.86, 1., b));
    vec4 v = mix(at(shut, p), eye, mix(1., seen, smoothstep(0., .12, b)));
    c = mix(c, v, inside);
  }
  o = mix(o, c, in_);
}`;

const pictures = new Map();
const picture = (f) => {
  if (!pictures.has(f)) pictures.set(f, new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = `${DIR}${f}.webp`; }));
  return pictures.get(f);
};

let stage; // the one WebGL canvas, made when the first face needs it
function makeStage() {
  const cv = document.createElement('canvas');
  const gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(s)); return null; }
    gl.attachShader(prog, s);
  }
  gl.linkProgram(prog);
  gl.useProgram(prog);
  const N = 44; // squares per side: about one every 25 units, finer than any bend above
  const pts = [];
  const idx = [];
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) pts.push(i / N, j / N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * (N + 1) + i; idx.push(k, k + 1, k + N + 1, k + 1, k + N + 2, k + N + 1); }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pts), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
  const a = gl.getAttribLocation(prog, 'unit');
  gl.enableVertexAttribArray(a);
  gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const u = new Proxy({}, { get: (o, n) => (n in o ? o[n] : (o[n] = gl.getUniformLocation(prog, n))) });
  ['art', 'was', 'now', 'shut'].forEach((n, i) => gl.uniform1i(u[n], i));
  gl.uniform4fv(u.view, VIEW);
  gl.uniform4fv(u.face, AT.face);
  const st = { cv, gl, u, count: idx.length, tex: new Map(), lost: false };
  cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); st.lost = true; stage = undefined; for (const f of [...rigs.values()]) drop(f); setTimeout(() => scan(document.body), 1000); });
  return st;
}

/** A texture drawn from pictures: made once, and kept. */
async function texture(key, w, h, files, draw) {
  const { gl, tex } = stage;
  const mine = stage;
  if (!tex.has(key)) {
    tex.set(key, (async () => {
      const im = await Promise.all(files.map(picture));
      const cv = Object.assign(document.createElement('canvas'), { width: w, height: h });
      draw(cv.getContext('2d'), ...im);
      if (mine.lost) throw new Error('lost');
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      for (const s of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, s, gl.CLAMP_TO_EDGE);
      return t;
    })());
  }
  return tex.get(key);
}
const [LX, LY, LW, LH] = AT.layer;
const [FX, FY, FW, FH] = AT.face;
const bodyTex = (n) => texture(`body${n}`, 1024, 1024, ['body'], (c, b) => {
  c.drawImage(b, 0, 0, 1024, 1024);
  c.setTransform(1024 / LW, 0, 0, 1024 / LH, (-LX * 1024) / LW, (-LY * 1024) / LH);
  if (n) for (const [col, w, o, dash] of YARN) { c.strokeStyle = col; c.lineWidth = w; c.globalAlpha = o; c.setLineDash(dash); c.stroke(new Path2D(stripePath(n))); }
});
const headTex = () => texture('head', 1024, 1024, ['head'], (c, h) => c.drawImage(h, 0, 0, 1024, 1024));
const crownTex = () => texture('crown', 512, 512, ['crown'], (c, k) => c.drawImage(k, 0, 0, 512, 512));
const faceTex = (m) => texture(`face-${m}`, 416, 319, ['head', m], (c, h, f) => {
  const s = 1024 / LW;
  c.drawImage(h, (FX - LX) * s, (FY - LY) * s, FW * s, FH * s, 0, 0, 416, 319);
  c.drawImage(f, 0, 0, 416, 319);
});

// ------------------------------------------------------------------ one face
const rigs = new Map(); // box element -> what is alive in it
const line = []; // faces waiting to come alive
let serving = false;
const near = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { near.unobserve(e.target); line.push(e.target); } serve(); }, { rootMargin: '150px' });
const past = new WeakMap(); // box element -> the last rig there, so a new mood continues the old movement
const seen = new IntersectionObserver((es) => { for (const e of es) { const f = [...rigs.values()].find((x) => x.el === e.target); if (f) { f.visible = e.isIntersecting; if (f.visible) wake(); } } }, { rootMargin: '20px' });
const sized = new ResizeObserver((es) => { for (const e of es) { const f = [...rigs.values()].find((x) => x.el === e.target); if (f) { fit(f); wake(); } } });

function drop(f) {
  seen.unobserve(f.el);
  sized.unobserve(f.el);
  f.cv.remove();
  f.el.classList.remove('live');
  if (rigs.get(f.box) === f) rigs.delete(f.box);
}

function fit(f) {
  const w = f.el.clientWidth;
  const h = f.el.clientHeight;
  if (!w || !h) return;
  const v = f.el.querySelector('svg').viewBox.baseVal;
  const s = Math.min(w / v.width, h / v.height);
  const px = Math.min(Math.min(2, devicePixelRatio || 1) * s * VIEW[2], 1360);
  f.w = Math.round(px);
  f.h = Math.round((px * VIEW[3]) / VIEW[2]);
  if (f.cv.width !== f.w || f.cv.height !== f.h) { f.cv.width = f.w; f.cv.height = f.h; f.fresh = true; }
  Object.assign(f.cv.style, { left: `${(w - v.width * s) / 2 + (VIEW[0] - v.x) * s}px`, top: `${h - v.height * s + (VIEW[1] - v.y) * s}px`, width: `${VIEW[2] * s}px`, height: `${VIEW[3] * s}px` });
}

async function attach(el) {
  if (calm.matches || el.classList.contains('small')) return;
  if (el.clientWidth < MIN) { waiting.observe(el); return; }
  if (stage === undefined) stage = makeStage();
  if (!stage) return;
  const box = el.parentElement;
  const mood = el.dataset.mood;
  const old = past.get(box);
  const same = rigs.get(box);
  if (same) { if (same.el === el) return; drop(same); }
  const cv = document.createElement('canvas');
  cv.setAttribute('aria-hidden', 'true');
  const f = old || {
    head: new Springs(4, 330, 0.62), hair: new Springs(4, 105, 0.24), tip: new Springs(4, 52, 0.2), body: new Springs(4, 210, 0.7), bow: new Springs(4, 75, 0.2),
    look: new Springs(3, 70, 0.8), gaze: new Springs(2, 520, 0.85), t: rnd(0, 60), blink: -1, nextBlink: rnd(0.8, 2.4), glance: [0, 0], nextGlance: 3, blend: 1, act: null, from: mood, like: mood, mood, pokes: 0,
  };
  Object.assign(f, { el, box, cv, ctx: cv.getContext('2d'), visible: true, fresh: true, ready: false });
  past.set(box, f);
  rigs.set(box, f);
  const show = () => { el.append(cv); fit(f); f.ready = true; seen.observe(el); sized.observe(el); wake(); };
  if (old?.nowT) { show(); draw(f); } // the same picture goes on while the new one is on its way
  try {
    [f.bodyT, f.headT, f.shutT, f.crownT] = await Promise.all([bodyTex(+el.dataset.stripes || 0), headTex(), faceTex('blink'), +el.dataset.crown ? crownTex() : null]);
    const t = await faceTex(mood);
    if (rigs.get(box) !== f || f.el !== el) return;
    f.nowT ||= t;
    f.moodT ||= t;
    f.wasT ||= t;
    if (mood !== f.mood) turnTo(f, mood, t);
    // Somebody already looking at the still picture for a while gets a nod, not a disappearing act.
    else if (!old && performance.now() > 3000 && el.getBoundingClientRect().top < innerHeight) f.act = { track: ACT.bop, at: 0 };
    else if (!old) { f.act = { track: ACT.enter, at: 0 }; f.body.set([0, 1080, 0, 0]); f.bow.set([0, 1080, 0, 0]); f.glance = [-0.8, -0.1]; f.nextGlance = 0.5; f.nextBlink = 1.7; }
  } catch { drop(f); el.classList.add('still'); return; }
  if (!f.ready) show();
  if (mood === 'sleepy') faceTex('neutral').then((x) => { f.spareT = x; }, () => {});
}

/** A new expression: the eyes shut for a moment, and open different. */
function turnTo(f, mood, t) {
  f.wasT = f.nowT;
  f.from = f.like;
  f.like = mood;
  f.nowT = t;
  f.moodT = t;
  f.mood = mood;
  f.blend = 0;
  f.blink = 0;
  f.act = { track: ACT[mood], at: 0 };
  f.nod = 0;
}

const openEyes = (m) => { const s = SHUT[m] || 0; return [s & 1 ? 0 : 1, s & 2 ? 0 : 1]; };

let at = null; // where the pointer is, and when it last moved
function think(f, dt) {
  f.t += dt;
  const t = f.t;
  const pose = POSE[f.mood];
  const a = f.act && frame(f.act.track, (f.act.at += dt * 1000));
  if (!a) f.act = null;
  const v = (n) => (pose[n] || 0) + (a ? a[n] : 0);

  // where to look: at the pointer, and around the room when nothing has moved for a while
  const r = f.rect;
  let gx = 0;
  let gy = 0;
  if (at && performance.now() - at.t < 5000) {
    const dx = at.x - (r.x + r.width * 0.56);
    const dy = at.y - (r.y + r.height * 0.5);
    const d = Math.hypot(dx, dy) || 1;
    const k = Math.min(1, d / 170);
    gx = (dx / d) * k;
    gy = (dy / d) * k;
  } else {
    f.nextGlance -= dt;
    if (f.nextGlance < 0) { f.glance = Math.random() < 0.45 ? [0, 0] : [rnd(-0.9, 0.9), rnd(-0.5, 0.6)]; f.nextGlance = rnd(1.1, 3.6); if (Math.random() < 0.35 && f.blink < 0) f.blink = 0; }
    [gx, gy] = f.glance;
  }
  if (pose.gx) { gx = gx * 0.35 + pose.gx; gy = gy * 0.35 + pose.gy; }
  // The eyes get there first and the head follows.
  f.gaze.step([gx, gy], dt);
  f.look.step([gx, gy * 0.8 + v('p'), 0], dt);

  // Falling asleep, and catching it just in time.
  let nod = 0;
  if (f.like !== f.mood && f.mood !== 'sleepy') { f.like = f.mood; f.nowT = f.moodT; }
  if (f.mood === 'sleepy' && !f.act) {
    f.nod = (f.nod || 0) + dt;
    const n = f.nod % 7.4;
    // the eyes open with a start, and then they are too heavy again
    const like = n > 4.62 && n < 6 ? 'neutral' : 'sleepy';
    if (like !== f.like && f.spareT) { f.wasT = f.nowT; f.from = f.like; f.like = like; f.nowT = like === 'sleepy' ? f.moodT : f.spareT; f.blend = 0; f.blink = like === 'sleepy' ? 0 : 0.06; }
    nod = n < 4.6 ? (n / 4.6) ** 2.2 : n < 4.75 ? 1 - ((n - 4.6) / 0.15) * 1.5 : n < 5.3 ? -0.5 * (1 - (n - 4.75) / 0.55) : 0;
  }

  const br = Math.sin((t * TAU) / 4.3);
  const breath = br + 0.18 * Math.sin((t * TAU) / 2.15);
  const late = Math.sin((t * TAU) / 4.3 - 0.7);
  const lively = f.mood === 'happy' ? 1.5 : f.mood === 'worried' || f.mood === 'sleepy' ? 0.5 : 1;
  const sh = v('sh');
  const tremble = sh ? Math.sin(t * 71) * 8.5 * sh : 0;
  const rad = Math.PI / 180;
  const body = [0, v('by') - 5.5 * breath, v('br') * rad + 0.0045 * Math.sin(t * 0.47), 0.012 * breath];
  const head = [
    v('x') + f.look.v[0] * 7 + tremble + 2 * Math.sin(t * 0.61),
    v('y') + f.look.v[1] * 4 - 2.6 * late + nod * 42,
    (v('r') + f.look.v[0] * 2.4 + lively * (0.9 * Math.sin(t * 0.53) + 0.5 * Math.sin(t * 0.91 + 2)) + nod * 10 + tremble * 0.12) * rad,
    v('q'),
  ];
  f.head.step(head, dt);
  f.body.step(body, dt);
  const H = f.head.v;
  const B = f.body.v;
  // The hair chases the head. It also feels the shoulders move under it.
  const pull = [H[0], H[1] - f.body.d[1] * 0.035, H[2], H[3]];
  f.hair.step(pull, dt);
  f.tip.step(f.hair.v, dt);
  f.bow.step([B[0] + H[0] * 0.3, B[1], B[2] - B[1] * 0.0006 + H[0] * 0.0016, 0], dt);

  // eyelids
  f.nextBlink -= dt;
  if (f.nextBlink < 0 && f.blink < 0) { f.blink = 0; f.twice = Math.random() < 0.22; f.nextBlink = f.mood === 'shock' || f.mood === 'wow' ? rnd(3, 7) : rnd(1.8, 5.6); }
  let lid = 0;
  if (f.blink >= 0) {
    f.blink += dt;
    const b = f.blink;
    lid = b < 0.07 ? b / 0.07 : b < 0.115 ? 1 : 1 - (b - 0.115) / 0.13;
    if (b > 0.075 && f.blend < 1) f.blend = 1;
    if (lid <= 0) { lid = 0; f.blink = -1; if (f.twice) { f.twice = false; f.nextBlink = 0.05; } }
  }
  f.lid = clamp(Math.max(ease(clamp(lid, 0, 1)), v('lid')), 0, 1);
}

const soft = (v, m) => m * Math.tanh(v / m); // cloth and hair only give so far
function draw(f) {
  const { gl, u, cv, count } = stage;
  if (cv.width < f.w || cv.height < f.h) { cv.width = Math.max(cv.width, f.w); cv.height = Math.max(cv.height, f.h); }
  gl.viewport(0, cv.height - f.h, f.w, f.h);
  gl.enable(gl.SCISSOR_TEST);
  gl.scissor(0, cv.height - f.h, f.w, f.h);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.uniform1f(u.t, f.t);
  gl.uniform4fv(u.head, f.head.v);
  const H = f.head.v;
  const near = (s, m) => H.map((h, i) => h + soft(s.v[i] - h, m[i]));
  gl.uniform4fv(u.lag, near(f.hair, [22, 30, 0.1, 0.05]));
  gl.uniform4fv(u.tip, near(f.tip, [46, 58, 0.2, 0.07]));
  gl.uniform4fv(u.body, f.body.v);
  const by = soft(f.bow.v[1] - f.body.v[1], 26);
  gl.uniform4f(u.bow, soft(f.bow.v[0] - f.body.v[0], 18), by, soft((f.bow.v[2] - f.body.v[2]) * 3, 0.12) - by * 0.005, 0);
  gl.uniform3fv(u.turn, f.look.v);
  gl.uniform1f(u.blend, f.blend);
  gl.uniform2f(u.gaze, f.gaze.v[0] * 10, f.gaze.v[1] * 6);
  gl.uniform2f(u.lid, f.lid, f.lid);
  gl.uniform2fv(u.open0, openEyes(f.from));
  gl.uniform2fv(u.open1, openEyes(f.like));
  const bind = (i, t) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); };
  bind(1, f.wasT);
  bind(2, f.nowT);
  bind(3, f.shutT);
  for (const [layer, t] of [[0, f.bodyT], [1, f.headT], [2, f.crownT]]) {
    if (!t) continue;
    bind(0, t);
    gl.uniform4fv(u.box, layer === 2 ? AT.crown : AT.layer);
    gl.uniform1f(u.layer, layer);
    gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
  }
  f.ctx.globalCompositeOperation = 'copy';
  f.ctx.drawImage(cv, 0, 0, f.w, f.h, 0, 0, f.w, f.h);
  if (f.fresh) { f.fresh = false; f.el.classList.add('live'); }
}

// ------------------------------------------------------------------ the clock
let running = 0;
let last = 0;
let half = false;
export const cost = { frames: 0, ms: 0 };
function tick(now) {
  running = 0;
  const show = [...rigs.values()].filter((f) => f.ready && f.visible && f.el.isConnected);
  if (!show.length || document.hidden || calm.matches || !stage) { last = 0; return; }
  running = requestAnimationFrame(tick);
  // Breathing needs 30 pictures a second; jumping gets all of them.
  const busy = show.some((f) => f.act || f.blink >= 0 || f.fresh);
  half = !half;
  if (!busy && half && now - last < 24) return;
  const dt = Math.min(0.05, last ? (now - last) / 1000 : 1 / 60);
  last = now;
  const t0 = performance.now();
  for (const f of show) step(f, dt);
  cost.frames++;
  cost.ms += performance.now() - t0;
}
function step(f, dt) {
  f.rect = f.el.getBoundingClientRect();
  const n = Math.max(1, Math.ceil(dt / 0.009));
  for (let i = 0; i < n; i++) think(f, dt / n);
  draw(f);
}
function wake() { if (!running) { last = 0; running = requestAnimationFrame(tick); } }
document.addEventListener('visibilitychange', wake);

/** For the tests and for stills: one face, moved by hand. */
export const puppet = (box) => { const f = rigs.get(box); return f && { f, step: (ms) => { f.ready = false; step(f, ms / 1000); }, act: (n) => { f.act = { track: ACT[n], at: 0 }; } }; };

const follow = (e) => { at = { x: e.clientX, y: e.clientY, t: performance.now() }; };
addEventListener('pointermove', follow, { passive: true });
addEventListener('pointerdown', follow, { passive: true });

// The pages write a new face into the same box whenever the mood changes.
function scan(root) {
  if (root.matches?.('.face')) meet(root);
  root.querySelectorAll?.('.face').forEach(meet);
}
// Coming alive costs a slow phone something, so it waits until the page is there, goes one face at a time, and a face
// further down starts when somebody scrolls near it. A face that is already alive changes its mood at once.
function meet(el) {
  if (past.get(el.parentElement)?.nowT) attach(el);
  else if (!el.classList.contains('small')) near.observe(el);
}
const pause = () => new Promise((r) => { if (window.requestIdleCallback) requestIdleCallback(r, { timeout: 400 }); else setTimeout(r, 40); });
async function serve() {
  if (serving || document.readyState !== 'complete') return;
  serving = true;
  while (line.length) {
    await pause();
    const el = line.shift();
    if (el.isConnected) await attach(el);
  }
  serving = false;
}
addEventListener('load', () => setTimeout(serve, 0));
new MutationObserver((list) => {
  for (const f of [...rigs.values()]) if (!f.el.isConnected) { drop(f); }
  for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1) scan(n);
}).observe(document.documentElement, { childList: true, subtree: true });
// A face in a closed dialog has no size yet: look again when it gets one.
const waiting = new ResizeObserver((es) => { for (const e of es) if (e.contentRect.width >= MIN) { waiting.unobserve(e.target); attach(e.target); } });
setCalm();
calm.addEventListener('change', setCalm);

// Poke Tabiya and Tabiya answers.
export const QUIPS = ['Careful. The hairpin is original.', 'That tickles. Stop it.', 'Touch move! Now you have to play me.', 'Yes, the scarf is wool. No, you can\'t have it.', 'Stop that. I\'m calculating.', 'Poke a bishop. They love attention.', 'One square forward. That\'s all I ask.', 'Lean on this table again and I\'m blaming you.', 'You know there is a whole board next to me?', 'I was a pawn once. Look at me now.'];
let poked = Math.floor(Math.random() * QUIPS.length);
let bubble = null;
addEventListener('click', (e) => {
  const el = e.target.closest?.('.face');
  if (!el || el.closest('a, button') || el.clientWidth < MIN) return;
  const q = QUIPS[poked++ % QUIPS.length];
  const f = rigs.get(el.parentElement);
  if (f) {
    const r = el.getBoundingClientRect();
    const low = e.clientY > r.y + r.height * 0.32;
    f.act = { track: low ? pick([ACT.flinch, ACT.shake]) : ACT.bop, at: 0 };
    // pushed from the left, it leans to the right
    if (low && e.clientX < r.x + r.width / 2) f.act.track = f.act.track.map(([t, k]) => [t, { ...k, x: -(k.x || 0), r: -(k.r || 0) }]);
    wake();
  }
  bubble?.remove();
  const b = document.createElement('div');
  bubble = b;
  b.className = 'quip';
  b.setAttribute('role', 'status');
  b.textContent = q;
  document.body.append(b);
  const r = el.getBoundingClientRect();
  b.style.left = `${Math.max(8, Math.min(innerWidth - b.offsetWidth - 8, r.left + r.width / 2 - b.offsetWidth / 2))}px`;
  b.style.top = `${Math.max(8, r.top - b.offsetHeight - 8)}px`;
  say(`<p>${q}</p>`, { fresh: true });
  setTimeout(() => b.remove(), 2600);
});
