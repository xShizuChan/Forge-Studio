// Forge Studio: Say what to change (Vary menu → Say what to change…). The user types a change in plain words ("give her a blue kimono")
// and an Anima checkpoint with an edit LoRA makes it: Forge's edit mode, in which the start picture is a reference and not a start.
// Then only the part that changed is pasted into the picture, so the rest stays exactly as it was, at its full size, however many
// changes follow. Each change is a new picture in the gallery (server.mjs edited()); the source stays. A module loaded after app.js
// (uses $, $$, esc, api, store, toast, lists, listed, modelCat, catsKnown, netMeta, typeDefaults, readForm, withMode, snapshot, start,
// running, queue, bulk, dropGone, showResult, stillUrl, canRedo, D, mode, incog, shown, lbItems, lbIndex, show); the helpers at the top touch no DOM (test.mjs).
import { dilate } from './inpaint.js';
import { recommendFor } from './explain.js';
import { shootoutForm } from './sets.js';

// The LoRAs that can edit: made for Anima, "edit" in the name (AnimeEditV2, anima_edit_v3…; not "Anima Edition").
// ponytail: known by name; read a mark from the file's header if one ever turns up that is named otherwise
export const editLoras = (loras, archOf) => loras.filter(l => /edit(?!ion|or|ed|s\b)/i.test(l.name) && archOf(l) === 'anima');
// The size a change is made at: the picture's shape, about a megapixel at most (what the model draws best), sides in steps of 16
// (Forge refuses the reference otherwise).
export function editSize(w, h, cap = 1.05e6) {
  const k = Math.min(1, Math.sqrt(cap / (w * h)));
  return [w, h].map(v => Math.max(256, Math.round(v * k / 16) * 16));
}
// One text encoder and one VAE among Forge's module files (fits: file → bool), or none unless there are both.
export function fitParts(modules, fits) {
  const isVae = m => /[\\/]VAE[\\/]/i.test(m.filename), ok = modules.filter(fits), two = [ok.find(m => !isVae(m)), ok.find(isVae)];
  return two.every(Boolean) ? two.map(m => m.model_name) : [];
}
// Which part of a picture changed: a and b are RGBA pixels, both w × h. In cells of 8 px: the cell's mean color moved clearly (over hi)
// or it joins such a cell and moved a little (over lo); groups under `least` cells are noise. The mask is grown by `grow` cells.
// Some checkpoints also draw everything a little darker or warmer: that shift is measured (the middle one of all cells) and does not count.
// own: the RGBA pixels of a see-through picture (a is that on a plain color): only what is there counts for the shift.
// → { cols, rows, mask (0 / 255 per cell), d (how much each cell moved, 0 to 1), ch (the same per color, with its sign), share (0 to 1), shift: [r, g, b] (how b's colors moved as a whole, 0 to 255) }
export const middle = v => Float32Array.from(v).sort()[v.length >> 1] || 0;
export function changedCells(a, b, w, h, { cell = 8, lo = 0.05, hi = 0.12, least = 4, grow = 2, own } = {}) {
  const cols = Math.floor(w / cell), rows = Math.floor(h / cell), n = cols * rows, ch = [0, 1, 2].map(() => new Float32Array(n)), mask = new Uint8Array(n), seen = new Uint8Array(n);
  for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) for (let c = 0; c < 3; c++) {
    let t = 0; for (let y = cy * cell; y < (cy + 1) * cell; y++) for (let x = 0, i = (y * w + cx * cell) * 4 + c; x < cell; x++, i += 4) t += b[i] - a[i];
    ch[c][cy * cols + cx] = t / (cell * cell * 255);
  }
  const there = v => own ? v.filter((_, i) => own[((Math.floor(i / cols) + 0.5) * cell * w + (i % cols + 0.5) * cell) * 4 + 3] > 128) : v;
  const shift = ch.map(v => middle(there(v))).map(v => Math.abs(v) > 0.1 ? 0 : v), d = ch[0].map((_, i) => Math.max(...shift.map((s, c) => Math.abs(ch[c][i] - s)))), noise = middle(there(d)); // over a tenth: most of the picture really changed
  if (noise < 0.08) { lo = Math.max(lo, noise * 1.6); hi = Math.max(hi, noise * 3); }
  hi = Math.max(hi, 0.4 * (Float32Array.from(d).sort()[Math.floor(n * 0.995)] || 0)); // next to closed eyes, a fold drawn a little differently is nothing
  if (d.filter(v => v > 0.25).length < 6 && d.filter(v => v > 0.15).length < 40) hi = Infinity; // no spot changed strongly: the model only drew the same picture again
  for (let s = 0; s < n; s++) {
    if (seen[s] || d[s] <= hi) continue;
    const got = [s]; seen[s] = 1;
    for (let q = 0; q < got.length; q++) {
      const cx = got[q] % cols, cy = (got[q] - cx) / cols;
      for (let y = Math.max(0, cy - 1); y <= Math.min(rows - 1, cy + 1); y++) for (let x = Math.max(0, cx - 1); x <= Math.min(cols - 1, cx + 1); x++) {
        const i = y * cols + x; if (!seen[i] && d[i] > lo) { seen[i] = 1; got.push(i); }
      }
    }
    if (got.length >= least) for (const i of got) mask[i] = 255;
  }
  const out = dilate(mask, cols, rows, grow);
  return { cols, rows, mask: out, d, ch, share: out.reduce((t, v) => t + (v ? 1 : 0), 0) / (n || 1), shift: shift.map(v => v * 255) };
}
// A see-through picture is changed on a plain color (a checkpoint knows no see-through): one that is neither in the picture nor in the words,
// so silver hair, or a dress that turns white, is not taken for background. px: its RGBA pixels → [r, g, b]
const GROUNDS = [[165, 205, 165], [165, 190, 225], [200, 200, 200]], NAMED = [/green|mint|lime|olive|emerald|jade|sage|pistachio|pastel/i, /blue|azure|sky|aqua|cyan|teal|water|\bic[ey]\b|white|silver|snow/i, /white|gr[ae]y|silver|platinum|pale|light|snow/i]; // shadows on white are bluish
const farOff = (p, i, g) => Math.max(Math.abs(p[i] - g[0]), Math.abs(p[i + 1] - g[1]), Math.abs(p[i + 2] - g[2]));
export function groundOf(px, words = '') {
  const n = NAMED.map(t => t.test(words) ? px.length : 0); for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 128) for (const [k, g] of GROUNDS.entries()) if (farOff(px, i, g) < 45) n[k]++;
  return GROUNDS[n.findIndex(v => v < px.length / 400)] || GROUNDS[n.indexOf(Math.min(...n))]; // the first that a hundredth of the picture at most comes near (green eyes are fine on green), else the best there is
}
// The words ask for another background: a plain color is one too, and so is a wall that looks like the plain color.
const SCENE = /back(ground|drop)|\bwall(?!et)|\b(bath|bed|class)?room\b|\bsky(?![ -]?blue)|studio|scene|outside|outdoors|in front of (?!(her|him|it|them)\b)/i;
// The plain color as it came back (the model shifts it a little, rarely to another one, but paints it very evenly), looked for where the
// picture was see-through. was, is: RGBA pixels, ground: groundOf() → [r, g, b], or null: there is a background now. Wings or long hair
// can cover most of it, so a tenth is enough for a color like ground (a real forest had 2 percent). ground itself: too little was see-through to tell.
export function plainOf(was, is, ground, words = '') {
  const out = []; for (let i = 0; i < was.length; i += 28) if (!was[i + 3]) out.push(i); // every 7th pixel
  const even = (some, part) => { const c = [0, 1, 2].map(k => middle(some.map(i => is[i + k]))); return some.filter(i => farOff(is, i, c) < 13).length > some.length * part ? c : null; };
  if (out.length < was.length / 5600) return ground; const like = out.filter(i => farOff(is, i, ground) < 25); // 5600: half a percent of the pixels
  return !SCENE.test(words) && like.length > out.length / 10 && even(like, 0.9) || even(out, 0.6);
}
// What a change does to a see-through picture, as layers to put on it. was: the picture, part: the changed part of the model's answer (RGBA
// pixels, both w × h: the model's own size, there an edge is one or two pixels wide whatever the picture's size is), plain: plainOf() it.
// → { colors: part without that color, to paint inside the old outline; cut: how much of each pixel goes (a hat taken off, an arm that
// moved); add: how much of colors to put on top (what stands beyond the old outline, or in front of glass and smoke) }. cut and add: 0 to 255
// per pixel, null when there is nothing. Measured on real answers: an outline that did not move keeps its own transparency and loses
// the plain color exactly; only a new edge is judged by its colors, to about a tenth.
export function layers(was, part, w, h, plain) {
  const N = w * h, colors = part.slice(), add = new Uint8Array(N), cut = new Uint8Array(N), T = new Float32Array(N), seen = new Float32Array(N), gone = new Uint8Array(N), near = new Uint8Array(N), outer = new Uint8Array(N);
  const A = n => Math.fround(was[n * 4 + 3] / 255), P = n => part[n * 4 + 3], far = n => farOff(part, n * 4, plain), flat = n => P(n) > 128 && far(n) < (!A(n) ? 24 : !outer[n] ? 20 : A(n) > 0.9 ? 8 : 12); // the model paints a gap between strands of hair less evenly than the big plain area; at the outline a wide limit would eat into it
  const around = (n, fn) => { const x = n % w; if (x) fn(n - 1); if (x < w - 1) fn(n + 1); if (n >= w) fn(n - w); if (n + w < N) fn(n + w); };
  const spread = (from, steps, fn) => { for (let k = 0; k < steps; k++) { const next = []; for (const n of from) around(n, m => { if (fn(m, n)) next.push(m); }); from = next; } };
  const moved = n => { const i = n * 4, a = A(n); let t = 0; for (let k = 0; k < 3; k++) t = Math.max(t, Math.abs(part[i + k] - plain[k] * (1 - a) - was[i + k] * a)); return t; }; // how different it looks now
  const least = n => { let t = 0; for (let k = 0; k < 3; k++) { const d = part[n * 4 + k] - plain[k]; t = Math.max(t, d > 0 ? d / (255 - plain[k]) : -d / plain[k]); } return t; }; // at least this much must be there for that color
  // A pixel beside nothing: a mix of the plain color and of one a little further in? Then how much of it is there. No such color: the least that must be
  // there; and nothing when there is no clear color around at all (the plain color, a little uneven).
  const share = n => {
    const x = n % w, y = (n - x) / w, i = n * 4, f = far(n); let best = 0, t = 0, top = f, beside = false;
    for (let v = Math.max(0, y - 3); v <= Math.min(h - 1, y + 3); v++) for (let u = Math.max(0, x - 3); u <= Math.min(w - 1, x + 3); u++) {
      const q = v * w + u, g = far(q); if (near[q] === 2 && Math.abs(v - y) < 2 && Math.abs(u - x) < 2) beside = true; if (g > top && P(q) > 128) top = g; if (g < f * 1.05 || g < best || P(q) < 128) continue;
      let dot = 0, len = 0; for (let k = 0; k < 3; k++) { const c = part[q * 4 + k] - plain[k]; dot += (part[i + k] - plain[k]) * c; len += c * c; } dot /= len;
      if ((g > 40 || A(n) > 0.9) && dot < 1 && [0, 1, 2].every(k => Math.abs(part[i + k] - plain[k] - dot * (part[q * 4 + k] - plain[k])) < 8)) { best = g; t = Math.max(0, dot); }
    }
    return best ? t : top < 40 ? 0 : beside ? least(n) : 1;
  };
  // Gone: the plain color, where the model was shown something else. A soft rim or a thin line in that color goes along, 3 pixels at most (a wide glow stays).
  let some = []; for (let n = 0; n < N; n++) if (A(n) < 0.25) { outer[n] = 1; some.push(n); } // 1: within 2 pixels of what was see-through before
  spread(some, 2, m => !outer[m] && (outer[m] = 1));
  some = []; for (let n = 0; n < N; n++) if (A(n) && flat(n) && moved(n) > 30) { gone[n] = 1; some.push(n); }
  spread(some, 3, m => !gone[m] && A(m) && flat(m) && (gone[m] = 1));
  some = []; for (let n = 0; n < N; n++) if (P(n) > 128 ? gone[n] || A(n) < 0.25 && flat(n) : !A(n)) { near[n] = 2; some.push(n); } // 2: nothing is there, 1: within 2 pixels of that
  spread(some, 2, m => !near[m] && (near[m] = 1));
  some = [];
  for (let n = 0; n < N; n++) {
    if (!P(n)) continue; const a = A(n); if (near[n] === 2 || a && moved(n) < 20) { T[n] = gone[n] ? 0 : a; continue; } // nothing, or it looks as before (a glow, a soft shadow)
    const fits = least(n) < a + 0.15; // that color can be there with the old transparency
    if (near[n]) { const t = share(n); T[n] = fits ? a + (t - a) * Math.min(1, Math.max(0, (Math.abs(t - a) - 0.3) / 0.3)) : t; seen[n] = Math.min(t, T[n]); } // about as before: as before exactly
    else T[n] = fits ? a : 1;
    if (!a && T[n] > 0.5) some.push(n);
  }
  spread(some, 16, (m, n) => P(m) && !near[m] && outer[m] < 2 && A(m) > A(n) && moved(m) > 10 && (outer[m] = 2) && (T[m] = 1)); // the old soft edge, where something new goes on right after it: in the middle of that now
  let rim = [];
  for (let n = 0; n < N; n++) {
    if (!P(n)) continue; const i = n * 4, a = A(n), t = T[n], c = seen[n] || t, s = t === a ? Math.min(1, Math.max(0, (moved(n) - 8) / 16)) : 1; // what looks the same keeps its color
    if (t || a) for (let k = 0; k < 3; k++) colors[i + k] = was[i + k] * (1 - s) + s * Math.min(255, Math.max(0, (part[i + k] - plain[k] * (1 - c)) / Math.max(c, 0.2)));
    if (t < a) cut[n] = P(n) * (1 - t / a); else if (t > a) add[n] = P(n) * (t - a) / (1 - a);
    if (t || a) around(n, m => { if (!A(m) && !T[m]) rim.push(n); });
  }
  spread(rim, 3, (m, n) => { if (A(m) || T[m] || seen[m]) return false; seen[m] = 1; for (let k = 0; k < 3; k++) colors[m * 4 + k] = colors[n * 4 + k]; return true; }); // enlarged, a pixel mixes with its neighbors: the colors go on a little beyond the outline
  return { colors, cut: cut.some(Boolean) ? cut : null, add: add.some(Boolean) ? add : null };
}
// How much b is still the picture a, whatever its colors: 1 when its lines are in the same places, about 0 for a picture drawn without
// looking at a (it compares where the brightness steps from one cell to the next). RGBA pixels, both w × h.
export function likeness(a, b, w, h, cell = 8) {
  const cols = Math.floor(w / cell), rows = Math.floor(h / cell);
  const steps = px => {
    const l = new Float64Array(cols * rows), out = [];
    for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) for (let y = cy * cell; y < (cy + 1) * cell; y++) for (let x = 0, i = (y * w + cx * cell) * 4; x < cell; x++, i += 4) l[cy * cols + cx] += px[i] * .3 + px[i + 1] * .59 + px[i + 2] * .11;
    for (let y = 0; y < rows - 1; y++) for (let x = 0; x < cols - 1; x++) { const i = y * cols + x; out.push(Math.sqrt(Math.abs(l[i] - l[i + 1]) + Math.abs(l[i] - l[i + cols]))); } // the root: a few hard edges must not decide it alone
    return out;
  };
  const p = steps(a), q = steps(b), mean = v => v.reduce((t, x) => t + x, 0) / (v.length || 1), mp = mean(p), mq = mean(q);
  let pq = 0, pp = 0, qq = 0; for (let i = 0; i < p.length; i++) { const x = p[i] - mp, y = q[i] - mq; pq += x * y; pp += x * x; qq += y * y; }
  return pq / (Math.sqrt(pp * qq) || 1);
}
// Examples to click, in the words that work best, for the one in the picture (his / her by the prompt).
export const whose = (prompt = '') => /\b(\d\+?boys?|boy|man|male)\b/i.test(prompt) && !/\b(\d\+?girls?|girl|woman|female)\b/i.test(prompt) ? 'his' : 'her';
export function editIdeas(prompt = '') {
  const who = whose(prompt), he = who === 'his';
  return [`Change ${who} outfit to a blue kimono`, `Change ${who} hair color to black`, `Close ${who} eyes`, 'Add round glasses', 'Add black cat ears', `${he ? 'He' : 'She'} raises one hand and waves`];
}
// What to keep out: speech bubbles turn up by themselves with "say" and "talk", unless the change asks for text.
export const editAvoid = words => 'worst quality, low quality, blurry, nsfw, explicit' + (/\b(text|letters?|words?|sign|logo|bubbles?|title|caption)\b/i.test(words) ? '' : ', speech bubble, text');

