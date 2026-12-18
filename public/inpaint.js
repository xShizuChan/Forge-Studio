// Forge Studio: the start image for Image → Image and Inpaint, and the mask editor (mask brush, color brush for
// "inpaint sketch", eraser, undo/redo, invert, zoom and pan; mouse, pen and touch). A module loaded after app.js and
// extensions.js; it uses their helpers ($, toast, store, mode, syncUI…) and offers window.Inpaint to app.js.
// The two mask helpers at the top touch no DOM, so test.mjs can import them.

// Binary dilation with a square (2r+1) window, like the PIL MaxFilter Forge runs over inpaint-sketch strokes.
// Two 1-D passes with a running count, so the cost doesn't grow with r.
export function dilate(bin, w, h, r) {
  if (r <= 0) return bin;
  const tmp = new Uint8Array(w * h), out = new Uint8Array(w * h);
  const pass = (src, dst, n, lines, step, lineStep) => {
    for (let l = 0; l < lines; l++) {
      const o = l * lineStep; let count = 0; // set pixels in the window i-r … i+r
      for (let i = 0; i < Math.min(r, n); i++) if (src[o + i * step]) count++;
      for (let i = 0; i < n; i++) {
        if (i + r < n && src[o + (i + r) * step]) count++;
        if (i - r - 1 >= 0 && src[o + (i - r - 1) * step]) count--;
        dst[o + i * step] = count ? 255 : 0;
      }
    }
  };
  pass(bin, tmp, w, h, 1, w); pass(tmp, out, h, w, w, 1);
  return out;
}
// The mask Forge gets: mask-brush strokes, plus color strokes grown by r (Forge's inpaint sketch does the same).
// mask / sketch are RGBA pixel arrays (only alpha counts, cut at 128 like Forge). Returns 0/255 per pixel.
export function buildMask(mask, sketch, w, h, r) {
  const n = w * h, m = new Uint8Array(n), s = new Uint8Array(n);
  let painted = false, sketched = false;
  for (let i = 0; i < n; i++) {
    if (mask[i * 4 + 3] > 128) m[i] = 255, painted = true;
    if (sketch[i * 4 + 3] > 128) s[i] = 255, sketched = true;
  }
  if (sketched) { const d = dilate(s, w, h, r); for (let i = 0; i < n; i++) if (d[i]) m[i] = 255; }
  return { mask: m, any: painted || sketched, sketched };
}
export const sketchGrow = (w, h) => Math.floor(0.015 * Math.min(w, h)); // Forge: int(0.015 * short side)
// Expand: the bigger canvas (old picture at x, y) and one mask rect [x, y, w, h] per added side, reaching `lap` px into the
// old picture so the seam is redrawn too (at most a quarter of a small picture).
export function expandPlan(w, h, { l = 0, r = 0, t = 0, b = 0 }, lap = 32) {
  const o = Math.min(lap, w >> 2, h >> 2), W = w + l + r, H = h + t + b;
  const rects = [l && [0, 0, l + o, H], r && [l + w - o, 0, r + o, H], t && [0, 0, W, t + o], b && [0, t + h - o, W, b + o]].filter(Boolean);
  return { W, H, x: l, y: t, rects };
}

// Rotate / flip / crop of the start image. turned: the size after q quarter turns. cropRect: the box of a drag between two points
// (image pixels): clamped to the picture, whole numbers, null when a side is under 64 px. With a ratio (w / h) the box shrinks to
// that shape and the first point stays where it is.
export const turned = (w, h, q) => (((q % 2) + 2) % 2 ? [h, w] : [w, h]);
export function cropRect(a, b, w, h, ratio = 0) {
  const cl = (v, m) => Math.min(m, Math.max(0, v)), ax = cl(a.x, w), ay = cl(a.y, h), bx = cl(b.x, w), by = cl(b.y, h);
  let cw = Math.abs(bx - ax), ch = Math.abs(by - ay);
  if (ratio > 0) { if (cw / ch > ratio) cw = ch * ratio; else ch = cw / ratio; }
  if (!(cw > 0 && ch > 0)) return null;
  const x = Math.round(bx >= ax ? ax : ax - cw), y = Math.round(by >= ay ? ay : ay - ch);
  const out = { x, y, w: Math.min(Math.round(cw), w - x), h: Math.min(Math.round(ch), h - y) };
  return out.w < 64 || out.h < 64 ? null : out;
}

