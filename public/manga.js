// Manga tab: comic and manga pages made of panels, speech bubbles and sound effects.
// A page is a tree of splits: each split cuts its part of the page in two along a line that may slant, and the leaves are the
// panels. Forge draws a panel (Text → Image with Create's model and settings, at the panel's shape), or it takes a picture from
// the gallery or a file. Bubbles sit on top. Everything is in page units (1000 wide), so one drawing makes the screen, the page
// thumbnails and the exported PNGs. The books are kept in studio-data.json (D.manga); their pictures stay in the gallery.
import { cardHead, cardNegative, blockText } from './cards.js';

// ---------- pure: layout, prompts, text, zip (test.mjs) ----------
export const W = 1000;
export const SIZES = {
  manga: { h: 1414, out: 1800, name: 'Manga page' },
  comic: { h: 1538, out: 1800, name: 'Comic book page' },
  post: { h: 1250, out: 1080, name: 'Social post (4:5)' },
  webtoon: { h: 3000, out: 800, name: 'Webtoon strip (long)' },
};
export const pageH = b => (SIZES[b.size] || SIZES.manga).h;
let seq = 0;
export const uid = () => Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 6);
export const panel = () => ({ id: uid(), pic: null, who: [], frame: '', angle: '', text: '' });
const S = (split, at, a, b, tilt = 0) => ({ id: uid(), split, at, tilt, a, b });
const col = n => n < 2 ? panel() : S('h', 1 / n, panel(), col(n - 1)); // n panels stacked, each as tall
const row = n => n < 2 ? panel() : S('v', 1 / n, panel(), row(n - 1)); // n side by side, each as wide
// Written left to right; a right-to-left book gets them mirrored.
export const TEMPLATES = {
  five: { name: 'Classic five', make: () => S('h', .3, S('v', .6, panel(), panel()), S('h', .5, panel(), S('v', .45, panel(), panel()))) },
  four: { name: 'Four', make: () => S('h', .5, row(2), row(2)) },
  six: { name: 'Six', make: () => S('h', 1 / 3, row(2), S('h', .5, row(2), row(2))) },
  three: { name: 'Three rows', make: () => col(3) },
  two: { name: 'Two rows', make: () => col(2) },
  splash: { name: 'One big panel', make: () => panel() },
  action: { name: 'Action', make: () => S('h', .36, S('v', .58, panel(), panel(), .14), S('h', .5, panel(), S('v', .42, panel(), panel(), -.12), -.07), .06) },
  focus: { name: 'Big and three', make: () => S('v', .56, panel(), col(3)) },
  koma: { name: '4-koma', make: () => S('v', .5, col(4), col(4)) },
};
// Right to left: the same layout seen in a mirror, so the first panel is at the top right.
export const mirror = n => !n.split ? n : n.split === 'v'
  ? { ...n, at: 1 - n.at, tilt: -n.tilt || 0, a: mirror(n.b), b: mirror(n.a) }
  : { ...n, tilt: -n.tilt || 0, a: mirror(n.a), b: mirror(n.b) };
// The panels in reading order: top before bottom; side by side, left first (right first in a right-to-left book).
export function leaves(n, rtl, out = []) {
  if (!n.split) out.push(n);
  else for (const c of n.split === 'v' && rtl ? [n.b, n.a] : [n.a, n.b]) leaves(c, rtl, out);
  return out;
}
// Pages for n pictures in one template → [{ n, tpl }]: as many panels per page as the template has. A last page with fewer pictures
// takes the layout with exactly that many panels (1 One big panel, 2 Two rows, 3 Three rows, 4 Four, 5 Classic five, 6 Six), so no
// panel is left empty when one fits.
const FIT = { 1: 'splash', 2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six' };
export function takePlan(n, tpl) {
  if (!TEMPLATES[tpl]) tpl = 'four';
  const per = leaves(TEMPLATES[tpl].make()).length, out = [];
  for (let left = n; left > 0; left -= per) { const k = Math.min(per, left); out.push({ n: k, tpl: k < per && FIT[k] || tpl }); }
  return out;
}
// Which layout a page has, by its shape (gaps, tilts); a page changed by hand matches none → a TEMPLATES key or ''
const shape = n => !n.split ? 'p' : `${n.split}${n.at.toFixed(3)}/${(n.tilt || 0).toFixed(3)}(${shape(n.a)},${shape(n.b)})`;
export const tplName = (root, rtl) => Object.keys(TEMPLATES).find(k => { const t = TEMPLATES[k].make(); return shape(rtl ? mirror(t) : t) === shape(root); }) || '';
// The layout for pictures that go in pages like this one: its own, else one with as many panels
export const tplLike = (root, rtl) => tplName(root, rtl) || FIT[leaves(root).length] || (leaves(root).length === 8 ? 'koma' : '');
export const findNode = (n, id) => !n ? null : n.id === id ? n : n.split ? findNode(n.a, id) || findNode(n.b, id) : null;
export const parentOf = (n, c) => !n?.split ? null : n.a === c || n.b === c ? n : parentOf(n.a, c) || parentOf(n.b, c);
// A new layout keeps the panels (pictures, characters, words) in reading order. lost: the ones that did not fit.
export function relayout(root, make, rtl) {
  const old = leaves(root, rtl), t = rtl ? mirror(make()) : make(), fresh = leaves(t, rtl);
  fresh.forEach((l, i) => old[i] && Object.assign(l, old[i]));
  return { root: t, lost: old.slice(fresh.length) };
}
// The part of a convex polygon where nx·x + ny·y ≤ c (one step of Sutherland–Hodgman).
export function clip(poly, nx, ny, c) {
  const out = [], f = p => nx * p[0] + ny * p[1] - c;
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length], fp = f(p), fq = f(q);
    if (fp <= 0) out.push(p);
    if (fp * fq < 0) { const t = fp / (fp - fq); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
  });
  return out;
}
export function bbox(poly) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of poly) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
// A split's line: through p, along d, with the unit normal n pointing to side b (right, or below). tilt slants it.
export function lineOf(s, poly) {
  const b = bbox(poly), t = s.tilt || 0, k = Math.hypot(1, t);
  return s.split === 'v' ? { p: [b.x + s.at * b.w, b.y + b.h / 2], d: [t, 1], n: [1 / k, -t / k] }
    : { p: [b.x + b.w / 2, b.y + s.at * b.h], d: [1, t], n: [-t / k, 1 / k] };
}
// Every panel's outline and every gap's line on a page: { panels: [{ leaf, poly }], gaps: [{ node, poly, line }] }
export function layout(root, h, margin, gap) {
  const panels = [], gaps = [];
  (function walk(n, poly) {
    if (poly.length < 3) return; // squeezed to nothing by the gaps
    if (!n.split) return void panels.push({ leaf: n, poly });
    const line = lineOf(n, poly), [nx, ny] = line.n, c = nx * line.p[0] + ny * line.p[1];
    gaps.push({ node: n, poly, line });
    walk(n.a, clip(poly, nx, ny, c - gap / 2));
    walk(n.b, clip(poly, -nx, -ny, -c - gap / 2));
  })(root, [[margin, margin], [W - margin, margin], [W - margin, h - margin], [margin, h - margin]]);
  return { panels, gaps };
}
// Where a dragged gap goes: the split's place (5–95 %) for a line through x, y.
export function atFor(s, poly, x, y) {
  const b = bbox(poly), t = s.tilt || 0;
  const at = s.split === 'v' ? (x - t * (y - b.y - b.h / 2) - b.x) / b.w : (y - t * (x - b.x - b.w / 2) - b.y) / b.h;
  return Math.min(.95, Math.max(.05, at));
}
export function inside(poly, x, y) {
  let r = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) r = !r;
  }
  return r;
}
// A picture covering a box, zoomed s ≥ 1 and moved by x, y in -1…1 (-1: its left or top edge shows): { x, y, w, h }
export function cover(iw, ih, box, s = 1, x = 0, y = 0) {
  const k = Math.max(box.w / iw, box.h / ih) * Math.max(1, s), w = iw * k, h = ih * k;
  return { x: box.x + (box.w - w) / 2 * (1 + x), y: box.y + (box.h - h) / 2 * (1 + y), w, h };
}
// The size Forge draws a panel at: the panel's shape (1:3 to 3:1) at about the pixels of Create's size, in steps of 64.
export function sizeFor(r, w, h) {
  r = Math.min(3, Math.max(1 / 3, r || 1));
  const area = Math.min(1600 ** 2, Math.max(512 ** 2, (w || 1024) * (h || 1024))), step = v => Math.max(256, Math.round(v / 64) * 64);
  return [step(Math.sqrt(area * r)), step(Math.sqrt(area / r))];
}
export const FRAMES = [['', 'Any'], ['wide shot, scenery', 'Wide: the whole place'], ['full body', 'Full body'], ['cowboy shot', 'Knees up'],
  ['upper body', 'Waist up'], ['portrait', 'Head and shoulders'], ['close-up, face focus', 'Close-up']];
export const ANGLES = [['', 'Straight on'], ['from above', 'From above'], ['from below', 'From below'], ['from side', 'From the side'],
  ['from behind', 'From behind'], ['dutch angle', 'Tilted'], ['pov', 'Through their eyes']];
const words = a => [...new Set(a.map(s => String(s || '').trim().replace(/^[,\s]+|[,\s]+$/g, '')).filter(Boolean))];
// A panel's prompt: the book's style words, each character (LoRA and trigger, outfit, expression), framing, camera, what happens.
export function panelPrompt(b, lf, cards, arch) {
  const who = lf.who.map(w => { const c = cards.find(x => x.id === w.id); return c && words([cardHead(c, arch),
    c.outfits?.[w.outfit] && blockText(c.outfits[w.outfit], arch), c.expressions?.[w.expr] && blockText(c.expressions[w.expr], arch)]).join(', '); });
  return words([b.style, ...who, lf.frame, lf.angle, lf.text]).join(', ');
}
export const panelNegative = (b, lf, cards, arch, base = '') =>
  words([b.negative ? '' : base, b.negative, ...lf.who.map(w => { const c = cards.find(x => x.id === w.id); return c && cardNegative(c, arch); })]).join(', ');
