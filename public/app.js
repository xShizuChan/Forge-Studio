// Forge Studio front end. Plain JS: talks to server.mjs (/studio/*) and to Forge through it (/sdapi/*).
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const icon = n => `<svg class="i" aria-hidden="true"><use href="#i-${n}"/></svg>`;
// Per-browser preferences (theme, palette, layout, last view, chime). Never throws: private windows can block storage.
// Incognito (priv): new values stay in mem, never in localStorage; get() looks there first. Every write in the page goes here.
const store = {
  priv: false, mem: new Map(),
  get(k, d = null) { if (this.mem.has(k)) return this.mem.get(k); try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set(k, v) { if (this.priv) return void this.mem.set(k, String(v)); this.mem.delete(k); try { localStorage.setItem(k, v); } catch {} },
};
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const dur = ms => { const s = Math.round(ms / 1000); return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`; };
const fileName = f => f.split(/[\\/]/).pop();

let D = { settings: {}, presets: [], prompts: [], history: [], modelTags: {}, folders: { presets: [], prompts: [] }, characters: [], loraPrefs: {}, ckptSettings: {}, catalog: [] }; // studio-data.json
// from Forge (net: sidecar .json + preview per model file; cats: what each model file is for; both from server.mjs)
let lists = { modules: [], models: [], loras: [], ups: [], net: {}, cats: {} }; // ups: Forge's upscaler names (Upscale)
let forgeOpts = {};               // Forge's settings: holds its per-model-type presets (anima_t2i_step, forge_checkpoint_anima, …)
const ARCH_LABELS = { sd: 'SD 1.5', xl: 'SDXL / Illustrious / NoobAI', flux: 'Flux.1', klein: 'Flux.2 Klein', qwen: 'Qwen-Image', lumina: 'Lumina 2',
  zit: 'Z-Image Turbo', wan: 'Wan 2.2', anima: 'Anima', pid: 'PiD', krea: 'Krea 2', qwen21: 'Qwen-Image 2.1', moss: 'MOSS-Image' };
const archLabel = a => ARCH_LABELS[a] || a || '';
let selPreset = null, selPrompt = null, lastSeed = -1, busy = false, stopReq = false;
let gFilter = 'all', lbIndex = -1, lbItems = [];
// Gallery: the album on show ('' = all pictures); Select mode and the picked entry objects (Save moves a file: read h.file when acting)
let gAlbum = '', gSelMode = false, gSel = new Set(), gAnchor = null, selNote = '';
let gF = { model: '', lora: '', mode: '', shape: '', date: '', char: '', outfit: '', expr: '' }; // the Filters row (galfilter.js): '' = any
// Picture search (pics.js): what the WD14 Tagger saw in each picture (file → "tag, tag"), and Find similar's result
// ({ name, rank: Map(file → place) }: only those pictures, best first) or null.
let picTags = new Map(), gSimilar = null;
let shown = null, stripItems = [], justSaved = '', pinned = false; // preview: the entry on show, the recent strip, the last file the Save button wrote; pinned: picked from the strip while a job runs, so the live preview leaves it alone
// Mode: txt2img, img2img, inpaint or video. Per browser (not in presets). <html data-mode> switches the layout (style.css).
const MODES = { txt2img: 'Text → Image', img2img: 'Image → Image', inpaint: 'Inpaint', video: 'Video' };
let mode = MODES[store.get('mode')] ? store.get('mode') : 'txt2img';

// What went wrong, as an Error: the server's own words, or that it is older than this page (updated, not restarted yet: it has no such address).
const apiError = (r, j) => Object.assign(new Error((j.error !== 'not found' && j.error) || j.detail || (r.status === 404 && new URL(r.url).pathname.startsWith('/studio/') ? 'Restart Studio once to finish this update, then try again (the button is in the Forge menu at the top)' : `${r.status} ${r.statusText}`)), { status: r.status, body: j });
async function api(path, opts = {}) {
  const r = await fetch(path, { ...opts, headers: { 'content-type': 'application/json', ...opts.headers }, body: opts.body && JSON.stringify(opts.body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw apiError(r, j);
  return j;
}
// Save only the collections that changed (settings, presets, prompts, typeExtras, poses), with the revision this tab last saw.
// Another tab changed one meanwhile: the server says 409, this tab takes the newer copy, and the change has to be made again.
// Returns true when saved, false after such a reload.
// Saves (and background uploads) go one after the other: each reads the revision the one before it returned, so quick changes in
// ONE tab never meet a 409 from themselves. The data is read when its turn comes, so the last change always wins.
let saveQ = Promise.resolve();
const inOrder = fn => { const r = saveQ.then(fn); saveQ = r.catch(() => {}); return r; };
const persist = (...keys) => inOrder(() => persistNow(...keys));
async function persistNow(...keys) {
  try {
    const r = await api('/studio/data', { method: 'PUT', body: { ...Object.fromEntries(keys.map(k => [k, D[k]])), rev: D.rev || {}, boot: D.boot } });
    D.rev = { ...D.rev, ...Object.fromEntries(keys.map(k => [k, r.rev[k]])) }; // only what was written: the rest wasn't reloaded
    if (incog) { const k = keys.includes('settings') ? 'settings' : 'saves'; if (!incogTold.has(k)) { incogTold.add(k);
      toast(k === 'settings' ? 'Incognito: settings changed now last until you switch incognito off' : 'Kept for good: what you save yourself is kept in incognito too'); } }
    return true;
  } catch (e) {
    if (e.status !== 409 || !e.body?.data) throw e;
    takeData(e.body.data); toast('Updated from another tab or a Studio restart: your last change was not saved, please make it again', 'bad');
    return false;
  }
}
// The page's copy of the shared collections, from the server (history stays as it is in this tab).
// The server found pictures in the save folder (at start, or after the folder changed): the new ones join the gallery here too,
// and the page says so once (per browser: the scan's time is remembered).
let scanSeen = store.get('scanSeen') || '';
async function tookScan(scan) {
  scanSeen = scan.at; store.set('scanSeen', scanSeen);
  let d; try { d = await api('/studio/data'); } catch { return; }
  const have = new Set(D.history.map(h => h.file)), add = d.history.filter(h => h.imported && !have.has(h.file));
  if (add.length) { D.history = [...D.history, ...add].sort((a, b) => b.time.localeCompare(a.time)); renderGallery(); }
  if (Date.now() - Date.parse(scan.at) < 6e5) toast(`${plural(scan.added, 'picture')} with settings found in your save folder: added to the gallery. Type "imported" in the Gallery search to see only them.`);
}
function takeData(d) {
  for (const k of ['settings', 'presets', 'prompts', 'typeExtras', 'poses', 'modelTags', 'folders', 'characters', 'loraPrefs', 'ckptSettings', 'catalog', 'manga', 'albums', 'rev', 'boot']) D[k] = d[k];
  setIncog(d.incognito); applyBackground();
  if (selPreset >= D.presets.length) selPreset = null; if (selPrompt >= D.prompts.length) selPrompt = null;
  renderPresets(); renderPrompts(); window.Cards?.render(); syncAutoSave(); window.Poses?.refresh?.(); window.Manga?.refresh(); drawModelLists();
  if ($('#settings').classList.contains('on')) renderSettings();
}
// Back in this tab: pick up what another tab saved meanwhile.
addEventListener('focus', async () => {
  try { const d = await api('/studio/data?head=1'); if (d.boot !== D.boot || Object.keys({ ...d.rev, ...D.rev }).some(k => (d.rev?.[k] || 0) !== (D.rev?.[k] || 0))) takeData(d); } catch {}
});
// v: the entry's time. A file name can be used again after a delete: a new v keeps the browser from showing the old picture.
const imgUrl = (f, v) => '/studio/file?path=' + encodeURIComponent(f) + (v ? '&v=' + encodeURIComponent(v) : '');
const stillUrl = h => imgUrl(h.poster || h.file, h.time); // a picture of any entry: a video's first frame
const isVid = h => h?.kind === 'video';

// Toasts are short messages; status() is the running line in the generate dock.
// info: an explained error (fail()): pressing the message opens its details.
function toast(msg, kind = '', info) {
  const box = $('#toasts'), t = document.createElement('div');
  t.className = 'toast ' + kind; t.textContent = msg; box.append(t);
  if (info) { t.classList.add('more'); t.title = 'Press for details'; t.onclick = () => showError(info); }
  try { if ($('dialog[open]')) box.hidePopover(); } catch {} // re-open so it sits above an open dialog
  try { box.showPopover(); } catch {}
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, kind === 'bad' || kind === 'long' ? 7000 : 2800); // long: a plain message with a lot to read
}
// "That went in": a green check message at the thing that just received something (the prompt box, the start image…), which glows
// for a moment; both fade away. from: in a text box, the new text from that index is selected for the moment. When the target is
// not on screen (another tab, under a dialog), the message goes to the top as a green toast instead. landed('#prompt', '5 tags added')
// A short note pinned above a spot on screen (r: its rect), gone after ms. tip: the accent-colored kind, below a spot the header would cover.
function noteAt(r, msg, ic, tip = false, ms = 2600) {
  const n = document.createElement('div'); n.className = 'landnote' + (tip ? ' tip' : ''); n.innerHTML = icon(ic); n.append(msg);
  const top = r.top - 36 >= 64 ? r.top - 36 : tip ? r.bottom + 8 : r.top + 8; // above it; else below it (a tip) or inside its top edge
  Object.assign(n.style, { top: top + 'px', left: Math.max(8, Math.min(r.left + 8, innerWidth - 320)) + 'px' });
  document.body.append(n);
  setTimeout(() => { n.classList.add('out'); setTimeout(() => n.remove(), 400); }, ms);
}
const pulse = el => { el.classList.remove('spot'); void el.offsetWidth; el.classList.add('spot'); el.addEventListener('animationend', () => el.classList.remove('spot'), { once: true }); };
// First look: a button that only shows up now and then pulses twice, with a short note, the first time it is on screen. Once per
// browser (store 'seen.<key>'); one at a time, the next one waits for the next redraw. Inside an open dialog: the pulse only.
const FIRST = { pvFinish: ['finish', 'Finish makes this draft again in full, same seed'], lbFinish: ['finish', ''],
  pvLive: ['live', 'Back to live shows the picture being made'], queueBtn: ['queue', 'Queue: the jobs waiting their turn (Q)'],
  pvSaveAll: ['saveall', 'Save all keeps every unsaved picture in your folder'], pvGrid: ['grid', 'Save as grid puts the unsaved pictures side by side in one file'],
  surpriseMore: ['slots', 'New: a slot machine for prompt ideas'] };
function firstLook(...ids) {
  for (const id of ids) {
    const el = $('#' + id), [key, msg] = FIRST[id];
    if (!el || el.hidden || store.get('seen.' + key)) continue;
    const r = el.getBoundingClientRect(), dlg = $('dialog[open]');
    if (!r.width || r.bottom < 64 || r.top > innerHeight || (dlg && !dlg.contains(el))) continue; // not on screen now: next time
    store.set('seen.' + key, '1'); pulse(el);
    if (!dlg && msg) noteAt(r, msg, 'spark', true, 4500);
    return;
  }
}
function landed(sel, msg, { from } = {}) {
  const el = $(sel);
  if (!el || $('dialog[open]') || !el.getClientRects().length) return toast(msg, 'good');
  requestAnimationFrame(() => requestAnimationFrame(() => { // after show()'s scroll
    let r = el.getBoundingClientRect();
    if (r.bottom < 80 || r.top > innerHeight - 40) { el.scrollIntoView({ block: 'center' }); r = el.getBoundingClientRect(); }
    el.classList.remove('landed'); void el.offsetWidth; el.classList.add('landed');
    el.addEventListener('animationend', () => el.classList.remove('landed'), { once: true });
    if (from != null && el.tagName === 'TEXTAREA' && el.value.length > from) { el.focus({ preventScroll: true }); el.setSelectionRange(from, el.value.length); }
    noteAt(r, msg, 'check');
  }));
}
const status = msg => { $('#progText').textContent = msg; };
// Themed stand-in for confirm()/prompt(), which the browser draws in its own gray style.
// ask(msg) → true/false; ask(msg, { input: true, value }) → the typed text, or null when canceled.
async function ask(message, { title, input = false, value = '', ok, danger = false, max = 120 } = {}) { // max: the box's length limit
  const d = $('#askDlg'), field = $('#askInput'), yes = $('#askOk');
  $('#askTitle').textContent = title || (input ? 'Name' : danger ? 'Are you sure?' : 'Please confirm');
  $('#askMsg').textContent = message;
  field.hidden = !input; field.maxLength = max; field.value = value;
  yes.textContent = ok || (input ? 'OK' : danger ? 'Delete' : 'Yes');
  yes.classList.toggle('bad', danger);
  const answer = dlgResult(d);
  (input ? field : yes).focus(); if (input) field.select();
  const v = await answer;
  return input ? (v === null ? null : field.value) : v !== null;
}
// Shows a <dialog> whose body is a <form method="dialog"> and answers with the pressed button's value, or null for Cancel
// (value="cancel"), Esc or a click outside. Every dialog that answers uses this: it settles from the form's submit and the
// dialog's cancel event; 'close' is only a fallback (some browsers delay or drop it).
function dlgResult(d) {
  const form = d.querySelector('form');
  d.returnValue = ''; if (!d.open) d.showModal();
  return new Promise(done => {
    let settled = false;
    const finish = v => {
      if (settled) return; settled = true;
      form.removeEventListener('submit', onSubmit); d.removeEventListener('cancel', onCancel); d.removeEventListener('close', onClose);
      if (d.open) d.close();
      done(!v || v === 'cancel' ? null : v);
    };
    // Enter in a text box submits without a pressed button: that counts as the first button
    const onSubmit = e => { e.preventDefault(); finish(e.submitter ? e.submitter.value : form.querySelector('button:not([type=button])')?.value); };
    const onCancel = e => { e.preventDefault(); finish(null); }; // Esc
    const onClose = () => { if (!d.open) finish(d.returnValue); }; // open again: a late close event of the time before
    form.addEventListener('submit', onSubmit); d.addEventListener('cancel', onCancel); d.addEventListener('close', onClose);
  });
}
async function copy(text, what) {
  try { await navigator.clipboard.writeText(text); }
  catch { // browser refused the clipboard: fall back to copying from a temporary text box (inside the dialog if one is open)
    const ta = Object.assign(document.createElement('textarea'), { value: text });
    ($('dialog[open]') || document.body).append(ta); ta.select();
    const ok = document.execCommand('copy'); ta.remove();
    if (!ok) return toast('Could not copy', 'bad');
  }
  toast(`${what} copied`);
}
// ---------- errors in plain words (errors.js) ----------
let lastError = null;
const explain = e => window.explainError?.(e) || { title: String(e?.message ?? e), advice: [], raw: String(e?.message ?? e) };
function showError(x) {
  $('#errTitle').textContent = x.title;
  $('#errAdvice').innerHTML = x.advice.map(a => `<li>${esc(a)}</li>`).join('');
  $('#errRaw').textContent = x.raw; $('#errRaw').closest('details').open = false;
  dlgResult($('#errDlg'));
}
$('#errCopy').onclick = () => copy($('#errRaw').textContent, 'Error text');
$('#errMore').onclick = () => lastError && showError(lastError);
// An error from Forge (or about reaching it): a red toast with what to do (pressed: the details), the dock's status line,
// and Details beside it. what: what was being done ("Preview failed"). Studio's own messages pass through as they are.
function fail(e, what = '') {
  const x = explain(e); lastError = x;
  toast(`${what ? what + ': ' : ''}${x.title}${x.advice[0] ? '. ' + x.advice[0] : ''}`, 'bad', x);
  status(x.title); $('#errMore').hidden = false;
  if (x.offline) setForge(false, x.studio ? 'studio' : 'off');
  return x;
}

// ---------- form <-> object (every input with data-k is a field) ----------
// A <div data-k> holding checkboxes (VAE/TE, styles) is a list field: the selected values. Until Forge's list has
// loaded it keeps the wanted list (el.want), so a preset loaded early isn't lost. An empty number box reads as ''.
const ticks = el => el.querySelector('input') ? [...el.querySelectorAll('input:checked')].map(x => x.value) : el.want || [];
function readForm() {
  const f = {};
  for (const el of $$('[data-k]')) f[el.dataset.k] = el.tagName === 'DIV' ? ticks(el)
    : el.type === 'checkbox' ? el.checked : el.type === 'number' ? (el.value === '' ? '' : Number(el.value)) : el.value;
  return f;
}
function writeForm(f) {
  // the checkpoint and VAE / text encoder lists show the model type's files: redraw them for the type being set
  if ('arch' in f || 'checkpoint' in f || 'modules' in f) drawModelLists({ ...readForm(), ...f });
  for (const el of $$('[data-k]')) {
    const v = f[el.dataset.k];
    if (v === undefined) continue;
    if (el.tagName === 'DIV') { el.want = v; el.querySelectorAll('input').forEach(x => x.checked = v.includes(x.value)); continue; }
    if (el.tagName === 'SELECT') { // until Forge's lists load: the wanted value as it is, and a note why the list is empty
      if (listed) el.querySelectorAll('option.wait').forEach(o => o.remove());
      const add = v && ![...el.options].some(o => o.value === v), wait = !listed && (add || !el.options.length);
      if (add) el.add(listed ? new Option(v + ' (missing)', v) : Object.assign(new Option(el.id === 'arch' ? archLabel(v) : v, v), { className: 'wait' }));
      if (wait && !el.querySelector('option.wait[disabled]')) el.add(Object.assign(new Option('Waiting for Forge…', ''), { disabled: true, className: 'wait' }));
    }
    if (el.type === 'checkbox') el.checked = !!v; else el.value = v;
  }
  remember(); syncUI();
}
// Checkbox list for a list field: items are [value, label, small tag].
const setTicks = (el, items) => { el.innerHTML = items.map(([v, t, tag]) => `<label><input type="checkbox" value="${esc(v)}"> ${esc(t ?? v)}${tag ? ` <span class="hint">${esc(tag)}</span>` : ''}</label>`).join(''); };
let listed = false; // Forge's lists have filled the selects once (loadLists)
let BASE = {}; // every field's value as the page starts (filled at start-up): presets saved before a field existed get this
function remember() { // every change goes through here (undo.js)
  const f = readForm();
  // Panels for other extensions (ext_…) appear only once Forge has answered: until then their stored values are kept as they are
  try { for (const [k, v] of Object.entries(JSON.parse(store.get('form')) || {})) if (k.startsWith('ext_') && !(k in f)) f[k] = v; } catch {}
  store.set('form', JSON.stringify(f)); window.Undo?.touch();
}
// Presets hold everything except the Image to image / Inpaint / Video fields (i2i…, ip…, v…): loading a preset to change
// the model must not reset the inpaint or video settings you are working with.
const noMode = f => Object.fromEntries(Object.entries(f).filter(([k]) => !/^(i2i|ip|v)[A-Z]/.test(k)));
const cleanForm = () => noMode(BASE); // for a job of its own kind (a change in words, a training view): nothing that is switched on in Create goes along, like a refiner

// One line per settings section, shown in its header while it is collapsed. Optional: sections without an entry show nothing.
const SECTION_SUMMARY = {
  model: f => [archLabel(f.arch), f.checkpoint.replace(/\.[^.]+$/, '')].filter(Boolean).join(' · '),
  sampling: f => `${f.sampler} · ${f.steps} steps · CFG ${f.cfg}`,
  size: f => `${f.width} × ${f.height}${f.batch > 1 ? ` · ${f.batch} at once` : ''}`,
  seed: f => (f.seed === -1 || f.seed === '' ? 'Random' : f.seed) + (f.subseedStrength > 0 ? ` · variation ${f.subseedStrength}` : ''),
  hires: f => f.hr ? `${hiresSize(f).join(' × ')} · ${f.hrUpscaler}` : 'Off',
  refiner: f => f.refiner && f.refinerCheckpoint ? `${f.refinerCheckpoint.replace(/\.[^.]+$/, '')} at ${f.refinerSwitch}` : 'Off',
  styles: f => f.styles.join(', ') || 'None',
  i2i: f => [`denoise ${mode === 'inpaint' ? f.ipDenoise : f.i2iDenoise}`, i2iSize(f)].filter(Boolean).join(' · '),
  inpaint: f => [f.ipArea === 'masked' ? 'Only masked' : 'Whole picture', `blur ${f.ipBlur}`, f.ipSoft && 'soft'].filter(Boolean).join(' · '),
  video: f => window.Video?.summary(f) || '',
  advanced: f => [f.tiling && 'Tiling', ...['eta', 'sChurn', 'sNoise', 'sTmin', 'sTmax', 'sMinUncond'].filter(k => f[k] !== '').map(k => `${k} ${f[k]}`)].filter(Boolean).join(' · ') || 'Default',
};
// The size after hires fix, the way Forge works it out (one side 0 = keep the shape).
function hiresSize(f) {
  const w = f.width, h = f.height, x = +f.hrResizeX || 0, y = +f.hrResizeY || 0;
  if (f.hrMode !== 'size' || (!x && !y)) return [Math.round(w * f.hrScale), Math.round(h * f.hrScale)];
  return [x || Math.round(w * y / h), y || Math.round(h * x / w)];
}
// Image to image: the size Forge works at, and the result's size when Only masked puts the part back.
function i2iSize(f) {
  const work = window.Inpaint?.workSize(f), out = window.Inpaint?.resultSize(f, mode);
  if (!work) return '';
  return out.join(' × ') === work.join(' × ') ? `${out.join(' × ')}` : `${out.join(' × ')}, the masked part redrawn at ${work.join(' × ')}`;
}
// Everything on screen that is derived from the form: size button, preview shape, prompt count, section summaries.
function syncUI() {
  const f = readForm(), s = sizeMatch(f.width || 1, f.height || 1);
  const [w, h] = (mode === 'video' ? window.Video?.size(f) : mode !== 'txt2img' && window.Inpaint?.resultSize(f, mode)) || [f.width || 1, f.height || 1];
  { const w = f.width || 1, h = f.height || 1; // the Size section's own numbers, whatever the mode
    $('#sizeBtn').innerHTML = `${shape(w, h)}<span><b>${esc(s ? s[0] : 'Custom size')}</b><span class="hint">${w} × ${h} · ${ratio(w, h, s?.[0])} · ${(w * h / 1e6).toFixed(2)} MP${s?.[3] ? ` · for ${esc(s[3])}` : ''}</span></span>${icon('down')}`; }
  $('#frame').style.setProperty('--w', w); $('#frame').style.setProperty('--h', h);
  $('#previewSize').textContent = `${w} × ${h}`;
  const slots = (f.prompt.match(/\{[^{}]*\|[^{}]*\}/g) || []).length;
  $('#promptCount').textContent = `${f.prompt.length.toLocaleString()} characters${slots ? ` · ${plural(slots, 'random slot')}` : ''}`;
  $('#hrOut').textContent = `Final size ${hiresSize(f).join(' × ')}`;
  $('#i2iOut').textContent = i2iSize(f) ? `Result ${i2iSize(f)}` : 'Add a start image to see the result size.';
  for (const el of $$('.sec[data-sec]')) { const fn = SECTION_SUMMARY[el.dataset.sec]; if (fn) el.querySelector('.sum').textContent = fn(f); }
  window.extSync?.(f); // extensions.js: Forge Couple's model check and region preview
  $('#draft').disabled = mode !== 'txt2img';
  window.Video?.sync(f); // video.js: length, size, what's missing
  window.PromptTools?.drawChips(f); // prompttools.js: a chip per <lora:…> tag in the prompt, and what doesn't fit the model
  for (const r of $$('#create input[data-for]')) { const v = $(`[data-k="${r.dataset.for}"]`).value; if (v !== '') r.value = v; } // sliders follow their box
  drawAlsoOn();
}
// Sliders beside some number boxes. The box stays the field (data-k): presets, the stored form and undo don't change. The
// slider has no data-k and only writes its box when it is moved, so a value beyond its range (steps 150, CFG 30) stays.
const SLIDERS = { steps: [1, 60, 1], cfg: [1, 15, .5], i2iDenoise: [0, 1, .05], ipDenoise: [0, 1, .05], hrDenoise: [0, 1, .05], ad1Denoise: [0, 1, .05], ad2Denoise: [0, 1, .05], ddAmount: [-1, 1, .01] };
function addSliders() {
  for (const [k, [min, max, step]] of Object.entries(SLIDERS)) {
    const box = $(`#create input[data-k="${k}"]`), lab = box?.closest('label'); if (!lab) continue;
    const r = Object.assign(document.createElement('input'), { type: 'range', min, max, step, tabIndex: -1 }); // the box keeps the keyboard
    r.dataset.for = k; r.setAttribute('aria-label', lab.querySelector('.lbl').textContent + ' slider');
    const row = Object.assign(document.createElement('span'), { className: 'slrow' });
    box.replaceWith(row); row.append(r, box); lab.classList.add('slid');
  }
}
$('#create').addEventListener('input', e => { // before the document's listener below, which then remembers and redraws
  const r = e.target.closest('input[data-for]'); if (r) $(`[data-k="${r.dataset.for}"]`).value = r.value;
});
// Long help texts (p.hint, also ones added later) show their first sentence whole and a Details button that brings the rest
// in place: a sentence cut short reads as broken. Hints with an id are left alone: code writes those, and would wipe the button.
const clampHints = () => { for (const p of $$('p.hint:not([id]):not([data-c]), .switchrow span.hint:not([id]):not([data-c])')) {
  p.dataset.c = ''; const t = p.textContent; if (t.trim().length <= 100) continue;
  const m = /[.!?…](?=\s)/.exec(t); if (!m || t.slice(m.index + 1).trim().length < 24) continue; // one sentence, or next to nothing after it: as it is
  const cut = m.index + 1, h1 = document.createElement('span'), h2 = document.createElement('span'); h1.className = 'h1'; h2.className = 'h2';
  let at = 0, split = false;
  for (const node of [...p.childNodes]) {
    if (split) { h2.append(node); continue; }
    const len = node.textContent.length;
    if (at + len < cut) { h1.append(node); at += len; continue; }
    if (node.nodeType === 3) { h1.append(node.textContent.slice(0, cut - at)); const rest = node.textContent.slice(cut - at).replace(/^\s+/, ''); if (rest) h2.append(rest); }
    else h1.append(node); // the sentence ends inside a link or a bold part: that whole part stays in the first sentence
    split = true;
  }
  p.classList.add('clamp'); p.replaceChildren(h1, ' ', h2, Object.assign(document.createElement('button'), { type: 'button', className: 'hintMore', textContent: 'Details' }));
  p.lastChild.setAttribute('aria-expanded', 'false');
}
// a switch row belongs to its switch: without this, to its first button (Details, Play it), and a click on its text missed the switch
for (const row of $$('label.switchrow:not([for])')) { const sw = row.querySelector('input'); if (sw?.id) row.htmlFor = sw.id; } };
let clampDue = false;
new MutationObserver(() => { if (!clampDue) { clampDue = true; requestAnimationFrame(() => { clampDue = false; clampHints(); }); } }).observe(document.body, { childList: true, subtree: true });
clampHints();
document.addEventListener('click', e => {
  const b = e.target.closest('.hintMore'); if (!b) return;
  const open = b.parentElement.classList.toggle('open'); b.textContent = open ? 'Less' : 'Details'; b.setAttribute('aria-expanded', open);
});

// ---------- Forge lists ----------
function fill(sel, items, keep) {
  const cur = keep ?? sel.value;
  sel.innerHTML = items.map(([v, t]) => `<option value="${esc(v)}">${esc(t ?? v)}</option>`).join('');
  if (cur) sel.value = cur;
}
async function loadLists(refresh) {
  if (refresh) await Promise.all(['refresh-checkpoints', 'refresh-vae', 'refresh-loras'].map(e => api('/sdapi/v1/' + e, { method: 'POST' }).catch(() => {})));
  const [models, modules, samplers, scheds, loras, ups, opts, styles] = await Promise.all(
    ['sd-models', 'sd-modules', 'samplers', 'schedulers', 'loras', 'upscalers', 'options', 'prompt-styles'].map(e => api('/sdapi/v1/' + e)));
  if ('forge_preset_models' in opts) Object.assign(opts, await api('/studio/type-presets').catch(() => ({}))); // Forge since 11 Dec 2026 keeps them in preset files
  forgeOpts = opts;
  const f = readForm();
  // Forge puts its own saved checkpoint back after every picture. When that file was deleted or renamed, every picture
  // fails with "can't find that model": point Forge at one that exists (the one picked here, if it does).
  const bare = s => String(s || '').replace(/ \[[0-9a-f]+\]$/i, ''), saved = bare(opts.sd_model_checkpoint);
  if (models.length && !models.some(m => bare(m.title) === saved || m.model_name === saved)) {
    const to = models.some(m => bare(m.title) === f.checkpoint) ? f.checkpoint : bare(models[0].title);
    await api('/sdapi/v1/options', { method: 'POST', body: { sd_model_checkpoint: to } }).then(() => opts.sd_model_checkpoint = to, () => {});
  }
  const archs = Object.keys(opts).map(k => k.match(/^forge_checkpoint_(\w+)$/)?.[1]).filter(Boolean);
  fill($('#arch'), [['', '— Custom —'], ...archs.map(a => [a, archLabel(a)])], f.arch);
  // checkpoint value = file name (what Forge's override accepts and what presets store)
  const ckpts = models.map(m => [m.title.replace(/ \[[0-9a-f]+\]$/, ''), m.model_name]);
  [lists.net, lists.cats] = await Promise.all(['/studio/netinfo', '/studio/models'].map(p => api(p).catch(() => ({}))));
  Object.assign(lists, { modules, models, loras, ups: ups.map(u => u.name) });
  drawModelLists(f); // checkpoint, hires and refiner checkpoints, VAE / text encoder: grouped by model type
  setTicks($('#styles'), styles.map(s => [s.name]));
  fill($('#sampler'), samplers.map(s => [s.name]), f.sampler);
  fill($('#scheduler'), scheds.map(s => [s.label]), f.scheduler);
  fill($('#hrSampler'), [['Use same sampler', 'Same as main'], ...samplers.map(s => [s.name])], f.hrSampler);
  fill($('#hrScheduler'), [['Use same scheduler', 'Same as main'], ...scheds.map(s => [s.label])], f.hrScheduler);
  fill($('#hrUpscaler'), ups.map(u => [u.name]), f.hrUpscaler);
  await extLists(f, { samplers, scheds, ckpts, ups }); // extensions.js: ADetailer, ControlNet, scripts
  // Only the fields the lists fill go back: this also runs by itself when Forge comes back, and must not undo typing.
  listed = true; writeForm(Object.fromEntries($$('select[data-k], div[data-k]').map(el => [el.dataset.k, f[el.dataset.k]])));
  window.Undo?.rebase(); // the lists filled in what was waiting: that is not a step to undo
  if ($('#netDlg').open) renderNet(); if ($('#settings').classList.contains('on')) renderModels(); // whatever view is open shows the new lists (the header's Refresh works on every view)
  askSorting(); readFlags(); upLabel();
  document.dispatchEvent(new Event('models-changed')); // missing.js: PNG Info looks at its picture again
}

// ---------- what each model file is for: server.mjs reads the header of every file in Forge's model folders ----------
// lists.cats: { "<full path, lower case>": { kind, rel, arch, sub, how } }. Your own choice (D.modelTags, by rel) wins;
// "skip" leaves a file unsorted without asking again.
const catKey = f => String(f || '').replace(/\//g, '\\').toLowerCase();
function modelCat(file) {
  const s = lists.cats[catKey(file)]; if (!s) return { arch: '', sub: '' };
  const t = D.modelTags?.[s.rel.toLowerCase()];
  return { ...s, auto: s.arch, tag: t || '', arch: t ? (t === 'skip' ? '' : t) : s.arch, sub: !t || t === s.arch ? s.sub : '' };
}
// the types a VAE / text encoder works with: one file can fit several (Flux's VAE: Flux, Z-Image, Lumina); SDXL and SD 1.5 VAEs only look alike
const modFits = c => !c.tag && c.cands?.length > 1 && c.cands.join() !== 'xl,sd' ? c.cands : [c.arch];
const catsKnown = () => Object.keys(lists.cats).length > 0;
const catHead = c => !c.arch ? 'Needs sorting' : c.arch === 'xl' && c.sub ? `${c.sub} (SDXL)` : c.arch === 'xl' && 'sub' in c ? 'SDXL' : c.sub ? `${archLabel(c.arch)} · ${c.sub}` : archLabel(c.arch);
// [[heading, items]]: by model type, then sub-family, then name; "Needs sorting" last. items: { value, label, cat }
function catGroups(items, head = catHead) {
  const by = new Map();
  for (const it of items) { const h = head(it.cat); if (!by.has(h)) by.set(h, { key: it.cat.arch ? `0${archLabel(it.cat.arch)}\u0001${it.cat.sub || ''}` : '1', list: [] }); by.get(h).list.push(it); }
  const az = (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });
  return [...by].sort((a, b) => az(a[1].key, b[1].key)).map(([h, g]) => [h, g.list.sort((x, y) => (y.fav || 0) - (x.fav || 0) || az(x.label, y.label))]); // favorites first (Browse)
}
function fillGrouped(sel, items, keep, head = []) {
  const opt = (v, t) => `<option value="${esc(v)}">${esc(t ?? v)}</option>`;
  sel.innerHTML = head.map(([v, t]) => opt(v, t)).join('') + catGroups(items).map(([h, list]) => `<optgroup label="${esc(h)}">${list.map(it => opt(it.value, it.label)).join('')}</optgroup>`).join('');
  if (keep) sel.value = keep;
}
let modelAll = store.get('modelAll') === '1'; // Model section: every type's files, not only the chosen type's
// SD 1.5 and SDXL have no shift (Forge ignores the box), so it hides; Flux.1 calls it Distilled CFG
function syncShift(f = readForm()) {
  const fam = f.arch || modelCat(lists.models.find(m => m.title.replace(/ \[[0-9a-f]+\]$/, '') === f.checkpoint)?.filename).arch, box = $('[data-k="shift"]').closest('label');
  box.hidden = fam === 'sd' || fam === 'xl';
  box.querySelector('.lbl').firstChild.textContent = fam === 'flux' ? 'Distilled CFG' : 'Shift';
}
$('#checkpoint').addEventListener('change', () => syncShift());
// The VAE / Text encoder lists fold up; the folded line names what is selected
function modSums() {
  for (const d of document.querySelectorAll('.modfold')) {
    const on = [...d.querySelectorAll('input:checked')].map(i => i.closest('label').querySelector('.cklabel').textContent);
    d.querySelector('.modsum').textContent = on.length ? on.join(', ') : d.dataset.fold === 'hrModules' ? 'Same as main' : 'None selected';
  }
}
for (const d of document.querySelectorAll('.modfold')) {
  d.open = store.get('fold.' + d.dataset.fold) === '1';
  d.ontoggle = () => store.set('fold.' + d.dataset.fold, d.open ? '1' : '0');
  d.addEventListener('change', modSums);
}
function drawModelLists(f = readForm()) {
  if (!lists.models.length) return; // Forge's lists not here yet: emptying the selects now would lose the picked models
  const ckpts = lists.models.map(m => ({ value: m.title.replace(/ \[[0-9a-f]+\]$/, ''), label: m.model_name, cat: modelCat(m.filename) }));
  const narrow = f.arch && !modelAll && catsKnown(); // the chosen type's files, plus what is picked now (so nothing changes by itself)
  fillGrouped($('#checkpoint'), narrow ? ckpts.filter(it => it.cat.arch === f.arch || it.value === f.checkpoint) : ckpts, f.checkpoint);
  fillGrouped($('#hrCheckpoint'), ckpts, f.hrCheckpoint, [['Use same checkpoint', 'Same as main']]);
  fillGrouped($('#refinerCheckpoint'), ckpts, f.refinerCheckpoint, [['', 'Choose…']]);
  const mods = lists.modules.map(m => { const cat = modelCat(m.filename), fits = modFits(cat);
    return { value: m.model_name, label: m.model_name.replace(/\.[^.]+$/, ''), fits, tag: /[\\/]VAE[\\/]/i.test(m.filename) ? 'VAE' : 'TE', cat }; });
  const tickList = (el, items, want = []) => {
    el.innerHTML = catGroups(items, c => catHead({ arch: c.arch })).map(([h, list]) => `<span class="checkhead">${esc(h)}</span>` +
      list.map(it => { const also = (it.fits || []).filter(a => a !== it.cat.arch).map(archLabel); // the other types it works with: a small +N, named on hover
      return `<label><input type="checkbox" value="${esc(it.value)}"${want.includes(it.value) ? ' checked' : ''}> <span class="cklabel" title="${esc(it.label)}">${esc(it.label)}</span>${also.length ? `<span class="also" title="Also works with ${esc(also.join(', '))}">+${also.length}</span>` : ''}<span class="hint">${it.tag}</span></label>`; }).join('')).join('');
    if (!items.length) el.want = want;
  };
  const want = f.modules || [];
  syncShift(f);
  const where = 'Put VAE files in Forge’s models\\VAE folder and text encoders in models\\text_encoder, then press Refresh at the top.';
  $('#hrModules').dataset.empty = 'No VAE or text encoder files found. ' + where; // Forge's lists are here: say so instead of "Waiting for Forge…"
  $('#modules').dataset.empty = narrow && mods.length ? `None for ${archLabel(f.arch)}. ${where} Or press “Show all types”.` : $('#hrModules').dataset.empty;
  tickList($('#modules'), narrow ? mods.filter(it => it.fits.includes(f.arch) || want.includes(it.value)).map(it => it.fits.includes(f.arch) ? { ...it, cat: { ...it.cat, arch: f.arch, sub: '' } } : it) : mods, want);
  tickList($('#hrModules'), mods, f.hrModules || []);
  modSums();
  const n = ckpts.filter(it => it.cat.arch === f.arch).length;
  $('#modelAll').hidden = !f.arch || !catsKnown();
  $('#modelAll').textContent = modelAll ? `Only ${archLabel(f.arch)}` : 'Show all types';
  $('#modelAll').title = modelAll ? `Show only ${archLabel(f.arch)} files in the checkpoint and VAE / text encoder lists` : `The lists show ${archLabel(f.arch)} files (${plural(n, 'checkpoint')}). Show every type's.`;
}
$('#modelAll').onclick = () => { modelAll = !modelAll; store.set('modelAll', modelAll ? '1' : '0'); drawModelLists(); };
const catSelect = (c, cls, ask) => `<select class="${cls}" data-rel="${esc(c.rel)}" aria-label="Model type of ${esc(fileName(c.rel))}" title="What this file is for">` +
  `<option value="">${ask ? 'Choose…' : c.auto ? `Auto: ${esc(archLabel(c.auto))}` : 'Needs sorting'}</option>` +
  Object.keys(ARCH_LABELS).map(a => `<option value="${a}"${c.tag === a ? ' selected' : ''}>${esc(archLabel(a))}</option>`).join('') +
  `<option value="skip"${c.tag === 'skip' ? ' selected' : ''}>${ask ? 'Skip, leave unsorted' : 'Leave unsorted'}</option></select>`;
