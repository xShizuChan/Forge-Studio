// Cutout tab: any picture (dropped, pasted, chosen, or sent from the gallery). Remove background asks Forge's Rembg (POST
// /studio/rembg-any, nothing kept on the server); Erase and Restore paint on the result by hand (Restore paints the original back:
// for a cutout from the gallery that is the picture it was cut from, so even a removed background can come back).
// Save to gallery sends the edit as a new picture (/studio/sheet with cut), Download saves it as a PNG file.
const view = $('#cutout'), cv = $('#coCanvas'), g = cv.getContext('2d'), ring = $('#coRing');
let orig = null, name = 'cutout', mode = 'erase', undo = [], last = null, busy = false;

const UNDO_MAX = 15;
const fileToUrl = f => new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = bad; r.readAsDataURL(f); });
const loadImg = src => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('Could not read that picture')); i.src = src; });

async function load(src, fname, from) { // from: the URL of the picture src was cut from (Restore paints that one back)
  let pic, full = null;
  try {
    const url = typeof src === 'string' && !src.startsWith('data:') ? await fileToUrl(await (await fetch(src)).blob()) : typeof src === 'string' ? src : await fileToUrl(src);
    pic = await loadImg(url);
  } catch { return toast('Could not read that picture', 'bad'); }
  if (from) try { full = await loadImg(await fileToUrl(await (await fetch(from)).blob())); } catch { toast('The picture it was cut from is gone, so Restore can only paint the cutout back'); }
  orig = document.createElement('canvas'); orig.width = pic.naturalWidth; orig.height = pic.naturalHeight; orig.getContext('2d').drawImage(full || pic, 0, 0, orig.width, orig.height); // the source at the cutout's size
  name = (fname || src?.name || 'picture').replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, '') || 'picture';
  cv.width = orig.width; cv.height = orig.height; g.globalCompositeOperation = 'source-over'; g.drawImage(pic, 0, 0);
  undo = []; $('#coImg').src = pic.src; $('#coImg').hidden = false; $('#coDrop').classList.add('has');
  cv.hidden = false; $('#coEmpty').hidden = true; $('#coSide').hidden = false;
  fill($('#coModel'), CUT_MODELS, cutModel());
  const x = await api('/studio/extensions').then(s => s.list?.rembg).catch(() => null);
  $('#coInstall').hidden = !x || !!x.present;
}
function clear() {
  orig = null; undo = []; cv.hidden = true; $('#coEmpty').hidden = false; $('#coSide').hidden = true;
  $('#coImg').hidden = true; $('#coImg').removeAttribute('src'); $('#coDrop').classList.remove('has');
}
const snap = () => { undo.push(g.getImageData(0, 0, cv.width, cv.height)); if (undo.length > UNDO_MAX) undo.shift(); };

async function removeBg() {
  if (!orig || busy) return;
  if (!forgeUp) return toast('Start Forge first: the background remover runs inside it', 'bad');
  const b = $('#coGo'), model = $('#coModel').value; busy = b.disabled = true; b.textContent = 'Removing background…';
  try {
    const src = document.createElement('canvas'); src.width = cv.width; src.height = cv.height; src.getContext('2d').drawImage(orig, 0, 0);
    const { image } = await api('/studio/rembg-any', { method: 'POST', body: { image: src.toDataURL('image/png'), model } });
    const out = await loadImg(image);
    snap(); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, cv.width, cv.height); g.drawImage(out, 0, 0, cv.width, cv.height);
    toast('Background removed ✓ Touch it up with Erase and Restore');
  } catch (e) {
    if (/no background remover/i.test(e.message)) $('#coInstall').hidden = false;
    toast('Could not remove the background: ' + e.message, 'bad');
  } finally { busy = b.disabled = false; b.textContent = 'Remove background'; }
}