if (globalThis.document) setup();

function setup() {
  const card = $('#initCard'), view = $('#ipView'), stack = $('#ipStack'), base = $('#ipBase'), cvM = $('#ipMask'), cvS = $('#ipSketch'), cur = $('#ipCursor');
  const ctxM = cvM.getContext('2d'), ctxS = cvS.getContext('2d');
  const MASK = '#ff2e88';                                  // how the mask shows on screen; only its shape is sent
  const before = [cvM, cvS].map(() => document.createElement('canvas')); // both layers as they were when a stroke began
  let img = null, orig = null;                             // the start image: { url, w, h }; orig: its data URL as it came in, before Rotate / Flip / Crop
  let tool = store.get('ipTool', 'mask'), brush = +store.get('ipSize', 48) || 48;
  let z = 1, tx = 0, ty = 0, fitted = true, space = false;
  let hist = [], fut = [], enc = null;                     // undo / redo steps; enc = encoded image + mask until the next edit
  const pts = new Map(); let stroke = null, pan = null;

  // ---------- the start image ----------
  const readUrl = blob => new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = bad; r.readAsDataURL(blob); });
  // a data URL, File/Blob, or a same-origin URL (gallery image) → { url (data URL), w, h }; throws when it can't be read
  async function read(src) {
    const url = typeof src === 'string' && !src.startsWith('data:') ? await readUrl(await (await fetch(src)).blob()) : typeof src === 'string' ? src : await readUrl(src);
    const im = new Image(); im.src = url; await im.decode();
    return { url, w: im.naturalWidth, h: im.naturalHeight };
  }
  async function setImage(src, keep) { // keep: the same picture turned or cropped, so Back to the original stays
    try { img = await read(src); } catch { return toast('Could not read that image', 'bad'); }
    if (!keep) orig = img.url;
    for (const c of [cvM, cvS]) { c.width = img.w; c.height = img.h; }
    stack.style.width = img.w + 'px'; stack.style.height = img.h + 'px'; base.src = img.url;
    hist = []; fut = []; changed(); card.classList.add('has'); endCrop(); $('#ipOrig').hidden = img.url === orig;
    $('#initInfo').textContent = `${img.w} × ${img.h}`;
    fit(); syncUI();
  }
  function clearImage() { img = orig = null; endCrop(); base.removeAttribute('src'); card.classList.remove('has'); $('#initInfo').textContent = ''; changed(); syncUI(); }
  function readFile(file) { if (!file?.type.startsWith('image/')) return toast('That is not an image', 'bad'); setImage(file); }
  card.addEventListener('change', e => { if (e.target.type === 'file') { readFile(e.target.files[0]); e.target.value = ''; } });
  card.addEventListener('dragover', e => e.preventDefault());
  card.addEventListener('drop', e => { // a file, or a picture dragged from the strip / gallery (same origin only)
    e.preventDefault();
    if (e.dataTransfer.files[0]) return readFile(e.dataTransfer.files[0]);
    const u = (e.dataTransfer.getData('text/uri-list') || '').split('\n')[0].trim();
    try { if (u && new URL(u, location.href).origin === location.origin) return setImage(u); } catch {}
    toast('Drop an image file or a picture from Studio', 'bad');
  });
  document.addEventListener('paste', e => { // Ctrl+V with an image on the clipboard (text pastes into boxes as usual)
    const file = [...(e.clipboardData?.files || [])].find(f => f.type.startsWith('image/'));
    if (!file || !$('#create').classList.contains('on') || $('dialog[open]')) return;
    e.preventDefault();
    if (mode === 'txt2img') setMode('img2img'); else if (mode === 'video') window.Video?.wantImage();
    setImage(file); toast('Start image pasted');
  });
  $('#initClear').onclick = clearImage;

  // ---------- view: fit, zoom, pan ----------
  const apply = () => {
    stack.style.transform = `translate(${tx}px, ${ty}px) scale(${z})`;
    $('#ipZoom').textContent = Math.round(z * 100) + '%';
  };
  function fit() {
    if (!img) return;
    const vw = view.clientWidth, vh = view.clientHeight; if (!vw || !vh) return;
    z = Math.min(vw / img.w, vh / img.h); tx = (vw - img.w * z) / 2; ty = (vh - img.h * z) / 2; fitted = true; apply();
  }
  function zoomAt(cx, cy, f) { // keep the image point under (cx, cy) in place
    const r = view.getBoundingClientRect(), x = cx - r.left, y = cy - r.top, nz = Math.min(16, Math.max(0.05, z * f));
    tx = x - (x - tx) * nz / z; ty = y - (y - ty) * nz / z; z = nz; fitted = false; apply(); showCursor();
  }
  new ResizeObserver(() => { if (fitted) fit(); }).observe(view);
  view.addEventListener('wheel', e => { if (mode !== 'inpaint' || !img) return; e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
  $('#ipFit').onclick = fit;

  // ---------- painting ----------
  const toImg = e => { const r = view.getBoundingClientRect(); return { x: (e.clientX - r.left - tx) / z, y: (e.clientY - r.top - ty) / z }; };
  const layers = () => tool === 'erase' ? [ctxM, ctxS] : [tool === 'color' ? ctxS : ctxM];
  function seg(a, b, e) {
    const w = brush * (e.pointerType === 'pen' && e.pressure > 0 ? 0.25 + 0.75 * e.pressure : 1);
    for (const c of layers()) {
      c.globalCompositeOperation = tool === 'erase' ? 'destination-out' : 'source-over';
      c.strokeStyle = tool === 'color' ? $('#ipColor').value : MASK; c.lineWidth = w; c.lineCap = c.lineJoin = 'round';
      c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x + 0.01, b.y); c.stroke(); // +0.01: a dot still draws
    }
    const bx = stroke.box, p = w / 2 + 2;
    bx[0] = Math.min(bx[0], a.x - p, b.x - p); bx[1] = Math.min(bx[1], a.y - p, b.y - p);
    bx[2] = Math.max(bx[2], a.x + p, b.x + p); bx[3] = Math.max(bx[3], a.y + p, b.y + p);
  }
  function startStroke(e) {
    [cvM, cvS].forEach((c, i) => { const b = before[i]; if (b.width !== c.width || b.height !== c.height) { b.width = c.width; b.height = c.height; }
      const bc = b.getContext('2d', { willReadFrequently: true }); bc.clearRect(0, 0, b.width, b.height); bc.drawImage(c, 0, 0); });
    const p = toImg(e); stroke = { last: p, box: [Infinity, Infinity, -Infinity, -Infinity] }; seg(p, p, e);
  }
  function endStroke() {
    if (!stroke) return;
    const [x0, y0, x1, y1] = stroke.box.map(Math.round), x = Math.max(0, x0), y = Math.max(0, y0), w = Math.min(img.w, x1) - x, h = Math.min(img.h, y1) - y;
    stroke = null;
    if (w > 0 && h > 0) record({ x, y, w, h, data: before.map(b => b.getContext('2d').getImageData(x, y, w, h)) });
  }
  function cancelStroke() { // a second finger came down: that was a pinch, not a line
    if (!stroke) return;
    [ctxM, ctxS].forEach((c, i) => { c.globalCompositeOperation = 'copy'; c.drawImage(before[i], 0, 0); c.globalCompositeOperation = 'source-over'; });
    stroke = null;
  }

  // ---------- undo / redo: each step keeps both layers inside the area it changed ----------
  const snap = (x, y, w, h) => ({ x, y, w, h, data: [ctxM, ctxS].map(c => c.getImageData(x, y, w, h)) });
  function record(step) { hist.push(step); if (hist.length > 30) hist.shift(); fut = []; changed(); }
  function swap(from, to) {
    const s = from.pop(); if (!s) return;
    to.push(snap(s.x, s.y, s.w, s.h)); [ctxM, ctxS].forEach((c, i) => c.putImageData(s.data[i], s.x, s.y)); changed();
  }
  const undo = () => swap(hist, fut), redo = () => swap(fut, hist);
  function whole(fn) { if (!img) return; record(snap(0, 0, img.w, img.h)); fn(); changed(); }
  $('#ipUndo').onclick = undo; $('#ipRedo').onclick = redo;
  $('#ipClear').onclick = () => whole(() => { ctxM.clearRect(0, 0, img.w, img.h); ctxS.clearRect(0, 0, img.w, img.h); });
  $('#ipInvert').onclick = () => whole(() => { // swap painted and unpainted (mask brush only)
    const d = ctxM.getImageData(0, 0, img.w, img.h), a = d.data;
    for (let i = 0; i < a.length; i += 4) { a[i] = 255; a[i + 1] = 46; a[i + 2] = 136; a[i + 3] = a[i + 3] > 128 ? 0 : 255; }
    ctxM.putImageData(d, 0, 0);
  });
  function changed() { enc = null; $('#ipUndo').disabled = !hist.length; $('#ipRedo').disabled = !fut.length; }

  // ---------- Rotate, Flip, Crop: the picture is drawn again through a canvas transform, the mask and color layers with it ----------
  async function change(W, H, place) { // place(ctx): the transform from the old picture to the new one
    const im = new Image(); im.src = img.url; await im.decode();
    const paint = src => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; place(x); x.drawImage(src, 0, 0); return c; };
    const m = paint(cvM), s = paint(cvS), url = paint(im).toDataURL('image/png');
    await setImage(url, true); // a new picture: its undo steps start empty
    ctxM.drawImage(m, 0, 0); ctxS.drawImage(s, 0, 0); changed();
  }
  let pending = false; // a change takes a moment (decode, redraw): a second click meanwhile is ignored, not turned twice
  const alone = fn => async (...a) => { if (pending) return; pending = true; try { return await fn(...a); } finally { pending = false; } };
  const needImage = () => img || (toast('Add a start image first: drop, paste or choose one'), false);
  const turn = alone(async q => { // q: 1 = right, -1 = left
    if (!needImage()) return; const { w, h } = img, [W, H] = turned(w, h, 1);
    await change(W, H, x => q > 0 ? (x.translate(h, 0), x.rotate(Math.PI / 2)) : (x.translate(0, w), x.rotate(-Math.PI / 2))); toast('Rotated');
  });
  const flip = alone(async () => { if (!needImage()) return; const { w, h } = img; await change(w, h, x => { x.translate(w, 0); x.scale(-1, 1); }); toast('Flipped'); });
  $('#ipTurnL').onclick = () => turn(-1); $('#ipTurnR').onclick = () => turn(1); $('#ipFlip').onclick = flip;
  $('#ipOrig').onclick = async () => { if (!orig) return; await setImage(orig, true); toast('The start image is back as it was'); };
  // Crop: one drag sets the box (ponytail: no handles to fine-tune it; drag again). It must hear the pointer before the paint code
  // below does, so it is registered first and stops the event while the bar is open: it works in every mode and never paints.
  const cropBox = $('#ipCropBox'); let cropping = false, cdrag = null, cbox = null;
  function endCrop() { cropping = false; cdrag = cbox = null; cropBox.hidden = true; $('#ipCropBar').hidden = true; view.classList.remove('cropping'); }
  function drawCrop() {
    cropBox.hidden = !cbox; $('#ipCropInfo').textContent = cbox ? `${cbox.w} × ${cbox.h}` : ''; $('#ipCropGo').disabled = !cbox; if (!cbox) return;
    Object.assign(cropBox.style, { left: cbox.x + 'px', top: cbox.y + 'px', width: cbox.w + 'px', height: cbox.h + 'px', outlineWidth: Math.max(1, 2 / z) + 'px' });
  }
  function openCrop() {
    if (mode === 'txt2img') return toast('Switch to Image → Image, Inpaint or Video first: Text → Image has no start image');
    if (!needImage()) return;
    cropping = true; cbox = null; $('#ipCropBar').hidden = false; view.classList.add('cropping'); drawCrop();
  }
  const cropRatio = () => { if (!$('#ipCropLock').checked) return 0; const f = readForm(); return f.width > 0 && f.height > 0 ? f.width / f.height : 0; };
  view.addEventListener('pointerdown', e => {
    if (!cropping || !img || e.button === 2) return;
    e.preventDefault(); e.stopImmediatePropagation(); view.setPointerCapture(e.pointerId); cdrag = { at: toImg(e), id: e.pointerId }; cbox = null; drawCrop();
  });
  view.addEventListener('pointermove', e => { if (cdrag?.id === e.pointerId) { cbox = cropRect(cdrag.at, toImg(e), img.w, img.h, cropRatio()); drawCrop(); } });
  const cend = e => { if (cdrag?.id === e.pointerId) cdrag = null; };
  view.addEventListener('pointerup', cend); view.addEventListener('pointercancel', cend);
  const doCrop = alone(async () => {
    if (!cbox) return toast('Drag over the part to keep first (at least 64 × 64)');
    const r = cbox; endCrop(); await change(r.w, r.h, x => x.translate(-r.x, -r.y)); toast(`Cropped to ${r.w} × ${r.h}`);
  });
  $('#ipCrop').onclick = () => cropping ? endCrop() : openCrop();
  $('#ipCropGo').onclick = doCrop; $('#ipCropNo').onclick = endCrop;
  addEventListener('keydown', e => {
    if (!cropping || $('#ipCropBar').hidden || $('dialog[open]') || !$('#create').classList.contains('on')) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); endCrop(); }
    else if (e.key === 'Enter' && !e.ctrlKey && !e.target.closest?.('button, a, input:not([type=checkbox]), textarea, select')) { e.preventDefault(); e.stopPropagation(); doCrop(); }
  }, true);

  // ---------- pointer: one pointer paints (or pans), two pinch-zoom and pan ----------
  const panning = e => tool === 'pan' || space || e.button === 1;
  view.addEventListener('pointerdown', e => {
    if (mode !== 'inpaint' || !img || e.button === 2) return;
    e.preventDefault(); view.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2) { cancelStroke(); const [a, b] = [...pts.values()]; pan = { pinch: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, z, tx, ty }; return; }
    if (pts.size > 2) return;
    if (panning(e)) pan = { x: e.clientX, y: e.clientY, tx, ty }; else startStroke(e);
  });
  view.addEventListener('pointermove', e => {
    showCursor(e);
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pan?.pinch) {
      const [a, b] = [...pts.values()], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      const nz = Math.min(16, Math.max(0.05, pan.z * Math.hypot(a.x - b.x, a.y - b.y) / pan.pinch)), r = view.getBoundingClientRect();
      z = nz; tx = mx - r.left - (pan.mx - r.left - pan.tx) * nz / pan.z; ty = my - r.top - (pan.my - r.top - pan.ty) * nz / pan.z; fitted = false; apply();
    } else if (pan) { tx = pan.tx + e.clientX - pan.x; ty = pan.ty + e.clientY - pan.y; fitted = false; apply(); }
    else if (stroke) for (const ce of e.getCoalescedEvents?.() || [e]) { const p = toImg(ce); seg(stroke.last, p, ce); stroke.last = p; }
  });
  const up = e => {
    if (!pts.delete(e.pointerId)) return;
    if (stroke) endStroke();
    if (!pts.size) pan = null; else if (pan?.pinch) { const [p] = pts.values(); pan = { x: p.x, y: p.y, tx, ty }; } // one finger left: keep panning
  };
  view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up);
  view.addEventListener('pointerleave', () => { cur.hidden = true; showCursor.at = null; });
  view.addEventListener('contextmenu', e => { if (mode === 'inpaint') e.preventDefault(); });
  function showCursor(e) { // the brush outline, at its real size
    if (e) showCursor.at = e;
    const p = showCursor.at, r = view.getBoundingClientRect();
    cur.hidden = !p || !img || mode !== 'inpaint' || p.pointerType === 'touch' || tool === 'pan' || space;
    view.style.cursor = cur.hidden ? '' : 'none';
    if (cur.hidden) return;
    Object.assign(cur.style, { left: p.clientX - r.left + 'px', top: p.clientY - r.top + 'px', width: brush * z + 'px', height: brush * z + 'px' });
  }

  // ---------- toolbar ----------
  function setTool(t) {
    tool = t; store.set('ipTool', t);
    $$('#ipToolSeg [data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
    view.dataset.tool = t; showCursor();
  }
  function setBrush(v) { brush = Math.round(Math.min(600, Math.max(2, v))); store.set('ipSize', brush); $('#ipSize').value = brush; $('#ipSizeVal').textContent = brush; showCursor(); }
  const setOpacity = v => { store.set('ipOpacity', v); $('#ipOpacity').value = v; $('#ipOpacityVal').textContent = v + '%'; cvM.style.opacity = v / 100; };
  $('#ipToolSeg').onclick = e => { const b = e.target.closest('[data-tool]'); if (b) setTool(b.dataset.tool); };
  $('#ipSize').oninput = e => setBrush(+e.target.value);
  $('#ipOpacity').oninput = e => setOpacity(+e.target.value);
  $('#ipColor').value = store.get('ipColor', '#e8b796');
  $('#ipColor').oninput = e => { store.set('ipColor', e.target.value); if (tool !== 'color') setTool('color'); };
  setTool(tool); setBrush(brush); setOpacity(+store.get('ipOpacity', 55));

  // Keys while inpainting (taken before app.js sees them, so [ ] size the brush instead of folding the sidebar).
  addEventListener('keydown', e => {
    if (mode !== 'inpaint' || !img || !$('#create').classList.contains('on') || $('dialog[open]') || e.target.closest?.('input:not([type=range]), textarea, select')) return;
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
    let hit = true;
    if (k === '[' || k === ']') setBrush(brush * (k === '[' ? 0.85 : 1 / 0.85));
    else if (mod && k === 'z') e.shiftKey ? redo() : undo();
    else if (mod && k === 'y') redo();
    else if (mod || e.altKey) hit = false;
    else if (k === ' ') { if (!space) { space = true; showCursor(); } }
    else if ({ b: 'mask', p: 'color', e: 'erase', h: 'pan' }[k]) setTool({ b: 'mask', p: 'color', e: 'erase', h: 'pan' }[k]);
    else if (k === 'f') fit();
    else hit = false;
    if (hit) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  addEventListener('keyup', e => { if (e.key === ' ' && space) { space = false; showCursor(); } });

  // ---------- what goes to Forge ----------
  const r16 = v => Math.max(64, Math.round(v / 16) * 16);
  // Size Forge works at: the start image × scale (rounded to 16), or the Size section's width × height.
  // src: a one-off start image ({ url, w, h } from read(): Vary), else the editor's own picture.
  const workSize = (f, src = img) => !src ? null : f.i2iSizeMode === 'size' ? [f.width, f.height] : [r16(src.w * (+f.i2iScale || 1)), r16(src.h * (+f.i2iScale || 1))];
  function encode() {
    if (enc) return enc;
    const { mask, any, sketched } = buildMask(ctxM.getImageData(0, 0, img.w, img.h).data, ctxS.getImageData(0, 0, img.w, img.h).data, img.w, img.h, sketchGrow(img.w, img.h));
    const c = document.createElement('canvas'); c.width = img.w; c.height = img.h; const x = c.getContext('2d');
    let init = img.url; // untouched unless color was painted, so pixels outside the mask stay exactly as they were
    if (sketched) { x.drawImage(base, 0, 0); x.drawImage(cvS, 0, 0); init = c.toDataURL('image/png'); }
    const d = x.createImageData(img.w, img.h), px = new Uint32Array(d.data.buffer); // one RGBA pixel per entry
    for (let i = 0; i < mask.length; i++) px[i] = mask[i] ? 0xffffffff : 0xff000000; // opaque white / black
    x.putImageData(d, 0, 0);
    return enc = { init, mask: any ? c.toDataURL('image/png') : null };
  }
  function fields(f, m, src = img) {
    if (!src) throw new Error('Add a start image first: drop, paste or choose one');
    const [width, height] = workSize(f, src);
    const out = { init_images: [src.url], denoising_strength: m === 'inpaint' ? f.ipDenoise : f.i2iDenoise, resize_mode: +f.i2iResize || 0, width, height };
    if (m !== 'inpaint') return out;
    const e = src.mask ? { init: src.url, mask: src.mask } : encode(); // a one-off job brings its own mask (spot.js)
    if (!e.mask) throw new Error('Paint over the part to redo first (mask brush or color brush)');
    return { ...out, init_images: [e.init], mask: e.mask, mask_blur: Math.round(+f.ipBlur || 0), inpainting_fill: +f.ipFill, inpaint_full_res: f.ipArea === 'masked',
      inpaint_full_res_padding: Math.round(+f.ipPad || 0), inpainting_mask_invert: +f.ipInvert || 0 };
  }
  // The picture's size afterward: Only masked pastes the redrawn part back into the start image.
  const resultSize = (f, m) => !img ? null : m === 'inpaint' && f.ipArea === 'masked' ? [img.w, img.h] : workSize(f);

  // ---------- Expand: a bigger start image, its new edges masked for Inpaint ----------
  const painted = () => !!img && [ctxM, ctxS].some(c => { const a = c.getImageData(0, 0, img.w, img.h).data; for (let i = 3; i < a.length; i += 4) if (a[i]) return true; return false; });
  const pickedSides = () => Object.fromEntries($$('#ipExpandPop [data-side]').filter(c => c.checked).map(c => [c.dataset.side, +$('#ipExpandPx').value]));
  function drawExpand() {
    const p = img && expandPlan(img.w, img.h, pickedSides());
    $('#ipExpandGo').disabled = !p?.rects.length;
    $('#ipExpandSize').textContent = p ? `${img.w} × ${img.h} now, ${p.W} × ${p.H} after` : '';
  }
  function openExpand() {
    if (!img) return toast('Add a start image first: drop, paste or choose one');
    $('#ipExpandPx').value = store.get('ipExpandPx', '256'); $('#ipExpandNote').hidden = !painted(); drawExpand();
    const pop = $('#ipExpandPop'); try { pop.showPopover(); } catch {}
    placePop(pop, $('#ipExpand'));
  }
  async function expand(sides) {
    if (!img) return toast('Add a start image first: drop, paste or choose one');
    const p = expandPlan(img.w, img.h, sides), { w, h } = img; if (!p.rects.length) return;
    const im = new Image(); im.src = img.url; await im.decode();
    const c = document.createElement('canvas'); c.width = p.W; c.height = p.H; const x = c.getContext('2d'), r = p.W - p.x - w, b = p.H - p.y - h;
    x.imageSmoothingEnabled = false; // smoothing would blend the 1 px strips with the empty pixels next to them
    x.drawImage(im, p.x, p.y); // then the 1 px edges stretched outwards: left and right first, top and bottom from the canvas so the corners fill
    if (p.x) x.drawImage(im, 0, 0, 1, h, 0, p.y, p.x, h);
    if (r) x.drawImage(im, w - 1, 0, 1, h, p.x + w, p.y, r, h);
    if (p.y) x.drawImage(c, 0, p.y, p.W, 1, 0, 0, p.W, p.y);
    if (b) x.drawImage(c, 0, p.y + h - 1, p.W, 1, 0, p.y + h, p.W, b);
    await setImage(c.toDataURL('image/png')); // a new picture: the mask, color and their undo steps start empty
    ctxM.fillStyle = MASK; for (const rc of p.rects) ctxM.fillRect(...rc); changed();
    if (mode !== 'inpaint') setMode('inpaint');
    // ponytail: workSize rounds the size to 16, so a picture that isn't a multiple of 16 loses a few px at an edge; crop the plan to 16 if that shows
    window.Undo?.mark('Expanded the picture');
    writeForm({ ipFill: '0', ipDenoise: 0.9, ipBlur: 16, ipArea: 'whole', ipInvert: '0', i2iSizeMode: 'scale', i2iScale: 1 });
    toast(`Expanded to ${p.W} × ${p.H}. The pink part will be drawn new: describe the whole picture in the prompt, then press Generate.`);
  }
  $('#ipExpand').onclick = openExpand;
  $('#ipExpandPop').addEventListener('change', e => { if (e.target.id === 'ipExpandPx') store.set('ipExpandPx', e.target.value); drawExpand(); });
  $('#ipExpandGo').onclick = () => { $('#ipExpandPop').hidePopover(); expand(pickedSides()); };

  (window.COMMANDS ||= []).push(
    { name: 'Crop the start image…', hint: 'Image → Image, Inpaint, Video', keys: 'cut trim', run: () => { show('create'); openCrop(); } },
    { name: 'Rotate the start image right', hint: 'Image → Image, Inpaint, Video', keys: 'turn', run: () => turn(1) },
    { name: 'Rotate the start image left', hint: 'Image → Image, Inpaint, Video', keys: 'turn', run: () => turn(-1) },
    { name: 'Flip the start image', hint: 'Image → Image, Inpaint, Video', keys: 'mirror', run: flip });
  window.Inpaint = { has: () => !!img, image: () => img, read, setImage, fields, workSize, resultSize, fit: () => { if (mode === 'txt2img') endCrop(); requestAnimationFrame(fit); }, openExpand }; // app.js calls fit() on every mode change: Text → Image ends a crop
}