async function setTags(pairs) { // [[rel, type or '' for automatic or 'skip']]
  if (renamingFile) { toast('Wait until the file is renamed, then pick its type', 'bad'); return renderModels(); } // the server moves tags meanwhile
  const t = { ...D.modelTags };
  for (const [rel, v] of pairs) { if (v) t[rel.toLowerCase()] = v; else delete t[rel.toLowerCase()]; }
  D.modelTags = t;
  try { if (!await persist('modelTags')) return; } catch (e) { return toast('Could not save: ' + e.message, 'bad'); }
  drawModelLists(); if ($('#netDlg').open) renderNet(); if ($('#settings').classList.contains('on')) renderModels();
  return true;
}
const KINDS = { ckpt: 'Checkpoint', lora: 'LoRA', vae: 'VAE', te: 'Text encoder' };
// Files the header doesn't tell about (and you haven't sorted): ask once per start, with a type picker for each.
let asked = false;
function askSorting() {
  const todo = Object.values(lists.cats).filter(c => !c.arch && !D.modelTags?.[c.rel.toLowerCase()]);
  if (asked || !todo.length || $('dialog[open]')) return;
  asked = true;
  $('#sortList').innerHTML = todo.map(c => `<div class="sortrow"><span><b>${esc(fileName(c.rel))}</b><span class="hint">${esc(KINDS[c.kind])} · ${esc(c.rel.replace(/\/[^/]*$/, ''))}</span></span>${catSelect({ ...c, auto: '', tag: '' }, 'sortpick', true)}</div>`).join('');
  $('#sortDlg').showModal();
}
$('#sortSave').onclick = async () => {
  const pairs = $$('#sortList .sortpick').filter(s => s.value).map(s => [s.dataset.rel, s.value]);
  if (pairs.length && !await setTags(pairs)) return;
  $('#sortDlg').close(); if (pairs.length) toast(`Sorted ${plural(pairs.length, 'file')}`);
};
// Settings > Models: every file with its type, to fix one later
let modelsFilter = 'all';
const fmtBytes = n => n >= 2 ** 30 ? `${(n / 2 ** 30).toFixed(n >= 10 * 2 ** 30 ? 0 : 1)} GB` : n >= 2 ** 20 ? `${Math.round(n / 2 ** 20)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
const MODEL_SORTS = { name: 'By name', size: 'Biggest first', unused: 'Longest unused first' };
function renderModels() {
  const q = $('#sModelSearch').value.toLowerCase(), all = Object.keys(lists.cats).map(modelCat);
  const todo = all.filter(c => !c.arch).length;
  $$('#sModelsSeg button').forEach(b => b.classList.toggle('on', b.dataset.v === modelsFilter));
  $('#sModelsTodo').textContent = `Needs sorting (${todo})`;
  const shown = all.filter(c => (modelsFilter === 'all' || (modelsFilter === 'todo' ? !c.arch : c.kind === modelsFilter)) && (!q || `${c.rel} ${archLabel(c.arch)} ${c.sub}`.toLowerCase().includes(q)));
  const sized = all.some(c => c.size !== undefined), sort = sized ? store.get('modelSort', 'name') : 'name'; // an older server sends no sizes
  $('#sModelSort').hidden = !sized; $('#sModelSort').value = sort;
  $('#sModelUseNote').hidden = !sized || !lists.useSince;
  if (lists.useSince) $('#sModelUseNote').textContent = `Last used counts pictures and clips made with Studio since ${new Date(lists.useSince).toLocaleDateString(undefined, { dateStyle: 'medium' })}. Pictures made on Forge's own page or in incognito are not counted, so "no use on record" does not always mean never used.`;
  const total = list => sized ? fmtBytes(list.reduce((s, c) => s + (c.size || 0), 0)) : '';
  const order = sort === 'size' ? (a, b) => b.size - a.size : (a, b) => (a.used || 0) - (b.used || 0) || b.size - a.size; // unused: no record first, biggest first among them
  const groups = sort === 'name' // [heading, what's beside it, files]
    ? catGroups(shown.map(c => ({ value: c.rel, label: fileName(c.rel), cat: c }))).map(([h, items]) => { const list = items.map(it => it.cat); return [h, sized ? `${list.length} · ${total(list)}` : list.length, list]; })
    : [[MODEL_SORTS[sort], `${plural(shown.length, 'file')} · ${total(shown)}`, [...shown].sort(order)]];
  const facts = c => [KINDS[c.kind], sized && fmtBytes(c.size || 0), sized && (c.used ? `used ${ago(c.used)}` : 'no use on record'), c.tag ? 'set by you' : c.how && `found by its ${c.how === 'keys' ? 'contents' : c.how}`].filter(Boolean).join(' · ');
  $('#sModelList').innerHTML = shown.length ? groups.map(([h, sum, list]) => `<h3>${esc(h)} <span class="hint">${sum}</span></h3>` +
    list.map(c => `<div class="sortrow"><span><b>${esc(fileName(c.rel))}</b><span class="hint">${esc(facts(c))}</span></span>${catSelect(c, 'modelpick')}<button type="button" class="mini" data-rename="${esc(c.rel)}" title="Rename ${esc(fileName(c.rel))}">Rename</button><button type="button" class="mini danger" data-delete="${esc(c.rel)}" title="Delete ${esc(fileName(c.rel))} (Recycle Bin)">Delete</button></div>`).join('')).join('')
    : `<p class="hint">${catsKnown() ? 'Nothing matches that.' : 'The list loads once Forge is connected.'}</p>`;
}
// Settings opened: read the files again, so "used" is as of now
function freshModels() {
  Promise.all([api('/studio/models'), api('/studio/model-use').catch(() => ({}))]).then(([cats, use]) => { lists.cats = cats; lists.useSince = use.since; renderModels(); }, () => {});
}
$('#sModelSort').onchange = e => { store.set('modelSort', e.target.value); renderModels(); };
$('#sModelSearch').oninput = renderModels;
$('#sModelsSeg').onclick = e => { const b = e.target.closest('[data-v]'); if (b) { modelsFilter = b.dataset.v; renderModels(); } };
$('#sModelList').onchange = e => { const s = e.target.closest('.modelpick'); if (s) setTags([[s.dataset.rel, s.value]]).then(ok => ok && toast(`${fileName(s.dataset.rel)}: ${s.value === 'skip' ? 'left unsorted' : s.value ? archLabel(s.value) : 'automatic'}`)); };
$('#sOpenDirs').onclick = e => { const b = e.target.closest('[data-folder]'); if (b) api('/studio/open-folder', { method: 'POST', body: { key: b.dataset.folder } }).catch(x => toast(x.message, 'bad')); }; // Explorer, on the server's own path for that name
$('#sModelList').onclick = e => { const b = e.target.closest('[data-rename], [data-delete]'); if (b?.dataset.rename) renameFile(b.dataset.rename); else if (b?.dataset.delete) deleteFile(b.dataset.delete); };
// After a rename: the page's own copies follow the same way the server's did (rename.mjs), so a change made while the request ran,
// still waiting in the save queue, is kept and then saved on top. A collection another tab also saved meanwhile (its revision moved
// by more than the rename's one step): the server's copy, as after any 409. Your own model types: always the server's (setTags
// waits while a rename runs).
let renamingFile = false;
function takeRenamed(r) {
  for (const k of r.changed) {
    D[k] = k !== 'modelTags' && r.data.rev[k] === (D.rev?.[k] || 0) + 1 ? window.Rename.renameIn(D[k], r) : r.data[k];
    D.rev = { ...D.rev, [k]: r.data.rev[k] };
  }
  renderPresets(); renderPrompts(); window.Cards?.render(); window.Poses?.refresh?.(); drawModelLists();
}
// Rename (server.mjs renameModel): the file and its sidecars; presets, saved prompts, cards, poses and Forge's settings follow
// on the server, the form and Video's stored copy of it here. Past pictures and recent prompts keep the old name.
async function renameFile(rel) {
  if (incog) return toast('Renaming files is off while incognito', 'bad');
  if (running || queue.length) return toast('Wait until the queue is empty, then rename', 'bad');
  if (!forgeUp) return toast('Forge is not connected: start it, then rename', 'bad');
  const c = Object.values(lists.cats).find(x => x.rel === rel); if (!c) return;
  const base = fileName(rel), ext = /\.[^.]+$/.exec(base)?.[0] || '', mods = c.kind === 'vae' || c.kind === 'te';
  const msg = `New name for ${base} (${ext} stays). Presets, saved prompts and character cards follow; past pictures keep the old name.` +
    (mods ? ' Forge restarts after this.' : '') + (/wan|umt5|lightx2v|lightning/i.test(base) ? ' Video mode finds Wan files by their names: keep the words it looks for (wan2.2, i2v, high_noise, lightx2v, umt5…).' : '');
  let name = base.slice(0, base.length - ext.length), why = '', r;
  for (;;) { // a bad name: the box again, with what was typed and why
    if ((name = await ask(why ? `${why}.\n\n${msg}` : msg, { title: 'Rename file', input: true, value: name, ok: 'Rename', max: 150 })) === null) return;
    renamingFile = true;
    try { r = await inOrder(() => api('/studio/rename-model', { method: 'POST', body: { rel, name } })); break; }
    catch (e) { if (e.status !== 400) return toast(e.message, 'bad'); why = e.message; }
    finally { renamingFile = false; }
  }
  takeRenamed(r);
  const f = window.Rename.renameIn(readForm(), r);
  try { const im = JSON.parse(store.get('imageForm')); if (im) store.set('imageForm', JSON.stringify(window.Rename.renameIn(im, r))); } catch {}
  if (r.kind === 'vae' || r.kind === 'te') { // Forge reads that list again only as it starts: until then the page's own copy
    lists.cats = await api('/studio/models').catch(() => lists.cats);
    lists.modules = lists.modules.map(m => m.model_name === r.was ? { model_name: r.now, filename: r.file } : m);
    drawModelLists(f);
  }
  writeForm(f); window.Undo?.reset();
  if (r.kind === 'ckpt' || r.kind === 'lora') await loadLists().catch(() => renderModels()); else { watchForge(); renderModels(); }
  toast(`Renamed to ${fileName(r.rel)}${r.moved > 1 ? ` (and ${plural(r.moved - 1, 'file')} beside it)` : ''}`);
  if (r.warn) toast(r.warn, 'bad');
}
// Delete (server.mjs deleteModel): the file and its sidecars go to the Recycle Bin; presets and cards that name it show it as missing
async function deleteFile(rel) {
  if (running || queue.length) return toast('Wait until the queue is empty, then delete', 'bad');
  const c = Object.values(lists.cats).find(x => x.rel === rel); if (!c) return;
  const base = fileName(rel), f = readForm(), mods = c.kind === 'vae' || c.kind === 'te';
  const stem = base.replace(/\.[^.]+$/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const inUse = c.kind === 'lora' ? new RegExp(`<lora:${stem}:`, 'i').test(f.prompt || '') : c.kind === 'ckpt' && !!f.checkpoint && fileName(f.checkpoint) === base;
  const msg = `Delete ${base}?\n\nIt goes to the Recycle Bin with its preview and info files (a file too big for the Recycle Bin's limit is deleted for good by Windows). Presets, saved prompts and character cards that use it will show it as missing.` +
    (inUse ? `\n\nIt is ${c.kind === 'lora' ? 'in your prompt' : 'the checkpoint picked in Create'} right now.` : '') + (mods ? '\n\nForge restarts after this.' : '');
  if (!await ask(msg, { title: 'Delete file', danger: true })) return;
  renamingFile = true; let r;
  try { r = await inOrder(() => api('/studio/delete-model', { method: 'POST', body: { rel } })); } catch (e) { return toast(e.message, 'bad'); } finally { renamingFile = false; }
  D.modelTags = r.data.modelTags; D.rev = { ...D.rev, modelTags: r.data.rev.modelTags }; // its type tag went with it: the server's copy, as after a rename
  if (r.kind === 'ckpt' || r.kind === 'lora') await loadLists().catch(() => {}); else watchForge();
  lists.cats = await api('/studio/models').catch(() => lists.cats); renderModels(); // also with Forge off, when loadLists can't
  toast(`${base} is in the Recycle Bin${r.moved > 1 ? ` (and ${plural(r.moved - 1, 'file')} beside it)` : ''}`);
  if (r.warn) toast(r.warn, 'bad');
}
$('#sModelScan').onclick = () => loadLists(true).then(() => toast('Model folders read again'), e => fail(e));
// ---------- model types: Forge's own per-type presets, shared with Forge's UI ----------
// Forge keeps <type>_t2i_step/_cfg/_dcfg/_width/…, forge_checkpoint_<type> and forge_additional_modules_<type> in its settings.
// Hires on/off, upscaler, scale and denoise have no Forge setting, so Studio keeps those in D.typeExtras.
// Settings you saved for the type (Save as defaults) win; a type you never saved gets Studio's recommended ones (explain.js RECOMMENDED).
function typeDefaults(a) {
  const o = forgeOpts, g = k => o[`${a}_t2i_${k}`], rec = window.recommendFor?.(a, o[`forge_checkpoint_${a}`]), f = { arch: a, ...rec };
  if (o[`forge_checkpoint_${a}`]) f.checkpoint = o[`forge_checkpoint_${a}`];
  f.modules = (o[`forge_additional_modules_${a}`] || []).map(p => p.split(/[\\/]/).pop());
  if (rec && 'forge_preset_models' in o && !g('saved')) return { ...f, ...(D.typeExtras?.[a] || {}) };
  if (g('sampler')) f.sampler = g('sampler');
  if (g('scheduler')) f.scheduler = g('scheduler');
  if (g('step') > 0) f.steps = g('step');
  if (g('hr_step') > 0) f.hrSteps = g('hr_step');
  if (g('cfg') > 0) f.cfg = g('cfg');
  if (g('hr_cfg') > 0) f.hrCfg = g('hr_cfg');
  if (g('dcfg') !== undefined) f.shift = g('dcfg');
  if (g('width') > 0 && g('height') > 0) Object.assign(f, { width: g('width'), height: g('height') });
  return { ...f, ...(D.typeExtras?.[a] || {}) };
}
$('#arch').onchange = e => {
  const a = e.target.value; if (!a) return drawModelLists(); // Custom: every checkpoint, grouped
  window.Undo?.mark(`Loaded the ${archLabel(a)} defaults`);
  writeForm(typeDefaults(a)); selPreset = null; renderPresets();
  const back = window.CkptMem?.restore(readForm().checkpoint, { marked: true, quiet: true }); // the type's own checkpoint gets its remembered settings: one toast
  toast(`${archLabel(a)} defaults loaded${back ? `, and your settings for that checkpoint are back: ${back}` : ''}`);
};
async function saveTypeDefaults() {
  const f = readForm(), a = f.arch;
  if (busy) return toast('Wait until the generation has finished'); // Forge would also save the running job's temporary settings
  if (!a) return toast('Pick a model type first');
  if (!await ask(`Save the current model, VAE/encoder, sampler, steps, CFG, shift, size and hires settings as the ${archLabel(a)} defaults?\n\nThis also updates the ${archLabel(a)} preset in Forge's own UI.`, { ok: 'Save' })) return;
  const paths = f.modules.map(n => lists.modules.find(m => m.model_name === n)?.filename).filter(Boolean);
  const o = {
    [`forge_checkpoint_${a}`]: f.checkpoint, [`forge_additional_modules_${a}`]: paths,
    [`${a}_t2i_sampler`]: f.sampler, [`${a}_t2i_scheduler`]: f.scheduler,
    [`${a}_t2i_step`]: f.steps, [`${a}_t2i_hr_step`]: f.hrSteps, [`${a}_t2i_cfg`]: f.cfg, [`${a}_t2i_hr_cfg`]: f.hrCfg,
    [`${a}_t2i_width`]: f.width, [`${a}_t2i_height`]: f.height,
  };
  if (`${a}_t2i_dcfg` in forgeOpts) Object.assign(o, { [`${a}_t2i_dcfg`]: f.shift, [`${a}_t2i_hr_dcfg`]: f.shift });
  try {
    if ('forge_preset_models' in forgeOpts) await api('/studio/type-presets', { method: 'POST', body: { arch: a, values: o } });
    else await api('/sdapi/v1/options', { method: 'POST', body: o });
    Object.assign(forgeOpts, o);
    D.typeExtras = { ...D.typeExtras, [a]: { hr: f.hr, hrUpscaler: f.hrUpscaler, hrScale: f.hrScale, hrDenoise: f.hrDenoise } };
    if (await persist('typeExtras')) toast(`Saved as ${archLabel(a)} defaults`);
  } catch (e) { fail(e, 'Could not save'); }
}
$('#archSave').onclick = saveTypeDefaults;
// Recommended settings: Studio's own values for the model type (explain.js RECOMMENDED), not the defaults you saved
function recommended() {
  const f = readForm(), a = f.arch || modelCat(lists.models.find(m => m.title.replace(/ \[[0-9a-f]+\]$/, '') === f.checkpoint)?.filename).arch;
  if (!a) return toast('Pick a model type first');
  const p = window.recommendFor?.(a, f.checkpoint); if (!p) return toast(`No recommended settings for ${archLabel(a)}`);
  window.Undo?.mark(`Recommended settings for ${archLabel(a)}`); writeForm(p);
  toast(`Recommended for ${archLabel(a)}: ${p.sampler}, ${p.scheduler}, ${p.steps} steps, CFG ${p.cfg}${p.shift !== undefined ? `, ${a === 'flux' ? 'distilled CFG' : 'shift'} ${p.shift}` : ''}, ${p.width}×${p.height}`);
}
$('#recBtn').onclick = recommended;

// ---------- Forge on / off: Studio's server says whether Forge's port is open (/studio/forge) ----------
// state: on, off, starting (the port is open, the API does not answer yet) or studio (Studio's own program is gone).
// forgeInfo: what Studio's server says about the Forge it starts (forge-proc.mjs): state off, starting, ready, stopping,
// crashed (exit), external (not started by Studio), needs-setup; managed, mode ('api' | 'page'), args, user, extra, hidden, url.
let forgeUp = false, forgeState = '', watching = false, forgeInfo = {}, bannerFor = '', bannerHid = ''; // bannerFor: the server state the banner shows
const STYLES_EMPTY = $('#styles').dataset.empty;
const FORGE_TEXT = { ready: 'Forge is running', starting: 'Forge is starting…', stopping: 'Forge is stopping…', off: 'Forge is off', crashed: 'Forge stopped by itself',
  external: 'Forge is running (started outside Studio)', 'needs-setup': 'Forge is not installed yet' };
const SETUP_TEXT = 'Start Forge once with its own webui-user.bat (in Forge’s folder) so it can install itself, close it, then press Start here.';
function bannerText(why) { // [text, (unused), Show log button]: starting Forge is the header's power button
  if (why === 'studio') return ['Studio’s own program is not running. Start Forge Studio again (the desktop shortcut); this page reconnects by itself.'];
  const i = forgeInfo, code = i.exit !== null && i.exit !== undefined ? ` (exit code ${i.exit})` : '';
  return {
    starting: ['Forge is starting, about half a minute… The first picture after a start takes longer: the model loads then.'],
    stopping: ['Forge is stopping…'],
    crashed: i.why === 'settings' ? ['Forge was updated and its settings files are from the older version, so it stopped. Fix and start sets those two files aside (kept as backups in Forge’s folder) and starts Forge, which makes fresh ones. Your models, pictures and extensions stay as they are; Forge’s own settings go back to their defaults.', true, true]
      : [`Forge stopped by itself${code}. Its log may say why.`, true, true],
    off: ['Forge is off.', true],
    'needs-setup': [SETUP_TEXT, true],
    external: ['Forge is starting (it was started outside Studio)… Studio connects by itself.'],
  }[i.state] || ['Waiting for Forge… Studio connects by itself.'];
}
function setForge(up, why = 'off') {
  const was = forgeUp; forgeUp = up; $('#hdrRefresh').disabled = !up; forgeState = up ? 'on' : why;
  document.documentElement.dataset.forge = up ? 'on' : 'off';
  const el = $('#forgeStatus');
  el.className = 'status ' + (up ? 'ok' : 'bad');
  el.textContent = { on: 'Forge connected', starting: 'Forge is starting…', studio: 'Studio is not running' }[forgeState] || FORGE_TEXT[forgeInfo.state] || 'Waiting for Forge';
  el.title = el.textContent + ': press to start, stop or restart it, or refresh its models'; $('#forgePopState').textContent = el.textContent;
  const [text, start, log] = bannerText(why); bannerFor = forgeInfo.state;
  $('#forgeBanner').hidden = up || bannerHid === text || forgeInfo.state === 'off'; $('#forgeBannerText').textContent = text; $('#bannerLog').hidden = !log; $('#bannerFix').hidden = up || forgeInfo.state !== 'crashed' || forgeInfo.why !== 'settings'; // ✕ hides it until Forge's state says something new; "off" is the pill's job
  $('#styles').dataset.empty = listed ? STYLES_EMPTY : 'Waiting for Forge…';
  syncDock(); window.PromptTools?.drawChips(); // LoRA chips mark "not installed" only while Forge's list is there
  if (typeof loadExtState === 'function') loadExtState(); // extensions.js: what a panel's extension still needs changes with Forge's state
  if (up && !was) pump(); // jobs that waited for Forge start now
  if ($('#welcomeDlg').open) { drawWelcome(); if (up && !was) drawForgeDir('w'); } // the guide waits for Forge where it needs it
}
// Every 2.5 s while off, 6 s while on; not while a job runs (its own errors tell). Hidden tab: every 10 s, only while jobs wait.
// One message per change.
async function watchForge() {
  clearTimeout(watchForge.t);
  if (!watching && !running && (!document.hidden || queue.length)) {
    watching = true;
    try {
      const info = await api('/studio/forge'), { up, boot } = info, moved = info.state !== bannerFor;
      forgeInfo = info; drawPower(); if ($('#settings').classList.contains('on')) drawForgeRun();
      if (boot !== D.boot) takeData(await api('/studio/data')); // Studio restarted: incognito ended, settings may differ
      if (info.scan && info.scan.at !== scanSeen) await tookScan(info.scan); // the save folder's own pictures joined the gallery
      if (!up) { if (forgeState !== 'off' || moved) setForge(false); }
      else if (!forgeUp) {
        if (forgeState !== 'starting') setForge(false, 'starting');
        try { await loadLists(); setForge(true); } catch (e) { $('#forgeStatus').title = explain(e).title; }
      } else if (moved) setForge(true); // connected while Forge still said "starting", now "ready": the extension panels go by that
    } catch { if (forgeState !== 'studio') setForge(false, 'studio'); drawPower(); }
    watching = false;
  }
  watchForge.t = setTimeout(watchForge, document.hidden ? 10000 : forgeUp ? 6000 : 2500);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) { watchForge(); watchGpu(); } });
// The graphics card meter beside the Forge pill (server.mjs /studio/gpu): its own 3 s timer, only while this tab is on screen, during a job too.
// No NVIDIA program: the server says { none: true } once and the meter stays away for good. Nothing is stored.
let gpuOff = false, gpuGBNow = null, gpuHigh = 0;
window.gpuGB = () => gpuGBNow;
// ponytail: the highest reading since the last picture, idle time included; sample only while a job runs if that misleads
window.gpuPeak = () => { const v = gpuHigh; gpuHigh = 0; return v; }; // explain.js: Why was it slow? // the LoRA trainer and the prompt helper grey out what the card can't run
const gpuKnown = gb => { if (gb !== gpuGBNow) { gpuGBNow = gb; document.dispatchEvent(new Event('gpu')); } };
async function watchGpu() {
  clearTimeout(watchGpu.t);
  if (gpuOff || watchGpu.busy) return; // one read at a time; the one running sets the next timer
  watchGpu.busy = true;
  const el = $('#gpuMeter'), line = $('#gpuLine');
  try {
    if (!document.hidden) {
      const r = await api('/studio/gpu'), g = r.gpu;
      if (r.none) { gpuOff = true; el.hidden = line.hidden = true; gpuKnown(0); return; }
      if (g) gpuKnown(Math.round(g.total / 1024));
      el.hidden = line.hidden = !g;
      if (g) {
        gpuHigh = Math.max(gpuHigh, g.used / g.total);
        const used = (g.used / 1024).toFixed(1), total = Math.round(g.total / 1024);
        el.textContent = `${used} / ${total} GB · ${g.temp} °C`; el.classList.toggle('hot', g.used / g.total > .92);
        line.textContent = el.title = `Graphics card: ${used} of ${total} GB memory in use, ${g.temp} °C, ${g.load}% busy`;
      }
    }
  } catch { el.hidden = line.hidden = true; } // Studio's own program is not answering: the Forge pill says so
  finally { watchGpu.busy = false; }
  watchGpu.t = setTimeout(watchGpu, 3000);
}
(window.COMMANDS ||= []).push({ name: 'Graphics card: memory in use', hint: 'Shows the meter’s numbers', keys: 'gpu vram temperature', run: () => toast($('#gpuLine').textContent || 'No NVIDIA graphics card was found') }); // Ctrl+K

// ---------- which pages are open (server.mjs /studio/page): started by the desktop shortcut, closing the last one ends Studio ----------
// hello when loaded or visible again, ping every 20 s while visible, sleep when hidden (a hidden tab keeps counting), bye when it goes.
const PAGE_ID = crypto.randomUUID();
const sayPage = (state, more) => { try { navigator.sendBeacon('/studio/page', JSON.stringify({ id: PAGE_ID, state, ...more })); } catch {} }; // a beacon still goes out while the tab closes
document.addEventListener('visibilitychange', () => sayPage(document.hidden ? 'sleep' : 'hello'));
// The open line (server.mjs /studio/alive): closing the window or the whole browser closes it at once, even when no bye gets out. The browser
// opens it again by itself after most breaks, but not after it cut the page's requests off (readyState 2, see askFor): then the page does.
let alive = null; const keepAlive = () => { try { if (!alive || alive.readyState === 2) { alive = new EventSource('/studio/alive?id=' + PAGE_ID); alive.onerror = () => { if (alive.readyState === 2) setTimeout(keepAlive, 1000); }; } } catch {} };
let askedAt = 0; // when the browser asked about leaving with unsaved pictures (beforeunload): only those are deleted when Studio closes (server.mjs clearUnsaved)
addEventListener('pagehide', () => { sayPage('bye', askedAt && { ago: Date.now() - askedAt }); alive?.close(); });
addEventListener('pageshow', e => { if (e.persisted) { sayPage('hello'); keepAlive(); } }); // back from the browser's page cache
keepAlive();
setInterval(() => { if (!document.hidden) sayPage('ping'); }, 20e3);
sayPage(document.hidden ? 'sleep' : 'hello');

