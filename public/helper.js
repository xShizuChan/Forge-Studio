// Forge Studio: the prompt helper (AI on this PC, through Ollama; server side ollama.mjs). Writes a prompt from a few words and
// rewrites a prompt between tags and sentences. Until Ollama is installed, running and has a model, Create shows nothing new:
// the only trace is a closed card in Settings. A module loaded after app.js (uses $, api, ask, toast, store, D, persist…);
// the helpers at the top touch no DOM (test.mjs).

// The form the helper writes in for a model type: tags for SDXL-family and SD 1.5, sentences for the rest (Flux, Krea, Qwen,
// Z-Image…, and Anima, which poses.js and pnginfo.js treat as tags: the switch in the popover is one click away).
export const helperStyle = arch => ['xl', 'sd'].includes(arch) ? 'tags' : 'sentences';
// <lora:…> tags never go to the model: taken out here, put back at the end of the answer.
export function protect(text) {
  const loras = String(text || '').match(/<lora:[^>]*>/gi) || [];
  const rest = String(text || '').replace(/<lora:[^>]*>/gi, '').replace(/[ \t]*,([ \t]*,)+/g, ',').replace(/^[\s,]+|[\s,]+$/g, '').replace(/\n[ \t]*,[ \t]*/g, '\n');
  return { text: rest, loras };
}
export function restore(text, loras = []) {
  const t = String(text || '').trim(); if (!loras.length) return t;
  return t ? `${t}${/[.!?]$/.test(t) ? ' ' : ', '}${loras.join(', ')}` : loras.join(', ');
}

if (globalThis.document) setup();

