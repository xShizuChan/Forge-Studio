// Forge Studio: living pictures. One still picture that moves and loops: the camera drifts, the character breathes, wind goes through the hair, and
// petals, leaves, snow or rain fall. No model draws anything: a shader moves the picture's own pixels. "A living picture…" in the Vary menus.
// A module after app.js, emote.js and film.js; the helpers at the top touch no DOM (test.mjs).
import { makeClip } from './film.js';
import { fitEven } from './lapse.js';

const TAU = Math.PI * 2, LOOP = 8; // seconds; everything that moves does so a whole number of times in them, so the end meets the start
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

// ---------- which way the wind blows: a small map of the picture, 0 to 1 per pixel ----------
// How far each pixel of a shape (1 / 0 per pixel) is from its outline, in pixels.
export function depth(on, w, h) {
  const d = new Float32Array(w * h), at = (x, y) => x < 0 || y < 0 || x >= w || y >= h ? 1e3 : d[y * w + x]; // the picture's own border is no outline
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) d[i] = on[i] ? Math.min(at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + 1.41, at(x + 1, y - 1) + 1.41) : 0;
  for (let y = h - 1, i = w * h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--, i--) if (on[i]) d[i] = Math.min(d[i], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + 1.41, at(x - 1, y + 1) + 1.41);
  return d;
}
const lin = v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4, root = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
// A color as the eye sees it: [lightness (counted less than half, so a shadow is still the same color), green to red, blue to yellow]
export function seen(r, g, b) {
  r = lin(r); g = lin(g); b = lin(b);
  const x = root((r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047), y = root(r * 0.2126 + g * 0.7152 + b * 0.0722), z = root((r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883);
  return [(116 * y - 16) * 0.45, 500 * (x - y), 200 * (y - z)];
}
// The character's hair, by its color: the commonest one at the rim of the head, or the next one when that is a hat or the clothes. px: RGBA of a small
// copy (256 pixels at most), the background see-through. → { hair: 1 / 0 per pixel, head: [x, y, radius] }, or null when no color there is hair alone.
export function hairOf(px, w, h) {
  const N = w * h, on = new Uint8Array(N), lab = new Float32Array(N * 3); let all = 0, top = h, low = 0;
  for (let i = 0; i < N; i++) if (px[i * 4 + 3] > 140) { on[i] = 1; all++; const y = i / w | 0; top = Math.min(top, y); low = y; lab.set(seen(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]), i * 3); }
  const tall = low - top + 1, d = depth(on, w, h), rim = [], bins = new Map();
  for (let i = 0; i < N; i++) if (on[i] && d[i] > 1.2 && d[i] < Math.max(4, tall * 0.035) && (i / w | 0) < top + tall * 0.2) rim.push(i);
  for (const i of rim) { const k = [0, 1, 2].map(n => Math.round(lab[i * 3 + n] / 9)).join(); bins.set(k, (bins.get(k) || 0) + 1); }
  const off = (i, c) => Math.hypot(lab[i * 3] - c[0], lab[i * 3 + 1] - c[1], lab[i * 3 + 2] - c[2]);
  for (const [k, many] of [...bins].sort((a, b) => b[1] - a[1]).slice(0, 3)) {
    if (rim.length < 12 || many < rim.length * 0.1) break;
    let c = k.split(',').map(v => v * 9), share = 0; const hair = new Uint8Array(N), done = new Uint8Array(N), todo = [];
    for (let n = 0; n < 4; n++) { const near = rim.filter(i => off(i, c) < 12); if (near.length) c = [0, 1, 2].map(k => near.reduce((s, i) => s + lab[i * 3 + k], 0) / near.length); }
    const cc = Math.hypot(c[1], c[2]);
    for (let i = 0; i < N; i++) { // the same color, in light or in shadow: the same hue, or as gray
      if (!on[i]) continue; const a = lab[i * 3 + 1], b = lab[i * 3 + 2], pc = Math.hypot(a, b), l = Math.abs(lab[i * 3] - c[0]);
      if (Math.min(cc, pc) < 12 ? Math.hypot(a - c[1], b - c[2]) < 9 + 0.25 * cc && l < 16 : (a * c[1] + b * c[2]) / (cc * pc) > 0.9 && l < 22) hair[i] = 1;
    }
    for (let s = 0; s < N; s++) { // specks go; what does not start at the head is something else in that color
      if (!hair[s] || done[s]) continue; const part = []; let first = h; todo.push(s); done[s] = 1;
      while (todo.length) { const i = todo.pop(), x = i % w; part.push(i); first = Math.min(first, i / w | 0); for (const j of [x && i - 1, x < w - 1 && i + 1, i - w, i + w]) if (j > 0 && j < N && hair[j] && !done[j]) { done[j] = 1; todo.push(j); } }
      if (part.length < all * 0.006 || first > top + tall * 0.45) for (const i of part) hair[i] = 0; else share += part.length / all;
    }
    if (share < 0.08) continue;
    // Hair never fills the chest right under the chin; clothes in the same color do.
    const head = headOf(hair, w, h), [x0, y0, r] = head; let see = 0, filled = 0;
    for (let y = Math.round(y0 + 1.2 * r); y < Math.min(h, y0 + 2.2 * r); y++) for (let x = Math.max(0, Math.round(x0 - 0.35 * r)); x <= Math.min(w - 1, x0 + 0.35 * r); x++) if (on[y * w + x]) { see++; filled += hair[y * w + x]; }
    if (filled <= see * 0.5) return { hair, head };
  }
  return null;
}
// The head as a circle: how wide the hair is at a few places just under its top says how big. Ears, bows and tails at the sides: never more than half the hair's height.
function headOf(hair, w, h) {
  const middle = l => l.sort((a, b) => a - b)[l.length >> 1], ys = [], xs = []; for (let i = 0; i < hair.length; i++) if (hair[i]) ys.push(i / w | 0);
  const top = ys[0], tall = ys.at(-1) - top + 1; for (let i = 0; i < hair.length; i++) if (hair[i] && (i / w | 0) < top + tall * 0.3) xs.push(i % w);
  const wide = y => { let a = w, b = 0; for (let x = 0; x < w; x++) if (hair[y * w + x]) { a = Math.min(a, x); b = x; } return (b - a) / 2; };
  const r = clamp(middle([5, 7, 9, 11, 14].map(n => { const k = Math.max(2, Math.round(tall * n / 100)), v = wide(Math.min(h - 1, top + k)); return (v * v + k * k) / (2 * k); })), tall * 0.18, tall * 0.5);
  return [middle(xs), top + r, r];
}
// How strong the wind is per pixel, 0 to 255, or null without hair: on the head it stays, the farther it hangs beyond it the more it moves, and in the
// middle of the body a little less.
export function windOf(px, w, h) {
  const f = hairOf(px, w, h); if (!f) return null;
  const { hair, head: [x, y, r] } = f, d = depth(hair.map((v, i) => px[i * 4 + 3] > 140 ? 1 : 0), w, h);
  return hair.map((v, i) => v && 255 * clamp((Math.hypot(i % w - x, (i / w | 0) - y) / r - 0.85) / 0.95) * (1 - 0.35 * clamp(d[i] / (r * 0.8))));
}

// Gives every see-through pixel (RGBA, in place) the color of the nearest solid one.
export function patch(px, w, h) {
  const d = new Float32Array(w * h).fill(1e6), from = new Int32Array(w * h); for (let i = 0; i < from.length; i++) if (px[i * 4 + 3] > 250) { d[i] = 0; from[i] = i; }
  const near = (i, x, y, far) => { if (x < 0 || y < 0 || x >= w || y >= h) return; const j = y * w + x; if (d[j] + far < d[i]) { d[i] = d[j] + far; from[i] = from[j]; } };
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) { near(i, x - 1, y, 1); near(i, x, y - 1, 1); near(i, x - 1, y - 1, 1.41); near(i, x + 1, y - 1, 1.41); }
  for (let y = h - 1, i = w * h - 1; y >= 0; y--) for (let x = w - 1; x >= 0; x--, i--) { near(i, x + 1, y, 1); near(i, x, y + 1, 1); near(i, x + 1, y + 1, 1.41); near(i, x - 1, y + 1, 1.41); }
  for (let i = 0; i < from.length; i++) if (d[i]) { for (let k = 0; k < 3; k++) px[i * 4 + k] = px[from[i] * 4 + k]; px[i * 4 + 3] = 255; }
}

