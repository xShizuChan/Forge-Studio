// Forge Studio: "CivitAI notes" in the Model section. Looks the picked checkpoint up on CivitAI by its hash, only when the button is
// pressed (what it found is kept per model in this browser), and shows the base model, the trigger words and the settings the
// creator's sample pictures used most, with Apply. A module loaded after app.js; uses its helpers ($, esc, api, store, toast,
// readForm, writeForm, lists).

// CivitAI's "DPM++ 2M Karras" → Forge's sampler and scheduler
export function splitSampler(s) {
  const m = /^(.*?)\s+(Karras|Exponential|SGM Uniform|Simple|Normal|Beta|Uniform)$/i.exec(String(s || '').trim());
  return m ? { sampler: m[1], scheduler: m[2] } : { sampler: String(s || '').trim() };
}
// The form patch Apply makes: only values the notes have, only samplers and schedulers this Forge lists
export function applyPatch(n, samplers = [], scheds = []) {
  const p = {}, s = splitSampler(n.sampler);
  const pick = (list, want) => list.find(x => x.toLowerCase() === want.toLowerCase()) || list.find(x => x.toLowerCase().startsWith(want.toLowerCase()));
  if (s.sampler && pick(samplers, s.sampler)) p.sampler = pick(samplers, s.sampler);
  if (s.scheduler && pick(scheds, s.scheduler)) p.scheduler = pick(scheds, s.scheduler);
  if (n.steps > 0) p.steps = n.steps;
  if (n.cfg > 0) p.cfg = n.cfg;
  if (n.clip > 0) p.clipSkip = n.clip;
  return p;
}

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
      (used ? `<div><span class="hint">The creator's ${n.n} sample pictures mostly used:</span> ${esc(used)} <button class="mini" id="mnApply" type="button">Apply these</button></div>` : '<div class="hint">Its sample pictures carry no settings.</div>') +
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
  function changed() { const h = hashOf(), n = h && read(h); draw(n && !n.hidden ? n : null); }
  sel.addEventListener('change', changed);
  new MutationObserver(changed).observe(sel, { childList: true }); // the list arrives after Forge connects
  changed();
}
