// Forge Studio: "CivitAI notes" in the Model section. Looks the picked checkpoint up on CivitAI by its hash, only when the button is
// pressed (what it found is kept per model in this browser), and shows the base model, the trigger words and the settings the
// creator's sample pictures used most (used as the checkpoint's first settings). A module loaded after app.js; uses its helpers ($, esc, api, store, toast,
// readForm, writeForm, lists).

// CivitAI's "DPM++ 2M Karras" (A1111 style) or "er_sde_simple" (ComfyUI style) → sampler and scheduler
export function splitSampler(s) {
  const m = /^(.*?)[\s_]+(Karras|Exponential|SGM[\s_]Uniform|KL[\s_]Optimal|DDIM[\s_]Uniform|Linear[\s_]Quadratic|Align[\s_]Your[\s_]Steps|Simple|Normal|Beta|Uniform)$/i.exec(String(s || '').trim());
  return m ? { sampler: m[1], scheduler: m[2] } : { sampler: String(s || '').trim() };
}
// ComfyUI's names → comparable with Forge's: "euler_ancestral" ~ "Euler a", "dpmpp_2m_sde_gpu" ~ "DPM++ 2M SDE", "uni_pc" ~ "UniPC"
const norm = s => s.toLowerCase().replace(/dpmpp/g, 'dpm++').replace(/_?ancestral/g, 'a').replace(/_gpu$/, '').replace(/[^a-z0-9+]/g, '');
// The form patch for the creator's settings: only values the notes have, only samplers and schedulers this Forge lists
export function applyPatch(n, samplers = [], scheds = []) {
  const p = {}, s = splitSampler(n.sampler);
  const pick = (list, want) => list.find(x => norm(x) === norm(want)) || list.find(x => norm(x).startsWith(norm(want)));
  if (s.sampler && pick(samplers, s.sampler)) p.sampler = pick(samplers, s.sampler);
  if (s.scheduler && pick(scheds, s.scheduler)) p.scheduler = pick(scheds, s.scheduler);
  if (n.steps > 0) p.steps = n.steps;
  if (n.cfg > 0) p.cfg = n.cfg;
  if (n.clip > 0) p.clipSkip = n.clip;
  return p;
}

// A checkpoint's first settings, before anything is remembered for it: the base (the type's defaults) with what the creator's
// sample pictures used on top (saved in its .json by a CivitAI download). Only the remembered keys.
export const firstSettings = (base, creator, samplers = [], scheds = []) => ckptPick({ ...base, ...(creator ? applyPatch(creator, samplers, scheds) : {}) });

// Settings remembered per checkpoint (D.ckptSettings[checkpoint]): what the form held when you last generated with it
export const CKPT_KEYS = ['sampler', 'scheduler', 'steps', 'cfg', 'shift', 'clipSkip'];
export const ckptPick = f => Object.fromEntries(CKPT_KEYS.filter(k => f?.[k] !== undefined && f[k] !== null && f[k] !== '').map(k => [k, f[k]]));
export const ckptWords = m => [m?.sampler, m?.steps && `${m.steps} steps`, m?.cfg && `CFG ${m.cfg}`].filter(Boolean).join(' · ') || 'saved settings';

if (globalThis.document) setup();