// ---------- Settings → Forge: start, stop, restart, how Forge and Studio start and end, Forge's log ----------
const since = t => { const s = Math.round((Date.now() - t) / 1000); return s < 60 ? 'just now' : s < 3600 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`; };
let forgeBusy = false;
// Header: one button that starts Forge, or stops the Forge Studio started. A Forge started outside Studio is never stopped from here.
function drawPower() {
  const b = $('#forgePower'), st = forgeInfo.state, stop = !!forgeInfo.managed && ['ready', 'starting'].includes(st);
  const [label, tip, off] = forgeState === 'studio' ? ['Start Forge', 'Studio’s own program is not running', true]
    : st === 'stopping' ? ['Stopping…', 'Forge is stopping', true]
    : st === 'external' ? ['Forge on', 'Forge was started outside Studio, so Studio will not stop it. Close its own window to stop it.', true]
    : stop ? [st === 'starting' ? 'Starting… · Stop' : 'Stop Forge', 'Stop Forge (frees the graphics card)', false]
    : ['Start Forge', 'Start Forge in the background', false];
  b.querySelector('span').textContent = label; b.title = tip; b.setAttribute('aria-label', label);
  b.disabled = off || forgeBusy || !st; $('#hdrRestart').disabled = !(stop && st === 'ready') || forgeBusy;  b.classList.toggle('on', stop); b.dataset.act = stop ? 'stop' : 'start';
  $('#sRestart').hidden = !forgeInfo.restartable;
  b.hidden = $('#hdrRestart').hidden = st === 'external'; // nothing to press: Settings → Forge says why
}
$('#hdrRestart').onclick = () => $('#sForgeRestart').onclick();
$('#forgePower').onclick = e => (e.currentTarget.dataset.act === 'stop' ? $('#sForgeStop').onclick() : forgeStart());
function drawForgeRun() {
  drawPower();
  const i = forgeInfo, st = i.state, ext = st === 'external';
  $('#sForgeRun').textContent = (st === 'ready' && !forgeUp ? 'Forge is running, waiting for its answer' : FORGE_TEXT[st] || 'Forge') + (i.since ? ` · ${since(i.since)}` : '');
  $('#sForgeWhy').textContent = st === 'crashed' ? `It ended${i.exit !== null && i.exit !== undefined ? ` with exit code ${i.exit}` : ''}. The messages below may say why.`
    : st === 'needs-setup' ? SETUP_TEXT : ext ? 'Studio did not start this Forge, so it will not stop it.' : i.managed ? `Started by Studio${i.mode === 'page' ? ', with its own page' : ''}.` : '';
  const can = !forgeBusy && i.managed && st !== 'stopping';
  $('#sForgeStart').disabled = forgeBusy || i.managed || ext || ['starting', 'stopping'].includes(st);
  $('#sForgeRestart').disabled = $('#sForgeStop').disabled = !can;
  $('#sForgeRestart').title = $('#sForgeStop').title = ext ? 'Studio did not start this Forge, so it will not stop it' : '';
  $('#sForgePage').hidden = !(forgeUp && i.managed && i.mode === 'page');
  $('#sForgeAuto').checked = D.settings.forgeAutoStart !== false; $('#sForgeWebui').checked = !!D.settings.forgeWebui;
  $('#sAutoFix').checked = store.get('autoFix', '1') === '1';
  $$('#sOnClose button').forEach(b => b.classList.toggle('on', b.dataset.v === (D.settings.onClose || 'stop')));
  $$('#sOpenAs button').forEach(b => b.classList.toggle('on', b.dataset.v === (D.settings.openAs || 'tab')));
  if (document.activeElement !== $('#sForgeExtra')) $('#sForgeExtra').value = i.extra || '';
  $('#sForgeArgs').textContent = i.args ? `${i.managed ? 'Forge was started with' : 'Forge is started with'}: ${i.args}` + (i.user ? `  (your own from webui-user.bat: ${i.user})` : '') : '';
  $('#sQuit').hidden = !i.hidden;
}
async function pollForgeLog() {
  clearTimeout(pollForgeLog.t);
  if (!$('#settings').classList.contains('on')) return;
  if (!document.hidden) try {
    const { log } = await api('/studio/forge/log?lines=200'), box = $('#sForgeLog'), vis = box.clientHeight > 0; // hidden on another tab or folded: measures 0
    const end = !vis || !pollForgeLog.vis || box.scrollHeight - box.scrollTop - box.clientHeight < 30; // just shown again: follow the end
    if (box.textContent !== log) box.textContent = log || 'No messages yet: Forge has not been started by Studio.';
    if (vis && end) box.scrollTop = box.scrollHeight;
    pollForgeLog.vis = vis;
  } catch {}
  pollForgeLog.t = setTimeout(pollForgeLog, 2000);
}
async function forgeOp(op, value, force) { // start, stop, restart, args, reveal-log. 'busy': the server says a picture is being made
  forgeBusy = true; drawForgeRun();
  try { forgeInfo = { ...forgeInfo, ...await api('/studio/forge', { method: 'POST', body: { op, value, force } }) }; return true; }
  catch (e) { if (e.body?.busy) return 'busy'; toast(e.message, 'bad'); return false; }
  finally { forgeBusy = false; drawForgeRun(); watchForge(); }
}
async function forgeStart() { if (await forgeOp('start')) toast(forgeInfo.state === 'external' ? 'A Forge is already running: Studio uses that one' : forgeInfo.state === 'needs-setup' ? SETUP_TEXT : 'Starting Forge…'); }
const LOSE = ' Unsaved pictures are deleted, as when Studio closes.';
const busyAsk = (what, more = '') => ask(`A picture is being made. ${what} Forge now? The picture is lost.${more}`, { title: `${what} Forge?`, ok: what, danger: true });
const trainAsk = (what, more = '') => ask(`A LoRA is being trained. ${what} Studio now? The training stops and nothing is added to Forge.${more}`, { title: `${what} Studio?`, ok: what, danger: true });
// Stop, Restart, Quit while a picture is being made, in this tab or another (the server then answers 'busy'), or while a LoRA trains
// (Quit and Restart of Studio: 'training'): ask, then send force.
async function askFirst(what, go, more) {
  if (running && !await busyAsk(what, more)) return false;
  const r = await go(!!running);
  return r === 'busy' || r === 'training' ? await (r === 'training' ? trainAsk : busyAsk)(what, more) && await go(true) === true : r;
}
$('#sForgeStart').onclick = forgeStart;
$('#bannerClose').onclick = () => { bannerHid = $('#forgeBannerText').textContent; $('#forgeBanner').hidden = true; };
$('#sForgeStop').onclick = async () => { if (await askFirst('Stop', f => forgeOp('stop', undefined, f))) toast('Forge stopped'); };
$('#sForgeRestart').onclick = async () => { if (await askFirst('Restart', f => forgeOp('restart', undefined, f))) toast('Restarting Forge…'); };
$('#sForgePage').onclick = () => window.open(forgeInfo.url || 'http://127.0.0.1:7860', '_blank', 'noopener,noreferrer');
$('#sForgeReveal').onclick = () => forgeOp('reveal-log');
const showForgeCard = () => openSetting('#sForge');
$('#bannerLog').onclick = showForgeCard;
$('#bannerFix').onclick = async e => { e.target.disabled = true; try { forgeInfo = await api('/studio/forge', { method: 'POST', body: { op: 'reset-settings' } }); toast('Forge’s old settings files were set aside. Forge is starting…'); watchForge(); } catch (err) { toast(err.message, 'bad'); } finally { e.target.disabled = false; } };
const forgeMenu = () => menuAt($('#forgeStatus'), $('#forgePop'), true);
$('#forgeStatus').onclick = forgeMenu;
$('#forgeStatus').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); forgeMenu(); } };
$('#forgePop').addEventListener('toggle', e => $('#forgeStatus').setAttribute('aria-expanded', e.newState === 'open'));
$('#forgeSettingsBtn').onclick = () => { $('#forgePop').hidePopover(); showForgeCard(); };
$('#forgePop').addEventListener('click', e => { if (e.target.closest('#forgePower, #hdrRestart, #hdrRefresh, #sRestart')) $('#forgePop').hidePopover(); });
async function forgeSetting(key, value, done) {
  D.settings = { ...D.settings, [key]: value }; drawForgeRun();
  try { if (await persist('settings')) toast(done); } catch (e) { toast('Could not save: ' + e.message, 'bad'); }
}
$('#sForgeAuto').onchange = e => forgeSetting('forgeAutoStart', e.target.checked, e.target.checked ? 'Studio starts Forge when it opens' : 'Studio no longer starts Forge by itself');
$('#sAutoFix').onchange = e => store.set('autoFix', e.target.checked ? '1' : '0');
$('#sForgeWebui').onchange = e => forgeSetting('forgeWebui', e.target.checked, (e.target.checked ? 'Forge’s own page comes back' : 'Forge runs without its own page') + (forgeInfo.managed ? ' after a Restart' : ' from its next start'));
$('#sOnClose').onclick = e => { const b = e.target.closest('button'); if (b) forgeSetting('onClose', b.dataset.v, b.dataset.v === 'stop' ? 'Closing Studio stops Forge too' : 'Closing Studio keeps Studio and Forge running'); };
$('#sOpenAs').onclick = e => { const b = e.target.closest('button'); if (b) forgeSetting('openAs', b.dataset.v, b.dataset.v === 'app' ? 'Studio opens in its own window from next time' : 'Studio opens in a browser tab from next time'); };
const saveExtra = async () => { if (await forgeOp('args', $('#sForgeExtra').value)) toast('Saved: Forge gets them at its next Start or Restart'); };
$('#sForgeExtraSet').onclick = saveExtra;
$('#sForgeExtra').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); saveExtra(); } };
$('#sShortcut').onclick = async () => {
  try { const { path } = await api('/studio/shortcut', { method: 'POST' }); toast('Shortcut made: ' + path); } catch (e) { toast(e.message, 'bad'); }
};
// Restart Studio: the server ends with code 75 and its .bat starts it again (Forge too); this page reloads once the new one answers.
async function restartStudio(asked) {
  if (!running && !asked && !await ask('Restart Studio? Forge restarts with it.' + LOSE, { title: 'Restart Studio?', ok: 'Restart' })) return;
  const go = async force => { try { await api('/studio/restart', { method: 'POST', body: { force } }); } catch (e) { if (e.body?.busy) return e.body.training ? 'training' : 'busy'; toast(e.message, 'bad'); return false; } return true; };
  if (!await askFirst('Restart', go, LOSE)) return;
  toast('Restarting Studio…'); const was = D.boot;
  for (let i = 0; i < 120; i++) { await new Promise(r => setTimeout(r, 1000)); try { if ((await api('/studio/forge')).boot !== was) return location.reload(); } catch {} }
  toast('Studio did not come back. Start it again from the desktop shortcut.', 'bad');
}
$('#sRestart').onclick = () => restartStudio();
$('#sQuit').onclick = async () => {
  if (!running && !await ask('Quit Studio and the Forge it started?' + LOSE, { title: 'Quit Studio?', ok: 'Quit' })) return;
  const quit = async force => { try { await api('/studio/quit', { method: 'POST', body: { force } }); } catch (e) { if (e.body?.busy) return e.body.training ? 'training' : 'busy'; } return true; };
  if (await askFirst('Quit', quit, LOSE)) toast('Studio has ended. You can close this tab.');
};

// ---------- presets & prompt library, each with folders ----------
// One level of folders: an item's "folder" field, and D.folders[kind] lists the folder names in order. Open / closed is
// remembered per browser. Deleting a folder moves its items to the top level; it never deletes them.
const LIBS = {
  presets: { list: '#presetList', sel: () => selPreset, what: 'preset', tint: 'presets', render: () => renderPresets(),
    hint: p => `${archLabel(p.arch)} · ${p.width}×${p.height} · ${p.steps} steps` },
  prompts: { list: '#promptList', sel: () => selPrompt, what: 'prompt', tint: 'library', render: () => renderPrompts(), search: '#promptSearch',
    hint: p => p.prompt.slice(0, 80) },
};
let folded = { presets: [], prompts: [] };
try { folded = { ...folded, ...JSON.parse(store.get('folded') || '{}') }; } catch {}
const foldersOf = kind => D.folders?.[kind] || [];
// Preset thumbnails: the newest picture made with each preset (never a grid, sheet or incognito picture), found in the gallery list.
// Simplification: the full picture is the thumbnail, as in the gallery; small cached thumbnails if a long preset list ever feels slow.
function presetThumbs() { const m = new Map(); for (const h of D.history) if (h.preset && !h.grid && !h.sheet && !h.incog && !m.has(h.preset)) m.set(h.preset, h); return m; }
const thumbKey = m => [...m].map(([k, h]) => k + '\n' + stillUrl(h)).join('\n');
let thumbSig = ''; // what the preset list shows now: drawImages() redraws it only when a thumbnail changed
const pthumb = (name, h) => h ? `<img class="pthumb" loading="lazy" draggable="false" src="${stillUrl(h)}" alt="">` : `<span class="pthumb" style="--h:${hue(name)}" aria-hidden="true">${esc(initials(name))}</span>`;
function drawLib(kind) {
  const L = LIBS[kind], items = D[kind].map((p, i) => [p, i]), names = foldersOf(kind), q = L.search ? $(L.search).value.toLowerCase() : '';
  const thumbs = kind === 'presets' && presetThumbs(); if (thumbs) thumbSig = thumbKey(thumbs);
  const hit = ([p]) => !q || `${p.name} ${p.prompt || ''}`.toLowerCase().includes(q); // search looks inside folders too
  const row = ([p, i], folder) => `<li data-i="${i}" tabindex="0" draggable="true" class="${i === L.sel() ? 'on' : ''}${thumbs ? ' pt' : ''}"${folder ? ` data-in="${esc(folder)}"` : ''}>` +
    (thumbs ? pthumb(p.name, thumbs.get(p.name)) : '') + `<b>${esc(p.name)}</b><span class="hint">${esc(L.hint(p))}</span><button class="limenu" data-menu="${i}" title="Move to folder…" aria-label="Move “${esc(p.name)}” to a folder">${icon('dots')}</button></li>`;
  $(L.list).innerHTML = names.map(name => {
    const inside = items.filter(([p]) => p.folder === name), shown = inside.filter(hit), open = !!q || !folded[kind].includes(name);
    if (q && !shown.length) return '';
    return `<li class="folder" data-folder="${esc(name)}" tabindex="0" aria-expanded="${open}">${icon('folder')}<b>${esc(name)}</b><span class="hint">${inside.length}</span>` +
      `<button class="limenu" data-fmenu="${esc(name)}" title="Rename or delete this folder" aria-label="Folder “${esc(name)}”: rename or delete">${icon('dots')}</button></li>` +
      (open ? shown.map(x => row(x, name)).join('') : '');
  }).join('') + items.filter(([p]) => !names.includes(p.folder) && hit([p])).map(x => row(x)).join('');
}
function renderPresets() {
  drawLib('presets');
  $('#presetUpdate').disabled = $('#presetDelete').disabled = selPreset == null;
}
function renderPrompts() {
  drawLib('prompts');
  $('#promptList').dataset.empty = $('#promptSearch').value ? 'No saved prompt matches that.' : 'No saved prompts yet. Write one, then press + Save.';
  $('#promptUpdate').disabled = $('#promptDelete').disabled = selPrompt == null;
}
// A click in a list: an item's or a folder's ⋯ menu, a folder row (open / close), or an item (use it).
function libClick(kind, e, use) {
  const m = e.target.closest('.limenu'); if (m) return libMenu(kind, m);
  const fo = e.target.closest('li.folder');
  if (fo) { const n = fo.dataset.folder, f = folded[kind]; folded[kind] = f.includes(n) ? f.filter(x => x !== n) : [...f, n]; store.set('folded', JSON.stringify(folded)); return LIBS[kind].render(); }
  const li = e.target.closest('li[data-i]'); if (li) use(+li.dataset.i);
}
async function saveLib(kind, msg, keys = [kind]) {
  LIBS[kind].render();
  try { if (await persist(...keys) && msg) toast(msg); } catch (e) { toast('Could not save: ' + e.message, 'bad'); }
}
async function askFolder(kind, was = '') {
  const n = ((await ask(was ? `New name for the folder “${was}”:` : 'Name for the new folder:', { input: true, value: was, title: was ? 'Rename folder' : 'New folder' })) || '').trim().slice(0, 60);
  if (!n || n === was) return '';
  if (foldersOf(kind).some(x => x !== was && x.toLowerCase() === n.toLowerCase())) { toast(`There is already a folder called “${n}”`, 'bad'); return ''; }
  return n;
}
const openFolder = (kind, n) => { folded[kind] = folded[kind].filter(x => x !== n); store.set('folded', JSON.stringify(folded)); };
async function moveTo(kind, i, to, made) {
  if (made) D.folders = { ...D.folders, [kind]: [...foldersOf(kind), to] };
  const p = D[kind][i]; if (to) { p.folder = to; openFolder(kind, to); } else delete p.folder;
  await saveLib(kind, to ? `“${p.name}” moved to ${to}` : `“${p.name}” moved to the top level`, made ? [kind, 'folders'] : [kind]);
}
async function newFolder(kind) {
  const n = await askFolder(kind); if (!n) return;
  D.folders = { ...D.folders, [kind]: [...foldersOf(kind), n] };
  await saveLib(kind, `Folder “${n}” made. Drag ${LIBS[kind].what}s onto it, or use ⋯ → Move to folder.`, ['folders']);
}
async function renameFolder(kind, was) {
  const n = await askFolder(kind, was); if (!n) return;
  D.folders = { ...D.folders, [kind]: foldersOf(kind).map(x => x === was ? n : x) };
  for (const p of D[kind]) if (p.folder === was) p.folder = n;
  folded[kind] = folded[kind].map(x => x === was ? n : x); store.set('folded', JSON.stringify(folded));
  await saveLib(kind, `Folder renamed to “${n}”`, [kind, 'folders']);
}
async function deleteFolder(kind, name) {
  const n = D[kind].filter(p => p.folder === name).length, what = plural(n, LIBS[kind].what);
  if (!await ask(`Delete the folder “${name}”?${n ? `\n\nIts ${what} move to the top level. Nothing else is deleted.` : ''}`, { danger: true })) return;
  D.folders = { ...D.folders, [kind]: foldersOf(kind).filter(x => x !== name) };
  for (const p of D[kind]) if (p.folder === name) delete p.folder;
  await saveLib(kind, `Folder “${name}” deleted${n ? `; its ${what} are at the top level` : ''}`, [kind, 'folders']);
}
// The ⋯ menu (one popover for both lists): move an item, or rename / delete a folder. Works on touch, unlike dragging.
let menuFor = null;
function libMenu(kind, btn) {
  const pop = $('#libMenu'), names = foldersOf(kind);
  if (btn.dataset.menu !== undefined) {
    const i = +btn.dataset.menu, p = D[kind][i], cur = names.includes(p.folder) ? p.folder : '';
    menuFor = { kind, i };
    pop.innerHTML = `<h3>Move “${esc(p.name)}” to</h3>` + [['', 'Top level (no folder)'], ...names.map(n => [n, n])].map(([v, t]) =>
      `<button data-to="${esc(v)}"${v === cur ? ' class="on" aria-current="true"' : ''}>${icon(v ? 'folder' : 'list')}${esc(t)}</button>`).join('') + `<button data-new>${icon('plus')}New folder…</button>`;
  } else {
    menuFor = { kind, folder: btn.dataset.fmenu };
    pop.innerHTML = `<h3>Folder “${esc(btn.dataset.fmenu)}”</h3><button data-rename>Rename…</button><button data-del class="danger">Delete the folder (keeps its ${LIBS[kind].what}s)</button>`;
  }
  pop.dataset.tint = LIBS[kind].tint;
  try { pop.showPopover(); } catch {}
  placePop(pop, btn);
  pop.querySelector('button')?.focus();
}
// A popover next to its button, kept on screen: below it (above: over it), on the other side when there is no room; when neither
// side has room, on the roomier one, cut to fit and scrolling (short or zoomed windows). left: its left edge at the button's.
function placePop(pop, btn, above = false, left = false) {
  pop.style.maxHeight = pop.style.overflowY = '';
  const r = btn.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
  const down = innerHeight - 8 - r.bottom - 4, up = r.top - 4 - 8, pref = above ? up : down, other = above ? down : up;
  const onUp = above !== (h > pref && (h <= other || other > pref)), room = Math.max(0, onUp ? up : down);
  if (h > room) Object.assign(pop.style, { maxHeight: room + 'px', overflowY: 'auto' });
  pop.style.left = Math.max(8, Math.min(left ? r.left : r.right - w, innerWidth - w - 8)) + 'px';
  pop.style.top = (onUp ? r.top - 4 - Math.min(h, room) : r.bottom + 4) + 'px';
}
$('#libMenu').onclick = e => {
  const b = e.target.closest('button'); if (!b || !menuFor) return;
  const { kind, i, folder } = menuFor; $('#libMenu').hidePopover(); menuFor = null;
  if ('to' in b.dataset) return moveTo(kind, i, b.dataset.to);
  if ('new' in b.dataset) { const n = askFolder(kind); return n && moveTo(kind, i, n, true); }
  if ('rename' in b.dataset) return renameFolder(kind, folder);
  if ('del' in b.dataset) return deleteFolder(kind, folder);
};
// Drag an item onto a folder (or onto one of its items) to move it there; anywhere else in the list is the top level.
for (const kind of Object.keys(LIBS)) {
  const ul = $(LIBS[kind].list), MIME = `application/x-studio-${kind}`;
  const clear = () => [ul, ...ul.querySelectorAll('.dropon, .dragging')].forEach(x => x.classList.remove('dropon', 'dragging'));
  const dest = e => { const li = e.target.closest('li'); return li?.dataset.folder ?? li?.dataset.in ?? ''; };
  ul.addEventListener('dragstart', e => { const li = e.target.closest('li[data-i]'); if (!li) return; e.dataTransfer.setData(MIME, li.dataset.i); e.dataTransfer.effectAllowed = 'move'; li.classList.add('dragging'); });
  ul.addEventListener('dragend', clear);
  ul.addEventListener('dragover', e => {
    if (!e.dataTransfer.types.includes(MIME)) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'move';
    const to = dest(e), el = to ? ul.querySelector(`li.folder[data-folder="${CSS.escape(to)}"]`) : ul;
    if (!el.classList.contains('dropon')) { [ul, ...ul.querySelectorAll('.dropon')].forEach(x => x.classList.remove('dropon')); el.classList.add('dropon'); }
  });
  ul.addEventListener('dragleave', e => { if (!ul.contains(e.relatedTarget)) [ul, ...ul.querySelectorAll('.dropon')].forEach(x => x.classList.remove('dropon')); });
  ul.addEventListener('drop', e => {
    if (!e.dataTransfer.types.includes(MIME)) return;
    e.preventDefault(); clear();
    const i = +e.dataTransfer.getData(MIME), to = dest(e), p = D[kind][i];
    if (p && (foldersOf(kind).includes(p.folder) ? p.folder : '') !== to) moveTo(kind, i, to);
  });
}
$('#presetFolder').onclick = () => newFolder('presets');
$('#promptFolder').onclick = () => newFolder('prompts');
$('#presetList').onclick = e => libClick('presets', e, i => {
  // A preset without a checkpoint (the starter presets) keeps the model on screen, or takes Forge's own one for its model type.
  const p = D.presets[i], cur = readForm(), model = p.checkpoint ? {} : { checkpoint: cur.checkpoint, modules: cur.modules, ...(p.arch && typeDefaults(p.arch)) };
  selPreset = i; const f = noMode({ ...BASE, ...model, ...p });
  window.Undo?.mark(`Applied preset “${D.presets[i].name}”`);
  writeForm(mode === 'video' ? window.Video.stash(f) : f); renderPresets(); // Video keeps Wan; the preset's model comes back after
  if (drawerIs('lib')) setDrawer(''); // the toast confirms
  landed('#prompt', `Preset “${D.presets[i].name}” loaded${mode === 'video' ? '. Its model settings apply when you leave Video' : ''}`);
});
$('#presetNew').onclick = async () => {
  const name = (await ask('Name for the new preset:', { input: true, title: 'New preset', ok: 'Save', value: selPreset != null ? D.presets[selPreset].name + ' (copy)' : 'My preset' }))?.trim(); if (!name) return;
  const folder = selPreset != null ? D.presets[selPreset].folder : undefined; // a copy lands in the same folder
  D.presets.push({ name, arch: selPreset != null ? D.presets[selPreset].arch : '', ...noMode(readForm()), ...(folder && { folder }) }); selPreset = D.presets.length - 1;
  renderPresets(); if (await persist('presets')) toast(`Preset “${name}” saved`);
};
$('#presetUpdate').onclick = async () => {
  if (selPreset == null) return;
  const p = D.presets[selPreset];
  if (!await ask(`Overwrite “${p.name}” with the current settings and prompts?`, { ok: 'Overwrite' })) return;
  D.presets[selPreset] = { name: p.name, arch: p.arch, ...noMode(readForm()), ...(p.folder && { folder: p.folder }) }; renderPresets(); if (await persist('presets')) toast(`Preset “${p.name}” updated`);
};
$('#presetDelete').onclick = async () => {
  if (selPreset == null) return;
  if (!await ask(`Delete preset “${D.presets[selPreset].name}”?`, { danger: true })) return;
  D.presets.splice(selPreset, 1); selPreset = null; renderPresets(); await persist('presets');
};
$('#promptList').onclick = e => libClick('prompts', e, i => {
  selPrompt = i; const p = D.prompts[i];
  window.Undo?.mark(`Loaded prompt “${p.name}”`);
  writeForm({ prompt: p.prompt, negative: p.negative }); renderPrompts();
  if ($('#savedDlg').open) { $('#savedDlg').close(); landed('#prompt', `Prompt “${p.name}” loaded`); }
});
$('#savedBtn').onclick = () => { renderPrompts(); $('#savedDlg').showModal(); };
$('#promptNew').onclick = async () => {
  const name = (await ask('Name for this prompt:', { input: true, title: 'Save prompt', ok: 'Save' }))?.trim(); if (!name) return;
  const f = readForm(), folder = selPrompt != null ? D.prompts[selPrompt].folder : undefined;
  D.prompts.unshift({ name, prompt: f.prompt, negative: f.negative, ...(folder && { folder }) }); selPrompt = 0;
  renderPrompts(); if (await persist('prompts')) toast(`Prompt “${name}” saved`);
};
$('#promptUpdate').onclick = async () => {
  if (selPrompt == null) return;
  const p = D.prompts[selPrompt]; if (!await ask(`Overwrite “${p.name}” with the current prompt and negative?`, { ok: 'Overwrite' })) return;
  const f = readForm(); Object.assign(p, { prompt: f.prompt, negative: f.negative }); renderPrompts(); if (await persist('prompts')) toast(`Prompt “${p.name}” updated`);
};
$('#promptDelete').onclick = async () => {
  if (selPrompt == null) return;
  if (!await ask(`Delete “${D.prompts[selPrompt].name}”?`, { danger: true })) return;
  D.prompts.splice(selPrompt, 1); selPrompt = null; renderPrompts(); await persist('prompts');
};
$('#promptSearch').oninput = renderPrompts;

// ---------- small form helpers ----------
function insertAt(ta, text) { // at the cursor, or at the end if the box was never clicked
  const at = ta.selectionStart ?? ta.value.length;
  ta.value = ta.value.slice(0, at) + text + ta.value.slice(at); ta.selectionStart = ta.selectionEnd = at + text.length; remember(); syncUI();
}
$('#copyPrompt').onclick = () => copy($('#prompt').value, 'Prompt');
$('#swap').onclick = () => { const f = readForm(); writeForm({ width: f.height, height: f.width }); };
$('#seedRandom').onclick = () => writeForm({ seed: -1 });
$('#seedLast').onclick = () => writeForm({ seed: lastSeed });
$('#refresh').onclick = $('#hdrRefresh').onclick = () => loadLists(true).then(() => toast('Models, LoRAs and VAEs refreshed'), e => fail(e));
for (const ev of ['input', 'change']) document.addEventListener(ev, e => { if (e.target.closest('#create')) { remember(); syncUI(); } });

// ---------- sizes ----------
// Generation sizes: about 1 megapixel, multiples of 16, same shape as the platform's size (`shows` = what the platform uses).
// Upscale with hires fix to reach the platform's full size.
const SIZE_GROUPS = [
  ['General', [
    ['Portrait 2:3', 832, 1216], ['Landscape 3:2', 1216, 832], ['Square 1:1', 1024, 1024],
    ['Portrait 3:4', 896, 1152], ['Landscape 4:3', 1152, 896], ['Tall 9:16', 768, 1344], ['Wide 16:9', 1344, 768],
    ['Phone wallpaper', 768, 1344, '1080×1920+'], ['Desktop wallpaper', 1344, 768, '1920×1080+'], ['Ultrawide 21:9', 1536, 640, '3440×1440'],
  ]],
  ['Profile pictures (square)', [
    ['Discord', 1024, 1024, '128×128, upload ≥512'], ['Twitch', 1024, 1024, '256×256'], ['X / Twitter', 1024, 1024, '400×400'],
    ['Instagram', 1024, 1024, '320×320'], ['TikTok', 1024, 1024, '200×200'], ['YouTube', 1024, 1024, '800×800'],
    ['Bluesky', 1024, 1024, '1000×1000'], ['Reddit', 1024, 1024, '256×256'], ['Steam', 1024, 1024, '184×184'],
  ]],
  ['Banners & headers', [
    ['Discord profile banner', 1536, 544, '680×240'], ['Discord server banner', 1344, 768, '960×540'],
    ['Twitch profile banner', 1600, 640, '1200×480'], ['Twitch offline screen', 1344, 768, '1920×1080'],
    ['X / Twitter header', 1536, 512, '1500×500'], ['Bluesky banner', 1536, 512, '1500×500'],
    ['YouTube channel banner', 1344, 768, '2560×1440'], ['Facebook cover', 1536, 568, '851×315'],
    ['LinkedIn banner', 1792, 448, '1584×396'], ['Reddit banner', 1920, 384, '1920×384'],
  ]],
  ['Posts & stories', [
    ['Instagram post 4:5', 896, 1120, '1080×1350'], ['Instagram / TikTok story', 768, 1344, '1080×1920'],
    ['X / Bluesky post 16:9', 1344, 768, '1600×900'], ['YouTube thumbnail', 1344, 768, '1280×720'], ['Pinterest pin 2:3', 832, 1248, '1000×1500'],
  ]],
];
let sizeName = store.get('sizeName'); // the name last picked: several entries share one size (every profile picture is 1024×1024)
function sizeMatch(w, h) {
  const all = SIZE_GROUPS.flatMap(g => g[1]).filter(s => s[1] === w && s[2] === h);
  return all.find(s => s[0] === sizeName) || all[0];
}
const shape = (w, h) => `<span class="shape" style="--w:${w};--h:${h}"><i></i></span>`;
const NICE = [[1, 1], [2, 3], [3, 2], [3, 4], [4, 3], [4, 5], [5, 4], [9, 16], [16, 9], [21, 9], [2, 1], [1, 2], [5, 2], [3, 1], [4, 1], [5, 1]];
function ratio(w, h, name) { // "2:3" from the size's name, else the nearest familiar ratio within 3%, else a plain number
  const named = name?.match(/\d+:\d+/)?.[0]; if (named) return named;
  const r = w / h, n = NICE.find(([a, b]) => Math.abs(a / b - r) / r < .03);
  return n ? n.join(':') : r >= 1 ? `${+r.toFixed(2)}:1` : `1:${+(1 / r).toFixed(2)}`;
}
function renderSizes() {
  const words = $('#sizeSearch').value.toLowerCase().split(/\s+/).filter(Boolean), f = readForm(), cur = sizeMatch(f.width, f.height);
  $('#sizeList').innerHTML = SIZE_GROUPS.map(([g, items]) => {
    const hits = items.filter(([n, w, h, shows]) => { const hay = `${g} ${n} ${w}x${h} ${w}×${h} ${ratio(w, h, n)} ${shows || ''}`.toLowerCase(); return words.every(x => hay.includes(x)); });
    return !hits.length ? '' : `<h3>${esc(g)}</h3><div class="sizegrid">` + hits.map(s => { const [n, w, h, shows] = s; return (
      `<button class="sizeopt${s === cur ? ' on' : ''}" data-n="${esc(n)}" data-w="${w}" data-h="${h}">${shape(w, h)}<span><b>${esc(n)}</b><span class="hint">${w} × ${h}${shows ? ` · platform ${esc(shows)}` : ''}</span></span></button>`); }).join('') + '</div>';
  }).join('') || '<div class="empty"><b>No size matches that</b><span>Try “banner”, “discord” or “16:9”, or type your own width and height.</span></div>';
}
$('#sizeBtn').onclick = () => { $('#sizeSearch').value = ''; renderSizes(); $('#sizeDlg').showModal(); $('.sizeopt.on')?.scrollIntoView({ block: 'center' }); };
$('#sizeSearch').oninput = renderSizes;
$('#sizeSearch').onkeydown = e => { if (e.key === 'Enter') $('#sizeList .sizeopt')?.click(); };
$('#sizeList').onclick = e => {
  const b = e.target.closest('.sizeopt'); if (!b) return;
  sizeName = b.dataset.n; store.set('sizeName', sizeName); window.Undo?.mark(`Size: ${sizeName}`);
  writeForm({ width: +b.dataset.w, height: +b.dataset.h }); $('#sizeDlg').close();
};

// ---------- model browser: LoRAs and checkpoints with previews and trigger words ----------
// Preview images and the sidecar .json (Forge's "edit metadata" file: activation text, preferred weight, sd version…)
// come from server.mjs, which reads them from Forge's model folders.
let netTab = 'lora', netShown = [];
const netMeta = file => lists.net[String(file).replace(/\.[^.\\/]+$/, '').toLowerCase()] || {};
function trainingTags(meta) { // a LoRA's most frequent training tags, shown when it has no trigger words saved
  try {
    let fr = meta?.ss_tag_frequency; if (typeof fr === 'string') fr = JSON.parse(fr);
    const n = {}; for (const set of Object.values(fr || {})) for (const [t, c] of Object.entries(set)) n[t.trim()] = (n[t.trim()] || 0) + c;
    return Object.entries(n).sort((a, b) => b[1] - a[1]).slice(0, 6).map(x => x[0]);
  } catch { return []; }
}
function netItems() {
  const words = $('#netSearch').value.toLowerCase().split(/\s+/).filter(Boolean);
  const items = netTab === 'lora'
    ? lists.loras.map(l => { const m = netMeta(l.path), j = m.json || {}; return { name: l.name, preview: m.preview, pv: m.pv, version: j['sd version'], trig: j['activation text'] || '',
        neg: j['negative text'] || '', weight: +j['preferred weight'] || 0, desc: j.description || '', tags: j['activation text'] ? [] : trainingTags(l.metadata), cat: modelCat(l.path) }; })
    : lists.models.map(c => { const m = netMeta(c.filename), j = m.json || {}; return { name: c.model_name, value: c.title.replace(/ \[[0-9a-f]+\]$/, ''), preview: m.preview, pv: m.pv,
        version: j['sd version'], desc: j.description || '', vaeTe: j.vae_te, trig: '', tags: [], cat: modelCat(c.filename) }; });
  for (const it of items) it.upd = lists.upd?.[it.cat.rel?.toLowerCase()]; // CivitAI has a newer version (civitai.js updates)
  return items.filter(it => { const hay = [it.name, it.trig, it.desc, it.version, catHead(it.cat), ...it.tags].join(' ').toLowerCase(); return words.every(w => hay.includes(w)); });
}
const hue = s => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
const initials = s => (s.match(/[A-Za-z0-9]+/g) || ['?']).slice(0, 2).map(w => w[0].toUpperCase()).join('');
let netCat = 'all'; // the category chip: 'all', a model type, or '' (Needs sorting)
function renderNet() {
  const LP = window.LoraPick, isFav = it => netTab === 'lora' && !!LP?.pref(it).fav;
  const found = netItems().sort((a, b) => isFav(b) - isFav(a)), counts = {}, nNew = found.filter(it => it.upd).length, nFav = found.filter(isFav).length; // favorites first
  for (const it of found) counts[it.cat.arch] = (counts[it.cat.arch] || 0) + 1;
  if (netCat !== 'all' && !(netCat === 'new' ? nNew : netCat === 'fav' ? nFav : counts[netCat])) netCat = 'all';
  $$('#netTabs button').forEach(b => b.classList.toggle('on', b.dataset.t === netTab));
  $('#netWeight').parentElement.hidden = $('#netMakePv').hidden = $('#netWords').hidden = netTab !== 'lora';
  // chips: every type with files here, by name; Needs sorting last
  const types = Object.keys(counts).filter(Boolean).sort((a, b) => archLabel(a).localeCompare(archLabel(b)));
  $('#netCats').innerHTML = (!catsKnown() && !nFav) || !found.length ? '' : [['all', 'All', found.length], ...(nFav ? [['fav', 'Favorites', nFav]] : []), ...types.map(a => [a, archLabel(a), counts[a]]), ...(counts[''] ? [['', 'Needs sorting', counts['']]] : []), ...(nNew ? [['new', 'New versions', nNew]] : [])]
    .map(([v, t, n]) => `<button class="chip${v === netCat ? ' on' : ''}" data-cat="${esc(v)}" aria-pressed="${v === netCat}">${esc(t)} <b>${n}</b></button>`).join('');
  const shown = netCat === 'all' ? found : found.filter(it => netCat === 'new' ? it.upd : netCat === 'fav' ? isFav(it) : it.cat.arch === netCat), all = netTab === 'lora' ? lists.loras.length : lists.models.length, cur = $('#checkpoint').value;
  const groups = netCat === 'all' && catsKnown() ? catGroups(shown.map(it => ({ ...it, label: it.name, fav: isFav(it) }))) : [['', shown]];
  netShown = groups.flatMap(g => g[1]); let i = 0;
  const inPrompt = it => netTab === 'lora' && LP?.hasLora($('#prompt').value, it.name), pref = it => netTab === 'lora' && LP ? LP.pref(it) : {};
  const adds = it => { const p = pref(it), t = [...(p.tags || []), ...(p.extra ? [p.extra] : [])]; return t.length ? `<span class="hint adds">adds: ${esc(t.join(', '))}</span>` : ''; };
  const card = it => `<div class="netitem"><button class="netcard${(it.value && it.value === cur) || inPrompt(it) ? ' on' : ''}" data-i="${i++}" title="${inPrompt(it) ? 'In the prompt: click to take it out' : ''}">` +
    `<span class="netthumb" style="--h:${hue(it.name)}"><b>${esc(initials(it.name))}</b>${it.preview ? `<img loading="lazy" src="/studio/thumb?path=${encodeURIComponent(it.preview)}&v=${it.pv || 0}" alt="">` : ''}${inPrompt(it) ? `<span class="netin">${icon('check')} In prompt</span>` : ''}</span>` +
    `<span class="netbody"><b>${esc(pref(it).name || it.name)}</b>` +
    `<span class="hint">${esc([it.cat.sub, (pref(it).weight || it.weight) && `weight ${pref(it).weight || it.weight}`].filter(Boolean).join(' · '))}</span>` +
    (it.trig ? `<span class="trig">${esc(it.trig)}</span>` : it.tags.length ? `<span class="hint" title="Most common tags in its training pictures">trained on: ${esc(it.tags.join(', '))}</span>` : '') + adds(it) +
    (it.desc ? `<span class="hint desc">${esc(it.desc)}</span>` : '') + '</span></button>' + (it.cat.rel ? catSelect(it.cat, 'netcat') : '') +
    (netTab === 'lora' ? `<button class="mini netedit" data-edit="${i - 1}" title="Name, weight and which tags go in with it">${icon('edit')}</button>` +
      `<button class="mini netfav" data-fav="${i - 1}" aria-pressed="${isFav(it)}" aria-label="Favorite" title="${isFav(it) ? 'Favorite: click to take it out of your favorites' : 'Add to your favorites: it comes first, and under the Favorites chip'}">${icon('heart')}</button>` : '') +
    (it.upd ? `<button class="netnew" data-civ="${+it.upd.modelId}" title="${esc(`${it.upd.name} has a newer version on CivitAI: ${it.upd.latest.name}. Click to see it.`)}">New version</button>` : '') + '</div>';
  $('#netGrid').innerHTML = groups.map(([h, list]) => (h ? `<h3 class="nethead">${esc(h)} <span class="hint">${list.length}</span></h3>` : '') + list.map(card).join('')).join('')
    || (all ? '<div class="empty"><b>Nothing matches that</b><span>Try another word.</span></div>'
      : !forgeUp ? '<div class="empty"><b>Waiting for Forge…</b><span>The list loads once Forge is connected.</span></div>'
      : netTab === 'lora' ? `<div class="empty"><b>No LoRAs yet</b><span>A LoRA teaches a model one character, style or outfit. They go in Forge's models\\Lora folder; the CivitAI tab downloads them straight there.</span><button class="primary sm" data-go="civitai">Find LoRAs on CivitAI</button></div>`
      : `<div class="empty"><b>No checkpoints yet</b><span>A checkpoint is the main model. They go in Forge's models\\Stable-diffusion folder; the CivitAI tab downloads them straight there.</span><button class="primary sm" data-go="civitai">Find models on CivitAI</button></div>`);
  $('#netFoot').textContent = netTab === 'lora' ? 'Click to add it at the cursor in the prompt; click it again to take it out. Its trigger words are shown but not added until you pick them with the pencil, where its name and weight are too. The type in the corner was read from the file: change it if it is wrong. Previews: a picture named like the LoRA (name.png or name.preview.png) next to it in Forge\'s Lora folder.'
    : 'Click to use that checkpoint. The type in the corner was read from the file: change it if it is wrong. Previews: name.png or name.preview.png next to it in Forge\'s Stable-diffusion folder.';
}
// + LoRA next to a box outside Create (Story, Manga): the LoRA picker writes in that box until it closes
document.addEventListener('click', e => { const b = e.target.closest('[data-lora-into]'); if (!b) return; window.LoraPick?.into($('#' + b.dataset.loraInto)); openNet('lora'); });
function openNet(tab) {
  netTab = tab; $('#netSearch').value = ''; netW(store.get('netWeight', ''));
  netCat = $('#arch').value || 'all'; // the model type in use; All if it has no files here (renderNet)
  renderNet(); $('#netDlg').showModal(); $('#netSearch').focus();
}
$('#loraBtn').onclick = () => openNet('lora');
$('#ckptBtn').onclick = () => openNet('ckpt');
$('#netTabs').onclick = e => { const b = e.target.closest('button'); if (b) { netTab = b.dataset.t; netCat = $('#arch').value || 'all'; renderNet(); } };
$('#netCats').onclick = e => { const b = e.target.closest('[data-cat]'); if (b) { netCat = b.dataset.cat; renderNet(); } };
$('#netSearch').oninput = renderNet;
// LoRA weight: the box (empty = auto) and a slider beside it; the slider only follows a value it can show
const netW = v => { $('#netWeight').value = v; store.set('netWeight', v); $('#netWeightR').value = v === '' ? 1 : v; };
$('#netWeight').oninput = e => { store.set('netWeight', e.target.value); if (e.target.value !== '') $('#netWeightR').value = e.target.value; };
$('#netWeightR').oninput = e => netW(e.target.value);
$('#netAuto').onclick = () => netW('');
$('#netGrid').addEventListener('error', e => e.target.tagName === 'IMG' && e.target.remove(), true); // no preview after all: keep the initials
$('#netGrid').onchange = e => { const s = e.target.closest('.netcat'); if (s) setTags([[s.dataset.rel, s.value]]).then(ok => ok && toast(`${fileName(s.dataset.rel)}: ${s.value === 'skip' ? 'left unsorted' : s.value ? archLabel(s.value) : 'type found automatically'}`)); };
$('#netGrid').onclick = e => {
  if (e.target.closest('[data-go="civitai"]')) { $('#netDlg').close(); return show('civitai'); }
  const c = e.target.closest('[data-civ]'); if (c) { $('#netDlg').close(); return window.Civitai.openId(+c.dataset.civ); }
  const ed = e.target.closest('[data-edit]'); if (ed) return window.LoraPick.edit(netShown[+ed.dataset.edit]);
  const fv = e.target.closest('[data-fav]'); if (fv) return window.LoraPick.fav(netShown[+fv.dataset.fav]);
  const b = e.target.closest('.netcard'); if (!b) return;
  const it = netShown[+b.dataset.i];
  if (netTab === 'lora') return window.LoraPick.pick(it); // lorapick.js: add, or take out again
  if (netTab === 'ckpt') {
    window.Undo?.mark(`Picked checkpoint ${it.name}`);
    writeForm({ checkpoint: it.value, ...(Array.isArray(it.vaeTe) && it.vaeTe.length && { modules: it.vaeTe.map(fileName) }) });
    const back = window.CkptMem?.restore(it.value, { marked: true, quiet: true }); $('#netDlg').close();
    return toast(`Checkpoint: ${it.name.replace(/\.[^.]+$/, '')}${back ? `. Your settings for it are back: ${back}` : ''}`);
  }
};

