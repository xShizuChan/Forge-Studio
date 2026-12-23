// Forge Studio: manga to video. The camera goes from panel to panel in reading order while the rest of the page turns dark, each speech bubble pops up
// with a small sound and stays as long as it takes to read, and the whole page shows at the end. No model is needed: the page draws every frame, and the
// music is plain math too (nobody's song). "Make a video…" in the Manga tab's Export menu. A module after manga.js and film.js; everything above setup()
// touches no DOM (test.mjs).
import { W, bbox, inside } from './manga.js';
import { makeClip } from './film.js';

export const SHAPES = { tall: [1080, 1920], square: [1080, 1080], wide: [1920, 1080] };
const PACE = { slow: 1.35, normal: 1, fast: 0.75 }, MOST = 600; // seconds: the longest film
const GAP = 120, MOVE = 0.6, DARK = 0.78; // page units between two pages; seconds from one panel to the next; how dark the rest gets
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), mix = (a, b, u) => a + (b - a) * u, ease = u => u < 0.5 ? 4 * u ** 3 : 1 - (2 - 2 * u) ** 3 / 2;

// ---------- the film: which panel when, and where the camera is ----------
const words = new Intl.Segmenter('en', { granularity: 'word' }); // also finds the words in Japanese or Chinese
export const reading = text => 0.75 + 0.27 * [...words.segment(String(text || ''))].filter(w => w.isWordLike).length; // seconds
// Half the room a bubble takes, with a little air: [across, down]
const room = b => {
  const r = b.kind === 'sfx' ? (b.rot || 0) * Math.PI / 180 : 0, k = b.kind === 'shout' ? 0.57 : 0.5, c = Math.abs(Math.cos(r)) * k, s = Math.abs(Math.sin(r)) * k;
  return [b.w * c + b.h * s + 8, b.w * s + b.h * c + 8];
};
// pages: manga.js parts(), in the book's order; out: the film's [width, height]; pace: more than 1 is slower. Two pages lie side by side, the next one to the left in a
// right-to-left book. → { secs, shots: one per panel plus the whole page, events: [{ t, kind }] for the sounds, pops: when each bubble appears and of:
// which panel it belongs to, both by page }
export function plan(pages, [ow, oh], pace = 1, rtl = false) {
  const shots = [], events = [], pops = [], of = [], dir = rtl ? -1 : 1; let t = 0;
  pages.forEach((pg, i) => {
    const whole = { page: i, panel: -1, ox: i * (W + GAP) * dir, s: Math.min(ow / W, oh / pg.h) * 0.97, grow: 0.02, keys: [{ t: 0, x: W / 2, y: pg.h / 2 }] }, boxes = pg.panels.map(p => bbox(p.poly));
    of[i] = pg.bubbles.map(b => { // the panel it lies in, else the one its tail points into, else the nearest
      const at = q => q ? pg.panels.findIndex(p => inside(p.poly, q.x, q.y)) : -1; let n = at(b); if (n < 0) n = at(b.tail);
      if (n < 0) { const far = boxes.map(q => Math.hypot(Math.max(q.x - b.x, 0, b.x - q.x - q.w), Math.max(q.y - b.y, 0, b.y - q.y - q.h))); n = far.indexOf(Math.min(...far)); }
      return n;
    });
    pops[i] = pg.bubbles.map(() => 0);
    if (!i) shots.push({ ...whole, t: 0, at: 0, end: t = 0.9 });
    pg.panels.forEach((p, j) => {
      const turn = n => pg.bubbles[n].y + dir * pg.bubbles[n].x * 0.5, ns = pg.bubbles.map((b, n) => n).filter(n => of[i][n] === j).sort((a, b) => turn(a) - turn(b)), bs = ns.map(n => pg.bubbles[n]);
      if (p.empty && !bs.length) return;
      let { x: x0, y: y0, w, h } = boxes[j], x1 = x0 + w, y1 = y0 + h; for (const b of bs) { const [rx, ry] = room(b); x0 = Math.min(x0, b.x - rx); x1 = Math.max(x1, b.x + rx); y0 = Math.min(y0, b.y - ry); y1 = Math.max(y1, b.y + ry); }
      w = x1 - x0; h = y1 - y0;
      // As big as it fits. One much wider or taller than the film: up to 1.35 times that, and the camera glides along it. A bubble being read is always wholly in view.
      const grow = 0.055, fx = 0.96 * ow / w, fy = 0.86 * oh / h, fit = Math.min(fx, fy), c = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
      const s = Math.min(Math.max(fit, 0.6 * (fx < fy ? oh / h : ow / w)), fit * 1.35, ...bs.map(room).map(([rx, ry]) => Math.min(ow / (rx + 6), oh / (ry + 6)) / 2 / (1 + grow)));
      const half = [ow, oh].map(v => v / 2 / s / (1 + grow) - 6), into = (v, at, r, k) => at + r - half[k] > at - r + half[k] ? at : clamp(v, at + r - half[k], at - r + half[k]);
      const see = b => { const [rx, ry] = room(b); return { x: into(c.x, b.x, rx, 0), y: into(c.y, b.y, ry, 1) }; };
      const at = t + (shots.at(-1).page === i ? MOVE : 0.9), keys = []; events.push({ t, kind: 'move' }); let u = at + 0.25;
      bs.forEach((b, m) => { // it stands still while a bubble is read, and goes to the next one before that one pops up
        const p = see(b), q = keys.at(-1); if (q && Math.hypot(p.x - q.x, p.y - q.y) > 1) u += 0.4 * pace;
        pops[i][ns[m]] = u; events.push({ t: u, kind: b.kind }); keys.push({ t: u, ...p }, { t: u += (b.kind === 'sfx' ? 0.75 : reading(b.text)) * pace, ...p });
      });
      const end = Math.max(u + 0.15, at + 1.5 * pace), run = [dir * Math.max(0, w - 0.96 * ow / s) / 2, Math.max(0, h - 0.86 * oh / s) / 2];
      if (!bs.length) keys.push({ t, x: c.x - run[0], y: c.y - run[1] }, { t: end + MOVE, x: c.x + run[0], y: c.y + run[1] });
      shots.push({ page: i, panel: j, ox: whole.ox, s, grow, keys, t, at, end }); t = end;
    });
    events.push({ t, kind: 'move' }); shots.push({ ...whole, t, at: t + 0.84, end: t + 0.84 + (i < pages.length - 1 ? 1.2 : 2.6) }); t = shots.at(-1).end;
  });
  return { secs: t, shots, events, pops, of };
}
const within = (s, now) => { // the camera of one shot: from key to key, coming a little closer all the time
  const k = s.keys, j = k.findIndex(q => q.t > now), b = k[j < 0 ? k.length - 1 : j], a = k[j < 0 ? k.length - 1 : Math.max(0, j - 1)], v = b.t > a.t ? clamp((now - a.t) / (b.t - a.t)) : 1, u = v * v * (3 - 2 * v);
  return { x: s.ox + mix(a.x, b.x, u), y: mix(a.y, b.y, u), s: s.s * (1 + s.grow * clamp((now - s.at) / (s.end - s.at))) };
};
// Where the camera is → { x, y, s: pixels per page unit, to: the shot now, from: the one before while the camera is still on its way, u: how far it is, 0 to 1 }
export function camera(film, now) {
  const n = Math.max(0, film.shots.findLastIndex(s => now >= s.t)), to = film.shots[n], from = now < to.at ? film.shots[n - 1] : null, b = within(to, now); if (!from) return { ...b, to, from, u: 1 };
  const a = within(from, to.t), u = ease((now - to.t) / (to.at - to.t));
  return { x: mix(a.x, b.x, u), y: mix(a.y, b.y, u), s: Math.exp(mix(Math.log(a.s), Math.log(b.s), u)), to, from, u };
}

