// Forge Studio: Say what to change (Vary menu → Say what to change…). The user types a change in plain words ("give her a blue kimono")
// and an Anima checkpoint with an edit LoRA makes it: Forge's edit mode, in which the start picture is a reference and not a start.
// Then only the part that changed is pasted into the picture, so the rest stays exactly as it was, at its full size, however many
// changes follow. Each change is a new picture in the gallery (server.mjs edited()); the source stays. A module loaded after app.js
// (uses $, $$, esc, api, store, toast, lists, listed, modelCat, catsKnown, netMeta, typeDefaults, readForm, withMode, snapshot, start,
// running, queue, bulk, dropGone, showResult, stillUrl, canRedo, D, mode, incog, shown, lbItems, lbIndex, show); the helpers at the top touch no DOM (test.mjs).
import { dilate } from './inpaint.js';
import { recommendFor } from './explain.js';
import { shootoutForm } from './sets.js';

// The LoRAs that can edit: made for Anima, "edit" in the name (AnimeEditV2, anima_edit_v3…; not "Anima Edition").
// ponytail: known by name; read a mark from the file's header if one ever turns up that is named otherwise
export const editLoras = (loras, archOf) => loras.filter(l => /edit(?!ion|or|ed|s\b)/i.test(l.name) && archOf(l) === 'anima');
// The size a change is made at: the picture's shape, about a megapixel at most (what the model draws best), sides in steps of 16
// (Forge refuses the reference otherwise).
export function editSize(w, h, cap = 1.05e6) {
  const k = Math.min(1, Math.sqrt(cap / (w * h)));
  return [w, h].map(v => Math.max(256, Math.round(v * k / 16) * 16));
}
// One text encoder and one VAE among Forge's module files (fits: file → bool), or none unless there are both.
export function fitParts(modules, fits) {
  const isVae = m => /[\\/]VAE[\\/]/i.test(m.filename), ok = modules.filter(fits), two = [ok.find(m => !isVae(m)), ok.find(isVae)];
  return two.every(Boolean) ? two.map(m => m.model_name) : [];
}
// Which part of a picture changed: a and b are RGBA pixels, both w × h. In cells of 8 px: the cell's mean color moved clearly (over hi)
// or it joins such a cell and moved a little (over lo); groups under `least` cells are noise. The mask is grown by `grow` cells.
// Some checkpoints also draw everything a little darker or warmer: that shift is measured (the middle one of all cells) and does not count.
// → { cols, rows, mask (0 / 255 per cell), share (0 to 1), shift: [r, g, b] (how b's colors moved as a whole, 0 to 255) }
const middle = v => Float32Array.from(v).sort()[v.length >> 1] || 0;
export function changedCells(a, b, w, h, { cell = 8, lo = 0.05, hi = 0.12, least = 4, grow = 2 } = {}) {
  const cols = Math.floor(w / cell), rows = Math.floor(h / cell), n = cols * rows, ch = [0, 1, 2].map(() => new Float32Array(n)), mask = new Uint8Array(n), seen = new Uint8Array(n);
  for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) for (let c = 0; c < 3; c++) {
    let t = 0; for (let y = cy * cell; y < (cy + 1) * cell; y++) for (let x = 0, i = (y * w + cx * cell) * 4 + c; x < cell; x++, i += 4) t += b[i] - a[i];
    ch[c][cy * cols + cx] = t / (cell * cell * 255);
  }
  const shift = ch.map(middle).map(v => Math.abs(v) > 0.1 ? 0 : v), d = ch[0].map((_, i) => Math.max(...shift.map((s, c) => Math.abs(ch[c][i] - s)))), noise = middle(d); // over a tenth: most of the picture really changed
  if (noise < 0.08) { lo = Math.max(lo, noise * 1.6); hi = Math.max(hi, noise * 3); }
  hi = Math.max(hi, 0.4 * (Float32Array.from(d).sort()[Math.floor(n * 0.995)] || 0)); // next to closed eyes, a fold drawn a little differently is nothing
  for (let s = 0; s < n; s++) {
    if (seen[s] || d[s] <= hi) continue;
    const got = [s]; seen[s] = 1;
    for (let q = 0; q < got.length; q++) {
      const cx = got[q] % cols, cy = (got[q] - cx) / cols;
      for (let y = Math.max(0, cy - 1); y <= Math.min(rows - 1, cy + 1); y++) for (let x = Math.max(0, cx - 1); x <= Math.min(cols - 1, cx + 1); x++) {
        const i = y * cols + x; if (!seen[i] && d[i] > lo) { seen[i] = 1; got.push(i); }
      }
    }
    if (got.length >= least) for (const i of got) mask[i] = 255;
  }
  const out = dilate(mask, cols, rows, grow);
  return { cols, rows, mask: out, share: out.reduce((t, v) => t + (v ? 1 : 0), 0) / (n || 1), shift: shift.map(v => v * 255) };
}
// Is b still the picture a, whatever its colors (made night, say)? Its lines are in the same places: the two maps of brightness steps
// between cells go together. RGBA pixels, both w × h. A picture drawn without looking at the first one does not pass.
export function samePicture(a, b, w, h, cell = 8) {
  const cols = Math.floor(w / cell), rows = Math.floor(h / cell);
  const steps = px => {
    const l = new Float64Array(cols * rows), out = [];
    for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) for (let y = cy * cell; y < (cy + 1) * cell; y++) for (let x = 0, i = (y * w + cx * cell) * 4; x < cell; x++, i += 4) l[cy * cols + cx] += px[i] * .3 + px[i + 1] * .59 + px[i + 2] * .11;
    for (let y = 0; y < rows - 1; y++) for (let x = 0; x < cols - 1; x++) { const i = y * cols + x; out.push(Math.sqrt(Math.abs(l[i] - l[i + 1]) + Math.abs(l[i] - l[i + cols]))); } // the root: a few hard edges must not decide it alone
    return out;
  };
  const p = steps(a), q = steps(b), mean = v => v.reduce((t, x) => t + x, 0) / (v.length || 1), mp = mean(p), mq = mean(q);
  let pq = 0, pp = 0, qq = 0; for (let i = 0; i < p.length; i++) { const x = p[i] - mp, y = q[i] - mq; pq += x * y; pp += x * x; qq += y * y; }
  return pq / (Math.sqrt(pp * qq) || 1);
}
// Examples to click, in the words that work best, for the one in the picture (his / her by the prompt).
export function editIdeas(prompt = '') {
  const he = /\b(\d\+?boys?|boy|man|male)\b/i.test(prompt) && !/\b(\d\+?girls?|girl|woman|female)\b/i.test(prompt), who = he ? 'his' : 'her';
  return [`Change ${who} outfit to a blue kimono`, `Change ${who} hair color to black`, `Close ${who} eyes`, 'Add round glasses', 'Add black cat ears', `${he ? 'He' : 'She'} raises one hand and waves`];
}
// What to keep out: speech bubbles turn up by themselves with "say" and "talk", unless the change asks for text.
export const editAvoid = words => 'worst quality, low quality, blurry' + (/\b(text|letters?|words?|sign|logo|bubbles?|title|caption)\b/i.test(words) ? '' : ', speech bubble, text');