// ---------- generate ----------
const opt = v => v === '' ? undefined : v; // empty box: leave it to Forge's own setting
const modPaths = names => names.map(n => lists.modules.find(m => m.model_name === n)?.filename).filter(Boolean);
function payload(f, seed, src) { // src: a one-off start image (Vary), instead of the Image → Image editor's
  const paths = modPaths(f.modules);
  const body = {
    prompt: f.prompt, negative_prompt: f.negative, styles: f.styles, // sent untouched: Dynamic Prompts resolves {a|b} inside Forge
    width: f.width, height: f.height, steps: f.steps, cfg_scale: f.cfg, distilled_cfg_scale: f.shift,
    sampler_name: f.sampler, scheduler: f.scheduler, seed, n_iter: 1, batch_size: Math.max(1, f.batch || 1),
    subseed: f.subseed, subseed_strength: f.subseedStrength || 0, seed_resize_from_w: f.seedResizeW || 0, seed_resize_from_h: f.seedResizeH || 0,
    enable_hr: f.hr, hr_upscaler: f.hrUpscaler, hr_scale: f.hrScale, hr_second_pass_steps: f.hrSteps,
    hr_resize_x: f.hrMode === 'size' ? f.hrResizeX || 0 : 0, hr_resize_y: f.hrMode === 'size' ? f.hrResizeY || 0 : 0,
    denoising_strength: f.hrDenoise, hr_cfg: f.hrCfg, hr_distilled_cfg: f.shift,
    hr_checkpoint_name: f.hrCheckpoint || 'Use same checkpoint', hr_additional_modules: f.hrModules.length ? f.hrModules : ['Use same choices'], // never null: Forge crashes on it
    // "Use same …" is a UI word only: the API wants the field left out (sending it fails with "bad sampler name")
    hr_sampler_name: /^Use same/.test(f.hrSampler) ? undefined : opt(f.hrSampler), hr_scheduler: /^Use same/.test(f.hrScheduler) ? undefined : opt(f.hrScheduler),
    hr_prompt: f.hrPrompt, hr_negative_prompt: f.hrNegative,
    ...(f.refiner && f.refinerCheckpoint && { refiner_checkpoint: f.refinerCheckpoint, refiner_switch_at: f.refinerSwitch, refiner_cfg: f.refinerCfg >= 1 ? f.refinerCfg : null }),
    tiling: f.tiling, eta: opt(f.eta), s_churn: opt(f.sChurn), s_noise: opt(f.sNoise), s_tmin: opt(f.sTmin), s_tmax: opt(f.sTmax), s_min_uncond: opt(f.sMinUncond),
    // per-request model choice; Forge puts its own settings back afterward, so its normal UI is unaffected
    override_settings: { sd_model_checkpoint: f.checkpoint, forge_additional_modules: paths, ...(f.clipSkip >= 1 && { CLIP_stop_at_last_layers: f.clipSkip }) },
    override_settings_restore_afterwards: true,
    save_images: false, send_images: true,
  };
  if (mode === 'video') { // Wan 2.2: frames as batch size, start image, speed LoRA (video.js). No hires fix, and no
    for (const k of Object.keys(body)) if (/^(enable_hr|hr_)/.test(k)) delete body[k]; // per-picture extensions on 81 frames
    Object.assign(body, window.Video.fields(f));
    extPayload({ ...f, ad: false, cn: false, fc: false, ld: false, dd: false, script: '' }, body);
    window.Video.stitch(f, body);
    return noBlanks(body);
  }
  if (mode !== 'txt2img') { // img2img / inpaint: no hires fix; the start image, mask and their settings come from inpaint.js
    for (const k of Object.keys(body)) if (/^(enable_hr|hr_)/.test(k)) delete body[k];
    Object.assign(body, window.Inpaint.fields(f, mode, src));
  }
  extPayload(f, body); // extensions.js: alwayson_scripts (ADetailer, ControlNet…) and script_name / script_args
  return noBlanks(body);
}
// A number box left empty reads as "": Forge refuses that (422 "unable to parse string as a number"), so the field is left
// out and Forge uses its own default.
const noBlanks = b => { for (const k of Object.keys(b)) if (b[k] === '') delete b[k]; return b; };
let curJob = '', curHead = '', tImg = 0, curWhat = 'Image', liveTxt = '', liveTick = 0; // curHead: a manga panel's or a set's own name for the job // liveTxt: the status line without its clock, which ticks every second
// even while Forge is too busy loading a model to answer: the seconds never stall, so a long start never looks stuck
const tick = () => busy && liveTxt && status(`${liveTxt} · ${dur(Date.now() - tImg)}`);
// ---------- the queue: one job per click on Generate or + Queue, run one after another ----------
// A job keeps the finished request, built at the click: the start image, mask, last frame and ControlNet images are in it,
// so the form can change freely while it waits. One request can hold tens of MB of pictures, hence the cap. This page runs the
// queue; Studio's server keeps a copy of the waiting jobs (queue\ in Studio's folder, see qSync), so a reload or a restart of
// Studio finds them again. Jobs with a follow-up in this page (pageOnly: weight tests, sheets, upscales, cutouts, fixes) and
// Manga's panels live in this page only.
// Job: { id, kind, url, body: { payload, preset, mode, vmode }, count, per, seed, what, vjob, label, thumb, form, done, onDone?, pageOnly? }
// qid: job ids start at a random multiple of 2^32, so ids of other tabs and of earlier visits (kept jobs) never meet this tab's.
let queue = [], running = null, qPaused = false, qid = Math.floor(Math.random() * 2 ** 20) * 2 ** 32, forever = false; // forever: Generate forever (the Forever button, or a right-click on Generate)
const Q_MAX = 30;
// ---------- the saved queue: the server keeps the waiting jobs (server.mjs queueRoute); this page still runs them ----------
// The tab's token lives in sessionStorage only between pagehide and the next load, so a reload is the same tab and a duplicated
// tab is a new one. qReady: the kept jobs were asked for once (until then nothing is sent, or an empty order would wipe them).
// qHeld: another open tab owns the kept jobs, so this tab's are not kept. qStartAt: "Start at" (ms), 0 = none.
// qSent: jobs sent to the server; qOk: the ones it took (only those can have gone to another tab, see qGone).
let qToken = ''; try { qToken = sessionStorage.getItem('qToken') || ''; } catch {}
qToken ||= crypto.randomUUID();
addEventListener('pageshow', () => { try { sessionStorage.removeItem('qToken'); } catch {} });
addEventListener('pagehide', () => { try { sessionStorage.setItem('qToken', qToken); } catch {} });
let qReady = false, qHeld = false, qHeldTold = false, qSent = new Set(), qOk = new Set(), qOrder = '', qChain = Promise.resolve(), qStartAt = 0, qAtTimer = 0, qLock = null;
const forDisk = j => window.Recipe?.jobForDisk(j) || null;
function qPost(body) { // one after another, in order; resolves to the server's answer (null when Studio could not be asked)
  return qChain = qChain.then(() => api('/studio/queue', { method: 'POST', body: { token: qToken, page: PAGE_ID, ...body } }))
    .then(r => { if (r?.held) { qHeld = true; qGone(); } return r; }, () => null);
}
// The server answered held: another tab owns the kept jobs. The ones it took from this tab earlier (qOk) went to that tab (this one was
// away, say in the browser's page cache) and run there, the running one included. The ones it refused stay here, in this page only.
function qGone() {
  const mine = j => qOk.has(j.id), gone = [...(running && mine(running) ? [running] : []), ...queue.filter(mine)];
  if (!gone.length) return heldToast();
  queue = queue.filter(j => !mine(j)); qHeldTold = true;
  const left = queue.length ? ` The ${plural(queue.length, 'job')} left here ${queue.length === 1 ? 'is' : 'are'} not kept: that tab holds the saved queue.` : '';
  toast(`${plural(gone.length, 'waiting job')} moved to another Studio tab, which runs ${gone.length === 1 ? 'it' : 'them'} now.${left}`, 'bad'); syncDock();
}
const HELD = 'Another Studio tab holds the saved queue, so the jobs in this tab are not kept: a reload or closing this tab loses them';
const heldToast = () => { if (!qHeldTold && queue.length) { qHeldTold = true; toast(HELD); } };
// The jobs worth keeping: the waiting ones, and the running one while it has rounds to come.
const qKept = () => [...(running && (qSent.has(running.id) || running.count - running.done > 1) ? [running] : []), ...queue].filter(forDisk);
function qSync() { // from syncDock, after every change of the queue
  if (qStartAt && !queue.length) qAt(0); // nothing left to start
  qHold(queue.length > 0 || qStartAt > 0);
  if (qHeld) return heldToast();
  if (!qReady) return;
  const keep = qKept();
  for (const j of keep) if (!qSent.has(j.id)) { qSent.add(j.id); qPost({ op: 'put', job: forDisk(j) }).then(r => { if (r?.ok) qOk.add(j.id); }); }
  const ids = keep.map(j => j.id).join();
  if (ids !== qOrder) { qOrder = ids; qPost({ op: 'order', ids: keep.map(j => j.id) }); }
}
// Tells the server a round starts. false: the server had taken this job, and another tab owns it now (qGone said so): not made here too.
async function qRound(job, done) {
  if (!qReady || !qSent.has(job.id)) return true;
  if (!qHeld) await qPost({ op: 'round', id: job.id, done });
  return !(qHeld && qOk.has(job.id));
}
// A lock held while jobs wait or a start time is set: the browser does not freeze a tab that holds one.
function qHold(on) {
  if (on && !qLock && navigator.locks) { let free; const p = new Promise(r => { free = r; }); qLock = free; navigator.locks.request('studio-queue-' + PAGE_ID, () => p).catch(() => {}); }
  else if (!on && qLock) { qLock(); qLock = null; }
}
const hhmm = t => new Date(t).toTimeString().slice(0, 5);
function qAt(t) { // "Start at": t in ms, 0 = none. The waiting jobs wait for it; Generate still runs at once.
  qStartAt = t; clearTimeout(qAtTimer);
  // The start time is the user's own instruction: it runs the queue even when a Stop or a failed job paused it meanwhile.
  if (t) { qPaused = false; qAtTimer = setTimeout(() => { qAt(0); qPaused = false; toast('Start time reached: the queue starts'); pump(); }, Math.max(0, t - Date.now())); }
  if (qReady && !qHeld) qPost({ op: 'at', startAt: t });
}
// At start: the kept jobs come back in order, paused (nothing starts by itself), unless a start time still to come was set (the user
// set it: they start then, and a note says so with Cancel). One request per job (a queue of start images is too big for one answer);
// a job that can't be read is counted as lost, and the order sent next takes it off the server, files and all.
async function restoreQueue() {
  const q = `/studio/queue?token=${encodeURIComponent(qToken)}&page=${encodeURIComponent(PAGE_ID)}`;
  let r; try { r = await api(q); } catch { qHeld = true; return; }
  if (r.held && r.wait) return setTimeout(restoreQueue, r.wait); // Studio just started: the owner tab may still come back, ask again then
  if (r.held) { qReady = true; qHeld = true; return; }
  const back = []; let lost = 0;
  for (const id of r.ids || []) {
    let j = null; try { j = (await api(`${q}&id=${id}`)).job; } catch {}
    if (!j || typeof j !== 'object') { lost++; continue; }
    qSent.add(j.id); qOk.add(j.id); qid = Math.max(qid, j.id || 0);
    if (j.done < j.count) back.push(window.Recipe?.jobFromDisk(j) || j);
  }
  qReady = true;
  queue.push(...back);
  const gone = lost ? ` ${lost} could not come back: ${lost === 1 ? 'its picture is' : 'their pictures are'} gone.` : '';
  if (back.length) {
    if (r.startAt > Date.now()) qAt(r.startAt); else qPaused = true;
    toast(qStartAt ? `${plural(back.length, 'waiting job')} will start at ${hhmm(qStartAt)}. To stop that, press Cancel on the note in Create or in Queue.${gone}`
      : `${plural(back.length, 'job')} ${back.length === 1 ? 'was' : 'were'} still waiting. Open Queue to resume or clear them.${gone}`);
  } else if (lost) toast(`${plural(lost, 'waiting job')} could not come back: ${lost === 1 ? 'its picture is' : 'their pictures are'} gone.`, 'bad');
  qOrder = (r.ids || []).join(); // what the server holds now; syncDock sends the order without the finished and lost ones
  syncDock();
}
let tests = []; // LoRA weight tests waiting for their pictures (testWeights): { name, cells: [{ w, job, entry }] }
// over: fields to use instead of the form's (4 variations); n: rounds instead of the × box; src: a one-off start image (Vary).
function snapshot(over, n, src) {
  const f = { ...readForm(), ...over }, count = n || Math.max(1, +$('#count').value || 1);
  if (mode === 'video' && window.ComfyVideo?.owns(f.vMode)) { const j = window.ComfyVideo.job(f, count); return j && { id: ++qid, ...j }; } // comfy-video.js: a ComfyUI clip
  if (!f.prompt.trim()) { toast('Write a prompt first'); $('#prompt').focus(); return null; }
  if (mode === 'video') { const why = window.Video.check(f); if (why) { toast(why, 'bad'); return null; } }
  else if (mode !== 'txt2img' && !(src || window.Inpaint?.has())) { toast('Add a start image first: drop, paste or choose one'); return null; }
  const preset = selPreset != null && D.presets[selPreset] ? D.presets[selPreset].name : 'custom';
  const was = window.Video.getJob(); // Video.fields() sets video.js's own record of the clip: it goes into the job
  let body, vjob = null;
  try { body = { payload: payload(f, -1, src), preset, mode, vmode: f.vMode, priv: incog }; if (mode === 'video') vjob = window.Video.getJob(); } // priv: queued in incognito stays incognito
  catch (e) { fail(e); return null; } // inpaint without a mask, X/Y/Z without values…
  finally { window.Video.setJob(was); }
  const p = body.payload, start = p.init_images?.[0];
  if (mode === 'video' && start && chainFrom && window.Inpaint.image() === chainFrom.img) body.after = chainFrom.time; // join.js: the next part of that clip
  return { id: ++qid, kind: 'gen', url: '/studio/generate', body, count, seed: f.seed,
    per: mode === 'video' ? 1 : Math.max(1, f.batch || 1), // a batch uses seed, seed+1, …
    what: mode === 'video' ? 'Clip' : 'Image', vjob, form: f, done: 0, early: !listed, // early: made before Forge's lists came (see run)
    label: [MODES[mode], `${p.width} × ${p.height}`, count > 1 && `× ${count}`, f.prompt.slice(0, 60)].filter(Boolean).join(' · '),
    thumb: typeof start === 'string' && start.startsWith('data:image/') ? start : '' }; // the request's own string: no copy
}
// Draft (the dock's switch, Text → Image only): a quick look without Hires fix and ADetailer. The form goes with the picture
// (body.draft, kept by server.mjs) as a change from the page's defaults, so Finish can make it in full with the same seed.
// ponytail: a change from BASE, so a default changed in a later version changes what an old draft's Finish uses; store the whole form if that bites.
const draftOf = f => { const b = noMode(BASE), o = {}; for (const [k, v] of Object.entries(noMode(f))) if (!['prompt', 'negative', 'seed'].includes(k) && JSON.stringify(v) !== JSON.stringify(b[k])) o[k] = v; return o; };
let draftTold = false; // "nothing to leave out": once per page
function shot(over, n) {
  const f = { ...readForm(), ...over };
  if (!$('#draft').checked || mode !== 'txt2img' || f.script) return snapshot(over, n);
  if (!f.hr && !f.ad) { if (!draftTold) { draftTold = true; toast('Draft has nothing to leave out: Hires fix and ADetailer are both off'); } return snapshot(over, n); }
  const job = snapshot({ ...over, hr: false, ad: false }, n); if (!job) return null;
  job.body.draft = draftOf(f); job.label = 'Draft · ' + job.label; job.form = f; // Load settings brings back the full form
  return job;
}
function queueJob(job) {
  if (queue.length >= Q_MAX) return toast(`The queue holds ${Q_MAX} waiting jobs at most. Let some finish, or clear it.`, 'bad');
  queue.push(job); pump();
  if (running !== job) toast(`Added to the queue, ${queue.length} waiting${!forgeUp ? ': it starts when Forge is back' : qPaused ? ' (paused: press Resume in Queue)' : ''}`);
}
// qWait: a queued job found Studio busy with a LoRA training, a merge or a rename (server 409 with wait): the queue tries again in 30 s.
let qWait = 0, qWaitTold = false;
function pump() {
  if (running || qPaused || !forgeUp || qWait) return syncDock();
  if (queue.length && qStartAt > Date.now()) return syncDock(); // "Start at": the waiting jobs wait for it
  if (queue.length) return run(queue.shift(), true);
  if (forever) { const job = shot(); if (job) return run(job); forever = false; } // forever: the form as it is now, each round; no prompt ends it
  syncDock();
}
function setForever(on) {
  forever = on; toast(on ? 'Generate forever: pictures keep coming until you press Forever again or Stop' : 'Generate forever is off: the running job finishes');
  pump();
}
// Generate: straight away when nothing runs (even while waiting jobs are paused), else into the queue.
function start(job) {
  if (!job) return;
  if (!running && forgeUp) return run(job);
  queueJob(job);
}
// The VAE / text encoder files made for another type than the checkpoint (Krea's encoder on an Anima checkpoint): pictures come out as mush.
function clashMods(f) {
  const a = modelCat(lists.models.find(m => m.title.replace(/ \[[0-9a-f]+\]$/, '') === f.checkpoint)?.filename).arch;
  return !a ? [] : (f.modules || []).filter(n => { const c = modelCat(lists.modules.find(m => m.model_name === n)?.filename); return c.arch && !modFits(c).includes(a); });
}
const generate = async () => {
  const f = readForm(), bad = clashMods(f);
  if (bad.length && !await ask(`${bad.map(n => n.replace(/\.[^.]+$/, '')).join(' and ')} ${bad.length > 1 ? 'are' : 'is'} made for another type of model than ${f.checkpoint.replace(/\.[^.]+$/, '')} (${archLabel(modelCat(lists.models.find(m => m.title.replace(/ \[[0-9a-f]+\]$/, '') === f.checkpoint)?.filename).arch)}). Pictures usually come out as a blurry mess. Pick the matching VAE and text encoder in Model.`, { title: 'These files don’t match', ok: 'Make it anyway' })) return;
  const job = shot(); if (job) window.CkptMem?.remember(job.form); start(job);
};
// One picture or clip of a job. The browser can cut a running request off while Studio goes on with it (Escape or Stop while a link loads,
// its network helper restarting): "Failed to fetch". Asked again with the same key, Studio answers with that same picture (server.mjs sameJob).
async function askFor(job) {
  job.key ||= crypto.randomUUID(); // a job that goes back to the queue meanwhile keeps it
  for (let n = 1; ; n++) try { const made = await api(job.url, { method: 'POST', body: job.body, headers: { 'x-job': job.key } }); job.key = ''; return made; }
  catch (e) {
    let boot = ''; for (let i = 0; i < 3 && !boot && !e.status && n < 5; i++) { await new Promise(r => setTimeout(r, 700)); boot = await api('/studio/forge').then(f => f.boot, () => ''); }
    if (stopReq && !e.status) return []; // Stop was pressed meanwhile: nothing more is asked for
    if (!boot || boot !== D.boot) throw e; // Studio's own answer, Studio is gone, or a new one that knows nothing of it
  }
}
async function run(job, queued) {
  running = job; busy = true; stopReq = false; pinned = false; liveBtn(); if (!job.noRecent) addRecentPrompt(job.form, job.body.priv);
  const p = job.body.payload; // what needed Forge's lists: VAE / text encoder paths, and Video's speed LoRA and Wan LoRAs (none for an upscale)
  if (job.form?.modules && p?.override_settings) p.override_settings.forge_additional_modules = modPaths(job.form.modules);
  if (job.early && job.body.mode === 'video') p.prompt = window.Video.prompt(job.form);
  if (job.vjob) window.Video.setJob(job.vjob);
  $('#errMore').hidden = true; document.body.classList.add('busy');
  const up = job.kind === 'upscale', poll = !up && setInterval(progress, 800), t0 = Date.now(); clearInterval(liveTick); liveTick = setInterval(tick, 1000); // Forge reports no steps for an upscale
  let made = 0, msg, fix = false, gone = false; curWhat = job.what;
  try {
    for (; job.done < job.count && !stopReq && !fix; job.done++) {
      curJob = `${job.done + 1} / ${job.count}`; curHead = (job.manga || job.set) && job.label || ''; tImg = Date.now(); window.Lapse?.start(job); liveTxt = up ? job.busy || 'Upscaling…' : `${curHead || `${curWhat} ${curJob}`} · starting`; document.body.classList.add('warm'); tick(); syncDock();
      // this round ends in the gallery even when the page goes away meanwhile; the answer comes first (a restart may have given the job away)
      if (!await qRound(job, job.done + 1)) { gone = true; break; }
      if (p) p.seed = window.Video.seedFor(job.seed, job.done * job.per); // an empty box is Random, like -1
      const entries = await askFor(job); qWaitTold = false;
      for (const en of entries) {
        en.secs = Math.round((Date.now() - tImg) / 100) / 10; D.history.unshift(en); job.onEntry?.(en); lastSeed = en.seed; made++; showResult(en);
        if (!isVid(en) && !up && !stopReq && await checkBroken(en, job)) fix = true; // a stopped picture is half-made noise on purpose
        if (en.error) toast(en.error, 'bad'); // made, but not saved where it should be: it is kept as unsaved
        if (isVid(en) && !stopReq) window.Video.done(en.secs);
      }
      if (fix) break; // job.done stays: this picture is made again once Forge is back
      if (!stopReq) { job.onDone?.(entries, job); window.Sets?.done(job, entries); mlAdd(job, entries); window.Explain?.timed(job, entries); window.Lapse?.done(job, entries); recipeAfter(job, entries); } // stopped or skipped: what Forge sent back is a cut-off picture
    }
    if (fix) { // the job waits at the front; the queue goes on when Forge is back (setForge → pump)
      msg = 'That picture came out broken: restarting Forge and making it again…'; toast(msg);
      queue.unshift(job); qRound(job, job.done); setForge(false, 'starting');
      if (!await forgeOp('restart', undefined, true)) qPaused = true; else setForge(false, 'starting'); // again: a status poll may have come in meanwhile
    } else if (gone) msg = 'That job runs in another Studio tab now';
    else {
      msg = `${stopReq ? 'Stopped' : 'Done'} · ${plural(made, curWhat.toLowerCase())} in ${dur(Date.now() - t0)}`;
      if (!job.hush) toast(msg); // xray.js: its open dialog counts the drafts itself
    }
  } catch (e) {
    // a job from the queue (a start time, say) or Generate forever while a LoRA trains: the queue waits (the job at the front) and
    // tries again in 30 s, else forever would ask again at once, over and over
    if ((queued || forever) && e.body?.wait && !stopReq) {
      if (queued) { queue.unshift(job); qRound(job, job.done); }
      msg = e.message; qWait = setTimeout(() => { qWait = 0; pump(); }, 30e3);
      if (!qWaitTold) { qWaitTold = true; toast(`${e.message}. ${queued ? 'The queue' : 'Generate forever'} waits and tries again every 30 seconds.`); }
      return;
    }
    // Forge's own bug: after a model swap its memory list keeps a dead entry, and every picture fails until it restarts.
    // Studio restarts it and makes the picture again, once per job (a Forge it did not start: the error says to restart).
    if (explain(e).restart && !job.fixed && forgeInfo.managed && !stopReq) {
      job.fixed = true; msg = 'Forge got stuck switching models: restarting it and making the picture again…'; toast(msg);
      queue.unshift(job); qRound(job, job.done); setForge(false, 'starting');
      if (!await forgeOp('restart', undefined, true)) qPaused = true; else setForge(false, 'starting');
      return;
    }
    const x = fail(e); msg = x.title;
    // Forge went away: the job waits at the front and the queue carries on when Forge is back. Else it is dropped, and
    // the waiting ones pause so nothing starts by surprise.
    if (x.offline && !stopReq) { queue.unshift(job); qRound(job, job.done); } else if (!job.soft) qPaused = queue.length > 0; // stopped or skipped: not again
    // a Generate forever round that failed would fail the same way next round, over and over: forever stops (Forge gone: it waits instead)
    if (forever && !queued && !x.offline) { forever = false; msg += ' · Generate forever stopped'; }
  } finally {
    clearInterval(poll); clearInterval(liveTick); liveTxt = ''; running = null; busy = false; curJob = ''; liveBtn(); document.body.classList.remove('warm');
    $('#bar').style.width = '0'; document.body.style.setProperty('--p', 0); document.body.classList.remove('busy');
    document.title = 'Forge Studio'; status(msg); if (!queue.length) announce(msg); // chime once, when the queue runs empty
    pump(); miniLive();
  }
}
// Recipes (recipe.js, the "Then" boxes under Generate): after a new picture, the selected steps run on it in turn, each on the
// picture the step before it made (or the same one, when a fix found nothing). Follow-up jobs (fixes, upscales) never start more.
function recipeAfter(job, entries) {
  if (job.kind !== 'gen' || job.body?.from || !job.form || job.set) return; // upscales, cutouts and fixes never start more; nor a picture set's jobs
  const steps = window.Recipe?.steps(job.form) || []; if (!steps.length) return;
  for (const en of entries) if (!isVid(en) && !en.error) recipeOn(en, steps);
}
function recipeOn(en, steps) {
  const [s, ...rest] = steps, then = rest.length ? ens => recipeOn(ens?.[0] || en, rest) : undefined;
  if (s === 'up') return upscaleJob(en, undefined, then);
  if (s === 'cut') return cutJob(en, undefined, then);
  return fix(en, s, then);
}
// The one place that sets Generate, + Queue, Stop and the queue button.
function syncDock() {
  const g = $('#generate'), n = queue.length, qb = $('#queueBtn');
  g.disabled = !forgeUp;
  g.title = !forgeUp ? 'Forge is not connected. + Queue keeps the job until it is back.' : running ? 'Adds to the queue: it starts when the running job is done' : '';
  $('#archSave').disabled = !!running; $('#stop').disabled = !running && !forever;
  $('#forever').classList.toggle('on', forever); $('#forever').setAttribute('aria-pressed', forever);
  qb.hidden = !n && !running; qb.textContent = `Queue (${n})${qPaused && n ? ' · paused' : qStartAt && n ? ' · at ' + hhmm(qStartAt) : ''}`; if (n) firstLook('queueBtn');
  $('#qAtNote').hidden = !(qStartAt && n); if (qStartAt && n) $('#qAtNoteText').textContent = `${plural(n, 'waiting job')} will start at ${hhmm(qStartAt)}`;
  if ($('#queuePop').matches(':popover-open')) { drawQueue(); placePop($('#queuePop'), qb, true); }
  window.Cards?.tick(); // cards.js: a sheet whose cells are all done is put together; one with a lost cell is dropped
  tickTests(); // a LoRA weight test that is done opens in Compare
  window.Sets?.tick(); // sets.js: a set of pictures (Pick from 9, Compare checkpoints, previews, styles) whose jobs are all over
  qSync(); // last: the ticks above may take jobs out
}
function drawQueue() {
  const rows = [...(running ? [running] : []), ...queue];
  const btn = (act, label, title, off) => `<button class="mini" data-act="${act}" title="${title}" aria-label="${title}"${off ? ' disabled' : ''}>${label}</button>`;
  $('#qList').innerHTML = rows.map(j => { const w = queue.indexOf(j); return `<li data-id="${j.id}"${j === running ? ' class="on"' : ''}>` +
    `<span class="qthumb">${j.thumb ? '<img alt="">' : icon(j.what === 'Clip' ? 'play' : 'image')}</span>` +
    `<span class="qtext"><b>${esc(j.label)}</b><span class="hint">${j === running ? `Running · ${Math.min(j.done + 1, j.count)} / ${j.count}` : `Waiting · ${w + 1}`}</span></span>` +
    `<span class="qbtns">${j === running ? btn('skip', 'Skip', 'Stop this job and go on with the next') :
      btn('up', '↑', 'Move up', w === 0) + btn('down', '↓', 'Move down', w === queue.length - 1) + btn('remove', icon('x'), 'Remove from the queue')}` +
    `${j.form ? btn('load', 'Load settings', 'Put this job’s settings and prompt back in the form') : ''}</span></li>`; }).join('') + (qHeld && rows.length ? `<li class="hint">${HELD}.</li>` : '') || '<li class="hint">Nothing waiting.</li>';
  $$('#qList img').forEach(im => { im.src = rows.find(j => j.id === +im.closest('li').dataset.id).thumb; });
  $('#qPause').textContent = qPaused ? 'Resume' : 'Pause'; $('#qPause').disabled = !queue.length; $('#qClear').disabled = !queue.length;
  $('#qAtRow').hidden = !!qStartAt || !queue.length; $('#qAtOn').hidden = !qStartAt; $('#qAtText').textContent = qStartAt ? `Starts at ${hhmm(qStartAt)}` : '';
}
$('#queuePop').addEventListener('toggle', e => { if (e.newState === 'open') syncDock(); });
const qAtCancel = () => { qAt(0); qPaused = queue.length > 0; toast('Start time canceled: the queue is paused. Press Resume to start it now'); syncDock(); };
$('#qAtNoteCancel').onclick = qAtCancel;
$('#queuePop').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'qPause') { qPaused = !qPaused; toast(qPaused ? 'Queue paused: the running job finishes, nothing new starts' : 'Queue resumed'); return pump(); }
  if (b.id === 'qClear') { const n = queue.length; queue = []; qPaused = false; toast(`${plural(n, 'waiting job')} cleared`); return syncDock(); }
  if (b.id === 'qAtSet') { const ms = window.Recipe?.dueAt($('#qAt').value); if (ms == null) return toast('Pick a time first'); qAt(Date.now() + ms); toast(`The waiting jobs start at ${hhmm(qStartAt)}`); return pump(); }
  if (b.id === 'qAtNow') { qAt(0); qPaused = false; return pump(); }
  if (b.id === 'qAtOff') return qAtCancel();
  const id = +b.closest('li[data-id]')?.dataset.id, i = queue.findIndex(j => j.id === id), j = i < 0 ? running : queue[i];
  if (!j || j.id !== id) return;
  const act = b.dataset.act;
  if (act === 'skip') { stopReq = true; api('/sdapi/v1/interrupt', { method: 'POST' }).catch(() => {}); toast('Skipping to the next job…'); }
  else if (act === 'up' && i > 0) [queue[i - 1], queue[i]] = [queue[i], queue[i - 1]];
  else if (act === 'down' && i >= 0 && i < queue.length - 1) [queue[i + 1], queue[i]] = [queue[i], queue[i + 1]];
  else if (act === 'remove') { queue.splice(i, 1); if (!queue.length) qPaused = false; }
  else if (act === 'load') { window.Undo?.mark('Loaded a queued job’s settings'); writeForm(j.form); landed('#prompt', 'Settings loaded from the queue'); }
  syncDock();
};
$('#queueAdd').onclick = () => { const job = shot(); if (job) { window.CkptMem?.remember(job.form); queueJob(job); } };
(window.COMMANDS ||= []).push({ name: 'Start the queue at a time', hint: 'Queue: the waiting jobs start at a time you pick', run: () => {
  show('create'); if (!queue.length) return toast('Nothing is waiting in the queue'); $('#queuePop').showPopover(); $('#qAt').focus(); } });