// ---------- the sound ----------
const SR = 44100, TAU = 2 * Math.PI;
// One bar each: [chord, bass note, melody as [beat, note]], as MIDI numbers
const A = [[[65, 69, 72, 76], 41, [[0, 84], [.5, 81], [1, 79], [2, 76], [2.5, 77], [3, 79]]], [[67, 71, 74, 76], 43, [[0, 81], [1, 79], [1.5, 76], [2, 74], [3, 76]]],
  [[64, 67, 71, 74], 40, [[0, 79], [.5, 76], [1, 74], [2, 71], [2.5, 72], [3, 74]]], [[69, 72, 76, 79], 45, [[0, 76], [1, 72], [1.5, 74], [2, 76], [3, 79], [3.5, 81]]]];
const B = [[[62, 65, 69, 72], 38, [[0, 77], [1, 76], [1.5, 74], [2, 77], [3, 81]]], [[62, 65, 67, 71], 43, [[0, 79], [1.5, 77], [2, 74], [3, 71]]],
  [[60, 64, 67, 71], 36, [[0, 72], [.5, 76], [1, 79], [2, 84], [3, 83]]], [[60, 64, 67, 69], 45, [[0, 81], [1, 79], [2, 76], [3, 72]]]];
const C = [[[60, 64, 67, 69], 45, [[0, 76], [2, 72]]], [[60, 64, 65, 69], 41, [[0, 69], [2, 72], [3, 74]]], [[59, 64, 67, 72], 36, [[0, 76], [3, 79]]], [[59, 62, 67, 74], 43, [[0, 74], [2, 71]]]];
const E = [[[62, 65, 69, 72], 38, [[0, 77], [2, 74]]], [[59, 62, 64, 67], 40, [[0, 79], [2, 76]]], [[60, 64, 65, 69], 41, [[0, 81], [2, 77], [3, 76]]], [[59, 62, 67, 71], 43, [[0, 74]]]];
export const TUNES = { bright: { bpm: 112, bars: [...A, ...A, ...B, ...A] }, calm: { bpm: 78, bars: [...C, ...C, ...E, ...C] } };
// The film's whole sound as a WAV file (stereo, 16 bit). music: a key of TUNES, or [left, right] samples of a song (it starts again when it is shorter than
// the film), or nothing; pops: the small sounds for the events.
export function track(secs, events, music, pops) {
  const N = Math.round(secs * SR), L = new Float32Array(N), R = new Float32Array(N), kept = {}; let seed = 3;
  const noise = () => { seed = Math.imul(seed, 1664525) + 1013904223 | 0; return seed / 1.24e9; };
  const wave = (key, len, f) => kept[key] ||= Float32Array.from({ length: Math.round(len * SR) }, (_, i) => f(i / SR)); // each note is worked out once
  const add = (sig, at, pan, vol) => { const s = Math.round(at * SR), l = vol * Math.sqrt((1 - pan) / 2), r = vol * Math.sqrt((1 + pan) / 2); for (let i = Math.max(0, -s); i < sig.length && s + i < N; i++) { L[s + i] += sig[i] * l; R[s + i] += sig[i] * r; } };
  const hz = m => TAU * 440 * 2 ** ((m - 69) / 12), env = (t, a, d) => Math.min(1, t / a) * Math.exp(-t / d), hiss = f => { let old = 0; return t => { const x = noise(), y = x - old; old = x; return y * f(t); }; };
  const keys = (m, len) => wave(`k${m}/${len}`, len, t => { const w = hz(m) * t; return (Math.sin(w + 1.1 * Math.exp(-t / .22) * Math.sin(2 * w)) + .16 * Math.sin(4 * w) * Math.exp(-t / .08)) * env(t, .006, .55) * Math.min(1, (len - t) / .05); }); // a soft electric piano
  const bell = m => wave('b' + m, .9, t => { const w = hz(m) * t; return (Math.sin(w) + .35 * Math.sin(3 * w) * Math.exp(-t / .09) + .12 * Math.sin(5.4 * w) * Math.exp(-t / .04)) * env(t, .003, .38) * Math.min(1, (.9 - t) / .05); });
  const bass = (m, len) => wave(`l${m}/${len}`, len, t => { const w = hz(m) * t; return Math.tanh(1.6 * Math.sin(w) + .3 * Math.sin(2 * w)) * env(t, .008, .45) * Math.min(1, (len - t) / .03); });
  const kick = () => wave('kick', .22, t => Math.sin(TAU * (48 * t + 12.6 * (1 - Math.exp(-t / .03)))) * Math.exp(-t / .09));
  const hat = d => wave('hat' + d, .09, hiss(t => .5 * Math.exp(-t / d))), clap = () => wave('clap', .18, hiss(t => .4 * [0, .012, .024].reduce((s, o) => s + (t >= o ? Math.exp(-(t - o) / .035) : 0), 0)));
  const tune = TUNES[music];
  if (tune) {
    const beat = 60 / tune.bpm, pan = [-.3, -.1, .1, .3];
    for (let bar = 0; bar * 4 * beat < secs; bar++) {
      const t0 = bar * 4 * beat, [chord, root, melody] = tune.bars[bar % tune.bars.length];
      if (tune.bpm < 100) { [...chord, ...chord].forEach((m, i) => add(keys(m, beat * 2.2), t0 + i * beat / 2, pan[i % 4], .13)); add(bass(root, beat * 3.6), t0, 0, .2); }
      else {
        for (const b of [0, 1.5, 2.5]) chord.forEach((m, i) => add(keys(m, beat * (b ? 1.3 : 1.4)), t0 + b * beat + i * .006, pan[i], .11));
        for (const [b, o] of [[0, 0], [1.5, 0], [2, 12], [3, 7]]) add(bass(root + o, beat * .8), t0 + b * beat, 0, .22);
        if (bar) { for (const b of [0, 2, 2.5]) add(kick(), t0 + b * beat, 0, .5); for (const b of [1, 3]) add(clap(), t0 + b * beat, .05, .2); for (let b = 0; b < 4; b += .5) add(hat(b % 1 ? .02 : .035), t0 + b * beat + (b % 1 ? .02 : 0), .25, .13); }
      }
      if (bar) for (const [b, m] of melody) add(bell(m), t0 + b * beat, -.12, .13);
    }
    const d = Math.round(.27 * SR); for (let i = N - 1; i >= d; i--) { const l = L[i - d]; L[i] += .18 * R[i - d]; R[i] += .18 * l; } // a little echo
  } else if (music) for (let i = 0, n = music[0].length; i < N && n; i++) { L[i] = music[0][i % n] * .8; R[i] = music[1][i % n] * .8; }
  if (pops) for (const e of events) {
    if (e.kind === 'move') { let low = 0; add(wave('move', .42, t => { low += (noise() - low) / 14; return low * 2 * Math.sin(Math.PI * t / .42) ** 2; }), e.t, 0, .28); }
    else if (['shout', 'sfx'].includes(e.kind)) add(wave('thump', .16, t => (Math.sin(TAU * (70 * t + 9 * (1 - Math.exp(-t / .02)))) + .3 * noise() * Math.exp(-t / .02)) * Math.exp(-t / .06)), e.t, 0, .75);
    else add(wave('pop', .16, t => Math.sin(TAU * (520 * t + 2700 * t * t)) * Math.exp(-t / .028)), e.t, 0, .34);
  }
  let top = 0; if (music) for (let i = 0; i < N; i++) top = Math.max(top, Math.abs(L[i]), Math.abs(R[i]));
  const g = top ? 1.25 / top : 1, out = Math.min(1.6, secs / 3) * SR, wav = new DataView(new ArrayBuffer(44 + N * 4)), put = (at, s) => [...s].forEach((ch, i) => wav.setUint8(at + i, ch.charCodeAt(0)));
  put(0, 'RIFF'); wav.setUint32(4, 36 + N * 4, true); put(8, 'WAVEfmt '); wav.setUint32(16, 16, true); wav.setUint16(20, 1, true); wav.setUint16(22, 2, true); wav.setUint32(24, SR, true); wav.setUint32(28, SR * 4, true); wav.setUint16(32, 4, true); wav.setUint16(34, 16, true); put(36, 'data'); wav.setUint32(40, N * 4, true);
  const pcm = new Int16Array(wav.buffer, 44); for (let i = 0; i < N; i++) { const f = 26870 * Math.min(1, (N - i) / out) ** 1.5; pcm[i * 2] = Math.tanh(L[i] * g) * f; pcm[i * 2 + 1] = Math.tanh(R[i] * g) * f; } // softly limited, faded out at the end
  return new Uint8Array(wav.buffer);
}

