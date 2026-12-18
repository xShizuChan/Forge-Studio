// Arrange (the ⠿ button in the top bar): move the UI around like a game lets you. While it is on, the tabs and the sections of
// the Create page can be dragged into a new order, the three columns moved left or right, and the prompt and the picture
// swapped. The resize handles (side panels, prompt / picture split, picture height) work at any time from 1100 px up.
// Settings, the Forge buttons and the generate dock stay where they are. Kept per browser (store 'arrange'), like Customize.
// A module loaded after app.js; uses its helpers ($, $$, esc, icon, store, toast, show).

export const NX = 480, NY = 360, STEP = 10, TOL = 5, PULL = 6; // ponytail: the grid is a knob; changing NX / NY after a release needs a v: 2 migration
export const BLOCKS = { library: '.left', modes: '.modebar', start: '#initCard', prompt: '.promptcard', picture: '.preview', generate: '.dock', settings: '.right' };
export const NAMES = { library: 'Library', modes: 'Modes', start: 'Start image', prompt: 'Prompt', picture: 'Picture', generate: 'Generate', settings: 'Picture settings' };
export const AUTO = ['modes', 'generate'];   // as tall as their content
export const MIN = { library: [180, 150], modes: [280, 40], start: [280, 240], prompt: [280, 220], picture: [220, 200], generate: [280, 40], settings: [230, 200] }; // px: width, height
const IDS = Object.keys(BLOCKS);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const hits = (a, b) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
// One layout per mode. Video's Text → video has no start image, so it has its own key. plain = no start image, start = with one
export const KEYS = { txt2img: 'plain', img2img: 'start', inpaint: 'start', video: 'start', t2v: 'plain' };
export const keyOf = (mode, vmode) => mode === 'video' && vmode === 't2v' ? 't2v' : KEYS[mode] ? mode : 'txt2img';
export const kindOf = key => KEYS[key] || 'plain';
// The mode's own layout, else the newest one with the same blocks (lays keeps the newest last), else null: the standard page
export const follow = (lays, key) => lays?.[key] ? key : Object.keys(lays || {}).reverse().find(k => KEYS[k] === kindOf(key)) || null;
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
  if (kind === 'start') { L.start = [bx, 0, bw, R]; L.picture = [px, mh + ph + dh, pw, 14]; } else L.picture = [bx, 0, bw, R];
  return Object.fromEntries(Object.entries(L).map(([k, r]) => [k, r.map(v => v * STEP)]));
}
export function sane(lay, kind) {
  if (!lay || typeof lay !== 'object') return null;
  const ids = IDS.filter(k => kind === 'start' || k !== 'start'), out = {};
  for (const k of ids) { const r = lay[k]; if (!Array.isArray(r) || r.length !== 4 || !r.every(Number.isFinite)) continue;
    const w = clamp(Math.round(r[2]), STEP, NX), h = clamp(Math.round(r[3]), STEP, 20 * NY); out[k] = [clamp(Math.round(r[0]), 0, NX - w), Math.max(0, Math.round(r[1])), w, h]; }
  if (!Object.keys(out).length) return null;
  const def = template(kind); let y = bottom(out);
  for (const k of ids) if (!out[k]) { out[k] = [0, y, def[k][2], def[k][3]]; y += def[k][3]; }
  return settle(out);
}
export function land(lay, id, x, y, ratio = 1.6) {   // ratio: how many rows one column is worth (about column px / row px)
  const [, , w, h] = lay[id], os = Object.keys(lay).filter(k => k !== id).map(k => lay[k]);
  const free = (ax, ay) => ax >= 0 && ax + w <= NX && ay >= 0 && !os.some(o => hits([ax, ay, w, h], o));
  x = clamp(Math.round(x), 0, NX - w); y = Math.max(0, Math.round(y));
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
  return best ? move(lay, id, 0, 0, [lay[best[0]][0] + lay[best[0]][2] / 2, lay[best[0]][1] + lay[best[0]][3] / 2], min).layout : r.layout;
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

const A = { nav: [], cols: ['left', 'stage', 'right'], swap: false, secs: {}, w: {} }; // the saved layout, over the defaults below
const LIM = { left: [200, 480], right: [260, 520], split: [28, 65], frame: [180, 900] };
const base = {}; // the page's own order, to reset to

if (globalThis.document) setup();

function setup() {
  const html = document.documentElement, nav = $('header nav');
  try { Object.assign(A, JSON.parse(store.get('arrange') || '{}')); } catch {}
  base.nav = [...nav.querySelectorAll('[data-view]')].map(b => b.dataset.view);
  for (const p of ['.right', '.left']) base[p] = $$(`${p} > [data-sec]`).map(s => s.dataset.sec);
  const save = () => store.set('arrange', JSON.stringify(A));

  // ---------- apply ----------
  function apply() {
    // tabs: the saved order, new tabs where they are. A tab stays in its row or its menu (Tools, Find); the menus keep their place
    const want = [...A.nav.filter(v => base.nav.includes(v)), ...base.nav.filter(v => !A.nav.includes(v))].filter(v => v !== 'settings');
    for (const v of want) { const b = $(`button[data-view="${v}"]`, nav); if (!b) continue; const p = b.parentElement; if (p === nav) nav.insertBefore(b, nav.querySelector('.navgroup')); else p.append(b); }
    // sections of the Create page
    for (const p of ['.right', '.left']) {
      const box = $(p), ids = [...(A.secs[p] || []).filter(x => base[p].includes(x)), ...base[p].filter(x => !(A.secs[p] || []).includes(x))];
      for (const id of ids) { const s = $(`${p} > [data-sec="${id}"]`); if (s) box.append(s); }
    }
    // columns and widths: CSS variables, so the narrow layouts (media queries) still win
    const w = { left: 264, right: 324, ...A.w }, col = c => c === 'stage' ? 'minmax(0, 1fr)' : `${w[c]}px`;
    html.style.setProperty('--cols', A.cols.map(col).join(' '));
    html.style.setProperty('--cols-nolib', A.cols.filter(c => c !== 'left').map(col).join(' '));
    A.cols.forEach((c, i) => { $(`#create > .${c}`).style.order = i; });
    html.toggleAttribute('data-swap', !!A.swap);
    html.style.setProperty('--split', (A.w.split || 42) + '%');
    html.style.setProperty('--frame-h', (A.w.frame || 300) + 'px');
  }
  apply();

  // ---------- the switch ----------
  const on = () => html.hasAttribute('data-arrange');
  function set(v) {
    html.toggleAttribute('data-arrange', v); $('#arrangeBtn').setAttribute('aria-pressed', v); $('#arrangeBar').hidden = !v;
    for (const el of movable()) { el.draggable = v; el.classList.toggle('mv', v); }
    if (v) { show('create'); toast('Drag the tabs and the sections. The arrows move the columns.'); }
  }
  const movable = () => [...nav.querySelectorAll('[data-view]'), ...$$('.right > [data-sec], .left > [data-sec]')];
  $('#arrangeBtn').onclick = () => set(!on());
  $('#arrangeDone').onclick = () => set(false);
  $('#arrangeReset').onclick = () => { Object.assign(A, { nav: [], cols: ['left', 'stage', 'right'], swap: false, secs: {}, w: {} }); save(); apply(); toast('Layout back to how it came'); };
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
    save(); apply();
  });

  // ---------- the arrows: a column left or right; prompt and picture swapped ----------
  for (const c of ['left', 'stage', 'right']) $(c === 'stage' ? '.stage > .modebar' : `#create > .${c}`).insertAdjacentHTML('afterbegin',
    `<div class="arrows" data-col="${c}"><button type="button" data-d="-1" title="Move this column left">${icon('left')}</button><span>${{ left: 'Library', stage: 'Prompt and picture', right: 'Picture settings' }[c]}</span><button type="button" data-d="1" title="Move this column right">${icon('right')}</button></div>`);
  $('#arrangeSwap').onclick = () => { A.swap = !A.swap; save(); apply(); };
  document.addEventListener('click', e => {
    const b = e.target.closest('.arrows button'); if (!b) return;
    const c = b.closest('.arrows').dataset.col, i = A.cols.indexOf(c), j = i + +b.dataset.d;
    if (j < 0 || j >= A.cols.length) return;
    [A.cols[i], A.cols[j]] = [A.cols[j], A.cols[i]]; save(); apply();
  });

  // ---------- resize handles (any time, from 1100 px): drag sets the width, a double-click puts the default back ----------
  const H = [['.left', 'left', 'afterbegin', 'Drag to make the library wider or narrower'], ['.right', 'right', 'afterbegin', 'Drag to make the settings panel wider or narrower'],
    ['.promptcard', 'split', 'beforeend', 'Drag to give the prompt or the picture more room'], ['.frame', 'frame', 'beforeend', 'Drag to make the picture box taller or shorter']];
  for (const [sel, k, where, tip] of H) $(sel).insertAdjacentHTML(where, `<div class="rsz rsz-${k}" data-rsz="${k}" title="${tip} (double-click: back to normal)"></div>`);
  document.addEventListener('pointerdown', e => {
    const h = e.target.closest('[data-rsz]'); if (!h || e.button) return;
    e.preventDefault(); try { h.setPointerCapture(e.pointerId); } catch {}
    const k = h.dataset.rsz, [lo, hi] = LIM[k], x0 = e.clientX, y0 = e.clientY, stage = $('.stage').getBoundingClientRect();
    const w = { left: 264, right: 324, split: 42, frame: 300, ...A.w }, v0 = w[k], sign = (k === 'left' && A.cols.indexOf('left') > A.cols.indexOf('stage')) || (k === 'right' && A.cols.indexOf('right') < A.cols.indexOf('stage')) || (k === 'split' && A.swap) ? -1 : 1;
    const move = ev => {
      const d = k === 'frame' ? ev.clientY - y0 : (ev.clientX - x0) * sign, v = k === 'split' ? v0 + d / stage.width * 100 : v0 + d;
      A.w[k] = Math.round(Math.max(lo, Math.min(hi, v)) * 10) / 10; apply();
    };
    h.addEventListener('pointermove', move);
    h.addEventListener('pointerup', () => { h.removeEventListener('pointermove', move); save(); }, { once: true });
  });
  document.addEventListener('dblclick', e => { const h = e.target.closest('[data-rsz]'); if (h) { delete A.w[h.dataset.rsz]; save(); apply(); } });
}