// Brush: the ring shows its size; strokes are in screen pixels, scaled to the picture.
const at = e => { const r = cv.getBoundingClientRect(), k = cv.width / r.width; return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k, k }; };
function stroke(p) {
  g.save(); g.lineCap = g.lineJoin = 'round'; g.lineWidth = +$('#coSize').value * p.k;
  if (mode === 'erase') { g.globalCompositeOperation = 'destination-out'; g.strokeStyle = '#000'; }
  else { g.globalCompositeOperation = 'source-over'; g.strokeStyle = g.createPattern(orig, 'no-repeat'); }
  g.beginPath(); g.moveTo(last.x, last.y); g.lineTo(p.x + .01, p.y); g.stroke(); g.restore();
  last = p;
}
function moveRing(e) {
  const r = cv.getBoundingClientRect(), w = cv.parentElement.getBoundingClientRect(), d = +$('#coSize').value;
  Object.assign(ring.style, { left: e.clientX - w.left + 'px', top: e.clientY - w.top + 'px', width: d + 'px', height: d + 'px' });
  ring.hidden = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
}
cv.addEventListener('pointerdown', e => { if (!orig || busy || e.button) return; cv.setPointerCapture(e.pointerId); snap(); last = at(e); stroke(last); });
cv.addEventListener('pointermove', e => { moveRing(e); if (last) stroke(at(e)); });
cv.addEventListener('pointerup', () => { last = null; });
cv.addEventListener('pointercancel', () => { last = null; });
cv.addEventListener('pointerleave', () => { if (!last) ring.hidden = true; });
function setMode(m) { mode = m; $$('[data-brush]').forEach(b => { b.classList.toggle('on', b.dataset.brush === m); b.setAttribute('aria-pressed', b.dataset.brush === m); }); }
$$('[data-brush]').forEach(b => b.onclick = () => setMode(b.dataset.brush));
function doUndo() { const d = undo.pop(); if (d) g.putImageData(d, 0, 0); else toast('Nothing to undo'); }
$('#coUndo').onclick = doUndo;
$('#coReset').onclick = () => { if (!orig) return; snap(); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, cv.width, cv.height); g.drawImage(orig, 0, 0); };
$('#coClear').onclick = clear;
$('#coGo').onclick = removeBg;
$('#coModel').onchange = e => store.set('cutModel', e.target.value);
document.addEventListener('keydown', e => {
  if (!view.classList.contains('on') || $('dialog[open]') || !orig || e.target.closest('input, textarea, select')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.stopPropagation(); doUndo(); }
  else if (e.key === '[' || e.key === ']') { const s = $('#coSize'); s.value = +s.value + (e.key === ']' ? 8 : -8); }
  else if (/^[er]$/i.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) setMode(e.key.toLowerCase() === 'e' ? 'erase' : 'restore'); // also in fullscreen, where the buttons are out of sight
}, true);

$('#coDownload').onclick = () => { if (!orig) return; const a = document.createElement('a'); a.href = cv.toDataURL('image/png'); a.download = `${name} cutout.png`; a.click(); };
$('#coSave').onclick = async () => {
  if (!orig) return;
  const b = $('#coSave'); b.disabled = true;
  try {
    const en = await api('/studio/sheet', { method: 'POST', body: { png: cv.toDataURL('image/png'), title: `${name} (background removed)`, cut: true, priv: incog } });
    D.history.unshift(en);
    if (en.saved === false && !en.incog) await saveImage(en, true);
    toast(en.error || (en.incog ? 'Cutout made ✓ (incognito: not saved)' : `Saved ✓ ${fileName(en.file)}`), en.error ? 'bad' : '');
  } catch (e) { toast('Could not save: ' + e.message, 'bad'); }
  finally { b.disabled = false; }
};

view.addEventListener('change', e => { if (e.target.type === 'file' && e.target.files[0]) { load(e.target.files[0]); e.target.value = ''; } });
view.addEventListener('dragover', e => e.preventDefault());
view.addEventListener('drop', e => {
  e.preventDefault();
  const file = e.dataTransfer.files[0]; if (file) return file.type.startsWith('image/') ? load(file) : toast('That is not an image', 'bad');
  const u = (e.dataTransfer.getData('text/uri-list') || '').split('\n')[0].trim(); // a picture dragged from Studio itself
  try { if (u && new URL(u, location.href).origin === location.origin) return load(u); } catch {}
  toast('Drop an image file', 'bad');
});
document.addEventListener('paste', e => {
  if (!view.classList.contains('on') || $('dialog[open]')) return;
  const file = [...(e.clipboardData?.files || [])].find(f => f.type.startsWith('image/'));
  if (file) { e.preventDefault(); load(file); }
});
// From a gallery picture's Remove background ▾ menu
$('#cutHand').onclick = () => {
  const h = $('#cutMenu').pic; $('#cutMenu').hidePopover(); if ($('#lightbox').open) $('#lightbox').close();
  show('cutout'); load(stillUrl(h), fileName(h.file), h.cutout && h.source ? imgUrl(h.source) : null); // a cutout: its source picture, for Restore
};
window.Cutout = { load };
