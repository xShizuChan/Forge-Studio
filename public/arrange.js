// Arrange (the ⠿ button in the top bar). While it is on, every part of the Create page is a block that can be moved and resized
// (from 1100 px; one layout per mode), and the tabs and the sections of the side panels can be dragged into a new order.
// The pure functions come first (test.mjs checks them); the page code is in setup(). Kept per browser (store 'arrange').
// A module loaded after app.js; uses its helpers ($, $$, store, toast, show, PINNED, WIDE).

export const NX = 480, NY = 360, STEP = 10, TOL = 5, PULL = 6; // ponytail: the grid is a knob; changing NX / NY after a release needs a v: 2 migration
export const BLOCKS = { library: '.left', modes: '.modebar', start: '#initCard', prompt: '.promptcard', picture: '.preview', generate: '.dock', settings: '.right' };
export const NAMES = { library: 'Library', modes: 'Modes', start: 'Start image', prompt: 'Prompt', picture: 'Picture', generate: 'Generate', settings: 'Picture settings' };
export const AUTO = ['modes', 'generate'];   // as tall as their content
export const MIN = { library: [180, 150], modes: [280, 40], start: [280, 240], prompt: [280, 220], picture: [260, 520], generate: [280, 40], settings: [230, 200] }; // px: width, height. picture: the buttons and the strip under it at that width (unsaved pictures: up to 4 rows), and 120 px of picture
const IDS = Object.keys(BLOCKS);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const hits = (a, b) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
// One layout per mode. Video's Text → video has no start image, so it has its own key. plain = no start image, start = with one
export const KEYS = { txt2img: 'plain', img2img: 'start', inpaint: 'start', video: 'start', t2v: 'plain' };
export const keyOf = (mode, vmode) => mode === 'video' && vmode === 't2v' ? 't2v' : KEYS[mode] ? mode : 'txt2img';
export const kindOf = key => KEYS[key] || 'plain';
// The mode's own layout, else the newest one with the same blocks (lays keeps the newest last), else null: the standard page
export const follow = (lays, key) => lays?.[key] ? key : Object.keys(lays || {}).reverse().find(k => KEYS[k] === kindOf(key)) || null;
export const same = (a, b) => !!a && !!b && Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k => b[k]?.every((v, i) => v === a[k][i]));   // key order does not count
export const bottom = lay => Math.max(0, ...Object.values(lay).map(r => r[1] + r[3]));
export function settle(lay, keep) {
  const ids = Object.keys(lay).sort((a, b) => (b === keep) - (a === keep) || lay[a][1] - lay[b][1] || lay[a][0] - lay[b][0]), done = [], out = {};
  for (const id of ids) { const r = [...lay[id]]; for (let again = true; again;) { again = false; for (const d of done) if (hits(r, d)) { r[1] = d[1] + d[3]; again = true; } } done.push(r); out[id] = r; }
  return out;
}
export function template(kind, { order = ['left', 'stage', 'right'], left = 264, right = 324, split = 42, swap = false, W = 1600, H = 860, modesPx = 38, dockPx = 100 } = {}) {
  const C = NX / STEP, R = NY / STEP, col = W / C, row = H / R;
  const lw = clamp(Math.round(left / col), 4, 14), rw = clamp(Math.round(right / col), 5, 16), sw = C - lw - rw;
  const pw = clamp(Math.round(sw * split / 100), Math.ceil(340 / col), sw - 6), bw = sw - pw;
  const at = {}; let x = 0; for (const c of order) { at[c] = x; x += { left: lw, right: rw, stage: sw }[c]; }
  const px = at.stage + (swap ? bw : 0), bx = at.stage + (swap ? 0 : pw);
  const mh = Math.ceil((modesPx + 16) / row), dh = Math.ceil((dockPx + 16) / row), ph = Math.max(10, R - mh - dh);
  const L = { library: [at.left, 0, lw, R], settings: [at.right, 0, rw, R], modes: [px, 0, pw, mh], prompt: [px, mh, pw, ph], generate: [px, mh + ph, pw, dh] };
  if (kind === 'start') { L.start = [bx, 0, bw, R]; L.picture = [px, mh + ph + dh, pw, R]; } else L.picture = [bx, 0, bw, R];
  return Object.fromEntries(Object.entries(L).map(([k, r]) => [k, r.map(v => v * STEP)]));
}
export function sane(lay, kind) {
  if (!lay || typeof lay !== 'object') return null;
  const ids = IDS.filter(k => kind === 'start' || k !== 'start'), out = {};
  for (const k of ids) { const r = lay[k]; if (!Array.isArray(r) || r.length !== 4 || !r.every(Number.isFinite)) continue;
    const w = clamp(Math.round(r[2]), STEP, NX), h = clamp(Math.round(r[3]), STEP, 20 * NY); out[k] = [clamp(Math.round(r[0]), 0, NX - w), clamp(Math.round(r[1]), 0, 20 * NY), w, h]; }
  if (!Object.keys(out).length) return null;
  const def = template(kind); let y = bottom(out);
  for (const k of ids) if (!out[k]) { out[k] = [0, y, def[k][2], def[k][3]]; y += def[k][3]; }
  return settle(out);
}
export function land(lay, id, x, y, ratio = 1.6) {   // ratio: how many rows one column is worth (about column px / row px)
  const [, , w, h] = lay[id], os = Object.keys(lay).filter(k => k !== id).map(k => lay[k]);
  const free = (ax, ay) => ax >= 0 && ax + w <= NX && ay >= 0 && !os.some(o => hits([ax, ay, w, h], o));
  x = clamp(Math.round(x), 0, NX - w); y = clamp(Math.round(y), 0, Math.max(0, ...os.map(o => o[1] + o[3])));   // at the lowest: flush under the last block
  let best = null;
  for (const ax of [x, ...os.flatMap(o => [o[0] - w, o[0] + o[2]])]) for (const ay of [y, ...os.flatMap(o => [o[1] - h, o[1] + o[3]])]) {
    if (!free(ax, ay)) continue; const cost = Math.abs(ax - x) * ratio + Math.abs(ay - y); if (!best || cost < best[2]) best = [ax, ay, cost]; }
  return best ? [best[0], best[1], w, h] : [...lay[id]];
}
export function move(lay, id, x, y, at, min = {}, ratio = 1.6) {
  const copy = Object.fromEntries(Object.entries(lay).map(([k, r]) => [k, [...r]])), me = lay[id];
  if (at) for (const k of Object.keys(lay)) { const r = lay[k]; if (k === id) continue;
    if (!(at[0] > r[0] + r[2] / 4 && at[0] < r[0] + r[2] * 3 / 4 && at[1] > r[1] + r[3] / 4 && at[1] < r[1] + r[3] * 3 / 4)) continue;
    if (Math.abs(me[0] - r[0]) <= TOL && Math.abs(me[2] - r[2]) <= TOL) {                 // one above the other: they change places, each keeps its size
      const top = Math.min(me[1], r[1]), end = Math.max(me[1] + me[3], r[1] + r[3]), up = me[1] > r[1] ? id : k, down = up === id ? k : id;
      copy[up][1] = top; copy[down][1] = end - lay[down][3];
    } else {                                                                                 // else each takes the other's place and size
      if (r[2] < (min[id] || [STEP])[0] || me[2] < (min[k] || [STEP])[0]) continue;         // too narrow for one of them: no swap
      const take = (who, from, own) => [from[0], from[1], from[2], AUTO.includes(who) ? own[3] : Math.max(from[3], (min[who] || [STEP, STEP])[1])];
      copy[id] = take(id, r, me); copy[k] = take(k, me, r);
    }
    return { swap: k, layout: settle(copy, id) };
  }
  copy[id] = land(lay, id, x, y, ratio); return { swap: null, layout: copy };
}
export function nudge(lay, id, dx, dy, min = {}) {
  const a = lay[id], r = move(lay, id, a[0] + dx, a[1] + dy, null, min);
  if (r.layout[id][0] !== a[0] || r.layout[id][1] !== a[1]) return r.layout;
  let best = null;                                                                           // blocked: swap with the neighbor on that side that shares the most edge
  for (const [k, o] of Object.entries(lay)) { if (k === id) continue;
    const gap = dx > 0 ? o[0] - a[0] - a[2] : dx < 0 ? a[0] - o[0] - o[2] : dy > 0 ? o[1] - a[1] - a[3] : a[1] - o[1] - o[3];
    const share = dx ? Math.min(a[1] + a[3], o[1] + o[3]) - Math.max(a[1], o[1]) : Math.min(a[0] + a[2], o[0] + o[2]) - Math.max(a[0], o[0]);
    if (gap >= 0 && gap <= TOL && share > 0 && (!best || share > best[1])) best = [k, share]; }
  const m = best && move(lay, id, a[0], a[1], [lay[best[0]][0] + lay[best[0]][2] / 2, lay[best[0]][1] + lay[best[0]][3] / 2], min);
  return m?.swap ? m.layout : r.layout;   // no neighbor, or a swap refused (too narrow): the block stays
}
export function resize(lay, id, edge, to, min = {}) {
  const copy = l => Object.fromEntries(Object.entries(l).map(([k, r]) => [k, [...r]])); to = Math.round(to);
  if (edge === 'l') { const flip = l => Object.fromEntries(Object.entries(l).map(([k, r]) => [k, [NX - r[0] - r[2], r[1], r[2], r[3]]])); return flip(resize(flip(lay), id, 'r', NX - to, min)); }
  const L = copy(lay), a = L[id], mw = k => (min[k] || [STEP, STEP])[0], mh = (min[id] || [STEP, STEP])[1], others = Object.keys(L).filter(k => k !== id);
  const sameCols = r => r[0] < a[0] + a[2] && a[0] < r[0] + r[2], sameRows = r => r[1] < a[1] + a[3] && a[1] < r[1] + r[3];
  if (edge === 'b') { a[3] = Math.max(mh, to - a[1]); return settle(L, id); }
  if (edge === 't') { const end = a[1] + a[3], lo = Math.max(0, ...others.filter(k => sameCols(L[k]) && L[k][1] + L[k][3] <= a[1]).map(k => L[k][1] + L[k][3])); a[1] = clamp(to, lo, end - mh); a[3] = end - a[1]; return L; }
  const line = a[0] + a[2], side = others.filter(k => sameRows(L[k]) && L[k][0] >= line), near = side.filter(k => L[k][0] - line <= TOL);
  const within = k => L[k][1] >= a[1] - TOL && L[k][1] + L[k][3] <= a[1] + a[3] + TOL;
  const cover = near.find(k => !within(k) && L[k][1] <= a[1] + TOL && L[k][1] + L[k][3] >= a[1] + a[3] - TOL);
  if (cover) return resize(lay, cover, 'l', to + (L[cover][0] - line), min);
  const tied = near.filter(within);
  let hi = NX; for (const k of side) hi = Math.min(hi, tied.includes(k) ? L[k][0] + L[k][2] - mw(k) - (L[k][0] - line) : L[k][0]);
  let v = clamp(to, Math.min(a[0] + mw(id), line), Math.max(hi, line));                         // a block already under its minimum stays as it is
  const put = v => { const M = copy(L); M[id][2] = v - a[0]; for (const k of tied) { const r = M[k], end = r[0] + r[2]; r[0] += v - line; r[2] = end - r[0]; } return M; };
  const hit = M => [id, ...tied].some(k => Object.keys(M).some(j => j !== k && hits(M[k], M[j])));
  while (v !== line && hit(put(v))) v -= Math.sign(v - line);   // ponytail: steps back one unit at a time (7 blocks, 480 steps at most); covers neighbors that are only nearly lined up
  return put(v);
}
export const snapTo = (v, step) => Math.round(v / step) * step;
export function guide(me, others, edges = 'ltrb', pull = PULL) {
  const axis = (a, b, i) => { let best = null; const mine = [[a, me[a]], [b, me[b]]].filter(([e]) => edges.includes(e)); if (mine.length === 2) mine.push(['c', (me[a] + me[b]) / 2]);
    for (const o of others) for (const [e, v] of mine) for (const [at, u] of e === 'c' ? [[(o[a] + o[b]) / 2, o.u[i] + o.u[i + 2] / 2]] : [[o[a], o.u[i]], [o[b], o.u[i] + o.u[i + 2]]]) {
      const d = at - v; if (Math.abs(d) <= pull && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, at, u, edge: e }; }
    return best; };
  return { x: axis('l', 'r', 0), y: axis('t', 'b', 1) };
}
export function closed(lay, hidden) {
  const used = new Uint8Array(NX), gone = new Uint8Array(NX), out = [];
  for (const [k, r] of Object.entries(lay)) (hidden.includes(k) ? gone : used).fill(1, r[0], r[0] + r[2]);
  for (let i = 0; i < NX; i++) if (gone[i] && !used[i]) { if (out.length && out.at(-1)[1] === i) out.at(-1)[1] = i + 1; else out.push([i, i + 1]); }
  return out;
}
export function colTemplate(ranges) {
  if (!ranges.length) return ''; let at = 0; const parts = [];
  for (const [a, b] of [...ranges, [NX, NX]]) { if (a > at) parts.push(`repeat(${a - at}, minmax(0, 1fr))`); if (b > a) parts.push(`repeat(${b - a}, 0px)`); at = b; }
  return parts.join(' ');
}
export function fits(lay, W, hidden = []) {
  const col = W / (NX - closed(lay, hidden).reduce((n, [a, b]) => n + b - a, 0));
  return Object.entries(lay).every(([k, r]) => hidden.includes(k) || r[2] * col >= MIN[k][0]);
}
export function migrate(saved, o = {}) {
  const s = saved && typeof saved === 'object' ? saved : {}, strs = a => Array.isArray(a) ? a.filter(x => typeof x === 'string') : [];
  const out = { v: 1, snap: s.v === 1 ? s.snap !== false : true, nav: strs(s.nav), secs: {} };
  for (const p of ['.right', '.left']) if (Array.isArray(s.secs?.[p])) out.secs[p] = strs(s.secs[p]);
  if (s.v === 1) { for (const k of Object.keys(s.lays || {})) { const l = KEYS[k] && sane(s.lays[k], KEYS[k]); if (l) (out.lays ||= {})[k] = l; } return out; }
  const w = s.w && typeof s.w === 'object' ? s.w : {}, num = v => Number.isFinite(v) && v > 0, cols = Array.isArray(s.cols) && [...s.cols].sort().join() === 'left,right,stage' ? s.cols : ['left', 'stage', 'right'];
  if (s.swap || cols.join() !== 'left,stage,right' || num(w.left) || num(w.right) || num(w.split)) {   // 2.0.x columns: the other modes follow these two
    const t = { ...o, order: cols, swap: !!s.swap, ...(num(w.left) && { left: w.left }), ...(num(w.right) && { right: w.right }), ...(num(w.split) && { split: w.split }) };
    out.lays = { txt2img: template('plain', t), img2img: template('start', t) }; }
  return out;
}

