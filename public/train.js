// Forge Studio: the Train a LoRA tab (page side). OneTrainer does the work (train.mjs starts it); while it runs the page asks
// GET /studio/train every second, as the Merge tab does. The new LoRA lands in Forge's Lora folder. A module loaded after app.js;
// uses its helpers ($, $$, api, toast, fill, lists, loadLists, forgeUp, plural, dlgResult, show).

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
// "Epoch 3 of 10 · step 45 of 100 · loss 0.12" (the epoch being trained: one more than the ones done)
export const trainProgressText = s => !s.epochs ? 'Starting OneTrainer… (loading the checkpoint and caching the pictures takes a few minutes)'
  : [`Epoch ${Math.min((s.epoch || 0) + 1, s.epochs)} of ${s.epochs}`, s.steps && `step ${s.step || 0} of ${s.steps}`, s.loss != null && `loss ${(+s.loss).toFixed(2)}`].filter(Boolean).join(' · ');

// What the card needs for a LoRA of this kind (OneTrainer's LoRA preset): SDXL family 12 GB, SD 1.5 8 GB. gb: GB, 0 = no NVIDIA card,
// null = not known (nothing is blocked then). → '' or why not, in plain words.
export const TRAIN_GB = { xl: 12, sd: 8 };
export function trainGpuWhy(gb, arch) {
  if (gb === 0) return 'Training needs an NVIDIA graphics card, and none was found.';
  const need = TRAIN_GB[arch] || TRAIN_GB.sd;
  return gb != null && gb < need ? `Training ${arch === 'xl' ? 'an SDXL-family' : 'an SD 1.5'} LoRA needs a graphics card with ${need} GB or more; yours has ${gb} GB.` : '';
}

if (globalThis.document) setup();

