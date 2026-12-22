// Forge Studio: Video mode, Wan 2.2 in Forge Neo. Animate image (image to video), Text → video, First + last frame.
// How Forge Neo does it: the high-noise model is the checkpoint and the low-noise one the Refiner (it takes over by
// sigma, 0.9 for image to video, 0.875 for text to video); a <lora:…high_noise:1> tag is swapped to its low_noise twin
// for the Refiner pass; the frame count is the batch size (4k+1, 16 per second); image to video is img2img at denoise 1;
// the last frame goes in through ImageStitch. Forge answers with every frame; server.mjs turns them into an mp4.
// A module loaded after app.js, extensions.js and inpaint.js; uses their helpers and offers window.Video to app.js.
// The helpers at the top touch no DOM, so test.mjs can import them.

export const FPS = 16;
// Wan makes 4k+1 frames (Forge rounds a batch size down to that). The nearest 4k+1, at least 5.
export const snapFrames = n => Math.max(5, Math.round((n - 1) / 4) * 4 + 1);
export const framesFor = secs => snapFrames(Math.round(secs * FPS) + 1);
export const secsOf = frames => (frames - 1) / FPS;
// The size for 480p / 720p in a shape. "auto" keeps the start image's shape at the same area as Wan's own
// 832 × 480 / 1280 × 720; every side is a multiple of 16 (Wan's VAE and patches need that).
const AREA = { '480p': 832 * 480, '720p': 1280 * 720 };
const FIXED = { '480p': { portrait: [480, 832], landscape: [832, 480], square: [624, 624] },
  '720p': { portrait: [720, 1280], landscape: [1280, 720], square: [960, 960] } };
export function videoSize(res, shape, aspect) {
  const fixed = FIXED[res] || FIXED['480p'];
  if (shape !== 'auto' || !(aspect > 0)) return fixed[shape] || fixed.landscape;
  const a = Math.min(3, Math.max(1 / 3, aspect)), area = AREA[res] || AREA['480p'], r16 = v => Math.max(16, Math.round(v / 16) * 16);
  return [r16(Math.sqrt(area * a)), r16(Math.sqrt(area / a))];
}
// The high / low noise checkpoints and the 4-step speed LoRA (its high_noise half) for i2v or t2v, by file name.
export function wanModels(kind, ckpts, loras) {
  const find = (list, re) => list.find(n => re.test(n)) || '';
  return { high: find(ckpts, new RegExp(`wan2\\.?2.*${kind}.*high[_-]?noise`, 'i')), low: find(ckpts, new RegExp(`wan2\\.?2.*${kind}.*low[_-]?noise`, 'i')),
    lora: find(loras, new RegExp(`${kind}.*(lightx2v|lightning).*high[_-]?noise`, 'i')) };
}
// The speed LoRA goes in front of the prompt when it is sent, unless the prompt already has one.
export const withLora = (prompt, lora) => !lora || /<lora:[^>]*(lightx2v|lightning)/i.test(prompt) ? prompt : `<lora:${lora}:1>, ${prompt}`;
// Image LoRAs (a character LoRA for Anima, say) don't work on Wan: they are left out of what Video sends. isWan(name) says
// which ones stay (Wan in the name or in its sidecar's base model). The prompt box itself is not changed.
export function splitLoras(prompt, isWan) {
  const dropped = [];
  const out = String(prompt).replace(/<lora:([^:>]+)[^>]*>\s*,?\s*/gi, (m, name) => isWan(name.trim()) ? m : (dropped.includes(name.trim()) || dropped.push(name.trim()), ''));
  return { prompt: dropped.length ? out.replace(/^[\s,]+/, '').replace(/[\s,]+$/, '') : out, dropped };
}
// The seed of picture i of a run: an empty (or unreadable) box means Random (-1), like Forge's own.
export const seedFor = (seed, add = 0) => typeof seed !== 'number' || !Number.isFinite(seed) || seed === -1 ? -1 : seed + add;

if (globalThis.document) setup();