// ---------- 4 variations and Upscale (preview bar and lightbox): queue jobs made from a gallery picture ----------
// payload() and extensions.js read the global mode: set it only while the request is built, with nothing asynchronous inside.
function withMode(m, fn) { const was = mode; mode = m; try { return fn(); } finally { mode = was; } }
const canVary = h => !!h && !isVid(h) && !h.grid && (!h.mode || h.mode === 'txt2img');
const canUpscale = h => !!h && !isVid(h);
// The current form with the picture's prompt (as Dynamic Prompts picked it, so slots don't re-roll), negative and seed. Four
// rounds of one picture: each keeps the seed and Forge picks a new variation seed (subseed -1); one by one, no batch to run out of memory.
function variations(h) {
  if (!canVary(h)) return;
  if (mode === 'video') return toast('Leave Video first: the form holds Wan’s settings there', 'bad');
  const f = readForm();
  const job = withMode('txt2img', () => snapshot({ prompt: h.prompt, negative: h.negative ?? '', seed: h.seed, subseed: -1,
    subseedStrength: f.subseedStrength > 0 ? f.subseedStrength : 0.15, batch: 1, script: '' }, 4));
  if (!job) return;
  job.body.priv = incog || !!h.incog; // variations of an incognito picture stay incognito
  Object.assign(job, { per: 0, thumb: stillUrl(h), label: `4 variations · seed ${h.seed} · ${h.prompt.slice(0, 60)}` });
  start(job); if (running === job) toast('Making 4 variations…');
}
// Forge's extras upscaler: the one picked in the ▾ menu (store upName / upScale, per browser) while Forge lists it, else the Hires
// fix upscaler when Forge lists it (not a Latent one), else the first that isn't None, Lanczos or Nearest. Scale: the one picked, else 2.
const UP_SCALES = [1.5, 2, 3, 4], UP_MAX = 67e6, UP_BIG = 'That would be too big: 67 megapixels at most. Pick a smaller step.';
function upChoice() {
  const ups = lists.ups, want = store.get('upName'), hr = $('#hrUpscaler').value, s = +store.get('upScale');
  const ok = v => v && v !== 'None' && (ups.length ? ups.includes(v) : !/^Latent/i.test(v));
  return { name: want && ups.includes(want) ? want : ok(hr) ? hr : ups.find(v => !/^(None|Lanczos|Nearest)$/i.test(v)) || ups.find(v => v !== 'None'), scale: UP_SCALES.includes(s) ? s : 2 };
}
const upSize = (h, s) => { const [w, hh] = dims(h); return [w, hh, Math.round(w * s), Math.round(hh * s)]; };
function upscaleJob(h, c = upChoice(), then) {
  if (!canUpscale(h)) return;
  if (!c.name) return toast('Wait until Forge is connected: its list of upscalers is not loaded yet');
  const [, , W, H] = upSize(h, c.scale); if (W * H > UP_MAX) return toast(UP_BIG, 'bad');
  const job = { id: ++qid, kind: 'upscale', url: '/studio/upscale', body: { file: h.file, time: h.time, scale: c.scale, upscaler: c.name, priv: incog || !!h.incog },
    count: 1, per: 0, seed: -1, what: 'Upscale', done: 0, thumb: stillUrl(h), label: `Upscale ×${c.scale} · ${W} × ${H} · ${c.name}`, onDone: then, pageOnly: true };
  start(job); if (running === job) toast(`Upscaling with ${c.name}…`);
}
// The Upscale buttons say the scale one click uses; ▾ (pvUpMore / lbUpMore) opens #upMenu to pick the upscaler and scale.
function upLabel() {
  const c = upChoice();
  for (const b of [$('#pvUp'), $('#lbUp')]) { b.textContent = `Upscale ×${c.scale}`; b.title = `A bigger copy made by Forge's upscaler (${c.name || 'the Hires fix one'}). The picture stays the same, only bigger.`; }
  $('#pvUpMore').hidden = $('#pvUp').hidden; $('#lbUpMore').hidden = $('#lbUp').hidden;
  $('#pvCut').hidden = $('#pvCutMore').hidden = $('#pvUp').hidden; $('#lbCut').hidden = $('#lbCutMore').hidden = $('#lbUp').hidden;
}
function drawUp() {
  const pop = $('#upMenu'), s = upChoice().scale, [w, h, W, H] = upSize(pop.pic, s), big = W * H > UP_MAX;
  $$('#upScale button').forEach(b => { const on = +b.dataset.v === s; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  $('#upSize').textContent = big ? UP_BIG : `${w} × ${h} now, ${W} × ${H} after`; $('#upSize').classList.toggle('bad', big); $('#upGo').disabled = big;
  upLabel();
}
function openUp(btn, h) {
  if (!canUpscale(h)) return;
  if (!lists.ups.length) return toast('Wait until Forge is connected: its list of upscalers is not loaded yet');
  const pop = $('#upMenu'); (btn.closest('dialog') || document.body).append(pop); // inside the open lightbox, else it sits behind it
  fill($('#upName'), lists.ups.filter(v => v !== 'None').map(v => [v]), upChoice().name);
  pop.pic = h; drawUp();
  try { pop.showPopover(); } catch {}
  placePop(pop, btn, true);
}
$('#upName').onchange = e => { store.set('upName', e.target.value); drawUp(); };
$('#upScale').onclick = e => { const b = e.target.closest('[data-v]'); if (b) { store.set('upScale', b.dataset.v); drawUp(); } };
$('#upGo').onclick = () => { const h = $('#upMenu').pic; $('#upMenu').hidePopover(); if ($('#lightbox').open) $('#lightbox').close(); upscaleJob(h); };
$('#pvUpMore').onclick = e => openUp(e.currentTarget, shown);
// Remove background (server.mjs cutout → Rembg in Forge's Python): a new see-through PNG; ▾ (cutMenu) picks the model, per browser.
// birefnet-general: the cleanest edges on anything, but ~10 s a picture on the processor, and Forge downloads it (about 1 GB) the first time
const CUT_MODELS = [['birefnet-general', 'Best quality, any picture (slower)'], ['isnet-anime', 'Anime pictures (fast)'], ['u2net_human_seg', 'Photos of people (fast)'], ['isnet-general-use', 'Anything else (fast)'], ['u2net', 'Anything else (older model)']];
const cutModel = () => { const m = store.get('cutModel'); return CUT_MODELS.some(x => x[0] === m) ? m : 'birefnet-general'; };
function cutJob(h, model = cutModel(), then, soft = false) { // soft: if it fails, the waiting jobs go on (a whole set's stickers)
  if (!canUpscale(h)) return;
  const job = { id: ++qid, kind: 'upscale', busy: 'Removing background…', url: '/studio/rembg', body: { file: h.file, time: h.time, model, priv: incog || !!h.incog },
    count: 1, per: 0, seed: -1, what: 'Cutout', done: 0, thumb: stillUrl(h), label: `Remove background · ${CUT_MODELS.find(x => x[0] === model)[1].toLowerCase()}`, onDone: then, pageOnly: true, ...(soft && { soft }) };
  start(job); if (running === job) toast('Removing the background…');
}
async function openCut(btn, h) {
  if (!canUpscale(h)) return;
  const pop = $('#cutMenu'); (btn.closest('dialog') || document.body).append(pop);
  fill($('#cutModel'), CUT_MODELS.map(([v, t]) => [v, t]), cutModel()); pop.pic = h;
  await loadExtState(); // #cutInstall: is Rembg there?
  try { pop.showPopover(); } catch {}
  placePop(pop, btn, true);
}
$('#cutModel').onchange = e => store.set('cutModel', e.target.value);
$('#cutGo').onclick = () => { const h = $('#cutMenu').pic; $('#cutMenu').hidePopover(); if ($('#lightbox').open) $('#lightbox').close(); cutJob(h); };
$('#pvCut').onclick = () => cutJob(shown);
$('#pvCutMore').onclick = e => openCut(e.currentTarget, shown);
$('#lbCut').onclick = () => { const h = lbItems[lbIndex]; $('#lightbox').close(); cutJob(h); };
$('#lbCutMore').onclick = e => openCut(e.currentTarget, lbItems[lbIndex]);
$('#lbUpMore').onclick = e => openUp(e.currentTarget, lbItems[lbIndex]);
// ---------- Vary (subtle / strong) and Remix: a picture redrawn in Image → Image with its own settings and prompt ----------
// Vary is a queue job with the picture as a one-off start image: the Image → Image editor's own picture and mask stay as they are.
// Settings as "Use all settings" (pnginfo.js), the prompt as Dynamic Prompts picked it (styles are in it already).
const VARY = { subtle: [0.35, 0.5], strong: [0.7, 0.75] }; // denoise: [SD 1.5 / SDXL / unknown type, every other type]
const canRedo = h => !!h && !isVid(h) && !h.grid;
async function vary(h, kind) {
  if (!canRedo(h)) return;
  if (mode === 'video' && kind !== 'remix') return toast('Leave Video first: the form holds Wan’s settings there', 'bad');
  let src; try { src = await window.Inpaint.read(stillUrl(h)); } catch { return toast('Could not read that picture', 'bad'); }
  const r = window.PngInfo.formOf(h.infotext || ''), [width, height] = window.PngInfo.varySize(h.infotext || '', src.w, src.h);
  const fam = family({ ...readForm(), ...r.form }), i2iDenoise = VARY[kind === 'subtle' ? 'subtle' : 'strong'][['sd', 'xl', ''].includes(fam) ? 0 : 1];
  const over = { ...r.form, prompt: h.prompt, negative: h.negative ?? '', seed: -1, subseed: -1, subseedStrength: 0, styles: [], i2iSizeMode: 'size', width, height, i2iResize: '0', i2iDenoise };
  const notes = r.empty ? ['This picture has no settings stored: yours are used'] : r.notes;
  if (kind === 'remix') {
    show('create'); setMode('img2img');
    window.Undo?.mark('Remix of a gallery picture'); writeForm(over); selPreset = null; renderPresets();
    await window.Inpaint.setImage(stillUrl(h)); $('#prompt').focus();
    return toast(['Remix: change the prompt, then press Generate', ...notes].join('. '), notes.length ? 'bad' : '');
  }
  const job = withMode('img2img', () => snapshot({ ...over, batch: 1, script: '', cn: false, fc: false, ld: false }, undefined, src));
  if (!job) return;
  job.body.priv = incog || !!h.incog; // as variations()
  job.label = `Vary ${kind} · ${width} × ${height} · ${h.prompt.slice(0, 60)}`;
  start(job);
  if (notes.length) toast(notes.join('. '), 'bad');
}
// Make it… (Vary menu): the picture made again in Text → Image with its own settings and seed, a few words added to its prompt
// (prompttools.js morePrompt). The form on screen is not changed.
const MORE_NAMES = { cute: 'Cuter', dark: 'Darker', detail: 'More detailed', zoomout: 'Zoomed out' };
function makeMore(h, kind) {
  if (!canVary(h)) return;
  if (mode === 'video') return toast('Leave Video first: the form holds Wan’s settings there', 'bad');
  const r = window.PngInfo.formOf(h.infotext || ''), own = { ...r.form, ...(!r.form.checkpoint && h.model && { checkpoint: h.model }) }, f = { ...readForm(), ...own }; // as fix()
  const seed = typeof r.form.seed === 'number' && r.form.seed >= 0 ? r.form.seed : +h.seed;
  if (!(seed >= 0)) return toast('This picture has no seed stored, so it cannot be made again the same way', 'bad');
  const m = window.PromptTools.more(h.prompt || '', kind, f); if (!m) return;
  if (!m.added) return toast('This picture already asks for that as strongly as Studio can. Change the prompt yourself to go further.');
  const job = withMode('txt2img', () => snapshot({ ...own, prompt: m.prompt, negative: h.negative ?? '', seed, subseed: r.form.subseed ?? -1, subseedStrength: r.form.subseedStrength ?? 0,
    styles: [], batch: 1, script: '', cn: false, fc: false, ld: false }, 1)); // the variation seed too, as finishJob(): one of 4 variations stays that one
  if (!job) return;
  job.body.priv = incog || !!h.incog; // as variations()
  if (h.draft) job.body.draft = h.draft; // a draft's redraw is a draft too, so Finish works on it
  Object.assign(job, { thumb: stillUrl(h), label: `${h.draft ? 'Draft · ' : ''}${MORE_NAMES[kind]} · ${m.prompt.slice(0, 60)}` });
  start(job);
  toast([`${MORE_NAMES[kind]}: added "${m.added}", same seed`, ...r.notes].join('. '), r.notes.length ? 'bad' : '');
}
// Fix face / hands: ADetailer on the picture as it is (its "Skip img2img": nothing else is redrawn), with the ADetailer tab's settings
// from the form and the picture's own settings and prompt, a new seed each press. A new picture (server.mjs generate: from); the source stays.
async function fix(h, what, then) {
  if (!canRedo(h)) return;
  if (mode === 'video') return toast('Leave Video first: the form holds Wan’s settings there', 'bad');
  let src; try { src = await window.Inpaint.read(stillUrl(h)); } catch { return toast('Could not read that picture', 'bad'); }
  const f = readForm(), r = window.PngInfo.formOf(h.infotext || ''), [width, height] = window.PngInfo.varySize(h.infotext || '', src.w, src.h);
  const own = { ...r.form, ...(!r.form.checkpoint && h.model && { checkpoint: h.model }) }, fam = family({ ...f, ...own }), face = what !== 'hands';
  const skip = msg => { toast(msg + (then ? ' Skipped; the next “Then” step still runs.' : ''), 'bad'); then?.([h]); }; // a recipe goes on to Upscale / Remove background
  if (window.AutoExt?.compat(fam, 'adetailer') === 'bad') return skip(`Fix ${face ? 'face' : 'hands'} uses ADetailer, which doesn't work with this picture's model type (${archLabel(fam)}): the result would be black.`);
  if (!withMode('img2img', () => scriptName('ad'))) return skip('ADetailer is not installed in this Forge: open the ADetailer section in Create to install it.');
  const prompt = h.prompt?.trim() ? h.prompt : f.prompt; if (!prompt.trim()) return toast('This picture has no prompt stored: write one first, it guides the fix');
  const over = { ...own, ...Object.fromEntries(Object.entries(f).filter(([k]) => /^ad\d/.test(k))), prompt, negative: h.negative ?? '', seed: -1, subseed: -1, subseedStrength: 0, styles: [],
    batch: 1, script: '', ad: true, adSkip: true, cn: false, fc: false, ld: false, dd: false, i2iSizeMode: 'size', width, height, i2iResize: '0',
    ...(face ? { ad1On: true, ad2On: false, ad1Model: /face/i.test(f.ad1Model) ? f.ad1Model : 'face_yolov8n.pt' } : { ad1On: false, ad2On: true, ad2Model: /hand/i.test(f.ad2Model) ? f.ad2Model : 'hand_yolov8n.pt' }) };
  const job = withMode('img2img', () => snapshot(over, 1, src)); if (!job) return;
  job.body.from = { file: h.file, time: h.time, what: face ? 'face' : 'hands' };
  job.body.priv = incog || !!h.incog; // as variations()
  Object.assign(job, { per: 0, thumb: stillUrl(h), label: `Fix ${face ? 'face' : 'hands'} · ${prompt.slice(0, 60)}`, pageOnly: true,
    onDone: (en, job) => { if (!en.length) toast(face ? 'No face was found in this picture, so nothing was changed' : 'No hands were found in this picture, so nothing was changed'); then?.(en, job); } });
  start(job);
}
// Finish: a draft made again in full: the form it was made with (h.draft over the page's defaults), its seed and its prompt as
// Dynamic Prompts picked it (styles are in it already), one picture. → the job, or null (toast says why).
const canFinish = h => !!h?.draft && !isVid(h) && !h.grid;
function finishJob(h) {
  const ck = { ...noMode(BASE), ...h.draft }.checkpoint;
  if (ck && listed && !lists.models.some(m => m.title.replace(/ \[[0-9a-f]+\]$/, '') === ck)) { toast(`This draft's checkpoint is not installed any more: ${ck}`, 'bad'); return null; }
  const r = window.PngInfo.formOf(h.infotext || '').form;
  const job = withMode('txt2img', () => snapshot({ ...noMode(BASE), ...h.draft, prompt: h.prompt, negative: h.negative ?? '', seed: h.seed,
    subseed: r.subseed ?? -1, subseedStrength: r.subseedStrength ?? 0, styles: [], batch: 1, script: '' }, 1));
  if (!job) return null;
  job.body.priv = incog || !!h.incog;
  Object.assign(job, { per: 0, thumb: stillUrl(h), label: `Finish · seed ${h.seed} · ${h.prompt.slice(0, 60)}` });
  if (h.draft.cn) toast('This draft used ControlNet: Finish uses the control picture in the form now');
  return job;
}
function finish(hs) {
  const jobs = hs.filter(canFinish).map(finishJob).filter(Boolean);
  if (jobs.length < 2) return start(jobs[0]);
  if (queue.length + jobs.length > Q_MAX) return toast(`The queue holds ${Q_MAX} waiting jobs at most: ${plural(jobs.length, 'draft')} don't fit now`, 'bad');
  queue.push(...jobs); pump();
  toast(`Finishing ${plural(jobs.length, 'draft')}${!forgeUp ? '. It starts when Forge is back' : qPaused ? ' (paused: press Resume in Queue)' : ''}`);
}
$('#pvFinish').onclick = () => finish([shown]);
$('#lbFinish').onclick = () => { const h = lbItems[lbIndex]; $('#lightbox').close(); finish([h]); };
$('#selFinish').onclick = () => finish(selected());
// LoRA weight test (a chip's Test button, prompttools.js): four pictures with one seed and the LoRA at each weight, made with the
// form as it is (Draft too), kept unsaved; when they are done they open side by side in Compare, with a Use button each.
const TEST_WEIGHTS = [0.4, 0.6, 0.8, 1];
function testWeights(i) {
  if (mode === 'video') return toast('Leave Video first: a weight test is made of pictures', 'bad');
  const f = readForm(), P = window.PromptTools, t = P.findLoras(f.prompt)[i]; if (!t) return;
  const name = t.name.trim();
  if ($(`#loraChips .lchip[data-i="${i}"]`)?.classList.contains('miss')) return toast(`${name} is not installed: there is nothing to test`, 'bad');
  if (queue.length + TEST_WEIGHTS.length > Q_MAX) return toast(`The queue holds ${Q_MAX} waiting jobs at most: a weight test needs ${TEST_WEIGHTS.length} places`, 'bad');
  const seed = typeof f.seed === 'number' && f.seed >= 0 ? f.seed : Math.floor(Math.random() * 2 ** 32), test = { name, cells: [] };
  for (const w of TEST_WEIGHTS) {
    const job = shot({ prompt: P.setLoraWeight(f.prompt, i, w), seed, batch: 1, script: '' }, 1); if (!job) return;
    const cell = { w, job };
    job.body.autoSave = false; // kept unsaved, like a sheet's cells
    Object.assign(job, { per: 0, label: `${job.body.draft ? 'Draft · ' : ''}Weight test · ${name} ${w} · seed ${seed}`, onDone: en => { cell.entry = en.find(x => !x.grid) || en[0]; }, pageOnly: true });
    test.cells.push(cell);
  }
  tests.push(test); queue.push(...test.cells.map(c => c.job)); pump();
  toast(`Weight test of ${name}: ${plural(test.cells.length, 'picture')} in the queue${!forgeUp ? '. It starts when Forge is back' : qPaused ? ' (paused: press Resume in Queue)' : ''}`);
  if (/\{[^{}]*\|[^{}]*\}/.test(f.prompt)) toast('This prompt has random {a|b} slots: the pictures may differ in more than the weight', 'bad');
}
// From syncDock() and when a dialog closes: a test whose jobs are all done (or stopped, skipped, removed) opens in Compare.
function tickTests() {
  for (const t of [...tests]) {
    if ($('dialog[open]') || !t.cells.every(c => c.entry || (c.job !== running && !queue.includes(c.job)))) continue;
    tests.splice(tests.indexOf(t), 1);
    const made = t.cells.filter(c => c.entry);
    if (made.length >= 2) openCompare(made.map(c => c.entry), { name: t.name, weights: made.map(c => c.w) });
    else toast(`Weight test of ${t.name} stopped: ${plural(made.length, 'picture')} made`, 'bad');
  }
}
addEventListener('close', () => setTimeout(() => { tickTests(); window.Sets?.tick(); }), true);
$('#draft').checked = store.get('draft') === '1';
$('#draft').onchange = e => {
  store.set('draft', e.target.checked ? '1' : '0');
  const f = readForm(); if (e.target.checked && !f.hr && !f.ad) noteAt(e.target.closest('label').getBoundingClientRect(), 'Draft skips Hires fix and ADetailer for a quick look: switch one of them on, or Draft has nothing to skip', 'spark', true, 6000);
};
$('#pvVary').onclick = () => variations(shown);
$('#pvUp').onclick = () => upscaleJob(shown);
$('#lbVary').onclick = () => { const h = lbItems[lbIndex]; $('#lightbox').close(); variations(h); };
$('#lbUp').onclick = () => { const h = lbItems[lbIndex]; $('#lightbox').close(); upscaleJob(h); };
async function progress() {
  try {
    const p = await api('/sdapi/v1/progress'); if (!busy) return; // a late answer must not overwrite "Done"
    const pct = Math.round((p.progress || 0) * 100), st = p.state || {}, ms = Date.now() - tImg, v = curWhat === 'Clip' && window.Video;
    // a clip: its frames and size, and the time left from the last clip like it (Forge's guess leaves out model loading and decoding)
    const left = (v && v.eta(ms)) ?? (p.eta_relative && (!v || st.sampling_step > 0) ? Math.round(p.eta_relative) : 0); // Forge's guess is wild while models load
    $('#bar').style.width = pct + '%'; document.body.style.setProperty('--p', pct / 100); document.title = `${pct ? pct + '%' : 'Starting'} · Forge Studio`; // --p: the Generate button's fill and the line under the picture
    document.body.classList.toggle('warm', !pct); // no steps yet: the bars sweep back and forth instead of sitting at 0
    // before the first step Forge loads the model and reads the prompt (step 0/0); after the last one it turns the result into a picture
    const n = st.sampling_steps || 0, at = st.sampling_step || 0, phase = !n || !at ? (ms < 2500 ? 'starting' : 'getting ready: loading the model and reading the prompt') : at >= n && pct >= 99 ? 'finishing the picture' : `step ${at}/${n}`;
    liveTxt = `${curHead || `${curWhat} ${curJob}`} · ${st.job === 'comfy' ? p.textinfo || '' : `${v ? v.what() + ' · ' : ''}${phase}`}${left ? ` · ~${dur(left * 1000)} left` : ''}`; tick();
    window.Lapse?.frame(p.current_image, st); miniLive(p.current_image, pct);
    if (p.current_image && !pinned) { $('#previewImg').src = 'data:image/png;base64,' + p.current_image; $('#previewImg').dataset.file = ''; $('#previewImg').hidden = false; $('#previewVid').hidden = true; $('#previewEmpty').hidden = true; }
  } catch {}
}
// ---------- the mini viewer: on any page but Create, while pictures are made, a corner card shows the one taking shape, how far
// its group is (a Story, Draw all in Manga, Pick from 9…) and the last ones made, so a long run never looks stuck ----------
const ml = { group: null, thumbs: [], hid: false, title: '' };
const mlGroup = j => j?.set?.id || (j?.manga ? 'manga' : j?.id);
function mlAdd(job, entries) {
  if (mlGroup(job) !== ml.group) return;
  for (const en of entries) if (!en.grid) ml.thumbs.push(stillUrl(en));
  $('#mlThumbs').innerHTML = ml.thumbs.slice(-6).map(u => `<img src="${esc(u)}" alt="">`).join('');
  $('#mlImg').src = ml.thumbs.at(-1) || ''; // until the next one shows its first steps
}
function miniLive(img, pct) {
  const box = $('#miniLive'), next = running || (!qPaused && forgeUp && queue[0]);
  if (next && mlGroup(next) !== ml.group) Object.assign(ml, { group: mlGroup(next), thumbs: [], hid: false }), $('#mlThumbs').innerHTML = '', $('#mlImg').removeAttribute('src');
  box.hidden = !next || ml.hid || $('.view.on')?.id === 'create'; if (box.hidden) return;
  const left = [running, ...queue].filter(j => j && mlGroup(j) === ml.group).reduce((s, j) => s + Math.max(0, j.count - j.done), 0), made = ml.thumbs.length;
  $('#mlTitle').textContent = next.label || next.what || 'Picture';
  $('#mlStep').textContent = (made + left > 1 ? `Picture ${made + 1} of ${made + left}` : 'Making it') + (running ? (pct ? ` · ${pct}%` : ' · starting') : ' · next one starting');
  if (img) $('#mlImg').src = 'data:image/png;base64,' + img;
  if (mlAt) mlPlace(); // shown again, or taller now (thumbnails, a second line): where it was left, and on screen
}
$('#mlPic').onclick = () => show('create');
$('#mlHide').onclick = () => { ml.hid = true; $('#miniLive').hidden = true; };
// Small (only the title line) and where it was dragged to are remembered; the place is kept as the distance from the bottom-right corner.
const mlMin = on => { $('#miniLive').classList.toggle('min', on); $('#mlMin').setAttribute('aria-expanded', !on);
  for (const a of ['title', 'aria-label']) $('#mlMin').setAttribute(a, on ? 'Show the picture' : 'Make it small'); localStorage.setItem('studio.mlMin', on ? '1' : ''); mlPlace(); };
$('#mlMin').onclick = () => mlMin(!$('#miniLive').classList.contains('min'));
let mlAt = null; try { mlAt = JSON.parse(localStorage.getItem('studio.mlPos')); } catch {}
function mlPlace() { // on screen whatever the window size
  const b = $('#miniLive'); if (!mlAt || b.hidden) return void (b.style.right = b.style.bottom = '');
  b.style.right = Math.max(4, Math.min(innerWidth - b.offsetWidth - 4, mlAt.r)) + 'px'; b.style.bottom = Math.max(4, Math.min(innerHeight - b.offsetHeight - 4, mlAt.b)) + 'px';
}
$('#mlBar').addEventListener('pointerdown', e => {
  if (e.button || e.target.closest('button')) return;
  const bar = e.currentTarget, b = $('#miniLive'), r = b.getBoundingClientRect(), x = e.clientX, y = e.clientY, R = innerWidth - r.right, B = innerHeight - r.bottom;
  bar.setPointerCapture(e.pointerId); b.classList.add('drag'); e.preventDefault();
  const move = ev => { mlAt = { r: R - (ev.clientX - x), b: B - (ev.clientY - y) }; mlPlace(); };
  const up = () => { bar.removeEventListener('pointermove', move); b.classList.remove('drag'); if (mlAt) localStorage.setItem('studio.mlPos', JSON.stringify(mlAt)); };
  bar.addEventListener('pointermove', move); bar.addEventListener('pointerup', up, { once: true }); bar.addEventListener('pointercancel', up, { once: true });
});
$('#mlBar').ondblclick = e => { if (e.target.closest('button')) return; mlAt = null; localStorage.removeItem('studio.mlPos'); mlPlace(); };
addEventListener('resize', () => mlPlace());
if (localStorage.getItem('studio.mlMin')) mlMin(true);
$('#generate').onclick = generate;
$('#generate').oncontextmenu = e => { e.preventDefault(); setForever(!forever); };
$('#forever').onclick = () => setForever(!forever);
// Stop: the running job ends; waiting jobs pause until Resume (nothing starts by surprise).
$('#stop').onclick = () => {
  stopReq = true; qPaused = queue.length > 0; forever = false;
  api('/sdapi/v1/interrupt', { method: 'POST' }).catch(() => {});
  toast(qPaused ? `Stopped. ${plural(queue.length, 'job')} waiting: Resume or Clear them in Queue` : 'Stopping…'); syncDock();
};

// When a batch ends while you are elsewhere: tab title, soft chime, optional desktop notification (Settings).
const away = () => document.hidden || !document.hasFocus();
function chime() {
  try {
    const ac = new AudioContext(), t = ac.currentTime;
    for (const [hz, at] of [[660, 0], [880, .16]]) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.frequency.value = hz; o.connect(g).connect(ac.destination);
      g.gain.setValueAtTime(0, t + at); g.gain.linearRampToValueAtTime(.12, t + at + .02); g.gain.exponentialRampToValueAtTime(.0001, t + at + .7);
      o.start(t + at); o.stop(t + at + .75);
    }
    setTimeout(() => ac.close(), 1500);
  } catch {}
}
function announce(msg) {
  if (!away()) return;
  document.title = `✓ ${msg} · Forge Studio`;
  if (store.get('chime', '1') === '1') chime();
  if (store.get('notify') === '1' && window.Notification?.permission === 'granted') try { new Notification('Forge Studio', { body: msg, icon: 'logo.png' }); } catch {}
}
for (const [target, ev] of [[window, 'focus'], [document, 'visibilitychange']]) target.addEventListener(ev, () => { if (!busy && !away()) document.title = 'Forge Studio'; });

// ---------- preview, recent strip, saving ----------
const unsaved = () => D.history.filter(h => h.saved === false); // auto-save off: kept in Studio's "unsaved" folder until it is closed
// Closing or reloading the tab with unsaved pictures or work that would be lost: the browser asks first (in its own words). Lost: jobs
// that live in this page only (and every job when the kept ones belong to another tab). A running round ends in the gallery anyway.
const workLost = () => !qReady || qHeld ? !!(running || queue.length) : queue.some(j => !forDisk(j)) || (!!running && !forDisk(running));
addEventListener('beforeunload', e => {
  askedAt = unsaved().length && navigator.userActivation?.hasBeenActive ? Date.now() : 0; // a page nobody clicked or typed in: the browser closes it without asking
  if (unsaved().length || workLost()) { e.preventDefault(); e.returnValue = ''; }
});
function showResult(en) {
  if (!pinned) shown = en; stripItems = [en, ...stripItems.filter(x => x !== en)].slice(0, 30);
  drawImages();
}
// A new picture that looks broken (corrupt.js: black, rainbow noise, glitter): Forge's model got damaged in memory. At most once
// per Forge start (forgeInfo.since changes when Forge restarts). With Settings → Forge "Fix broken pictures by itself" (on by default, per browser) and a
// Forge that Studio started: → true, and run() restarts Forge and makes that picture again, once per job; otherwise it asks.
// Never deletes the picture.
let brokenFor = null;
async function checkBroken(en, job) {
  const boot = `${forgeInfo.state} ${forgeInfo.since}`;
  if (!window.Corrupt || brokenFor === boot) return;
  try {
    const img = new Image(); img.src = stillUrl(en); await new Promise((ok, bad) => { img.onload = ok; img.onerror = bad; }); // not decode(): in a hidden tab it can wait until you look at it, and the queue with it
    const W = img.naturalWidth, H = img.naturalHeight, c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
    c.width = W; c.height = H; x.drawImage(img, 0, 0);
    const s = window.Corrupt.shrink(x.getImageData(0, 0, W, H).data, W, H);
    if (!window.Corrupt.brokenLook(s.px, s.w, s.h) || brokenFor === boot || $('#askDlg').open) return;
  } catch { return; }
  brokenFor = boot;
  if (job && !job.fixed && forgeInfo.managed && store.get('autoFix', '1') === '1') { job.fixed = true; return true; }
  const msg = 'This picture looks broken — Forge’s model probably got corrupted in memory. Restarting Forge fixes it.';
  if (!forgeInfo.managed) ask(msg + ' Studio did not start this Forge, so close Forge’s own window and start it again.', { title: 'Forge needs a restart', ok: 'OK' });
  else ask(msg + (job?.fixed ? ' (Studio already restarted it once for this job.)' : ''), { title: 'Forge needs a restart', ok: 'Restart Forge' }).then(y => y && $('#sForgeRestart').onclick());
  return false;
}
function drawPreview() {
  const en = shown, n = unsaved().length, img = $('#previewImg'), vid = $('#previewVid'), uns = en?.saved === false;
  if (en && img.dataset.file !== en.file) { img.dataset.file = en.file; img.src = stillUrl(en); $('#previewEmpty').hidden = true; }
  if (isVid(en) && vid.dataset.file !== en.file) { vid.dataset.file = en.file; vid.poster = stillUrl(en); vid.src = imgUrl(en.file, en.time); }
  img.classList.toggle('cut', !!en?.cutout); img.hidden = isVid(en); vid.hidden = !isVid(en); if (!isVid(en) && vid.dataset.file) { vid.dataset.file = ''; vid.removeAttribute('src'); vid.load(); }
  $('#previewBadge').hidden = !uns && !en?.incog && !en?.draft; $('#previewBadge').textContent = [en?.draft && 'Draft', en?.incog ? 'Incognito' : uns && 'Unsaved'].filter(Boolean).join(' · '); $('#previewBadge').classList.toggle('incog', !!en?.incog);
  $('#pvSave').hidden = !uns; $('#pvFull').hidden = !en; $('#pvSend').hidden = !en; $('#pvVaryRow').hidden = $('#pvFixRow').hidden = !canRedo(en); $('#pvVary').hidden = !canVary(en); $('#pvMoreRow').hidden = !canVary(en); $('#pvFinish').hidden = !canFinish(en); $('#pvUp').hidden = !canUpscale(en); $('#pvSend [data-send="chain"]').hidden = !isVid(en); $('#pvSend [data-send="expand"]').hidden = isVid(en); upLabel();
  $('#pvSaveAll').hidden = n < (uns ? 2 : 1); $('#pvSaveAll').textContent = `Save all unsaved (${n})`;
  const ng = unsaved().filter(h => !isVid(h)).length; $('#pvGrid').hidden = ng < 2; $('#pvGrid').textContent = `Save as grid (${ng})`;
  $('#pvClearUnsaved').hidden = !n; $('#pvClearUnsaved').textContent = `Delete unsaved (${n})…`;
  liveBtn(); requestAnimationFrame(() => firstLook('pvLive', 'pvFinish', 'pvSaveAll', 'pvGrid', 'surpriseMore'));
  const at = stripItems.indexOf(en); $('#pvPrev').hidden = at < 1; $('#pvNext').hidden = at < 0 || at >= stripItems.length - 1;
  $('#previewInfo').textContent = !en ? '' : uns ? (en.incog ? 'Incognito: not saved. Deleted when Studio closes.' : 'Not saved yet. It disappears when Studio closes.')
    : [(en.file === justSaved ? 'Saved ✓ ' : '') + fileName(en.file), en.draft && 'Draft', `seed ${en.seed}`, isVid(en) && `${en.frames} frames, ${+((en.frames - 1) / en.fps).toFixed(2)} s`, en.secs && `made in ${dur(en.secs * 1000)}`].filter(Boolean).join(' · ');
  $('#strip').innerHTML = stripItems.map((h, i) =>
    `<button class="thumb${h.cutout ? ' cut' : ''}${h.saved === false ? ' unsaved' : ''}${h.draft ? ' draft' : ''}${h.incog ? ' incog' : ''}${isVid(h) ? ' vid' : ''}" data-i="${i}"${h === en ? ' aria-current="true"' : ''} title="${isVid(h) ? 'Video · ' : ''}Seed ${esc(h.seed)}${h.incog ? ' · incognito' : h.saved === false ? ' · not saved yet' : ''}"><img loading="lazy" src="${stillUrl(h)}" alt="Recent ${isVid(h) ? 'video' : 'image'}"></button>`).join('');
  window.Poses?.drawPreview(); // poses.js: the "Redraw in …" button of the two-step pose route
}
// Redraw every place that shows gallery entries (after a new image, a save, a favorite…).
function drawImages() {
  drawPreview();
  if (thumbKey(presetThumbs()) !== thumbSig) renderPresets(); // a new picture of a preset, a removed or saved (moved) one
  if ($('#gallery').classList.contains('on')) renderGallery();
  if ($('#lightbox').open) drawLb();
}
// Save button: the server moves the file into the save folder, so the entry gets a new path.
async function saveImage(h, quiet) {
  try {
    const old = h.file;
    Object.assign(h, await api('/studio/save', { method: 'POST', body: { file: h.file, time: h.time } }));
    justSaved = h.file; if (h.file !== old) window.Manga?.moved(old, h); // a manga panel follows its picture to your folder
    if (!quiet) { toast(`Saved ✓ ${fileName(h.file)}`); drawImages(); }
    return true;
  } catch (e) { toast('Could not save: ' + e.message, 'bad'); return false; }
}
async function saveAll() {
  let n = 0;
  for (const h of unsaved().reverse()) if (await saveImage(h, true)) n++; else break; // oldest first, so numbered names follow the order they were made
  if (n) toast(`Saved ✓ ${plural(n, 'image')}`);
  drawImages();
}
$('#pvSave').onclick = () => saveImage(shown);
// The last frame of a video as a PNG data URL ("Continue": chain clips).
async function lastFrame(url) {
  const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = url;
  await new Promise((ok, bad) => { v.onloadedmetadata = ok; v.onerror = bad; });
  v.currentTime = Math.max(0, v.duration - 0.001);
  await new Promise((ok, bad) => { v.onseeked = ok; v.onerror = bad; });
  const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
  c.getContext('2d').drawImage(v, 0, 0); v.removeAttribute('src'); v.load();
  return c.toDataURL('image/png');
}
let chainFrom = null; // Continue: { time: the clip it goes on from, img: its last frame as the start image }. Another or a changed start image: no link (snapshot)
// "Use in Image → Image / Inpaint" under the preview and in an open image.
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-send]'); if (!b) return;
  const h = b.closest('#lightbox') ? lbItems[lbIndex] : shown; if (!h) return;
  if ($('#lightbox').open) $('#lightbox').close();
  if (b.dataset.send === 'pose') return window.Poses.openCopy(stillUrl(h)); // poses.js: copy its pose
  if (b.dataset.send === 'last') return window.Video.useAsLast(stillUrl(h)); // video.js: First + last frame
  const chain = b.dataset.send === 'chain', grow = b.dataset.send === 'expand', mode = chain ? 'video' : grow ? 'inpaint' : b.dataset.send;
  let src = stillUrl(h);
  if (chain) try { src = await lastFrame(imgUrl(h.file, h.time)); } catch { return toast('Could not read the last frame of that video', 'bad'); }
  show('create'); setMode(mode); if (mode === 'video') window.Video.wantImage();
  const was = window.Inpaint.image(); await window.Inpaint.setImage(src);
  if (chain && window.Inpaint.image() !== was) chainFrom = { time: h.time, img: window.Inpaint.image() };
  $('#initCard').scrollIntoView({ behavior: grow ? 'instant' : 'smooth', block: 'start' });
  if (grow) return window.Inpaint.openExpand(); // inpaint.js: the sides to add
  landed('#initCard', chain ? 'Last frame set as the start image: Generate makes the next clip' : `Start image set: ${MODES[mode]}`);
});
// Vary / Remix under the preview and in an open image
document.addEventListener('click', e => {
  const b = e.target.closest('[data-vary]'); if (!b) return;
  const h = b.closest('#lightbox') ? lbItems[lbIndex] : shown; if (!h) return;
  if ($('#lightbox').open) $('#lightbox').close();
  vary(h, b.dataset.vary);
});
// Fix face / hands / a spot under the preview and in an open image
document.addEventListener('click', e => {
  const b = e.target.closest('.libmenu [data-fix]'); if (!b) return; // only the Vary menus: the settings check's own fix buttons also carry data-fix
  const h = b.closest('#lightbox') ? lbItems[lbIndex] : shown; if (!h) return;
  if ($('#lightbox').open) $('#lightbox').close();
  if (b.dataset.fix === 'spot') return window.Spot?.open(h); // spot.js: its own dialog
  fix(h, b.dataset.fix);
});
// Make it… under the preview and in an open image
document.addEventListener('click', e => {
  const b = e.target.closest('.libmenu [data-more]'); if (!b) return;
  const h = b.closest('#lightbox') ? lbItems[lbIndex] : shown; if (!h) return;
  if ($('#lightbox').open) $('#lightbox').close();
  makeMore(h, b.dataset.more);
});
(window.COMMANDS ||= []).push({ name: 'Make this picture cuter, darker, more detailed or zoomed out', hint: 'Vary menu → Make it', keys: 'make it more cute dark detail zoom out same seed', run: () => {
  show('create'); if (!canVary(shown)) return toast('Make a picture in Text → Image first');
  requestAnimationFrame(() => { const b = $('#pvVaryRow .menubtn'); b.scrollIntoView({ block: 'center' }); b.click(); }); } }); // after show() puts the scroll back
