// Zoom (zoom.js): a magnifying glass and fullscreen for any picture stage. Zoom.attach(stage, { source, full }) puts two round
// buttons on the stage: the magnifier (a window that follows the pointer and shows the picture 3× sharper than the screen does;
// the mouse wheel over it changes that, 2× to 8×) and, unless full is false, Fullscreen (the stage alone, the browser's own).
// source(): the <img>, <video> or <canvas> to magnify (default: the first one in the stage). A blurred picture (class blur) is
// never magnified. Attaching twice to the same stage is fine: the buttons are made once per element. The magnifier is drawn
// straight from the picture, so it works in fullscreen too, and on a canvas while you paint. fitRect() is pure (test.mjs).
// Zooming in (zoom: true): a click on the picture doubles it around that spot, the wheel over it goes in or out, dragging moves it;
// out stops at the picture's own size, in goes far enough to see single pixels. Esc (or a click at the deepest zoom) puts it back.
// click: false keeps the click for something else (the Cutout canvas paints: there the right mouse button drags). A new picture in
// the same stage starts at its own size again. A CSS transform on the picture itself, so the magnifier and the brush keep working.
// A module loaded after app.js; uses its helpers ($, $$, icon).

// Where a picture drawn with object-fit: contain sits inside a box: [x, y, w, h] in the box's own pixels.
export function fitRect(nw, nh, bw, bh) {
  if (!(nw > 0 && nh > 0 && bw > 0 && bh > 0)) return null;
  const s = Math.min(bw / nw, bh / nh), w = nw * s, h = nh * s;
  return [(bw - w) / 2, (bh - h) / 2, w, h];
}
// The prompt with tags added at the end (none that are already there, however the prompt spaces them); the text to put back.
export function appendTags(prompt, tags) {
  const have = new Set(String(prompt || '').split(',').map(t => t.trim().toLowerCase()).filter(Boolean));
  const add = tags.filter(t => t && !have.has(t.trim().toLowerCase()));
  const base = String(prompt || '').replace(/[\s,]+$/, '');
  return { text: add.length ? (base ? base + ', ' : '') + add.join(', ') : base || String(prompt || ''), added: add.length };
}

const SIZE = 240, MIN = 2, MAX = 8;
const natural = el => el.tagName === 'VIDEO' ? [el.videoWidth, el.videoHeight] : el.tagName === 'CANVAS' ? [el.width, el.height] : [el.naturalWidth, el.naturalHeight];

// The zoom after a step from z: in doubles (a click) or goes up a fifth (the wheel), out the reverse, never under 1 (the picture's
// own size) or over max, where one picture pixel is 24 screen pixels (or 4×, for a tiny picture). Pure (test.mjs).
export function zoomStep(z, f, max) { return Math.min(Math.max(4, max), Math.max(1, z * f)); }
// The shift that keeps the point p (from the picture's drawn center, at shift t and zoom z) still after zooming to nz; clamped so
// the picture's edge never passes where it was at its own size (half: half the drawn picture's width or height at zoom 1).
export function keepPoint(p, t, z, nz, half) { const n = p - (p - t) / z * nz, lim = half * (nz - 1); return Math.max(-lim, Math.min(lim, n)); }

