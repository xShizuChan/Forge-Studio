// Forge Studio: the Train a LoRA tab (page side). OneTrainer does the work (train.mjs starts it); while it runs the page asks
// GET /studio/train every second, as the Merge tab does. The new LoRA lands in Forge's Lora folder. A module loaded after app.js;
// uses its helpers ($, $$, api, toast, fill, lists, loadLists, forgeUp, plural, dlgResult, show), and Sets for the versions' test pictures.

// One tqdm line of OneTrainer's (stderr): "epoch:  30%|███   | 3/10 [..]" → { epoch, epochs }; "step: 45%|…| 45/100 [.., loss=0.123,
// smooth loss=…]" → { step, steps, loss }; anything else null. epoch counts the epochs done. (train.mjs reads the output with it.)
export function trainProgress(line) {
  const s = String(line).replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '');
  let m = /(?:^|\s)epoch:\s*\d+%\|[^|]*\|\s*(\d+)\/(\d+)/.exec(s);
  if (m) return { epoch: +m[1], epochs: +m[2] };
  m = /(?:^|\s)step:\s*\d+%\|[^|]*\|\s*(\d+)\/(\d+)/.exec(s);
  if (!m) return null;
  const loss = /[\s,[]loss=([\d.eE+-]+)/.exec(s);
  return { step: +m[1], steps: +m[2], ...(loss && isFinite(loss[1]) && { loss: +loss[1] }) };
}
// The sum line: every picture repeats times per epoch, batch pictures per step.
export const trainSteps = (images, repeats, epochs, batch) => Math.ceil(images * repeats / Math.max(1, batch)) * epochs;
// Repeats per picture for a folder of n pictures: about 100 steps an epoch, 1,000 with the usual ten, so a small set repeats more often. (An
// SDXL character from 16 pictures: not there after 170 steps, half there after 400, still loses its hair color at night after 760. Too many
// is no harm: earlier versions are kept to pick from.)
export const repeatsFor = (n, batch = 4) => Math.min(30, Math.max(4, Math.ceil(100 * batch / Math.max(1, n))));
// "Epoch 3 of 10 · step 45 of 100 · loss 0.12" (the epoch being trained: one more than the ones done)
export const trainProgressText = s => !s.epochs ? 'Starting OneTrainer… (loading the checkpoint and caching the pictures takes a few minutes)'
  : [`Epoch ${Math.min((s.epoch || 0) + 1, s.epochs)} of ${s.epochs}`, s.steps && `step ${s.step || 0} of ${s.steps}`, s.loss != null && `loss ${(+s.loss).toFixed(2)}`].filter(Boolean).join(' · ');

// Seconds left of a run. t0: when it started; at / from: when and at which step the measuring began; last / n: the newest step;
// pace: what was expected before. The measured speed takes over as steps come in. Saving the file at the end: about 10 s.
export function trainLeft({ t0, at, from, last, n, total, pace, now }) {
  if (!at || !(n > from)) return Math.max(15, pace.start + total * pace.step - (now - t0) / 1000 + 10);
  const k = n - from, real = (last - at) / 1000 / k, w = Math.min(1, k / 20), step = real * w + pace.step * (1 - w);
  return Math.max(n >= total ? 2 : 10, (total - n) * step + 10 - (now - last) / 1000);
}
// "about 25 minutes", "about 1 hour 10 minutes": rounded, since it is an estimate
export function aboutTime(sec) {
  const m = sec / 60; if (m < 1) return 'less than a minute'; if (m < 1.5) return 'about a minute';
  const r = m < 10 ? Math.round(m) : Math.round(m / 5) * 5, h = Math.floor(r / 60), rest = r % 60;
  return 'about ' + [h && `${h} hour${h > 1 ? 's' : ''}`, rest && `${rest} minute${rest > 1 ? 's' : ''}`].filter(Boolean).join(' ');
}
// The line before Start. sure: 2 = measured on this PC, 1 = from the card's name, 0 = card not known.
export const guessText = (steps, pace, card) => { const s = pace.start + steps * pace.step + 10;
  return `Should take ${aboutTime(s)}` + (pace.sure === 2 ? ', going by your last training.' : pace.sure === 1 ? ` on your ${card.replace(/^NVIDIA (GeForce )?/i, '')}. After your first training, Studio knows your PC’s real speed.` : `, but Studio doesn’t know your graphics card: it could take twice as long. After your first training, it knows your PC’s real speed.`); };