$('#pvSaveAll').onclick = saveAll;
$('#previewImg').onclick = $('#previewVid').onclick = () => { if (shown) openLb(shown, D.history); };
$('#previewImg').onerror = e => { e.target.removeAttribute('src'); $('#previewEmpty').hidden = false; };
// Back to live: shown while an older picture is pinned during a job; the newest picture at once, the live preview at the next poll
function liveBtn() { $('#pvLive').hidden = !(pinned && busy); }
$('#pvLive').onclick = () => { pinned = false; if (stripItems[0]) shown = stripItems[0]; drawPreview(); progress(); };
$('#strip').onclick = e => { const b = e.target.closest('.thumb'); if (b) { shown = stripItems[+b.dataset.i]; pinned = busy; drawPreview(); } };
// ← / → (buttons on the picture, or the arrow keys on Create): step through the recent strip; the strip runs newest to oldest, left to right.
function stepPreview(d) {
  const i = stripItems.indexOf(shown) + d; if (i < 0 || i >= stripItems.length) return;
  shown = stripItems[i]; pinned = busy; drawPreview(); $('#strip [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
$('#pvPrev').onclick = () => stepPreview(-1);
$('#pvNext').onclick = () => stepPreview(1);
// Save as grid: the pictures (oldest first, videos left out) side by side in one PNG, made like a character sheet (server.mjs sheet),
// then saved. Cells at most 512 px on their long side, 12 px gaps, no side over 8192 px; white, whatever the theme.
async function saveGrid(list) {
  const hs = list.filter(h => !isVid(h)).sort((a, b) => a.time < b.time ? -1 : 1); if (hs.length < 2) return;
  try {
    const imgs = await Promise.all(hs.map(h => new Promise((ok, bad) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => bad(new Error('A picture could not be read')); im.src = stillUrl(h); })));
    const GAP = 12, cols = Math.ceil(Math.sqrt(hs.length)), rows = Math.ceil(hs.length / cols);
    const iw = Math.max(...imgs.map(i => i.naturalWidth)), ih = Math.max(...imgs.map(i => i.naturalHeight));
    const sc = Math.min(512 / Math.max(iw, ih), (8192 - GAP) / (cols * (iw + GAP)), (8192 - GAP) / (rows * (ih + GAP)));
    const cw = Math.floor(iw * sc), ch = Math.floor(ih * sc), cv = document.createElement('canvas'), cx = cv.getContext('2d');
    cv.width = GAP + cols * (cw + GAP); cv.height = GAP + rows * (ch + GAP);
    cx.fillStyle = '#ffffff'; cx.fillRect(0, 0, cv.width, cv.height);
    imgs.forEach((im, n) => { const k = Math.min(cw / im.naturalWidth, ch / im.naturalHeight), w = im.naturalWidth * k, h = im.naturalHeight * k;
      cx.drawImage(im, GAP + (n % cols) * (cw + GAP) + (cw - w) / 2, GAP + Math.floor(n / cols) * (ch + GAP) + (ch - h) / 2, w, h); });
    const en = await api('/studio/sheet', { method: 'POST', body: { png: cv.toDataURL('image/png'), title: `Grid of ${hs.length} pictures`, seed: hs[0].seed, model: hs[0].model, priv: incog || hs.some(h => h.incog) } });
    D.history.unshift(en);
    if (en.saved === false && !en.incog) await saveImage(en, true);
    showResult(en); toast(en.error || (en.incog ? 'Grid made ✓ (incognito: not saved)' : `Grid saved ✓ ${fileName(en.file)}`), en.error ? 'bad' : '');
  } catch (e) { toast('Could not make the grid: ' + e.message, 'bad'); }
}
$('#pvGrid').onclick = () => saveGrid(unsaved());
$('#pvClearUnsaved').onclick = async () => {
  const inManga = window.Manga?.used() || new Set(), all = unsaved(), hs = all.filter(h => !inManga.has(h.file)), kept = all.length - hs.length; // a manga's panels keep theirs
  if (!hs.length) return toast(kept ? `The ${plural(kept, 'unsaved picture')} ${kept > 1 ? 'are' : 'is'} in a manga's panels, so ${kept > 1 ? 'they stay' : 'it stays'}` : 'Nothing unsaved');
  if (!await ask(`${plural(hs.length, 'unsaved picture')} will be deleted. They were never saved to your folder, so they are gone for good.${kept ? ` The ${plural(kept, 'one')} in a manga's panels ${kept > 1 ? 'stay' : 'stays'}.` : ''}`, { title: 'Delete all unsaved?', ok: 'Delete', danger: true })) return;
  const r = await bulk('recycle', hs); if (!r) return;
  dropGone(r.gone); if (!shown) shown = D.history[0] || null; drawImages(); toast(`${plural(r.done, 'unsaved picture')} deleted`);
  if (r.failed.length) toast(`Not deleted: ${someNames(r.failed)}${r.why ? ` (${r.why})` : ''}`, 'bad');
};

const AUTOSAVE_TIP = $('#autoSave').closest('label').title;
function syncAutoSave() { // off and locked while incognito (the server keeps it off); back as it was when switched off
  for (const b of [$('#autoSave'), $('#sAutoSave')]) { b.checked = D.settings.autoSave !== false; b.disabled = incog; b.closest('label').title = incog ? 'Off while incognito' : b.id === 'autoSave' ? AUTOSAVE_TIP : ''; }
}
$('#autoSave').onchange = $('#sAutoSave').onchange = async e => {
  D.settings.autoSave = e.target.checked; syncAutoSave();
  try { if (await persist('settings')) toast(e.target.checked ? 'Auto-save on' : 'Auto-save off: press Save on the images you want to keep'); }
  catch (err) { toast('Could not change that: ' + err.message, 'bad'); }
};

// ---------- gallery ----------
function galleryItems() {
  const q = $('#gSearch').value.toLowerCase();
  const fl = window.GalFilter, on = fl.active(gF), now = new Date();
  const list = D.history.filter(h => (gFilter === 'all' || (gFilter === 'fav' ? h.fav : gFilter === 'video' ? isVid(h) : gFilter === 'draft' ? !!h.draft : h.saved === false)) && (!gAlbum || h.albums?.includes(gAlbum))
    && (!q || (h.prompt + ' ' + h.preset + ' ' + modeName(h) + ' ' + (picTags.get(h.file) || '')).toLowerCase().includes(q)) && (!on || fl.match(h, gF, sizeOf(h), now, whoOf(h)))
    && (!gSimilar || gSimilar.rank.has(h.file)));
  return gSimilar ? list.sort((a, b) => gSimilar.rank.get(a.file) - gSimilar.rank.get(b.file)) : list;
}
// The character cards a picture shows: kept with it (server.mjs), else worked out from its prompt (cards.js whoIn) for older
// pictures, once per change of the cards; never written back.
let whoMemo = new WeakMap(), whoRev = null;
function whoOf(h) {
  if (h.chars) return h.chars;
  if (!window.Cards) return [];
  const rev = `${D.rev?.characters}`; if (rev !== whoRev) { whoRev = rev; whoMemo = new WeakMap(); }
  if (!whoMemo.has(h)) whoMemo.set(h, window.Cards.whoIn(h.prompt, D.characters));
  return whoMemo.get(h);
}
const charName = c => D.characters?.find(x => x.id === c.id)?.name || c.name; // the card's name now, else the one stored (a deleted card)
// A card's Pictures button (cards.js): the gallery with only that character's pictures.
function showCharacter(id) {
  gF = { ...window.GalFilter.BLANK, char: id }; gAlbum = ''; $('#gSearch').value = ''; setGFilter('all');
  $('#gFilters').hidden = false; $('#gFilterBtn').setAttribute('aria-expanded', true);
  show('gallery');
}
const modeName = h => h.mode && h.mode !== 'txt2img' ? MODES[h.mode] || '' : ''; // older entries have no mode: text to image
const sizeOf = h => h.w || /Size: \d+x\d+/.test(h.infotext || '') ? dims(h) : null; // null: no size stored
const dims = h => { if (h.w) return [h.w, h.h]; const m = /Size: (\d+)x(\d+)/.exec(h.infotext || ''); return m ? [+m[1], +m[2]] : [3, 4]; };
function dayOf(time) {
  const d = new Date(time), now = new Date(), mid = x => new Date(x.getFullYear(), x.getMonth(), x.getDate());
  const ago = Math.round((mid(now) - mid(d)) / 864e5);
  return ago === 0 ? 'Today' : ago === 1 ? 'Yesterday'
    : d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', ...(d.getFullYear() !== now.getFullYear() && { year: 'numeric' }) });
}
// A gallery picture that won't load may have been deleted in Explorer: ask Studio to forget missing files, then redraw.
let missTimer = 0;
$('#grid').addEventListener('error', e => {
  if (e.target.tagName !== 'IMG' || missTimer) return;
  missTimer = setTimeout(async () => {
    try { const { gone } = await api('/studio/forget-missing', { method: 'POST', body: {} });
      if (gone.length) { const g = new Set(gone); D.history = D.history.filter(h => !g.has(h.file)); gSel.forEach(h => g.has(h.file) && gSel.delete(h)); renderGallery(); drawImages();
        toast(`${gone.length} picture${gone.length > 1 ? 's were' : ' was'} deleted outside Studio, so ${gone.length > 1 ? 'they are' : 'it is'} gone from the gallery`); } }
    catch {} finally { setTimeout(() => { missTimer = 0; }, 2000); }
  }, 300);
}, true);
// Date headings fold: a click folds or opens that day (remembered). Days past the newest ~300 pictures start folded.
// In a search, filter or album the folds are for that view only (everything starts by the same rule) and are not remembered.
const DAY_PAGE = 300; let dayShown = {}, dayView = '', viewOpen = {}; // dayShown: day → tiles drawn so far (Show more adds a page)
const plainView = () => gFilter === 'all' && !gAlbum && !gSimilar && !$('#gSearch').value.trim() && !window.GalFilter.active(gF);
const foldsNow = () => plainView() ? gOpen : viewOpen;
let gOpen = {}; try { gOpen = JSON.parse(localStorage.getItem('studio.galDays') || '{}'); } catch {}
const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
function renderGallery() {
  const n = unsaved().length;
  if (!n && gFilter === 'unsaved') { setGFilter('all'); if (selNote) { gSel.clear(); selNote = ''; } } // "Delete unsaved…" picks that got saved meanwhile: not picked any more
  $('#gUnsaved').hidden = $('#gSaveAll').hidden = $('#gClearUnsaved').hidden = !n; $('#gUnsaved').textContent = `Unsaved (${n})`; $('#gSaveAll').textContent = `Save all unsaved (${n})`;
  $('#gClearUnsaved').textContent = `Delete unsaved (${n})…`;
  const drafts = D.history.some(h => h.draft); $('#gDrafts').hidden = !drafts; if (!drafts && gFilter === 'draft') setGFilter('all');
  drawFilters();
  const all = galleryItems(), days = new Map(), q = $('#gSearch').value;
  // by day; Find similar: one list in its own order. Folded days draw no tiles, so thousands of pictures stay quick.
  all.forEach((h, i) => { const k = gSimilar ? 'alike' : dayKey(h.time); let d = days.get(k); if (!d) days.set(k, d = { label: gSimilar ? 'Most alike first' : dayOf(h.time), list: [] }); d.list.push([h, i]); });
  const view = JSON.stringify([gFilter, gAlbum, gSimilar, q, gF]); if (view !== dayView) { dayView = view; dayShown = {}; viewOpen = {}; }
  const folds = foldsNow(); let before = 0;
  $('#grid').innerHTML = [...days].map(([k, { label, list }]) => {
    const open = gSimilar || (folds[k] ?? before < DAY_PAGE), n = Math.min(list.length, dayShown[k] || DAY_PAGE), left = list.length - n; before += list.length;
    const count = `<span>${list.every(([h]) => isVid(h)) ? plural(list.length, 'video') : plural(list.length, 'picture')}</span>`;
    return (gSimilar ? `<h3 class="day">${esc(label)}${count}</h3>`
      : `<h3 class="day"><button type="button" class="dayfold" data-day="${k}" aria-expanded="${open}" title="${open ? 'Fold this day' : 'Show this day'}">${icon('down')}${esc(label)}${count}</button></h3>`)
      + (!open ? '' : `<div class="grid">${list.slice(0, n).map(tile).join('')}</div>`
        + (left ? `<div class="row daymore"><button class="ghost sm" type="button" data-daymore="${k}">Show ${Math.min(left, DAY_PAGE)} more (${left} left this day)</button></div>` : ''));
  }).join('');
  $('#gCount').textContent = all.length ? plural(all.length, 'picture') : '';
  $('#gEmpty').hidden = all.length > 0;
  const nf = window.GalFilter.active(gF); $('#gEmptyClear').hidden = !nf;
  $('#gEmptyTitle').textContent = q ? 'Nothing matches that' : nf ? 'No pictures match those filters' : gFilter === 'fav' ? 'No favorites yet' : gFilter === 'video' ? 'No videos yet' : gAlbum ? 'This album is empty' : 'Nothing here yet';
  $('#gEmptyText').textContent = q ? 'Try a different word, or clear the search.' : nf ? 'Change the filters, or clear them to see everything again.' : gFilter === 'fav' ? 'Press the heart on an image to keep it here.'
    : gFilter === 'video' ? 'Make one in Create → Video, or press “Animate” under a picture.' : gAlbum ? `Press Select, pick pictures, then Album… → Add to “${gAlbum}”.` : 'Every picture you make lands here, newest first. Right-click one for everything you can do with it.';
  $('#gEmptyGo').hidden = !!(q || nf || gAlbum || ['fav', 'video'].includes(gFilter));
  drawAlbums(); drawSel(); window.Pics?.pull(); // pics.js: the tags for the search (once per 30 s at most)
  if (document.activeElement !== $('#gSize')) $('#gSize').value = parseInt(getComputedStyle($('#grid')).getPropertyValue('--gh')) || 250; // the stored size, or the default for this width
}
function tile([h, i]) { const [w, hh] = dims(h); return (
    `<figure data-i="${i}" tabindex="0" data-tint="${MODES[h.mode] ? h.mode : 'txt2img'}" class="${isVid(h) ? 'vid' : ''}${gSel.has(h) ? ' sel' : ''}"${isVid(h) ? ` data-file="${esc(h.file)}"` : ''}` +
    `${gSelMode ? ` role="checkbox" aria-checked="${gSel.has(h)}"` : ''} style="--r:${(w / hh).toFixed(3)}" title="${esc([(h.prompt || '').split('\n')[0].slice(0, 140), h.seed != null && 'seed ' + h.seed].filter(Boolean).join(' · '))}"><img loading="lazy" src="${stillUrl(h)}" alt="">` +
    `<span class="tag mode">${MODES[h.mode] || MODES.txt2img}${h.draft ? ' · Draft' : ''}</span>` +
    (isVid(h) ? `<span class="vbadge" data-tint="video">${icon('play')}Video · ${+((h.frames - 1) / h.fps).toFixed(2)} s</span>` : '') +
    (h.incog ? '<span class="badge incog">Incognito</span>' : h.saved === false ? '<span class="badge">Unsaved</span>' : '') +
    `<button class="heart" aria-pressed="${!!h.fav}" aria-label="Favorite" title="Favorite">${icon('heart')}</button>` +
    `<figcaption>${modeName(h) ? `${esc(modeName(h))} · ` : ''}${esc(h.preset)} · seed ${esc(h.seed)}</figcaption></figure>`); }
// Filters row (galfilter.js): a menu for each choice, built from what the gallery holds now, with how many pictures each has.
const SHAPES = { portrait: 'Portrait', landscape: 'Landscape', square: 'Square' }, DATES = { today: 'Today', week: 'Last 7 days', month: 'Last 30 days' };
function setGFilter(f) { gFilter = f; $$('[data-filter]').forEach(x => x.classList.toggle('on', x.dataset.filter === f)); }
function drawFilters() {
  const t = window.GalFilter.tally(D.history, sizeOf, whoOf, gF.char), top = m => [...m].sort((a, b) => b[1].n - a[1].n || a[1].label.localeCompare(b[1].label)).map(([v, x]) => [v, `${x.label} (${x.n})`]);
  const fixed = (m, names) => Object.entries(names).map(([v, l]) => [v, `${l} (${m.get(v)?.n || 0})`]);
  const lists = { model: ['Any model', top(t.model).map(([v, l]) => [v, l.replace(/^.*[\\/]/, '')])], lora: ['Any LoRA', top(t.lora)], mode: ['Any mode', fixed(t.mode, MODES)],
    shape: ['Any shape', fixed(t.shape, SHAPES)], date: ['Any date', Object.entries(DATES)],
    char: ['Any character', top(new Map([...t.char].map(([v, x]) => [v, { ...x, label: charName({ id: v, name: x.label }) }])))], outfit: ['Any outfit', top(t.outfit)], expr: ['Any expression', top(t.expr)] };
  for (const [k, [any, list]] of Object.entries(lists)) {
    if (gF[k] && !list.some(([v]) => v === gF[k])) gF[k] = ''; // its pictures are gone
    const sel = $(`#gFilters [data-f="${k}"]`), html = `<option value="">${any}</option>` + list.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('');
    if (sel.dataset.sig !== html) { sel.dataset.sig = html; sel.innerHTML = html; }
    sel.value = gF[k]; sel.classList.toggle('on', !!gF[k]);
  }
  if (!gF.char) gF.outfit = gF.expr = ''; // outfits and expressions are a character's
  $('#gFilters [data-f="outfit"]').hidden = $('#gFilters [data-f="expr"]').hidden = !gF.char;
  $('#gSimChip').hidden = !gSimilar; if (gSimilar) $('#gSimChip span').textContent = `Similar to ${gSimilar.name}`;
  const n = window.GalFilter.active(gF) + !!gSimilar;
  $('#gFilterBtn span').textContent = n ? `Filters (${n})` : 'Filters'; $('#gFilterBtn').classList.toggle('on', n > 0); $('#gfClear').disabled = !n;
}
function clearFilters() { gF = { ...window.GalFilter.BLANK }; gSimilar = null; renderGallery(); }
$('#gSimChip').onclick = () => { gSimilar = null; renderGallery(); };
$('#gFilterBtn').onclick = () => { const row = $('#gFilters'); row.hidden = !row.hidden; $('#gFilterBtn').setAttribute('aria-expanded', !row.hidden); };
$('#gFilters').onchange = e => { const k = e.target.dataset.f; if (k) { gF[k] = e.target.value; renderGallery(); } };
$('#gfClear').onclick = $('#gEmptyClear').onclick = clearFilters;
// ---------- gallery: albums, Select mode (many at once), compare, thumbnail size ----------
const NEW_ALBUM = ' new', EDIT_ALBUM = ' edit'; // album names never start with a space (server.mjs albumName trims them)
const inAlbum = n => D.history.filter(h => h.albums?.includes(n)).length;
function drawAlbums() {
  const a = D.albums || []; if (gAlbum && !a.includes(gAlbum)) gAlbum = '';
  $('#gAlbum').innerHTML = '<option value="">All pictures</option>' + a.map(n => `<option value="${esc(n)}">${esc(n)} (${inAlbum(n)})</option>`).join('') +
    `<option value="${NEW_ALBUM}"${incog ? ' disabled' : ''}>New album…${incog ? ' (off while incognito)' : ''}</option>` +
    (gAlbum ? `<option value="${EDIT_ALBUM}">Rename or delete “${esc(gAlbum)}”…</option>` : '');
  $('#gAlbum').value = gAlbum;
}
const setAlbum = (h, name, on) => { const a = (h.albums || []).filter(x => x !== name); if (on) a.push(name); if (a.length) h.albums = a; else delete h.albums; }; // as server.mjs does
// POST /studio/bulk with the picked entries' files as they are now. Answers the server's { done, skipped, failed, gone, albums } or null.
async function bulk(op, hs, extra = {}) {
  try {
    const r = await api('/studio/bulk', { method: 'POST', body: { op, files: hs.map(h => ({ file: h.file, time: h.time })), ...extra } });
    D.albums = r.albums; D.rev = { ...D.rev, albums: r.rev?.albums };
    return r;
  } catch (e) { toast(e.message, 'bad'); return null; }
}
async function newAlbum(hs) {
  if (incog) { toast('New albums are off while incognito: the name would be kept'); return ''; }
  const n = (await ask('Name for the new album:', { input: true, title: 'New album', ok: 'Make it', max: 60 }))?.trim(); if (!n) return '';
  const r = await bulk('album-new', hs, { album: n }); if (!r) return '';
  const name = r.albums.at(-1); for (const h of hs) setAlbum(h, name, true);
  return name;
}
async function editAlbum(name) {
  $('#albumTitle').textContent = `Album “${name}”`; $('#albumName').value = name; $('#albumRename').disabled = incog;
  $('#albumHint').textContent = `${plural(inAlbum(name), 'picture')}. Deleting the album keeps its pictures in the gallery.${incog ? ' Renaming is off while incognito.' : ''}`;
  const answer = dlgResult($('#albumDlg')); $('#albumName').select();
  const v = await answer, to = $('#albumName').value.trim();
  if (v === 'rename' && !incog && to && to !== name) {
    if (!await bulk('album-rename', [], { album: name, to })) return;
    for (const h of D.history) if (h.albums?.includes(name)) h.albums = h.albums.map(x => x === name ? to : x);
    gAlbum = to; toast(`Album renamed to “${to}”`);
  } else if (v === 'delete') {
    if (!await ask(`Delete the album “${name}”? Its ${plural(inAlbum(name), 'picture')} stay in the gallery.`, { danger: true })) return;
    if (!await bulk('album-delete', [], { album: name })) return;
    for (const h of D.history) setAlbum(h, name, false);
    gAlbum = ''; toast(`Album “${name}” deleted; its pictures are still in the gallery`);
  }
  renderGallery();
}
$('#gAlbum').onchange = async e => {
  const v = e.target.value;
  if (v === NEW_ALBUM || v === EDIT_ALBUM) {
    e.target.value = gAlbum;
    if (v === EDIT_ALBUM) return editAlbum(gAlbum);
    const n = await newAlbum([]); if (n) { gAlbum = n; toast(`Album “${n}” made: press Select, pick pictures, then Album…`); }
  } else gAlbum = v;
  renderGallery();
};
// Select mode: a click picks a picture instead of opening it, Shift+click the ones between, Esc leaves.
const selected = () => { const on = new Set(galleryItems()); return [...gSel].filter(h => on.has(h)); }; // what is in this view only: not one removed meanwhile, nor one another album, filter or search hides
function setSelMode(on) {
  gSelMode = on; gSel.clear(); gAnchor = null; selNote = '';
  $('#gallery').toggleAttribute('data-sel', on); $('#gSelect').setAttribute('aria-pressed', on); $('#gSelect').classList.toggle('on', on);
  renderGallery();
}
function drawSel() {
  const hs = selected(), n = hs.length;
  $('#selBar').hidden = !gSelMode;
  $('#selCount').textContent = n ? `${n} selected` : 'Click pictures to pick them';
  $('#selNote').textContent = selNote; $('#selNote').hidden = !selNote;
  for (const b of ['#selNone', '#selFav', '#selAlbum', '#selExport', '#selDataset', '#selForget', '#selDelete']) $(b).disabled = !n;
  $('#selFav').innerHTML = icon('heart') + (n && hs.every(h => h.fav) ? 'Unfavorite' : 'Favorite');
  $('#selCmp').disabled = n < 2 || n > 4 || hs.some(isVid); $('#selGrid').disabled = hs.filter(h => !isVid(h)).length < 2;
  $('#selJoin').hidden = !hs.some(isVid); $('#selJoin').disabled = hs.filter(isVid).length < 2; // join.js
  const nd = hs.filter(canFinish).length; $('#selFinish').textContent = `Finish drafts (${nd})`; $('#selFinish').disabled = !nd;
}
function markSel(items = galleryItems()) {
  for (const fg of $$('#grid figure')) { const on = gSel.has(items[+fg.dataset.i]); fg.classList.toggle('sel', on); fg.setAttribute('aria-checked', on); }
  drawSel();
}
function pick(items, i, range) {
  const h = items[i], a = items.indexOf(gAnchor);
  if (range && a >= 0) for (const x of items.slice(Math.min(a, i), Math.max(a, i) + 1)) gSel.add(x);
  else { if (gSel.has(h)) gSel.delete(h); else gSel.add(h); gAnchor = h; }
  markSel(items);
}
// After an action: the entries are already updated in place; the selection empties, Select mode stays on.
function doneSel(msg, r) { gSel.clear(); gAnchor = null; selNote = ''; drawImages(); toast(msg + (r?.skipped ? ` (${r.skipped} no longer in the gallery)` : '')); }
function dropGone(files) { // entries the server took out of the gallery
  const gone = new Set(files), out = h => gone.has(h.file);
  D.history = D.history.filter(h => !out(h)); stripItems = stripItems.filter(h => !out(h)); if (shown && out(shown)) shown = stripItems[0] || null;
}
const neverSaved = n => !n ? '' : `\n\n${n === 1 ? 'One of them was' : `${n} of them were`} never saved and will be gone for good.`;
const someNames = list => list.slice(0, 3).join(', ') + (list.length > 3 ? ` and ${list.length - 3} more` : '');
$('#gSelect').onclick = () => setSelMode(!gSelMode);
$('#selDone').onclick = () => setSelMode(false);
const pickShown = () => { for (const h of galleryItems()) gSel.add(h); }; // every picture in this view, folded days too
$('#selAll').onclick = () => { pickShown(); markSel(); };
$('#selNone').onclick = () => { gSel.clear(); gAnchor = null; markSel(); };
// Delete unsaved: Select mode on, every unsaved picture picked (nothing is deleted yet: the person unpicks the ones to keep, then presses Delete).
$('#gClearUnsaved').onclick = () => {
  gAlbum = ''; $('#gSearch').value = ''; gF = { ...window.GalFilter.BLANK }; setGFilter('unsaved');
  setSelMode(true); pickShown();
  selNote = 'Unselect any you want to keep, then press Delete.';
  renderGallery();
};
$('#selFav').onclick = async () => {
  const hs = selected(), fav = !hs.every(h => h.fav), r = await bulk(fav ? 'fav' : 'unfav', hs); if (!r) return;
  for (const h of hs) h.fav = fav;
  doneSel(`${fav ? 'Favorited' : 'Unfavorited'} ${plural(r.done, 'picture')}`, r);
};
$('#selAlbum').onclick = e => {
  const hs = selected(), pop = $('#albumMenu');
  pop.innerHTML = `<h3>${esc(plural(hs.length, 'picture'))}</h3>` + (D.albums || []).map(n => { const all = hs.every(h => h.albums?.includes(n));
    return `<button data-album="${esc(n)}" data-add="${!all}"${all ? ' class="on"' : ''}>${icon(all ? 'check' : 'plus')}${esc(all ? `Take out of “${n}”` : `Add to “${n}”`)}</button>`; }).join('') +
    `<button data-new${incog ? ' disabled' : ''}>${icon('plus')}New album…</button>` + (incog ? '<p class="hint">New albums are off while incognito: the name would be kept.</p>' : '');
  try { pop.showPopover(); } catch {}
  placePop(pop, e.currentTarget, true);
};
$('#albumMenu').onclick = async e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return;
  $('#albumMenu').hidePopover();
  const hs = selected();
  if ('new' in b.dataset) { const n = await newAlbum(hs); if (n) doneSel(`Album “${n}” made with ${plural(hs.length, 'picture')}`); return; }
  const n = b.dataset.album, add = b.dataset.add === 'true', r = await bulk(add ? 'album-add' : 'album-remove', hs, { album: n }); if (!r) return;
  for (const h of hs) setAlbum(h, n, add);
  doneSel(`${plural(r.done, 'picture')} ${add ? 'added to' : 'taken out of'} “${n}”`, r);
};
$('#selExport').onclick = async () => {
  const hs = selected(), s = D.settings, base = String(s.saveFolder || '').replace(/\\[^\\]*\[.*$/, ''); // the save folder up to its first [token]
  const a = await window.Share.exportAsk(`Copy ${plural(hs.length, 'picture')} into this folder (a video as its mp4). Nothing there is overwritten: a name that is taken gets a number.`, s.exportFolder || (base ? base.replace(/\\$/, '') + '\\Export' : ''));
  if (!a?.folder) return;
  const folder = a.folder, r = await bulk('export', hs, { folder, ...(a.mark !== undefined && { mark: a.mark }) }); if (!r) return;
  D.settings.exportFolder = folder; // the server keeps it (not while incognito)
  doneSel(`Copied ${plural(r.done, 'picture')} to ${folder}`, r);
  if (r.unmarked) toast(`${plural(r.unmarked, 'file')} ${r.unmarked === 1 ? 'was' : 'were'} copied without the watermark (only PNG, JPEG and WebP pictures and clips can be marked)`);
  if (r.failed.length) toast(`Could not copy ${someNames(r.failed)}`, 'bad');
};
$('#selForget').onclick = async () => {
  const hs = selected(), temp = hs.filter(h => h.saved === false).length;
  if (!await ask(`Remove ${plural(hs.length, 'picture')} from the gallery? ${hs.length === 1 ? 'Its file stays' : 'Their files stay'} in your folder.${neverSaved(temp)}`, { ok: 'Remove', danger: temp > 0 })) return;
  const r = await bulk('forget', hs); if (!r) return;
  dropGone(r.gone); doneSel(`Removed ${plural(r.done, 'picture')} from the gallery`, r);
};
// Delete (Select mode, the duplicate finder): the same question, then saved pictures to the Recycle Bin and unsaved ones gone, 200 at
// a time (the Recycle Bin call stops after 60 s). Answers the files that went, or null when not asked through or nothing went.
async function deletePictures(hs) {
  const temp = hs.filter(h => h.saved === false).length, kept = hs.length - temp; // unsaved ones are Studio's own temp files: deleted for good (server.mjs bulk recycle)
  if (!hs.length || !await ask([kept && `${plural(kept, 'saved picture')} will move to the Windows Recycle Bin, where you can put ${kept === 1 ? 'it' : 'them'} back. Files on a USB stick or network drive have no Recycle Bin, so they are left alone.`,
    temp && `${plural(temp, 'unsaved picture')} will be gone for good.`].filter(Boolean).join('\n\n'), { title: `Delete ${plural(hs.length, 'picture')}?`, ok: 'Delete', danger: true })) return null;
  const all = { done: 0, skipped: 0, failed: [], gone: [], why: '' };
  for (let i = 0; i < hs.length; i += 200) {
    const r = await bulk('recycle', hs.slice(i, i + 200)); if (!r) break;
    all.done += r.done; all.skipped += r.skipped || 0; all.failed.push(...r.failed); all.gone.push(...r.gone); all.why ||= r.why || '';
  }
  if (!all.done && !all.failed.length && !all.skipped) return null;
  dropGone(all.gone); doneSel(`${plural(all.done, 'picture')} deleted${all.done - temp > 0 ? `: ${all.done - temp === 1 ? 'it is' : 'they are'} in the Recycle Bin` : ''}`, all);
  if (all.failed.length) toast(`Not deleted: ${someNames(all.failed)}${all.why ? ` (${all.why})` : ''}`, 'bad');
  return all.gone;
}
$('#selDelete').onclick = () => deletePictures(selected());
// Compare: 2-4 pictures in equal boxes, two also with a slider; under them the settings that differ (pnginfo.js infoDiff).
// pick: a weight test's { name, weights } (one per picture): each gets a Use button that sets that weight in the prompt.
function openCompare(hs, pick) {
  const two = hs.length === 2;
  const cap = (h, i) => `<b>${i + 1}</b> ${esc([pick && `weight ${pick.weights[i]}`, h.preset || 'custom', `seed ${h.seed}`, (h.w || /Size: \d/.test(h.infotext || '')) && dims(h).join(' × ')].filter(Boolean).join(' · '))}`;
  $('#cmpTitle').textContent = pick ? `Weight test · ${pick.name}` : 'Compare'; $('#cmpGrid').dataset.name = pick?.name || '';
  $('#cmpGrid').style.setProperty('--n', hs.length);
  $('#cmpGrid').innerHTML = hs.map((h, i) => `<figure><img src="${stillUrl(h)}" alt="Picture ${i + 1}"><figcaption>${cap(h, i)}${pick ? ` <button class="ghost sm" data-w="${pick.weights[i]}">Use ${pick.weights[i]}</button>` : ''}</figcaption></figure>`).join('');
  $('#cmpMode').hidden = !two; setCmp('side');
  if (two) { $('#cmpA').src = stillUrl(hs[0]); $('#cmpB').src = stillUrl(hs[1]); $('#cmpCaps').innerHTML = `<span>${cap(hs[0], 0)}</span><span>${cap(hs[1], 1)}</span>`; }
  const { rows, compared } = window.PngInfo.infoDiff(hs.map(h => h.infotext || ''));
  const cell = (r, i) => !hs[i].infotext ? '<td class="hint">no settings stored</td>'
    : `<td>${r.parts ? r.parts[i].map(([p, m]) => m ? `<mark>${esc(p)}</mark>` : esc(p)).join('') : r.values[i] === undefined ? '<span class="hint">not set</span>' : esc(r.values[i])}</td>`;
  $('#cmpDiff').innerHTML = !rows.length ? `<p class="hint">${compared < 2 ? 'Fewer than two of these pictures have their settings stored, so there is nothing to compare.' : 'Nothing differs: the stored settings are the same in all of them.'}</p>`
    : `<div class="cmpwrap"><table class="cmptable"><thead><tr><th></th>${hs.map((_, i) => `<th>${i + 1}</th>`).join('')}</tr></thead><tbody>` +
      rows.map(r => `<tr><th>${esc(r.key)}</th>${hs.map((_, i) => cell(r, i)).join('')}</tr>`).join('') + '</tbody></table></div>';
  $('#cmpDlg').showModal();
}
$('#selCmp').onclick = () => openCompare(selected());
$('#selGrid').onclick = () => saveGrid(selected());
// A weight test's Use button: the first tag of that LoRA in the prompt gets the weight.
// ponytail: the first tag only; a prompt with the same LoRA twice gets the other one by hand.
$('#cmpGrid').addEventListener('click', e => {
  const b = e.target.closest('[data-w]'); if (!b) return;
  const name = $('#cmpGrid').dataset.name, box = $('#prompt'), P = window.PromptTools;
  const i = P.findLoras(box.value).findIndex(t => t.name.trim().toLowerCase() === name.toLowerCase());
  $('#cmpDlg').close();
  if (i < 0) return toast(`${name} is not in the prompt any more`, 'bad');
  const ed = P.weightEdit(box.value, i, b.dataset.w);
  window.Undo?.mark(`Set LoRA ${name} to ${b.dataset.w}`); box.setRangeText(ed[2], ed[0], ed[1], 'preserve'); remember(); syncUI();
  toast(`${name} set to ${b.dataset.w}`);
});
function setCmp(m) {
  $$('#cmpMode button').forEach(b => { b.classList.toggle('on', b.dataset.v === m); b.setAttribute('aria-pressed', b.dataset.v === m); });
  $('#cmpGrid').hidden = m === 'slide'; $('#cmpSlide').hidden = m !== 'slide';
}
$('#cmpMode').onclick = e => { const b = e.target.closest('button'); if (b) setCmp(b.dataset.v); };
$('#cmpCut').oninput = e => $('#cmpSlide').style.setProperty('--cut', e.target.value + '%');
// Thumbnail size: --gh on #grid (style.css holds the default, smaller on phones); store key gh.
$('#gSize').oninput = e => { $('#grid').style.setProperty('--gh', e.target.value + 'px'); store.set('gh', e.target.value); };
{ const v = +store.get('gh'); if (v >= 120 && v <= 480) $('#grid').style.setProperty('--gh', v + 'px'); }
// Videos play (muted, looping) while the pointer is over them (not in Select mode).
$('#grid').addEventListener('pointerover', e => {
  const fg = !gSelMode && e.target.closest('figure.vid'); if (!fg || fg.querySelector('video')) return;
  const v = Object.assign(document.createElement('video'), { muted: true, loop: true, playsInline: true, autoplay: true, src: imgUrl(fg.dataset.file) });
  fg.querySelector('img').after(v);
});
$('#grid').addEventListener('pointerout', e => { const fg = e.target.closest('figure.vid'); if (fg && !fg.contains(e.relatedTarget)) fg.querySelector('video')?.remove(); });
async function toggleFav(h, btn) {
  h.fav = !h.fav;
  if (btn && gFilter !== 'fav') btn.setAttribute('aria-pressed', h.fav); else drawImages(); // in place: no need to rebuild the whole grid
  try { await api('/studio/fav', { method: 'POST', body: { file: h.file, time: h.time, fav: h.fav } }); } catch (e) { toast('Could not save the favorite: ' + e.message, 'bad'); }
}
// Back to top, on every tab (Gallery, CivitAI, Danbooru…): the search and filters scroll away with the results; this brings them back.
addEventListener('scroll', () => { $('#toTop').hidden = scrollY < 700; }, { passive: true });
$('#toTop').onclick = () => {
  scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
};
$('#grid').onclick = e => {
  const fold = e.target.closest('[data-day]'), more = e.target.closest('[data-daymore]');
  if (fold) { const k = fold.dataset.day, f = foldsNow(); f[k] = fold.getAttribute('aria-expanded') !== 'true'; if (f === gOpen) localStorage.setItem('studio.galDays', JSON.stringify(gOpen)); renderGallery(); return $(`#grid [data-day="${k}"]`)?.focus(); }
  if (more) { const k = more.dataset.daymore; dayShown[k] = (dayShown[k] || DAY_PAGE) + DAY_PAGE; return renderGallery(); }
  const fg = e.target.closest('figure'); if (!fg) return;
  const items = galleryItems(), h = items[+fg.dataset.i], heart = e.target.closest('.heart');
  if (!h) return renderGallery(); // a stale tile (e.g. "Today" past midnight): draw again
  if (gSelMode) pick(items, +fg.dataset.i, e.shiftKey); else if (heart) toggleFav(h, heart); else openLb(h);
};
// Right-click a picture: one menu with everything the open image offers, without opening it.
$('#grid').addEventListener('contextmenu', e => {
  const fg = e.target.closest('figure'); if (!fg || gSelMode) return;
  const h = galleryItems()[+fg.dataset.i]; if (!h) return;
  e.preventDefault(); galMenu(h, e.clientX, e.clientY);
});
function galMenu(h, x, y) {
  const m = $('#galMenu'), vid = isVid(h), row = (act, label, hint = '') => `<button data-act="${act}">${label}${hint ? `<span class="hint">${hint}</span>` : ''}</button>`;
  m.pic = h;
  m.innerHTML = `<h3>${esc(modeName(h) || MODES[h.mode] || 'Picture')} · seed ${esc(h.seed)}</h3>` + row('open', 'Open') + row('fav', h.fav ? 'Unfavorite' : 'Favorite') +
    (h.saved === false && !h.incog ? row('save', 'Save', 'to your folder') : '') + row('use', 'Use its prompt') + row('seed', 'Use its prompt and seed') + row('copy', 'Copy the prompt') +
    (vid ? '' : row('img2img', 'Image → Image', 'as the start image') + row('inpaint', 'Inpaint') + row('video', 'Animate')) +
    (h.saved === false ? '' : row('folder', 'Show in its folder')) + row('delete', 'Delete', h.saved === false ? 'gone for good' : 'to the Recycle Bin');
  m.showPopover();
  m.style.left = Math.max(8, Math.min(x, innerWidth - m.offsetWidth - 8)) + 'px'; m.style.top = Math.max(8, Math.min(y, innerHeight - m.offsetHeight - 8)) + 'px';
}
$('#galMenu').onclick = async e => {
  const b = e.target.closest('[data-act]'), h = $('#galMenu').pic; if (!b || !h) return;
  $('#galMenu').hidePopover(); const act = b.dataset.act;
  if (act === 'open') return openLb(h);
  if (act === 'fav') return toggleFav(h);
  if (act === 'save') return saveImage(h);
  if (act === 'copy') return copy(h.prompt, 'Prompt');
  if (act === 'folder') return api('/studio/open', { method: 'POST', body: { file: h.file } });
  if (act === 'delete') return deletePicture(h);
  if (act === 'use' || act === 'seed') { window.Undo?.mark('Used a gallery picture’s prompt'); writeForm({ prompt: h.prompt, negative: h.negative, ...(act === 'seed' && { seed: h.seed }) }); show('create'); return landed('#prompt', act === 'seed' ? 'Prompt and seed loaded' : 'Prompt loaded'); }
  show('create'); setMode(act); if (act === 'video') window.Video.wantImage();
  await window.Inpaint.setImage(stillUrl(h)); $('#initCard').scrollIntoView({ behavior: 'smooth', block: 'start' }); toast(`Start image set: ${MODES[act]}`);
};
$$('[data-filter]').forEach(b => b.onclick = () => { setGFilter(b.dataset.filter); renderGallery(); });
$('#gSearch').oninput = renderGallery;
$('#gSaveAll').onclick = saveAll;
$('#gOpen').onclick = $('#sOpen').onclick = () => api('/studio/open', { method: 'POST', body: {} });
$('#gEmptyGo').onclick = () => { show('create'); $('#prompt').focus(); };
// Import (server.mjs importFolder): counted first (dry), then added where they are. The new entries join the history by their time.
$('#gImport').onclick = async () => {
  if (incog) return toast('Importing is off while incognito: the pictures would be kept', 'bad');
  let def = ''; try { def = (await api('/studio/forge-dir')).dir + '\\output'; } catch {}
  const folder = (await ask('Folder with your older pictures. Studio looks in it and the folders inside it.', { input: true, title: 'Import pictures', ok: 'Look', max: 400, value: def }))?.trim();
  if (!folder) return;
  const go = dry => api('/studio/import', { method: 'POST', body: { folder, dry } });
  let r; try { r = await go(true); } catch (e) { return toast(e.message, 'bad'); }
  if (!r.take) return toast('No pictures with stored settings were found in that folder', 'bad');
  const is = n => n === 1 ? '1 is' : `${n} are`;
  if (!await ask([`Found ${plural(r.take, 'picture')} with their settings in ${r.folder}. Add them to the gallery? The files stay where they are; nothing is copied or moved.`,
    r.dup && `${is(r.dup)} already in the gallery.`, r.plain && `${r.plain === 1 ? '1 has' : `${r.plain} have`} no settings stored and ${r.plain === 1 ? 'is' : 'are'} left out.`, r.found > r.take && 'Only the newest 5,000 are added.', r.more && 'That folder holds more pictures than Studio looks through at once: import its folders one by one to get the rest.'].filter(Boolean).join('\n\n'),
    { title: 'Import pictures', ok: 'Add them' })) return;
  try { r = await go(false); } catch (e) { return toast(e.message, 'bad'); }
  D.history = [...D.history, ...r.added].sort((a, b) => b.time.localeCompare(a.time)); renderGallery();
  toast(`Added ${plural(r.added.length, 'picture')}. They sit under their own dates; type "imported" in the search box to see only them.`);
};

// ---------- lightbox ----------
function openLb(en, list = galleryItems()) {
  lbItems = list; lbIndex = lbItems.indexOf(en);
  if (lbIndex < 0) { lbItems = [en]; lbIndex = 0; }
  drawLb(); if (!$('#lightbox').open) $('#lightbox').showModal();
}
function drawLb() {
  const h = lbItems[lbIndex], uns = h.saved === false, img = $('#lbImg'), vid = $('#lbVid');
  if (img.dataset.file !== h.file) { img.dataset.file = h.file; img.src = stillUrl(h); }
  if (isVid(h) && vid.dataset.file !== h.file) { vid.dataset.file = h.file; vid.poster = stillUrl(h); vid.src = imgUrl(h.file, h.time); }
  if (!isVid(h)) stopLbVid();
  img.classList.toggle('cut', !!h.cutout); img.hidden = isVid(h); vid.hidden = !isVid(h); $('#lightbox [data-send="chain"]').hidden = !isVid(h); $('#lightbox [data-send="expand"]').hidden = isVid(h);
  $('#lbTitle').textContent = h.preset || 'custom';
  $('#lbMeta').textContent = [modeName(h), whoOf(h).map(charName).join(', '), h.draft && 'Draft', h.upscaled && `upscaled ×${h.upscaled.by} with ${h.upscaled.with}`, h.cutout && 'background removed', h.fixed && `${h.fixed} fixed`, h.edited?.length && `changed: ${h.edited.join(', then ')}`.slice(0, 200), new Date(h.time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }), `seed ${h.seed}`, h.secs && `made in ${dur(h.secs * 1000)}`,
    isVid(h) ? `${h.w} × ${h.h} · ${h.frames} frames, ${+((h.frames - 1) / h.fps).toFixed(2)} s at ${h.fps} fps`
      : img.complete && img.naturalWidth && `${img.naturalWidth} × ${img.naturalHeight}`].filter(Boolean).join(' · '); // real pixel size, once loaded
  window.Video?.drawExports(h); window.Join?.lb(h);
  $('#lbFav').innerHTML = icon('heart') + (h.fav ? 'Favorited' : 'Favorite'); $('#lbFav').classList.toggle('on', !!h.fav);
  $('#lbSave').hidden = !uns; $('#lbAll').classList.toggle('primary', !uns); $('#lbAll').classList.toggle('ghost', uns); $('#lbUnsaved').hidden = !uns && !h.incog; $('#lbVary').hidden = !canVary(h); $('#lbMoreRow').hidden = !canVary(h); $('#lbVaryRow').hidden = $('#lbFixRow').hidden = !canRedo(h); $('#lbFinish').hidden = !canFinish(h); requestAnimationFrame(() => firstLook('lbFinish')); $('#lbUp').hidden = !canUpscale(h); $('#lbOpen').hidden = uns; $('#lbPv').hidden = isVid(h); $('#lbWall').hidden = isVid(h) || !/Windows/.test(navigator.userAgent); upLabel();
  $('#lbUnsaved').textContent = !h.incog ? 'Not saved yet. It disappears when Studio closes.' : uns ? 'Incognito: not saved. Deleted when Studio closes.' : 'Incognito: the file stays in your folder; the gallery forgets it when Studio closes.';
  $('#lbPrompt').textContent = h.prompt; $('#lbInfo').textContent = h.infotext || h.prompt; window.Explain?.picture(h); window.Lapse?.draw(h);
  $('#lbFile').textContent = uns ? '' : (h.file === justSaved ? 'Saved ✓ ' : '') + fileName(h.file); $('#lbFile').title = uns ? '' : h.file;
  $('#lbCount').textContent = `${lbIndex + 1} / ${lbItems.length}`;
  $('#lbPrev').hidden = $('#lbNext').hidden = $('#lbCount').hidden = lbItems.length < 2;
  $('#cullBar').hidden = $('#cullMark').hidden = !cull;
  if (cull) {
    const c = cull.counts(), m = cull.mark[lbIndex];
    $('#cullCount').textContent = `Kept ${c.keep} · Rejected ${c.reject} · ${c.left} left`;
    $('#cullMark').hidden = !m; $('#cullMark').dataset.m = m; $('#cullMark').textContent = m === 'keep' ? 'Kept' : 'Rejected';
    for (const k of [1, 2]) new Image().src = stillUrl(lbItems[(lbIndex + k) % lbItems.length]); // the next two load while this one is looked at
  }
}
// Cull: the gallery as filtered now, one at a time in the lightbox. The marks stay in page memory (cull.js) until the summary's
// Apply, so closing the tab mid-way changes nothing. A picture made meanwhile is not in the run.
let cull = null;
function openCull() {
  const items = galleryItems(); if (!items.length) return toast('There are no pictures here to go through');
  if (gSelMode) setSelMode(false);
  cull = Cull.makeCull(items.length); $('#lightbox').toggleAttribute('data-cull', true);
  openLb(items[0], items);
}
function cullDo(v) {
  cull.decide(lbIndex, v); const i = cull.next(lbIndex);
  if (i < 0) return $('#lightbox').close(); // all sorted: the summary
  lbIndex = i; drawLb();
}
function cullUndo() { const i = cull.undo(); if (i < 0) return toast('Nothing to undo yet'); lbIndex = i; drawLb(); }
// Every way out of the lightbox (Done, Esc, the last picture) comes here once.
async function cullEnd() {
  const c = cull.counts(), live = new Set(D.history), marked = v => lbItems.filter((h, i) => cull.mark[i] === v && live.has(h));
  const stop = () => { cull = null; $('#lightbox').removeAttribute('data-cull'); };
  if (!c.keep && !c.reject) return stop();
  const rej = marked('reject'), temp = rej.filter(h => h.saved === false).length, kept = rej.length - temp;
  const keep = marked('keep').filter(h => h.saved === false).sort((a, b) => a.time.localeCompare(b.time)); // oldest first, so numbered names follow the order they were made
  $('#cullSum').textContent = [kept && `${plural(kept, 'saved picture')} ${kept === 1 ? 'moves' : 'move'} to the Windows Recycle Bin, where you can put ${kept === 1 ? 'it' : 'them'} back.`,
    temp && `${plural(temp, 'unsaved picture')} will be gone for good.`, keep.length && `${plural(keep.length, 'kept picture')} that ${keep.length === 1 ? 'was' : 'were'} not saved yet will be saved.`]
    .filter(Boolean).join('\n\n') || 'Nothing changes: the pictures you kept are already saved.';
  const v = await dlgResult($('#cullDlg'));
  if (!v || v === 'back') { drawLb(); return $('#lightbox').showModal(); } // Esc on the summary too: back to the same picture, marks kept
  stop(); if (v !== 'apply') return;
  let d = 0, s = 0, why = ''; const failed = [];
  for (let i = 0; i < rej.length; i += 200) { // the server's Recycle Bin call has a time limit: big deletes go in parts
    const r = await bulk('recycle', rej.slice(i, i + 200)); if (!r) break;
    dropGone(r.gone); d += r.done; failed.push(...r.failed); why ||= r.why;
  }
  for (const h of keep) if (await saveImage(h, true)) s++; else break;
  drawImages(); toast(`${d} deleted, ${s} saved`);
  if (failed.length) toast(`Not deleted: ${someNames(failed)}${why ? ` (${why})` : ''}`, 'bad');
}
$('#lightbox').addEventListener('close', () => { if (cull) cullEnd(); });
$('#gCull').onclick = openCull;
$('#cullKeep').onclick = () => cullDo('keep');
$('#cullReject').onclick = () => cullDo('reject');
$('#cullUndo').onclick = cullUndo;
$('#cullDone').onclick = () => $('#lightbox').close();
function stopLbVid() { const v = $('#lbVid'); if (v.dataset.file) { v.dataset.file = ''; v.removeAttribute('src'); v.load(); } }
$('#lightbox').addEventListener('close', stopLbVid);
const lbStep = n => { lbIndex = (lbIndex + n + lbItems.length) % lbItems.length; drawLb(); };
$('#lbImg').onload = () => { if ($('#lightbox').open) drawLb(); };
$('#lbFav').onclick = () => toggleFav(lbItems[lbIndex]);
$('#lbSave').onclick = () => saveImage(lbItems[lbIndex]);
$('#lbCopy').onclick = () => copy(lbItems[lbIndex].prompt, 'Prompt');
$('#lbOpen').onclick = () => api('/studio/open', { method: 'POST', body: { file: lbItems[lbIndex].file } });
$('#lbPrev').onclick = () => lbStep(-1);
$('#lbNext').onclick = () => lbStep(1);
$('#lbUse').onclick = () => { const h = lbItems[lbIndex]; window.Undo?.mark('Used a gallery picture’s prompt'); writeForm({ prompt: h.prompt, negative: h.negative }); $('#lightbox').close(); show('create'); landed('#prompt', 'Prompt loaded'); };
$('#lbSeed').onclick = () => { const h = lbItems[lbIndex]; window.Undo?.mark('Used a gallery picture’s prompt and seed'); writeForm({ prompt: h.prompt, negative: h.negative, seed: h.seed }); $('#lightbox').close(); show('create'); landed('#prompt', 'Prompt and seed loaded'); };
// The open picture is gone from the gallery: show the next one, or close when it was the last
function lbGone(h) {
  lbItems = lbItems.filter(x => x !== h);
  if (!lbItems.length) $('#lightbox').close(); else { lbIndex = Math.min(lbIndex, lbItems.length - 1); drawLb(); }
  drawImages();
}
// Delete: the file too (Recycle Bin for a saved one, like the gallery's Delete), so nothing has to be deleted twice
// Delete one picture (the open image's Delete, the gallery's right-click menu): asks, then the file goes to the Recycle Bin. → true when gone.
async function deletePicture(h) {
  const temp = h.saved === false;
  if (!await ask(temp ? 'Delete this unsaved picture? It was never saved to your folder, so it will be gone for good.'
    : 'Delete this picture? Its file moves to the Windows Recycle Bin, where you can put it back. Files on a USB stick or network drive have no Recycle Bin, so those are left alone.', { danger: true })) return false;
  const r = await bulk('recycle', [h]); if (!r) return false;
  if (r.failed.length) { toast(`Not deleted: ${someNames(r.failed)}${r.why ? ` (${r.why})` : ''}`, 'bad'); return false; }
  dropGone(r.gone); toast(temp ? 'Deleted' : 'Deleted: it is in the Recycle Bin'); return true;
}
$('#lbForget').onclick = async () => {
  const h = lbItems[lbIndex];
  if (await deletePicture(h)) lbGone(h);
};
$('#lbUnlist').onclick = async () => {
  const h = lbItems[lbIndex];
  if (!await ask('Remove this picture from the gallery only? The file stays in your folder.', { ok: 'Remove' })) return;
  D.history = D.history.filter(x => x !== h); stripItems = stripItems.filter(x => x !== h); if (shown === h) shown = stripItems[0] || null;
  await api('/studio/forget', { method: 'POST', body: { file: h.file, time: h.time } });
  lbGone(h);
};
// Fullscreen: only the picture, the arrows and the count; Enter or a double-click toggles it, Esc leaves it (and a second Esc closes)
function lbFull(on = $('#lightbox').dataset.full === undefined) {
  const d = $('#lightbox'); d.toggleAttribute('data-full', on); $('#lbFull').title = on ? 'Back to the normal view  ( Enter )' : 'Fullscreen  ( Enter )';
  try { if (on && !document.fullscreenElement) d.requestFullscreen?.().catch(() => {}); else if (!on && document.fullscreenElement === d) document.exitFullscreen(); } catch {}
}
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && $('#lightbox').dataset.full !== undefined) lbFull(false); });
$('#lightbox').addEventListener('close', () => { if ($('#lightbox').dataset.full !== undefined) lbFull(false); });
$('#lbFull').onclick = () => lbFull();
$('#lbImg').ondblclick = $('#lbVid').ondblclick = () => lbFull();
$('#pvFull').onclick = () => { if (shown) { openLb(shown, D.history); lbFull(true); } };
$('#previewImg').ondblclick = $('#previewVid').ondblclick = () => $('#pvFull').click();

