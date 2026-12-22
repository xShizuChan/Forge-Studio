// Cutout tab: any picture (dropped, pasted, chosen, or sent from the gallery). Remove background asks Forge's Rembg (POST
// /studio/rembg-any, nothing kept on the server); Erase and Restore paint on the result by hand (Restore paints the original back:
// for a cutout from the gallery that is the picture it was cut from, so even a removed background can come back).
// Save to gallery sends the edit as a new picture (/studio/sheet with cut), Download saves it as a PNG file.
import { EMOTES, alphaBox, fitBox, tidyAlpha } from './emote.js';
const view = $('#cutout'), cv = $('#coCanvas'), g = cv.getContext('2d'), ring = $('#coRing');
let orig = null, name = 'cutout', mode = 'erase', undo = [], last = null, busy = false, smartPic = null;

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
  cv.hidden = false; $('#coEmpty').hidden = true; $('#coSide').hidden = false; drawEmote();
  fill($('#coModel'), CUT_MODELS, cutModel());
  const x = await api('/studio/extensions').then(s => s.list?.rembg).catch(() => null);
  $('#coInstall').hidden = !x || !!x.present;
}
function clear() {
  orig = null; undo = []; cv.hidden = true; $('#coEmpty').hidden = false; $('#coSide').hidden = true;
  $('#coImg').hidden = true; $('#coImg').removeAttribute('src'); $('#coDrop').classList.remove('has'); $('#coPrev').replaceChildren();
}
const snap = () => { undo.push(g.getImageData(0, 0, cv.width, cv.height)); if (undo.length > UNDO_MAX) undo.shift(); };

async function removeBg() {
  if (!orig || busy) return;
  const b = $('#coGo'), model = $('#coModel').value; busy = b.disabled = true; b.textContent = 'Removing background…';
  if (model === 'birefnet-general' && !store.get('birefnetOk')) toast('The first time, Forge downloads this model (about 1 GB), so it can take a few minutes');
  try {
    const src = document.createElement('canvas'); src.width = cv.width; src.height = cv.height; src.getContext('2d').drawImage(orig, 0, 0);
    const { image } = await api('/studio/rembg-any', { method: 'POST', body: { image: src.toDataURL('image/png'), model } });
    const out = await loadImg(image);
    snap(); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, cv.width, cv.height); g.drawImage(out, 0, 0, cv.width, cv.height);
    tidy(); if (model === 'birefnet-general') store.set('birefnetOk', '1');
    toast('Background removed ✓ Click Keep part or Remove part for anything it got wrong'); drawEmote();
  } catch (e) {
    if (/no background remover/i.test(e.message)) $('#coInstall').hidden = false;
    toast('Could not remove the background: ' + e.message, 'bad');
  } finally { busy = b.disabled = false; b.textContent = 'Remove background'; }
}

// Specks of background left floating get removed, pinholes in the subject filled from the original
function tidy() {
  const w = cv.width, h = cv.height, d = g.getImageData(0, 0, w, h), a = new Uint8Array(w * h);
  for (let i = 0; i < a.length; i++) a[i] = d.data[i * 4 + 3];
  const filled = tidyAlpha(a, w, h), o = filled.length ? orig.getContext('2d').getImageData(0, 0, w, h).data : null;
  for (const i of filled) for (let k = 0; k < 3; k++) d.data[i * 4 + k] = o[i * 4 + k];
  for (let i = 0; i < a.length; i++) d.data[i * 4 + 3] = a[i];
  g.putImageData(d, 0, 0);
}
// Smart select: a click finds the whole part under it (Forge's Python runs SAM; the first use downloads it, about 110 MB):
// Keep part paints that part back from the original, Remove part rubs it out.
let smartReady = null;
const prepare = () => smartPic === orig ? smartReady // the picture goes to the helper once (the slow part), as soon as a click mode is picked
  : (smartPic = orig, smartReady = api('/studio/smart', { method: 'POST', body: { image: orig.toDataURL('image/png') } }).catch(e => { smartPic = null; throw e; }));