// What the card needs for a LoRA of this kind (OneTrainer's LoRA preset): SDXL family 12 GB, SD 1.5 8 GB. gb: GB, 0 = no NVIDIA card,
// null = not known (nothing is blocked then). → '' or why not, in plain words.
export const TRAIN_GB = { xl: 12, sd: 8, anima: 8, zit: 12, klein: 12, krea: 16, flux: 16 }, KIND_NAMES = { xl: 'SDXL family', sd: 'SD 1.5', anima: 'Anima', zit: 'Z-Image', klein: 'Flux 2 Klein', krea: 'Krea 2', flux: 'Flux 1 Dev' };
export function trainGpuWhy(gb, arch) {
  if (gb === 0) return 'Training needs an NVIDIA graphics card, and none was found.';
  const need = TRAIN_GB[arch] || TRAIN_GB.sd;
  return gb != null && gb < need ? `Training ${{ xl: 'an SDXL-family', anima: 'an Anima', zit: 'a Z-Image', klein: 'a Flux 2 Klein', krea: 'a Krea 2', flux: 'a Flux 1 Dev' }[arch] || 'an SD 1.5'} LoRA needs a graphics card with ${need} GB or more; yours has ${gb} GB.` : '';
}

// ---------- earlier versions: which epochs are saved on the way, their files, and the test pictures to choose by ----------
// { every, skip, at }: OneTrainer saves after each multiple of every from skip on, never after the last epoch (that is the LoRA itself).
export function versionPlan(epochs) {
  if (!(epochs >= 2)) return null;
  const every = Math.max(1, Math.floor(epochs / 4)), skip = Math.max(0, epochs - 3 * every), at = [];
  for (let e = every; e < epochs; e += every) if (e >= skip) at.push(e);
  return { every, skip, at };
}
// OneTrainer's own file name, <time>-save-<step>-<epochs done>-<step in the epoch>.safetensors → the epochs done, or null
export const versionEpoch = file => { const m = /-save-\d+-(\d+)-\d+\.safetensors$/i.exec(file); return m ? +m[1] : null; };
// The LoRA files that are versions of this name (mika-e04, mika-e10; case does not count): their names without the extension.
export const versionClash = (name, files) => [...new Set(files.filter(f => /\.(safetensors|pt|ckpt)$/i.test(f)).map(f => f.replace(/\.[^.]+$/, '')))]
  .filter(s => s.toLowerCase().startsWith(name.toLowerCase() + '-e') && /^\d{2,3}$/.test(s.slice(name.length + 2)));
// Three test prompts: the last one shows a version that trained too long (it draws the training pictures instead). text: sentences, not
// tags; tags get the usual quality words, or a checkpoint that is used to them draws every version badly. of: who the training's captions
// say is in the pictures ("1girl, solo"). looks: what the LoRA lists with its trigger word (picindex.mjs looksOf).
export function versionPrompts(trigger, text, of = '', looks = '') {
  const t = String(trigger || '').trim(), who = text ? t || 'A person' : [t, of || (t ? '' : '1girl')].filter(Boolean).join(', '), it = !looks ? who : text ? `${who} with ${looks},` : `${who}, ${looks}`, q = text ? '' : ', looking at viewer, masterpiece, best quality';
  return [{ cap: t ? 'trigger word alone' : 'nothing else asked', text: who + q },
    { cap: 'new pose', text: text ? `${it} sitting on a chair and smiling at the viewer` : `${it}, sitting, chair, smile${q}` },
    { cap: 'other outfit and place', text: text ? `${it} wearing a red hoodie and holding an umbrella on a city street at night in the rain` : `${it}, red hoodie, holding umbrella, city street at night, rain${q}` }];
}
// One picture per version and prompt, row by row: a row has one prompt and one seed, a column one version. list: [{ epoch, lora }]
export const versionCells = (list, prompts) => prompts.flatMap((p, row) => list.map(v =>
  ({ epoch: v.epoch, lora: v.lora, prompt: `<lora:${v.lora}:1>, ${p.text}`, seed: [1111, 2222, 3333][row], cap: `after ${epochsText([v.epoch])} · ${p.cap}` })));
// "4, 6 and 8 epochs"
export const andList = l => l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : String(l[0] ?? '');
export const epochsText = l => `${andList(l)} epoch${l.length === 1 && l[0] === 1 ? '' : 's'}`;

if (globalThis.document) setup();

