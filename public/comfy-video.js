// Forge Studio: video options made by Studio's own ComfyUI (comfy.mjs): Copy a dance in Video mode, and Settings → Video engine.
// Copy a dance: the start-image box holds the character, a drop zone here the dance video (uploaded once, when it is dropped),
// and Generate queues a job for /studio/comfy/run. While it runs, Studio answers the page's usual progress poll and Stop.
// A module loaded after app.js and video.js; uses their helpers ($, api, toast, ask…) and offers window.ComfyVideo to app.js
// (snapshot() builds the queue job here) and video.js (the start box's title). The helpers at the top touch no DOM, so test.mjs can import them.

export const SECONDS = [3, 5, 8, 10];
export const gb = b => (Math.round(Math.max(0, +b || 0) / 1e8) / 10).toFixed(1); // decimal GB, one decimal, like the download sizes
// The one line for a running setup (GET /studio/comfy's setup), or '' when none runs. label: the feature's name.
export function setupLine(s, label) {
  if (!s?.feature) return '';
  if (s.step === 'checking') return 'Checking the download…';
  if (s.step === 'unpacking') return 'Unpacking the engine…';
  if (s.step === 'downloading') return `Downloading ${s.what === 'engine' ? 'the video engine' : label}… ${gb(s.done)} of ${gb(s.total)} GB`;
  return `Setting up ${label}…`;
}
// <lora:…> tags mean nothing to the video engine: left out of what is sent (the prompt box is not changed).
export const noLoras = p => String(p || '').replace(/<lora:[^>]*>\s*,?\s*/gi, '').replace(/^[\s,]+|[\s,]+$/g, '');

if (globalThis.document) setup();

