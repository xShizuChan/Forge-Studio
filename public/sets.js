// Forge Studio: picture sets. Several queue jobs that belong together and end in one result: Pick from 9 (nine seeds), Compare
// checkpoints (one picture per checkpoint), Make missing LoRA previews, and the Style catalog. The pattern is the LoRA weight test's
// and the character sheet's, with plain data on each job (job.set = { id, i }, no closures: the saved queue can keep it) and the
// kind's own code in a Map here. app.js calls Sets.done(job, entries) after a job's pictures came in and Sets.tick() whenever the
// queue changes or a dialog closes. The pure functions touch no DOM (test.mjs). A module loaded after app.js; uses its helpers
// ($, esc, toast, plural, queue, running, pump, snapshot, shot, withMode, readForm, writeForm, Q_MAX, saveImage, finishJob…).
import { poseForm, hasParts, removeParts } from './poses.js';
import { findLoras, removeLora, sureType, loraClash } from './prompttools.js';

// The set's cell a finished job belongs to, or null. A job restored from the saved queue keeps its old job.set, so the set id alone
// is not enough: the cell must name this very job (a picture never lands in another set's cell).
export const cellOf = (sets, job) => { const c = job?.set && sets.get(job.set.id)?.cells[job.set.i]; return c && c.jobId === job.id ? c : null; };
// A set is over when none of its jobs runs or waits (a stopped, skipped or removed job with no picture counts as over).
export const setOver = (cells, runningId, queuedIds) => cells.every(c => c.jobId !== runningId && !queuedIds.includes(c.jobId));

// Pick from 9: a seed of 0 or more gives that seed and the next eight; else nine different random whole numbers below 2^32.
export function nineSeeds(seed, rand = Math.random) {
  if (Number.isFinite(seed) && seed >= 0) return Array.from({ length: 9 }, (_, i) => seed + i);
  const out = new Set();
  while (out.size < 9) { let v = Math.floor(rand() * 2 ** 32); while (out.has(v)) v = (v + 1) % 2 ** 32; out.add(v); }
  return [...out];
}

// Compare checkpoints: what one checkpoint's picture changes in the form. Same model type: only the checkpoint. Another type: its
// type, sampler, scheduler, steps, CFG and shift from the type's saved defaults (never its size or checkpoint); then what was
// remembered for that checkpoint (modelnotes.js) on top. arch: the checkpoint's type; f.arch: the form's.
// Text encoder / VAE: the checkpoint's own (its .json's vae_te, as Browse uses), else the type's saved ones when there are any,
// and for another type always (even an empty list: the form's belong to the form's type and are never sent with it); the form's
// only for the same type. null: a type that needs them has none, so its picture can't be made.
const OTHER_TYPE = ['sampler', 'scheduler', 'steps', 'cfg', 'shift'], MEMORY = ['sampler', 'scheduler', 'steps', 'cfg', 'shift', 'clipSkip'];
export const NEEDS_PARTS = ['anima', 'qwen', 'qwen21', 'zit', 'lumina', 'klein']; // checkpoints of these types hold no text encoder or VAE
export function shootoutForm(f, ckpt, arch, defaults = {}, memory, own = []) {
  const out = { checkpoint: ckpt }, other = !!arch && arch !== f.arch, mine = Array.isArray(own) ? own.filter(Boolean) : [];
  if (other) { out.arch = arch; for (const k of OTHER_TYPE) if (defaults?.[k] !== undefined) out[k] = defaults[k]; }
  if (mine.length) out.modules = mine;
  else if (other) out.modules = Array.isArray(defaults?.modules) ? defaults.modules.filter(Boolean) : [];
  for (const k of MEMORY) if (memory?.[k] !== undefined && memory[k] !== null && memory[k] !== '') out[k] = memory[k];
  const mods = out.modules || f.modules || [];
  return NEEDS_PARTS.includes(arch || f.arch) && !mods.length ? null : out;
}