function attach(stage, { source, full = true, zoom = true, click = true } = {}) {
  if (!stage || stage.dataset.zoom) return;
  stage.dataset.zoom = '1';
  const src = source || (() => [...stage.querySelectorAll('img, video, canvas')].find(x => !x.hidden && x.offsetWidth));
  const loupe = document.createElement('canvas'); loupe.className = 'loupe'; loupe.hidden = true;
  const dpr = devicePixelRatio || 1; loupe.width = loupe.height = SIZE * dpr; Object.assign(loupe.style, { width: SIZE + 'px', height: SIZE + 'px' });
  const g = loupe.getContext('2d');
  const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'lbnav zoombtn'; btn.innerHTML = icon('search');
  btn.setAttribute('aria-pressed', 'false'); btn.title = 'Magnifying glass: a close look wherever the pointer is (wheel: stronger or weaker)';
  stage.append(loupe, btn);
  let on = false, k = 3;
  const set = v => { on = v; btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', on); if (!on) loupe.hidden = true; };
  btn.onclick = e => { e.stopPropagation(); set(!on); };
  function draw(e) {
    const el = src(); if (!on || !el || el.classList.contains('blur')) return loupe.hidden = true;
    const [nw, nh] = natural(el), r = el.getBoundingClientRect(), fit = fitRect(nw, nh, r.width, r.height); if (!fit) return loupe.hidden = true;
    const [fx, fy, fw, fh] = fit, x = e.clientX - r.left - fx, y = e.clientY - r.top - fy;
    if (x < 0 || y < 0 || x > fw || y > fh) return loupe.hidden = true;
    const s = fw / nw, span = SIZE / (s * k); // source pixels shown across the window
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.fillStyle = '#000'; g.fillRect(0, 0, loupe.width, loupe.height);
    try { g.drawImage(el, x / s - span / 2, y / s - span / 2, span, span, 0, 0, loupe.width, loupe.height); } catch { return loupe.hidden = true; }
    const sr = stage.getBoundingClientRect();
    Object.assign(loupe.style, { left: e.clientX - sr.left + 'px', top: e.clientY - sr.top + 'px' }); loupe.hidden = false;
  }
  stage.addEventListener('pointermove', draw);
  stage.addEventListener('pointerleave', () => { loupe.hidden = true; });
  stage.addEventListener('wheel', e => { if (!on || loupe.hidden) return; e.preventDefault(); k = Math.max(MIN, Math.min(MAX, k + (e.deltaY < 0 ? 1 : -1))); draw(e); }, { passive: false });
  if (zoom) panzoom(stage, src, click);
  if (full && !stage.querySelector('.lbfull')) {
    const fb = document.createElement('button'); fb.type = 'button'; fb.className = 'lbnav lbfull'; fb.innerHTML = icon('full');
    fb.title = 'Fullscreen (Esc to leave)'; fb.setAttribute('aria-label', 'Fullscreen');
    fb.onclick = async e => {
      e.stopPropagation();
      if (document.fullscreenElement === stage) return document.exitFullscreen();
      if (stage.classList.contains('zoomfull')) return stage.classList.remove('zoomfull');
      try { await Promise.race([stage.requestFullscreen(), new Promise((_, no) => setTimeout(no, 600))]); } catch {} // refused, or never answered
      if (document.fullscreenElement !== stage) stage.classList.add('zoomfull'); // no browser fullscreen here: fill the window instead
    };
    addEventListener('keydown', e => { if (e.key === 'Escape' && stage.classList.contains('zoomfull')) { e.preventDefault(); e.stopPropagation(); stage.classList.remove('zoomfull'); } }, true);
    stage.append(fb);
  }
}

// Click, wheel and drag zoom on a stage's picture. The transform is translate(t) scale(z) around the picture's center; a point
// under the pointer stays under it while zooming. z = 1 means no transform at all, so nothing else changes until you zoom.
function panzoom(stage, src, click) {
  let el = null, nat = '', z = 1, tx = 0, ty = 0, drag = null, timer = 0;
  const cur = () => { const e = src(); if (!e || e.classList.contains('blur')) return null; const n = natural(e).join('x'); if (e !== el || n !== nat) { reset(); el = e; nat = n; e.addEventListener(e.tagName === 'VIDEO' ? 'loadedmetadata' : 'load', reset); } return e; }; // a new picture: start over, at once when it loads
  const geo = () => { const r = el.getBoundingClientRect(), [nw, nh] = natural(el), fit = fitRect(nw, nh, r.width / z, r.height / z); return { cx: r.left + r.width / 2 - tx, cy: r.top + r.height / 2 - ty, fit, nw }; }; // the drawn center at zoom 1, and the picture inside its box
  function reset() { if (el) { el.style.transform = ''; el.classList.remove('pixels'); } stage.classList.remove('zoomed'); z = 1; tx = ty = 0; }
  function apply() {
    el.style.transform = z > 1 ? `translate(${tx}px, ${ty}px) scale(${z})` : '';
    stage.classList.toggle('zoomed', z > 1);
    const { fit, nw } = geo(); el.classList.toggle('pixels', !!fit && fit[2] * z / nw >= 3); // 3 screen pixels per picture pixel: show them square
  }
  function zoomAt(f, x, y) {
    if (!cur()) return;
    const { cx, cy, fit, nw } = geo(); if (!fit) return;
    const max = 24 * nw / fit[2], nz = zoomStep(z, f, max);
    if (nz === z) { if (f > 1 && z > 1) reset(); return; } // a click at the deepest zoom: back to the picture's size
    tx = keepPoint(x - cx, tx, z, nz, fit[2] / 2); ty = keepPoint(y - cy, ty, z, nz, fit[3] / 2); z = nz;
    if (z === 1) tx = ty = 0;
    apply();
  }
  stage.addEventListener('wheel', e => { if (e.target !== src() || !cur()) return; e.preventDefault(); zoomAt(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX, e.clientY); }, { passive: false });
  stage.addEventListener('pointerdown', e => {
    if (e.target !== src() || !cur() || e.button !== (click ? 0 : 2)) return;
    if (z > 1) e.preventDefault(); // else the browser starts dragging the picture itself and cancels the pointer
    drag = { x: e.clientX, y: e.clientY, tx, ty, moved: false }; // no pointer capture: it would steal the picture's own clicks (a double click is Fullscreen)
  });
  addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (Math.hypot(dx, dy) > 4) drag.moved = true;
    if (!drag.moved || z === 1) return;
    const { fit } = geo(); if (!fit) return;
    const lx = fit[2] / 2 * (z - 1), ly = fit[3] / 2 * (z - 1); // its edges stay in reach
    tx = Math.max(-lx, Math.min(lx, drag.tx + dx)); ty = Math.max(-ly, Math.min(ly, drag.ty + dy));
    apply();
  });
  const up = e => {
    if (!drag) return;
    const was = drag; drag = null;
    if (!was.moved && click && e.type === 'pointerup') { clearTimeout(timer); timer = setTimeout(() => zoomAt(2, e.clientX, e.clientY), 230); } // a double click is Fullscreen, not two zooms
  };
  addEventListener('pointerup', up); addEventListener('pointercancel', up);
  stage.addEventListener('dblclick', () => clearTimeout(timer));
  if (!click) stage.addEventListener('contextmenu', e => { if (e.target === src() && z > 1) e.preventDefault(); }); // the right button drags here
  addEventListener('keydown', e => { if (e.key === 'Escape' && z > 1 && cur() && el.offsetParent !== null) { e.preventDefault(); e.stopPropagation(); reset(); } }, true); // Esc: back to the picture's size first
}

if (globalThis.document) {
  window.Zoom = { attach };
  attach($('.lbstage'), { full: false, source: () => $('#lbVid').hidden ? $('#lbImg') : $('#lbVid') }); // the open gallery image (its own Fullscreen)
  attach($('#frame'), { full: false, zoom: false, source: () => $('#previewVid').hidden ? $('#previewImg') : $('#previewVid') }); // the Create preview: a click opens it, so no zoom here
  attach($('.cowrap'), { click: false, source: () => $('#coCanvas') }); // the Cutout tab: the left button paints, the right one drags
}