function setup() {
  const SWAP = ['arch', 'checkpoint', 'modules', 'sampler', 'scheduler', 'steps', 'cfg', 'shift', 'refiner', 'refinerCheckpoint', 'refinerSwitch', 'refinerCfg'];
  const pick = (f, keys) => Object.fromEntries(keys.filter(k => k in f).map(k => [k, f[k]]));
  const kindOf = vm => vm === 't2v' ? 't2v' : 'i2v';
  const ckptNames = () => lists.models.map(m => m.title.replace(/ \[[0-9a-f]+\]$/, ''));
  const mods = () => lists.modules.map(m => m.model_name);
  const te = () => mods().find(n => /umt5/i.test(n)), vae = () => mods().find(n => /wan.*vae|vae.*wan/i.test(n));
  let last = null, job = null; // last: the last frame { url, w, h }; job: the clip being made, for progress and ETA
  const isWan = name => { // a Wan LoRA: by its name (the speed LoRAs too), or the base model in its sidecar .json
    if (/wan|lightx2v|lightning/i.test(name)) return true;
    const l = lists.loras.find(x => [x.name, x.alias].some(n => n && n.toLowerCase() === name.toLowerCase())), j = l ? netMeta(l.path).json || {} : {};
    return /wan/i.test(`${j['sd version'] || ''} ${j.civitai?.baseModel || ''}`);
  };

  // ---------- the settings Video mode brings, and the image settings it puts back ----------
  function pair(vm) {
    const k = kindOf(vm), m = wanModels(k, ckptNames(), []);
    return { checkpoint: m.high || `wan2.2_${k}_high_noise_14B_fp8_scaled.safetensors`, refiner: true,
      refinerCheckpoint: m.low || `wan2.2_${k}_low_noise_14B_fp8_scaled.safetensors`, refinerSwitch: k === 't2v' ? 0.875 : 0.9 };
  }
  function speed(fast) { const t = typeDefaults('wan'); return fast ? { steps: t.steps || 4, cfg: t.cfg || 1 } : { steps: 20, cfg: 3.5 }; }
  function wanForm(f) {
    const t = typeDefaults('wan'); // Forge's own Wan preset: Euler, Simple, shift 5
    return { arch: 'wan', sampler: t.sampler || 'Euler', scheduler: t.scheduler || 'Simple', shift: t.shift ?? 5, refinerCfg: '',
      modules: [te() || 'umt5_xxl_fp8_e4m3fn_scaled.safetensors', vae() || 'wan_2.1_vae.safetensors'], ...speed(f.vFast), ...pair(f.vMode) };
  }
  const stored = () => { try { return JSON.parse(store.get('imageForm')) || null; } catch { return null; } };
  function switched(was, now) { // called by setMode
    if (now === 'video') {
      const f = readForm(); store.set('imageForm', JSON.stringify(pick(f, SWAP)));
      writeForm(wanForm(f)); toast('Video: Wan 2.2 settings loaded. Your image settings come back when you leave Video.');
    } else writeForm(stored() || { refiner: false });
  }
  // A preset loaded in Video mode: its prompts now, its model settings for when you leave Video.
  function stash(f) {
    store.set('imageForm', JSON.stringify({ ...stored(), ...pick(f, SWAP) }));
    return Object.fromEntries(Object.entries(f).filter(([k]) => !SWAP.includes(k)));
  }
  function setVMode(vm) {
    writeForm({ vMode: vm, ...pair(vm) }); attr();
    window.Inpaint?.fit();
  }
  const wantImage = () => { if (readForm().vMode === 't2v') setVMode('i2v'); };
  function attr() { // <html data-vmode> (only in Video mode) switches the layout; the sub-mode tabs show it
    const vm = readForm().vMode || 'i2v', h = document.documentElement;
    if (mode === 'video') h.dataset.vmode = vm; else delete h.dataset.vmode;
    $$('#vModes [data-v]').forEach(b => { b.classList.toggle('on', b.dataset.v === vm); b.setAttribute('aria-selected', b.dataset.v === vm); });
    $('#initTitle').textContent = window.ComfyVideo?.title(vm) || (mode === 'video' && vm === 'flf' ? 'First frame' : 'Start image');
  }
  $('#vModes').onclick = e => { const b = e.target.closest('[data-v]'); if (b) setVMode(b.dataset.v); };
  $('[data-k="vFast"]').addEventListener('change', e => writeForm(speed(e.target.checked)));

  // ---------- size, length, and what's missing ----------
  function size(f) {
    const im = f.vMode !== 't2v' && window.Inpaint?.image();
    return videoSize(f.vRes, f.vShape, im ? im.w / im.h : 0);
  }
  const frames = f => snapFrames(+f.vFrames || 81);
  function missing(f) { // what Forge doesn't have for this sub-mode, in words
    const k = kindOf(f.vMode), m = wanModels(k, ckptNames(), lists.loras.map(l => l.name)), out = [];
    if (!lists.models.length) return [];
    const ck = [!m.high && 'high', !m.low && 'low'].filter(Boolean);
    if (ck.length) out.push(`the Wan 2.2 ${k.toUpperCase()} ${ck.join(' and ')} noise checkpoint${ck.length > 1 ? 's' : ''} (in Forge's Stable-diffusion folder, then Refresh)`);
    if (f.vFast && !m.lora) out.push(`the ${k.toUpperCase()} lightx2v 4-step LoRA (or switch Speed LoRA off)`);
    if (!te() || !vae()) out.push('the umt5 text encoder and the Wan VAE in Forge’s list. New files show up there after Forge restarts (Settings → Forge → Restart); then press Refresh in Model');
    return out;
  }
  function sync(f) { // from syncUI: the length label, the size line and the warning
    const n = frames(f), [w, h] = size(f), miss = missing(f);
    $('#vLen').textContent = `${+secsOf(n).toFixed(2)} s · ${n} frames`;
    $('#vOut').textContent = `${w} × ${h} at ${FPS} fps${f.vShape === 'auto' && f.vMode === 't2v' ? ' (landscape: there is no start image to follow)' : ''}`;
    $('#vWhy').hidden = !miss.length; $('#vWhy').textContent = miss.length ? `Missing: ${miss.join('; ')}.` : '';
    const out = splitLoras(f.prompt, isWan).dropped;
    $('#vLoras').hidden = !out.length; $('#vLoras').textContent = out.length ? `Image LoRAs are left out for video: ${out.join(', ')}` : '';
    attr();
  }
  const summary = f => { const [w, h] = size(f); return `${secsOf(frames(f))} s · ${w} × ${h}${f.vFast ? '' : ' · slow'}`; };
  function check(f) { // why Generate can't run yet, or ''
    if (D.ffmpeg === false) return 'Video needs ffmpeg: install it, check "ffmpeg -version" works in a new terminal, then restart Studio.';
    if (!/wan/i.test(f.checkpoint)) return 'Video needs a Wan 2.2 checkpoint (Model section).';
    const miss = missing(f); if (miss.length) return `Missing: ${miss[0]}.`;
    if (f.vMode !== 't2v' && !window.Inpaint?.has()) return `Add a ${f.vMode === 'flf' ? 'first frame' : 'start image'}: drop, paste or choose one, or press “Animate” under a picture.`;
    if (f.vMode === 'flf' && !last) return 'Add the last frame too.';
    return '';
  }

  // ---------- the request ----------
  // The prompt Wan gets: image LoRAs left out, the speed LoRA added. Needs Forge's LoRA list (app.js run() asks again for a job made before it came).
  const prompt = f => withLora(splitLoras(f.prompt, isWan).prompt, f.vFast && wanModels(kindOf(f.vMode), [], lists.loras.map(l => l.name)).lora);
  function fields(f) {
    const n = frames(f), [width, height] = size(f), k = kindOf(f.vMode);
    job = { n, w: width, h: height, key: `vtime:${k}:${n}:${width}x${height}:${f.steps}`, t: Date.now() };
    const out = { width, height, batch_size: n, n_iter: 1, prompt: prompt(f) };
    if (f.vMode !== 't2v') Object.assign(out, { init_images: [window.Inpaint.image().url], denoising_strength: 1, resize_mode: 1 });
    return out;
  }
  function stitch(f, body) { // First + last frame: the last frame through ImageStitch
    if (f.vMode !== 'flf' || !last) return;
    const name = scriptInfo?.find(s => s.name.startsWith('imagestitch'))?.name || 'imagestitch integrated';
    body.alwayson_scripts = { ...body.alwayson_scripts, [name]: { args: [true, [last.url]] } };
  }
  // Progress: what is being made, and time left from the last clip with the same frames, size and steps.
  const what = () => job ? `${job.n} frames, ${job.w} × ${job.h}` : '';
  const eta = ms => { const t = job && +store.get(job.key, 0); return t && ms / 1000 < t ? Math.round(t - ms / 1000) : null; };
  const done = secs => job && store.set(job.key, secs);

  // ---------- the last frame (First + last frame) ----------
  const box = $('#vLastDrop'), img = $('#vLastImg');
  const readUrl = blob => new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = bad; r.readAsDataURL(blob); });
  async function setLast(src) { // a File/Blob or a same-origin URL (gallery picture)
    try {
      const url = typeof src === 'string' ? await readUrl(await (await fetch(src)).blob()) : await readUrl(src);
      const im = new Image(); im.src = url; await im.decode();
      last = { url, w: im.naturalWidth, h: im.naturalHeight };
    } catch { return toast('Could not read that image', 'bad'); }
    img.src = last.url; img.hidden = false; box.classList.add('has'); $('#vLastInfo').textContent = `${last.w} × ${last.h}`; $('#vLastClear').hidden = false;
  }
  function clearLast() { last = null; img.removeAttribute('src'); img.hidden = true; box.classList.remove('has'); $('#vLastInfo').textContent = ''; $('#vLastClear').hidden = true; }
  // stopPropagation: the start-image card around it would take the file as the start image
  box.addEventListener('change', e => { e.stopPropagation(); const file = e.target.files?.[0]; e.target.value = ''; if (file?.type.startsWith('image/')) setLast(file); else if (file) toast('That is not an image', 'bad'); });
  box.addEventListener('drop', e => {
    e.preventDefault(); e.stopPropagation();
    if (e.dataTransfer.files[0]) return setLast(e.dataTransfer.files[0]);
    const u = (e.dataTransfer.getData('text/uri-list') || '').split('\n')[0].trim();
    try { if (u && new URL(u, location.href).origin === location.origin) return setLast(u); } catch {}
    toast('Drop an image file or a picture from Studio', 'bad');
  });
  $('#vLastClear').onclick = clearLast;
  async function useAsLast(url) { // "Use in → Last frame"
    show('create'); setMode('video'); if (readForm().vMode !== 'flf') setVMode('flf');
    await setLast(url); toast('Last frame set: First + last frame');
  }

  // ---------- exports (lightbox): GIF, animated WebP, MP4, in the sizes from the size picker ----------
  const LIMITS = { Discord: 'Discord pfp', 'Discord profile banner': 'Discord banner', 'Discord server banner': 'Discord server banner' }; // 10 MB each
  const MB = 10, mb = b => `${(b / 1048576).toFixed(b < 1048576 ? 2 : 1)} MB`;
  let exKind = store.get('exKind', 'gif'), exOn = null;
  function sizes(h) { // [label, w, h, limit name]: original, half, then pfp and banner sizes (what the platform shows)
    const out = [['Original', 0, 0, 'Discord message'], ['Half', Math.round(h.w / 4) * 2, Math.round(h.h / 4) * 2, 'Discord message']];
    for (const [, items] of SIZE_GROUPS.slice(1, 3)) for (const [n, , , shows] of items) {
      const m = /upload ≥(\d+)/.exec(shows || ''), s = m ? [+m[1], +m[1]] : (/(\d+)×(\d+)/.exec(shows || '') || []).slice(1).map(Number);
      if (s.length === 2) out.push([n, s[0], s[1], LIMITS[n]]);
    }
    return out;
  }
  function drawExports(h) {
    exOn = h;
    $('#lbVideo').hidden = !h || h.kind !== 'video'; if (!h || h.kind !== 'video') return;
    $$('#exKind [data-v]').forEach(b => b.classList.toggle('on', b.dataset.v === exKind));
    const sel = $('#exSize'), keep = sel.value;
    sel.innerHTML = sizes(h).map(([n, w, hh], i) => `<option value="${i}">${esc(n)}${w ? ` · ${w} × ${hh}` : ` · ${h.w} × ${h.h}`}</option>`).join('');
    sel.value = sel.options[keep] ? keep : store.get('exSize', '0'); if (!sel.value) sel.value = '0';
    $('#exFps [data-own]')?.remove(); // the clip's own rate, when the list doesn't have it (30 fps from the video engine): nothing is drawn in between
    if (h.fps && ![...$('#exFps').options].some(o => +o.value === h.fps)) { const o = new Option(`${h.fps} (as it is)`, h.fps); o.dataset.own = ''; $('#exFps').add(o, [...$('#exFps').options].find(x => +x.value > h.fps)); }
    for (const o of $('#exFps').options) o.hidden = o.disabled = exKind === 'gif' && +o.value > 16; // a GIF's frame times are whole hundredths of a second: no 32 or 60
    $('#exFps').value = store.get('exFps', exKind === 'mp4' ? '16' : '12'); if ($('#exFps').selectedOptions[0]?.disabled || !$('#exFps').value) $('#exFps').value = exKind !== 'mp4' ? '12' : $('#exFps [data-own]') ? h.fps : '16'; // the last choice isn't there for this clip
    $('#exAt').value = store.get('exAt', 'top'); $('#exPing').checked = store.get('exPing') === '1';
    $('#exMarkRow').hidden = !window.Share?.markReady(); $('#exMark').checked = !!D.settings.watermark?.on?.export; // the Settings switch sets the box; this export's answer is the box
    exNote();
    $('#exList').innerHTML = (h.exports || []).slice().reverse().map(x => `<li><span><b>${esc(x.kind.toUpperCase())}</b> ${x.w} × ${x.h} · ${x.fps} fps${x.fps > 16 && x.fps !== h.fps ? ' · smooth' : ''}${x.loop ? ' · ping-pong' : ''}${x.marked ? ' · watermark' : ''} · ${mb(x.bytes)}${x.bytes > MB * 1048576 ? ' <span class="no">over 10 MB</span>' : ''}</span>` +
      `<a class="mini" href="${imgUrl(x.file)}" target="_blank" rel="noopener">Open</a><button class="mini" data-exopen="${esc(x.file)}" title="${esc(x.file)}">${icon('folder')}Show in folder</button></li>`).join('');
  }
  function exNote() {
    const h = exOn, s = sizes(h)[+$('#exSize').value] || sizes(h)[0], lim = s[3];
    $('#exNote').textContent = [lim && `Target: ${lim} < ${MB} MB.`, exKind === 'gif' && 'GIFs grow fast: 12 or 8 fps and a smaller size keep them small.',
      exKind === 'webp' && 'Animated WebP: much smaller than GIF, full color; Discord and browsers play it.', exKind === 'mp4' && 'MP4: smallest and sharpest; for messages and posts, not for profile pictures.',
      +$('#exFps').value > 16 && +$('#exFps').value !== h.fps && 'Smooth: Studio draws the frames in between. It takes longer (about a minute for a 5 second clip) and fast motion can smear.',
      s[1] && (s[1] / s[2]).toFixed(2) !== (h.w / h.h).toFixed(2) && 'Cropped to this shape.'].filter(Boolean).join(' ');
    $('.excrop').hidden = !s[1] || (s[1] / s[2]).toFixed(2) === (h.w / h.h).toFixed(2);
  }
  $('#exKind').onclick = e => { const b = e.target.closest('[data-v]'); if (!b) return; exKind = b.dataset.v; store.set('exKind', exKind); drawExports(exOn); };
  $('#exSize').onchange = e => { store.set('exSize', e.target.value); exNote(); };
  $('#exFps').onchange = e => { store.set('exFps', e.target.value); exNote(); };
  $('#exPing').onchange = e => store.set('exPing', e.target.checked ? '1' : '0');
  $('#exAt').onchange = e => store.set('exAt', e.target.value);
  $('#exList').onclick = e => { const b = e.target.closest('[data-exopen]'); if (b) api('/studio/open', { method: 'POST', body: { file: b.dataset.exopen } }); };
  $('#exGo').onclick = async () => {
    const h = exOn, s = sizes(h)[+$('#exSize').value], btn = $('#exGo');
    btn.disabled = true; btn.textContent = 'Exporting…';
    try {
      Object.assign(h, await api('/studio/export', { method: 'POST', body: { file: h.file, time: h.time, kind: exKind, w: s[1], h: s[2], fps: +$('#exFps').value, at: $('#exAt').value, loop: $('#exPing').checked ? 'pingpong' : '', ...(!$('#exMarkRow').hidden && { mark: $('#exMark').checked }) } }));
      const x = h.exports.at(-1), over = x.bytes > MB * 1048576;
      toast(`${x.kind.toUpperCase()} saved · ${mb(x.bytes)}${s[3] ? (over ? ` · over ${MB} MB for ${s[3]}: try 8 fps or a smaller size` : ` · fits ${s[3]}`) : ''}`, over && s[3] ? 'bad' : '');
    } catch (e) { toast('Export failed: ' + e.message, 'bad'); }
    btn.disabled = false; btn.textContent = 'Export'; if (exOn === h) drawExports(h);
  };

  // Ctrl+K: the clip in the lightbox, else the one in Create, else the newest; its Export block set to smooth 60 fps (MP4 unless WebP was picked)
  (window.COMMANDS ||= []).push({ name: 'Export a clip smoothly…', hint: 'Video: 60 fps MP4 or WebP, the frames in between drawn by Studio', keys: 'smooth video fps 60 32 interpolate clip',
    run: () => {
      const h = [$('#lightbox').open && lbItems[lbIndex], shown, ...galleryItems()].find(x => x?.kind === 'video');
      if (!h) return toast('Make a clip first: smooth export is for clips');
      if (exKind === 'gif') { exKind = 'mp4'; store.set('exKind', exKind); } // a GIF can't go above 16 fps
      store.set('exFps', '60'); openLb(h); drawExports(h);
      $('#lbVideo').scrollIntoView({ block: 'nearest' }); toast('Smooth 60 fps is set: press Export');
    } });

  // the queue (app.js) builds a clip's request at the click and hands its record back when the job starts
  const getJob = () => job, setJob = j => { job = j; };
  window.Video = { seedFor, switched, stash, attr, sync, summary, size, check, fields, stitch, what, eta, done, wantImage, useAsLast, drawExports, getJob, setJob, prompt, SWAP };
  attr();
}