// ---------- incognito: the server keeps settings and new pictures in memory (server.mjs), store keeps its writes in mem ----------
// Switching never touches the form: what is on screen stays, in both directions.
let incog = false, incogAsked = false, forgeNoHistory = false;
const incogTold = new Set(); // which "what a save means in incognito" notes were shown since it was switched on
const INCOG_TEXT = 'While incognito is on, Studio remembers nothing new:\n\n• New pictures are never auto-saved and are deleted when Studio closes. Press Save on one to keep its file.\n• Settings, the form, layout, theme and recent prompts you change now are forgotten. Switching off brings your settings and auto-save back as they were.\n• Presets, saved prompts and poses you save yourself are still kept.\n\nWhat is on screen stays as it is.';
const FORGE_TRACE = 'This Forge was not started by Studio, so it still writes your last prompt to params.txt in its folder and shows prompts in its own window. Studio changes no file of Forge’s except a model you rename. A Forge that Studio starts does not write params.txt.';
function setIncog(on) {
  on = !!on;
  if (incog && !on) for (const k of store.mem.keys()) if (k !== 'imageForm') store.mem.delete(k); // the stored values count again; imageForm is Video's copy of what is on screen
  if (on && !incog) incogTold.clear();
  incog = store.priv = on;
  document.documentElement.toggleAttribute('data-incog', on);
  $('#incogBtn').setAttribute('aria-pressed', on); $('#incogBtn').title = on ? 'Incognito is on: press to switch it off' : 'Incognito: Studio remembers nothing new';
  $('#incogBadge').hidden = !on; $('#sIncog').checked = on;
  syncAutoSave(); drawAlbums(); // New album is off while incognito
}
// Forge's own traces: does it run with --no-prompt-history? Its cmd-flags answers 500 when --port was given; the flags are in that error's text too.
async function readFlags() {
  // A Forge that Studio started: its own record says (and cmd-flags would only print a long error into Forge's log).
  if (forgeInfo.managed) forgeNoHistory = /--no-prompt-history/.test(forgeInfo.args || '');
  else try { forgeNoHistory = /["']no_prompt_history["']\s*:\s*true/i.test(await (await fetch('/sdapi/v1/cmd-flags')).text()); } catch {}
  $('#sIncogForge').textContent = forgeNoHistory ? 'Forge runs with --no-prompt-history, so it does not write your prompt to params.txt.' : FORGE_TRACE;
}
async function switchIncog(on) {
  if (on && !incogAsked) { // the first time in this page: what it does
    if (!await ask(INCOG_TEXT + (forgeNoHistory ? '' : '\n\n' + FORGE_TRACE), { title: 'Switch incognito on?', ok: 'Switch on' })) return setIncog(incog);
    incogAsked = true;
  }
  try { takeData(await api('/studio/incognito', { method: 'POST', body: { on } })); }
  catch (e) { setIncog(incog); return toast('Could not switch incognito: ' + e.message, 'bad'); }
  if (!on) return toast('Incognito off. What is on screen is remembered again from now on.');
  document.querySelector('.incogpop')?.remove();
  const pop = document.createElement('div'); pop.className = 'incogpop'; pop.setAttribute('role', 'status');
  pop.textContent = 'Incognito on: nothing new is remembered'; pop.onanimationend = () => pop.remove();
  document.body.append(pop);
}
$('#incogBtn').onclick = () => switchIncog(!incog);
$('#sIncog').onchange = e => switchIncog(e.target.checked);
$('#sIncogPurge').onclick = async () => {
  const gone = h => h.incog && h.saved === false, n = D.history.filter(gone).length;
  if (!n) return toast('No unsaved incognito pictures');
  if (!await ask(`Delete ${plural(n, 'incognito picture')} now? They were never saved, so they will be gone for good.`, { danger: true })) return;
  try { await api('/studio/incognito', { method: 'POST', body: { purge: true } }); } catch (e) { return toast('Could not delete them: ' + e.message, 'bad'); }
  D.history = D.history.filter(h => !gone(h)); stripItems = stripItems.filter(h => !gone(h)); if (shown && gone(shown)) shown = stripItems[0] || null;
  drawImages(); toast(`Deleted ${plural(n, 'incognito picture')}`);
};

// ---------- recent prompts (recent.js): browser storage "recent", plus a second list in page memory for incognito ----------
let recentMem = [], recentShown = [];
function recentStored() { try { const l = JSON.parse(store.get('recent') || '[]'); return Array.isArray(l) ? l : []; } catch { return []; } }
function addRecentPrompt(f, priv = incog) { // priv: the job was queued in incognito. Never "the shown list + 1 → storage": the incognito ones would go to storage with it
  if (!window.Recent || !f?.prompt?.trim()) return;
  const e = { prompt: f.prompt, negative: f.negative || '', at: Date.now() };
  if (priv || incog) recentMem = Recent.addRecent(recentMem, { ...e, priv: true });
  else store.set('recent', JSON.stringify(Recent.addRecent(recentStored(), e)));
}
const ago = t => { const m = Math.round((Date.now() - t) / 6e4); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
function drawRecent() {
  recentShown = window.Recent ? Recent.mergeRecent(recentStored(), recentMem) : [];
  $('#recentPop').innerHTML = '<h3>Recent prompts</h3>' + (recentShown.map((r, i) => `<div class="rrow"><button data-r="${i}"><span class="rtext">${esc(r.prompt.slice(0, 80))}${r.prompt.length > 80 ? '…' : ''}</span>` +
    `<span class="hint">${ago(r.at)}${r.priv ? ' · incognito' : ''}</span></button>` +
    `<button class="icon ghost rdel" data-del="${i}" title="Remove from the list" aria-label="Remove this prompt from the list">${icon('x')}</button></div>`).join('') || '<p class="hint">Prompts you generate with show up here.</p>') +
    (recentShown.length ? '<button data-clear class="danger">Clear list</button>' : '');
}
$('#recentPop').addEventListener('beforetoggle', e => { if (e.newState === 'open') drawRecent(); });
$('#recentPop').addEventListener('toggle', e => { if (e.newState === 'open') placePop($('#recentPop'), $('#recentBtn')); });
$('#recentPop').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  if ('del' in b.dataset) { // only this one goes; the list stays open
    const r = recentShown[+b.dataset.del]; if (!r) return;
    recentMem = Recent.removeRecent(recentMem, r); store.set('recent', JSON.stringify(Recent.removeRecent(recentStored(), r)));
    const i = +b.dataset.del; drawRecent(); ($(`#recentPop [data-del="${Math.min(i, recentShown.length - 1)}"]`) || $('#recentPop')).focus?.(); return;
  }
  $('#recentPop').hidePopover();
  if ('clear' in b.dataset) { recentMem = []; store.mem.delete('recent'); try { localStorage.removeItem('recent'); } catch {} return toast('Recent prompts cleared'); }
  const r = recentShown[+b.dataset.r]; if (!r) return;
  window.Undo?.mark('Loaded a recent prompt'); writeForm({ prompt: r.prompt, negative: r.negative }); landed('#prompt', 'Recent prompt loaded');
};

// ---------- settings ----------
let sReplace = 'Number Suffix';
function renderSettings() {
  $('#sFolder').value = D.settings.saveFolder; $('#sName').value = D.settings.filenamePattern; sReplace = D.settings.replaceAction;
  $$('#sReplace button').forEach(b => b.classList.toggle('on', b.dataset.v === sReplace)); example(); syncAutoSave();
  $$('#sStartup button').forEach(b => b.classList.toggle('on', b.dataset.v === (D.settings.startup || 'continue')));
  $('#sChime').checked = store.get('chime', '1') === '1'; $('#sTags').checked = store.get('tags', '1') === '1'; $('#sFit').checked = store.get('fit', '1') === '1';
  $('#sNotify').checked = store.get('notify') === '1' && window.Notification?.permission === 'granted';
  window.CkptMem?.settings(); window.Civitai?.keyState(); window.Civitai?.updates(); // civitai.js: whether an API key is saved; the new-version check's state
  window.Share?.draw(); // share.js: the Discord webhook's state, the watermark card
  window.Pics?.settings(); // pics.js: Search inside pictures
  renderModels(); freshModels(); drawAppearance(); drawForgeDir('s'); drawUpdates(); drawForgeUpdates(); drawForgeRun(); pollForgeLog(); drawBackups();
}
// ---------- backups (server.mjs /studio/backups): the data file once a day; Restore brings back the shared collections and settings ----------
const bkWhen = n => { const [, y, m, d, hh, mi, ss] = /(\d{4})-(\d\d)-(\d\d)(?:-(\d\d)(\d\d)(\d\d))?/.exec(n) || [], day = new Date(+y, m - 1, +d, +hh || 0, +mi || 0, +ss || 0);
  return day.toLocaleDateString(undefined, { dateStyle: 'medium' }) + (hh ? ' ' + day.toLocaleTimeString(undefined, { timeStyle: 'medium' }) : ''); };
async function drawBackups() {
  let r; try { r = await api('/studio/backups'); } catch { return; }
  $('#sBackups').innerHTML = r.items.map(it => `<div class="row between bkrow"><span>${esc(bkWhen(it.name))}${/-\d{6}\.json$/.test(it.name) ? '' : ' <span class="hint">· daily</span>'}</span>` +
    `<span class="row tight"><span class="hint">${Math.max(1, Math.round(it.bytes / 1024))} KB</span><button class="ghost sm" data-bk="${esc(it.name)}">Restore…</button></span></div>`).join('')
    || '<p class="hint">No backup yet: the first is made with your first change today.</p>';
}
$('#sBackups').onclick = async e => {
  const b = e.target.closest('[data-bk]'); if (!b) return;
  if (incog) return toast('Switch incognito off first, then restore', 'bad');
  const when = bkWhen(b.dataset.bk);
  if (!await ask(`Bring back presets, saved prompts, character cards, poses and settings as they were on ${when}? What you have now is backed up first, so you can go back. Your gallery stays as it is.`, { title: 'Restore a backup?', ok: 'Restore' })) return;
  try { takeData(await api('/studio/backups', { method: 'POST', body: { op: 'restore', name: b.dataset.bk } })); } catch (err) { return toast(err.message, 'bad'); }
  drawBackups(); toast(`Restored the backup from ${when}`);
};
$('#sBackupNow').onclick = async () => { try { await api('/studio/backups', { method: 'POST', body: { op: 'now' } }); drawBackups(); toast('Backed up ✓'); } catch (e) { toast(e.message, 'bad'); } };
$('#sBackupOpen').onclick = () => api('/studio/backups', { method: 'POST', body: { op: 'reveal' } }).catch(e => toast(e.message, 'bad'));
function example() {
  const d = new Date(), p = n => String(n).padStart(2, '0');
  const fill = s => s.replace(/\[date\]/g, `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`).replace(/\[time\]/g, `${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`)
    .replace(/\[seed\]/g, '123456789').replace(/\[preset\]/g, 'Portrait').replace(/\[model\]/g, 'myModel_v1');
  const base = fill($('#sFolder').value) + '\\' + fill($('#sName').value);
  $('#sExample').textContent = 'Example: ' + base + '.png' + (sReplace === 'Override' ? '  (replaced if it exists)' : `  → ${fill($('#sName').value)}-1.png if taken`);
}
$('#sReplace').onclick = e => { const b = e.target.closest('button'); if (!b) return; sReplace = b.dataset.v; $$('#sReplace button').forEach(x => x.classList.toggle('on', x === b)); example(); };
$('#sFolder').oninput = $('#sName').oninput = example;
$('#sSave').onclick = async () => {
  const folder = $('#sFolder').value.trim(), name = $('#sName').value.trim();
  if (!folder || !name) return toast('Folder and file name can’t be empty', 'bad');
  D.settings = { ...D.settings, saveFolder: folder, filenamePattern: name, replaceAction: sReplace };
  try { if (await persist('settings')) toast('Settings saved ✓'); } catch (e) { toast('Could not save: ' + e.message, 'bad'); }
};
$('#sStartup').onclick = async e => { // saved right away, like the auto-save switch
  const b = e.target.closest('button'); if (!b) return;
  D.settings.startup = b.dataset.v; renderSettings();
  try { if (await persist('settings')) toast(b.dataset.v === 'blank' ? 'Studio will open blank' : 'Studio will continue where you left off'); } catch (err) { toast('Could not save: ' + err.message, 'bad'); }
};
$('#sChime').onchange = e => store.set('chime', e.target.checked ? '1' : '0');
$('#sTags').onchange = e => store.set('tags', e.target.checked ? '1' : '0'); // prompttools.js reads it at every key
$('#sFit').onchange = e => { store.set('fit', e.target.checked ? '1' : '0'); syncUI(); }; // prompttools.js: LoRA and prompt style notes
$('#sChimeTest').onclick = e => { e.preventDefault(); chime(); };
$('#sNotify').onchange = async e => {
  const box = e.target;
  if (box.checked && (!window.Notification || await Notification.requestPermission() !== 'granted')) { box.checked = false; toast('Your browser is blocking notifications for this page', 'bad'); }
  store.set('notify', box.checked ? '1' : '0');
};

// ---------- Forge's folder (server.mjs /studio/forge-dir): Settings → Forge and the welcome guide's first step (p: 's' or 'w') ----------
// The server checks every folder (on this PC, Forge's start files in it) and keeps it; "Found Forge at" comes from Forge's own answer.
async function drawForgeDir(p, fresh) {
  let i; try { i = await api('/studio/forge-dir'); } catch { return; }
  const box = $(`#${p}ForgeDir`), state = $(`#${p}ForgeState`), env = i.from === 'env', same = i.suggestion && i.suggestion.toLowerCase() === i.dir.toLowerCase();
  if (fresh || document.activeElement !== box) box.value = i.dir; // not while typing in it
  box.readOnly = env; $(`#${p}ForgeSet`).hidden = env;
  state.className = 'hint' + (i.ok ? '' : ' bad');
  state.textContent = env ? `Set by the launcher (FORGE_DIR), so it can’t be changed here.${i.ok ? '' : ' ' + i.why}`
    : !i.ok ? i.why : same ? '✓ This is the Forge that is running.' : '✓ Forge’s folder.';
  $(`#${p}Found`).hidden = env || !i.suggestion || same; $(`#${p}FoundDir`).textContent = i.suggestion;
}
async function setForgeDir(p, dir) {
  try { await api('/studio/forge-dir', { method: 'POST', body: { dir: dir.trim() } }); }
  catch (e) { const st = $(`#${p}ForgeState`); st.className = 'hint bad'; st.textContent = e.message; return; }
  await drawForgeDir(p, true); toast('Forge’s folder is set');
  if (forgeUp) loadLists().then(() => { if ($('#settings').classList.contains('on')) renderModels(); }, () => {}); // model types and previews from the new folder
}
for (const p of ['s', 'w']) {
  $(`#${p}ForgeSet`).onclick = () => setForgeDir(p, $(`#${p}ForgeDir`).value);
  $(`#${p}FoundUse`).onclick = () => setForgeDir(p, $(`#${p}FoundDir`).textContent);
  $(`#${p}ForgeDir`).onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); setForgeDir(p, e.target.value); } }; // Enter in the guide's form would Skip
}

// ---------- first-run welcome: 1 Forge, 2 save folder, 3 model type and a first picture ----------
// settings.welcome: only default-data.json has it (a fresh install); existing data never got it, so nobody with data sees this.
// Any way out (Finish, Skip, Esc) stores welcome: false, so it shows once; Skip says where it is (Help → Set-up guide).
let wStep = 1;
function drawWelcome() {
  $$('#welcomeDlg .wstep').forEach(s => { s.hidden = +s.dataset.step !== wStep; });
  $('#wCount').textContent = `Step ${wStep} of 3`;
  $('#wBack').hidden = wStep === 1; $('#wNext').hidden = wStep === 3; $('#wFinish').hidden = wStep !== 3;
  $('#wForgeOff').hidden = forgeUp;
  const types = listed ? [...$('#arch').options].filter(o => o.value) : [], cur = $('#arch').value;
  $('#wTypes').innerHTML = types.map(o => `<button type="button" class="ghost${o.value === cur ? ' on' : ''}" data-a="${esc(o.value)}">${esc(o.textContent)}</button>`).join('');
  $('#wTypesWait').hidden = types.length > 0; // setForge() draws again once Forge is up
}
async function openWelcome() {
  wStep = 1; $('#wFolderState').textContent = '';
  $('#wFolder').value = D.saveSuggestion || D.settings.saveFolder || '';
  drawWelcome(); drawForgeDir('w', true);
  const v = await dlgResult($('#welcomeDlg'));
  if (D.settings.welcome !== false) {
    D.settings = { ...D.settings, welcome: false };
    try { await persist('settings'); } catch (e) { toast('Could not save: ' + e.message, 'bad'); }
  }
  if (v !== 'finish') return toast('Changed your mind? Click the ? button at the top, then Set-up guide');
  window.Tour ? window.Tour.start('create', firstPicture) : firstPicture(); // a look around Create, then the first picture
}
async function wSaveFolder() { // Next on step 2: saved like Settings → Saving (the server refuses network folders)
  const f = $('#wFolder').value.trim(), st = $('#wFolderState');
  if (!f) { st.textContent = 'Type a folder, like D:\\Pictures\\Forge Studio'; return false; }
  if (f === D.settings.saveFolder) return true;
  const was = D.settings; D.settings = { ...was, saveFolder: f };
  try { if (await persist('settings')) { st.textContent = ''; return true; } } catch (e) { D.settings = was; st.textContent = e.message; }
  return false;
}
$('#wNext').onclick = async () => { if (wStep === 2 && !await wSaveFolder()) return; wStep = Math.min(3, wStep + 1); drawWelcome(); };
$('#wBack').onclick = () => { wStep = Math.max(1, wStep - 1); drawWelcome(); };
$('#wFolder').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('#wNext').click(); } };
$('#wTypes').onclick = e => { // what picking it in the Model section does
  const b = e.target.closest('[data-a]'); if (!b) return;
  $('#arch').value = b.dataset.a; $('#arch').dispatchEvent(new Event('change', { bubbles: true })); drawWelcome();
};
function firstPicture() {
  setPanel('simple'); show('create');
  if (!$('#prompt').value.trim()) { window.Undo?.mark('Example prompt'); writeForm({ prompt: 'a cozy cottage in a flower meadow, soft morning light, warm colors, detailed, high quality' }); remember(); }
  $('#prompt').focus();
  const g = $('#generate'); g.classList.add('pointme'); setTimeout(() => g.classList.remove('pointme'), 4000);
  toast('Press Generate (or Ctrl+Enter) to make your first picture');
}
$('#sWelcome').onclick = openWelcome;