if (globalThis.document) setup();

function setup() {
  const dlg = $('#editDlg'), img = $('#edImg'), was = $('#edWas'), text = $('#edText'), go = $('#edGo'), say = $('#edSay'), ckpt = $('#edCkpt');
  let trail = [], job = null, timer = 0, last = null, opened = 0; // trail: the picture and what became of it, oldest first; last: { from, words } of the newest change
  const now = () => trail.at(-1), bare = m => m.title.replace(/ \[[0-9a-f]+\]$/, '');
  const ckpts = () => lists.models.filter(m => modelCat(m.filename).arch === 'anima');
  const addon = () => editLoras(lists.loras, l => modelCat(l.path).arch)[0];
  const load = src => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('Could not read that picture')); i.src = src; });
  const canvas = (w, h, pic) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; if (pic) x.drawImage(pic, 0, 0, w, h); return c; };
  const pixels = c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  const flat = (c, words) => { // a see-through picture on a plain color; c.own: its pixels before, c.words: what is asked
    const x = c.getContext('2d'), own = pixels(c); if (!own.some((v, i) => i % 4 === 3 && v < 255)) return c;
    Object.assign(c, { own, words, ground: groundOf(own, words) }); x.globalCompositeOperation = 'destination-over'; x.fillStyle = `rgb(${c.ground})`; x.fillRect(0, 0, c.width, c.height); x.globalCompositeOperation = 'source-over'; return c;
  };

  // The form for an Anima checkpoint m: its text encoder and VAE are its own (from its card), the ones selected in Create or saved for the
  // type, else the first of each that fits. null: there are none.
  function formFor(m) {
    const f = readForm(), d = typeDefaults('anima'), own = netMeta(m.filename).json?.vae_te, has = n => lists.modules.some(x => x.model_name === n);
    const parts = [Array.isArray(own) ? own.map(fileName) : [], f.arch === 'anima' ? f.modules || [] : [], d.modules || [], fitParts(lists.modules, x => modFits(modelCat(x.filename)).includes('anima'))].map(l => l.filter(has)).find(l => l.length);
    return parts ? shootoutForm({ ...f, arch: '' }, bare(m), 'anima', d, {}, parts) : null;
  }
  // One change as a queue job. h: a gallery picture; which: the checkpoint → the job (the model's own picture comes to done(entry, small, pic)), or null (a toast says why).
  async function change(h, words, done, which = ckpt.value) {
    const m = ckpts().find(x => bare(x) === which) || ckpts()[0], add = addon(); if (!m || !add) return null;
    const pic = await load(stillUrl(h)), [width, height] = editSize(pic.naturalWidth, pic.naturalHeight), small = flat(canvas(width, height, pic), words), use = formFor(m);
    if (!use) { toast('Anima needs a text encoder and a VAE, and Studio found none. Pick them once in Create with the type Anima.', 'bad'); return null; }
    const fast = recommendFor('anima', use.checkpoint).cfg <= 2; // a turbo checkpoint draws in few steps without CFG
    const over = { ...cleanForm(), ...use, prompt: `<lora:${add.name}:1> ${words}`, negative: editAvoid(words), sampler: 'Euler', scheduler: 'Simple', steps: fast ? 10 : 18, cfg: fast ? 1 : 6, shift: 6, i2iSizeMode: 'size', width, height, i2iResize: '0', i2iDenoise: 1 };
    const j = withMode('img2img', () => snapshot(over, 1, { url: small.toDataURL('image/png'), w: width, h: height })); if (!j) return null; // snapshot said why
    Object.assign(j.body.payload.override_settings, { anima_do_reference: true, reference_max_side: 0 }); // Forge puts both back afterward
    // Forge keeps the last prompt it read and skips reading it when the same words and picture come again (Try again), and it only looks at
    // the start picture while it reads: it would draw something else entirely. A hair of difference in the shift makes it read.
    j.body.payload.distilled_cfg_scale = 6 + Math.random() / 1000;
    Object.assign(j.body, { autoSave: false, priv: incog || !!h.incog });
    return Object.assign(j, { per: 0, pageOnly: true, noRecent: true, hush: true, thumb: stillUrl(h), label: `Change · ${words.slice(0, 60)}`,
      onEntry: en => { if (stopReq) forget(en); }, // stopped: half a picture is of no use
      onDone: ens => { const raw = ens.find(x => !x.grid) || ens[0]; if (raw) Promise.resolve(done(raw, small, pic)).catch(e => { toast('Could not finish the change: ' + e.message, 'bad'); }); } });
  }
  const forget = async raw => { const r = await bulk('forget', [raw]); if (r) { dropGone(r.gone); drawImages(); } }; // the model's own answer: only its changed part is kept
  // The part of an answer that a mask of cells keeps (0 / 255 each), at w × h, in the picture's own tone → a canvas, see-through elsewhere.
  function part(ans, { cols, rows, shift }, mask, w, h) {
    const k = canvas(cols, rows), kx = k.getContext('2d'), d = kx.createImageData(cols, rows); for (let i = 0; i < mask.length; i++) d.data[i * 4 + 3] = mask[i]; kx.putImageData(d, 0, 0);
    const c = canvas(w, h, ans), x = c.getContext('2d');
    if (shift.some(v => Math.abs(v) >= 1)) { const f = x.getImageData(0, 0, w, h); for (let i = 0; i < f.data.length; i += 4) for (let n = 0; n < 3; n++) f.data[i + n] -= shift[n]; x.putImageData(f, 0, 0); }
    x.globalCompositeOperation = 'destination-in'; x.drawImage(k, 0, 0, w, h); return c; // cells drawn big: a soft edge about a cell wide
  }
  // What the model's answer changed: changedCells, and same (is it still that picture?).
  function compare(ans, small) {
    const was = pixels(small), is = pixels(canvas(small.width, small.height, ans));
    return { ...changedCells(was, is, small.width, small.height, { own: small.own }), same: likeness(was, is, small.width, small.height) > 0.35 };
  }
  // pic with the changed part of the answer pasted in, at pic's own size → { c, share, same, solid (it was see-through and is not anymore) }
  async function paste(raw, small, pic) {
    const ans = await load(stillUrl(raw)), m = compare(ans, small), { width: w, height: h, own } = small, c = canvas(pic.naturalWidth, pic.naturalHeight, pic), x = c.getContext('2d'), done = { c, share: m.share, same: m.same, solid: false };
    const put = (k, how) => { x.globalCompositeOperation = how; x.drawImage(k, 0, 0, c.width, c.height); x.globalCompositeOperation = 'source-over'; };
    const back = own && plainOf(own, pixels(canvas(w, h, ans)), small.ground, small.words), other = back && farOff(back, 0, small.ground) > 30;
    if (other && !SCENE.test(small.words)) return { ...done, same: false }; // it painted the plain color over, white mostly: a white sleeve and what is around it are the same now
    if (!own) put(part(ans, m, m.mask, c.width, c.height), 'source-over');
    else if (!back || other) { // it has a background now: what changed on top, and the whole answer under what is or was see-through (a cut-out is so by a few percent all over)
      put(part(ans, m, m.mask, c.width, c.height), 'source-over'); put(part(ans, m, m.mask.map(() => 255), w, h), 'destination-over');
    }
    else {
      const k = part(ans, m, m.mask, w, h), f = k.getContext('2d').getImageData(0, 0, w, h), { colors, cut, add } = layers(own, f.data, w, h, back.map((v, n) => v - m.shift[n]));
      for (const [see, how] of [[null, 'source-atop'], [cut, 'destination-out'], [add, 'source-over']]) if (see || how === 'source-atop') {
        f.data.set(colors); if (see) for (let n = 0; n < see.length; n++) f.data[n * 4 + 3] = see[n]; k.getContext('2d').putImageData(f, 0, 0); put(k, how);
      }
    }
    return { ...done, solid: !!own && pixels(canvas(w, h, c)).filter((v, i) => i % 4 === 3 && v < 128).length < w * h / 100 };
  }

  // ---------- the window ----------
  function draw() {
    const h = now(), before = trail.at(-2); if (!h) return;
    img.src = stillUrl(h); was.hidden = true; if (before) was.src = stillUrl(before);
    const n = trail.length - 1; $('#edDone').hidden = !n; go.disabled = !!job || !ready(); text.disabled = $('#edBack').disabled = !!job; $('#edAgain').disabled = !!job || !last;
    $('#edIdeas').innerHTML = editIdeas(h.prompt).map(t => `<button class="chip" type="button">${esc(t)}</button>`).join('');
  }
  function ready(p = 'ed') { // what is missing, if anything, in that window's own box (#edNeed…, the avatar's #avNeed…)
    const has = ckpts().length, add = addon();
    $(`#${p}Need`).hidden = !listed || !!(has && add);
    $(`#${p}NeedText`).textContent = !has ? 'This needs an Anima checkpoint, and none is in Forge’s folder.' : 'This needs an edit LoRA for Anima: a small file that teaches the checkpoint to change a picture. “Anima Edit” on CivitAI is one that works (350 MB, free; its license does not allow paid work).';
    $(`#${p}Get`).textContent = has ? 'Show it on CivitAI' : 'Open CivitAI';
    return !!(has && add);
  }
  // A checkpoint box (row: hidden with fewer than two): the picture's own first, for it changes the least around it; then the last one picked.
  function fillCkpt(sel, row, h) {
    const list = ckpts().map(bare), stem = v => String(v || '').replace(/\.(safetensors|ckpt|gguf)$/i, '');
    const fav = [h.model, store.get('edCkpt'), readForm().checkpoint, typeDefaults('anima').checkpoint].map(x => list.find(v => x && stem(v) === stem(x))).find(Boolean) || list[0] || '';
    fill(sel, list.map(v => [v, stem(v)]), fav); sel.value = fav; row.hidden = list.length < 2;
  }
  function open(h) {
    if (!canRedo(h)) return;
    if (mode === 'video') return toast('Leave Video first: the form holds Wan’s settings there', 'bad');
    if (!listed) return toast('Wait until Forge is connected: the model list is not loaded yet');
    trail = [h]; job = last = null; opened++; text.value = ''; say.textContent = ''; fillCkpt(ckpt, $('#edMore'), h); draw(); dlg.showModal(); text.focus();
  }
  // While a change is made: the dock's own words, and what to say when the job left without a picture (stopped, removed, failed).
  function watch() {
    clearInterval(timer);
    timer = setInterval(() => {
      if (!job) return clearInterval(timer);
      if (running?.id === job.id) say.textContent = $('#progText').textContent; else if (queue.some(j => j.id === job.id)) say.textContent = forgeUp ? 'Waiting for the pictures before it…' : 'Waiting for Forge…';
      else if (!job.came) { job = null; say.textContent = 'Stopped: nothing was changed.'; draw(); }
    }, 400);
  }
  async function run(from, words) {
    if (job) return; const mine = opened; job = {}; draw(); say.textContent = 'Getting ready…'; // {}: until the real one is there, so a double click starts one
    let j; try {
      j = await change(from, words, async (raw, small, pic) => {
        j.came = true; if (mine === opened) say.textContent = 'Putting it into the picture…';
        let msg = '', en = null;
        try {
          const { c, share, same, solid } = await paste(raw, small, pic);
          if (!same) msg = 'The checkpoint drew a whole new picture instead of changing this one, so it was thrown away. Try again, or say it another way.';
          else if (!share) msg = 'Nothing changed. Say it another way, shorter and one thing at a time.';
          else [en] = await api('/studio/edited', { method: 'POST', body: { file: from.file, time: from.time, words, png: c.toDataURL('image/png'), solid, priv: !!raw.incog } });
        } catch (e) { msg = 'Could not finish the change: ' + e.message; }
        await forget(raw);
        if (en) { D.history.unshift(en); showResult(en); if (en.error) toast(en.error, 'bad'); }
        if (job === j) job = null; if (mine !== opened) return; // the window shows another picture by now: this one is in the gallery
        if (en) { trail = [...trail.slice(0, trail.indexOf(from) + 1), en]; text.value = ''; }
        say.textContent = msg || 'Done. It is a new picture in your gallery.'; draw(); if (dlg.open) text.focus();
      });
    } catch (e) { toast(e.message, 'bad'); }
    if (mine === opened) { job = j || null; if (j) last = { from, words }; else say.textContent = ''; draw(); } // last, for Try again: this one, also when nothing came of it
    if (j) { start(j); if (job === j) watch(); }
  }
  go.onclick = () => { const w = text.value.trim(); if (!w) { say.textContent = 'Type what should change first.'; return text.focus(); } run(now(), w); };
  text.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); if (!go.disabled) go.click(); } };
  $('#edIdeas').onclick = e => { const b = e.target.closest('button'); if (b && !text.disabled) { text.value = b.textContent; text.focus(); } };
  $('#edBack').onclick = () => { if (job || trail.length < 2) return; const words = trail.pop().edited?.at(-1); last = words ? { from: now(), words } : null; say.textContent = 'One step back. The picture you left stays in the gallery.'; draw(); };
  $('#edAgain').onclick = () => { if (job || !last) return; run(last.from, last.words); };
  const peek = on => { if (trail.length > 1) was.hidden = !on; }, hold = $('#edHold');
  hold.onpointerdown = () => peek(true); for (const t of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) hold.addEventListener(t, () => peek(false));
  hold.onkeydown = e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); peek(true); } }; hold.onkeyup = () => peek(false);
  ckpt.onchange = () => store.set('edCkpt', ckpt.value);
  for (const b of [$('#edGet'), $('#avGet')]) b.onclick = () => { b.closest('dialog').close(); if (ckpts().length) window.Civitai.openId(2650553, 3089149); else show('civitai'); };
  dlg.addEventListener('close', () => { clearInterval(timer); for (const i of [img, was]) i.removeAttribute('src'); });
  document.addEventListener('click', e => { // in the Vary menus, under the preview and in an open picture
    const b = e.target.closest('.libmenu [data-edit]'); if (!b) return;
    const h = b.closest('#lightbox') ? lbItems[lbIndex] : shown; if (!h) return;
    if ($('#lightbox').open) $('#lightbox').close(); open(h);
  });
  window.Edit = { open, change, part, compare, forget, load, canvas, pixels, ckpts, bare, formFor, fillCkpt, ready }; // also for onepic.js and avatar.js
  (window.COMMANDS ||= []).push({ name: 'Say what to change', hint: 'Change a picture with words: clothes, hair, eyes, small things', keys: 'edit words instruct change outfit hair kimono glasses remove add',
    run: () => { const h = $('#lightbox').open ? lbItems[lbIndex] : shown; if (!canRedo(h)) return toast('Make or open a picture first'); if ($('#lightbox').open) $('#lightbox').close(); open(h); } });
}