let A = migrate(null); // the saved store, cleaned by migrate(): { v, snap, nav, secs, lays?: { mode key: layout } }
const base = {}; // the page's own order of tabs and sections, to reset to
let tmp = {};    // while arranging a mode that has no layout yet: the standard page as one, per kind
const MODE_NAMES = { txt2img: 'Text → Image', img2img: 'Image → Image', inpaint: 'Inpaint', video: 'Video', t2v: 'Video’s Text → video' };

if (globalThis.document) setup();

function setup() {
  const html = document.documentElement, nav = $('header nav'), grid = $('#create');
  const el = id => document.querySelector(BLOCKS[id]), box = id => grid.querySelector(`.fl-box[data-fl="${id}"]`);
  const save = () => store.set('arrange', JSON.stringify(A));
  const vars = (e, r) => { const s = e.style; s.setProperty('--fx', r[0] + 1); s.setProperty('--fy', r[1] + 1); s.setProperty('--fw', r[2]); s.setProperty('--fh', r[3]); };   // a place on the grid (CSS lines start at 1)
  const on = () => html.hasAttribute('data-arrange');
  // a box over each block while arranging: it takes the pointer and the keys. Library, settings and modes let clicks through (sections, tabs)
  grid.insertAdjacentHTML('beforeend', IDS.map(id => `<button type="button" class="fl-box${['library', 'settings', 'modes'].includes(id) ? ' panel' : ''}" data-fl="${id}" hidden aria-label="Move ${NAMES[id]}. Arrow keys move it, Shift and the arrow keys resize it."><span class="fl-name">${NAMES[id]}</span>${[...'lr', ...AUTO.includes(id) ? '' : 'tb'].map(e => `<span data-e="${e}"></span>`).join('')}</button>`).join('') +
    '<div class="fl-ghost" hidden></div><div class="fl-ghost" hidden></div><div class="fl-guide x" hidden></div><div class="fl-guide y" hidden></div><div class="fl-probe"></div>');
  const width = () => $('main').clientWidth - 24;   // #create's width in a free layout (its -8 px margins)
  const opts = () => ({ W: WIDE.matches ? width() + (PINNED.matches ? 0 : 280) : 1600, H: $('.fl-probe').offsetHeight || 860, modesPx: el('modes').offsetHeight || 38, dockPx: el('generate').offsetHeight || 100 });
  function load() {
    let saved = null; try { saved = JSON.parse(store.get('arrange') || 'null'); } catch {}
    A = migrate(saved, opts()); if (saved && JSON.stringify(A) !== store.get('arrange')) save();
  }
  load();
  base.nav = [...nav.querySelectorAll('[data-view]')].map(b => b.dataset.view);
  for (const p of ['.right', '.left']) base[p] = $$(`${p} > [data-sec]`).map(s => s.dataset.sec);

  // ---------- tabs and sections in the saved order ----------
  function applyOrder() {
    // a tab stays in its row or its menu (Tools, Find); the menus keep their place. New tabs stay where they are
    const want = [...A.nav.filter(v => base.nav.includes(v)), ...base.nav.filter(v => !A.nav.includes(v))].filter(v => v !== 'settings');
    for (const v of want) { const b = nav.querySelector(`button[data-view="${v}"]`); if (!b) continue; const p = b.parentElement; if (p === nav) nav.insertBefore(b, nav.querySelector('.navgroup')); else p.append(b); }
    for (const p of ['.right', '.left']) {
      const panel = $(p), ids = [...(A.secs[p] || []).filter(x => base[p].includes(x)), ...base[p].filter(x => !(A.secs[p] || []).includes(x))];
      for (const id of ids) { const s = panel.querySelector(`:scope > [data-sec="${id}"]`); if (s) panel.append(s); }
    }
  }

  // ---------- the blocks: this mode's layout, else the one it follows; none = the standard page (CSS as it was) ----------
  let cur = {};
  function place() {
    const key = keyOf(html.dataset.mode, html.dataset.vmode), kind = kindOf(key), f = follow(A.lays, key);
    const lay = f ? A.lays[f] : on() ? (tmp[kind] ??= template(kind, opts())) : null;
    const libOff = !PINNED.matches || html.dataset.lib === 'off', hid = libOff ? ['library'] : [];
    const free = !!lay && WIDE.matches && fits(lay, width(), hid);   // the same test while arranging and at rest, so ⠿ never flips between the two
    cur = { key, kind, lay, free };
    html.toggleAttribute('data-free', free); html.toggleAttribute('data-snap', on() && A.snap);
    $('#arrangeNarrow').hidden = !(on() && lay && WIDE.matches && !free);
    $('#arrangeWhich').textContent = ` Each mode has its own layout. This is ${MODE_NAMES[key]}${f === key ? '' : `, ${f ? `the same as ${MODE_NAMES[f]}` : 'standard'} until you change it`}.`;
    if (!free) return;
    for (const id of IDS) {
      const r = lay[id], b = box(id); b.hidden = !r; if (!r) continue;
      vars(el(id), r); vars(b, r); el(id).style.setProperty('--fl-min', MIN[id][1] + 'px');
    }
    box('library').firstChild.textContent = libOff ? 'Library (hidden)' : 'Library';
    grid.style.setProperty('--fl-n', bottom(lay));
    const cols = on() ? '' : colTemplate(closed(lay, hid));   // while arranging the library keeps its place, even when hidden
    if (cols) grid.style.setProperty('--fl-cols', cols); else grid.style.removeProperty('--fl-cols');
  }
  // the blocks that moved slide from where they were (180 ms). Interruptible: a new change starts from where they are on screen
  const still = matchMedia('(prefers-reduced-motion: reduce)'), anims = new Map();
  function flip(change) {
    const els = [...IDS.map(el), ...IDS.map(box)], was = els.map(e => e.getBoundingClientRect());
    for (const a of anims.values()) a.cancel(); anims.clear();
    change();
    if (still.matches) return;
    els.forEach((e, i) => {
      const a = was[i], b = e.getBoundingClientRect(), dx = a.left - b.left, dy = a.top - b.top;
      if (!a.width || !b.width || (Math.abs(dx) < 1 && Math.abs(dy) < 1)) return;
      anims.set(e, e.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 180, easing: 'cubic-bezier(.2, .8, .2, 1)' }));
    });
  }
  // a change of the layout on screen: saved for this mode (it stops following another), then shown. Nothing changed = nothing saved
  function keep(lay) {
    if (!lay || same(lay, cur.lay)) return false;
    if (A.lays) delete A.lays[cur.key];
    (A.lays ||= {})[cur.key] = lay; save(); return true;   // re-added last: the newest layout is the last key
  }
  const commit = lay => keep(lay) && (flip(place), true);
  // grid units in px now, and the minimum sizes in units (whole grid steps while snap is on)
  function units() {
    const x = grid.getBoundingClientRect().width / NX, y = $('.fl-probe').offsetHeight / NY, up = v => A.snap ? Math.ceil(v / STEP) * STEP : v;
    return { x, y, ratio: x / y, min: Object.fromEntries(IDS.map(id => [id, [up(Math.ceil(MIN[id][0] / x)), up(Math.ceil(MIN[id][1] / y))]])) };
  }
  const say = id => { const r = cur.lay[id]; $('#arrangeLive').textContent = `${NAMES[id]}: column ${Math.round(r[0] / STEP) + 1}, row ${Math.round(r[1] / STEP) + 1}, ${Math.round(r[2] / STEP)} wide, ${Math.round(r[3] / STEP)} tall`; };
  applyOrder(); place();
  let raf = 0; addEventListener('resize', () => { finish(null); cancelAnimationFrame(raf); raf = requestAnimationFrame(place); });   // a resize or a mode change drops a drag
  new MutationObserver(ms => {
    finish(null);
    if (ms.some(m => m.attributeName === 'data-incog') && !html.hasAttribute('data-incog')) { load(); tmp = {}; applyOrder(); $('#arrangeSnap').checked = A.snap; }   // incognito off: what was changed in it is gone
    place();
  }).observe(html, { attributes: true, attributeFilter: ['data-mode', 'data-vmode', 'data-lib', 'data-incog'] });

  // ---------- keyboard: a focused box moves by the arrow keys (one grid step, or one unit with snap off); Shift + arrows resize it ----------
  const step = (v, d) => A.snap ? snapTo(v + d * STEP, STEP) : v + d;   // with snap on, a block off the grid lands back on it
  grid.addEventListener('keydown', e => {
    const b = e.target.closest?.('.fl-box'), d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!b || !d || !cur.free || e.ctrlKey || e.altKey || e.metaKey) return;
    e.preventDefault(); e.stopPropagation();   // else app.js steps the preview on ← / →
    const id = b.dataset.fl, r = cur.lay[id], { min } = units();
    const lay = !e.shiftKey ? nudge(cur.lay, id, d[0] ? step(r[0], d[0]) - r[0] : 0, d[1] ? step(r[1], d[1]) - r[1] : 0, min)
      : d[0] ? resize(cur.lay, id, 'r', step(r[0] + r[2], d[0]), min) : AUTO.includes(id) ? null : resize(cur.lay, id, 'b', step(r[1] + r[3], d[1]), min);
    if (lay && commit(lay)) say(id);
  });

  // ---------- pointer: drag a box to move its block, an edge to resize it. Nothing reflows while dragging: the block follows the pointer
  // (transform), a ghost shows where it will land and the blocks that would move fade. One layout on drop, then the settle ----------
  const [ghost, ghost2] = grid.querySelectorAll('.fl-ghost'), [lineX, lineY] = grid.querySelectorAll('.fl-guide');
  let D = null;   // the drag in progress
  grid.addEventListener('pointerdown', e => {
    const b = e.target.closest('.fl-box'); if (!b || e.button || D || !cur.free) return;
    const edge = e.target.closest('[data-e]')?.dataset.e, id = b.dataset.fl;
    e.preventDefault(); b.focus({ preventScroll: true });
    for (const a of anims.values()) a.cancel(); anims.clear();
    let cap = true; try { b.setPointerCapture(e.pointerId); } catch { cap = false; }   // made-up events (checks) have no capture
    const g = grid.getBoundingClientRect(), area = el => { const r = el.getBoundingClientRect(); return { l: r.left - g.left - 8, t: r.top - g.top - 8, r: r.right - g.left + 8, b: r.bottom - g.top + 8 }; };
    D = { id, edge, b, blk: el(id), cap, g, pid: e.pointerId, maxY: document.documentElement.scrollHeight - innerHeight, u: units(), start: cur.lay, R: area(b), x0: e.clientX, y0: e.clientY, px: e.clientX, py: e.clientY, sy: scrollY, top: $('header').getBoundingClientRect().bottom,
      others: [{ l: 0, t: 0, r: g.width, b: 0, u: [0, 0, NX, 0] }, ...IDS.filter(k => k !== id && cur.lay[k]).map(k => ({ ...area(box(k)), u: cur.lay[k] }))], last: '', lay: cur.lay, raf: 0 };
    html.toggleAttribute('data-fl-drag', true); b.classList.add('fl-drag'); if (!edge) D.blk.classList.add('fl-drag');
    for (const [t, f] of [['pointermove', track], ['pointerup', up], ['pointercancel', cancel], ['lostpointercapture', lost]]) b.addEventListener(t, f);
  });
  function track(e) { if (!D || e.pointerId !== D.pid) return; if (!e.buttons) return up(e); D.px = e.clientX; D.py = e.clientY; D.raf ||= requestAnimationFrame(frame); }   // no button down: the pointerup was missed
  function up(e) { if (!D || e.pointerId !== D.pid) return; D.px = e.clientX; D.py = e.clientY; cancelAnimationFrame(D.raf); frame(); finish(D.lay); }
  function cancel(e) { if (D && e.pointerId === D.pid) finish(null); }
  addEventListener('blur', () => finish(null));   // the window lost the pointer (another app, a dialog)
  function lost() { if (D?.cap) finish(null); }   // capture taken away without a pointerup
  function frame() {   // one per frame at most; measures nothing
    const d = D; if (!d) return; d.raf = 0;
    const { u, id, start, R } = d, r = start[id], s = scrollY - d.sy, dx = d.px - d.x0, dy = d.py - d.y0 + s;
    let lay, swap = null, gx = null, gy = null, tx = dx, ty = dy;
    if (!d.edge) {
      let x = r[0] + dx / u.x, y = r[1] + dy / u.y;
      if (A.snap) { x = snapTo(x, STEP); y = snapTo(y, STEP); }
      else {   // smart guides: a line shows and the block is pulled when an edge or the middle lines up with another block's
        const m = guide({ l: R.l + dx, r: R.r + dx, t: R.t + dy, b: R.b + dy }, d.others);
        if ((gx = m.x)) { x = { l: gx.u, r: gx.u - r[2], c: gx.u - r[2] / 2 }[gx.edge]; tx += gx.d; }
        if ((gy = m.y)) { y = { t: gy.u, b: gy.u - r[3], c: gy.u - r[3] / 2 }[gy.edge]; ty += gy.d; }
      }
      ({ swap, layout: lay } = move(start, id, Math.round(x), Math.round(y), [(d.px - d.g.left) / u.x, (d.py - d.g.top + s) / u.y], u.min, u.ratio));
      d.blk.style.transform = d.b.style.transform = `translate(${tx}px, ${ty}px)`;
    } else {
      const across = 'lr'.includes(d.edge), was = { l: r[0], r: r[0] + r[2], t: r[1], b: r[1] + r[3] }[d.edge];
      let line = was + (across ? dx / u.x : dy / u.y);
      if (A.snap) line = snapTo(line, STEP);
      else { const m = guide({ ...R, [d.edge]: R[d.edge] + (across ? dx : dy) }, d.others, d.edge)[across ? 'x' : 'y']; if (m) { line = m.u; if (across) gx = m; else gy = m; } }
      lay = resize(start, id, d.edge, line, u.min);
    }
    const key = JSON.stringify(lay);
    if (key !== d.last) {   // the landing place changed: ghost, swap partner, the blocks that would move
      const g0 = ghost.hidden ? null : ghost.getBoundingClientRect();
      d.last = key; d.lay = lay; ghost.hidden = false; vars(ghost, lay[id]);
      ghost2.hidden = !swap; if (swap) vars(ghost2, lay[swap]);
      for (const k of IDS) if (k !== id) { const moved = !!start[k] && JSON.stringify(lay[k]) !== JSON.stringify(start[k]); el(k).classList.toggle('fl-push', moved); box(k).classList.toggle('fl-push', moved); }
      if (g0 && !still.matches) { const g1 = ghost.getBoundingClientRect(); ghost.animate([{ transform: `translate(${g0.left - g1.left}px, ${g0.top - g1.top}px)` }, { transform: 'none' }], { duration: 90, easing: 'ease-out' }); }
    }
    lineX.hidden = !gx; if (gx) lineX.style.translate = `${gx.at + (gx.edge === 'l' ? 8 : gx.edge === 'r' ? -8 : 0)}px 0`;
    lineY.hidden = !gy; if (gy) lineY.style.translate = `0 ${gy.at + (gy.edge === 't' ? 8 : gy.edge === 'b' ? -8 : 0)}px`;
    const edgeY = d.py < d.top + 48 ? -1 : d.py > innerHeight - 48 ? 1 : 0;   // near the top or the bottom of the window: the page scrolls
    if (edgeY && (edgeY < 0 ? scrollY > 0 : scrollY < d.maxY)) { scrollBy(0, edgeY * 12); d.raf = requestAnimationFrame(frame); }   // never past the page's end, so a held pointer cannot run away
  }
  function finish(lay) {   // the drag ends: the block settles where the ghost was (or slides back), and the layout is saved if it changed
    const d = D; if (!d) return; D = null; cancelAnimationFrame(d.raf);
    for (const [t, f] of [['pointermove', track], ['pointerup', up], ['pointercancel', cancel], ['lostpointercapture', lost]]) d.b.removeEventListener(t, f);
    flip(() => {
      for (const k of IDS) { for (const e of [el(k), box(k)]) e.classList.remove('fl-drag', 'fl-push'); }
      d.blk.style.transform = d.b.style.transform = ''; ghost.hidden = ghost2.hidden = lineX.hidden = lineY.hidden = true; html.removeAttribute('data-fl-drag');
      const kept = keep(lay); place(); if (kept) say(d.id);
    });
  }

  // ---------- the switch ----------
  function set(v) {
    const inside = !v && document.activeElement?.closest('.fl-box, #arrangeBar');
    if (v && !grid.classList.contains('on')) show('create');   // show() also puts back the tab's old scroll position
    flip(() => {
      html.toggleAttribute('data-arrange', v); $('#arrangeBtn').setAttribute('aria-pressed', v); $('#arrangeBar').hidden = !v;
      html.style.setProperty('--head-h', $('header').offsetHeight + 'px');   // the bar changes the header's height: measured now, not a frame later (app.js keeps it up to date)
      tmp = {}; place();
    });
    for (const el of movable()) { el.draggable = v; el.classList.toggle('mv', v); }
    if (inside) $('#arrangeBtn').focus({ preventScroll: true });   // the focused box or button is hidden now
    if (v) toast(WIDE.matches ? 'Drag the blocks, the tabs and the sections. Esc when you are done.' : 'Drag the tabs and the sections.');
  }
  (window.COMMANDS ||= []).push({ name: 'Arrange the layout', hint: 'Move and resize the parts of Create', keys: 'layout move drag grid snap blocks', run: () => { if (!on()) set(true); } }); // Ctrl+K
  const movable = () => [...nav.querySelectorAll('[data-view]'), ...$$('.right > [data-sec], .left > [data-sec]')];
  $('#arrangeBtn').onclick = () => set(!on());
  $('#arrangeDone').onclick = () => set(false);
  $('#arrangeSnap').checked = A.snap;
  $('#arrangeSnap').onchange = e => { A.snap = e.target.checked; save(); place(); };
  $('#arrangeReset').onclick = () => { A = { ...migrate(null), snap: A.snap }; tmp = {}; save(); flip(() => { applyOrder(); place(); }); toast('Layout back to how it came'); };
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && D) { e.preventDefault(); e.stopImmediatePropagation(); finish(null); } }, true);   // Esc drops a drag first
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && on() && !$('dialog[open]')) set(false); });
  // a section's title can't be clicked open or shut while being arranged (that click would be a drag's start)
  document.addEventListener('click', e => { if (on() && e.target.closest('.right > [data-sec] > summary')) e.preventDefault(); }, true);

  // ---------- drag to reorder: tabs among tabs, sections among the sections of their panel ----------
  let drag = null;
  document.addEventListener('dragstart', e => {
    if (!on()) return;
    const el = e.target.closest('.mv'); if (!el) return;
    drag = el; el.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', '');
  });
  document.addEventListener('dragover', e => {
    if (!drag) return;
    const over = e.target.closest('.mv'); if (!over || over === drag || over.parentElement !== drag.parentElement) return;
    e.preventDefault();
    const r = over.getBoundingClientRect(), row = over.parentElement === nav, after = row ? e.clientX > r.left + r.width / 2 : e.clientY > r.top + r.height / 2;
    over.parentElement.insertBefore(drag, after ? over.nextSibling : over);
  });
  document.addEventListener('drop', e => { if (drag) e.preventDefault(); });
  document.addEventListener('dragend', () => {
    if (!drag) return;
    drag.classList.remove('dragging'); drag = null;
    A.nav = [...nav.querySelectorAll('[data-view]')].map(b => b.dataset.view);
    for (const p of ['.right', '.left']) A.secs[p] = $$(`${p} > [data-sec]`).map(s => s.dataset.sec);
    save(); applyOrder();
  });
}