function setup() {
  const dir = $('#trDir'), data = $('#trData'), base = $('#trBase'), go = $('#trGo'), stop = $('#trStop');
  let st = {}, timer = null, shownDone = '', looked = null, lookFor = ''; // looked: { images, bare } of the dataset box's folder
  const num = el => Math.round(+el.value || 0);
  const archOf = rel => Object.values(lists.cats || {}).find(c => c.kind === 'ckpt' && c.rel === rel)?.arch;
  const stem = rel => rel.replace(/\\/g, '/').replace(/^Stable-diffusion\//, '').replace(/\.[^.]+$/, '');
  function fillBase() {
    const l = Object.values(lists.cats || {}).filter(c => c.kind === 'ckpt' && (c.arch === 'xl' || c.arch === 'sd')).map(c => [c.rel, `${stem(c.rel)} (${c.arch === 'xl' ? 'SDXL family' : 'SD 1.5'}${trainGpuWhy(window.gpuGB?.(), c.arch) ? `, needs ${TRAIN_GB[c.arch]} GB` : ''})`])
      .sort((x, y) => x[1].localeCompare(y[1]));
    fill(base, l.length ? [['', 'Pick a checkpoint'], ...l] : [['', 'No SDXL-family or SD 1.5 checkpoint in Forge’s folder']]);
  }
  function sum() {
    const b = st.batch?.[archOf(base.value)] || 0, n = looked?.images;
    $('#trSum').textContent = n && b ? `${plural(n, 'picture')} × ${num($('#trRep'))} repeats × ${num($('#trEpochs'))} epochs ÷ batch ${b} = ${trainSteps(n, num($('#trRep')), num($('#trEpochs')), b)} steps` : '';
    const gpuWhy = trainGpuWhy(window.gpuGB?.(), archOf(base.value));
    go.disabled = !!st.busy || !!gpuWhy; go.title = gpuWhy;
    if (gpuWhy) return void ($('#trWarn').textContent = gpuWhy);
    $('#trWarn').textContent = !looked ? '' : looked.error || (looked.images < 5 ? `${plural(looked.images, 'picture')} in that folder: training needs 5 at least.`
      : looked.bare ? `${plural(looked.bare, 'picture')} ${looked.bare === 1 ? 'has' : 'have'} no text file: ${looked.bare === 1 ? 'it trains' : 'they train'} without a description.` : '');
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
    st = s;
    $('#trNone').hidden = s.found; $('#trForm').hidden = !s.found; $('#trOpen').hidden = !s.found;
    if (document.activeElement !== dir) dir.value = s.dir || '';
    $('#trDirState').textContent = s.found ? 'OneTrainer found ✓' : s.problem === 'not found' ? 'OneTrainer was not found in C:\\OneTrainer or beside Forge’s folder.' : s.problem;
    $('#trDirState').classList.toggle('bad', !s.found);
    $('#trLast').hidden = !s.lastDataset;
    go.disabled = !!s.busy; stop.hidden = !s.busy; $('#trClose').hidden = !s.busy;
    for (const el of $$('#trForm input, #trForm select')) el.disabled = !!s.busy;
    dir.disabled = $('#trDirGo').disabled = !!s.busy;
    const ended = s.error || s.done;
    $('#trProg').hidden = !s.busy && !ended; $('#trProg').classList.toggle('bad', !!s.error && !s.busy);
    const pct = s.busy && s.epochs ? 100 * Math.min(1, ((s.epoch || 0) + (s.steps ? (s.step || 0) / s.steps : 0)) / s.epochs) : s.done ? 100 : 0;
    $('#trBar').style.width = pct + '%';
    $('#trText').textContent = s.busy ? trainProgressText(s) : s.stopped ? 'Stopped. Nothing was added to Forge.' : s.error ? `Not trained: ${s.error}`
      : s.done ? `${s.done} is in Forge’s Lora folder.${s.trigger ? ` Its trigger word: ${s.trigger}` : ''}` : '';
    if (s.log !== undefined) { const l = $('#trLog'), end = l.scrollTop + l.clientHeight >= l.scrollHeight - 4; l.textContent = s.log; if (end) l.scrollTop = l.scrollHeight; }
    sum();
  }
  async function tick() {
    clearTimeout(timer); timer = null;
    let s; try { s = await api('/studio/train'); } catch (e) { return toast(e.message, 'bad'); }
    render(s);
    if (s.busy) { timer = setTimeout(tick, 1000); return; }
    if (s.done && shownDone !== s.done) { // finished since we last looked: the new LoRA goes into the lists
      shownDone = s.done; toast(`${s.done} is in Forge’s Lora folder${s.trigger ? `. Its trigger word: ${s.trigger}` : ''}`);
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
      render(await api('/studio/train', { method: 'POST', body: { op: 'start', dataset: data.value.trim(), base: base.value, name: $('#trName').value.trim(), trigger: $('#trTrig').value.trim(),
        epochs: num($('#trEpochs')), rank: +$('#trRank').value, lr: +$('#trLr').value, repeats: num($('#trRep')), forge } }));
      shownDone = ''; timer = setTimeout(tick, 1000);
    } catch (e) { toast(e.message, 'bad'); } finally { go.disabled = !!st.busy; }
  };
  stop.onclick = () => api('/studio/train', { method: 'POST', body: { op: 'stop' } }).then(render, e => toast(e.message, 'bad'));
  $('#trDirGo').onclick = () => api('/studio/train/dir', { method: 'POST', body: { dir: dir.value.trim() } }).then(s => { render(s); if (s.found) toast('OneTrainer found ✓'); }, e => toast(e.message, 'bad'));
  dir.onkeydown = e => { if (e.key === 'Enter') $('#trDirGo').click(); };
  $('#trOpen').onclick = () => api('/studio/train', { method: 'POST', body: { op: 'reveal' } }).catch(e => toast(e.message, 'bad'));
  $('#trLast').onclick = () => { data.value = st.lastDataset || ''; look(); };
  data.oninput = look;
  document.addEventListener('gpu', () => { fillBase(); sum(); });
  for (const el of [base, $('#trRep'), $('#trEpochs')]) el.addEventListener('input', sum);
  (window.COMMANDS ||= []).push({ name: 'Train a LoRA', hint: 'Teach a checkpoint a character or a style (OneTrainer)', run: () => show('train') });
  // Shown: the checkpoints are read again (a page that opens on this tab has no lists yet, and a merge or download may have added one)
  window.Train = { async shown() { const was = base.value; lists.cats = await api('/studio/models').catch(() => lists.cats); fillBase(); if (was) base.value = was; tick(); } };
}