// Make missing LoRA previews: the LoRA at its weight, its first six trigger words, then the test prompt. Commas tidied.
const trim = s => String(s ?? '').replace(/^[\s,]+|[\s,]+$/g, '');
export function previewPrompt(name, weight, trig, base) {
  const words = String(trig || '').split(/[,\n]/).map(trim).filter(Boolean).slice(0, 6);
  return [`<lora:${name}:${weight}>`, ...words, trim(base)].filter(Boolean).join(', ');
}
// The LoRAs with no preview picture that fit the model (fits: it → bool).
export const needPreview = (items, fits) => items.filter(it => !it.preview && fits(it));
// The prompt without its <lora:…> tags (and the comma after each).
export function withoutLoras(text) {
  let t = String(text ?? '');
  for (let n = findLoras(t).length; n > 0; n--) t = removeLora(t, 0);
  return trim(t);
}

// Style catalog: item { id, kind: 'tag' | 'lora', name, add, arch, file, time }. The same kind, name and type is replaced; newest
// first; 500 at most.
export const CATALOG_MAX = 500;
export const catalogPut = (list, item) =>
  [item, ...list.filter(x => !(x.kind === item.kind && x.arch === item.arch && String(x.name).toLowerCase() === String(item.name).toLowerCase()))].slice(0, CATALOG_MAX);
// What a style adds to the prompt: a tag as typed, a LoRA as its tag at that weight and its first trigger words.
export const styleText = (kind, name, weight, trig) => kind === 'lora' ? previewPrompt(name, weight, trig, '') : trim(name);

if (globalThis.document) setup();