// ---------- what falls ----------
export const FX = { none: 'Nothing', petals: 'Cherry petals', leaves: 'Autumn leaves', snow: 'Snow', rain: 'Rain', fireflies: 'Fireflies', dust: 'Dust in the light' };
const WORDS = [['snow', /\bsnow|winter|blizzard/i], ['rain', /\brain(?!bow)|umbrella|thunderstorm/i], ['petals', /cherry (blossom|tree)|sakura|petals?\b/i], ['leaves', /autumn|maple|fall(en|ing) leaves/i], ['fireflies', /firefl|(forest|field|garden|meadow|lake|village)\b.*\bnight|\bnight\b.*(forest|field|garden|meadow|lake|village)/i]];
// What to start with, by the picture's prompt.
export const fxFor = prompt => (WORDS.find(([, w]) => w.test(prompt || '')) || ['dust'])[0];
function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let x = Math.imul(a ^ a >>> 15, 1 | a); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; }; }
const MANY = { none: 0, petals: 95, leaves: 48, snow: 230, rain: 330, fireflies: 60, dust: 90 };
// The pieces, the far ones first. z: 0 far to 1 near; the others: where it starts, how it turns and sways. Always the same ones, so the clip is what the preview showed.
export function bits(kind, amount) {
  const r = rng(7), out = []; for (let i = Math.round(MANY[kind] * amount * 2); i > 0; i--) { const z = r() ** 1.5; out.push({ z, x: r(), y: r(), n: 1 + (z > .5) + (z > .82), m: r() < .5 ? 0 : 1, ph: r(), k: 1 + (r() < .5), turn: (r() < .5 ? -1 : 1) * (1 + (r() < .4)), fl: 2 + Math.floor(r() * 3), hue: r(), a: r() }); }
  return out.sort((p, q) => p.z - q.z);
}
const frac = v => v - Math.floor(v), wave = v => Math.sin(TAU * v);
// Where piece b is at t (0 to 1: once through the loop) in a picture of W × H → { x, y, s: size (rain: length), turn, flat: how much of its side it shows, a: how solid }
export function spot(b, kind, t, W, H) {
  const u = Math.min(W, H) / 880, near = b.z > .86, pad = 90 * u;
  if (kind === 'rain') { const s = (34 + 120 * b.z) * u, y = frac(b.y + (7 + Math.round(b.z * 9)) * t) * (H + s * 2) - s; return { x: frac(b.x + b.ph) * W * 1.2 - W * .1 - y * .1, y, s, a: .1 + .26 * b.z }; }
  if (kind === 'fireflies') return { x: (b.x + .05 * wave(b.k * t + b.ph) + .02 * wave(3 * t + b.a)) * W, y: (.25 + .75 * b.y + .05 * wave(b.k * t + b.ph * 2 + .25)) * H, s: (26 + 70 * b.z) * u, a: .95 * Math.max(0, wave(b.fl * t + b.a)) ** 1.6 };
  if (kind === 'dust') return { x: (b.x + .045 * wave(t + b.ph) + .012 * wave(2 * t + b.a)) * W, y: (b.y + .05 * wave(t + b.a) + .01 * wave(3 * t + b.ph)) * H, s: (near ? 34 + 60 * (b.z - .86) * 7 : 4 + 13 * b.z) * u, a: (near ? .13 : .35 + .4 * b.z) * (.6 + .4 * wave(b.k * t + b.a)) };
  const s = { petals: 13 + 26 * b.z + (near ? 34 : 0), leaves: 20 + 40 * b.z + (near ? 50 : 0), snow: 5 + 15 * b.z + (near ? 24 : 0) }[kind] * u * (kind === 'snow' ? 1.5 : 1.6);
  return { x: frac(b.x - (kind === 'snow' ? 0 : Math.floor((b.n + b.m) / 2)) * t + .035 * wave(b.k * t + b.ph)) * (W + 2 * pad) - pad, y: frac(b.y + b.n * t) * (H + 2 * pad) - pad, s,
    turn: TAU * (b.turn * t + b.ph), flat: .28 + .72 * Math.abs(Math.cos(Math.PI * (b.fl * t + b.a))), a: near ? .62 : .55 + .45 * Math.min(1, b.z * 1.6) };
}

