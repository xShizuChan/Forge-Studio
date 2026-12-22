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
// → { cols, rows, mask (0 / 255 per cell), d (how much each cell moved, 0 to 1), ch (the same per color, with its sign), share (0 to 1), shift: [r, g, b] (how b's colors moved as a whole, 0 to 255) }
export const middle = v => Float32Array.from(v).sort()[v.length >> 1] || 0;
export function changedCells(a, b, w, h, { cell = 8, lo = 0.05, hi = 0.12, least = 4, grow = 2 } = {}) {
  const cols = Math.floor(w / cell), rows = Math.floor(h / cell), n = cols * rows, ch = [0, 1, 2].map(() => new Float32Array(n)), mask = new Uint8Array(n), seen = new Uint8Array(n);
  for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) for (let c = 0; c < 3; c++) {
    let t = 0; for (let y = cy * cell; y < (cy + 1) * cell; y++) for (let x = 0, i = (y * w + cx * cell) * 4 + c; x < cell; x++, i += 4) t += b[i] - a[i];
    ch[c][cy * cols + cx] = t / (cell * cell * 255);
  }
  const shift = ch.map(middle).map(v => Math.abs(v) > 0.1 ? 0 : v), d = ch[0].map((_, i) => Math.max(...shift.map((s, c) => Math.abs(ch[c][i] - s)))), noise = middle(d); // over a tenth: most of the picture really changed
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
const GROUNDS = [[165, 205, 165], [165, 190, 225], [200, 200, 200]], NAMED = [/green|mint|lime|olive|emerald|jade/i, /blue|azure|sky|aqua|cyan|teal|water|\bic[ey]\b/i, /white|gr[ae]y|silver|platinum|pale|light|snow/i];
const farOff = (p, i, g) => Math.max(Math.abs(p[i] - g[0]), Math.abs(p[i + 1] - g[1]), Math.abs(p[i + 2] - g[2]));
export function groundOf(px, words = '') {
  const n = NAMED.map(t => t.test(words) ? px.length : 0); for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 128) for (const [k, g] of GROUNDS.entries()) if (farOff(px, i, g) < 45) n[k]++;
  return GROUNDS[n.indexOf(Math.min(...n))];
}
// What a change does to a see-through picture, as layers to put on it. was: the picture, part: the changed part of the model's answer (RGBA
// pixels, both w × h: the model's own size, there an edge is one or two pixels wide whatever the picture's size is), ground: the color it was
// made on. → { colors: part without that color, to paint inside the old outline; cut: how much of each pixel goes, where from the outside in
// there is only that color now (a hat taken off, an arm that moved); add: how much of colors to put on top: what stands beyond the old outline
// or in front of glass and smoke }. cut and add: 0 to 255 per pixel, null when there is nothing.
export function layers(was, part, w, h, ground = GROUNDS[0]) {
  const N = w * h, colors = part.slice(), add = new Uint8Array(N), cut = new Uint8Array(N), todo = [], specks = [], mixed = [], to = new Int32Array(N).fill(-1), share = new Float32Array(N);
  const A = n => was[n * 4 + 3], P = n => part[n * 4 + 3], off = (p, n) => farOff(p, n * 4, ground), far = n => P(n) > 64 ? off(part, n) : 0;
  const around = (n, fn) => { const x = n % w; if (x) fn(n - 1); if (x < w - 1) fn(n + 1); if (n >= w) fn(n - w); if (n + w < N) fn(n + w); };
  const take = (n, from, p = part) => { for (let k = 0; k < 3; k++) colors[n * 4 + k] = p[from * 4 + k]; };
  // A pixel beside nothing is partly that plain color: its neighbor further in says what color it really has, and how much of it is here.
  // → [that neighbor, 0 to 1] ([n, 1]: it is what it is, [n, 0]: only the plain color, a little uneven), or null: not beside nothing
  const edge = (n, nothing) => {
    const x = n % w, y = (n - x) / w; let best = far(n), from = n, beside = false, t = 0, len = 0;
    for (let v = Math.max(0, y - 2); v <= Math.min(h - 1, y + 2); v++) for (let u = Math.max(0, x - 2); u <= Math.min(w - 1, x + 2); u++) { const q = v * w + u, f = far(q); if (f > best) { best = f; from = q; } if (!beside && nothing(q)) beside = true; }
    if (!beside) return null; if (best < 40) return [n, 0]; if (from === n) return [n, 1];
    for (let k = 0; k < 3; k++) { const c = part[from * 4 + k] - ground[k]; t += (part[n * 4 + k] - ground[k]) * c; len += c * c; } t = Math.min(1, Math.max(0, t / len));
    for (let k = 0; k < 3; k++) if (Math.abs(part[n * 4 + k] - ground[k] - t * (part[from * 4 + k] - ground[k])) > 30) return [n, 1]; // no mix of the two: a white collar beside a dark line
    return [from, t];
  };
  const mixes = (n, e) => { if (e && e[0] !== n) { to[n] = e[0]; share[n] = e[1]; mixed.push(n); } };
  const clean = fn => { // that neighbor can be a mix itself: on to the first one that is not
    for (const n of mixed) { let r = n, t = 1; while (to[r] >= 0) { t *= share[r]; r = to[r]; } take(n, r, colors); fn(n, t); }
    for (const n of mixed) to[n] = -1; mixed.length = 0;
  };
  const empty = n => A(n) < 64 && far(n) < 13, plain = n => A(n) > 0 && P(n) > 128 && off(part, n) < 13, gone = n => plain(n) && off(was, n) * A(n) / 255 > 30; // gone: the model was shown something there
  const alpha = (x, y) => x >= 0 && y >= 0 && x < w && y < h ? A(y * w + x) : 0, added = (x, y) => x >= 0 && y >= 0 && x < w && y < h && !A(y * w + x) && P(y * w + x) > 0 && off(part, y * w + x) > 40;
  const seam = n => { // the old soft edge, and something new comes right after it, going outward: it is in the middle of that now
    const x = n % w, y = (n - x) / w, gx = alpha(x - 2, y) - alpha(x + 2, y), gy = alpha(x, y - 2) - alpha(x, y + 2), g = Math.hypot(gx, gy), at = k => [Math.round(x + gx / g * k), Math.round(y + gy / g * k)];
    for (let k = 1; g && k < 16; k++) if (!alpha(...at(k))) return added(...at(k)) || added(...at(k + 2)); return false;
  };
  for (let n = 0; n < N; n++) {
    if (!P(n)) continue; const a = A(n) / 255, i = n * 4;
    if (gone(n)) around(n, m => { if (!A(m) && !cut[n]) { cut[n] = 255; todo.push(n); } });
    if (!a && !(add[n] = Math.min(P(n), Math.max(0, off(part, n) - 12) * 8))) continue;
    const e = edge(n, empty);
    if (!a && e && !e[1]) add[n] = 0; if (!a || a === 1) { mixes(n, e); continue; }
    if (seam(n)) { add[n] = P(n); continue; }
    let moved = 0, fits = true; for (let k = 0; k < 3; k++) { const g = ground[k] * (1 - a), v = part[i + k]; moved = Math.max(moved, Math.abs(v - g - was[i + k] * a)); if (v < g - 25 || v > g + 255 * a + 25) fits = false; } // fits: some color, as see-through as before, looks like that
    if (moved < 12) take(n, n, was); // nothing happened here
    else if (e?.[1] && e[0] !== n) mixes(n, e);
    else if (!e && !fits && off(part, n) > 40) add[n] = P(n); // something new stands in front of glass or smoke
    else if (a < 0.2) take(n, n, was); else for (let k = 0; k < 3; k++) colors[i + k] = (part[i + k] - ground[k] * (1 - a)) / a;
  }
  clean((n, t) => { const a = A(n) / 255; if (!a) add[n] = Math.min(add[n], 255 * t); else if (a < 1 && t > a + 0.35) add[n] = Math.min(P(n), 255 * t); }); // the outline moved a little outward there
  const holes = todo.length > 0;
  for (let n; (n = todo.pop() ?? specks.pop()) !== undefined;) {
    if (cut[n] === 255) around(n, m => { if (cut[m] === 255) return; if (gone(m)) { cut[m] = 255; todo.push(m); } else if (plain(m)) specks.push(m); });
    else if (cut[n] !== 1) { // that color before the change too. A speck (a gray line) or a thin rim (a soft edge) goes along; more than that stays: a gray shirt, a glow
      const got = [n]; let touch = 0; cut[n] = 1; for (let q = 0; q < got.length; q++) { let t = false; around(got[q], m => { if (cut[m] === 255) t = true; else if (!cut[m] && plain(m)) { cut[m] = 1; got.push(m); } }); if (t) touch++; } // 1: looked at
      if (got.length < Math.max(64, N / 2000, touch * 5)) for (const m of got) { cut[m] = 255; todo.push(m); }
    }
  }
  if (holes) { for (let n = 0; n < N; n++) if (cut[n] < 255) { cut[n] = 0; if (A(n) && P(n) > 128) mixes(n, edge(n, q => cut[q] === 255)); } clean((n, t) => { cut[n] = 255 * (1 - t); }); } // what is left gets a soft edge
  // The outline's colors go on a little beyond it: enlarged, a pixel mixes with its neighbors.
  let rim = []; for (let n = 0; n < N; n++) if (A(n) && P(n)) around(n, m => { if (!A(m)) rim.push(n); });
  for (let k = 0, seen = new Uint8Array(N); k < 3; k++) { const next = []; for (const n of rim) around(n, m => { if (!A(m) && !add[m] && !seen[m]) { seen[m] = 1; take(m, n, colors); next.push(m); } }); rim = next; }
  return { colors, cut: holes ? cut : null, add: add.some(Boolean) ? add : null };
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
  const flat = (c, words) => { const x = c.getContext('2d'); c.ground = groundOf(pixels(c), words); x.globalCompositeOperation = 'destination-over'; x.fillStyle = `rgb(${c.ground})`; x.fillRect(0, 0, c.width, c.height); x.globalCompositeOperation = 'source-over'; return c; }; // under a see-through picture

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
    return { ...changedCells(was, is, small.width, small.height), same: likeness(was, is, small.width, small.height) > 0.35 };
  }
  // pic with the changed part of the answer pasted in, at pic's own size → { c, share, same, solid (it was see-through and is not anymore) }
  async function paste(raw, small, pic) {
    const ans = await load(stillUrl(raw)), m = compare(ans, small), { width: w, height: h } = small, c = canvas(pic.naturalWidth, pic.naturalHeight, pic), x = c.getContext('2d'), own = pixels(canvas(w, h, pic));
    const put = (k, how) => { x.globalCompositeOperation = how; x.drawImage(k, 0, 0, c.width, c.height); x.globalCompositeOperation = 'source-over'; };
    if (!own.some((v, i) => i % 4 === 3 && v < 255)) { put(part(ans, m, m.mask, c.width, c.height), 'source-over'); return { c, share: m.share, same: m.same, solid: false }; }
    const k = part(ans, m, m.mask, w, h), f = k.getContext('2d').getImageData(0, 0, w, h), { colors, cut, add } = layers(own, f.data, w, h, small.ground);
    for (const [see, how] of [[null, 'source-atop'], [cut, 'destination-out'], [add, 'source-over']]) if (see || how === 'source-atop') {
      f.data.set(colors); if (see) for (let n = 0; n < see.length; n++) f.data[n * 4 + 3] = see[n]; k.getContext('2d').putImageData(f, 0, 0); put(k, how);
    }
    return { c, share: m.share, same: m.same, solid: pixels(canvas(w, h, c)).filter((v, i) => i % 4 === 3 && v < 128).length < w * h / 100 };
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
