// Zoom (zoom.js): a magnifying glass and fullscreen for any picture stage. Zoom.attach(stage, { source, full }) puts two round
// buttons on the stage: the magnifier (a window that follows the pointer and shows the picture 3× sharper than the screen does;
// the mouse wheel over it changes that, 2× to 8×) and, unless full is false, Fullscreen (the stage alone, the browser's own).
// source(): the <img>, <video> or <canvas> to magnify (default: the first one in the stage). A blurred picture (class blur) is
// never magnified. Attaching twice to the same stage is fine: the buttons are made once per element. The magnifier is drawn
// straight from the picture, so it works in fullscreen too, and on a canvas while you paint. fitRect() is pure (test.mjs).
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

function attach(stage, { source, full = true } = {}) {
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

if (globalThis.document) {
  window.Zoom = { attach };
  attach($('.lbstage'), { full: false, source: () => $('#lbVid').hidden ? $('#lbImg') : $('#lbVid') }); // the open gallery image (its own Fullscreen)
  attach($('#frame'), { full: false, source: () => $('#previewVid').hidden ? $('#previewImg') : $('#previewVid') }); // the Create preview
  attach($('.cowrap'), { source: () => $('#coCanvas') }); // the Cutout tab
}