if (globalThis.document) setup();

function setup() {
  const dlg = $('#lvDlg'), cv = $('#lvPic'), ink = $('#lvInk'), say = $('#lvSay'), go = $('#lvGo'), E = () => window.Edit, g = cv.getContext('2d'), SLIDES = ['sway', 'wind', 'breathe', 'glow', 'amount'];
  const BEST = 'birefnet-general', made = new Map(); // the last four pictures and what was set for them: file → { h, pic, W, H, sw, sh, cut, bg, wind, S, … }
  let lv = null, st = null, raf = 0, job = null, brush = '', last = null, finger = 0; // st: the drawing program; job: the clip being made (an AbortController); brush: '' | 'paint' | 'erase'
  const canvas = (w, h, pic) => E().canvas(w, h, pic), ctx = c => c.getContext('2d', { willReadFrequently: true });

  // ---------- drawing: the picture through a shader, what falls on top ----------
  const VS = `#version 300 es
in vec2 p; out vec2 v; void main() { v = vec2(p.x, 1. - p.y); gl_Position = vec4(p * 2. - 1., 0., 1.); }`;
  // uSrc: the picture, uBg: without the character, uCut: its outline (alpha), uBack: what falls behind it, uMap: r how far inside the character, g the wind there, b the wind in the background
  const FS = `#version 300 es
precision highp float; in vec2 v; out vec4 o;
uniform sampler2D uSrc, uBg, uCut, uBack, uMap; uniform float t, sway, wind, breathe, glow, asp, top, tall;
const float TAU = 6.28318530718;
vec2 cam() { return vec2(sin(TAU * t), .42 * sin(TAU * t + 1.3)) * sway; }
vec2 blow(vec2 q, float w) { return w * wind * vec2(.75 * sin(TAU * t * 2. - q.y * 7. + q.x * 3.) + .4 * sin(TAU * t * 3. - q.y * 15.), .45 * sin(TAU * t * 2. - q.x * 10. + 1.)); }
// Where a point of the character comes from: turned a little with the camera (the middle more than the edge), breathing, hair in the wind
vec2 from(vec2 q) {
  vec3 m = texture(uMap, q).rgb; float up = 1. - smoothstep(top + tall * .34, top + tall * .8, q.y);
  return -cam() * .34 * m.r + vec2(0., breathe * up * (.5 + .5 * sin(TAU * t * 2.))) + blow(q, m.g);
}
void main() {
  vec2 k = vec2(1., asp), u = (v - .5) / (1.012 + 2.3 * sway) + .5;
  float far = mix(1., .22, smoothstep(.45, 1., u.y)); // the ground comes toward us: it moves less
  vec2 b = u + cam() * far * k; b += blow(b, texture(uMap, b).b) * k;
  vec3 col = texture(uBg, b).rgb; vec4 pt = texture(uBack, v); col = mix(col, pt.rgb, pt.a);
  vec2 q = u; for (int i = 0; i < 4; i++) q = u + from(q) * k;
  float al = smoothstep(.12, .88, texture(uCut, q).a); col = mix(col, texture(uSrc, q).rgb, al);
  vec3 s = textureLod(uSrc, mix(b, q, al), 4.5).rgb; float l = max(0., max(s.r, max(s.g, s.b)) - .5);
  o = vec4(col + (1. - col) * s * l * glow * (.55 + .45 * sin(TAU * t * 2. + v.x * 5. + v.y * 3.)), 1.);
}`;
  function stage() { // made once, and again when the graphics driver took it away
    if (st && !st.gl.isContextLost()) return st;
    const c = document.createElement('canvas'), gl = c.getContext('webgl2', { premultipliedAlpha: false, preserveDrawingBuffer: true }); if (!gl) throw new Error('This browser can’t show it: it needs WebGL 2 (hardware acceleration in the browser’s settings)');
    const pr = gl.createProgram(), sh = (k, s) => { const x = gl.createShader(k); gl.shaderSource(x, s); gl.compileShader(x); gl.attachShader(pr, x); };
    sh(gl.VERTEX_SHADER, VS); sh(gl.FRAGMENT_SHADER, FS); gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error('The graphics driver could not start it'); gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW); const p = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    const U = {}, u = (n, v) => gl.uniform1f(U[n] ??= gl.getUniformLocation(pr, n), v), T = ['uSrc', 'uBg', 'uCut', 'uBack', 'uMap'].map((n, i) => { gl.uniform1i(gl.getUniformLocation(pr, n), i); return gl.createTexture(); });
    const put = (i, pic, mip) => {
      gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, T[i]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pic); if (mip) gl.generateMipmap(gl.TEXTURE_2D);
      for (const s of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, s, gl.MIRRORED_REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    };
    return st = { gl, c, u, put, back: document.createElement('canvas') };
  }
  const stamps = {};
  const stamp = (key, blur, paint) => stamps[key + blur] ||= (() => { const c = canvas(160, 160), x = ctx(c); x.translate(80, 80); if (blur) x.filter = `blur(${blur}px)`; paint(x); return c; })();
  const petal = (a, b) => x => { const f = x.createLinearGradient(0, -44, 0, 44); f.addColorStop(0, a); f.addColorStop(1, b); x.fillStyle = f; x.beginPath(); x.moveTo(0, 46); x.bezierCurveTo(-42, 14, -30, -40, -7, -44); x.lineTo(0, -34); x.lineTo(7, -44); x.bezierCurveTo(30, -40, 42, 14, 0, 46); x.fill(); };
  const leaf = (a, b) => x => { const f = x.createRadialGradient(0, 14, 4, 0, 0, 52); f.addColorStop(0, b); f.addColorStop(1, a); x.fillStyle = f; x.beginPath();
    [[0, -50], [9, -24], [30, -36], [24, -14], [50, -6], [28, 6], [34, 24], [10, 16], [2, 24], [2, 48], [-2, 48], [-2, 24], [-10, 16], [-34, 24], [-28, 6], [-50, -6], [-24, -14], [-30, -36], [-9, -24]].forEach(([p, q]) => x.lineTo(p, q)); x.fill(); };
  const dot = (c, soft) => x => { const f = x.createRadialGradient(0, 0, 0, 0, 0, 60); f.addColorStop(0, c); f.addColorStop(soft, c); f.addColorStop(1, c.replace(/[\d.]+\)$/, '0)')); x.fillStyle = f; x.fillRect(-80, -80, 160, 160); };
  function drawBits(c, a, t, front) { // the nearer ones in front of the character, the others behind
    const kind = a.S.fx, u = Math.min(a.W, a.H) / 880;
    for (const b of a.list) {
      if (b.z > .55 !== front) continue; const p = spot(b, kind, t, a.W, a.H), blur = b.z > .86 ? 7 : b.z < .2 ? 3 : 0;
      if (kind === 'rain') { c.strokeStyle = `rgba(205,225,255,${p.a})`; c.lineWidth = (.8 + 1.5 * b.z) * u; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x - p.s * .1, p.y + p.s); c.stroke(); continue; }
      const light = kind === 'fireflies' || kind === 'dust', pic = kind === 'fireflies' ? stamp('fly', 0, x => { dot('rgba(255,214,110,.28)', 0)(x); x.scale(.24, .24); dot('rgba(255,250,214,1)', .35)(x); })
        : kind === 'dust' ? stamp('dust', 0, dot('rgba(255,244,222,1)', .25)) : kind === 'snow' ? stamp('snow', b.z > .86 ? 5 : 0, dot('rgba(255,255,255,1)', b.z > .86 ? .1 : .3))
        : kind === 'petals' ? b.hue < .5 ? stamp('p1', blur, petal('#ffe3ee', '#ff9fc2')) : stamp('p2', blur, petal('#ffd0e2', '#f97fae')) : b.hue < .6 ? stamp('l1', blur, leaf('#d8321f', '#f4703a')) : stamp('l2', blur, leaf('#e58a1d', '#f7c04a'));
      c.save(); c.globalAlpha = clamp(p.a); if (light && front) c.globalCompositeOperation = 'lighter'; c.translate(p.x, p.y); if (p.turn !== undefined && kind !== 'snow') { c.rotate(p.turn); c.scale(1, p.flat); }
      c.drawImage(pic, -p.s / 2, -p.s / 2, p.s, p.s); c.restore();
    }
  }
  function frame(t) { // t: 0 to 1, once through the loop
    if (st?.gl.isContextLost()) use(lv);
    const a = lv, s = stage(), x = ctx(s.back), S = a.S; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, s.back.width, s.back.height); x.scale(.5, .5); drawBits(x, a, t, false); s.put(3, s.back);
    s.u('t', t); s.u('sway', S.sway * .0003); s.u('wind', S.wind * .00018); s.u('breathe', a.cut ? S.breathe * .000055 : 0); s.u('glow', S.glow * .03);
    s.gl.drawArrays(s.gl.TRIANGLE_STRIP, 0, 4); g.drawImage(s.c, 0, 0); drawBits(g, a, t, true);
  }
  const loop = now => { raf = 0; if (!dlg.open || !lv || job || brush) return; frame(now / 1000 / LOOP % 1); raf = requestAnimationFrame(loop); };
  const alive = () => { if (!raf) raf = requestAnimationFrame(loop); };

  // ---------- what the picture is made of ----------
  // The picture without the character: into the hole go the colors nearest to it, softly.
  function behind(a, cut) {
    const { pic, W, H, sw, sh } = a, c = canvas(W, H, pic), x = ctx(c); x.globalCompositeOperation = 'destination-out';
    for (const r of [W / 200, W / 90]) for (let i = 0; i < 12; i++) x.drawImage(cut, r * Math.cos(TAU * i / 12), r * Math.sin(TAU * i / 12)); // a little wider than the outline: no rim of its color stays
    const n = canvas(sw, sh, c), y = ctx(n), d = y.getImageData(0, 0, sw, sh); patch(d.data, sw, sh); y.putImageData(d, 0, 0);
    x.globalCompositeOperation = 'destination-over'; for (const f of [`blur(${W / 160}px)`, 'none']) { x.filter = f; x.drawImage(n, 0, 0, W, H); } // the sharp one below it: the soft one is see-through at the picture's border
    return c;
  }
  function bake(a) { // the wind (what Studio found and what was painted), a little wider and soft, for the character and for the background each
    const { sw, sh } = a, soft = canvas(sw, sh), x = ctx(soft); x.fillRect(0, 0, sw, sh); x.globalCompositeOperation = 'lighten'; x.filter = `blur(${sw / 75}px)`;
    for (let i = 0; i < 9; i++) { const r = i && sw / 85; x.drawImage(a.wind, r * Math.cos(TAU * i / 8), r * Math.sin(TAU * i / 8)); }
    const m = canvas(sw, sh), y = ctx(m), d = y.createImageData(sw, sh), w = x.getImageData(0, 0, sw, sh).data;
    for (let i = 0; i < sw * sh; i++) { const own = a.cut && a.near[i]; d.data[i * 4] = a.cut ? a.inside[i] : 0; d.data[i * 4 + 1] = own ? w[i * 4] : 0; d.data[i * 4 + 2] = own ? 0 : w[i * 4]; d.data[i * 4 + 3] = 255; }
    y.putImageData(d, 0, 0); a.map = m; if (lv === a) stage().put(4, m);
  }
  function use(a) { // a on the canvas and in the graphics card
    const s = stage(); lv = a; for (const c of [cv, s.c]) if (c.width !== a.W || c.height !== a.H) { c.width = a.W; c.height = a.H; } s.back.width = a.W >> 1; s.back.height = a.H >> 1; s.gl.viewport(0, 0, a.W, a.H);
    s.put(0, a.pic, true); s.put(1, a.bg || a.pic); s.put(2, a.cut || canvas(2, 2)); if (a.map) s.put(4, a.map); else bake(a);
    s.u('asp', a.W / a.H); s.u('top', a.box?.[0] ?? 0); s.u('tall', a.box?.[1] ?? 1); a.list = bits(a.S.fx, a.S.amount / 100);
  }
  // The character's outline (its own for a see-through picture, else from the background remover: the one chosen in Studio, or the quick one for anime),
  // what is behind it, and its hair.
  async function find(a, model = store.get('cutModel') ? cutModel() : 'isnet-anime') {
    a.busy = 'Finding the character…'; draw(); const slow = setTimeout(() => { a.busy += ' This takes longer the first time: the background remover loads its model, or downloads it.'; draw(); }, 12e3);
    try {
      let cut = a.own; if (!cut) cut = canvas(a.W, a.H, await E().load((await api('/studio/rembg-any', { method: 'POST', body: { image: a.pic.toDataURL('image/png'), model } })).image)); a.model = a.own ? '' : model;
      const { sw, sh } = a, px = E().pixels(canvas(sw, sh, cut)), on = new Uint8Array(sw * sh), off = new Uint8Array(sw * sh); let n = 0, top = sh, low = 0;
      for (let i = 0; i < on.length; i++) { on[i] = px[i * 4 + 3] > 140 ? 1 : 0; off[i] = 1 - on[i]; if (on[i]) { n++; top = Math.min(top, i / sw | 0); low = i / sw | 0; } }
      if (n < on.length * .02 || n > on.length * .97) { a.note = 'No character found, so the picture moves as a whole. With Paint the wind you can still make grass, trees or a flag move.'; return; }
      const dep = depth(on, sw, sh), max = dep.reduce((m, v) => Math.max(m, v), 1), rest = depth(off, sw, sh), w = windOf(px, sw, sh);
      a.bg = behind(a, cut); a.near = rest.map(v => v < sw / 50 ? 1 : 0); a.inside = dep.map(v => 255 * Math.sqrt(v / max)); a.box = [top / sh, (low - top) / sh]; a.cut = cut;
      if (w) { const y = ctx(a.wind), f = y.createImageData(sw, sh); for (let i = 0; i < w.length; i++) { f.data[i * 4] = f.data[i * 4 + 1] = f.data[i * 4 + 2] = w[i]; f.data[i * 4 + 3] = 255; } if (a.painted) { for (const p of a.past || []) if (!p[1]) p[0] = f; } else { y.putImageData(f, 0, 0); a.past = []; } }
      a.note = w || a.painted ? '' : 'Studio can’t tell the hair from the rest here. Press Paint the wind and drag over what should move.'; a.map = null; if (lv === a && stage()) use(a);
    } catch (e) {
      a.note = /no background remover/i.test(e.message) ? 'Only the camera and what falls move: this Forge has no background remover, so Studio can’t find the character. The Cutout tab can install it.' : `The character stays part of the background: ${explain(e).title}`;
    } finally { clearTimeout(slow); a.busy = ''; draw(); }
  }

  // ---------- the window ----------
  function draw() {
    const a = lv; if (!a) return; const S = a.S, painting = !!brush;
    for (const b of $$('#lvFx button')) { const y = b.dataset.v === S.fx; b.classList.toggle('on', y); b.setAttribute('aria-pressed', y); }
    for (const k of SLIDES) $(`#lv_${k}`).value = S[k];
    $('#lvAmountRow').hidden = S.fx === 'none'; $('#lvBreatheRow').hidden = !a.cut; $('#lvMove').disabled = $('#lvAir').disabled = !!job; $('#lvBrushRow').hidden = !painting; $('#lvPaint').hidden = painting; $('#lvUndo').disabled = !a.past?.length; ink.hidden = !painting;
    for (const b of $$('#lvBrushRow [data-b]')) { b.classList.toggle('on', b.dataset.b === brush); b.setAttribute('aria-pressed', b.dataset.b === brush); }
    $('#lvAgain').hidden = !a.model || a.model === BEST || painting; $('#lvAgain').disabled = !!job || !!a.busy;
    go.textContent = job ? 'Stop' : 'Save the clip'; go.disabled = !job && !!a.busy;
    if (!job) say.textContent = painting ? 'Drag over what the wind should move: hair, a skirt, a ribbon, grass, a flag.' : a.busy || a.end || a.note || '';
  }
  async function open(h) {
    if (!canRedo(h)) return;
    try {
      if (lv?.h.file !== h.file) {
        let a = made.get(h.file);
        if (!a) {
          const p = await E().load(stillUrl(h)), [W, H] = fitEven(p.naturalWidth, p.naturalHeight, 1920); if (Math.min(W, H) < 64) return toast('This picture is too small or too narrow to make it move.', 'bad'); const pic = canvas(W, H), x = ctx(pic), k = 256 / Math.max(W, H), own = canvas(W, H, p); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.drawImage(own, 0, 0);
          a = { h, pic, W, H, sw: Math.round(W * k), sh: Math.round(H * k), S: { fx: fxFor(h.prompt), sway: 55, wind: 60, breathe: 50, glow: 25, amount: 50 } };
          const px = E().pixels(canvas(a.sw, a.sh, own)); let see = 0; for (let i = 3; i < px.length; i += 4) if (px[i] < 100) see++; if (see > px.length / 400) a.own = own; // see-through: its own outline
          a.wind = canvas(a.sw, a.sh); ctx(a.wind).fillRect(0, 0, a.sw, a.sh);
        }
        if (dlg.open) return; made.delete(h.file); made.set(h.file, a); for (const [k, v] of made) if (made.size > 4 && v !== a && !v.busy) made.delete(k);
        use(a); if (!a.cut && !a.busy) find(a);
      } else use(lv);
    } catch (e) { return toast(e.message, 'bad'); }
    lv.end = ''; brush = ''; draw(); dlg.showModal(); alive();
  }
  $('#lvFx').innerHTML = Object.entries(FX).map(([k, n]) => `<button class="chip" type="button" data-v="${k}">${n}</button>`).join('');
  $('#lvFx').onclick = e => { const v = e.target.closest('button')?.dataset.v; if (!v) return; lv.S.fx = v; lv.list = bits(v, lv.S.amount / 100); draw(); };
  for (const k of SLIDES) $(`#lv_${k}`).oninput = e => { lv.S[k] = +e.target.value; if (k === 'amount') lv.list = bits(lv.S.fx, lv.S.amount / 100); };

  $('#lvAgain').onclick = () => { lv.end = ''; find(lv, BEST); };

  // ---------- the brush: over the still picture, green where the wind blows ----------
  function show() { const { sw, sh, wind } = lv, w = E().pixels(wind), x = ctx(ink), d = x.createImageData(sw, sh); for (let i = 0; i < sw * sh; i++) { d.data[i * 4] = 40; d.data[i * 4 + 1] = 230; d.data[i * 4 + 2] = 110; d.data[i * 4 + 3] = w[i * 4] * .62; } x.putImageData(d, 0, 0); }
  function setBrush(b) {
    if (!brush && b) { ink.width = lv.sw; ink.height = lv.sh; g.drawImage(lv.pic, 0, 0); show(); }
    if (brush && !b) bake(lv);
    brush = b; draw(); if (!b) alive();
  }
  const pos = e => { const r = ink.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * lv.sw, (e.clientY - r.top) / r.height * lv.sh]; };
  function stroke(p, q) { const x = ctx(lv.wind); x.strokeStyle = brush === 'erase' ? '#000' : '#fff'; x.lineCap = 'round'; x.lineWidth = $('#lvSize').value / 100 * Math.min(lv.sw, lv.sh); x.beginPath(); x.moveTo(...p); x.lineTo(q[0] + .01, q[1]); x.stroke(); lv.painted = true; lv.note = lv.end = ''; show(); }
  const keep = () => { const a = lv; (a.past ||= []).push([ctx(a.wind).getImageData(0, 0, a.sw, a.sh), a.painted]); if (a.past.length > 30) a.past.shift(); draw(); }; // before each stroke and Clear all
  const undo = () => { const p = !last && lv.past?.pop(); if (!p) return; ctx(lv.wind).putImageData(p[0], 0, 0); lv.painted = p[1]; show(); draw(); };
  addEventListener('keydown', e => { if (dlg.open && brush && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); } });
  ink.onpointerdown = e => { if (e.button || last) return; ink.setPointerCapture(e.pointerId); keep(); finger = e.pointerId; last = pos(e); stroke(last, last); };
  ink.onpointermove = e => { if (last && e.pointerId === finger) { const p = pos(e); stroke(last, p); last = p; } };
  ink.onpointerup = ink.onpointercancel = e => { if (e.pointerId === finger) last = null; };
  $('#lvPaint').onclick = () => { if (lv.S.wind < 10) lv.S.wind = 60; setBrush('paint'); };
  $('#lvBrushRow').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.b) setBrush(b.dataset.b); else if (b.id === 'lvUndo') undo(); else if (b.id === 'lvClear') { keep(); ctx(lv.wind).fillRect(0, 0, lv.sw, lv.sh); lv.painted = true; show(); } else setBrush(''); };

  // ---------- the clip ----------
  go.onclick = async () => {
    if (job) return job.abort(); const a = lv; if (brush) setBrush(''); a.end = ''; job = new AbortController(); draw(); say.textContent = 'Making the clip…';
    try {
      const en = await makeClip({ cv, secs: LOOP, draw: t => frame(t / LOOP), meta: { vmode: 'living', file: a.h.file, time: a.h.time }, say: p => { say.textContent = `Making the clip… ${Math.round(p * 100)}%`; }, signal: job.signal });
      D.history.unshift(en); showResult(en); if (en.error) toast(en.error, 'bad'); else toast('Your living picture is in the gallery. It loops without a jump.', 'good');
      a.end = 'Done. It is a new clip in your gallery, where Export makes a GIF or WebP of it.';
    } catch (e) { a.end = e.name === 'AbortError' ? 'Stopped: nothing was saved.' : 'Could not make the clip: ' + explain(e).title; }
    job = null; draw(); alive();
  };
  dlg.addEventListener('close', () => { job?.abort(); if (brush) lv.map = null; brush = ''; last = null; if (raf) cancelAnimationFrame(raf); raf = 0; }); // closed while painting: what was painted counts the next time
  document.addEventListener('click', e => { // in the Vary menus, under the preview and in an open picture
    const b = e.target.closest('.libmenu [data-living]'); if (!b) return;
    const h = b.closest('#lightbox') ? lbItems[lbIndex] : shown; if (!h) return;
    if ($('#lightbox').open) $('#lightbox').close(); open(h);
  });
  (window.COMMANDS ||= []).push({ name: 'Living picture', hint: 'A still picture that moves and loops: wind, petals, snow, rain', keys: 'animate loop gif move wind hair petals snow rain leaves fireflies parallax live wallpaper cinemagraph',
    run: () => { const h = $('#lightbox').open ? lbItems[lbIndex] : shown; if (!canRedo(h)) return toast('Make or open a picture first'); if ($('#lightbox').open) $('#lightbox').close(); open(h); } });
  window.Living = { open };
}