function setup() {
  let st = null, polling = 0, busyAsk = null; // st: GET /studio/ollama; busyAsk: the AbortController of the question being asked
  const SIZE = { '14b': 'about 9 GB', '7b': 'about 5 GB' }, sizeOf = m => SIZE[(/:(\d+b)/.exec(m) || [])[1]] || 'a few GB';
  const NEED = { '14b': 12, '7b': 6 }, needOf = m => NEED[(/:(\d+b)/.exec(m) || [])[1]] || 0; // GB of graphics card for the offered models
  const tooBig = m => { const gb = window.gpuGB?.(), n = needOf(m); return gb != null && n && gb < n; };
  const ready = () => !!(st?.up && st.models.length);
  async function refresh(fresh = false) {
    try { st = await api('/studio/ollama' + (fresh ? '?fresh=1' : '')); } catch { st = null; }
    draw();
    clearTimeout(polling); if (st?.job && !st.job.done) polling = setTimeout(() => refresh(true), 1000);
    return st;
  }
  // ---------- Settings → General → Prompt helper ----------
  let watching = false; // a job started or seen running in this page: its end gets a toast
  function draw() {
    $('#aiBtn').hidden = !ready();
    const j = st?.job, run = j && !j.done, model = st && (st.models.includes(D.settings.helperModel) ? D.settings.helperModel : st.fallback || st.models[0]);
    $('#sAiState').textContent = !st ? 'Studio could not check for Ollama' : !st.exe ? 'Not installed' : !st.up ? 'Installed, not running' : !st.models.length ? 'Running, no model yet' : `Ready: ${model}`;
    const want = st && st.up ? st.suggested.filter(m => !st.models.includes(m)) : [];
    $('#sAiActs').innerHTML = !st || run ? ''
      : !st.exe ? (st.winget ? '<button class="primary sm" type="button" data-ai="install">Install Ollama…</button>' : '<a class="mini" href="https://ollama.com/download" target="_blank" rel="noopener noreferrer">Get Ollama from ollama.com</a>')
      : !st.up ? '<button class="primary sm" type="button" data-ai="start">Start Ollama</button>'
      : want.length ? `<select id="sAiPull" aria-label="Model to download">${want.map(m => `<option value="${esc(m)}"${tooBig(m) ? ' disabled' : ''}>${esc(m)} (${sizeOf(m)}${tooBig(m) ? `, needs a ${needOf(m)} GB graphics card` : ''})</option>`).join('')}</select><button class="${st.models.length ? 'ghost' : 'primary'} sm" type="button" data-ai="pull"${want.every(tooBig) ? ' disabled' : ''}>${st.models.length ? 'Download another model…' : 'Download a model…'}</button>` : '';
    const gb = window.gpuGB?.();
    const small = gb != null && gb < NEED['7b']; // too small for any offered model: nothing to install or download
    if (small && !st?.models?.length) $$('#sAiActs button, #sAiActs select').forEach(b => b.disabled = true);
    $('#sAiGpu').textContent = small ? (gb === 0 ? 'No NVIDIA graphics card was found: the helper\'s models need one with 6 GB or more.' : `Your graphics card has ${gb} GB: the helper's models need 6 GB or more.`) : '';
    if (want.length && !want.every(tooBig)) { const s = $('#sAiPull'); if (s.selectedOptions[0]?.disabled) s.value = want.find(m => !tooBig(m)); }
    $('#sAiModelRow').hidden = !ready();
    if (ready()) $('#sAiModel').innerHTML = st.models.map(m => `<option${m === model ? ' selected' : ''}>${esc(m)}</option>`).join('');
    $('#sAiJob').hidden = !run;
    if (run) { $('#sAiJobText').textContent = j.text; $('#sAiJob .cvbar i').style.width = (j.pct ?? 0) + '%'; }
    if (run) watching = true;
    else if (j?.done && watching) { watching = false; toast(j.error ? (j.kind === 'install' ? 'Ollama was not installed: ' : 'The model was not downloaded: ') + j.error : j.kind === 'install' ? 'Ollama is installed ✓' : 'Model downloaded ✓', j.error ? 'bad' : ''); }
    $('#sAiSurprise').checked = D.settings.surpriseHelper !== false;
    $('#aiTip').hidden = !st || ready() || run || store.get('aiTipSeen') || !(gb >= NEED['7b']); // only for a card that can run one
  }
  const tipDone = () => { store.set('aiTipSeen', '1'); $('#aiTip').hidden = true; };
  $('#aiTipGo').onclick = () => { tipDone(); openSetting('#settings details[data-sec="s-helper"]'); };
  $('#aiTipNo').onclick = tipDone;
  document.addEventListener('gpu', draw);
  $('#sAiActs').addEventListener('click', async e => {
    const b = e.target.closest('[data-ai]'); if (!b) return;
    const go = async (path, body) => { b.disabled = true; try { await api('/studio/ollama/' + path, { method: 'POST', body }); watching = path !== 'start'; } catch (err) { toast(err.message, 'bad'); } refresh(true); };
    if (b.dataset.ai === 'install') {
      if (await ask('Studio runs "winget install Ollama.Ollama" (Windows\' own installer tool). It downloads about 1 GB from ollama.com and installs it for your Windows user. By pressing Install you accept Ollama\'s license and winget\'s source terms.', { title: 'Install Ollama?', ok: 'Install' })) go('install', {});
    } else if (b.dataset.ai === 'start') go('start', {});
    else if (b.dataset.ai === 'pull') {
      const m = $('#sAiPull').value;
      if (await ask(`Download ${m} with Ollama? It is ${sizeOf(m)} and is kept in Ollama's own folder (.ollama in your user folder). While it writes a prompt it uses ${sizeOf(m)} of your graphics card's memory, for a few seconds; then it lets go of it again.`, { title: 'Download a model?', ok: 'Download' })) go('pull', { model: m });
    }
  });
  $('#sAiStop').onclick = () => api('/studio/ollama/stop', { method: 'POST', body: {} }).catch(() => {}).then(() => refresh(true));
  const saveSetting = async (k, v) => { D.settings[k] = v; try { await persist('settings'); } catch (e) { toast('Could not save that: ' + e.message, 'bad'); } };
  $('#sAiModel').onchange = e => { saveSetting('helperModel', e.target.value); draw(); };
  $('#sAiSurprise').onchange = e => saveSetting('surpriseHelper', e.target.checked);
  $('#settings details[data-sec="s-helper"]').addEventListener('toggle', e => { if (e.target.open) refresh(true); });

  // ---------- asking ----------
  async function askHelper(task, style, text, { signal } = {}) {
    try { return await api('/studio/ollama/ask', { method: 'POST', body: { task, style, text }, signal }); }
    catch (e) { refresh(true); throw e; } // a model removed, Ollama closed: the button follows
  }
  // ---------- the popover by the prompt ----------
  const pop = $('#aiPop'), styles = () => { try { return JSON.parse(store.get('aiStyle') || '{}') || {}; } catch { return {}; } };
  const styleNow = () => $('#aiStyle .on')?.dataset.v || 'tags';
  const setStyle = v => $$('#aiStyle button').forEach(b => { b.classList.toggle('on', b.dataset.v === v); b.setAttribute('aria-pressed', b.dataset.v === v); });
  pop.addEventListener('beforetoggle', e => {
    if (e.newState !== 'open') return;
    const arch = readForm().arch; setStyle(styles()[arch] || helperStyle(arch));
    $('#aiNote').textContent = busy ? 'Forge is busy: this may take a while' : ''; refresh(true);
  });
  pop.addEventListener('toggle', e => { if (e.newState === 'open') { placePop(pop, $('#aiBtn')); $('#aiIdea').focus(); } else busyAsk?.abort(); });
  $('#aiStyle').onclick = e => { const b = e.target.closest('button'); if (!b) return; setStyle(b.dataset.v); store.set('aiStyle', JSON.stringify({ ...styles(), [readForm().arch]: b.dataset.v })); };
  $('#aiCancel').onclick = () => { busyAsk?.abort(); pop.hidePopover(); };
  // Ask, then put the answer into the prompt box with the box's LoRA tags back at the end. One undo step.
  async function write(task, style, text, loras) {
    if (busyAsk) return;
    busyAsk = new AbortController(); const btns = $$('#aiWrite, #aiConvert'); btns.forEach(b => b.disabled = true);
    $('#aiNote').textContent = 'Thinking…'; const conv = $('#styleWhy [data-aiconv]'); if (conv) conv.disabled = true;
    try {
      const r = await askHelper(task, style, text, { signal: busyAsk.signal });
      if (!r.text) return toast('The helper gave nothing usable. Try again or use other words.', 'bad');
      window.Undo?.mark('Prompt from the helper');
      $('#prompt').value = restore(r.text, loras); remember(); syncUI();
      if (pop.matches(':popover-open')) pop.hidePopover();
      toast(task === 'convert' ? 'Converted. Ctrl+Z brings the old one back' : 'Prompt written. Ctrl+Z brings the old one back');
      if (!r.slots) toast('Check the random slots: the helper may have changed them', 'bad');
    } catch (e) { if (e.name !== 'AbortError') toast(e.message, 'bad'); }
    finally { busyAsk = null; btns.forEach(b => b.disabled = false); $('#aiNote').textContent = ''; }
  }
  $('#aiWrite').onclick = () => { const idea = $('#aiIdea').value.trim(); if (!idea) return toast('Write a few words first'); write('idea', styleNow(), idea, protect($('#prompt').value).loras); };
  function convert(style) {
    const p = protect($('#prompt').value); if (!p.text) return toast('The prompt is empty: nothing to convert');
    write('convert', style, p.text, p.loras);
  }
  $('#aiConvert').onclick = () => convert(styleNow());
  $('#styleWhy').addEventListener('click', e => { const b = e.target.closest('[data-aiconv]'); if (b) convert(b.dataset.aiconv); }); // prompttools.js puts the button there

  (window.COMMANDS ||= []).push({ name: 'Prompt helper', hint: 'AI on this PC: write or convert a prompt', keys: 'ollama ai llm write convert',
    run: () => { show('create'); if (ready()) $('#aiBtn').click(); else openSetting('#settings details[data-sec="s-helper"]'); } });
  window.Helper = { ready, ask: askHelper, protect, state: () => st, refresh };
  refresh();
}
