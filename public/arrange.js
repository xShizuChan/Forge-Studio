// Arrange (the ⠿ button in the top bar): move the UI around like a game lets you. While it is on, the tabs and the sections of
// the Create page can be dragged into a new order, the three columns moved left or right, and the prompt and the picture
// swapped. The resize handles (side panels, prompt / picture split, picture height) work at any time from 1100 px up.
// Settings, the Forge buttons and the generate dock stay where they are. Kept per browser (store 'arrange'), like Customize.
// A module loaded after app.js; uses its helpers ($, $$, esc, icon, store, toast, show).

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