function setup() {
  const FEAT = 'dance', MAX = 500 * 2 ** 20; // the server's upload limit
  let st = null, loading = null, pollT = 0, watching = null, opBusy = false;
  let clip = null; // the dance video: { name, url (for the preview), secs, id (once uploaded), busy (uploading) }
  const feat = (k = FEAT) => st?.features?.[k];
  const labelOf = k => feat(k)?.label || 'Copy a dance';

  // ---------- the markup: the dance video box, Seconds to copy, a note in the Video section, Settings → Video engine ----------
  $('#vLast').insertAdjacentHTML('afterend', `<div class="cfclip" id="cfClip">
    <div class="fieldhead"><span>Dance video</span><span class="hint" id="cfClipInfo"></span><button class="mini" id="cfClipClear" hidden title="Remove the dance video">${icon('x')}Remove</button></div>
    <label class="drop" id="cfClipDrop"><input type="file" accept="video/*,.mkv,.avi" hidden><video id="cfClipVid" muted loop autoplay playsinline hidden></video><span>${icon('play')}<b>Drop or choose the dance video</b>Your character copies its moves. MP4, WebM, MOV, MKV or AVI, 500 MB at most</span></label>
  </div>`);
  $('#vShape').parentElement.insertAdjacentHTML('afterend', `<div class="cfonly"><label class="lbl" for="cfSecs">Seconds to copy</label>
    <select data-k="vSecs" id="cfSecs" title="How much of the dance video is copied, from its start. A shorter video stays shorter.">${SECONDS.map(s => `<option value="${s}"${s === 5 ? ' selected' : ''}>${s} seconds</option>`).join('')}</select></div>`);
  $('#vWhy').insertAdjacentHTML('beforebegin', '<p class="note cfonly" id="cfNote" hidden><span id="cfNoteText"></span> <button class="mini" id="cfNoteBtn" hidden></button></p>');
  $('#sComfy').innerHTML = `<p class="hint">Some video options, like Copy a dance, are made by a second engine (ComfyUI). Studio sets it up, starts it and stops it by itself. Nothing is downloaded until you select Set up.</p>
    <p class="forgerun"><span class="hint">Graphics card</span><b id="cfGpu">…</b></p>
    <p class="forgerun"><b id="cfRun">…</b><span class="hint" id="cfWhy"></span></p>
    <div class="cardhead"><span class="lbl">The engine’s messages</span><span class="row tight"><button class="mini" id="cfLogBtn">Open log</button></span></div>
    <pre class="block forgelog" id="cfLog" tabindex="0" aria-label="The video engine’s messages" hidden></pre>
    <div class="cffeats" id="cfFeats"></div>
    <p class="note" id="cfErr" hidden></p>
    <label class="lbl" for="cfDir">Folder for the engine and its downloads</label>
    <div class="row tight"><input id="cfDir" spellcheck="false" autocomplete="off"><button class="primary" id="cfDirSet">Change</button></div>
    <p class="hint" id="cfDirState"></p>
    <div class="row"><button class="ghost danger" id="cfAll">Remove everything</button></div>`;
  document.body.insertAdjacentHTML('beforeend', `<dialog id="cfSetupDlg" class="sheet small ask" aria-labelledby="cfSetupTitle"><form method="dialog" class="sheetbody">
    <h2 id="cfSetupTitle"></h2><p id="cfSetupMsg"></p>
    <div class="row"><button class="primary" value="setup">Set it up</button><button class="ghost" value="folder">Change folder…</button><button class="ghost" value="cancel" formnovalidate>Cancel</button></div></form></dialog>`);

  // ---------- the engine's state: read when Video mode or the Settings card opens, every second while a setup runs ----------
  function load() {
    return loading ||= api('/studio/comfy').then(s => { st = s; settle(); draw(); }, () => {}).finally(() => { loading = null; poll(); });
  }
  function poll() { clearTimeout(pollT); if (st?.setup?.feature) pollT = setTimeout(load, 1000); }
  function settle() { // a setup this page saw running has ended: say how
    if (st.setup.feature) { watching = st.setup.feature; return; }
    if (!watching) return;
    const k = watching; watching = null;
    if (st.setup.error) toast(st.setup.error, 'bad');
    else if (feat(k)?.ready) toast(`${labelOf(k)} is set up. Select Generate again.`, 'good');
  }
  const html = document.documentElement;
  let was = '';
  new MutationObserver(() => { // setMode / video.js attr(): Video mode opened, or Copy a dance picked
    const now = `${html.dataset.mode} ${html.dataset.vmode}`;
    if (now !== was && html.dataset.mode === 'video' && (!was.startsWith('video') || html.dataset.vmode === FEAT)) load();
    was = now;
  }).observe(html, { attributes: true, attributeFilter: ['data-mode', 'data-vmode'] });
  new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { load(); if (!$('#cfLog').hidden) readLog(); } }).observe($('#sComfy'));

  function draw() { drawButton(); drawNote(); drawCard(); }
  // A feature this PC can't run: the sub-mode button stays, grayed out, with the reason. The capture listener stops the click
  // before video.js's own #vModes handler, so the sub-mode never switches (and nothing is ever downloaded for it).
  const modeBtn = $(`#vModes [data-v="${FEAT}"]`), tip = modeBtn.title;
  function drawButton() {
    const f = feat(), off = !!f && !f.ok;
    if (off) modeBtn.setAttribute('aria-disabled', 'true'); else modeBtn.removeAttribute('aria-disabled');
    modeBtn.title = off ? f.why : tip;
  }
  $('#vModes').addEventListener('click', e => {
    const b = e.target.closest('[data-v][aria-disabled="true"]'); if (!b) return;
    e.stopPropagation(); e.preventDefault(); toast(b.title, 'bad');
  }, true);
  function drawNote() { // Video section, Copy a dance only: the setup running, a failed one, or that one is needed
    const f = feat(), s = st?.setup, b = $('#cfNoteBtn');
    const [text, btn] = !f ? ['', ''] : !f.ok ? [f.why, ''] : s.feature ? [setupLine(s, labelOf(s.feature)), s.step === 'downloading' ? 'Cancel' : '']
      : f.ready ? ['', ''] : s.error ? [s.error, 'Try again'] : [`${f.label} needs a one-time setup, about ${gb(f.needBytes)} GB.`, 'Set up…'];
    $('#cfNote').hidden = !text; $('#cfNoteText').textContent = text;
    b.hidden = !btn; b.textContent = btn; b.disabled = opBusy;
  }
  $('#cfNoteBtn').onclick = () => st?.setup.feature ? cancel() : offer();

  // ---------- setup: asked once, from Generate or the Video note; the downloads run on the server ----------
  async function offer() {
    const f = feat(); if (!f) return;
    $('#cfSetupTitle').textContent = `Set up ${f.label}?`;
    $('#cfSetupMsg').textContent = `${f.label} needs a one-time setup, about ${gb(f.needBytes)} GB.\n\nIt goes in ${st.dir}.`;
    const v = await dlgResult($('#cfSetupDlg'));
    if (v === 'setup') setUp(FEAT); else if (v === 'folder') openSetting('#sComfy');
  }
  // POST and take the state it answers with; a refusal (409) is a sentence for the user, shown as it is.
  async function op(path, body) {
    opBusy = true; draw();
    try { st = await api(path, { method: 'POST', body }); settle(); return true; }
    catch (e) { toast(e.message, 'bad'); return false; }
    finally { opBusy = false; draw(); poll(); }
  }
  async function setUp(k) {
    if (!await op('/studio/comfy/setup', { feature: k })) return;
    if (st.setup.feature) toast(`Setting up ${labelOf(k)}. You can go on using Studio meanwhile.`);
    else if (feat(k)?.ready) toast(`${labelOf(k)} is set up. Select Generate again.`, 'good');
  }
  async function cancel() { if (await op('/studio/comfy/setup/cancel', {})) toast('Download canceled. Set up again goes on where it stopped.'); }

  // ---------- Settings → Video engine ----------
  const RUN = { off: 'Not running', starting: 'Starting…', ready: 'Running', stopping: 'Stopping…', crashed: 'It stopped unexpectedly',
    external: 'Another program is using the engine’s port', 'needs-setup': 'Not set up yet' };
  function drawCard() {
    if (!st) return;
    const g = st.gpu, e = st.engine, s = st.setup, feats = Object.entries(st.features || {});
    $('#cfGpu').textContent = !g || !g.nvidia ? `No NVIDIA graphics card found${g?.name ? ` (yours: ${g.name})` : ''}` : [g.name, g.vramGB != null && `${g.vramGB} GB`, g.driver && `driver ${g.driver}`].filter(Boolean).join(' · ');
    $('#cfRun').textContent = e.installed ? `${RUN[e.state] || e.state} · ComfyUI ${e.version}` : RUN['needs-setup'];
    $('#cfWhy').textContent = e.why || (st.job ? st.job.step : !e.installed ? 'Set up a video option below to get it.'
      : e.state === 'off' ? 'It starts by itself for a video and stops 30 seconds after the last one.' : e.state === 'ready' ? 'It stops by itself 30 seconds after the last video.' : e.state === 'crashed' ? 'Open log to see why.' : '');
    const btn = (act, k, text, cls = 'ghost') => `<button class="${cls} sm" data-act="${act}" data-k="${k}"${opBusy || (act === 'setup' && s.feature) ? ' disabled' : ''}>${text}</button>`;
    $('#cfFeats').innerHTML = feats.map(([k, f]) => {
      const mine = s.feature === k, line = !f.ok ? f.why : mine ? setupLine(s, f.label) : f.ready ? 'Ready' : `Not set up · about ${gb(f.needBytes)} GB to download`;
      const act = !f.ok ? '' : mine ? (s.step === 'downloading' ? btn('cancel', k, 'Cancel') : '') : f.ready ? btn('remove', k, 'Remove', 'ghost danger') : btn('setup', k, 'Set up', 'primary');
      return `<div class="cffeat${f.ok ? '' : ' off'}"><span><b>${esc(f.label)}</b><span class="hint">${esc(line)}</span></span>${act}</div>`;
    }).join('');
    $('#cfErr').hidden = !s.error || !!s.feature; $('#cfErr').textContent = s.error || '';
    const used = e.installed || !!s.feature || feats.some(([, f]) => f.ready), box = $('#cfDir');
    if (document.activeElement !== box) box.value = st.dir;
    box.disabled = $('#cfDirSet').disabled = used || opBusy; $('#cfAll').disabled = opBusy;
    $('#cfDirState').textContent = [used && 'Select Remove everything first to change the folder.',
      st.freeBytes == null ? `Free space on drive ${st.drive} is unknown.` : `${gb(st.freeBytes)} GB free on drive ${st.drive}`].filter(Boolean).join(' ');
  }
  $('#cfFeats').onclick = async e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const k = b.dataset.k, f = feat(k);
    if (b.dataset.act === 'setup') return setUp(k);
    if (b.dataset.act === 'cancel') return cancel();
    if (await ask(`Remove what Studio downloaded for ${f.label}? Files in Forge’s folders stay. You can set it up again later.`, { title: `Remove ${f.label}?`, ok: 'Remove', danger: true })
      && await op('/studio/comfy/remove', { feature: k })) toast(`${f.label} removed`);
  };
  $('#cfAll').onclick = async () => {
    if (await ask(`Remove the video engine and everything Studio downloaded for it from ${st?.dir || 'its folder'}? Files in Forge’s folders stay. You can set it up again later.`, { title: 'Remove everything?', ok: 'Remove everything', danger: true })
      && await op('/studio/comfy/remove', { all: true })) toast('The video engine and its downloads are removed');
  };
  $('#cfDirSet').onclick = async () => { const dir = $('#cfDir').value.trim(); if (dir && await op('/studio/comfy/dir', { dir })) toast(`The video engine goes in ${st.dir} from now on`); };
  $('#cfDir').onkeydown = e => { if (e.key === 'Enter') $('#cfDirSet').click(); };
  async function readLog() {
    try { const { log } = await api('/studio/comfy/log?lines=200'), box = $('#cfLog'); box.textContent = log || 'No messages yet: the video engine has not been started.'; box.scrollTop = box.scrollHeight; } catch {}
  }
  $('#cfLogBtn').onclick = e => { const box = $('#cfLog'); box.hidden = !box.hidden; e.target.textContent = box.hidden ? 'Open log' : 'Hide log'; if (!box.hidden) readLog(); };

  // ---------- the dance video: uploaded once when it is dropped; queued jobs share its id ----------
  const box = $('#cfClipDrop'), vid = $('#cfClipVid');
  function info() {
    $('#cfClipInfo').textContent = !clip ? '' : clip.busy ? 'Uploading…' : clip.secs ? `${+clip.secs.toFixed(1)} s` : `${clip.name} · no preview`;
  }
  function clearClip() {
    if (clip) URL.revokeObjectURL(clip.url);
    clip = null; vid.removeAttribute('src'); vid.load(); vid.hidden = true; box.classList.remove('has'); $('#cfClipClear').hidden = true; info();
  }
  async function setClip(file) {
    const ext = (/\.([a-z0-9]+)$/i.exec(file.name)?.[1] || '').toLowerCase();
    if (!file.type.startsWith('video/') && !['mkv', 'avi', 'mov'].includes(ext)) return toast('That is not a video', 'bad');
    if (file.size > MAX) return toast('That file is too big: 500 MB at most.', 'bad');
    clearClip();
    const mine = clip = { name: file.name, url: URL.createObjectURL(file), secs: 0, id: null, busy: true };
    vid.src = mine.url; vid.hidden = false; box.classList.add('has'); $('#cfClipClear').hidden = false; info();
    try {
      const r = await fetch(`/studio/comfy/upload?kind=video&ext=${encodeURIComponent(ext)}`, { method: 'POST', body: file });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `${r.status} ${r.statusText}`);
      if (clip === mine) { mine.id = j.id; mine.busy = false; info(); }
    } catch (e) { if (clip === mine) { clearClip(); toast(e.message, 'bad'); } }
  }
  vid.onloadedmetadata = () => { if (clip) { clip.secs = vid.duration; info(); } };
  vid.onerror = () => { if (clip && vid.getAttribute('src')) { vid.hidden = true; box.classList.remove('has'); info(); } }; // a kind the browser can't play (MKV, AVI): the engine still can
  // stopPropagation: the start-image card around it would take the file as the start image
  box.addEventListener('change', e => { e.stopPropagation(); const file = e.target.files?.[0]; e.target.value = ''; if (file) setClip(file); });
  box.addEventListener('drop', e => { e.preventDefault(); e.stopPropagation(); const file = e.dataTransfer.files[0]; if (file) setClip(file); else toast('Drop a video file', 'bad'); });
  $('#cfClipClear').onclick = clearClip;

  // ---------- an open clip made here (lightbox) ----------
  // "Use all settings" reads Forge's settings text, which these clips don't have: it would only load the prompt and clear the
  // negative. app.js's drawLb calls Video.drawExports for every entry it shows, so the button is hidden from there.
  const exportsFor = window.Video.drawExports;
  window.Video.drawExports = h => { exportsFor(h); $('#lbAll').hidden = !!h && window.ComfyVideo.owns(h.vmode); };

  // ---------- the queue job (app.js snapshot) ----------
  function pictureUrl(im) { // PNG, JPEG or WebP as it is; another kind (GIF, BMP…) redrawn as PNG
    if (/^data:image\/(png|jpeg|webp);/.test(im.url)) return im.url;
    const c = document.createElement('canvas'); c.width = im.w; c.height = im.h; c.getContext('2d').drawImage($('#ipBase'), 0, 0);
    return c.toDataURL('image/png');
  }
  function job(f, count) {
    const d = feat();
    if (!st) load(); // not read yet: the server checks the same and answers in the same words
    if (d && !d.ok) { toast(d.why, 'bad'); return null; }
    if (st?.setup.feature) { toast(`${setupLine(st.setup, labelOf(st.setup.feature))} Select Generate again when it is done.`); return null; }
    if (d && !d.ready) { offer(); return null; }
    if (D.ffmpeg === false) { toast('Video needs ffmpeg: install it, check "ffmpeg -version" works in a new terminal, then restart Studio.', 'bad'); return null; }
    const im = window.Inpaint?.image();
    if (!im) { toast('Add a character picture: drop, paste or choose one, or press “Animate” under a picture.', 'bad'); return null; }
    if (!clip) { toast('Add the dance video too: drop or choose a video file.', 'bad'); return null; }
    if (clip.busy) { toast('The dance video is still uploading. Select Generate again in a moment.'); return null; }
    const secs = SECONDS.includes(+f.vSecs) ? +f.vSecs : 5, len = clip.secs ? Math.min(secs, Math.ceil(clip.secs)) : secs;
    const preset = selPreset != null && D.presets[selPreset] ? D.presets[selPreset].name : 'custom';
    const res = '480p'; // the only size the server makes (comfy.mjs RES: 720p took over an hour), whatever the Video form says
    const body = { feature: FEAT, payload: { seed: -1 }, image: pictureUrl(im), video: clip.id, seconds: secs, res, prompt: noLoras(f.prompt), negative: noLoras(f.negative), priv: incog, preset };
    return { kind: 'comfy', url: '/studio/comfy/run', body, count, per: 1, seed: f.seed, what: 'Clip', form: f, done: 0, early: false,
      pageOnly: true, // the uploaded video is gone after a restart: never kept with the queue
      vjob: { key: `vtime:${FEAT}:${len}:${res}`, t: Date.now() }, // its own time-left record (video.js eta / done), apart from Forge clips
      label: [labelOf(FEAT), `${len} s`, res, count > 1 && `× ${count}`, f.prompt.slice(0, 60)].filter(Boolean).join(' · '), thumb: body.image };
  }

  window.ComfyVideo = {
    owns: vm => vm === FEAT,
    job,
    title: vm => mode === 'video' && vm === FEAT ? 'Character picture' : '',
  };
  if (mode === 'video') load();
}