// ---------- About and updates (server.mjs updateState): the version, and GitHub's newest release when Studio has a repository set. Forge's are below ----------
let upd = { current: '' };
const UPD_OFF = 'Not checked: “Check for updates” is off.', checkedAt = t => ` Checked ${new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}.`;
const updReady = () => !!upd.installed && upd.installed !== upd.current; // updated, but the old version still runs
async function checkUpdates(op) { // op 'check': now, with the reason when it fails (the daily check at start fails silently)
  try { upd = await api('/studio/update', op ? { method: 'POST', body: { op } } : {}); }
  catch (e) { if (op) $('#sUpdState').textContent = 'Could not check: ' + e.message; return false; }
  drawUpdates(); return true;
}
function drawUpdates() {
  const l = upd.latest, ready = updReady();
  $('#sVersion').textContent = upd.current;
  $('#sUpd').hidden = !upd.repo;
  $('#sUpdates').checked = D.settings.updates !== false;
  $('#sUpdCheck').disabled = !upd.enabled; $('#sUpdShow').hidden = !(upd.enabled && l);
  $('#sUpdPull').hidden = !(ready || upd.enabled && upd.newer && upd.canPull); $('#sUpdPull').textContent = ready ? 'Restart Studio' : 'Update Studio';
  $('#sUpdState').textContent = ready ? `Version ${upd.installed} is installed. Restart Studio to use it.` : !upd.repo ? '' : !upd.enabled ? UPD_OFF : !l ? 'Not checked yet.'
    : (upd.newer ? `Update available: ${l.tag}.` : 'Up to date.') + checkedAt(upd.checked);
  drawBar();
}
// The banner: Studio's own update wins, else Forge's. ✕ / Later: not again for that version (Forge: that upstream commit). The tab's dot stays while anything waits.
let bar = '';
function drawBar() {
  const l = upd.latest, studio = !!(upd.enabled && upd.newer && store.get('updateSeen') !== l.tag);
  bar = studio ? 'studio' : fupd.behind && store.get('forgeUpdateSeen') !== fupd.hash ? 'forge' : '';
  $('#updNote').hidden = !bar; $('#updNote').dataset.tint = bar === 'forge' ? 'forge' : 'about';
  $('#updNoteText').textContent = studio ? `Studio update available: ${l.tag}` : bar ? 'Forge update available' : '';
  $('#updGo').hidden = studio && !upd.canPull; // a git copy with changes of its own: the notes say what to do
  $('#settingsBtn').classList.toggle('upd', !!bar); // the gear wears a dot
  $('#stabs [data-tab="about"]').classList.toggle('upd', !!(updReady() || upd.enabled && upd.newer || fupd.behind));
}
async function openUpdate() {
  const l = upd.latest; if (!l) return;
  const pull = !!(upd.newer && upd.canPull);
  $('#updTitle').textContent = upd.newer ? `Studio update available: ${l.tag}` : `Newest Studio release: ${l.tag}`;
  $('#updWhat').textContent = [l.name !== l.tag && l.name, l.published && new Date(l.published).toLocaleDateString(), `You have ${upd.current}`].filter(Boolean).join(' · ');
  $('#updNotes').textContent = l.notes.replace(/\*\*|__|`/g, '').trim() || 'No release notes.'; // plain text, never HTML (GitHub's **bold** and `code` marks dropped)
  $('#updPull').hidden = !pull; $('#updLink').hidden = pull;
  $('#updHow').textContent = pull ? `Update now ${upd.zip ? 'downloads the release and puts it over Studio’s folder' : 'runs “git pull” in Studio’s folder'}. Your settings, presets and pictures stay as they are.` : '';
  $('#updHow').hidden = !pull;
  const v = await dlgResult($('#updDlg'));
  if (v === 'later') { store.set('updateSeen', l.tag); drawUpdates(); }
  if (v === 'pull') updateStudio();
}
let updating = false;
async function updateStudio() { // the banner's Update, or Update now in the notes: git pull or the release zip (server.mjs pullUpdate)
  const l = upd.latest; if (!l || updating) return;
  updating = true; $('#sUpdState').textContent = 'Updating…'; toast(upd.zip ? 'Downloading the update…' : 'Updating…');
  try {
    const r = await api('/studio/update', { method: 'POST', body: { op: 'pull' } });
    const lines = r.output.split('\n').map(x => x.trim()).filter(Boolean); // git's own reason: its fatal / error line, else its first line
    if (!r.ok) throw new Error(lines.find(x => /^(fatal|error):/.test(x)) || lines[0] || 'git pull did not work');
    store.set('updateSeen', l.tag); await checkUpdates(); // now the new version is in Studio's folder: the line says to restart
    finishUpdate();
  } catch (e) { $('#sUpdState').textContent = 'The update did not work: ' + e.message; toast('The update did not work: ' + e.message, 'bad'); }
  finally { updating = false; }
}
async function finishUpdate() { // the restart that starts the new version, at once or later (the button in Settings)
  const n = unsaved().length, lose = n ? ` ${n === 1 ? 'Your unsaved picture is' : `Your ${n} unsaved pictures are`} deleted then: save ${n === 1 ? 'it' : 'them'} first to keep ${n === 1 ? 'it' : 'them'}.` : LOSE; // another tab may have some
  if (!forgeInfo.restartable) return ask('Updated. Close Studio and start it again to finish.' + lose, { title: 'Updated', ok: 'OK' });
  if (await ask('Updated. Restart Studio now to finish? Forge restarts with it.' + lose, { title: 'Updated', ok: 'Restart now' })) restartStudio(true);
}
$('#updLink').onclick = () => { window.open(upd.latest.url, '_blank', 'noopener,noreferrer'); $('#updDlg').close(); };
$('#sUpdShow').onclick = openUpdate;
$('#sUpdPull').onclick = () => updReady() ? finishUpdate() : updateStudio();
$('#updOpen').onclick = () => bar === 'forge' ? showForgeLog() : openUpdate(); // what changed, with Update now in it
$('#updGo').onclick = () => bar === 'forge' ? updateForge() : updateStudio();
$('#updClose').onclick = () => { if (bar === 'forge') store.set('forgeUpdateSeen', fupd.hash); else store.set('updateSeen', upd.latest.tag); drawBar(); };
$('#sUpdCheck').onclick = async () => { // Studio and Forge together; each line says how its own check went
  $('#sUpdState').textContent = $('#sFupdState').textContent = 'Checking…';
  const ok = await Promise.all([checkUpdates('check'), checkForgeUpdates('check')]), news = [upd.newer && 'Studio', fupd.behind && 'Forge'].filter(Boolean);
  if (ok.includes(false)) toast('Could not check everything', 'bad');
  else toast(news.length ? `Update available for ${news.join(' and ')}` : updReady() ? 'Restart Studio to finish its update' : fupd.git ? 'Studio and Forge are up to date' : 'Studio is up to date');
};
$('#sForgeUpd').onclick = () => openSetting('#settings [data-sec="s-about"]');
$('#sUpdates').onchange = async e => {
  D.settings = { ...D.settings, updates: e.target.checked };
  try { if (await persist('settings')) await Promise.all([checkUpdates(), checkForgeUpdates()]); } catch (err) { toast('Could not save: ' + err.message, 'bad'); }
};
// ---------- Forge updates (server.mjs forgeUpdateState): new commits on Forge's GitHub branch, for a git copy of Forge ----------
let fupd = {};
async function checkForgeUpdates(op) { // as checkUpdates: op 'check' says why it failed
  try { fupd = await api('/studio/forge-update', op ? { method: 'POST', body: { op } } : {}); }
  catch (e) { if (op) $('#sFupdState').textContent = 'Could not check: ' + e.message; return false; }
  drawForgeUpdates(); return true;
}
function drawForgeUpdates() {
  const f = fupd, n = f.behind || 0;
  $('#sFupdState').textContent = f.enabled === undefined ? '' : !f.enabled ? UPD_OFF : f.noGit ? 'Git is not installed, so Studio can’t update Forge.'
    : f.owner ? 'Forge’s folder belongs to another Windows user, so git won’t work in it. To allow it, run this once in a command window, then press Check now:'
    : !f.git ? 'Forge is not a git copy: update it the way you installed it.' : !f.checked ? 'Not checked yet.'
    : (!f.upstream ? 'Forge’s branch has no GitHub branch to compare with.' : n ? `${n} update${n > 1 ? 's' : ''} available.` : 'Up to date.') + checkedAt(f.checked);
  $('#sFupdCmd').hidden = !f.owner; $('#sFupdCmd').textContent = f.owner ? `git config --global --add safe.directory "${f.dir}"` : ''; // the user runs it, never Studio
  $('#sFupdShow').hidden = $('#sFupdPull').hidden = !n;
  drawBar();
}
async function showForgeLog() { // the commit list as plain text in the notes dialog; Update now = Update Forge
  $('#updTitle').textContent = 'Forge updates';
  $('#updWhat').textContent = `${fupd.behind} new change${fupd.behind > 1 ? 's' : ''} for branch ${fupd.branch}` + (fupd.behind > 30 ? ' (the newest 30 shown)' : '');
  $('#updNotes').textContent = (fupd.log || '').replace(/\t/g, '  '); // plain text, never HTML
  $('#updPull').hidden = false; $('#updLink').hidden = $('#updHow').hidden = true;
  const v = await dlgResult($('#updDlg'));
  if (v === 'later') { store.set('forgeUpdateSeen', fupd.hash); drawBar(); }
  if (v === 'pull') updateForge();
}
async function updateForge() {
  if (!await ask('Forge closes, updates and starts again. On its first start it may install new packages, which can take a few minutes.', { title: 'Update Forge?', ok: 'Update Forge' })) return;
  $('#sFupdState').textContent = 'Updating Forge…'; $('#sFupdPull').disabled = true;
  try {
    fupd = await api('/studio/forge-update', { method: 'POST', body: { op: 'pull' } }); drawForgeUpdates();
    const done = fupd.restarted ? 'Forge is updated and starting again' : 'Forge is updated';
    if (fupd.kept) await ask(`${done}. Your own changes to ${fupd.kept} did not fit the new version, so the new files are in place and your version is set aside (git stash list, in Forge’s folder).`, { title: 'Forge updated', ok: 'OK' });
    else toast(done);
  } catch (e) { $('#sFupdState').textContent = 'The update did not work: ' + e.message; toast('The update did not work: ' + e.message, 'bad'); }
  finally { $('#sFupdPull').disabled = false; }
}
$('#sFupdShow').onclick = showForgeLog;
$('#sFupdPull').onclick = updateForge;

// ---------- Appearance: a custom background (settings.background; the picture is a file the server names) ----------
// <html data-bg="default | color | gradient | image"> and data-glass, plus --bgx-* for style.css. The head script of index.html
// applies the last values (store 'bgCss') before the page paints.
const BG0 = { kind: 'default', color: '#f4d9e6', c1: '#ffd6e7', c2: '#cfe3ff', angle: 135, fit: 'cover', blur: 0, dim: .35, glass: false };
const bgNow = () => ({ ...BG0, ...D.settings?.background });
function applyBackground(b = bgNow()) {
  const h = document.documentElement, pic = b.kind === 'image' && b.file;
  const image = b.kind === 'color' ? `linear-gradient(${b.color}, ${b.color})` : b.kind === 'gradient' ? `linear-gradient(${b.angle}deg, ${b.c1}, ${b.c2})` : pic ? `url("/studio/background/${b.file}")` : '';
  const kind = image ? b.kind : 'default', glass = kind !== 'default' && b.glass;
  const p = { '--bgx-image': image || 'none', '--bgx-size': pic && b.fit === 'tile' ? 'auto' : pic && b.fit === 'contain' ? 'contain' : 'cover',
    '--bgx-repeat': pic && b.fit === 'tile' ? 'repeat' : 'no-repeat', '--bgx-blur': (pic ? b.blur : 0) + 'px', '--bgx-dim': b.dim };
  h.dataset.bg = kind; h.toggleAttribute('data-glass', glass);
  for (const [k, v] of Object.entries(p)) h.style.setProperty(k, v);
  store.set('bgCss', JSON.stringify({ bg: kind, glass, p }));
}
let bgTab = null; // the options on show: the saved kind, or Picture while none is chosen yet
const bgOut = r => { r.closest('label').querySelector('output').textContent = r.dataset.b === 'dim' ? `${Math.round(r.value * 100)} %` : r.dataset.b === 'angle' ? `${r.value}°` : `${r.value} px`; };
function drawAppearance() {
  const b = bgNow(), tab = bgTab || b.kind;
  $('#sBg').dataset.kind = tab;
  $$('#sBgKind button').forEach(x => x.classList.toggle('on', x.dataset.v === tab));
  $$('#sBgFit button').forEach(x => x.classList.toggle('on', x.dataset.v === b.fit));
  for (const el of $$('#sBg [data-b]')) { if (el.type === 'checkbox') el.checked = b[el.dataset.b]; else el.value = b[el.dataset.b]; if (el.type === 'range') bgOut(el); }
  const img = $('#sBgDrop img'); img.hidden = !b.file; $('#sBgDrop').classList.toggle('has', !!b.file);
  if (b.file) img.src = `/studio/background/${b.file}`; else img.removeAttribute('src');
}
async function saveBg() { try { await persist('settings'); } catch (e) { toast('Could not save: ' + e.message, 'bad'); } }
const bgSet = (change, save) => { D.settings.background = { ...bgNow(), ...change }; applyBackground(); if (save) saveBg(); };
// Upload (a File), a gallery picture ({ from }) or reset ({ reset: true }): the server answers with the new options.
const setBg = what => inOrder(() => setBgNow(what));
async function setBgNow(what) {
  try {
    const r = what instanceof Blob
      ? await fetch('/studio/background', { method: 'POST', body: what, headers: { 'content-type': 'application/octet-stream' } }).then(async r => {
        const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `${r.status} ${r.statusText}`); return j; })
      : await api('/studio/background', { method: 'POST', body: what });
    D.settings.background = r.background; D.rev = { ...D.rev, settings: r.rev.settings }; bgTab = null;
    applyBackground(); drawAppearance();
    toast(what.reset ? 'Background: theme default' : incog ? 'Background set for now: incognito keeps it until you switch it off' : 'Background set');
  } catch (e) { toast('Could not set the background: ' + e.message, 'bad'); }
}
$('#sBgKind').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  bgTab = b.dataset.v;
  if (b.dataset.v !== 'image' || bgNow().file) bgSet({ kind: b.dataset.v }, true); // Picture without one yet: first choose it
  drawAppearance();
};
$('#sBgFit').onclick = e => { const b = e.target.closest('button'); if (b) { bgSet({ fit: b.dataset.v }, true); drawAppearance(); } };
const bgVal = el => el.type === 'checkbox' ? el.checked : el.type === 'range' ? +el.value : el.value;
$('#sBg').addEventListener('input', e => { const el = e.target.closest('[data-b]'); if (!el) return; if (el.type === 'range') bgOut(el); bgSet({ [el.dataset.b]: bgVal(el) }); }); // live
$('#sBg').addEventListener('change', e => { const el = e.target.closest('[data-b]'); if (el) bgSet({ [el.dataset.b]: bgVal(el) }, true); }); // released: saved
$('#sBgDrop input').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) setBg(f); };
$('#sBgDrop').ondragover = e => e.preventDefault();
$('#sBgDrop').ondrop = e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) setBg(f); };
document.addEventListener('paste', e => { // only on Settings (inpaint.js takes pastes on Create)
  if (!$('#settings').classList.contains('on') || $('#sBg').closest('.stab').hidden) return;
  const f = [...e.clipboardData.files].find(f => f.type.startsWith('image/'));
  if (f) { e.preventDefault(); bgTab = 'image'; setBg(f); }
});
$('#sBgReset').onclick = () => setBg({ reset: true });
$('#lbBg').onclick = () => { const h = lbItems[lbIndex]; setBg({ from: h.poster || h.file, time: h.time }); };
// Set as wallpaper: Windows keeps the file's own path, so only a saved picture (never an incognito or unsaved one: Studio deletes those files). Studio keeps no note of it.
$('#lbWall').onclick = async () => {
  const h = lbItems[lbIndex];
  if (h.incog || h.saved === false) return toast('Save the picture first: Windows needs the file to stay where it is', 'bad');
  if (!await ask('Set this picture as your Windows desktop wallpaper?', { title: 'Wallpaper', ok: 'Set as wallpaper' })) return;
  try { await api('/studio/wallpaper', { method: 'POST', body: { file: h.file, time: h.time } }); toast('Wallpaper set ✓ Windows Settings → Personalization → Background changes how it fits'); }
  catch (e) { toast(e.message, 'bad'); }
};
// Use as preview: the checkpoint and LoRAs a picture was made with that are installed now → [{ label, rel }] (rel: server.mjs looks it up)
function previewTargets(h) {
  const G = window.GalFilter, ck = G.modelOf(h), m = ck && lists.models.find(x => x.title.replace(/ \[[0-9a-f]+\]$/, '') === ck), out = [];
  if (m && modelCat(m.filename).rel) out.push({ label: `Checkpoint · ${m.model_name}`, rel: modelCat(m.filename).rel });
  for (const n of G.loraNames(h)) {
    const l = lists.loras.find(l => [l.name, l.alias].some(x => x?.trim().toLowerCase() === n.toLowerCase())), rel = l && modelCat(l.path).rel;
    if (rel && !out.some(t => t.rel === rel)) out.push({ label: `LoRA · ${l.name}`, rel });
  }
  return out;
}
$('#lbPv').onclick = e => {
  const h = lbItems[lbIndex], pop = $('#pvMenu');
  if (incog || h.incog) return toast('Model previews are off while incognito: the picture would be kept', 'bad');
  if (!listed) return toast('Wait until Forge is connected: the model list is not loaded yet');
  const ts = previewTargets(h); if (!ts.length) return toast('None of the models this picture was made with are installed now', 'bad');
  pop.innerHTML = '<h3>Preview of</h3>' + ts.map((t, i) => `<button data-i="${i}">${esc(t.label)}</button>`).join('');
  pop.targets = ts; pop.pic = h;
  try { pop.showPopover(); } catch {}
  placePop(pop, e.currentTarget, true);
};
$('#pvMenu').onclick = async e => {
  const b = e.target.closest('[data-i]'), pop = $('#pvMenu'); if (!b) return;
  const t = pop.targets[+b.dataset.i], h = pop.pic; pop.hidePopover();
  const send = replace => api('/studio/model-preview', { method: 'POST', body: { file: h.file, time: h.time, rel: t.rel, replace } });
  try {
    let r = await send(false);
    if (r.exists) { if (!await ask(`${r.exists} is this model's preview now. Replace it with this picture?`, { ok: 'Replace' })) return; r = await send(true); }
    lists.net = await api('/studio/netinfo').catch(() => lists.net); if ($('#netDlg').open) renderNet();
    toast(`Preview set: ${t.label}`);
  } catch (err) { toast(err.message, 'bad'); }
};

// ---------- layout: collapsible sections + the Customize menu ----------
// Anything with data-sec can be hidden from Customize; <details data-sec> also remembers open/closed. Hiding is visual only.
// Sections marked data-shut start collapsed until opened once (layout.opened); the others start open (layout.closed).
let layout = { hidden: [], closed: [], opened: [] };
// A browser that never opened Studio (no stored layout): Simple, with only Model open. The start code stores both choices.
const FIRST_LOOK = store.get('layout') === null;
try { const s = JSON.parse(store.get('layout')) || {}; layout = { hidden: [...(s.hidden || [])], closed: [...(s.closed || [])], opened: [...(s.opened || [])] }; } catch {}
const libCards = () => $$('.left [data-sec]').some(el => !el.hidden);
function applyLayout() {
  for (const el of $$('[data-sec]')) {
    const id = el.dataset.sec;
    el.hidden = layout.hidden.includes(id);
    if (el.tagName === 'DETAILS') el.open = layout.opened.includes(id) || (!layout.closed.includes(id) && !('shut' in el.dataset));
  }
  document.documentElement.dataset.lib = store.get('lib', 'on') === 'on' && libCards() ? 'on' : 'off';
  store.set('layout', JSON.stringify(layout));
  drawAlsoOn();
}
document.addEventListener('toggle', e => { // details open/closed (the event does not bubble, hence capture)
  const el = e.target; if (el.tagName !== 'DETAILS' || !el.dataset.sec) return;
  const id = el.dataset.sec;
  layout.closed = layout.closed.filter(x => x !== id); layout.opened = layout.opened.filter(x => x !== id);
  layout[el.open ? 'opened' : 'closed'].push(id);
  store.set('layout', JSON.stringify(layout));
}, true);
function drawCustomize() {
  const simple = isSimple(), row = el => { const off = simple && simpleHides(el);
    return `<label class="switchrow${off ? ' simplehid' : ''}"><span>${esc(el.dataset.title)}${off ? '<span class="hint">Shown in Advanced only</span>' : ''}</span><input type="checkbox" class="switch" value="${esc(el.dataset.sec)}"${el.hidden ? '' : ' checked'}></label>`; };
  $('#custList').innerHTML = `${simple ? '<p class="note">Simple view shows only the basic sections. Switch to Advanced to see the gray ones.</p>' : ''}<h3>Picture settings</h3>${$$('.right [data-sec]').map(row).join('')}<h3>Left sidebar</h3>${$$('.left [data-sec]').map(row).join('')}`;
}
$('#custBtn').onclick = () => { drawCustomize(); $('#custDlg').showModal(); };
$('#custList').onchange = e => {
  layout.hidden = layout.hidden.filter(x => x !== e.target.value); if (!e.target.checked) layout.hidden.push(e.target.value);
  applyLayout();
};
$('#custReset').onclick = () => { layout = { hidden: [], closed: [], opened: [] }; store.set('lib', 'on'); applyLayout(); drawCustomize(); toast('Layout reset'); };
// From 1380 px the sidebar is pinned and this shows or hides it (remembered); below, it opens or closes the sidebar's drawer.
$('#libToggle').onclick = () => {
  if (!libCards()) return toast('Presets and Characters are switched off in Customize');
  if (!PINNED.matches) { const open = drawerIs('lib'); show('create'); return setDrawer(open ? '' : 'lib'); }
  store.set('lib', document.documentElement.dataset.lib === 'off' ? 'on' : 'off'); applyLayout();
};
// Drawers: <html data-drawer="lib | set">, never stored. 1100-1379 px: the sidebar slides over the page; under 1100 px the sidebar and
// the settings panel are sheets. The scrim, Esc, a Close button, another tab, or the window crossing 1100 / 1380 px closes them.
const PINNED = matchMedia('(min-width: 1380px)'), WIDE = matchMedia('(min-width: 1100px)');
function drawerIs(d) { return document.documentElement.dataset.drawer === d; }
function setDrawer(d) { if (d) document.documentElement.dataset.drawer = d; else delete document.documentElement.dataset.drawer; }
PINNED.addEventListener('change', () => setDrawer('')); WIDE.addEventListener('change', () => setDrawer(''));
$('#scrim').onclick = () => setDrawer('');
$$('[data-drawer-close]').forEach(b => b.onclick = () => setDrawer(''));
$('#sheetLib').onclick = () => $('#libToggle').click(); // the same checks
$('#sheetSet').onclick = () => setDrawer(drawerIs('set') ? '' : 'set');
// The phone's page leaves room under the fixed dock (style.css --dock-h); the slide-over starts under the header (--head-h).
{ const ro = new ResizeObserver(() => { const s = document.documentElement.style; s.setProperty('--dock-h', $('.dock').offsetHeight + 'px'); s.setProperty('--head-h', $('header').offsetHeight + 'px');
    s.setProperty('--bn-h', $('#forgeBanner').hidden ? '0px' : $('#forgeBanner').offsetHeight + 8 + 'px'); });
  ro.observe($('.dock')); ro.observe($('header')); ro.observe($('#forgeBanner')); }

// ---------- Simple / Advanced (<html data-panel>, store key "panel"; the head script sets it before the page shows) ----------
// Simple shows the sections marked data-simple; CSS hides the rest. Customize still works on top: a section shows only when both allow it.
function isSimple() { return document.documentElement.dataset.panel === 'simple'; }
function simpleHides(el) { return !!el.closest('.right') && !('simple' in el.dataset); }
function setPanel(p) {
  if (p) { store.set('panel', p); if (p === 'simple') document.documentElement.dataset.panel = p; else delete document.documentElement.dataset.panel; }
  $$('#panelSeg button').forEach(b => { const on = b.dataset.panel === (isSimple() ? 'simple' : 'advanced'); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  drawAlsoOn(); if ($('#custDlg').open) drawCustomize();
}
$('#panelSeg').onclick = e => { const b = e.target.closest('[data-panel]'); if (b) setPanel(b.dataset.panel); };
$('#alsoOnShow').onclick = () => setPanel('advanced');
// In Simple: hidden sections that are switched on (unlike their default) still change the pictures, so say which.
function drawAlsoOn() {
  const offInVideo = ['controlnet', 'couple', 'layerdiffuse', 'detaildaemon', 'script']; // style.css hides these in Video
  const on = !isSimple() ? [] : $$('.right .sec:not([data-simple]):not([hidden]):not(.missing):not(.offmode)').filter(el => {
    const s = el.querySelector(':scope > summary > .switch'); return s?.checked && !s.defaultChecked && !(mode === 'video' && (offInVideo.includes(el.dataset.sec) || el.closest('#extOther'))); });
  $('#alsoOnList').textContent = on.map(el => el.dataset.title).join(', '); $('#alsoOn').hidden = !on.length;
}
// Un-hide a section (Customize), open it, and leave Simple if Simple hides it. poses.js uses it for ControlNet.
function revealSec(id) {
  const el = $(`[data-sec="${CSS.escape(id)}"]`); if (!el) return;
  if (layout.hidden.includes(id)) { layout.hidden = layout.hidden.filter(x => x !== id); applyLayout(); }
  if (el.tagName === 'DETAILS') el.open = true;
  if (isSimple() && simpleHides(el)) { setPanel('advanced'); toast(`Switched to Advanced to show ${el.dataset.title}`); }
}

// ---------- views, themes, dialogs, keyboard ----------
// Each tab keeps its scroll place while Studio is open (also over a reload: sessionStorage), so coming back lands where you left.
let viewScroll = {}; try { viewScroll = JSON.parse(sessionStorage.getItem('viewScroll') || '{}'); } catch {}
function show(v) {
  if (!['create', 'gallery', 'settings', 'pnginfo', 'cutout', 'merge', 'manga', 'train', 'civitai', 'danbooru', 'extbrowse', 'learn'].includes(v)) v = 'create';
  const was = $('.view.on')?.id; if (was && was !== v) { viewScroll[was] = scrollY; try { sessionStorage.setItem('viewScroll', JSON.stringify(viewScroll)); } catch {} }
  setDrawer('');
  $$('header [data-view]').forEach(b => b.classList.toggle('on', b.dataset.view === v));
  for (const g of $$('.navgroup')) { const a = g.querySelector('[data-view].on'), m = g.querySelector('.navmenu'); m.classList.toggle('on', !!a); m.firstElementChild.textContent = a ? a.textContent : m.dataset.label; }
  $$('.view').forEach(s => s.classList.toggle('on', s.id === v));
  if (v === 'gallery') renderGallery(); if (v === 'settings') renderSettings(); if (v === 'civitai') window.Civitai?.shown(); if (v === 'danbooru') window.Danbooru?.shown(); if (v === 'extbrowse') window.ExtBrowse?.shown(); if (v === 'learn') window.Learn?.shown(); if (v === 'merge') window.Merge?.shown(); if (v === 'manga') window.Manga?.shown(); if (v === 'train') window.Train?.shown();
  window.Tour?.shown(v); // the first visit offers a tour
  store.set('view', v); miniLive();
  requestAnimationFrame(() => scrollTo(0, viewScroll[v] || 0));
}
addEventListener('resize', () => { for (const p of $$('.navpop:popover-open, .forgepop:popover-open, .libmenu:not(.tagpop):popover-open')) try { p.hidePopover(); } catch {} });
addEventListener('pagehide', () => { const v = $('.view.on')?.id; if (v) { viewScroll[v] = scrollY; try { sessionStorage.setItem('viewScroll', JSON.stringify(viewScroll)); } catch {} } });
$$('header [data-view]').forEach(b => b.onclick = () => { show(b.dataset.view); b.closest('[popover]')?.hidePopover(); });
// The number next to a slider (.slval, in the slider's label): a double-click turns it into a box to type in. Enter or clicking away
// sets the slider, which keeps it within its own min and max and step; Esc leaves it. data-scale: shown ×scale (a % of 0–0.9).
document.addEventListener('dblclick', e => {
  const out = e.target.closest('.slval'), l = out?.closest('label'), r = l && (l.querySelector('input[type=range]') || l.control); // an <output> counts as a label's control
  if (!r || r.type !== 'range' || r.disabled || out.querySelector('input')) return;
  const k = +(out.dataset.scale || 1), box = document.createElement('input'), old = out.textContent;
  Object.assign(box, { type: 'number', className: 'slbox', value: +(r.value * k).toFixed(4), min: r.min * k, max: r.max * k, step: (+r.step || 1) * k });
  box.setAttribute('aria-label', 'Type a number');
  out.textContent = ''; out.append(box); box.focus(); box.select();
  let done = false;
  const end = set => {
    if (done) return; done = true; const v = box.value.trim(); box.remove(); out.textContent = old;
    if (set && v !== '' && isFinite(v)) { r.value = v / k; r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); }
  };
  box.onkeydown = ev => { if (ev.key === 'Enter' || ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); end(ev.key === 'Enter'); } };
  box.onblur = () => end(true);
});
for (const o of $$('.slval')) o.title ||= 'Double-click to type a number';
// The Tools and Find menus, Use in / Vary under a picture, and the Forge pill's menu: under their button, or over it when the
// window has no room below (placePop). right: lined up with the button's right edge.
function menuAt(btn, pop, right) {
  pop.togglePopover();
  if (pop.matches(':popover-open')) placePop(pop, btn, false, !right);
}
for (const m of $$('.navmenu, .menubtn')) { // the header's Tools and Find, and Use in / Vary under a picture
  m.dataset.label = m.firstElementChild.textContent; const pop = m.nextElementSibling;
  m.onclick = () => menuAt(m, pop); pop.addEventListener('toggle', e => m.setAttribute('aria-expanded', e.newState === 'open'));
  if (m.classList.contains('menubtn')) pop.addEventListener('click', e => { if (e.target.closest('button')) pop.hidePopover(); }); // a choice closes the menu
}
// Settings tabs: one .stab on show, the last one remembered per browser (store 'stab'; in incognito only in memory).
function setTab(t) {
  if (!$(`.stab[data-tab="${CSS.escape(t || '')}"]`)) t = 'general';
  $$('.stab').forEach(p => { p.hidden = p.dataset.tab !== t; });
  $$('#stabs button').forEach(b => { const on = b.dataset.tab === t; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  store.set('stab', t);
}
$('#stabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) { setTab(b.dataset.tab); scrollTo(0, 0); } };
// A link into Settings (theme popover, Forge status, banners): its tab, its section opened, scrolled to.
function openSetting(sel) {
  const el = $(sel), sec = el.closest('details.sset');
  show('settings'); setTab(el.closest('.stab').dataset.tab);
  if (sec) sec.open = true;
  requestAnimationFrame(() => el.scrollIntoView({ block: 'start', behavior: 'smooth' }));
}
// Not a step for undo: what was typed before the switch is kept as its own step, and Video's settings swap joins the
// current one (Undo.rebase at the end). quiet: Video's own settings swap is left out (the first draw).
function setMode(m, quiet) {
  const was = mode, swap = !quiet && MODES[m] && m !== was;
  if (swap) window.Undo?.flush();
  mode = MODES[m] ? m : 'txt2img'; store.set('mode', mode); document.documentElement.dataset.mode = mode;
  if (swap) { // each mode keeps its own prompt and negative (store 'modePrompts'); a mode's first visit starts from the ones on screen
    let all; try { all = JSON.parse(store.get('modePrompts')) || {}; } catch { all = {}; }
    const f = readForm(); all[was] = { prompt: f.prompt, negative: f.negative }; store.set('modePrompts', JSON.stringify(all));
    if (all[mode]) writeForm(all[mode]);
  }
  $$('#modes button').forEach(b => { b.classList.toggle('on', b.dataset.mode === mode); b.setAttribute('aria-selected', b.dataset.mode === mode); });
  if (!quiet && was !== mode && (was === 'video' || mode === 'video')) window.Video?.switched(was, mode); // Wan settings in, image settings back
  window.Video?.attr(); window.Inpaint?.fit(); extModeChanged(); syncUI();
  if (swap) window.Undo?.rebase();
}
$('#modes').onclick = e => { const b = e.target.closest('[data-mode]'); if (b) setMode(b.dataset.mode); };
const THEMES = ['light', 'dark', 'black'];
function theme(t) {
  document.documentElement.dataset.theme = t; store.set('theme', t);
  $$('.themes button').forEach(b => { b.classList.toggle('on', b.dataset.theme === t); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', b.dataset.theme === t); });
}
$$('.themes button').forEach(b => b.onclick = () => theme(b.dataset.theme));
// Color palette: <html data-palette>, one of the buttons in .pals (style.css holds the colors). Unknown name: pink.
function palette(p) {
  if (!$(`.pals [data-palette="${CSS.escape(p)}"]`)) p = 'lavender';
  document.documentElement.dataset.palette = p; store.set('palette', p);
  $$('.pals button').forEach(b => { b.classList.toggle('on', b.dataset.palette === p); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', b.dataset.palette === p); });
}
$('#pals').onclick = e => { const b = e.target.closest('button'); if (b) palette(b.dataset.palette); };
// Custom color: one hue, or a gradient of two. Moving a slider picks the Custom palette. Remembered per browser ('hue').
function customHue(pick) {
  const h = document.documentElement, a = +$('#hue1').value, b = +$('#hue2').value, grad = $('#hueGrad').checked;
  h.style.setProperty('--hue', a); h.style.setProperty('--hue2', grad ? b : a); h.toggleAttribute('data-grad', grad);
  $('#hue2').hidden = !grad; store.set('hue', JSON.stringify({ a, b, grad }));
  if (pick && h.dataset.palette !== 'custom') palette('custom');
}
try { const s = JSON.parse(store.get('hue', 'null')); if (s) { $('#hue1').value = s.a; $('#hue2').value = s.b; $('#hueGrad').checked = !!s.grad; $('#hue2').hidden = !s.grad; } } catch {}
$('#hue1').oninput = $('#hue2').oninput = $('#hueGrad').onchange = () => customHue(true);
// Plain: untinted gray surfaces (html data-plain), the colors stay on the buttons. Remembered per browser ('plain').
$('#plainTint').checked = document.documentElement.hasAttribute('data-plain');
$('#plainTint').onchange = e => { document.documentElement.toggleAttribute('data-plain', e.target.checked); store.set('plain', e.target.checked ? '1' : ''); };
$('#themeBtn').onclick = () => openSetting('#sBg');
// The Color-coded legend lists every section by its own title, so a section added later shows up by itself.
const drawLegend = () => { $('#legendSecs').innerHTML = $$('#create [data-sec]').map(el => `<span class="chip" data-tint="${esc(el.dataset.sec)}">${esc(el.querySelector('h2').textContent)}</span>`).join(''); };
drawLegend(); // again when extensions.js adds panels for other extensions
$('#helpBtn').onclick = () => menuAt($('#helpBtn'), $('#helpPop'), true);
$('#helpPop').addEventListener('toggle', e => $('#helpBtn').setAttribute('aria-expanded', e.newState === 'open'));
$('#helpPop').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  $('#helpPop').hidePopover();
  if (b.id === 'hpKeys') $('#helpDlg').showModal(); else if (b.id === 'hpChanges') window.Changes?.open(); else if (b.id === 'hpLearn') show('learn'); else if (b.id === 'hpWelcome') openWelcome(); else window.Tour?.start();
};
$$('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());
// click on the dimmed area closes; a dialog that answers (dlgResult) hears it as Esc, without waiting for 'close'
$$('dialog').forEach(d => d.addEventListener('click', e => { if (e.target === d && d.dispatchEvent(new Event('cancel', { cancelable: true }))) d.close(); }));

document.addEventListener('keydown', e => {
  if (e.ctrlKey && e.key === 'Enter') { e.preventDefault(); return e.target.closest('dialog') && e.target.matches('input, textarea, select') ? undefined : generate(); } // not from a box in a window, which has its own button
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); return window.CmdK?.open(); } // the command bar (cmdk.js), also while typing
  if (e.key === 'Enter' && e.target.matches('.list li, .grid figure')) return e.target.click();
  if (e.key === 'Escape' && document.documentElement.dataset.drawer && !$('dialog[open]') && !$('[popover]:not(#toasts):popover-open')) return setDrawer('');
  if (e.key === 'Escape' && gSelMode && $('#gallery').classList.contains('on') && !$('dialog[open]') && !$('[popover]:not(#toasts):popover-open')) return setSelMode(false);
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input, textarea, select')) return;
  const k = e.key.toLowerCase(), view = /^[1-9]$/.test(k) && (k === '9' ? 'settings' : $$('nav [data-view]:not([data-nokey])')[k - 1]?.dataset.view); // 1-8 follow the tabs (not Train: data-nokey), 9 is Settings
  let hit = true;
  if (cull && $('#lightbox').open && !$('#cullDlg').open && !$('#askDlg').open) { const b = { k: '#cullKeep', arrowup: '#cullKeep', x: '#cullReject', arrowdown: '#cullReject', delete: '#cullReject', z: '#cullUndo', backspace: '#cullUndo', arrowleft: '#lbPrev', arrowright: '#lbNext', f: '#lbFav' }[k]; if (b) $(b).click(); else hit = false; }
  else if ($('#lightbox').open) { const b = { arrowleft: '#lbPrev', arrowright: '#lbNext', f: '#lbFav', c: '#lbCopy', enter: '#lbFull', delete: '#lbForget' }[k]; if (b && !(k === 'enter' && e.target.closest('button, a, summary'))) $(b).click(); else hit = false; } // Enter on a focused button presses that button
  else if ($('dialog[open]')) hit = false;
  else if (view) show(view);
  else if ((k === 'arrowleft' || k === 'arrowright') && $('#create').classList.contains('on')) stepPreview(k === 'arrowleft' ? -1 : 1);
  else if (k === '/') {
    const gal = $('#gallery').classList.contains('on');
    if ($('#civitai').classList.contains('on')) return e.preventDefault(), $('#cvQuery').focus();
    if ($('#danbooru').classList.contains('on')) return e.preventDefault(), $('#dbQuery').focus();
    if ($('#extbrowse').classList.contains('on')) return e.preventDefault(), $('#exQuery').focus();
    if (!gal) { show('create'); if (PINNED.matches ? document.documentElement.dataset.lib === 'off' : !drawerIs('lib')) $('#libToggle').click(); }
    $(gal ? '#gSearch' : '#promptSearch').focus();
  }
  else if (k === 's') { show('create'); $('#sizeBtn').click(); }
  else if (k === 'l') { show('create'); openNet('lora'); }
  else if (k === '0') $('#libToggle').click(); // [ and ] belong to the inpaint brush (inpaint.js)
  else if (k === 'q') { show('create'); if ($('#queueBtn').hidden) toast('The queue is empty'); else $('#queuePop').togglePopover(); }
  else if (k === 't') theme(THEMES[(THEMES.indexOf(document.documentElement.dataset.theme) + 1) % THEMES.length]);
  else if (k === '?') $('#helpDlg').showModal();
  else hit = false;
  if (hit) e.preventDefault(); // so the key isn't also typed into a box that just got focus
});

// ---------- start (after extensions.js has added its fields) ----------
addEventListener('DOMContentLoaded', async () => {
  addSliders(); BASE = readForm();
  theme(document.documentElement.dataset.theme); palette(document.documentElement.dataset.palette || 'lavender'); if (FIRST_LOOK) layout.closed = $$('.right details[data-sec]').filter(el => !('shut' in el.dataset) && el.dataset.sec !== 'model').map(el => el.dataset.sec);
  applyLayout(); setPanel(FIRST_LOOK ? 'simple' : undefined);
  try { D = await api('/studio/data'); } catch (e) { return toast('Could not load your Studio data: ' + e.message, 'bad'); }
  setIncog(D.incognito); // before the form is written: in incognito the page stores nothing from here on
  if (D.notice) toast(D.notice, 'bad'); // the data file could not be read at start (server.mjs loadData), or a crash left unsaved pictures
  applyBackground(); renderPresets(); renderPrompts(); window.Cards?.render(); syncAutoSave();
  // Settings > When Studio opens: continue (the remembered form, mode and recent pictures) or start blank. Blank only
  // changes what is on screen; the gallery, presets and prompt library are untouched, and the form is remembered again from here.
  const blank = D.settings.startup === 'blank', first = noMode(D.presets[0] || {});
  let saved = null; if (!blank) try { saved = JSON.parse(store.get('form')); } catch {}
  writeForm(blank ? { ...BASE, ...first, prompt: '', negative: '' } : { ...BASE, ...(saved || first) });
  if (blank) mode = 'txt2img'; // a blank start keeps the first preset's model, not the settings from before Video
  setMode(mode); window.Undo?.reset(); // undo starts from what is on screen now
  if (!blank) { stripItems = D.history.slice(0, 8); shown = D.history[0] || null; }
  drawPreview();
  show(store.get('view', 'create')); setTab(store.get('stab'));
  watchForge(); watchGpu(); restoreQueue();
  const updates = () => { checkUpdates(); checkForgeUpdates(); window.Civitai?.updates(); };
  updates(); setInterval(updates, 6 * 36e5); // the server asks GitHub at most once a day (and only with a repository set)
  if (D.settings.welcome) openWelcome(); // fresh installs only: default-data.json has it, existing data never got it
});