// Average over a square of 2r+1 pixels, cut off at the edges.
function boxBlur(src, w, h, r) {
  const pass = (from, n, lines, step, next) => {
    const to = new Float32Array(from.length);
    for (let l = 0; l < lines; l++) {
      const o = l * next; let sum = 0, cnt = 0;
      for (let i = 0; i < Math.min(r, n); i++) { sum += from[o + i * step]; cnt++; }
      for (let i = 0; i < n; i++) {
        if (i + r < n) { sum += from[o + (i + r) * step]; cnt++; }
        if (i - r - 1 >= 0) { sum -= from[o + (i - r - 1) * step]; cnt--; }
        to[o + i * step] = sum / cnt;
      }
    }
    return to;
  };
  return pass(pass(src, w, h, 1, w), h, w, w, 1);
}
// Printed manga: gray areas become soft-edged black dots on a 45° grid, and the drawing's own lines stay as they are (dots
// over fine lines turn faces and hatching into noise). g: brightness 0..1 per pixel; k: pixels per page unit.
export function screentone(g, w, h, k) {
  const pitch = Math.max(3, 4.5 * k), f = 2 * Math.PI / (pitch * Math.SQRT2), r = Math.max(1, Math.round(pitch * .6));
  const clamp = v => v < 0 ? 0 : v > 1 ? 1 : v, tone = boxBlur(g, w, h, r), busy = boxBlur(g.map((v, i) => Math.abs(v - tone[i])), w, h, r), out = new Float32Array(g.length);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const t = tone[i], line = clamp((g[i] - .5) * 1.15 + .5);
    const flat = clamp((.1 - busy[i]) / .06) * clamp((t - .12) / .08) * clamp((.96 - t) / .04); // 1: an even gray area, 0: lines, black or white
    const dot = clamp((2 * t - 1 - (Math.cos((x + y) * f) + Math.cos((x - y) * f)) / 2) * pitch * .45 + .5);
    out[i] = line + (dot - line) * flat;
  }
  return out;
}
// Text broken into lines no wider than max: at spaces, or between letters for a word too long (or a language without spaces).
export function wrap(c, text, max) {
  const out = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const tok of para.match(/\S+\s*/g) || []) {
      if (c.measureText(line + tok.trimEnd()).width <= max) { line += tok; continue; }
      if (line) { out.push(line.trimEnd()); line = ''; }
      if (c.measureText(tok.trimEnd()).width <= max) { line = tok; continue; }
      for (const ch of tok) { if (line && c.measureText(line + ch).width > max) { out.push(line.trimEnd()); line = ''; } line += ch; }
    }
    out.push(line.trimEnd());
  }
  return out;
}
const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
export function crc32(u8) { let c = ~0; for (const x of u8) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; }
// A .zip that keeps the files as they are (PNGs are compressed already): [{ name, data: Uint8Array }] → Uint8Array
export function zip(files, when = new Date()) {
  const enc = new TextEncoder(), parts = [], dir = [];
  const put = (n, fields) => { const v = new DataView(new ArrayBuffer(n)); for (const [at, x, four] of fields) four ? v.setUint32(at, x, true) : v.setUint16(at, x, true); return new Uint8Array(v.buffer); };
  const time = when.getHours() << 11 | when.getMinutes() << 5 | when.getSeconds() >> 1, date = (when.getFullYear() - 1980) << 9 | (when.getMonth() + 1) << 5 | when.getDate();
  let off = 0;
  for (const f of files) {
    const name = enc.encode(f.name), crc = crc32(f.data), n = f.data.length; // 0x800: the names are UTF-8
    parts.push(put(30, [[0, 0x04034b50, 1], [4, 20], [6, 0x800], [10, time], [12, date], [14, crc, 1], [18, n, 1], [22, n, 1], [26, name.length]]), name, f.data);
    dir.push(put(46, [[0, 0x02014b50, 1], [4, 20], [6, 20], [8, 0x800], [12, time], [14, date], [16, crc, 1], [20, n, 1], [24, n, 1], [28, name.length], [42, off, 1]]), name);
    off += 30 + name.length + n;
  }
  const size = dir.reduce((s, a) => s + a.length, 0), all = [...parts, ...dir, put(22, [[0, 0x06054b50, 1], [8, files.length], [10, files.length], [12, size, 1], [16, off, 1]])];
  const out = new Uint8Array(all.reduce((s, a) => s + a.length, 0));
  all.reduce((at, a) => (out.set(a, at), at + a.length), 0);
  return out;
}

if (globalThis.document) setup();