function setup() {
  const sets = new Map(); // id → { id, kind, title, cells: [{ jobId, cap, data, entry }], cell?, finish, quiet, … }
  let nid = 0; // set ids: this page's id and a counter, so a kept job of an earlier visit never names a set of this one
  const ending = () => !forgeUp ? '. It starts when Forge is back' : qPaused ? ' (paused: press Resume in Queue)' : '';
  const dlg = $('#setDlg');

  // ---------- the helper ----------
  // cells: [{ over, cap, data, draft?, src? }]. over: form fields for that picture; draft: the whole form of a draft (Finish makes it in full);
  // src: its own start image ({ url, w, h }) instead of the form's.
  // opts: { mode, shot (the Draft switch counts), keep (pictures are saved, not left unsaved), quiet (finish even with a dialog open),
  //   hint, cols (grid columns on a wide window), foot ({ name: fn(set, madeCells) } for data-foot buttons), cell(cell, set), finish(set, madeCells),
  //   none(set) (over without a picture), each(job, cell) (a last word on every job) }. → the set, or null (a toast says why).
  function make(kind, title, cells, opts = {}) {
    if (!cells.length) return null;
    if (queue.length + cells.length > Q_MAX) { toast(`The queue holds ${Q_MAX} waiting jobs at most: ${title} needs ${plural(cells.length, 'place')}`, 'bad'); return null; }
    const id = `${PAGE_ID}-${++nid}`, jobs = [], set = { ...opts, id, kind, title, cells: [] };
    for (const [i, c] of cells.entries()) {
      const job = withMode(opts.mode || mode, () => (opts.shot ? shot : snapshot)(c.over, 1, c.src)); // Create's "Then" steps never run on a set's pictures (app.js recipeAfter)
      if (!job) return null; // snapshot said why
      if (c.draft) { job.body.draft = draftOf(c.draft); job.form = c.draft; }
      Object.assign(job, { per: 0, set: { id, i }, label: `${job.body.draft ? 'Draft · ' : ''}${title} · ${c.cap}` });
      if (!opts.keep) job.body.autoSave = false; // kept unsaved, like a sheet's cells
      opts.each?.(job, c);
      set.cells.push({ jobId: job.id, cap: c.cap, data: c.data }); jobs.push(job);
    }
    sets.set(id, set); queue.push(...jobs); pump();
    toast(`${title}: ${plural(jobs.length, 'picture')} in the queue${ending()}`);
    return set;
  }
  // From run() (app.js), after a job's pictures came in (not for a stopped one).
  function done(job, entries) {
    const s = job.set && sets.get(job.set.id), c = cellOf(sets, job), en = entries.find(x => !x.grid) || entries[0];
    if (!c || !en) return;
    c.entry = en;
    try { s.cell?.(c, s); } catch (e) { console.error(e); } // never into run()'s own error handling
  }
  // From syncDock() and when a dialog closes: a set whose jobs are all over goes to its kind's finish, once.
  const finishing = new Set(); // Pick from 9 tiles whose Finish job runs or waits
  function tick() {
    for (const c of finishing) { // a Finish job that left without a picture (skipped, stopped, removed, failed): the tile can finish again
      if (c.state !== 'busy') { finishing.delete(c); continue; }
      if (c.finJob === running?.id || queue.some(j => j.id === c.finJob)) continue;
      finishing.delete(c); c.state = ''; if (dlg.open) drawSet();
    }
    for (const s of [...sets.values()]) {
      if (!setOver(s.cells, running?.id, queue.map(j => j.id)) || (!s.quiet && $('dialog[open]'))) continue;
      sets.delete(s.id);
      const made = s.cells.filter(c => c.entry);
      if (!made.length) { toast(`${s.title} stopped: no picture was made`, 'bad'); s.none?.(s); continue; }
      const bad = e => toast(`${s.title}: ${e.message || e}`, 'bad');
      try { Promise.resolve(s.finish(s, made)).catch(bad); } catch (e) { bad(e); } // at once: the next set sees this one's dialog open
    }
  }

  // ---------- the result dialog: one for Pick from 9 and Compare checkpoints ----------
  let cur = null; // { s, made }
  const shownOf = c => c.fin || c.entry;
  function drawSet() {
    if (!cur) return;
    const { s, made } = cur;
    $('#setGrid').style.setProperty('--cols', Math.min(s.cols && innerWidth >= 700 ? s.cols : 3, made.length)); // s.cols: a wider grid on a wide window
    $('#setGrid').innerHTML = made.map((c, i) => `<figure><button class="setpic" data-pic="${i}" title="Open it big"><img src="${esc(stillUrl(shownOf(c)))}" alt="${esc(c.cap)}"></button>` +
      `<figcaption><span>${esc(c.cap)}</span><span class="row tight">${s.btns(c, i)}</span></figcaption></figure>`).join('');
  }
  function openSet(s, made, foot = []) {
    cur = { s, made };
    $('#setTitle').textContent = s.title; $('#setHint').textContent = s.hint || '';
    $('#setFoot').innerHTML = [...foot, '<button class="ghost" data-foot="close">Close</button>'].join('');
    drawSet(); dlg.showModal();
  }
  $('#setGrid').onclick = e => {
    const p = e.target.closest('[data-pic]');
    if (p) return openLb(shownOf(cur.made[+p.dataset.pic]), cur.made.map(shownOf));
    const b = e.target.closest('[data-act]'); if (b && !b.disabled) cur.s.act(cur.made[+b.dataset.i], b.dataset.act);
  };
  $('#setFoot').onclick = e => {
    const b = e.target.closest('[data-foot]'); if (!b) return;
    if (b.dataset.foot === 'cmp') openCompare(cur.made.map(c => c.entry));
    else if (cur.s.foot?.[b.dataset.foot]) cur.s.foot[b.dataset.foot](cur.s, cur.made); // a set's own foot buttons (Story mode's Send to Manga)
    else dlg.close();
  };
  const btn = (i, act, label, kind = 'ghost') => `<button class="${kind} sm" data-act="${act}" data-i="${i}">${label}</button>`;

  // ---------- F11: Pick from 9 ----------
  function nine() {
    if (mode !== 'txt2img') return toast('Pick from 9 works in Text → Image');
    const f = readForm(), draft = !!(f.hr || f.ad); // a draft leaves Hires fix and ADetailer out, exactly as the Draft switch does
    const cells = nineSeeds(typeof f.seed === 'number' ? f.seed : -1).map(seed =>
      ({ over: { seed, batch: 1, script: '', hr: false, ad: false }, cap: `seed ${seed}`, draft: draft && { ...f, seed, batch: 1, script: '' } }));
    make('nine', 'Pick from 9', cells, {
      hint: 'Nine quick drafts with different seeds. Finish the ones you like: each is made again in full with the same seed. The drafts stay in the gallery under Unsaved until Studio closes.',
      btns: (c, i) => c.state === 'busy' ? '<span class="hint">Finishing…</span>' : c.state === 'fin' ? '<span class="hint">Finished ✓</span>'
        : c.state === 'kept' || c.entry.saved !== false ? '<span class="hint">Kept ✓</span>' : canFinish(c.entry) ? btn(i, 'go', 'Finish this one', 'primary') : btn(i, 'go', 'Keep this one', 'primary'),
      async act(c) {
        if (!canFinish(c.entry)) { if (await saveImage(c.entry)) { c.state = 'kept'; drawSet(); } return; }
        if (queue.length >= Q_MAX) return toast(`The queue holds ${Q_MAX} waiting jobs at most. Let some finish first.`, 'bad');
        const job = finishJob(c.entry); if (!job) return;
        job.onDone = en => { c.fin = en.find(x => !x.grid) || en[0]; c.state = 'fin'; if (dlg.open) drawSet(); };
        c.state = 'busy'; c.finJob = job.id; finishing.add(c); drawSet(); start(job);
      },
      finish: (s, made) => openSet(s, made),
    });
  }

  // ---------- F14: Compare checkpoints ----------
  const ckptName = m => m.title.replace(/ \[[0-9a-f]+\]$/, '');
  async function shootout() {
    if (mode === 'video') return toast('Leave Video first: a comparison is made of pictures', 'bad');
    if (!listed || !lists.models.length) return toast(forgeUp ? 'No checkpoints found yet' : 'Wait until Forge is connected: the model list is not loaded yet');
    const f = readForm(), now = lists.models.find(m => ckptName(m) === f.checkpoint), typed = catsKnown();
    const formA = f.arch || (now && modelCat(now.filename).arch) || '';
    const items = lists.models.map(m => ({ value: ckptName(m), label: m.model_name, arch: modelCat(m.filename).arch })).filter(x => x.arch !== 'wan');
    const sameType = x => !typed || !formA || !x.arch || x.arch === formA;
    const picked = new Set(items.some(x => x.value === f.checkpoint) ? [f.checkpoint] : []), box = $('#shootAll');
    const shown = () => items.filter(x => box.checked || sameType(x)), chosen = () => shown().filter(x => picked.has(x.value));
    const count = () => {
      const n = chosen().length, ok = n >= 2 && n <= 6;
      $('#shootGo').disabled = !ok; $('#shootGo').textContent = ok ? `Make ${n} pictures` : 'Make pictures';
      $('#shootCount').textContent = n < 2 ? 'Select 2 to 6 checkpoints.' : n > 6 ? `${n} selected: 6 at most.` : `${n} selected.`;
    };
    const draw = () => {
      $('#shootList').innerHTML = shown().map(x => `<label><input type="checkbox" value="${esc(x.value)}"${picked.has(x.value) ? ' checked' : ''}> ${esc(x.label)}${box.checked && x.arch ? ` <span class="hint">${esc(archLabel(x.arch))}</span>` : ''}</label>`).join('')
        || '<span class="hint">No checkpoints of this model type</span>';
      $('#shootOtherHint').hidden = !box.checked; count();
    };
    box.checked = false; box.disabled = !typed || !items.some(x => !sameType(x)); box.onchange = draw;
    $('#shootList').onchange = e => { const i = e.target.closest('input'); if (i) { i.checked ? picked.add(i.value) : picked.delete(i.value); count(); } };
    $('#shootType').textContent = formA ? archLabel(formA) : 'any type';
    draw();
    if (await dlgResult($('#shootDlg')) !== 'ok') return;
    const list = chosen(); if (list.length < 2 || list.length > 6) return;
    const seed = typeof f.seed === 'number' && f.seed >= 0 ? f.seed : Math.floor(Math.random() * 2 ** 32);
    const mixed = list.some(x => x.arch && formA && x.arch !== formA), memory = D.settings.ckptMemory !== false ? D.ckptSettings || {} : {}, missing = [];
    const cells = list.flatMap(x => {
      const arch = x.arch || formA, m = lists.models.find(y => ckptName(y) === x.value), own = netMeta(m?.filename || '').json?.vae_te;
      const use = shootoutForm({ ...f, arch: formA }, x.value, arch, arch ? typeDefaults(arch) : {}, memory[x.value] || (({ how, ...s }) => s)(window.CkptMem?.seed(x.value) || {}), Array.isArray(own) ? own.map(fileName) : []);
      if (!use) { missing.push(x.label); return []; }
      return [{ over: { ...use, seed, batch: 1, script: '' }, cap: mixed && x.arch ? `${x.label} · ${archLabel(x.arch)}` : x.label, data: { use } }];
    });
    if (missing.length) toast(`Left out ${missing.join(', ')}: ${missing.length === 1 ? 'it needs' : 'they need'} a text encoder and VAE, and none is set for ${missing.length === 1 ? 'its' : 'their'} model type. Pick them once in Create with that type, or in Browse.`, 'bad');
    if (cells.length < 2) return cells.length ? toast('Only one checkpoint is left to make: nothing to compare', 'bad') : undefined;
    make('shoot', 'Compare checkpoints', cells, {
      shot: true, hint: `Same prompt, same seed (${seed}), one picture per checkpoint.${mixed ? ' A checkpoint of another type used that type’s saved defaults.' : ''}`,
      btns: (c, i) => btn(i, 'use', 'Use this checkpoint', 'primary') + (c.state === 'saved' || c.entry.saved !== false ? '<span class="hint">Saved ✓</span>' : btn(i, 'save', 'Save')),
      async act(c, a) {
        if (a === 'save') { if (await saveImage(c.entry)) { c.state = 'saved'; drawSet(); } return; }
        window.Undo?.mark(`Picked checkpoint ${c.cap}`);
        const was = readForm().arch; writeForm(c.data.use);
        if (c.data.use.arch && c.data.use.arch !== was) { selPreset = null; renderPresets(); } // a new model type, as the type box does
        dlg.close(); toast(`Checkpoint: ${c.cap}`);
      },
      finish: (s, made) => openSet(s, made, made.length >= 2 && made.length <= 4 ? ['<button class="ghost" data-foot="cmp">Compare settings</button>'] : []),
    });
  }
  $('#shootBtn').onclick = shootout;

  // ---------- LoRAs as the Browse window sees them (all of them: no search or type chip applies) ----------
  function loraItems() {
    return lists.loras.map(l => { const m = netMeta(l.path), j = m.json || {};
      return { name: l.name, preview: m.preview, trig: j['activation text'] || '', neg: j['negative text'] || '', weight: +j['preferred weight'] || 0, tags: j['activation text'] ? [] : trainingTags(l.metadata), cat: modelCat(l.path) }; });
  }
  const loraBase = f => sureType(modelCat(lists.models.find(m => ckptName(m) === f.checkpoint)?.filename), f.arch);
  const weightOf = it => window.LoraPick?.pref(it).weight || it.weight || 1;
  const wordsOf = it => it.trig || it.tags.join(', ');

  // ---------- F12: Make missing LoRA previews ----------
  async function previews() {
    if (incog) return toast('Previews are off while incognito: the pictures would be kept', 'bad');
    if (!listed || !forgeUp) return toast('Wait until Forge is connected: the LoRA list is not loaded yet');
    const f = readForm(), base = loraBase(f), all = loraItems().filter(it => !it.preview), fit = needPreview(all, it => !loraClash(it.cat, base));
    if (!fit.length) return toast(all.length ? `Every LoRA of this model type has a preview. ${plural(all.length, 'LoRA')} for other model types ${all.length === 1 ? 'has' : 'have'} none.` : 'Every LoRA of this model type has a preview.');
    const room = Q_MAX - queue.length;
    if (room < 1) return toast(`The queue holds ${Q_MAX} waiting jobs at most. Let some finish first.`, 'bad');
    const n = Math.min(fit.length, room), other = all.length - fit.length;
    $('#mpAsk').textContent = `${plural(fit.length, 'LoRA')} ${fit.length === 1 ? 'has' : 'have'} no preview picture. Studio makes one picture for each, with the settings on screen and this prompt:`;
    $('#mpPrompt').value = withoutLoras(f.prompt) || '1girl, solo, upper body, looking at viewer, simple background';
    $('#mpMore').textContent = [fit.length > n && `Making ${n} now. Press the button again for the other ${fit.length - n}.`, other && `${plural(other, 'more')} ${other === 1 ? 'is' : 'are'} for other model types.`].filter(Boolean).join(' ');
    if (await dlgResult($('#mpDlg')) !== 'ok') return;
    const text = $('#mpPrompt').value.trim(); if (!text) return toast('Write a test prompt first', 'bad');
    const seed = typeof f.seed === 'number' && f.seed >= 0 ? f.seed : Math.floor(Math.random() * 2 ** 32);
    const cells = fit.slice(0, Math.min(n, Q_MAX - queue.length)).map(it => ({ over: { prompt: previewPrompt(it.name, weightOf(it), wordsOf(it), text), seed, batch: 1, script: '' }, cap: it.name, data: { it } }));
    const s = make('pv', 'Previews', cells, {
      mode: 'txt2img', quiet: true, ok: 0, same: 0, bad: [], pending: [],
      cell(c, s) { // each picture goes to its LoRA as soon as it is made
        s.pending.push(api('/studio/model-preview', { method: 'POST', body: { file: c.entry.file, time: c.entry.time, rel: c.data.it.cat.rel, replace: false } })
          .then(r => { r.exists ? s.same++ : s.ok++; }, e => { s.bad.push(`${c.data.it.name}: ${e.message}`); }));
      },
      async finish(s) {
        await Promise.all(s.pending);
        lists.net = await api('/studio/netinfo').catch(() => lists.net); if ($('#netDlg').open) renderNet();
        toast(`Previews made for ${plural(s.ok, 'LoRA')}${s.same ? `, ${s.same} already had one` : ''}${s.bad.length ? `, ${s.bad.length} failed: ${s.bad[0]}` : ''}`, s.bad.length ? 'bad' : '');
      },
    });
    if (s && $('#netDlg').open) $('#netDlg').scrollTo?.(0, 0);
  }
  $('#netMakePv').onclick = previews;

  // ---------- F13: Style catalog ----------
  const TAGS_TEST = '1girl, solo, upper body, looking at viewer, simple background', TEXT_TEST = 'A portrait of a young woman looking at the viewer, plain background';
  let catShown = []; // the tiles on show, in order
  const cat = () => D.catalog || (D.catalog = []);
  const testPrompt = f => D.settings.catalogPrompt || (poseForm(f.arch, f.checkpoint) === 'tags' ? TAGS_TEST : TEXT_TEST);
  const formType = f => f.arch || modelCat(lists.models.find(m => ckptName(m) === f.checkpoint)?.filename).arch || '';
  const inPrompt = it => { const p = $('#prompt').value; return it.kind === 'lora' ? !!window.LoraPick?.hasLora(p, it.name) : hasParts(p, [it.add]); };
  function drawCat() {
    const words = $('#catSearch').value.toLowerCase().split(/\s+/).filter(Boolean), a = formType(readForm());
    const fits = x => !a || !x.arch || x.arch === a;
    const list = cat().filter(x => words.every(w => `${x.name} ${x.add}`.toLowerCase().includes(w))).sort((x, y) => fits(y) - fits(x)); // the same order otherwise: newest first
    catShown = list;
    $('#catGrid').innerHTML = list.map((x, i) => `<div class="cattile${fits(x) ? '' : ' dim'}${inPrompt(x) ? ' on' : ''}"><button class="catpic" data-i="${i}" title="${esc(x.add)}">` +
      `<span class="catimg"><img loading="lazy" src="${esc(imgUrl(x.file, x.time))}" alt="">${inPrompt(x) ? `<span class="netin">${icon('check')} In prompt</span>` : ''}</span>` +
      `<b>${esc(x.name)}</b><span class="hint">${esc(x.kind === 'lora' ? 'LoRA' : 'Style words')}${fits(x) ? '' : ` · ${esc(archLabel(x.arch))}`}</span></button>` +
      `<span class="row tight"><button class="mini" data-again="${i}">Make again</button><button class="mini" data-rm="${i}" title="Take it out of the catalog: its picture stays in the gallery">Remove</button></span></div>`).join('')
      || `<div class="empty"><b>${cat().length ? 'Nothing matches that' : 'No styles yet'}</b><span>${cat().length ? 'Try another word.' : 'Add artist tags, style words or LoRAs: Studio makes one picture of each with the same test prompt and seed.'}</span></div>`;
    $('#catHint').textContent = `Test prompt: ${testPrompt(readForm())}`;
  }
  $('#catGrid').addEventListener('error', e => { // the picture file is gone: say so, and keep the tile (Make again)
    if (e.target.tagName !== 'IMG') return;
    const sp = e.target.closest('.catimg'); e.target.remove(); sp?.insertAdjacentHTML('beforeend', '<span class="catgone">Picture gone</span>');
  }, true);
  $('#catSearch').oninput = drawCat;
  $('#catGrid').onclick = async e => {
    const again = e.target.closest('[data-again]'), rm = e.target.closest('[data-rm]'), pick = e.target.closest('.catpic');
    if (again) return styles([{ kind: catShown[+again.dataset.again].kind, name: catShown[+again.dataset.again].name, add: catShown[+again.dataset.again].add }]);
    if (rm) {
      const x = catShown[+rm.dataset.rm]; D.catalog = cat().filter(y => y.id !== x.id); drawCat();
      try { await persist('catalog'); toast(`${x.name} is out of the catalog. Its picture stays in the gallery.`); } catch (err) { toast('Could not save: ' + err.message, 'bad'); }
      return;
    }
    if (!pick) return;
    const x = catShown[+pick.dataset.i], ta = $('#prompt');
    if (x.kind === 'lora') {
      const it = loraItems().find(l => l.name === x.name);
      if (!it) return toast(`${x.name} is not installed`, 'bad');
      window.LoraPick.pick(it); // Undo step, add or take out, and its own toast
    } else if (hasParts(ta.value, [x.add])) {
      window.Undo?.mark(`Removed style ${x.name}`); ta.value = removeParts(ta.value, [x.add]); remember(); syncUI(); toast(`Removed ${x.name}`);
    } else {
      window.Undo?.mark(`Added style ${x.name}`);
      const before = ta.value.slice(0, ta.selectionStart ?? ta.value.length); // a comma first unless the text before ends with one (or is empty / a new line)
      insertAt(ta, (before.trim() && !/[,\n]\s*$/.test(before) ? ', ' : '') + x.add + ', '); toast(`Added ${x.name}. Click it again to take it out.`);
    }
    drawCat();
  };
  // Make one picture per style: [{ kind, name, add }]. Saved for good (opts.keep), then put in the catalog.
  function styles(list) {
    if (incog) return toast('Adding styles is off while incognito: their pictures and the list would be kept', 'bad');
    if (!listed || !forgeUp) return toast('Wait until Forge is connected');
    const room = Q_MAX - queue.length; if (room < 1) return toast(`The queue holds ${Q_MAX} waiting jobs at most. Let some finish first.`, 'bad');
    const f = readForm(), a = formType(f), text = testPrompt(f), n = Math.min(list.length, room);
    if (!D.settings.catalogSeed) { D.settings.catalogSeed = Math.floor(Math.random() * 2 ** 32); persist('settings').catch(() => {}); }
    if (list.length > n) toast(`Making ${n} now. Press the button again for the other ${list.length - n}.`);
    const cells = list.slice(0, n).map(x => ({ over: { prompt: `${text}, ${x.add}`, seed: D.settings.catalogSeed, batch: 1, script: '' }, cap: x.name, data: x }));
    make('cat', 'Styles', cells, {
      mode: 'txt2img', keep: true, quiet: true, pending: [], made: 0,
      cell(c, s) {
        s.pending.push((async () => {
          const en = c.entry;
          if (en.incog || incog) { s.priv = (s.priv || 0) + 1; return; } // incognito came on while the set ran: nothing is kept
          if (en.saved === false && !await saveImage(en, true)) return; // the catalog's pictures must last
          D.catalog = catalogPut(cat(), { id: 's-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), kind: c.data.kind, name: c.data.name, add: c.data.add, arch: a, file: en.file, time: en.time });
          s.made++; await persist('catalog'); if ($('#catDlg').open) drawCat();
        })().catch(e => toast('Could not add a style: ' + e.message, 'bad')));
      },
      async finish(s) { await Promise.all(s.pending); if ($('#catDlg').open) drawCat(); toast(`${plural(s.made, 'style')} added to the catalog${s.priv ? `. ${plural(s.priv, 'picture')} made while incognito ${s.priv === 1 ? 'was' : 'were'} not added` : ''}`, s.priv ? 'bad' : ''); },
    });
  }
  async function addStyles() {
    if (incog) return toast('Adding styles is off while incognito: their pictures and the list would be kept', 'bad');
    if (!listed) return toast('Wait until Forge is connected');
    const f = readForm(), base = loraBase(f), loras = loraItems().filter(it => !loraClash(it.cat, base));
    $('#catLines').value = '';
    $('#catLoras').innerHTML = loras.map((it, i) => `<label><input type="checkbox" value="${i}"> ${esc(it.name)}</label>`).join('') || '<span class="hint">No LoRAs of this model type</span>';
    if (await dlgResult($('#catAddDlg')) !== 'ok') return;
    const seen = new Set(), tags = $('#catLines').value.split('\n').map(trim).filter(l => l && !seen.has(l.toLowerCase()) && seen.add(l.toLowerCase())).map(l => ({ kind: 'tag', name: l, add: styleText('tag', l) }));
    const picked = [...$('#catLoras').querySelectorAll('input:checked')].map(i => loras[+i.value]).map(it => ({ kind: 'lora', name: it.name, add: styleText('lora', it.name, weightOf(it), wordsOf(it)) }));
    if (tags.length + picked.length) styles([...tags, ...picked]); else toast('Nothing to add: write a style or select a LoRA');
  }
  $('#catAdd').onclick = addStyles;
  $('#catTest').onclick = async () => {
    const v = await ask('The picture of each style is made from this prompt, plus the style. Changing it does not change the pictures that exist.', { title: 'Test prompt', input: true, value: testPrompt(readForm()), max: 500, ok: 'Save' });
    if (v === null) return;
    D.settings.catalogPrompt = v.trim(); drawCat();
    try { await persist('settings'); } catch (e) { toast('Could not save: ' + e.message, 'bad'); }
  };
  function catalog() { $('#catSearch').value = ''; drawCat(); $('#catDlg').showModal(); $('#catSearch').focus(); }
  $('#styleCatBtn').onclick = catalog;

  // ---------- Ctrl+K and the dock ----------
  $('#nineBtn').onclick = nine;
  (window.COMMANDS ||= []).push(
    { name: 'Pick from 9', hint: 'Nine quick drafts with different seeds', keys: 'nine drafts seeds best', run: () => { show('create'); nine(); } },
    { name: 'Compare checkpoints', hint: 'One picture per checkpoint, same prompt and seed', keys: 'shootout models compare', run: () => { show('create'); shootout(); } },
    { name: 'Make missing LoRA previews', hint: 'One picture for each LoRA that has none', keys: 'lora preview pictures', run: () => { show('create'); previews(); } },
    { name: 'Styles', hint: 'Looks you can click into the prompt', keys: 'style catalog artist tags', run: () => { show('create'); catalog(); } });
  window.Sets = { make, done, tick, nine, shootout, previews, catalog, formType, open: openSet, redraw: () => { if (dlg.open) drawSet(); } };
}