if (globalThis.document) setup();

function setup() {
  const dlg = $('#editDlg'), img = $('#edImg'), was = $('#edWas'), text = $('#edText'), go = $('#edGo'), say = $('#edSay'), ckpt = $('#edCkpt');
  let trail = [], job = null, timer = 0, last = null, opened = 0; // trail: the picture and what became of it, oldest first; last: { from, words } of the newest change
  const now = () => trail.at(-1), bare = m => m.title.replace(/ \[[0-9a-f]+\]$/, '');
  const ckpts = () => lists.models.filter(m => modelCat(m.filename).arch === 'anima');
  const addon = () => editLoras(lists.loras, l => modelCat(l.path).arch)[0];
  const load = src => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('Could not read that picture')); i.src = src; });
  const canvas = (w, h, pic) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; if (pic) x.drawImage(pic, 0, 0, w, h); return c; };
  const pixels = c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data;

  // The form for an Anima checkpoint m: its text encoder and VAE are its own (from its card), the ones selected in Create or saved for the
  // type, else the first of each that fits. null: there are none.
  function formFor(m) {
    const f = readForm(), d = typeDefaults('anima'), own = netMeta(m.filename).json?.vae_te, has = n => lists.modules.some(x => x.model_name === n);
    const parts = [Array.isArray(own) ? own.map(fileName) : [], f.arch === 'anima' ? f.modules || [] : [], d.modules || [], fitParts(lists.modules, x => modFits(modelCat(x.filename)).includes('anima'))].map(l => l.filter(has)).find(l => l.length);
    return parts ? shootoutForm({ ...f, arch: '' }, bare(m), 'anima', d, {}, parts) : null;
  }
  // One change as a queue job. pic: { file, time, url } of a gallery picture → the job (its raw picture comes to done(entry, small)), or null (a toast says why).
  async function change(h, words, done, seed = -1) {
    const m = ckpts().find(x => bare(x) === ckpt.value) || ckpts()[0], add = addon(); if (!m || !add) return null;
    const pic = await load(stillUrl(h)), [width, height] = editSize(pic.naturalWidth, pic.naturalHeight), small = canvas(width, height, pic), use = formFor(m);
    if (!use) { toast('Anima needs a text encoder and a VAE, and Studio found none. Pick them once in Create with the type Anima.', 'bad'); return null; }
    const fast = recommendFor('anima', use.checkpoint).cfg <= 2; // a turbo checkpoint draws in few steps without CFG
    const over = { ...use, prompt: `<lora:${add.name}:1> ${words}`, negative: editAvoid(words), sampler: 'Euler', scheduler: 'Simple', steps: fast ? 10 : 18, cfg: fast ? 1 : 6, shift: 6, seed, subseed: -1, subseedStrength: 0,
      styles: [], batch: 1, script: '', ad: false, cn: false, fc: false, ld: false, dd: false, spectrum: false, recFace: false, recHands: false, recUp: false, recCut: false, i2iSizeMode: 'size', width, height, i2iResize: '0', i2iDenoise: 1 };
    const j = withMode('img2img', () => snapshot(over, 1, { url: small.toDataURL('image/png'), w: width, h: height })); if (!j) return null; // snapshot said why
    Object.assign(j.body.payload.override_settings, { anima_do_reference: true, reference_max_side: 0 }); // Forge puts both back afterward
    // Forge keeps the last prompt it read and skips reading it when the same words and picture come again (Try again), and it only looks at
    // the start picture while it reads: it would draw something else entirely. A hair of difference in the shift makes it read.
    j.body.payload.distilled_cfg_scale = 6 + Math.random() / 1000;
    Object.assign(j.body, { autoSave: false, priv: incog || !!h.incog });
    return Object.assign(j, { per: 0, pageOnly: true, noRecent: true, thumb: stillUrl(h), label: `Change · ${words.slice(0, 60)}`,
      onDone: ens => { const raw = ens.find(x => !x.grid) || ens[0]; if (raw) Promise.resolve(done(raw, small, pic)).catch(e => { toast('Could not finish the change: ' + e.message, 'bad'); }); },
      onCut: ens => ens.forEach(forget) }); // stopped: half a picture is of no use
  }
  const forget = async raw => { const r = await bulk('forget', [raw]); if (r) dropGone(r.gone); }; // the model's own answer: only its changed part is kept
  // pic with the changed part of the answer pasted in, at pic's own size → { c, share }
  async function paste(raw, small, pic) {
    const ans = await load(stillUrl(raw)), W = pic.naturalWidth, H = pic.naturalHeight, m = changedCells(pixels(small), pixels(canvas(small.width, small.height, ans)), small.width, small.height);
    const k = canvas(m.cols, m.rows), kx = k.getContext('2d'), d = kx.createImageData(m.cols, m.rows); for (let i = 0; i < m.mask.length; i++) d.data[i * 4 + 3] = m.mask[i]; kx.putImageData(d, 0, 0);
    const part = canvas(W, H, ans), px = part.getContext('2d');
    if (m.shift.some(v => Math.abs(v) >= 1)) { const f = px.getImageData(0, 0, W, H); for (let i = 0; i < f.data.length; i += 4) for (let c = 0; c < 3; c++) f.data[i + c] -= m.shift[c]; px.putImageData(f, 0, 0); } // back to the picture's own tone
    px.globalCompositeOperation = 'destination-in'; px.drawImage(k, 0, 0, W, H); // cells drawn big: a soft edge about a cell wide
    const c = canvas(W, H, pic); c.getContext('2d').drawImage(part, 0, 0); return { c, share: m.share };
  }

  // ---------- the window ----------
  function draw() {
    const h = now(), before = trail.at(-2); if (!h) return;
    img.src = stillUrl(h); was.hidden = true; if (before) was.src = stillUrl(before);
    const n = trail.length - 1; $('#edDone').hidden = !n; go.disabled = !!job || !ready(); text.disabled = !!job;
    $('#edIdeas').innerHTML = editIdeas(h.prompt).map(t => `<button class="chip" type="button">${esc(t)}</button>`).join('');
  }
  function ready() { // what is missing, if anything
    const has = ckpts().length, add = addon();
    $('#edNeed').hidden = !listed || !!(has && add);
    $('#edNeedText').textContent = !has ? 'This needs an Anima checkpoint, and none is in Forge’s folder.' : 'This needs an edit LoRA for Anima: a small file that teaches the checkpoint to change a picture. “Anima Edit” on CivitAI is one that works (350 MB, free; its license does not allow paid work).';
    $('#edGet').textContent = has ? 'Show it on CivitAI' : 'Open CivitAI';
    return !!(has && add);
  }
  function fillCkpt(h) {
    const list = ckpts().map(bare), stem = v => String(v || '').replace(/\.(safetensors|ckpt|gguf)$/i, ''), fav = [h.model, store.get('edCkpt'), readForm().checkpoint, typeDefaults('anima').checkpoint].map(x => list.find(v => x && stem(v) === stem(x))).find(Boolean) || list[0] || ''; // the picture's own first: it changes the least around it
    fill(ckpt, list.map(v => [v, v.replace(/\.[^.]+$/, '')]), fav); ckpt.value = fav; $('#edMore').hidden = list.length < 2;
  }
  function open(h) {
    if (!canRedo(h)) return;
    if (mode === 'video') return toast('Leave Video first: the form holds Wan’s settings there', 'bad');
    if (!listed) return toast('Wait until Forge is connected: the model list is not loaded yet');
    trail = [h]; job = last = null; opened++; text.value = ''; say.textContent = ''; fillCkpt(h); draw(); dlg.showModal(); text.focus();
  }
  // While a change is made: the dock's own words, and what to say when the job left without a picture (stopped, removed, failed).
  function watch() {
    clearInterval(timer);
    timer = setInterval(() => {
      if (!job) return clearInterval(timer);
      if (running?.id === job.id) say.textContent = $('#progText').textContent; else if (queue.some(j => j.id === job.id)) say.textContent = forgeUp ? 'Waiting for the pictures before it…' : 'Waiting for Forge…';
      else if (!job.came) { job = null; say.textContent = 'Stopped: nothing was changed.'; draw(); }
    }, 400);
  }
  async function run(from, words) {
    const mine = opened; go.disabled = true; say.textContent = 'Getting ready…';
    let j; try {
      j = await change(from, words, async (raw, small, pic) => {
        j.came = true; if (mine === opened) say.textContent = 'Putting it into the picture…';
        let msg = '', en = null;
        try {
          const { c, share } = await paste(raw, small, pic);
          if (!share) msg = 'Nothing changed. Say it another way, shorter and one thing at a time.';
          else [en] = await api('/studio/edited', { method: 'POST', body: { file: from.file, time: from.time, words, png: c.toDataURL('image/png'), priv: !!raw.incog } });
        } catch (e) { msg = 'Could not finish the change: ' + e.message; }
        await forget(raw);
        if (en) { D.history.unshift(en); showResult(en); if (en.error) toast(en.error, 'bad'); }
        if (job === j) job = null; if (mine !== opened) return; // the window shows another picture by now: this one is in the gallery
        if (en) { trail = [...trail.slice(0, trail.indexOf(from) + 1), en]; last = { from, words }; text.value = ''; }
        say.textContent = msg || 'Done. It is a new picture in your gallery.'; draw(); if (dlg.open) text.focus();
      });
    } catch (e) { say.textContent = ''; toast(e.message, 'bad'); }
    if (!j) { say.textContent = ''; return draw(); }
    job = j; draw(); start(j); watch();
  }
  go.onclick = () => { const w = text.value.trim(); if (!w) { say.textContent = 'Type what should change first.'; return text.focus(); } run(now(), w); };
  text.onkeydown = e => { if (e.key === 'Enter' && !go.disabled) { e.preventDefault(); go.click(); } };
  $('#edIdeas').onclick = e => { const b = e.target.closest('button'); if (b && !text.disabled) { text.value = b.textContent; text.focus(); } };
  $('#edBack').onclick = () => { if (job || trail.length < 2) return; trail.pop(); last = null; say.textContent = 'One step back. The picture you left stays in the gallery.'; draw(); };
  $('#edAgain').onclick = () => { if (job || !last) return; run(last.from, last.words); };
  const peek = on => { if (trail.length > 1) was.hidden = !on; }, hold = $('#edHold');
  hold.onpointerdown = () => peek(true); for (const t of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) hold.addEventListener(t, () => peek(false));
  hold.onkeydown = e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); peek(true); } }; hold.onkeyup = () => peek(false);
  ckpt.onchange = () => store.set('edCkpt', ckpt.value);
  $('#edGet').onclick = () => { dlg.close(); if (ckpts().length) window.Civitai.openId(2650553, 3089149); else show('civitai'); };
  dlg.addEventListener('close', () => { clearInterval(timer); for (const i of [img, was]) i.removeAttribute('src'); });
  document.addEventListener('click', e => { // in the Vary menus, under the preview and in an open picture
    const b = e.target.closest('.libmenu [data-edit]'); if (!b) return;
    const h = b.closest('#lightbox') ? lbItems[lbIndex] : shown; if (!h) return;
    if ($('#lightbox').open) $('#lightbox').close(); open(h);
  });
  window.Edit = { open, change, forget, load, canvas, pixels, ready: () => !!(ckpts().length && addon()), fillCkpt };
  (window.COMMANDS ||= []).push({ name: 'Say what to change', hint: 'Change a picture with words: clothes, hair, eyes, small things', keys: 'edit words instruct change outfit hair kimono glasses remove add',
    run: () => { const h = $('#lightbox').open ? lbItems[lbIndex] : shown; if (!canRedo(h)) return toast('Make or open a picture first'); if ($('#lightbox').open) $('#lightbox').close(); open(h); } });
}