function setup() {
  const view = $('#manga'), cv = $('#mkCanvas'), stage = $('#mkStage'), insp = $('#mkInsp'), cx = cv.getContext('2d');
  const mctx = document.createElement('canvas').getContext('2d'); // measures bubble text
  let curBook = store.get('mkBook') || '', curPage = '', sel = null; // sel: { t: 'panel' | 'gap' | 'bubble', id }
  let scale = 1, dpr = 1, drag = null, hoverGap = '', lay = null, picGen = 0;
  const edCache = {}, pics = new Map(), takes = new Map(), hist = new Map(); // takes: pictures made for a panel this visit, to pick from
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const shownNow = () => view.classList.contains('on');

  // ---------- the books ----------
  const books = () => (D.manga ||= []);
  const book = () => books().find(b => b.id === curBook) || books()[0] || null;
  const page = (b = book()) => b && (b.pages.find(p => p.id === curPage) || b.pages[0]) || null;
  const rtl = (b = book()) => b?.dir === 'rtl';
  const layOf = (b, pg) => layout(pg.root, pageH(b), b.margin, b.gap);
  function newPage(b, t = 'five') { const r = TEMPLATES[t].make(); return { id: uid(), root: b.dir === 'rtl' ? mirror(r) : r, bubbles: [] }; }
  function newBook(name) {
    const b = { id: uid(), name, time: new Date().toISOString(), size: 'manga', dir: 'rtl', look: 'tone', style: 'monochrome, greyscale, comic',
      negative: '', font: { family: 'Comic Sans MS' }, margin: 40, gap: 18, border: 4, pages: [] };
    b.pages.push(newPage(b)); return b;
  }
  function tidy(b) { // a book from an older Studio or a hand-edited file: what is missing gets its default
    for (const [k, v] of Object.entries({ size: 'manga', dir: 'rtl', look: 'tone', style: '', negative: '', margin: 40, gap: 18, border: 4 })) if (b[k] === undefined) b[k] = v;
    b.font ||= { family: 'Comic Sans MS' }; b.pages ||= []; if (!b.pages.length) b.pages.push(newPage(b));
    for (const p of b.pages) p.bubbles ||= [];
  }
  function ensure() {
    if (!books().length) { const b = newBook('My first manga'); books().push(b); curBook = b.id; save(); }
    books().forEach(tidy);
    const b = book(); curBook = b.id; store.set('mkBook', curBook);
    if (!b.pages.some(p => p.id === curPage)) curPage = b.pages[0].id;
  }

  // ---------- saving and undo ----------
  let saveT = 0, saving = 0;
  function save() { clearTimeout(saveT); saveT = setTimeout(flush, 700); thumbs(); }
  function flush() { if (!saveT) return; clearTimeout(saveT); saveT = 0; saving++; persist('manga').catch(e => toast('Could not save your manga: ' + e.message, 'bad')).finally(() => saving--); }
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  addEventListener('pagehide', flush);
  // Closing or reloading right after a change: the browser asks first, so the save has time to finish (it may not outlive the page)
  addEventListener('beforeunload', e => { if (saveT || saving) { flush(); e.preventDefault(); e.returnValue = ''; } });
  const stack = b => hist.get(b.id) || hist.set(b.id, { back: [], fwd: [] }).get(b.id);
  function mark(b = book()) { if (!b) return; const h = stack(b); h.back.push({ t: Date.now(), s: JSON.stringify(b) }); if (h.back.length > 80) h.back.shift(); h.fwd.length = 0; syncUndo(); }
  let markAt = 0;
  const markSoon = () => { if (Date.now() - markAt > 900) mark(); markAt = Date.now(); }; // a burst of wheel turns or key presses is one step
  function undo(redo = false) {
    const b = book(); if (!b) return;
    const h = stack(b), from = redo ? h.fwd : h.back, to = redo ? h.back : h.fwd;
    if (!from.length) return toast(redo ? 'Nothing to redo' : 'Nothing to undo');
    const st = from.pop(), s = JSON.parse(st.s); to.push({ t: Date.now(), s: JSON.stringify(b) });
    // Undo is for your own changes: a picture Forge drew after that step stays in its panel
    const fresh = new Map(b.pages.flatMap(pg => leaves(pg.root)).filter(l => l.pic?.landed > st.t).map(l => [l.id, l.pic]));
    if (fresh.size) for (const pg of s.pages) for (const l of leaves(pg.root)) if (fresh.has(l.id)) l.pic = fresh.get(l.id);
    for (const k of Object.keys(b)) delete b[k];
    Object.assign(b, s); save(); renderAll();
  }
  function syncUndo() { const h = book() && stack(book()); $('#mkUndo').disabled = !h?.back.length; $('#mkRedo').disabled = !h?.fwd.length; }

  // ---------- pictures ----------
  function picOf(pc) {
    let r = pics.get(pc.file);
    if (r?.bad && Date.now() - r.badAt > 1e4) r = null; // missing: look again now and then (Studio may have been restarting)
    if (!r) {
      const img = new Image(); r = { img, ok: false, bad: false };
      r.p = new Promise(done => { img.onload = () => { r.ok = true; done(); }; img.onerror = () => { r.bad = true; r.badAt = Date.now(); done(); }; }).then(() => { picGen++; later(); thumbs(); });
      img.src = imgUrl(pc.file, pc.time); pics.set(pc.file, r);
    }
    return r;
  }
  const prune = () => { // only the open book's pictures stay loaded
    const keep = new Set((book()?.pages || []).flatMap(pg => leaves(pg.root)).filter(l => l.pic).map(l => l.pic.file));
    for (const f of pics.keys()) if (!keep.has(f)) pics.delete(f);
  };
  // Jobs for a panel still waiting or running (app.js's queue): the panel shows it, and Draw all skips it.
  const busyCount = id => [running, ...queue].filter(j => j?.manga?.leaf === id).reduce((s, j) => s + Math.max(0, j.count - j.done), 0);
  let incogTold = false;
  async function place(ids, en, job = false) { // → true when the picture is in the panel (else a message said why)
    // an unsaved picture stays unsaved (save the ones you like in the Gallery): Studio keeps those in a panel when it restarts (server.mjs)
    const b = books().find(x => x.id === ids.book), pg = b?.pages.find(p => p.id === ids.page), lf = pg && findNode(pg.root, ids.leaf);
    if (!lf || lf.split) { toast('That panel is gone: the picture is in the Gallery'); return false; }
    const old = lf.pic && D.history.find(h => h.file === lf.pic.file), tk = takes.get(lf.id) || [];
    if (old && !tk.includes(old)) takes.set(lf.id, [old, ...tk]); // the one it had stays a click away
    if (!job) mark(b); // a picture from Forge is not an undo step (see undo)
    lf.pic = { file: en.file, time: en.time, x: 0, y: 0, s: 1, ...(job && { landed: Date.now() }) };
    if (en.incog && !incogTold) { incogTold = true; toast('Incognito: this picture is not saved, so the panel is empty again after Studio restarts'); }
    save(); if (b === book() && pg === page(b)) { draw(); if (sel?.id === lf.id) { syncPic(); syncTakes(); } }
    return true;
  }
  async function got(ids, entries, first) {
    const ens = entries.filter(en => en.file && !en.error && !isVid(en)); if (!ens.length) return;
    takes.set(ids.leaf, [...(takes.get(ids.leaf) || []), ...ens]);
    if (first) await place(ids, ens[0], true); else if (sel?.id === ids.leaf) syncTakes();
  }
  const imgOf = url => new Promise((ok, bad) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => bad(new Error('the picture could not be read')); im.src = url; });
  async function fromFile(file, ids) {
    if (!file?.type.startsWith('image/')) return toast('That is not a picture', 'bad');
    const url = URL.createObjectURL(file);
    try {
      const im = await imgOf(url), k = Math.min(1, 2048 / Math.max(im.naturalWidth, im.naturalHeight)); // a panel never needs more
      const c = Object.assign(document.createElement('canvas'), { width: Math.round(im.naturalWidth * k), height: Math.round(im.naturalHeight * k) });
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      const en = await api('/studio/sheet', { method: 'POST', body: { png: c.toDataURL('image/png'), title: 'Manga panel: ' + file.name, priv: incog } });
      D.history.unshift(en); await place(ids, en);
    } catch (e) { toast('Could not use that picture: ' + e.message, 'bad'); }
    finally { URL.revokeObjectURL(url); }
  }

  // ---------- drawing ----------
  const trace = (c, poly) => { c.beginPath(); poly.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); };
  // Black and white: gray, or screentone. k: pixels per page unit.
  function screen(c, w, h, look, k) {
    const d = c.getImageData(0, 0, w, h), p = d.data, g = new Float32Array(w * h);
    for (let i = 0; i < g.length; i++) g[i] = (.299 * p[i * 4] + .587 * p[i * 4 + 1] + .114 * p[i * 4 + 2]) / 255;
    const out = look === 'tone' ? screentone(g, w, h, k) : g;
    for (let i = 0; i < g.length; i++) p[i * 4] = p[i * 4 + 1] = p[i * 4 + 2] = out[i] * 255;
    c.putImageData(d, 0, 0);
  }
  // The paper and the pictures with the look applied; the editor keeps the last one (cache) while only bubbles move.
  function base(b, panels, k, w, h, look, cache) {
    const key = cache && JSON.stringify([look, k, w, h, picGen, panels.map(p => [p.poly, p.leaf.pic])]);
    if (cache?.key === key) return cache.cv;
    const cnv = cache?.cv?.width === w && cache.cv.height === h ? cache.cv : Object.assign(document.createElement('canvas'), { width: w, height: h });
    const c = cnv.getContext('2d', { willReadFrequently: true });
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.setTransform(k, 0, 0, k, 0, 0);
    for (const { leaf, poly } of panels) {
      const r = leaf.pic && picOf(leaf.pic); if (!r?.ok) continue;
      const f = cover(r.img.naturalWidth, r.img.naturalHeight, bbox(poly), leaf.pic.s, leaf.pic.x, leaf.pic.y);
      c.save(); trace(c, poly); c.clip(); c.drawImage(r.img, f.x, f.y, f.w, f.h); c.restore();
    }
    if (look !== 'color') screen(c, w, h, look, k);
    if (cache) Object.assign(cache, { key, cv: cnv });
    return cnv;
  }
  // A page at k pixels per page unit. under(L): the editor's marks between the pictures and the borders.
  function paint(c, b, pg, k, { look = b.look, cache = null, under } = {}) {
    const L = layOf(b, pg), w = c.canvas.width, h = c.canvas.height;
    c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(base(b, L.panels, k, w, h, look, cache), 0, 0); c.setTransform(k, 0, 0, k, 0, 0);
    under?.(L);
    if (b.border > 0) { c.save(); c.lineWidth = b.border; c.strokeStyle = '#000'; c.lineJoin = 'miter'; for (const p of L.panels) { trace(c, p.poly); c.stroke(); } c.restore(); }
    for (const bb of pg.bubbles) drawBubble(c, bb, b);
    return L;
  }

  // ---------- bubbles ----------
  const KINDS = { speech: 'Speech', thought: 'Thought', shout: 'Shout', whisper: 'Whisper', box: 'Narration', sfx: 'Sound effect' };
  const FIT = { speech: .72, thought: .64, shout: .6, whisper: .72, box: .9 }; // how much of a bubble's width the text may take
  const SAY = { speech: 'Hello!', thought: 'Hmm…', shout: 'WHAT?!', whisper: 'psst…', box: 'Meanwhile…', sfx: 'BAM!' };
  const tailed = bb => !['box', 'sfx'].includes(bb.kind);
  const familyOf = (bb, b) => bb.font || b.font.family || 'Comic Sans MS';
  const fontOf = (bb, b) => `${bb.italic ? 'italic ' : ''}${bb.bold ? 'bold ' : ''}${bb.size}px "${familyOf(bb, b)}", "Comic Sans MS", sans-serif`;
  // Its lines and size: the text decides the height; w is the most it may be wide (short words make a smaller bubble).
  function shape(bb, b) {
    mctx.font = fontOf(bb, b);
    if (bb.kind === 'sfx') {
      const lines = String(bb.text || ' ').split('\n'), tw = Math.max(...lines.map(l => mctx.measureText(l).width));
      return { lines, lh: bb.size * 1.02, w: tw + bb.size * .5, h: lines.length * bb.size * 1.02 + bb.size * .35 };
    }
    const fit = FIT[bb.kind], lines = wrap(mctx, bb.text || ' ', bb.w * fit), lh = bb.size * 1.2, th = lines.length * lh;
    const tw = Math.max(...lines.map(l => mctx.measureText(l).width));
    if (bb.kind === 'box') return { lines, lh, w: Math.min(bb.w, tw + bb.size * 1.4), h: th + bb.size * .9 };
    return { lines, lh, w: Math.min(bb.w, tw / fit + bb.size * .8), h: th * (bb.kind === 'thought' ? 1.6 : 1.45) + bb.size * .9 };
  }
  function drawBubble(c, bb, b) {
    const m = shape(bb, b), a = m.w / 2, e = m.h / 2, lw = Math.max(1.6, bb.size * .1);
    c.save(); c.lineJoin = 'round'; c.lineWidth = lw; c.strokeStyle = '#111'; c.fillStyle = '#fff'; c.font = fontOf(bb, b); c.textAlign = 'center'; c.textBaseline = 'middle';
    const ys = m.lines.map((l, i) => (i - (m.lines.length - 1) / 2) * m.lh);
    if (bb.kind === 'sfx') { // lettering: a dark rim, a white rim, then the letters
      c.translate(bb.x, bb.y); c.rotate((bb.rot || 0) * Math.PI / 180);
      c.lineWidth = bb.size * .3; m.lines.forEach((l, i) => c.strokeText(l, 0, ys[i]));
      c.lineWidth = bb.size * .16; c.strokeStyle = '#fff'; m.lines.forEach((l, i) => c.strokeText(l, 0, ys[i]));
      c.fillStyle = bb.color || '#111'; m.lines.forEach((l, i) => c.fillText(l, 0, ys[i]));
      return c.restore();
    }
    const dx = bb.tail ? bb.tail.x - bb.x : 0, dy = bb.tail ? bb.tail.y - bb.y : 0;
    const tip = tailed(bb) && bb.tail && (dx / a) ** 2 + (dy / e) ** 2 > 1.1 ? bb.tail : null, t = Math.atan2(dy / e, dx / a); // t: where the tail leaves the oval
    if (bb.kind === 'thought') { // a cloud: overlapping circles drawn as one outline (wide line, then filled over), little ones trailing off
      const n = Math.max(9, Math.round((a + e) * Math.PI / (bb.size * 1.7))), r = (a + e) * Math.PI * .86 / n * .62;
      c.beginPath(); c.ellipse(bb.x, bb.y, a * .86, e * .86, 0, 0, 2 * Math.PI);
      for (let i = 0; i < n; i++) { const u = i * 2 * Math.PI / n, x = bb.x + a * .86 * Math.cos(u), y = bb.y + e * .86 * Math.sin(u); c.moveTo(x + r, y); c.arc(x, y, r, 0, 2 * Math.PI); }
      c.lineWidth = lw * 2; c.stroke(); c.fill(); c.lineWidth = lw;
      if (tip) {
        const sx = bb.x + a * Math.cos(t), sy = bb.y + e * Math.sin(t);
        [[.3, .42], [.6, .3], [.9, .18]].forEach(([f, s]) => { c.beginPath(); c.arc(sx + (tip.x - sx) * f, sy + (tip.y - sy) * f, bb.size * s, 0, 2 * Math.PI); c.fill(); c.stroke(); });
      }
    } else {
      c.beginPath();
      if (bb.kind === 'box') c.rect(bb.x - a, bb.y - e, m.w, m.h);
      else if (bb.kind === 'shout') { // a spiky edge; the spike nearest the speaker becomes the tail
        const n = Math.max(10, Math.round((a + e) * Math.PI / (bb.size * 1.15))), pts = [];
        for (let i = 0; i < n * 2; i++) { const u = i * Math.PI / n, k = i % 2 ? .9 : 1.14; pts.push([bb.x + a * k * Math.cos(u), bb.y + e * k * Math.sin(u)]); }
        if (tip) { const i = 2 * Math.round(((t + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI / n)) % (n * 2); pts[i] = [tip.x, tip.y]; }
        pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath();
      } else if (tip) { // the oval, open where the tail leaves it
        const half = clamp(Math.min(a, e) * .28 / Math.hypot(a * Math.sin(t), e * Math.cos(t)), .08, .5);
        c.ellipse(bb.x, bb.y, a, e, 0, t + half, t - half + 2 * Math.PI); c.lineTo(tip.x, tip.y); c.closePath();
      } else c.ellipse(bb.x, bb.y, a, e, 0, 0, 2 * Math.PI);
      if (bb.kind === 'whisper') c.setLineDash([lw * 2.4, lw * 1.8]);
      c.fill(); c.stroke(); c.setLineDash([]);
    }
    c.fillStyle = bb.color || '#111'; m.lines.forEach((l, i) => c.fillText(l, bb.x, bb.y + ys[i]));
    c.restore();
  }
  function handles(bb, m) {
    if (bb.kind === 'sfx') { const r = (bb.rot || 0) * Math.PI / 180; return { size: { x: bb.x + Math.cos(r) * m.w / 2, y: bb.y + Math.sin(r) * m.w / 2 }, tail: null }; }
    return { size: { x: bb.x + m.w / 2, y: bb.y }, tail: tailed(bb) && bb.tail };
  }
  function inBubble(bb, m, p) {
    let dx = p.x - bb.x, dy = p.y - bb.y;
    if (bb.kind === 'sfx' && bb.rot) { const r = -bb.rot * Math.PI / 180; [dx, dy] = [dx * Math.cos(r) - dy * Math.sin(r), dx * Math.sin(r) + dy * Math.cos(r)]; }
    return Math.abs(dx) <= m.w / 2 && Math.abs(dy) <= m.h / 2;
  }

  // ---------- the editor ----------
  let raf = 0;
  const later = () => { raf ||= requestAnimationFrame(() => { raf = 0; draw(); }); };
  function fit() {
    const b = book(); if (!b || !shownNow()) return;
    const H = pageH(b); if (!stage.clientWidth) return;
    const avW = Math.max(160, stage.clientWidth - 28), avH = Math.max(160, stage.clientHeight - 28); // inside the scrollbar, if any
    const s = b.size === 'webtoon' ? Math.min(avW / W, 1) : Math.min(avW / W, avH / H), cw = Math.round(W * s), ch = Math.round(H * s);
    dpr = Math.min(2, devicePixelRatio || 1); scale = cw / W;
    cv.style.width = cw + 'px'; cv.style.height = ch + 'px';
    const bw = Math.round(cw * dpr), bh = Math.round(ch * dpr); if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; }
    draw();
  }
  new ResizeObserver(() => fit()).observe(stage);
  function selected() {
    const b = book(), pg = page(b); if (!sel || !pg) return null;
    if (sel.t === 'bubble') { const o = pg.bubbles.find(x => x.id === sel.id); return o && { t: 'bubble', obj: o }; }
    const L = layOf(b, pg);
    if (sel.t === 'panel') { const p = L.panels.find(x => x.leaf.id === sel.id); return p && { t: 'panel', obj: p.leaf, poly: p.poly }; }
    const g = L.gaps.find(x => x.node.id === sel.id); return g && { t: 'gap', obj: g.node, poly: g.poly, g };
  }
  function draw() {
    const b = book(), pg = page(b); if (!pg || !shownNow() || !cv.width) return;
    const px = 1 / scale, acc = getComputedStyle(cv).color || '#e7669f', order = leaves(pg.root, rtl(b)), it = selected();
    cx.save();
    lay = paint(cx, b, pg, scale * dpr, { cache: edCache, under: L => { // empty, missing, loading or busy panels say so
      cx.save(); cx.font = `${13 * px}px system-ui, sans-serif`; cx.textAlign = 'center'; cx.textBaseline = 'middle';
      for (const { leaf, poly } of L.panels) {
        const r = leaf.pic && picOf(leaf.pic), busy = busyCount(leaf.id); if (r?.ok && !busy) continue;
        const bx = bbox(poly), msg = busy ? (running?.manga?.leaf === leaf.id ? 'Drawing…' : 'Waiting in the queue…') : r?.bad ? 'Picture not found'
          : r ? 'Loading…' : leaf.text.trim() || leaf.who.length ? 'Ready: press Draw it' : 'Click to set up';
        trace(cx, poly); cx.fillStyle = busy ? 'rgba(255, 255, 255, .72)' : 'rgba(120, 120, 140, .1)'; cx.fill();
        cx.fillStyle = '#6f6f7d'; cx.fillText(msg, bx.x + bx.w / 2, bx.y + bx.h / 2);
      }
      cx.restore();
    } });
    // reading order: a number in each panel's first corner
    cx.font = `bold ${11 * px}px system-ui, sans-serif`; cx.textAlign = 'center'; cx.textBaseline = 'middle';
    order.forEach((leaf, i) => {
      const p = lay.panels.find(q => q.leaf === leaf); if (!p) return;
      const bx = bbox(p.poly), right = rtl(b), v = p.poly.reduce((m, q) => (right ? bx.x + bx.w - q[0] : q[0] - bx.x) + q[1] - bx.y < (right ? bx.x + bx.w - m[0] : m[0] - bx.x) + m[1] - bx.y ? q : m);
      const x = v[0] + (right ? -16 : 16) * px, y = v[1] + 16 * px;
      cx.beginPath(); cx.arc(x, y, 10 * px, 0, 2 * Math.PI); cx.fillStyle = 'rgba(20, 20, 28, .62)'; cx.fill(); cx.fillStyle = '#fff'; cx.fillText(i + 1, x, y + .5 * px);
    });
    for (const g of lay.gaps) if (g.node.id === hoverGap || it?.obj === g.node) { // the gap under the mouse, or picked
      cx.save(); trace(cx, g.poly); cx.clip(); const [x, y] = g.line.p, [dx, dy] = g.line.d;
      cx.beginPath(); cx.moveTo(x - dx * 4000, y - dy * 4000); cx.lineTo(x + dx * 4000, y + dy * 4000);
      cx.globalAlpha = it?.obj === g.node ? .6 : .3; cx.strokeStyle = acc; cx.lineWidth = Math.max(b.gap, 6 * px); cx.stroke(); cx.restore();
    }
    if (it?.t === 'panel') { trace(cx, it.poly); cx.lineWidth = 3 * px; cx.strokeStyle = acc; cx.stroke(); }
    if (it?.t === 'bubble') {
      const bb = it.obj, m = shape(bb, b), hd = handles(bb, m), s = 6 * px;
      cx.save(); cx.translate(bb.x, bb.y); if (bb.kind === 'sfx') cx.rotate((bb.rot || 0) * Math.PI / 180);
      cx.setLineDash([5 * px, 4 * px]); cx.strokeStyle = acc; cx.lineWidth = 1.5 * px; cx.strokeRect(-m.w / 2 - 4 * px, -m.h / 2 - 4 * px, m.w + 8 * px, m.h + 8 * px); cx.restore();
      cx.fillStyle = '#fff'; cx.strokeStyle = acc; cx.lineWidth = 2 * px;
      cx.fillRect(hd.size.x - s, hd.size.y - s, 2 * s, 2 * s); cx.strokeRect(hd.size.x - s, hd.size.y - s, 2 * s, 2 * s);
      if (hd.tail) { cx.beginPath(); cx.arc(hd.tail.x, hd.tail.y, 7 * px, 0, 2 * Math.PI); cx.fill(); cx.stroke(); }
    }
    cx.restore();
  }
  const at = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale }; };
  function hit(p) {
    const b = book(), pg = page(b), px = 1 / scale, L = layOf(b, pg), it = selected(), near = (q, r) => q && Math.hypot(p.x - q.x, p.y - q.y) <= r * px;
    if (it?.t === 'bubble') { const hd = handles(it.obj, shape(it.obj, b)); if (near(hd.tail, 10)) return { t: 'tail', bb: it.obj }; if (near(hd.size, 10)) return { t: 'size', bb: it.obj }; }
    for (let i = pg.bubbles.length - 1; i >= 0; i--) if (inBubble(pg.bubbles[i], shape(pg.bubbles[i], b), p)) return { t: 'bubble', bb: pg.bubbles[i] };
    let best = null;
    for (const g of L.gaps) {
      const d = Math.abs((p.x - g.line.p[0]) * g.line.n[0] + (p.y - g.line.p[1]) * g.line.n[1]);
      if (d <= b.gap / 2 + 6 * px && inside(g.poly, p.x, p.y) && !(best?.d < d)) best = { t: 'gap', g, d };
    }
    if (best) return best;
    const pn = L.panels.find(q => inside(q.poly, p.x, p.y));
    return pn ? { t: 'panel', pn } : null;
  }
  const cursorFor = h => !h ? 'default' : h.t === 'bubble' ? 'move' : h.t === 'tail' ? 'crosshair' : h.t === 'size' ? 'ew-resize'
    : h.t === 'gap' ? (h.g.node.split === 'v' ? 'col-resize' : 'row-resize') : sel?.id === h.pn.leaf.id && h.pn.leaf.pic ? 'grab' : 'pointer';
  cv.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !page()) return;
    const p = at(e), h = hit(p), was = sel?.id;
    drag = { h, p0: p, moved: false };
    if (!h) sel = null;
    else if (h.t === 'bubble') { sel = { t: 'bubble', id: h.bb.id }; drag.o = { x: h.bb.x, y: h.bb.y, tail: h.bb.tail && { ...h.bb.tail } }; }
    else if (h.t === 'size') drag.o = { size: h.bb.size, d: Math.max(1, Math.hypot(p.x - h.bb.x, p.y - h.bb.y)) };
    else if (h.t === 'gap') sel = { t: 'gap', id: h.g.node.id };
    else if (h.t === 'panel') { drag.pan = was === h.pn.leaf.id && !!h.pn.leaf.pic; sel = { t: 'panel', id: h.pn.leaf.id }; drag.o = h.pn.leaf.pic && { ...h.pn.leaf.pic }; }
    if (sel?.id !== was) renderInsp();
    cv.setPointerCapture(e.pointerId); draw(); // the click itself puts the keyboard here (tabindex), with no focus ring
  });
  cv.addEventListener('pointermove', e => {
    const p = at(e);
    if (!drag) { const h = hit(p), g = h?.t === 'gap' ? h.g.node.id : ''; cv.style.cursor = cursorFor(h); if (g !== hoverGap) { hoverGap = g; draw(); } return; }
    const h = drag.h; if (!h || (!drag.moved && Math.hypot(p.x - drag.p0.x, p.y - drag.p0.y) * scale < 3)) return;
    if (h.t === 'panel' && !drag.pan) return;
    if (!drag.moved) { drag.moved = true; mark(); }
    const dx = p.x - drag.p0.x, dy = p.y - drag.p0.y;
    if (h.t === 'bubble') { h.bb.x = drag.o.x + dx; h.bb.y = drag.o.y + dy; } // the tail's tip stays on the speaker
    else if (h.t === 'tail') h.bb.tail = { x: p.x, y: p.y };
    else if (h.t === 'size') { if (h.bb.kind === 'sfx') h.bb.size = clamp(Math.round(drag.o.size * Math.hypot(p.x - h.bb.x, p.y - h.bb.y) / drag.o.d), 10, 240); else h.bb.w = clamp(Math.round(2 * Math.abs(p.x - h.bb.x)), 60, 900); }
    else if (h.t === 'gap') h.g.node.at = atFor(h.g.node, h.g.poly, p.x, p.y);
    else if (h.t === 'panel') {
      const box = bbox(h.pn.poly), r = picOf(h.pn.leaf.pic); if (!r.ok) return;
      const f = cover(r.img.naturalWidth, r.img.naturalHeight, box, drag.o.s), pc = h.pn.leaf.pic;
      if (f.w > box.w + .5) pc.x = clamp(drag.o.x + dx / ((box.w - f.w) / 2), -1, 1);
      if (f.h > box.h + .5) pc.y = clamp(drag.o.y + dy / ((box.h - f.h) / 2), -1, 1);
    }
    draw();
  });
  const endDrag = () => { if (drag?.moved) { save(); if (drag.h.t === 'size') syncField('mkSize', drag.h.bb.size); } drag = null; };
  cv.addEventListener('pointerup', endDrag); cv.addEventListener('pointercancel', endDrag);
  cv.addEventListener('pointerleave', () => { if (!drag && hoverGap) { hoverGap = ''; draw(); } });
  cv.addEventListener('dblclick', e => { const h = hit(at(e)); if (h?.t === 'bubble') $('#mkBText')?.select(); else if (h?.t === 'panel') $('#mkText')?.focus(); });
  cv.addEventListener('wheel', e => { // a picked bubble: its text size; a picked panel: its picture's zoom. Elsewhere the page scrolls.
    const h = hit(at(e)), it = selected(), f = Math.exp(-e.deltaY * .0015); if (!h || !it) return;
    if (h.t === 'bubble' && h.bb === it.obj) { e.preventDefault(); markSoon(); h.bb.size = clamp(Math.round(h.bb.size * f), 10, h.bb.kind === 'sfx' ? 240 : 120); syncField('mkSize', h.bb.size); }
    else if (h.t === 'panel' && h.pn.leaf === it.obj && it.obj.pic) { e.preventDefault(); markSoon(); it.obj.pic.s = clamp(it.obj.pic.s * f, 1, 4); syncField('mkZoom', it.obj.pic.s, it.obj.pic.s.toFixed(2) + '×'); }
    else return;
    save(); draw();
  }, { passive: false });
  cv.addEventListener('dragover', e => e.preventDefault());
  // A picture dropped beside the page: the browser would open it in place of Studio
  view.addEventListener('dragover', e => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
  view.addEventListener('drop', e => { if (!e.defaultPrevented && e.dataTransfer?.types.includes('Files')) { e.preventDefault(); toast('Drop a picture file on a panel'); } });
  cv.addEventListener('drop', e => {
    e.preventDefault(); const p = at(e), b = book(), pg = page(b), pn = layOf(b, pg).panels.find(q => inside(q.poly, p.x, p.y));
    const file = [...e.dataTransfer.files].find(f => f.type.startsWith('image/'));
    if (!pn || !file) return toast('Drop a picture file on a panel');
    fromFile(file, { book: b.id, page: pg.id, leaf: pn.leaf.id });
  });
  document.addEventListener('keydown', e => {
    if (!shownNow() || $('dialog[open]') || e.altKey) return;
    const k = e.key.toLowerCase(), typing = e.target.closest?.('input, textarea, select, [contenteditable]');
    if ((e.ctrlKey || e.metaKey) && (k === 'z' || k === 'y')) { if (!typing) { e.preventDefault(); undo(k === 'y' || e.shiftKey); } return; }
    if (typing || e.ctrlKey || e.metaKey) return;
    const it = selected();
    if (k === 'escape' && sel) { sel = null; draw(); renderInsp(); }
    else if ((k === 'delete' || k === 'backspace') && it?.t === 'bubble') { e.preventDefault(); delBubble(it.obj); }
    else if (it?.t === 'bubble' && k.startsWith('arrow')) {
      e.preventDefault(); markSoon(); const d = e.shiftKey ? 10 : 2, bb = it.obj;
      bb.x += k === 'arrowleft' ? -d : k === 'arrowright' ? d : 0; bb.y += k === 'arrowup' ? -d : k === 'arrowdown' ? d : 0; save(); draw();
    }
  });

  // ---------- changes ----------
  function replaceNode(pg, node, by) { const p = parentOf(pg.root, node); if (!p) pg.root = by; else p[p.a === node ? 'a' : 'b'] = by; }
  function split(lf, dir) { // the new panel comes after this one in reading order
    const pg = page(); mark(); const nu = panel();
    replaceNode(pg, lf, dir === 'v' && rtl() ? S('v', .5, nu, lf) : S(dir, .5, lf, nu));
    sel = { t: 'panel', id: nu.id }; save(); renderPage();
  }
  function useTemplate(k) {
    const b = book(), pg = page(b); mark();
    const r = relayout(pg.root, TEMPLATES[k].make, rtl(b)), lost = r.lost.filter(l => l.pic || l.text.trim() || l.who.length).length;
    pg.root = r.root; sel = null; save(); renderPage();
    if (lost) toast(`${plural(lost, 'panel')} with work in ${lost > 1 ? 'them' : 'it'} did not fit this layout: Undo (Ctrl+Z) brings ${lost > 1 ? 'them' : 'it'} back`);
  }
  function flipBook(b) { // reading direction changed: pages mirrored, each bubble keeps its place in its panel
    for (const pg of b.pages) {
      const before = layOf(b, pg).panels; pg.root = mirror(pg.root);
      const after = new Map(layOf(b, pg).panels.map(p => [p.leaf.id, bbox(p.poly)]));
      for (const bb of pg.bubbles) {
        const p = before.find(q => inside(q.poly, bb.x, bb.y)), to = p && after.get(p.leaf.id), from = p && bbox(p.poly);
        const dx = to ? to.x - from.x : W - 2 * bb.x, dy = to ? to.y - from.y : 0;
        bb.x += dx; bb.y += dy; if (bb.tail) { bb.tail.x += dx; bb.tail.y += dy; }
      }
    }
  }
  function addBubble(kind) {
    const b = book(), pg = page(b); if (!pg) return;
    const it = selected(), box = it?.t === 'panel' ? bbox(it.poly) : { x: 0, y: 0, w: W, h: pageH(b) };
    const bb = { id: uid(), kind, x: Math.round(box.x + box.w / 2), y: Math.round(box.y + box.h * (kind === 'box' ? .12 : .3)), w: kind === 'box' ? 320 : 260, text: SAY[kind],
      font: '', size: kind === 'sfx' ? 72 : 26, bold: kind === 'shout' || kind === 'sfx', italic: false, color: '#111111', tail: null, rot: kind === 'sfx' ? -8 : 0 };
    if (tailed(bb)) bb.tail = { x: bb.x + (rtl(b) ? 40 : -40), y: bb.y + 120 };
    mark(); pg.bubbles.push(bb); sel = { t: 'bubble', id: bb.id }; save(); draw(); renderInsp();
    $('#mkBText')?.select();
  }
  function delBubble(bb) { const pg = page(); mark(); pg.bubbles.splice(pg.bubbles.indexOf(bb), 1); sel = null; save(); draw(); renderInsp(); }
  function setKind(bb, k) {
    if (bb.kind === k) return; mark();
    if (k === 'sfx' && bb.size < 40) bb.size = 72; else if (bb.kind === 'sfx' && k !== 'sfx' && bb.size > 48) bb.size = 26;
    bb.kind = k; if (tailed(bb) && !bb.tail) bb.tail = { x: bb.x - 40, y: bb.y + 120 };
    save(); draw(); renderInsp();
  }
  function renew(n) { n.id = uid(); if (n.split) { renew(n.a); renew(n.b); } return n; } // a copied page gets its own ids
  async function toInpaint(lf) {
    show('create'); setMode('inpaint'); await window.Inpaint.setImage(imgUrl(lf.pic.file, lf.pic.time));
    landed('#initCard', 'Panel picture set: fix it, then put the new one in the panel with “From the gallery…”');
  }

  // ---------- drawing panels with Forge ----------
  // n rounds of one picture (Make 4: four); the first goes in the panel, the others wait in the panel's row to be picked.
  // bulk (Draw all): straight into the queue, one toast for all.
  function drawPanel(lf, n = 1, bulk = false, on = null) { // on: the page it is on (else the page on show)
    if (mode === 'video') { toast('Create is set to Video: switch it to Text → Image to draw panels', 'bad'); return false; }
    const b = book(), pg = on || page(b), cards = D.characters || [], arch = $('#arch').value, prompt = panelPrompt(b, lf, cards, arch);
    if (!lf.text.trim() && !lf.who.length) { if (!bulk) { toast('Say what happens in this panel, or pick who is in it'); $('#mkText')?.focus(); } return false; }
    if (!prompt) { toast('This panel has no words for the picture yet'); return false; }
    const p = layOf(b, pg).panels.find(q => q.leaf === lf); if (!p) return false;
    if (bulk && queue.length >= Q_MAX) return 'full';
    const box = bbox(p.poly), f = readForm(), [width, height] = sizeFor(box.w / box.h, f.width, f.height);
    // Create's model and settings, but not its extras: its ControlNet picture, regions, transparency, styles, variation seed and the
    // own prompts of hires fix and ADetailer would land in every panel (they use the panel's prompt when empty)
    const own = { styles: [], hrPrompt: '', hrNegative: '', cn: false, fc: false, ld: false, subseed: -1, subseedStrength: 0 };
    for (const k of Object.keys(f)) if (/^ad\d+(Prompt|Neg)$/.test(k)) own[k] = '';
    const job = withMode('txt2img', () => snapshot({ ...own, prompt, negative: panelNegative(b, lf, cards, arch, f.negative), width, height, seed: -1, batch: 1, script: '' }, n));
    if (!job) return false;
    job.body.autoSave = false; // a panel's pictures wait in the Gallery as unsaved: you save the ones you like
    const ids = { book: b.id, page: pg.id, leaf: lf.id };
    Object.assign(job, { kind: 'manga', manga: ids, onDone: (ens, j) => got(ids, ens, j.done === 0), // kind: not 'gen', so Create's "Then" steps leave it alone
      label: `Manga · ${b.name} · page ${b.pages.indexOf(pg) + 1} · panel ${leaves(pg.root, rtl(b)).indexOf(lf) + 1}${n > 1 ? ` × ${n}` : ''}` });
    if (bulk) queue.push(job); else start(job);
    later(); syncBusy();
    return true;
  }
  function drawAll() {
    const b = book(), all = leaves(page(b).root, rtl(b)), todo = all.filter(l => !l.pic && !busyCount(l.id) && (l.text.trim() || l.who.length));
    if (!todo.length) return toast(all.some(l => !l.pic) ? 'Set up the empty panels first: click one, then say what happens or pick who is in it' : 'Every panel has a picture');
    if (mode === 'video') return toast('Create is set to Video: switch it to Text → Image to draw panels', 'bad');
    let n = 0, full = 0;
    for (const l of todo) { const r = drawPanel(l, 1, true); if (r === true) n++; else if (r === 'full') full++; }
    if (n) pump();
    const off = todo.length - n - full, more = (full ? ` · the queue is full: ${full} left out` : '') + (off ? ` · ${off} could not be drawn` : '');
    toast(n ? `${plural(n, 'panel')} added to the queue${more}` : full ? `The queue is full (${Q_MAX} waiting): press Draw all again when some are done` : 'No panel could be drawn', n ? '' : 'bad');
  }
  let lastBusy = '';
  setInterval(() => { // the queue moved on: the panels' "Drawing…" and the inspector follow
    if (!shownNow()) return;
    const k = [running, ...queue].map(j => j?.manga ? j.manga.leaf + (j === running ? '*' : '') + (j.count - j.done) : '').join();
    if (k !== lastBusy) { lastBusy = k; draw(); syncBusy(); }
  }, 600);

  // ---------- fonts ----------
  const FONTS = ['Comic Sans MS', 'Ink Free', 'Segoe Print', 'Segoe Script', 'MV Boli', 'Gabriola', 'Segoe UI', 'Arial', 'Arial Black', 'Impact',
    'Bahnschrift', 'Trebuchet MS', 'Verdana', 'Georgia', 'Times New Roman', 'Courier New', 'Yu Gothic', 'Meiryo', 'Yu Mincho'];
  const cleanFont = s => String(s || '').replace(/["'\\;{}<>]/g, '').trim().slice(0, 60);
  const fontOk = (() => { // installed: the text measures differently from the stand-in fonts
    const c = document.createElement('canvas').getContext('2d'), t = 'mmmmmmmmmmlli 0O WwQ@', gen = ['monospace', 'serif'], memo = new Map();
    const w = f => { c.font = `32px ${f}`; return c.measureText(t).width; }, base = gen.map(w);
    return f => { if (!memo.has(f)) memo.set(f, gen.some((g, i) => w(`"${f}", ${g}`) !== base[i])); return memo.get(f); };
  })();
  let mine = []; // "My fonts": every font on this PC, once the browser was allowed to list them
  function fontOpts(cur) {
    const b = book(), used = b.pages.flatMap(p => p.bubbles.map(x => x.font)).concat(b.font.family);
    return [...new Set([...FONTS.filter(fontOk), ...used, ...mine, cur].filter(Boolean))].map(f =>
      `<option value="${esc(f)}" style="font-family:&quot;${esc(f)}&quot;"${f === cur ? ' selected' : ''}>${esc(f)}${fontOk(f) ? '' : ' (not on this PC)'}</option>`).join('') +
      '<option value="">Other font…</option>';
  }
  async function myFonts() {
    try {
      const fs = await window.queryLocalFonts();
      mine = [...new Set(fs.map(f => cleanFont(f.family)).filter(Boolean))].sort((a, b) => a.localeCompare(b));
      toast(`${plural(mine.length, 'font')} found on this PC: they are in the Font list now`); renderInsp();
    } catch (e) { toast('The browser did not list your fonts' + (/NotAllowed|Security/.test(e?.name) ? ': allow Fonts for this page in the browser’s site settings' : ': ' + e.message), 'bad'); }
  }

  // ---------- the panels around the page: books, pages, settings ----------
  function segOn(el, v) { for (const btn of el.querySelectorAll('button')) { const on = btn.dataset.v === v; btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', on); } }
  const out = (el, text) => { const o = el.id && $(`label[for="${el.id}"] output`); if (o) o.textContent = text; };
  function syncField(id, v, text = v) { const el = $('#' + id); if (el) { el.value = v; out(el, text); } }
  function renderAll() {
    if (!D?.boot) return; // before the data came (the page's stand-in has no boot)
    ensure(); renderBooks(); renderPages(); renderSettings(); syncUndo(); renderInsp(); fit();
  }
  function renderPage() { lay = null; renderPages(); renderInsp(); draw(); }
  function renderBooks() { fill($('#mkBook'), books().map(b => [b.id, b.name]), book().id); }
  function renderPages() {
    const b = book(), pg = page(b), H = pageH(b);
    $('#mkPages').innerHTML = b.pages.map((p, i) => `<li><button type="button" data-id="${esc(p.id)}"${p === pg ? ' class="on" aria-current="true"' : ''} title="Page ${i + 1}">` +
      `<canvas width="128" height="${Math.round(128 * H / W)}"></canvas><span>${i + 1}</span></button></li>`).join('');
    $('#mkPageUp').disabled = b.pages[0] === pg; $('#mkPageDown').disabled = b.pages.at(-1) === pg; $('#mkPageDel').disabled = b.pages.length < 2;
    thumbsNow();
  }
  let thT = 0;
  function thumbs() { clearTimeout(thT); thT = setTimeout(thumbsNow, 300); }
  function thumbsNow() {
    const b = book(); if (!b || !shownNow()) return;
    for (const c of $$('#mkPages canvas')) { const pg = b.pages.find(p => p.id === c.closest('[data-id]').dataset.id); if (pg) paint(c.getContext('2d'), b, pg, c.width / W, { look: b.look === 'tone' ? 'gray' : b.look }); }
  }
  function renderSettings() {
    const b = book();
    $('#mkPaper').value = b.size; segOn($('#mkSet [data-b="dir"]'), b.dir); segOn($('#mkSet [data-b="look"]'), b.look);
    $('#mkStyle').value = b.style; $('#mkNeg').value = b.negative;
    for (const k of ['margin', 'gap', 'border']) syncField('mk_' + k, b[k]);
  }
  $('#mkPaper').innerHTML = Object.entries(SIZES).map(([k, s]) => `<option value="${k}">${esc(s.name)}</option>`).join('');
  $('#mkBook').onchange = e => { flush(); curBook = e.target.value; curPage = ''; sel = null; prune(); renderAll(); };
  $('#mkNew').onclick = async () => {
    const name = (await ask('What is it called?', { title: 'New manga', input: true, value: `My manga ${books().length + 1}`, ok: 'Make it', max: 80 }))?.trim(); if (!name) return;
    const b = newBook(name); books().push(b); curBook = b.id; curPage = ''; sel = null; save(); renderAll();
  };
  $('#mkRename').onclick = async () => {
    const id = book().id, name = (await ask('A new name for this manga', { title: 'Rename', input: true, value: book().name, ok: 'Rename', max: 80 }))?.trim();
    const b = books().find(x => x.id === id); if (!name || !b || name === b.name) return; // looked up again: the data may have been reloaded meanwhile
    mark(b); b.name = name; save(); renderBooks();
  };
  $('#mkDelBook').onclick = async () => {
    const { id, name, pages } = book();
    if (!await ask(`“${name}” and its ${plural(pages.length, 'page')} will be deleted. The pictures stay in the gallery.`, { title: 'Delete this manga?', ok: 'Delete', danger: true })) return;
    const i = books().findIndex(x => x.id === id); if (i < 0) return; // looked up again: the data may have been reloaded meanwhile
    books().splice(i, 1); hist.delete(id); curBook = books()[0]?.id || ''; curPage = ''; sel = null; prune(); save(); renderAll();
    toast(`“${name}” deleted`);
  };
  $('#mkPages').onclick = e => { const btn = e.target.closest('[data-id]'); if (!btn) return; curPage = btn.dataset.id; sel = null; renderPages(); renderInsp(); fit(); };
  $('#mkPageAdd').onclick = () => { const b = book(), pg = newPage(b); mark(); b.pages.splice(b.pages.indexOf(page(b)) + 1, 0, pg); curPage = pg.id; sel = null; save(); renderPages(); renderInsp(); fit(); };
  $('#mkPageDup').onclick = () => {
    const b = book(), src = page(b), pg = JSON.parse(JSON.stringify(src)); mark();
    pg.id = uid(); renew(pg.root); for (const bb of pg.bubbles) bb.id = uid();
    b.pages.splice(b.pages.indexOf(src) + 1, 0, pg); curPage = pg.id; sel = null; save(); renderPages(); renderInsp(); fit();
  };
  const movePage = d => { const b = book(), i = b.pages.indexOf(page(b)), j = i + d; if (j < 0 || j >= b.pages.length) return; mark(); [b.pages[i], b.pages[j]] = [b.pages[j], b.pages[i]]; save(); renderPages(); renderInsp(); };
  $('#mkPageUp').onclick = () => movePage(-1); $('#mkPageDown').onclick = () => movePage(1);
  $('#mkPageDel').onclick = async () => {
    const b0 = book(), pg0 = page(b0); if (b0.pages.length < 2) return;
    const used = pg0.bubbles.length || leaves(pg0.root).some(l => l.pic || l.text.trim() || l.who.length);
    if (used && !await ask('This page and its bubbles will be deleted. Its pictures stay in the gallery, and Undo brings the page back.', { title: 'Delete this page?', ok: 'Delete', danger: true })) return;
    const b = books().find(x => x.id === b0.id), i = b ? b.pages.findIndex(x => x.id === pg0.id) : -1; if (i < 0 || b.pages.length < 2) return; // looked up again
    mark(b); b.pages.splice(i, 1); curPage = b.pages[Math.min(i, b.pages.length - 1)].id; sel = null; save(); renderPages(); renderInsp(); fit();
  };
  let setMarked = false; // typing in a box or sliding is one undo step
  $('#mkSet').addEventListener('input', e => {
    const t = e.target, k = t.dataset.b, b = book(); if (!k || !b) return;
    if (!setMarked) { mark(); setMarked = true; }
    if (t.type === 'range') { b[k] = +t.value; out(t, t.value); }
    else b[k] = t.value;
    if (k === 'size') { const H = pageH(b); for (const pg of b.pages) for (const bb of pg.bubbles) { bb.y = Math.min(bb.y, H - 30); if (bb.tail) bb.tail.y = Math.min(bb.tail.y, H - 10); } renderPages(); fit(); }
    else if (t.type === 'range') draw();
    save(); if (sel?.t === 'panel') syncPeek();
  });
  $('#mkSet').addEventListener('change', () => { setMarked = false; });
  $('#mkSet').addEventListener('click', e => {
    const btn = e.target.closest('[data-b] button'), b = book(); if (!btn || !b) return;
    const k = btn.closest('[data-b]').dataset.b, v = btn.dataset.v; if (b[k] === v) return;
    mark(); if (k === 'dir') { flipBook(b); toast(v === 'rtl' ? 'Reads right to left now: the pages are mirrored, panel 1 is at the top right' : 'Reads left to right now: the pages are mirrored, panel 1 is at the top left'); }
    b[k] = v; segOn(btn.parentElement, v); save(); lay = null; draw(); thumbsNow(); renderInsp();
  });
  $$('#manga [data-add]').forEach(btn => btn.onclick = () => addBubble(btn.dataset.add));
  $('#mkUndo').onclick = () => undo(); $('#mkRedo').onclick = () => undo(true);

  // ---------- export ----------
  const fname = s => String(s).replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 80) || 'Manga';
  const blobOf = c => new Promise((ok, bad) => c.toBlob(bl => bl ? ok(bl) : bad(new Error('the page could not be made')), 'image/png'));
  // A page with an incognito picture in it is incognito too. Its folder tells as well: another tab, or a deleted gallery entry, does not know the picture.
  const secret = pg => incog || leaves(pg.root).some(l => l.pic && (/[\\/]unsaved[\\/]incognito[\\/]/i.test(l.pic.file) || D.history.some(h => h.incog && h.file === l.pic.file)));
  const ready = pg => Promise.all(leaves(pg.root).filter(l => l.pic).map(l => picOf(l.pic).p)); // every picture loaded (or known missing)
  async function rendered(b, pg, k = (SIZES[b.size] || SIZES.manga).out / W, look) {
    await ready(pg); const c = document.createElement('canvas');
    c.width = Math.round(W * k); c.height = Math.round(pageH(b) * k); paint(c.getContext('2d'), b, pg, k, { look });
    c.missing = leaves(pg.root).filter(l => l.pic && !picOf(l.pic).ok).length; return c;
  }
  function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 15000); }
  $('#mkExport').addEventListener('click', e => {
    const what = e.target.closest('[data-ex]')?.dataset.ex, b = book(); if (!what || !b) return;
    if (what === 'choose') return pickPages(b);
    if (what === 'video') return window.MangaFilm.open();
    exportPages(b, what === 'galleryall' ? 'gallery' : what, what === 'gallery' || what === 'png' ? [page(b)] : b.pages);
  });
  // Choose pages…: the book's pages with a box each (all selected at first), then the gallery or a download (one page: a PNG, more: a .zip)
  function pickPages(b) {
    const H = pageH(b);
    $('#mkPgsList').innerHTML = b.pages.map((p, i) => `<label><input type="checkbox" value="${esc(p.id)}" aria-label="Page ${i + 1}" checked><canvas width="96" height="${Math.round(96 * H / W)}"></canvas><span>Page ${i + 1}</span></label>`).join('');
    for (const c of $$('#mkPgsList canvas')) { const pg = b.pages.find(p => p.id === c.previousElementSibling.value); paint(c.getContext('2d'), b, pg, c.width / W, { look: b.look === 'tone' ? 'gray' : b.look }); }
    const sync = () => { const n = $$('#mkPgsList input:checked').length; $('#mkPgsN').textContent = plural(n, 'page') + ' selected'; $$('#mkPgsDlg [data-pex]').forEach(x => x.disabled = !n); };
    $('#mkPgsList').onchange = sync; sync();
    $('#mkPgsAll').onclick = () => { $$('#mkPgsList input').forEach(x => x.checked = true); sync(); };
    $('#mkPgsNone').onclick = () => { $$('#mkPgsList input').forEach(x => x.checked = false); sync(); };
    $('#mkPgsDlg').onclick = e => {
      const how = e.target.closest('[data-pex]')?.dataset.pex; if (!how) return;
      const ids = new Set($$('#mkPgsList input:checked').map(x => x.value)), list = b.pages.filter(p => ids.has(p.id)); if (!list.length) return;
      $('#mkPgsDlg').close(); exportPages(b, how === 'gallery' ? 'gallery' : list.length === 1 ? 'png' : 'zip', list);
    };
    $('#mkPgsDlg').showModal();
  }
  // what: png (the first page of list), zip, or gallery
  async function exportPages(b, what, list) {
    const num = pg => b.pages.indexOf(pg) + 1;
    if (list.length > 1) toast(`Making ${plural(list.length, 'page')}…`);
    let missing = 0; const make = async pg => { const c = await rendered(b, pg); missing += c.missing; return c; };
    try {
      if (what === 'png') download(await blobOf(await make(list[0])), `${fname(b.name)} - page ${String(num(list[0])).padStart(2, '0')}.png`);
      else if (what === 'zip') {
        const files = [];
        for (const pg of list) files.push({ name: `${fname(b.name)} - page ${String(num(pg)).padStart(2, '0')}.png`, data: new Uint8Array(await (await blobOf(await make(pg))).arrayBuffer()) });
        download(new Blob([zip(files)], { type: 'application/zip' }), fname(b.name) + '.zip');
      } else {
        let last = null; const priv = list.some(secret);
        for (const pg of list) {
          last = await api('/studio/sheet', { method: 'POST', body: { png: (await make(pg)).toDataURL('image/png'), title: `${b.name} · page ${num(pg)}`, priv } });
          D.history.unshift(last); if (last.saved === false && !last.incog) await saveImage(last, true);
        }
        toast(last.incog ? `${plural(list.length, 'page')} in the gallery (incognito: not saved)` : `${plural(list.length, 'page')} saved to the gallery ✓`);
      }
      if (missing) toast(`${plural(missing, 'panel')} came out empty: the picture could not be loaded (deleted from the gallery?)`, 'bad');
    } catch (err) { toast('Could not export: ' + err.message, 'bad'); }
  }

  // ---------- the inspector (right): what is picked ----------
  const opts = (list, cur) => list.map(([v, t]) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(t)}</option>`).join('');
  const tplSvg = (b, k) => { const H = pageH(b), t = TEMPLATES[k].make(), { panels } = layout(rtl(b) ? mirror(t) : t, H, 40, 26);
    return `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true">${panels.map(p => `<polygon points="${p.poly.map(q => q.map(Math.round).join(',')).join(' ')}"/>`).join('')}</svg>`; };
  function whoRows(lf, cards, arch) {
    if (!cards.length) return '<p class="hint">No characters yet. Make them in Create, under Characters in the sidebar: then pick them here, and they look the same in every panel.</p>';
    const pick = (list, cur, none) => `<option value="">${none}</option>` + (list || []).map((x, j) => `<option value="${j}"${cur === j ? ' selected' : ''}>${esc(x.name || blockText(x, arch).slice(0, 30))}</option>`).join('');
    return lf.who.map((w, i) => { const c = cards.find(x => x.id === w.id);
      return `<div class="mkwho" data-i="${i}"><select data-w="id" aria-label="Character">${c ? '' : '<option value="" selected>(deleted card)</option>'}${opts(cards.map(x => [x.id, x.name]), w.id)}</select>` +
        `<button type="button" class="mini" data-act="unwho" title="Take out of this panel" aria-label="Take out of this panel">${icon('x')}</button>` +
        `<select data-w="outfit" aria-label="Outfit">${pick(c?.outfits, w.outfit, 'Outfit: any')}</select><select data-w="expr" aria-label="Expression">${pick(c?.expressions, w.expr, 'Face: any')}</select></div>`; }).join('') +
      `<button type="button" class="ghost sm" data-act="addwho">+ Character</button>`;
  }
  function renderInsp() {
    const b = book(), pg = page(b); if (!pg) { insp.innerHTML = ''; return; }
    const it = selected(); if (!it) sel = null;
    insp.innerHTML = !it ? pageInsp(b, pg) : it.t === 'panel' ? panelInsp(b, pg, it) : it.t === 'gap' ? gapInsp(it.obj) : bubbleInsp(b, it.obj);
    if (it?.t === 'panel') { syncPic(); syncTakes(); syncBusy(); syncPeek(); }
  }
  const pageInsp = (b, pg) => `<h2>Page ${b.pages.indexOf(pg) + 1} <span class="hint">of ${b.pages.length}</span></h2>
    <p class="hint">Click a panel to say what happens in it, then draw it. Drag the white gaps between panels to move them. Speech bubbles and sound effects: the buttons above the page.</p>
    <span class="lbl">Panel layout</span><div class="mktpl">${Object.entries(TEMPLATES).map(([k, t]) => `<button type="button" class="ghost" data-tpl="${k}" title="${esc(t.name)}">${tplSvg(b, k)}<span>${esc(t.name)}</span></button>`).join('')}</div>
    <p class="hint">A new layout keeps your panels in reading order. Undo (Ctrl+Z) brings back anything left out.</p>
    <div class="row"><button type="button" class="primary" data-act="drawall" title="Draws every empty panel that is set up, one after the other">Draw all empty panels</button></div>`;
  function panelInsp(b, pg, it) {
    const lf = it.obj, n = leaves(pg.root, rtl(b)).indexOf(lf) + 1, cards = D.characters || [], arch = $('#arch').value, bx = bbox(it.poly), f = readForm(), [w, h] = sizeFor(bx.w / bx.h, f.width, f.height);
    return `<h2>Panel ${n}</h2>
      <div class="row tight"><button type="button" class="ghost sm" data-act="splitv" title="Cut this panel in two, side by side">Split ⇆</button><button type="button" class="ghost sm" data-act="splith" title="Cut this panel in two, one above the other">Split ⇅</button>
        <button type="button" class="ghost sm danger" data-act="rmpanel" title="Remove this panel: the one next to it grows into its place"${pg.root === lf ? ' disabled' : ''}>Remove</button></div>
      <span class="lbl">Who is in it</span>${whoRows(lf, cards, arch)}
      <span class="row tight"><label class="lbl" for="mkText">What happens</label><button type="button" class="mini" data-lora-into="mkText" title="Add one of your LoRAs to this panel only">+ LoRA</button></span><textarea id="mkText" data-p="text" rows="3" maxlength="1000" placeholder="She opens the door, surprised, rain outside">${esc(lf.text)}</textarea>
      <div class="two"><label><span class="lbl">Framing</span><select data-p="frame">${opts(FRAMES, lf.frame)}</select></label><label><span class="lbl">Camera</span><select data-p="angle">${opts(ANGLES, lf.angle)}</select></label></div>
      <div class="row"><button type="button" class="primary" data-act="gen" id="mkGen">Draw it</button><button type="button" class="ghost" data-act="gen4" title="Draws 4 versions: the first goes in, click another below to use it instead">Make 4, pick one</button></div>
      <p class="hint" id="mkBusy" hidden></p><div class="mktakes" id="mkTakes"></div>
      <div class="row"><button type="button" class="ghost sm" data-act="gallery">From the gallery…</button><button type="button" class="ghost sm" data-act="file">From a file…</button></div>
      <div id="mkPicBox"></div>
      <details class="mkpeek"><summary>What Forge is asked</summary><p class="hint" id="mkPeek"></p></details>
      <p class="hint">Drawn with Create's model and settings (not its ControlNet, styles or regions), at ${w} × ${h} (this panel's shape).</p>`;
  }
  const gapInsp = s => `<h2>Gap between panels</h2><p class="hint">Drag it on the page to move it.</p>
    <label class="lbl" for="mkTilt">Slant <output class="slval">${(s.tilt || 0).toFixed(2)}</output></label><input type="range" id="mkTilt" data-g="tilt" min="-0.5" max="0.5" step="0.01" value="${s.tilt || 0}">
    <div class="row"><button type="button" class="ghost sm" data-act="straight"${s.tilt ? '' : ' disabled'}>Straighten</button><button type="button" class="ghost sm" data-act="swap" title="The panels on the two sides change places">Swap sides</button>
      <button type="button" class="ghost sm" data-act="join"${!s.a.split && !s.b.split ? '' : ' disabled title="Join works on a gap between two single panels"'}>Join into one</button></div>`;
  function bubbleInsp(b, bb) {
    const fam = familyOf(bb, b), sfx = bb.kind === 'sfx';
    return `<h2>${KINDS[bb.kind]}</h2>
      <div class="seg mkkinds">${Object.entries(KINDS).map(([k, v]) => `<button type="button" data-kind="${k}" class="${k === bb.kind ? 'on' : ''}" aria-pressed="${k === bb.kind}">${k === 'sfx' ? 'SFX' : v}</button>`).join('')}</div>
      <label class="lbl" for="mkBText">Text</label><textarea id="mkBText" data-x="text" rows="3" maxlength="400">${esc(bb.text)}</textarea>
      <label class="lbl" for="mkFont">Font</label><div class="row tight"><select id="mkFont" data-x="font">${fontOpts(fam)}</select>${'queryLocalFonts' in window ? '<button type="button" class="ghost sm" data-act="myfonts" title="Adds every font installed on this PC to the list (the browser asks first)">My fonts</button>' : ''}</div>
      <label class="lbl" for="mkSize">Size <output class="slval">${bb.size}</output></label><input type="range" id="mkSize" data-x="size" min="10" max="${sfx ? 240 : 120}" step="1" value="${bb.size}">
      <div class="row tight"><button type="button" class="ghost sm${bb.bold ? ' on' : ''}" data-tog="bold" aria-pressed="${!!bb.bold}" title="Bold"><b>B</b></button><button type="button" class="ghost sm${bb.italic ? ' on' : ''}" data-tog="italic" aria-pressed="${!!bb.italic}" title="Italic"><i>I</i></button>
        <label class="mkcolor" title="Text color"><input type="color" data-x="color" value="${esc(bb.color || '#111111')}" aria-label="Text color"></label>
        ${tailed(bb) ? `<label class="mkchk"><input type="checkbox" data-x="tail"${bb.tail ? ' checked' : ''}> Tail</label>` : ''}</div>
      ${sfx ? `<label class="lbl" for="mkRot">Turn <output class="slval">${bb.rot || 0}</output>°</label><input type="range" id="mkRot" data-x="rot" min="-60" max="60" step="1" value="${bb.rot || 0}">` : ''}
      <div class="row"><button type="button" class="ghost sm" data-act="fontall" title="Every bubble in this manga uses this font, and new ones too">Use this font for all text</button></div>
      <div class="row"><button type="button" class="ghost sm" data-act="dupb">Duplicate</button><button type="button" class="ghost sm" data-act="front" title="On top of the other bubbles">To front</button><button type="button" class="ghost sm danger" data-act="delb">Delete</button></div>
      <p class="hint">Drag it to move it${tailed(bb) ? ', the round handle to point the tail at who is talking' : ''}, the square handle to make it ${sfx ? 'bigger' : 'wider'}. The mouse wheel changes the size.</p>`;
  }
  function syncPic() { // what goes with a picture in the panel
    const it = selected(), box = $('#mkPicBox'); if (it?.t !== 'panel' || !box) return;
    const pc = it.obj.pic; $('#mkGen').textContent = pc ? 'Draw again' : 'Draw it';
    box.innerHTML = !pc ? '' : `<label class="lbl" for="mkZoom">Zoom <output class="slval">${pc.s.toFixed(2)}×</output></label><input type="range" id="mkZoom" data-p="zoom" min="1" max="4" step="0.05" value="${pc.s}">
      <p class="hint">Drag the picture to move it inside the panel; the mouse wheel zooms.</p>
      <div class="row"><button type="button" class="ghost sm" data-act="inpaint" title="Opens the picture in Create's Inpaint to fix a part of it">Fix in Inpaint</button><button type="button" class="ghost sm danger" data-act="unpic">Take the picture out</button></div>`;
  }
  function syncTakes() {
    const it = selected(), box = $('#mkTakes'); if (it?.t !== 'panel' || !box) return;
    const tk = takes.get(it.obj.id) || [];
    box.innerHTML = tk.map((en, i) => `<button type="button" data-take="${i}"${it.obj.pic?.file === en.file ? ' class="on" aria-current="true"' : ''} title="Use this one"><img src="${esc(stillUrl(en))}" alt="Version ${i + 1}" loading="lazy"></button>`).join('');
  }
  function syncBusy() {
    const it = selected(), el = $('#mkBusy'); if (it?.t !== 'panel' || !el) return;
    const n = busyCount(it.obj.id); el.hidden = !n; el.textContent = n ? `${plural(n, 'picture')} to come for this panel…` : '';
  }
  function syncPeek() {
    const it = selected(), el = $('#mkPeek'); if (it?.t !== 'panel' || !el) return;
    const b = book(), cards = D.characters || [], arch = $('#arch').value;
    el.textContent = `Prompt: ${panelPrompt(b, it.obj, cards, arch) || '(nothing yet)'}\nAvoid: ${panelNegative(b, it.obj, cards, arch, readForm().negative) || '(nothing)'}`;
  }
  let marked = false; // typing or sliding in the inspector: one undo step until the change is done
  insp.addEventListener('input', e => {
    const t = e.target, it = selected(); if (!it) return;
    const v = t.type === 'checkbox' ? t.checked : t.value, o = it.obj;
    if (t.dataset.x === 'font' && v === '') return; // Other font…: asked on change
    if (!marked) { mark(); marked = true; }
    if (t.dataset.p === 'zoom') { o.pic.s = +v; out(t, (+v).toFixed(2) + '×'); }
    else if (t.dataset.p) o[t.dataset.p] = v;
    else if (t.dataset.w) { const w = o.who[+t.closest('[data-i]').dataset.i]; if (t.dataset.w === 'id') Object.assign(w, { id: v, outfit: null, expr: null }); else w[t.dataset.w] = v === '' ? null : +v; }
    else if (t.dataset.g === 'tilt') { o.tilt = +v; out(t, (+v).toFixed(2)); lay = null; insp.querySelector('[data-act="straight"]').disabled = !o.tilt; }
    else if (t.dataset.x === 'tail') o.tail = v ? { x: o.x - 40, y: o.y + 120 } : null;
    else if (t.dataset.x === 'size' || t.dataset.x === 'rot') { o[t.dataset.x] = +v; out(t, v); }
    else if (t.dataset.x) o[t.dataset.x] = t.dataset.x === 'font' ? cleanFont(v) : v;
    save(); draw(); if (t.dataset.p || t.dataset.w) syncPeek();
  });
  insp.addEventListener('change', async e => {
    marked = false; const t = e.target, it = selected(); if (!it) return;
    if (t.dataset.w === 'id') renderInsp(); // the outfit and face lists are that character's
    if (t.dataset.x === 'font' && t.value === '') {
      const name = cleanFont(await ask('The name of a font installed on this PC, as Windows lists it.', { title: 'Other font', input: true, value: '', ok: 'Use it', max: 60 })), now = selected(); // looked up again
      if (name && now?.obj.id === it.obj.id) { mark(); now.obj.font = name; save(); draw(); if (!fontOk(name)) toast(`“${name}” is not on this PC: the text uses a stand-in until it is installed`, 'bad'); }
      renderInsp();
    }
  });
  insp.addEventListener('click', async e => {
    const btn = e.target.closest('button'); if (!btn || btn.disabled) return;
    const it = selected(), b = book(), pg = page(b), o = it?.obj;
    if (btn.dataset.tpl) return useTemplate(btn.dataset.tpl);
    if (btn.dataset.kind) return setKind(o, btn.dataset.kind);
    if (btn.dataset.tog) { mark(); o[btn.dataset.tog] = !o[btn.dataset.tog]; save(); draw(); return renderInsp(); }
    if (btn.dataset.take) { const en = (takes.get(o.id) || [])[+btn.dataset.take]; return en && place({ book: b.id, page: pg.id, leaf: o.id }, en); }
    const act = btn.dataset.act, ids = o && { book: b.id, page: pg.id, leaf: o.id };
    if (act === 'drawall') drawAll();
    else if (act === 'splitv' || act === 'splith') split(o, act === 'splitv' ? 'v' : 'h');
    else if (act === 'rmpanel') { const p = parentOf(pg.root, o); if (p) { mark(); replaceNode(pg, p, p.a === o ? p.b : p.a); sel = null; save(); renderPage(); } }
    else if (act === 'addwho') { mark(); o.who.push({ id: (D.characters || [])[0]?.id, outfit: null, expr: null }); save(); renderInsp(); }
    else if (act === 'unwho') { mark(); o.who.splice(+btn.closest('[data-i]').dataset.i, 1); save(); renderInsp(); }
    else if (act === 'gen' || act === 'gen4') drawPanel(o, act === 'gen4' ? 4 : 1);
    else if (act === 'gallery') openPicker(ids);
    else if (act === 'file') { pickFor = ids; $('#mkFile').click(); }
    else if (act === 'inpaint') toInpaint(o);
    else if (act === 'unpic') { mark(); o.pic = null; save(); draw(); syncPic(); syncTakes(); }
    else if (act === 'straight') { mark(); o.tilt = 0; save(); lay = null; draw(); renderInsp(); }
    else if (act === 'swap') { mark(); [o.a, o.b] = [o.b, o.a]; save(); renderPage(); }
    else if (act === 'join') { const keep = [o.a, o.b].find(l => l.pic) || leaves(o, rtl(b))[0]; mark(); replaceNode(pg, o, keep); sel = { t: 'panel', id: keep.id }; save(); renderPage(); }
    else if (act === 'myfonts') myFonts();
    else if (act === 'fontall') { mark(); b.font = { family: familyOf(o, b) }; for (const p of b.pages) for (const x of p.bubbles) x.font = ''; save(); draw(); toast(`All text uses ${b.font.family} now`); }
    else if (act === 'dupb') { mark(); const c = { ...JSON.parse(JSON.stringify(o)), id: uid(), x: o.x + 30, y: o.y + 30 }; if (c.tail) c.tail = { x: c.tail.x + 30, y: c.tail.y + 30 }; pg.bubbles.push(c); sel = { t: 'bubble', id: c.id }; save(); draw(); renderInsp(); }
    else if (act === 'front') { mark(); pg.bubbles.push(...pg.bubbles.splice(pg.bubbles.indexOf(o), 1)); save(); draw(); }
    else if (act === 'delb') delBubble(o);
  });

  // ---------- pictures from the gallery or a file ----------
  let pickFor = null, pickList = [];
  function openPicker(ids) {
    pickFor = ids; pickList = D.history.filter(h => h.file && !isVid(h)).slice(0, 240);
    $('#mkPickGrid').innerHTML = pickList.map((h, i) => `<button type="button" data-i="${i}" title="${esc((h.prompt || '').split('\n')[0].slice(0, 140))}"><img loading="lazy" src="${esc(stillUrl(h))}" alt=""></button>`).join('')
      || '<p class="hint">The gallery is empty: draw something first.</p>';
    $('#mkPickDlg').showModal();
  }
  $('#mkPickGrid').onclick = e => { const btn = e.target.closest('[data-i]'); if (!btn) return; $('#mkPickDlg').close(); place(pickFor, pickList[+btn.dataset.i]); };
  $('#mkFile').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f && pickFor) fromFile(f, pickFor); };

  // Pictures made elsewhere (a character's whole set, Story mode) as new pages: items [{ en, caption? }], in reading order.
  // name: a new book of that name; else the pages go at the end of the current book (one undo step). A page whose pictures could not
  // go in is left out (place() said why). → { book, pages (how many were added) }
  async function take({ name, tpl = 'four', items }) {
    if (!TEMPLATES[tpl]) tpl = 'four';
    ensure();
    let b; const src = book(); // a new book is set up like the open one: page size, reading order, look, style, font, borders
    if (name) {
      b = newBook(name); b.pages = [];
      if (src) for (const k of ['size', 'dir', 'look', 'style', 'negative', 'font', 'margin', 'gap', 'border']) if (src[k] !== undefined) b[k] = structuredClone(src[k]);
      books().push(b);
    } else { b = book(); mark(b); }
    const made = [], list = [...items], todo = [];
    for (const { n, tpl: t } of takePlan(list.length, tpl)) {
      const pg = newPage(b, t), L = layOf(b, pg); b.pages.push(pg); made.push(pg);
      let got = 0;
      for (const lf of leaves(pg.root, rtl(b)).slice(0, n)) {
        const it = list.shift();
        if (it.en) { if (!await place({ book: b.id, page: pg.id, leaf: lf.id }, it.en, true)) continue; } // the incognito sentence once
        else { lf.text = String(it.text || ''); lf.who = it.who || []; todo.push([lf, pg]); } // a scene: drawn below, like Draw all
        got++; if (!it.caption) continue;
        // a small narration box in the panel's top left corner, inside the panel and the page
        const bx = bbox(L.panels.find(p => p.leaf === lf).poly), pad = 10, bb = { id: uid(), kind: 'box', x: 0, y: 0, w: Math.round(Math.max(140, Math.min(300, bx.w * .45))), text: String(it.caption),
          font: '', size: 18, bold: false, italic: false, color: '#111111', tail: null, rot: 0 }, m = shape(bb, b); // the fields addBubble('box') makes
        bb.x = Math.round(bx.x + pad + m.w / 2); bb.y = Math.round(bx.y + pad + m.h / 2); // top left: the editor shows the panel number top right
        pg.bubbles.push(bb);
      }
      if (!got) { b.pages.splice(b.pages.indexOf(pg), 1); made.pop(); }
    }
    if (!made.length) { // nothing went in: a new book goes again, the current book stays as it was
      if (name) books().splice(books().indexOf(b), 1); else { const h = stack(b); h.back.pop(); syncUndo(); }
      save(); return { book: b.name, pages: 0 };
    }
    curBook = b.id; store.set('mkBook', curBook); curPage = (made[0] || b.pages[0]).id; sel = null;
    let queued = 0, full = 0;
    for (const [lf, pg] of todo) { const r = drawPanel(lf, 1, true, pg); if (r === true) queued++; else if (r === 'full') full++; }
    if (queued) pump();
    save(); if (shownNow()) renderAll();
    return { book: b.name, pages: made.length, queued, full };
  }

  // Story mode: how its pages will look, from the open manga (null: none yet) → { book, tpl, layout, size, dir }
  function like() {
    const b = book(), pg = page(b); if (!pg) return null;
    const tpl = tplLike(pg.root, rtl(b));
    return { book: b.name, style: b.style || '', tpl, layout: TEMPLATES[tpl]?.name || '', size: (SIZES[b.size] || SIZES.manga).name, dir: rtl(b) ? 'right to left' : 'left to right' };
  }
  // The panel pictures' files: an unsaved one that was saved has a new file (app.js saveImage); used: every file in a panel.
  const allPics = () => books().flatMap(x => x.pages.flatMap(pg => leaves(pg.root))).map(l => l.pic).filter(Boolean);
  function moved(old, en) { let n = 0; for (const pc of allPics()) if (pc.file === old) { pc.file = en.file; pc.time = en.time; n++; } if (n) { save(); if (shownNow()) renderAll(); } }
  // For mangafilm.js: a page's panels in reading order (empty: no picture to show, lost: its file is gone) and its bubbles, each as big as it is drawn
  function parts(b, pg) {
    const L = layOf(b, pg).panels, own = lf => lf.pic && picOf(lf.pic).ok;
    return { h: pageH(b), panels: leaves(pg.root, rtl(b)).map(lf => L.find(p => p.leaf === lf)).filter(Boolean).map(({ leaf, poly }) => ({ poly, empty: !own(leaf), lost: !!leaf.pic && !own(leaf) })),
      bubbles: pg.bubbles.map(bb => { const m = shape(bb, b); return { kind: bb.kind, text: bb.text, x: bb.x, y: bb.y, tail: tailed(bb) ? bb.tail : null, rot: bb.rot, w: m.w, h: m.h }; }) };
  }
  window.Manga = { like, plan: takePlan, shown: renderAll, refresh() { drag = null; if (shownNow()) renderAll(); }, take, moved, used: () => new Set(allPics().map(p => p.file)),
    film: { book, page, rtl, secret, ready, parts, rendered, drawBubble } };
}