function setup() {
  const dir = $('#trDir'), data = $('#trData'), base = $('#trBase'), go = $('#trGo'), stop = $('#trStop');
  let st = {}, timer = null, shownDone = '', looked = null, lookFor = ''; // looked: { images, bare } of the dataset box's folder
  let info = null, infoFor = ''; // what the server says about the chosen checkpoint (op base)
  let repMine = false; // the repeats were typed: Studio leaves them alone
  let tested = null; // { id, s, made }: the last test pictures, so the dialog can be opened again
  const keepBox = $('#trKeep'), keeping = () => store.get('trainKeepAll') === '1', keepSet = on => { store.set('trainKeepAll', on ? '1' : '0'); keepBox.checked = on; };
  keepBox.checked = keeping(); keepBox.onchange = () => keepSet(keepBox.checked);
  let vision = null, capOn = false, capT = 0; // vision: the prompt helper's state for captions
  const num = el => Math.round(+el.value || 0);
  const main = () => /^main:/.test(base.value), gb = n => n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(n / 1e6))} MB`;
  const short = t => t.replace(/ \(.*\)$/, '');
  const archOf = rel => /^main:/.test(rel) ? rel.slice(5) : Object.values(lists.cats || {}).find(c => c.kind === 'ckpt' && c.rel === rel)?.arch;
  const stem = rel => rel.replace(/\\/g, '/').replace(/^Stable-diffusion\//, '').replace(/\.[^.]+$/, '');
  function fillBase() {
    const l = Object.values(lists.cats || {}).filter(c => c.kind === 'ckpt' && KIND_NAMES[c.arch]).map(c => [c.rel, `${stem(c.rel)} (${KIND_NAMES[c.arch]}${trainGpuWhy(window.gpuGB?.(), c.arch) ? `, needs ${TRAIN_GB[c.arch]} GB` : ''})`])
      .sort((x, y) => x[1].localeCompare(y[1]));
    for (const [k, f] of Object.entries(st.files || {})) if (f.official) l.push([`main:${k}`, `${f.official}${trainGpuWhy(window.gpuGB?.(), k) ? `, needs a ${TRAIN_GB[k]} GB card` : f.main ? '' : `, ${gb(f.mainBytes)} download`}`]);
    fill(base, [['', l.length ? 'Pick a checkpoint' : 'No checkpoint in Forge’s folder that can be trained on'], ...l]);
  }
  function sum() {
    const b = st.batch?.[archOf(base.value)] || 0, n = looked?.images, plan = st.versions && versionPlan(num($('#trEpochs')));
    if (n && !repMine) $('#trRep').value = repeatsFor(n, b || 4);
    $('#trSum').textContent = n && b ? `${plural(n, 'picture')} × ${num($('#trRep'))} repeats × ${num($('#trEpochs'))} epochs ÷ batch ${b} = ${trainSteps(n, num($('#trRep')), num($('#trEpochs')), b)} steps${plan ? ` · also saved after ${epochsText(plan.at)}` : ''}` : '';
    const gpuWhy = trainGpuWhy(window.gpuGB?.(), archOf(base.value));
    const f = st.files?.[info?.kind], ready = !f || (info.main ? f.main : f.parts), get = st.get || {};
    $('#trTime').textContent = n >= 5 && b && info && !info.why ? guessText(trainSteps(n, num($('#trRep')), num($('#trEpochs')), b), info.pace, info.card) : '';
    $('#trSmall').hidden = !info?.why; $('#trSmallText').textContent = info?.why || '';
    $('#trUseMain').hidden = !(info?.instead && st.files?.[info.kind]?.official); $('#trUseMain').textContent = `Train on ${short(st.files?.[info?.kind]?.official || '')} instead`;
    $('#trFind').hidden = !info?.small; $('#trSmallTip').textContent = !info?.small ? '' : `${f?.official ? 'A LoRA trained on the official model also works with your compressed checkpoint, though it may look a little different. ' : ''}Or get a full-size version: on its page, pick the one marked fp16, bf16 or full, not fp8, int8, nf4 or GGUF.`; if (info?.how) $('#trSmallTip').textContent += ' ' + info.how;
    const mine = f && get.what === info?.kind;
    $('#trFiles').hidden = !(f && !info.why && !ready && !gpuWhy) && !get.busy;
    $('#trFilesText').textContent = get.busy ? `${get.step === 'checking' ? 'Checking' : 'Downloading'} the training files… ${gb(get.done)} of ${gb(get.total)}`
      : f ? `${mine && get.error ? get.error + ' ' : ''}Training ${info.main ? `on ${short(f.official)}` : `on ${f.label} checkpoints`} needs ${gb(info.main ? f.mainBytes : f.partsBytes)} of extra files, once. They go into Studio’s folder.${f.reuse ? ` Studio can use ${gb(f.reuse)} more that this PC already has.` : ''}${f.extra ? ` While it trains, it needs about ${gb(f.extra)} more for copies, which go again afterward.` : ''}` : '';
    $('#trFilesGet').hidden = !!get.busy; $('#trFilesStop').hidden = $('#trFilesBar').hidden = !get.busy; $('#trFilesBar i').style.width = (get.total ? 100 * get.done / get.total : 0) + '%';
    if (f) $('#trFilesLic').href = f.license; $('#trFilesLic').hidden = !f || !!get.busy;
    const own = Object.entries(st.files || {}).filter(([, x]) => x.any).map(([k]) => k); $('#trFilesOwn').hidden = !own.length || !!get.busy || !!st.busy; $('#trFilesOwn').dataset.kinds = own;
    go.disabled = !!st.busy || !!gpuWhy || !!get.busy || !!st.cap?.busy || !!info?.why || !ready; go.title = gpuWhy || (!ready ? 'Get the training files first' : '');
    if (gpuWhy) return void ($('#trWarn').textContent = gpuWhy);
    $('#trWarn').textContent = !looked ? '' : looked.error || (looked.images < 5 ? `${plural(looked.images, 'picture')} in that folder: training needs 5 at least.`
      : looked.bare ? `${plural(looked.bare, 'picture')} ${looked.bare === 1 ? 'has' : 'have'} no text file: ${looked.bare === 1 ? 'it trains' : 'they train'} without a description.` : '');
  }
  async function pick() { // what the chosen checkpoint needs
    const v = infoFor = base.value; info = null; sum(); if (!v) return;
    let r; try { r = await api('/studio/train', { method: 'POST', body: { op: 'base', base: v } }); } catch (e) { r = { why: e.message }; }
    if (infoFor === v) { info = r; sum(); }
  }
  // ---------- captions ----------
  async function capLook() { try { vision = await api('/studio/train', { method: 'POST', body: { op: 'vision' } }); } catch { vision = null; } capDraw(); }
  function capDraw() {
    const c = st.cap, j = vision?.job, pulling = j && !j.done && j.kind === 'pull', small = window.gpuGB?.() != null && window.gpuGB() < 8;
    $('#trCapForm').hidden = !vision?.model; $('#trCapNone').hidden = !!vision?.model;
    $('#trCapWhy').textContent = !vision ? 'Studio could not check for the prompt helper.' : pulling ? `${j.text}${j.pct != null ? ` ${j.pct}%` : ''}` : j?.done && j.error && j.kind === 'pull' ? `Not downloaded: ${j.error}`
      : !vision.up ? 'The prompt helper (AI on this PC) can write these for you. It is optional and is not set up or not running yet.' : `The prompt helper is set up, but it has no model that can look at pictures. The one Studio suggests is ${small ? 'about 3 GB' : 'about 6 GB'}.`;
    $('#trCapSetup').hidden = !vision || vision.up || pulling; $('#trCapPull').hidden = !vision?.up || pulling; $('#trCapPull').dataset.m = vision?.suggested?.[small ? 1 : 0] || '';
    $('#trCapGo').hidden = !!c?.busy; $('#trCapStop').hidden = !c?.busy; $('#trCapGo').disabled = !!st.busy;
    $('#trCapText').textContent = !c ? '' : c.busy ? `Writing captions: ${c.done + c.failed} of ${c.of}` : `${c.stopped ? 'Stopped: ' : ''}${plural(c.done, 'caption')} written${c.failed ? `, ${c.failed} failed (${c.error})` : c.error ? ` (${c.error})` : ''}. Open a few and check them before you train.`;
    $('#trCapBar').hidden = !c?.busy; $('#trCapBar i').style.width = (c?.of ? 100 * (c.done + c.failed) / c.of : 0) + '%';
    clearTimeout(capT); if (pulling) capT = setTimeout(() => { if ($('#trCap').open && $('#train').classList.contains('on')) capLook(); }, 1500);
  }
  let lookT = 0;
  function look() { // the dataset folder's pictures, a moment after typing stops
    clearTimeout(lookT); const f = data.value.trim();
    if (!f) { looked = null; return sum(); }
    lookT = setTimeout(async () => {
      lookFor = f;
      let r; try { r = await api('/studio/train', { method: 'POST', body: { op: 'look', dataset: f } }); } catch (e) { r = { error: e.message }; }
      if (lookFor === f) { looked = r; sum(); }
    }, 400);
  }
  function render(s) {
    const hadFiles = JSON.stringify(st.files), wasCap = st.cap?.busy; st = s; capOn = !!s.cap?.busy;
    if (hadFiles !== JSON.stringify(s.files)) { const v = base.value; fillBase(); base.value = v; }
    if (wasCap && !capOn) look();
    $('#trNone').hidden = s.found; $('#trForm').hidden = !s.found; $('#trOpen').hidden = !s.found;
    if (document.activeElement !== dir) dir.value = s.dir || '';
    $('#trDirState').textContent = s.found ? 'OneTrainer found ✓' : s.problem === 'not found' ? 'OneTrainer was not found in C:\\OneTrainer or beside Forge’s folder.' : s.problem;
    $('#trDirState').classList.toggle('bad', !s.found);
    $('#trLast').hidden = !s.lastDataset;
    go.disabled = !!s.busy; stop.hidden = !s.busy; $('#trClose').hidden = !s.busy;
    for (const el of $$('#trForm input, #trForm select')) if (el !== keepBox) el.disabled = !!s.busy; // Keep every version counts when you pick, so it can change meanwhile
    dir.disabled = $('#trDirGo').disabled = !!s.busy;
    const ended = s.error || s.done;
    $('#trProg').hidden = !s.busy && !ended; $('#trProg').classList.toggle('bad', !!s.error && !s.busy);
    const pct = s.starting ? 0 : s.busy ? 100 * Math.min(.99, s.elapsed / Math.max(1, s.elapsed + s.left)) : s.done ? 100 : 0; // the bar follows the time, so it moves evenly
    $('#trBar').style.width = pct + '%';
    const early = s.versions?.some(v => v.id === s.run), note = s.note ? ' ' + s.note : ''; // this run's earlier versions wait to be picked
    $('#trText').textContent = s.starting ? 'Getting the checkpoint ready…' : s.busy ? `${aboutTime(s.left).replace(/^a/, 'A').replace(/^l/, 'L')} left · ${trainProgressText(s)}` : s.stopped ? (early ? 'Stopped. The versions saved before that are kept: see below.' : 'Stopped. Nothing was added to Forge.' + note) : s.error ? `Not trained: ${s.error}${early ? `${/[.!?]$/.test(s.error) ? '' : '.'} The versions saved before that are kept: see below.` : note}`
      : s.done ? `${s.done} is in Forge’s Lora folder.${early ? ' Earlier versions were saved too: pick the best one below.' : note}${itsWords(s)}` : '';
    drawVers();
    if (s.log !== undefined) { const l = $('#trLog'), end = l.scrollTop + l.clientHeight >= l.scrollHeight - 4; l.textContent = s.log; if (end) l.scrollTop = l.scrollHeight; }
    sum(); capDraw();
  }
  // ---------- versions: pick the best one ----------
  const itsWords = s => s.trigger ? ` Its trigger word${s.trigger.includes(',') ? 's' : ''}: ${s.trigger}` : '';
  function drawVers() {
    const l = st.versions || [], off = st.busy ? ' disabled' : ''; $('#trVers').hidden = !l.length || !!st.starting;
    const html = l.map(r => {
      const all = epochsText(r.list.map(v => v.epoch)), one = r.list.length === 1, last = r.list.at(-1).epoch === r.epochs, kept = r.list.filter(v => v.kept), n = r.list.filter(v => v.epoch !== r.main).length;
      return `<div data-id="${r.id}"><p>${last || r.main ? `<b>${esc(r.name)}</b>: ${plural(r.list.length, 'version')} to choose from (after ${all}), ${gb(r.list.reduce((s, v) => s + v.bytes, 0))} together.`
        : `<b>${esc(r.name)}</b> ended early; the version${one ? '' : 's'} after ${all} ${one ? 'is' : 'are'} kept.`}</p>`
        + (kept.length ? `<p class="hint">${kept.map(v => `The version after ${epochsText([v.epoch])} could not go into Forge’s Lora folder${v.why ? ` (${esc(v.why)})` : ''}. It is kept in ${esc(v.kept)}, and Studio tries again when it starts.`).join(' ')}</p>` : '')
        + `<div class="row"><button class="primary sm" type="button" data-v="pick"${off || (kept.length === r.list.length ? ' disabled' : '')}>Pick the best version…</button>${r.main && n ? `<button class="ghost sm" type="button" data-v="final"${off}>${r.main === r.epochs ? 'Keep only the final one' : 'Keep only the one you picked'}</button>` : ''}<button class="ghost sm" type="button" data-v="all"${off}>${one ? 'Keep it as it is' : 'Keep them all'}</button></div></div>`;
    }).join('');
    if (drawVers.was !== html) $('#trVers').innerHTML = drawVers.was = html; // only when it changed: a button being pressed stays
  }
  const listed = async () => { lists.cats = await api('/studio/models').catch(() => lists.cats); if (forgeUp) await loadLists(true).catch(() => {}); };
  async function choose(r, epoch, keep) { // → done?
    let s; try { s = await api('/studio/train', { method: 'POST', body: { op: 'pick', id: r.id, epoch, keep } }); } catch (e) { toast(e.message, 'bad'); api('/studio/train').then(render, () => {}); return false; }
    tested = null; render(s); toast(`${r.name} is the version after ${epochsText([epoch])}.`); if (s.warned) toast(s.warned, 'bad');
    listed(); return true;
  }
  $('#trVers').onclick = async e => {
    const b = e.target.closest('[data-v]'), r = b && st.versions.find(x => x.id === b.closest('[data-id]').dataset.id); if (!r) return;
    const n = r.list.filter(v => v.epoch !== r.main).length;
    if (b.dataset.v === 'final') { if (await ask(`${n === 1 ? 'The other version goes' : `The ${n} ${r.main === r.epochs ? 'earlier' : 'other'} versions go`} to the Recycle Bin.`, { title: `Keep only ${r.name}?`, ok: 'Move to the Recycle Bin' })) choose(r, r.main, false); return; }
    if (b.dataset.v === 'all') return api('/studio/train', { method: 'POST', body: { op: 'versionsdone', id: r.id } }).then(s => { render(s); toast(`Kept. You find ${r.list.length === 1 ? 'it' : 'them'} in Forge’s LoRA list and in Settings, Models.`); }, x => toast(x.message, 'bad'));
    b.disabled = true; try { await testPictures(r); } catch (x) { toast(x.message, 'bad'); } finally { b.disabled = !!st.busy; }
  };
  function openTested(r, s, made) {
    tested = { id: r.id, s, made };
    Sets.open(s, made, [`<label class="chk"><input type="checkbox" id="trKeepAll"${keeping() ? ' checked' : ''}> Keep every version</label><span class="hint">Off: the versions you don’t pick go to the Recycle Bin.</span>`]);
    $('#trKeepAll').onchange = e => keepSet(e.target.checked);
  }
  async function testPictures(r) {
    const can = r.list.filter(v => v.lora);
    if (tested?.id === r.id && tested.made.every(c => D.history.includes(c.entry)) && can.every(v => tested.made.some(c => c.data.epoch === v.epoch))) return openTested(r, tested.s, tested.made);
    if (!forgeUp) return toast('Start Forge first: the test pictures are made there', 'bad');
    if (queue.concat(running || []).some(j => j.versions === r.id)) return toast('Its test pictures are being made already');
    await loadLists(true); // Forge ignores a LoRA it does not know without a word
    const gone = can.filter(v => !lists.loras.some(l => l.name === v.lora)).map(v => v.lora);
    if (gone.length) return toast(`Forge does not list ${andList(gone)} yet. Restart Forge, then try again.`, 'bad');
    const { shootoutForm } = await import('./sets.js'), { poseForm } = await import('./poses.js');
    const nameOf = m => m.title.replace(/ \[[0-9a-f]+\]$/, ''), was = readForm().checkpoint, fits = lists.models.filter(m => modelCat(m.filename).arch === r.kind);
    const m = fits.find(m => modelCat(m.filename).rel === r.base) || fits.find(m => nameOf(m) === was) || fits[0];
    if (!m) return toast(`No ${KIND_NAMES[r.kind] || r.kind} checkpoint in Forge to make test pictures with. The versions stay in Forge’s Lora folder.`, 'bad');
    const ckpt = nameOf(m), t = typeDefaults(r.kind), own = netMeta(m.filename).json?.vae_te, memory = D.settings.ckptMemory !== false && D.ckptSettings?.[ckpt] || (({ how, ...s }) => s)(window.CkptMem?.seed(ckpt) || {});
    const use = shootoutForm({ ...t, arch: r.kind }, ckpt, r.kind, t, memory, Array.isArray(own) ? own.map(fileName) : []);
    if (!use) return toast(`${m.model_name} needs a text encoder and VAE, and none is set for its model type. Pick them once in Create with that type, or in Browse.`, 'bad');
    const form = { ...cleanForm(), ...t, ...use }; // nothing else from the form on screen
    const text = poseForm(r.kind, ckpt) === 'text', negative = text ? '' : 'worst quality, low quality, blurry, nsfw, explicit';
    const cells = versionCells(can, versionPrompts(r.trigger, text, r.who, r.looks)).map(({ prompt, seed, cap, ...data }) => ({ over: { ...form, prompt, negative, seed }, cap, data }));
    Sets.make('versions', `Pick the best version of ${r.name}`, cells, { mode: 'txt2img', cols: can.length, each: j => { j.noRecent = true; j.versions = r.id; },
      hint: 'Every version made the same three pictures. Look for the one that gets your character or style right. If “other outfit and place” looks like your training pictures again, that version has trained too long.',
      btns: (c, i) => `<button class="primary sm" data-act="use" data-i="${i}">Use after ${epochsText([c.data.epoch])}</button>`,
      async act(c) {
        const e = c.data.epoch, now = st.versions?.find(x => x.id === r.id), n = (now || r).list.length - 1, keep = keeping();
        if (!await ask(`Use the version after ${e} of ${epochsText([r.epochs])} as ${r.name}?${!n ? '' : keep ? ` The other ${n === 1 ? 'version stays' : 'versions stay'} in Forge’s Lora folder.` : ` The other ${n === 1 ? 'one goes' : `${n} go`} to the Recycle Bin.`}`, { title: 'Use this version?', ok: 'Use it' })) return;
        if (await choose(r, e, keep)) $('#setDlg').close();
      },
      finish: (s, made) => openTested(r, s, made) });
  }
  async function tick() {
    clearTimeout(timer); timer = null;
    let s; try { s = await api('/studio/train'); } catch (e) { return toast(e.message, 'bad'); }
    render(s);
    if (s.busy || s.get?.busy || s.cap?.busy) timer = setTimeout(tick, 1000);
    if (s.busy) return;
    if (s.done && shownDone !== s.done) { // finished since we last looked: the new LoRA goes into the lists
      shownDone = s.done; pick(); toast(`${s.done} is in Forge’s Lora folder${s.trigger ? '.' + itsWords(s) : ''}`);
      lists.cats = await api('/studio/models').catch(() => lists.cats);
      if (forgeUp) loadLists().catch(() => {});
    }
  }
  go.onclick = async () => {
    if (!data.value.trim()) return toast('Type the dataset folder first', 'bad'), data.focus();
    if (!base.value) return toast('Pick a base checkpoint first', 'bad');
    if (!$('#trName').value.trim()) return toast('Give the new LoRA a name', 'bad'), $('#trName').focus();
    go.disabled = true;
    try {
      const s = await api('/studio/train'); render(s); if (s.busy) return;
      if (!store.get('trainNoteSeen')) { // once: what training does to the PC while it runs
        const ok = await dlgResult($('#trNoteDlg')); if (!ok) return;
        if ($('#trNoteNever').checked) store.set('trainNoteSeen', '1');
      }
      let forge = '';
      if (s.forge?.up) { // a model on the graphics card next to a training runs out of memory
        $('#trForgeMsg').textContent = s.forge.managed ? 'Training needs the graphics card to itself. Stop Forge while it trains? Studio starts it again afterward. Or unload Forge’s model: Forge stays on, and loads a model again for the next picture.'
          : 'Training needs the graphics card to itself, and Studio did not start this Forge, so it will not stop it. Unload Forge’s model first: Forge stays on, and loads a model again for the next picture.';
        $('#trForgeStop').hidden = !s.forge.managed;
        forge = await dlgResult($('#trForgeDlg')); if (!forge) return;
      }
      clearTimeout(timer); timer = setTimeout(tick, 700); // getting a big checkpoint ready takes a few seconds
      render(await api('/studio/train', { method: 'POST', body: { op: 'start', dataset: data.value.trim(), base: base.value, name: $('#trName').value.trim(), trigger: $('#trTrig').value.trim(),
        epochs: num($('#trEpochs')), rank: +$('#trRank').value, speed: +$('#trLr').value, repeats: num($('#trRep')), forge } }));
      shownDone = ''; clearTimeout(timer); timer = setTimeout(tick, 1000);
    } catch (e) { toast(e.message, 'bad'); } finally { go.disabled = !!st.busy; }
  };
  stop.onclick = () => api('/studio/train', { method: 'POST', body: { op: 'stop' } }).then(render, e => toast(e.message, 'bad'));
  $('#trDirGo').onclick = () => api('/studio/train/dir', { method: 'POST', body: { dir: dir.value.trim() } }).then(s => { render(s); if (s.found) toast('OneTrainer found ✓'); }, e => toast(e.message, 'bad'));
  dir.onkeydown = e => { if (e.key === 'Enter') $('#trDirGo').click(); };
  $('#trOpen').onclick = () => api('/studio/train', { method: 'POST', body: { op: 'reveal' } }).catch(e => toast(e.message, 'bad'));
  $('#trLast').onclick = () => { data.value = st.lastDataset || ''; look(); };
  data.oninput = look;
  document.addEventListener('gpu', () => { fillBase(); sum(); });
  base.addEventListener('change', pick);
  const post = body => api('/studio/train', { method: 'POST', body }).then(s => { render(s); if (s.get?.busy || s.cap?.busy) { clearTimeout(timer); timer = setTimeout(tick, 700); } return s; }, e => { toast(e.message, 'bad'); });
  $('#trUseMain').onclick = () => { base.value = `main:${info.kind}`; pick(); };
  $('#trFind').onclick = () => show('civitai');
  $('#trFilesGet').onclick = () => post({ op: 'files', kind: info.kind, main: !!info.main });
  $('#trFilesStop').onclick = () => post({ op: 'filesstop' });
  $('#trFilesOwn').onclick = async e => {
    const kinds = e.currentTarget.dataset.kinds.split(',').filter(Boolean), names = kinds.map(k => st.files[k].label).join(', ');
    if (await ask(`Delete the ${names} training files from Studio’s folder? Your checkpoints and LoRAs stay. Training ${names} again needs the download again.`, { title: 'Delete training files?', ok: 'Delete', danger: true })) for (const k of kinds) await post({ op: 'filesremove', kind: k });
  };
  $('#trCap').addEventListener('toggle', e => { if (e.target.open) capLook(); });
  $('#trCapSetup').onclick = () => openSetting('#settings details[data-sec="s-helper"]');
  $('#trCapPull').onclick = async e => { const m = e.currentTarget.dataset.m; if (!await ask(`Download ${m} with Ollama? It is kept in Ollama’s own folder, and uses your graphics card only while it writes captions.`, { title: 'Download a model?', ok: 'Download' })) return;
    try { await api('/studio/ollama/pull', { method: 'POST', body: { model: m } }); } catch (x) { toast(x.message, 'bad'); } capLook(); };
  $('#trCapStop').onclick = () => post({ op: 'captionstop' });
  $('#trCapGo').onclick = () => {
    if (!data.value.trim()) return toast('Type the dataset folder first', 'bad'), data.focus();
    if (!$('#trTrig').value.trim()) return toast('Type the trigger word first: every caption starts with it', 'bad'), $('#trTrig').focus();
    post({ op: 'caption', dataset: data.value.trim(), trigger: $('#trTrig').value.trim(), style: $('#trCapStyle').value, leave: $('#trCapLeave').value, all: $('#trCapAll').checked });
  };
  $('#trRep').addEventListener('input', () => { repMine = true; });
  $('#trRep').addEventListener('change', e => { if (!e.target.value) { repMine = false; sum(); } }); // left empty: Studio's again
  for (const el of [base, $('#trRep'), $('#trEpochs')]) el.addEventListener('input', sum);
  (window.COMMANDS ||= []).push({ name: 'Train a LoRA', hint: 'Teach a checkpoint a character or a style (OneTrainer)', run: () => show('train') });
  // Shown: the checkpoints are read again (a page that opens on this tab has no lists yet, and a merge or download may have added one)
  window.Train = { async shown() { const was = base.value; lists.cats = await api('/studio/models').catch(() => lists.cats); fillBase(); if (was) base.value = was; await tick(); if (!base.value && was) base.value = was; pick(); if ($('#trCap').open) capLook(); } };
}