async function smart(p) {
  if (busy) return;
  busy = true; cv.classList.add('wait');
  try {
    await Promise.race([prepare(), new Promise(ok => setTimeout(ok, 800))]).then(r => r || toast('Smart select is looking at the picture… (the first time takes a little longer)'));
    await prepare();
    const { mask } = await api('/studio/smart', { method: 'POST', body: { x: Math.round(p.x), y: Math.round(p.y) } }), m = await loadImg('data:image/png;base64,' + mask);
    snap();
    if (mode === 'cut') { g.save(); g.globalCompositeOperation = 'destination-out'; g.drawImage(m, 0, 0, cv.width, cv.height); g.restore(); }
    else { const t = document.createElement('canvas'); t.width = cv.width; t.height = cv.height; const x = t.getContext('2d'); x.drawImage(orig, 0, 0); x.globalCompositeOperation = 'destination-in'; x.drawImage(m, 0, 0, t.width, t.height); g.globalCompositeOperation = 'source-over'; g.drawImage(t, 0, 0); }
    drawEmote();
  } catch (e) { toast('Smart select did not work: ' + e.message, 'bad'); }
  finally { busy = false; cv.classList.remove('wait'); }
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
cv.addEventListener('pointerdown', e => { if (!orig || busy || e.button) return; if (mode === 'keep' || mode === 'cut') return smart(at(e)); cv.setPointerCapture(e.pointerId); snap(); last = at(e); stroke(last); });
cv.addEventListener('pointermove', e => { if (mode === 'keep' || mode === 'cut') ring.hidden = true; else moveRing(e); if (last) stroke(at(e)); });
cv.addEventListener('pointerup', () => { if (last) drawEmote(); last = null; });
cv.addEventListener('pointercancel', () => { last = null; });
cv.addEventListener('pointerleave', () => { if (!last) ring.hidden = true; });
function setMode(m) { mode = m; cv.classList.toggle('pick', m === 'keep' || m === 'cut'); if (orig && (m === 'keep' || m === 'cut')) prepare().catch(() => {}); $$('[data-brush]').forEach(b => { b.classList.toggle('on', b.dataset.brush === m); b.setAttribute('aria-pressed', b.dataset.brush === m); }); }
$$('[data-brush]').forEach(b => b.onclick = () => setMode(b.dataset.brush));
function doUndo() { const d = undo.pop(); if (d) { g.putImageData(d, 0, 0); drawEmote(); } else toast('Nothing to undo'); }
$('#coUndo').onclick = doUndo;
$('#coReset').onclick = () => { if (!orig) return; snap(); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, cv.width, cv.height); g.drawImage(orig, 0, 0); drawEmote(); };
$('#coClear').onclick = clear;
$('#coGo').onclick = removeBg;
$('#coModel').onchange = e => store.set('cutModel', e.target.value);
document.addEventListener('keydown', e => {
  if (!view.classList.contains('on') || $('dialog[open]') || !orig || e.target.closest('input, textarea, select')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.stopPropagation(); doUndo(); }
  else if (e.key === '[' || e.key === ']') { const s = $('#coSize'); s.value = +s.value + (e.key === ']' ? 8 : -8); }
  else if (/^[erkx]$/i.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) setMode({ e: 'erase', r: 'restore', k: 'keep', x: 'cut' }[e.key.toLowerCase()]); // also in fullscreen, where the buttons are out of sight
}, true);

$('#coDownload').onclick = () => { if (!orig) return; const a = document.createElement('a'); a.href = cv.toDataURL('image/png'); a.download = `${name} cutout.png`; a.click(); };
$('#coSave').onclick = () => saveCut($('#coSave'), cv, `${name} (background removed)`);
async function saveCut(b, canvas, title) { // to the gallery like any cutout (incognito: not saved)
  if (!orig) return;
  b.disabled = true;
  try {
    const en = await api('/studio/sheet', { method: 'POST', body: { png: canvas.toDataURL('image/png'), title, cut: true, priv: incog } });
    D.history.unshift(en);
    if (en.saved === false && !en.incog) await saveImage(en, true);
    toast(en.error || (en.incog ? 'Cutout made ✓ (incognito: not saved)' : `Saved ✓ ${fileName(en.file)}`), en.error ? 'bad' : '');
  } catch (e) { toast('Could not save: ' + e.message, 'bad'); }
  finally { b.disabled = false; }
}