function setup() {
  const box = $('#modelNotes'), btn = $('#modelNotesBtn'), sel = $('#checkpoint');
  const hashOf = () => { const want = sel.value, m = (lists.models || []).find(m => (m.title || '').replace(/ \[[0-9a-f]+\]$/, '') === want); return m?.sha256 || m?.hash || ''; };
  const key = h => 'mn:' + h.slice(0, 12).toLowerCase();
  const read = h => { try { return JSON.parse(store.get(key(h)) || 'null'); } catch { return null; } };
  const opts = id => [...$(`#${id}`).options].map(o => o.value);
  let cur = null;
  function draw(n) {
    cur = n; box.hidden = !n; if (!n) return;
    if (n.none) { box.innerHTML = `<span>CivitAI does not know this file. Models downloaded from elsewhere, merges and renamed files often are not there.</span>`; return; }
    const used = [n.sampler, n.steps && `${n.steps} steps`, n.cfg && `CFG ${n.cfg}`, n.clip && `clip skip ${n.clip}`].filter(Boolean).join(' · ');
    box.innerHTML = `<b>${esc(n.name)}</b>${n.version ? ` <span class="hint">${esc(n.version)}</span>` : ''}${n.base ? ` · ${esc(n.base)}` : ''}` +
      (n.words?.length ? `<div><span class="hint">Trigger words:</span> ${esc(n.words.slice(0, 6).join(', '))}</div>` : '') +
      (used ? `<div><span class="hint">The creator's ${n.n} sample pictures mostly used:</span> ${esc(used)} <button class="mini" id="mnApply" type="button" title="Put the creator's settings in the form now">Apply these</button></div><div class="hint">Studio uses these the first time you pick this checkpoint.</div>` : '<div class="hint">Its sample pictures carry no settings.</div>') +
      `<div class="row tight"><a class="mini" href="${esc(n.url)}" target="_blank" rel="noopener noreferrer">Open on CivitAI</a><button class="mini" id="mnHide" type="button" title="Hide these notes for this model">Hide</button></div>`;
  }
  box.onclick = e => {
    if (e.target.closest('#mnApply')) {
      const p = applyPatch(cur, opts('sampler'), opts('scheduler'));
      if (!Object.keys(p).length) return toast('Nothing of that is available in this Forge');
      window.Undo?.mark('Applied CivitAI’s settings'); writeForm(p); toast(`Applied: ${Object.entries(p).map(([k, v]) => `${k} ${v}`).join(', ')}`);
    }
    if (e.target.closest('#mnHide')) { const h = hashOf(); if (h) store.set(key(h), JSON.stringify({ ...cur, hidden: true })); box.hidden = true; }
  };
  async function look() {
    const h = hashOf();
    if (!h) return toast('Forge has not hashed this model yet. It does that when the model is loaded once; try again after a picture.');
    btn.disabled = true; btn.textContent = 'Asking CivitAI…';
    try {
      const n = await api('/studio/civitai/notes?hash=' + encodeURIComponent(h));
      const keep = n || { none: true }; store.set(key(h), JSON.stringify(keep)); draw(keep);
    } catch (e) { toast('CivitAI did not answer: ' + e.message, 'bad'); }
    finally { btn.disabled = false; btn.textContent = 'CivitAI notes'; }
  }
  btn.onclick = look;
  function changed() { const h = hashOf(), n = h && read(h); draw(n && !n.hidden ? n : null); drawMem(); }
  sel.addEventListener('change', changed);
  new MutationObserver(changed).observe(sel, { childList: true }); // the list arrives after Forge connects (and after every picked checkpoint: writeForm redraws the list)

  // ---------- Remember settings per checkpoint ----------
  // Saved when you generate or queue (not Video, not incognito: it would record which checkpoints you used); put back only when YOU pick
  // the checkpoint (the select's own change, the Browse window, a model type): never by writeForm, so presets, PNG Info, undo and
  // Video's swap leave it alone. A renamed checkpoint starts fresh. // ponytail: move the entry in public/rename.mjs renameIn if people ask
  const on = () => D.settings.ckptMemory !== false, nice = n => String(n).replace(/\.[^.]+$/, '').replace(/^.*[\\/]/, '');
  const mem = () => D.ckptSettings || (D.ckptSettings = {});
  function drawMem() {
    const m = on() && mem()[sel.value], line = $('#ckptMem');
    line.hidden = !m; if (m) $('#ckptMemText').textContent = 'Remembered for this checkpoint: ' + ckptWords(m);
  }
  function remember(f) {
    if (!on() || incog || mode === 'video' || !f?.checkpoint) return;
    const m = ckptPick(f);
    if (!Object.keys(m).length || JSON.stringify(m) === JSON.stringify(mem()[f.checkpoint])) return;
    D.ckptSettings = { ...mem(), [f.checkpoint]: m }; drawMem(); drawSet();
    persist('ckptSettings').catch(() => {});
  }
  // Nothing remembered yet: the creator's settings from CivitAI (saved by a download, or by a "CivitAI notes" look), else the defaults
  // for its type (your saved ones, else Studio's recommended)
  function seed(name) {
    const m = (lists.models || []).find(m => (m.title || '').replace(/ \[[0-9a-f]+\]$/, '') === name), file = m?.filename, a = file && modelCat(file).arch;
    const h = m?.sha256 || m?.hash || '', looked = h && read(h), notes = looked && !looked.none && looked.sampler ? looked : null;
    const creator = (file && netMeta(file).json?.civitai?.creator) || notes; if (!a && !creator) return null;
    const base = !a ? {} : 'forge_preset_models' in forgeOpts && !forgeOpts[`${a}_t2i_saved`] ? window.recommendFor?.(a, name) : typeDefaults(a);
    const s = firstSettings(base, creator, opts('sampler'), opts('scheduler')); return Object.keys(s).length ? { ...s, how: creator ? 'creator' : 'type' } : null;
  }
  // Puts the checkpoint's own settings back, or its first ones (one undo step, a toast). marked: the caller already made the undo step.
  // quiet: the caller says it in its own toast. Returns the words, or '' when nothing was put back.
  function restore(name, { marked = false, quiet = false } = {}) {
    const saved = on() && mode !== 'video' && name && mem()[name], first = !saved && on() && mode !== 'video' && name && seed(name);
    const { how, ...m } = saved || first || {};
    if (!Object.keys(m).length) return '';
    const now = ckptPick(readForm()); if (Object.keys(m).every(k => now[k] === m[k])) return ''; // already so
    if (!marked) window.Undo?.mark('Settings for ' + nice(name));
    writeForm(m);
    const w = ckptWords(m); if (!quiet) toast(saved ? `Your settings for ${nice(name)} are back: ${w}` : `${how === 'creator' ? 'The creator’s settings' : 'Recommended settings'} for ${nice(name)}: ${w}`);
    return w;
  }
  sel.addEventListener('change', () => restore(sel.value));
  $('#ckptForget').onclick = () => { const { [sel.value]: gone, ...rest } = mem(); D.ckptSettings = rest; drawMem(); drawSet(); persist('ckptSettings').catch(() => {}); toast('Forgot the settings for ' + nice(sel.value)); };
  // Settings → Models
  const drawSet = () => { const n = Object.keys(mem()).length; $('#sCkptMem').checked = on(); $('#sCkptForget').textContent = `Forget all (${n})`; $('#sCkptForget').disabled = !n; };
  $('#sCkptMem').onchange = async e => {
    D.settings.ckptMemory = e.target.checked; drawMem();
    try { if (await persist('settings')) toast(e.target.checked ? 'Checkpoint settings are remembered' : 'Checkpoint settings are no longer remembered or put back'); } catch (err) { toast('Could not change that: ' + err.message, 'bad'); }
  };
  $('#sCkptForget').onclick = async () => {
    const n = Object.keys(mem()).length; if (!n) return;
    if (!await ask(`Forget the settings remembered for ${plural(n, 'checkpoint')}? Your presets and pictures are not touched.`, { danger: true, ok: 'Forget all' })) return;
    D.ckptSettings = {}; drawMem(); drawSet();
    try { await persist('ckptSettings'); toast('Forgot every remembered checkpoint setting'); } catch (err) { toast('Could not change that: ' + err.message, 'bad'); }
  };
  (window.COMMANDS ||= []).push({ name: 'Forget the settings remembered for this checkpoint', hint: 'Create → Model', keys: 'ckpt memory', run: () => { if (mem()[sel.value]) $('#ckptForget').click(); else toast('Nothing is remembered for this checkpoint'); } });
  window.CkptMem = { remember, restore, seed, settings: drawSet };
  drawSet(); changed();
}