if (globalThis.document) setup();

function setup() {
  const M = window.Manga.film, dlg = $('#mfDlg'), cv = $('#mfPic'), c = cv.getContext('2d'), go = $('#mfGo'), say = $('#mfSay'), play = $('#mfPlay'), bar = $('#mfTime'), sound = new Audio();
  const S = { shape: store.get('mfShape', 'tall'), pace: store.get('mfPace', 'normal'), music: '', pops: store.get('mfPops', '1') === '1' };
  if (!SHAPES[S.shape]) S.shape = 'tall'; if (!PACE[S.pace]) S.pace = 'normal';
  let b = null, on = new Set(), film = null, wav = null, song = null, turn = 0, now = 0, raf = 0, job = null, note = ''; // on: the pages in the film (ids); wav: its sound; song: { name, data } of an own one
  const papers = new Map(); // a page's place in the film → { pic: the page without its bubbles, once it is there, p }

  // ---------- drawing ----------
  function paper(i) {
    if (!film?.pages[i]) return null;
    if (!papers.has(i)) {
      const o = { pic: null }, pg = film.pages[i], my = film.pages; papers.set(i, o); // the printed dots of the Screentone look would flicker in a film: plain gray
      o.p = M.rendered(b, { ...pg, bubbles: [] }, Math.min(3, Math.sqrt(13e6 / W / film.parts[i].h)), b.look === 'tone' ? 'gray' : b.look).then(async cv => {
        const pic = await createImageBitmap(cv); cv.width = 0; if (papers.get(i) !== o) return pic.close(); // no longer needed
        o.pic = pic; if (film?.pages === my && !job && sound.paused) frame(now);
      });
    }
    return papers.get(i);
  }
  const drop = (keep = () => false) => { for (const [k, o] of papers) if (!keep(k)) { o.pic?.close(); papers.delete(k); } }; // a page is 50 MB: freed at once, not when the browser gets to it
  const trace = poly => { poly.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); };
  function shade(shot, dark) { // everything but the shot's panel
    if (!shot || shot.panel < 0 || dark <= 0) return;
    c.save(); c.translate(shot.ox, 0); c.beginPath(); c.rect(-4e3, -4e3, 9e3, 12e3); trace(film.parts[shot.page].panels[shot.panel].poly); c.fillStyle = `rgba(12,10,16,${dark})`; c.fill('evenodd'); c.restore();
  }
  function pop(i, n, al) { // a bubble grows out of its tail with a little overshoot, lettering slams in from big, a box opens from left to right
    const bb = film.pages[i].bubbles[n], m = film.parts[i].bubbles[n], sfx = bb.kind === 'sfx', u = clamp((now - film.pops[i][n]) / (sfx ? .16 : .26)); if (u <= 0) return;
    const o = m.tail ? { x: mix(bb.x, m.tail.x, .55), y: mix(bb.y, m.tail.y, .55) } : bb, k = sfx ? mix(1.9, 1, 1 - (1 - u) ** 3) : bb.kind === 'box' ? 1 : 1 + 2.2 * (u - 1) ** 3 + 1.2 * (u - 1) ** 2;
    c.save(); c.globalAlpha = al * clamp(u * 2.2); if (bb.kind === 'box' && u < 1) { c.beginPath(); c.rect(m.x - m.w / 2 - 4, m.y - m.h / 2 - 4, (m.w + 8) * (1 - (1 - u) ** 3), m.h + 8); c.clip(); }
    c.translate(o.x, o.y); c.scale(k, k); c.translate(-o.x, -o.y); M.drawBubble(c, bb, b); c.restore();
  }
  function frame(t) {
    now = t; const [ow, oh] = [cv.width, cv.height], { x, y, s, to, from, u } = camera(film, t); let sx = 0, sy = 0;
    for (const e of film.events) if (t >= e.t && t < e.t + .35 && ['shout', 'sfx'].includes(e.kind)) { const k = Math.min(ow, oh) / 68 * (1 - (t - e.t) / .35), n = Math.floor(t * 30), r = v => { const q = Math.sin(v * 127.1) * 43758.5453; return q - Math.floor(q) - .5; }; sx += r(n + 3) * k; sy += r(n + 91) * k; } // it shakes
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#e9e7ec'; c.fillRect(0, 0, ow, oh); c.setTransform(s, 0, 0, s, ow / 2 - x * s + sx, oh / 2 - y * s + sy); c.imageSmoothingQuality = 'high';
    for (const shot of from && from.page !== to.page ? [from, to] : [to]) { // from one page to the next both are there: one fades out, the other in
      const i = shot.page, al = shot === from ? clamp(2 - 2 * u) : from && from.page !== i ? clamp(2 * u) : 1, pg = paper(i)?.pic; c.save(); c.translate(shot.ox, 0); c.globalAlpha = al;
      if (pg) c.drawImage(pg, 0, 0, W, film.parts[i].h); else { c.fillStyle = '#fff'; c.fillRect(0, 0, W, film.parts[i].h); }
      film.of[i].forEach((p, n) => { if (shot.panel < 0 || p !== shot.panel) pop(i, n, al); }); c.restore();
    }
    shade(from, DARK * (1 - u)); shade(to, DARK * u);
    if (to.panel >= 0) { c.save(); c.translate(to.ox, 0); film.of[to.page].forEach((p, n) => { if (p === to.panel) pop(to.page, n, 1); }); c.restore(); }
    paper(to.page + 1); drop(k => k >= (from || to).page && k <= to.page + 1); // the next page is ready before the camera gets there
    if (document.activeElement !== bar || !sound.paused) bar.value = t; $('#mfAt').textContent = `${clock(t)} / ${clock(film.secs)}`;
  }
  const clock = t => `${Math.floor(Math.round(t) / 60)}:${String(Math.round(t) % 60).padStart(2, '0')}`;
  let heard = 0, since = 0; // the sound's clock and when it last moved: a sound output that hangs must not stop the picture
  const loop = at => {
    raf = 0; if (!dlg.open || !film || sound.paused || job) return; if (sound.currentTime !== heard) { heard = sound.currentTime; since = at; }
    const quiet = (at - since) / 1000, t = Math.min(film.secs, heard + (quiet > .5 ? quiet : 0)); frame(t); if (t < film.secs) raf = requestAnimationFrame(loop); else sound.pause();
  };

  // ---------- the film from what is set ----------
  async function build(keep) { // keep: only the shape changed, the time stays
    const my = ++turn, pages = b.pages.filter(p => on.has(p.id)); sound.pause(); await Promise.all(pages.map(M.ready)); if (my !== turn || !dlg.open) return;
    const all = pages.map(p => M.parts(b, p)), panels = all.flatMap(p => p.panels), lost = panels.filter(p => p.lost).length, none = panels.some(p => p.empty && !p.lost);
    const full = pages.map((p, i) => i).filter(i => all[i].bubbles.length || all[i].panels.some(p => !p.empty)), use = full.length ? full : [0], parts = use.map(i => all[i]); // a page with nothing on it stays out
    drop(); film = { ...plan(parts, SHAPES[S.shape], PACE[S.pace], M.rtl(b)), pages: use.map(i => pages[i]), parts }; [cv.width, cv.height] = SHAPES[S.shape]; now = keep ? Math.min(now, film.secs) : 0; bar.max = film.secs;
    note = [film.shots.every(s => s.panel < 0) ? 'Nothing is on these pages yet: put pictures in the panels first.' : film.secs > MOST ? `That would be ${Math.round(film.secs / 60)} minutes. ${MOST / 60} at most: take out some pages.` : `${Math.round(film.secs)} seconds, ${cv.width} × ${cv.height}.`,
      lost && `${plural(lost, 'picture')} could not be loaded (deleted from the gallery?).`, none && 'Empty panels are skipped.'].filter(Boolean).join(' ');
    draw(); frame(now); score();
  }
  function score() { // the sound anew; it is also the preview's clock, so there is one even when it is silent
    const music = S.music === 'own' ? song.data : TUNES[S.music] && S.music; wav = null; URL.revokeObjectURL(sound.src); if (film.secs > MOST) return sound.removeAttribute('src');
    const bytes = track(film.secs, film.events, music, S.pops); if (music || S.pops) wav = new Blob([bytes], { type: 'audio/wav' });
    sound.src = URL.createObjectURL(wav || new Blob([bytes], { type: 'audio/wav' })); sound.currentTime = now;
  }
  function draw() {
    const none = !film || film.secs > MOST || film.shots.every(s => s.panel < 0), pick = (box, v) => { for (const x of $$(`${box} [data-v]`)) { const y = typeof v === 'string' ? x.dataset.v === v : v.has(x.dataset.v); x.classList.toggle('on', y); x.setAttribute('aria-pressed', y); } };
    pick('#mfPages', on); pick('#mfShape', S.shape); pick('#mfPace', S.pace); pick('#mfMusic', S.music); $('#mfPops').checked = S.pops; $('#mfAll').hidden = on.size === b.pages.length; $('#mfSet').disabled = !!job; play.disabled = bar.disabled = !!job || none;
    $('#mfOwn').textContent = S.music === 'own' ? song.name : 'My own song…'; play.textContent = sound.paused ? 'Play' : 'Pause'; $('#mfNote').textContent = note;
    go.textContent = job ? 'Stop' : 'Save the clip'; go.disabled = !job && none; if (!job) say.textContent = film?.end || '';
  }

  // ---------- the window ----------
  function open() {
    if (dlg.open) return; b = M.book(); if (!b) return; on = new Set([M.page(b).id]); note = ''; now = 0; S.music = store.get('mfMusic', 'bright'); if (!TUNES[S.music] && S.music !== 'none') S.music = 'bright';
    $('#mfPages').innerHTML = b.pages.map((p, i) => `<button class="chip" type="button" data-v="${esc(p.id)}" aria-label="Page ${i + 1}">${i + 1}</button>`).join(''); $('#mfPagesRow').hidden = b.pages.length < 2;
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height); dlg.showModal(); draw(); build().then(() => play.focus());
  }
  $('#mfPages').onclick = e => { const v = e.target.closest('[data-v]')?.dataset.v; if (!v || on.has(v) && on.size < 2) return; if (!on.delete(v)) on.add(v); draw(); build(); };
  $('#mfAll').onclick = () => { on = new Set(b.pages.map(p => p.id)); draw(); build(); };
  for (const [box, key, name] of [['#mfShape', 'shape', 'mfShape'], ['#mfPace', 'pace', 'mfPace']]) $(box).onclick = e => { const v = e.target.closest('[data-v]')?.dataset.v; if (!v) return; S[key] = v; store.set(name, v); draw(); build(key === 'shape'); };
  const resound = () => { sound.pause(); if (film) { film.end = ''; score(); } draw(); };
  $('#mfMusic').onclick = e => { const v = e.target.closest('[data-v]')?.dataset.v; if (!v) return; if (v === 'own') return $('#mfSong').click(); S.music = v; store.set('mfMusic', v); resound(); };
  $('#mfSong').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { const a = await new OfflineAudioContext(2, 1, SR).decodeAudioData(await f.arrayBuffer()); song = { name: f.name, data: [a.getChannelData(0), a.getChannelData(a.numberOfChannels > 1 ? 1 : 0)] }; }
    catch { return toast('Studio can’t read that song. Use an MP3, WAV, M4A, FLAC or OGG file.', 'bad'); }
    S.music = 'own'; resound();
  };
  $('#mfPops').onchange = e => { S.pops = e.target.checked; store.set('mfPops', S.pops ? '1' : '0'); resound(); };
  play.onclick = () => { if (!film) return; if (!sound.paused) { sound.pause(); sound.currentTime = now; return; } if (now >= film.secs - .05) sound.currentTime = 0; film.end = ''; sound.play().catch(e => toast('Could not play it: ' + e.message, 'bad')); };
  sound.onplay = () => { heard = -1; draw(); raf ||= requestAnimationFrame(loop); }; sound.onpause = sound.onended = () => { if (dlg.open) draw(); };
  bar.oninput = () => { if (!film) return; sound.currentTime = +bar.value; frame(+bar.value); };
  go.onclick = async () => {
    if (job) return job.abort(); sound.pause(); const f = film, was = now, my = job = new AbortController(); draw(); say.textContent = 'Making the clip…';
    try {
      const en = await makeClip({ cv, secs: f.secs, sound: wav, meta: { vmode: 'manga', title: b.name, poster: f.secs - .1, priv: f.pages.some(M.secret) }, signal: my.signal, say: p => { say.textContent = `Making the clip… ${Math.round(p * 100)}%`; },
        draw: async t => { const { to, from } = camera(f, t); for (const s of [from, to]) if (s) await paper(s.page)?.p; if (film === f) frame(t); } });
      D.history.unshift(en); showResult(en); if (en.error) toast(en.error, 'bad'); else toast('Your manga video is in the gallery.', 'good');
      f.end = 'Done. It is a new clip in your gallery.';
    } catch (e) { f.end = my.signal.aborted ? 'Stopped: nothing was saved.' : 'Could not make the clip: ' + explain(e).title; }
    job = null; if (!dlg.open) return; draw(); if (film === f) frame(was);
  };
  dlg.addEventListener('close', () => { turn++; job?.abort(); sound.pause(); URL.revokeObjectURL(sound.src); sound.removeAttribute('src'); sound.load(); drop(); film = wav = song = null; }); // nothing big stays in memory
  window.MangaFilm = { open };
  (window.COMMANDS ||= []).push({ name: 'Manga to video', hint: 'The camera goes from panel to panel, bubbles pop up, with music', keys: 'manga comic video film motion animate camera panels tiktok reel short webtoon', run: () => { show('manga'); open(); } });
}