// ---------- Emote or sticker: the cut-out part trimmed, centered in a square of each size the service needs ----------
const kind = () => EMOTES[+$('#coKind').value] || EMOTES[0], NEED = 'Remove the background first: an emote needs a see-through background.';
function emote(size) { // → a size × size canvas, or null when nothing is see-through
  const box = alphaBox(g.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height); if (!box) return null;
  const edge = $('#coEdge').checked, f = fitBox(box.w, box.h, size, +$('#coPad').value + (edge ? 3 : 0)); // room for the edge too
  const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'); x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
  if (edge) { // a white copy of the part drawn 16 times around a circle, then the picture itself on top
    const w = document.createElement('canvas'); w.width = f.w; w.height = f.h; const wx = w.getContext('2d'); wx.imageSmoothingQuality = 'high';
    wx.drawImage(cv, box.x, box.y, box.w, box.h, 0, 0, f.w, f.h); wx.globalCompositeOperation = 'source-in'; wx.fillStyle = '#fff'; wx.fillRect(0, 0, f.w, f.h);
    const rad = size * 0.03; for (let i = 0; i < 16; i++) x.drawImage(w, f.x + Math.cos(i * Math.PI / 8) * rad, f.y + Math.sin(i * Math.PI / 8) * rad);
  }
  x.drawImage(cv, box.x, box.y, box.w, box.h, f.x, f.y, f.w, f.h);
  return c;
}
const blobOf = c => new Promise(ok => c.toBlob(ok, 'image/png'));
let emoteSeq = 0;
async function drawEmote() { // the previews and the size line (only while the block is open)
  if (!orig || !$('#coEmote').open) return;
  const my = ++emoteSeq, [label, sizes, limit] = kind(), lines = [], prev = [];
  for (const size of sizes) {
    const c = emote(size); if (!c) { $('#coPrev').replaceChildren(); $('#coEmoteInfo').textContent = NEED; return; }
    const b = await blobOf(c), kb = b.size < 1000 ? '< 1 KB' : Math.round(b.size / 1000) + ' KB', max = limit >= 1e6 ? limit / 1e6 + ' MB' : Math.round(limit / 1000) + ' KB';
    lines.push(`${size} × ${size} · ${kb} · ${b.size <= limit ? `fits a ${label} (${max})` : `over ${max}: ${label.split(' ')[0]} will refuse it`}`);
    c.title = `${size} × ${size}`; c.className = size < 32 ? 'pix' : ''; c.style.width = c.style.height = Math.max(size, 64) + 'px'; prev.push(c); // small sizes are shown enlarged
    if (my !== emoteSeq) return; // newer edit: that one draws
  }
  $('#coPrev').replaceChildren(...prev); $('#coEmoteInfo').textContent = lines.join('\n');
}
$('#coEmote').addEventListener('toggle', drawEmote);
$('#coKind').innerHTML = EMOTES.map(([n, sz], i) => `<option value="${i}">${n} (${sz.join(', ')} px)</option>`).join('');
$('#coKind').onchange = $('#coPad').oninput = $('#coEdge').onchange = drawEmote;
$('#coEmoteDl').onclick = () => {
  if (!orig) return; const [label, sizes] = kind();
  const cs = sizes.map(emote); if (cs.some(c => !c)) return toast(NEED, 'bad');
  cs.forEach((c, i) => setTimeout(() => { const a = document.createElement('a'); a.href = c.toDataURL('image/png'); a.download = `${name} emote ${sizes[i]}.png`; a.click(); }, i * 250)); // one file per size
  toast(sizes.length > 1 ? `${sizes.length} files: one for each size` : `${label} saved as a file`);
};
$('#coEmoteSave').onclick = () => { // the largest size, to the gallery
  if (!orig) return; const size = Math.max(...kind()[1]), c = emote(size); if (!c) return toast(NEED, 'bad');
  saveCut($('#coEmoteSave'), c, `${name} (emote ${size})`);
};
(window.COMMANDS ||= []).push({ name: 'Make an emote or sticker', hint: 'Background remover tab', keys: 'discord twitch badge cutout', run: () => { show('cutout'); $('#coEmote').open = true; if (!orig) toast('Drop, paste or choose a picture first'); else drawEmote(); } });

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
  show('cutout'); load(stillUrl(h), fileName(h.file), h.cutout && h.source && !h.edited ? imgUrl(h.source) : null); // a cutout: its source picture, for Restore
};
window.Cutout = { load };
