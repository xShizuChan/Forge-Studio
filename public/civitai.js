// Forge Studio: CivitAI browser. Search and filter CivitAI's models (through server.mjs, which caches and checks what is
// already installed), open one for its pictures, versions, trigger words, files and example settings, and download a
// file into Forge's models folder with live progress. Pictures: CivitAI's picture feed, each with the settings its maker shared, to
// use in Create or send on (send.js). A module loaded after app.js; uses its helpers ($, api, toast…).
import { parseInfo, fileName, stem, loraOf, promptLoras } from './pnginfo.js';
import { sendBtn, sendMenu } from './send.js';

// ---------- CivitAI descriptions are HTML: rebuild them from an allow-list (text, simple formatting, safe links) ----------
const KEEP = new Set(['P', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'UL', 'OL', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'BLOCKQUOTE', 'CODE', 'PRE', 'HR', 'A']);
function safeHtml(html) {
  const doc = new DOMParser().parseFromString(String(html || ''), 'text/html'), out = document.createDocumentFragment(); // DOMParser never runs scripts
  const copy = (from, to) => {
    for (const n of from.childNodes) {
      if (n.nodeType === 3) { to.append(n.textContent); continue; }
      if (n.nodeType !== 1 || /^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|TEMPLATE|SVG|MATH|NOSCRIPT)$/i.test(n.tagName)) continue;
      if (!KEEP.has(n.tagName)) { copy(n, to); if (/^(DIV|TABLE|TR|FIGURE)$/.test(n.tagName)) to.append(document.createElement('br')); continue; }
      const tag = /^H[1-5]$/.test(n.tagName) ? 'H4' : n.tagName, el = document.createElement(tag);
      if (tag === 'A') {
        let href = ''; try { const u = new URL(n.getAttribute('href') || '', 'https://civitai.com/'); if (u.protocol === 'https:' || u.protocol === 'http:') href = u.href; } catch {}
        if (!href) { copy(n, to); continue; }
        Object.assign(el, { href, target: '_blank', rel: 'noopener noreferrer nofollow' });
      }
      copy(n, el); to.append(el);
    }
  };
  copy(doc.body, out);
  return out;
}

// ---------- the Pictures feed: a picture's settings (CivitAI's meta) → what PNG Info's "Use all settings" reads ----------
// meta keys as CivitAI sends them (confirmed on /api/v1/images?withMeta=true): prompt, negativePrompt, steps, sampler, cfgScale,
// seed, Size (or width and height), Model, "Model hash", clipSkip or "Clip skip", "Schedule type", resources, civitaiResources, hashes.
const one = v => String(v).replace(/\s*[\r\n]+\s*/g, ' ').trim();
// The picture's prompt, negative prompt and settings straight from meta (never through infotext text: A1111's reading rule takes a
// last line with fewer than 3 settings as part of the negative prompt, and a negative full of "(x:1.4)," as settings).
// → { prompt, negative, params: { Steps: '28', … } } (PNG Info's parseInfo shape), or null when meta has nothing to use.
export function metaParts(m) {
  if (!m || typeof m !== 'object' || !(m.prompt || m.steps)) return null;
  const size = m.Size || (m.width && m.height ? `${m.width}x${m.height}` : '');
  const mods = Object.keys(m).filter(k => /^Module \d+$/.test(k)).sort((a, b) => parseInt(a.slice(7)) - parseInt(b.slice(7)));
  const pairs = [['Steps', m.steps], ['Sampler', m.sampler], ['Schedule type', m['Schedule type'] ?? m.scheduler], ['CFG scale', m.cfgScale], ['Shift', m.Shift], ['Seed', m.seed], ['Size', size],
    ['Model', m.Model], ['Model hash', m['Model hash']], ...mods.map(k => [k, m[k]]), ['Clip skip', m['Clip skip'] ?? m.clipSkip], ['Denoising strength', m['Denoising strength']],
    ['Hires upscale', m['Hires upscale']], ['Hires upscaler', m['Hires upscaler']]].filter(([, v]) => v !== undefined && v !== null && v !== '' && typeof v !== 'object');
  return { prompt: String(m.prompt || '').trim(), negative: String(m.negativePrompt || '').trim(), params: Object.fromEntries(pairs.map(([k, v]) => [k, one(v)])) };
}
// The same as Forge text (PNG Info's raw text): prompt, "Negative prompt: …", the settings line.
export function metaToInfotext(m) {
  const r = metaParts(m); if (!r) return '';
  const params = Object.entries(r.params).map(([k, t]) => `${k}: ${/[,:"]/.test(t) ? JSON.stringify(t) : t}`).join(', ');
  return [r.prompt, r.negative ? `Negative prompt: ${r.negative}` : '', params].filter(Boolean).join('\n');
}
// What a picture was made with, from all the places CivitAI keeps it (civitaiResources: its own generator; resources and hashes: A1111 and
// Forge pictures; additionalResources, "Lora_0 …" and "Lora weights": ComfyUI ones), each once:
// [{ kind: 'ckpt' | 'lora' | 'other', name, weight, versionId, hash }].
const KIND = t => /^(checkpoint|model|diffusionmodel)$/i.test(t) ? 'ckpt' : /^(lora|locon|dora|lycoris)$/i.test(t) ? 'lora' : 'other';
export function picResources(m) {
  const out = [], list = v => Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : [], pairs = v => v && typeof v === 'object' ? Object.entries(v) : [];
  const add = r => {
    const name = String(r.name || '').trim(), file = fileName(name), w = parseFloat(r.weight);
    r = { kind: r.kind, name: name.endsWith(file) ? name : file, weight: isNaN(w) ? undefined : w, versionId: +r.versionId || 0, // a title may hold a slash: only a file's name is cut
      hash: String(r.hash || '').toLowerCase().replace(/[^0-9a-f]/g, '').replace(/^e3b0c442.*/, '') }; // that one is an empty file's
    if (!r.name && !r.versionId && !r.hash) return;
    const same = out.find(x => (r.versionId && x.versionId === r.versionId) || (r.hash && x.hash === r.hash) || (r.name && x.kind === r.kind && stem(x.name) === stem(r.name)));
    if (!same) return void out.push(r);
    for (const k of ['name', 'weight', 'versionId', 'hash']) if ((same[k] === undefined || same[k] === '' || same[k] === 0) && r[k] !== undefined && r[k] !== '') same[k] = r[k];
  };
  if (!m || typeof m !== 'object') return out;
  for (const c of list(m.civitaiResources)) add({ kind: KIND(c.type), weight: c.weight, versionId: c.modelVersionId });
  for (const r of list(m.resources)) add({ kind: KIND(r.type), name: r.name, weight: r.weight, hash: r.hash });
  for (const r of list(m.additionalResources)) add({ kind: KIND(r.type), name: r.name, weight: r.strength });
  for (const [k, h] of pairs(m.hashes)) {
    if (k === 'model') add({ kind: 'ckpt', name: m.Model, hash: h });
    else if (k === 'vae') add({ kind: 'other', name: m.VAE, hash: h });
    else if (/^lora:/i.test(k)) add({ kind: 'lora', name: k.slice(5), hash: h });
  }
  for (const k of Object.keys(m)) { const n = /^(lora_\d+) model name$/i.exec(k)?.[1]; if (n) add({ kind: 'lora', name: m[k], weight: m[`${n} Strength model`], hash: m[`${n} Model hash`] }); }
  for (const [name, weight] of pairs(m['Lora weights'])) add({ kind: 'lora', name, weight });
  if (m['Model hash']) add({ kind: 'ckpt', name: m.Model, hash: m['Model hash'] });
  return out;
}
// The prompt with each installed LoRA under the name Forge knows it by: a <lora:X:w> whose X is the resource's name (or one of its
// CivitAI file names) gets the installed name; an installed LoRA with no tag gets <lora:name:weight> at the end (CivitAI's own
// generator lists LoRAs only as resources). list: [{ name, files, installedName, weight }].
// guessed: takes the ones added whose strength nobody says (1). hires: the picture's hires prompt; a LoRA with its tag there isn't added here.
export function fixLoraNames(prompt, list, guessed, hires) {
  let p = String(prompt || ''); const there = promptLoras(hires || '').map(l => stem(l.name));
  for (const r of list || []) {
    if (!r?.installedName) continue;
    const names = [r.name, r.installedName, ...(r.files || [])].filter(Boolean).map(stem);
    let hit = false;
    p = p.replace(/<lora:([^:>]+)((?::[^>]*)?)>/gi, (all, n, rest) => names.includes(stem(n)) ? (hit = true, `<lora:${r.installedName}${rest}>`) : all);
    if (hit || names.some(n => there.includes(n))) continue;
    p = p.replace(/[\s,]+$/, ''); p += `${p ? ', ' : ''}<lora:${r.installedName}:${r.weight ?? 1}>`;
    if (r.weight === undefined) guessed?.push(r.installedName);
  }
  return p;
}

if (globalThis.document) setup();

function setup() {
  const FAV_BASES = ['Illustrious', 'NoobAI', 'Pony', 'SDXL 1.0', 'Anima', 'Krea 2', 'Flux.2 Klein 9B', 'Flux.2 Klein 4B', 'Flux.2 D', 'Flux.1 D', 'ZImageTurbo', 'Qwen',
    'Wan Video 2.2 T2V-A14B', 'Wan Video 2.2 I2V-A14B', 'Wan Video 14B t2v', 'SD 1.5'];
  const TYPE_LABEL = { Checkpoint: 'Checkpoint', LORA: 'LoRA', LoCon: 'LoCon', DoRA: 'DoRA', TextualInversion: 'Embedding', VAE: 'VAE', Controlnet: 'ControlNet', Upscaler: 'Upscaler', Wildcards: 'Wildcards' };
  let f = { kind: 'models', query: '', type: '', bases: [], sort: 'Highest Rated', picSort: 'Most Reactions', period: 'AllTime', mature: false, avail: '', ckpt: '', lic: '' };
  try { f = { ...f, ...JSON.parse(store.get('civitai') || '{}') }; } catch {}
  if (!Array.isArray(f.bases)) f.bases = []; if (f.base) { f.bases = [f.base]; delete f.base; } // one base model, from before several could be selected
  let items = [], next = null, loading = false, seq = 0, started = false, open = null, ver = 0, pic = 0, allBases = [];
  // The Pictures feed: the loaded pictures, the next page, the open one and what CivitAI said about what it used (after "Find these").
  // ponytail: the Pictures feed does not come back after a reload; add it to the session snapshot (below) if wanted
  let pics = [], picNext = null, pOpen = null, pRes = null;
  const isPics = () => f.kind === 'pictures', more = () => isPics() ? picNext : next;
  // The loaded models and the open one (its version and picture) are kept for this browser tab (sessionStorage), so a reload comes back to the same place.
  const SNAP = 'cvSnap', key = () => JSON.stringify([f.kind, f.query, f.type, f.sort, f.period, f.mature, f.bases, f.avail, f.ckpt, f.lic]);
  const snap = () => { if (isPics()) return; try { sessionStorage.setItem(SNAP, JSON.stringify({ key: key(), items, next, open: open?.id ?? null, ver, pic })); } catch {} }; // too big for the browser: no snapshot, no harm
  const revealed = new Set(); // mature pictures clicked open (by url)
  const fmtN = n => n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'k' : String(n);
  const fmtSize = kb => kb >= 1048576 ? (kb / 1048576).toFixed(2) + ' GB' : kb >= 1024 ? (kb / 1024).toFixed(1) + ' MB' : Math.round(kb) + ' KB';
  const thumb = (u, w = 450) => u.replace(/\/original=true\//, `/width=${w}/`);
  const mature = img => (+img?.nsfwLevel || 0) > 2;
  const blurOn = () => D.settings.civitaiBlur !== false; // Settings: on unless turned off
  const hidden = img => mature(img) && blurOn() && !revealed.has(img.url);
  let blurWas = blurOn();
  const syncBlur = () => { const b = blurOn(); if (b && !blurWas) revealed.clear(); blurWas = b; }; // switching blur back on hides every picture clicked open

  // ---------- filters ----------
  const fill = () => {
    $('#cvQuery').value = f.query; $('#cvType').value = f.type; $('#cvSort').value = f.sort; $('#cvPeriod').value = f.period;
    $('#cvAvail').value = f.avail; $('#cvCkpt').value = f.ckpt; $('#cvLic').value = f.lic; $('#cvPicSort').value = f.picSort;
    $$('.cvmodelonly').forEach(x => { x.hidden = isPics(); }); $('#cvPicSort').hidden = !isPics(); $('#cvCkpt').hidden = isPics() || f.type !== 'Checkpoint';
    $$('#cvKind button').forEach(b => { b.classList.toggle('on', b.dataset.v === f.kind); b.setAttribute('aria-pressed', b.dataset.v === f.kind); });
    $$('#cvNsfw button').forEach(b => b.classList.toggle('on', (b.dataset.v === 'all') === f.mature));
    $('#cvBlurRow').hidden = !f.mature; $('#cvBlur').checked = blurOn();
    $('#cvNsfw').title = f.mature && !blurOn() ? 'NSFW: mature pictures are shown as they are' : 'SFW: no mature pictures. NSFW: everything, blurred until you click';
    baseSummary();
  };
  // Base models: select several (CivitAI takes baseModels more than once); the selected ones show as chips. None selected = any.
  async function bases() {
    try { allBases = (await api('/studio/civitai/enums')).BaseModel || []; } catch {}
    drawBases();
  }
  function drawBases() {
    const fav = FAV_BASES.filter(b => !allBases.length || allBases.includes(b)), rest = allBases.filter(b => !fav.includes(b));
    const box = b => `<label><input type="checkbox" value="${esc(b)}"${f.bases.includes(b) ? ' checked' : ''}> ${esc(b)}</label>`;
    $('#cvBaseList').innerHTML = `<h3>Yours and popular</h3>${fav.map(box).join('')}` + (rest.length ? `<h3>All</h3>${rest.map(box).join('')}` : '');
    baseSummary();
  }
  function baseSummary() { // the button and the chips (checking a box doesn't redraw the list, so it keeps its scroll place)
    $$('#cvBaseList input').forEach(x => x.checked = f.bases.includes(x.value));
    $('#cvBaseBtn span').textContent = !f.bases.length ? 'Any base model' : f.bases.length === 1 ? f.bases[0] : `${f.bases.length} base models`;
    $('#cvBaseChips').innerHTML = f.bases.map(b => `<button class="chip" data-unbase="${esc(b)}" title="Remove this base model">${esc(b)} ${icon('x')}</button>`).join('');
    $('#cvBaseAny').disabled = !f.bases.length;
  }
  const changed = () => { store.set('civitai', JSON.stringify(f)); load(true); };
  let typing; $('#cvQuery').oninput = e => { clearTimeout(typing); typing = setTimeout(() => { f.query = e.target.value.trim(); changed(); }, 450); };
  $('#cvQuery').onkeydown = e => { if (e.key === 'Enter') { clearTimeout(typing); f.query = e.target.value.trim(); changed(); } };
  $('#cvKind').onclick = e => { const b = e.target.closest('button'); if (!b || b.dataset.v === f.kind) return; f.kind = b.dataset.v; fill(); changed(); };
  for (const [id, k] of [['#cvPicSort', 'picSort'], ['#cvType', 'type'], ['#cvSort', 'sort'], ['#cvPeriod', 'period'], ['#cvAvail', 'avail'], ['#cvCkpt', 'ckpt'], ['#cvLic', 'lic']]) $(id).onchange = e => { f[k] = e.target.value; if (k === 'type') fill(); changed(); };
  let baseWait; // checking several in a row: one search once you stop
  $('#cvBaseList').onchange = e => {
    const b = e.target.value; f.bases = e.target.checked ? [...new Set([...f.bases, b])] : f.bases.filter(x => x !== b);
    baseSummary(); clearTimeout(baseWait); baseWait = setTimeout(() => { baseWait = 0; changed(); }, 600);
  };
  $('#cvBasePop').addEventListener('toggle', e => { if (e.newState === 'closed' && baseWait) { clearTimeout(baseWait); baseWait = 0; changed(); } });
  $('#cvBaseAny').onclick = () => { f.bases = []; baseSummary(); clearTimeout(baseWait); baseWait = 0; changed(); };
  $('#cvBaseChips').onclick = e => { const b = e.target.closest('[data-unbase]'); if (!b) return; f.bases = f.bases.filter(x => x !== b.dataset.unbase); baseSummary(); changed(); };
  $('#cvNsfw').onclick = e => { const b = e.target.closest('button'); if (!b) return; f.mature = b.dataset.v === 'all'; fill(); changed(); };
  $('#cvBlur').onchange = async e => { // saved in Settings right away, like the auto-save switch
    D.settings.civitaiBlur = e.target.checked; syncBlur(); fill(); if (items.length || pics.length) draw(); if ($('#cvDlg').open && open) drawModel(); if ($('#cvpDlg').open) drawPicPanel();
    try { await persist('settings'); } catch (err) { toast('Could not save that: ' + err.message, 'bad'); }
  };

  // ---------- the grid ----------
  // The server marks the kept models again (what is on disk now); the flags change in place, so the open one stays open.
  const refreshHave = () => api('/studio/civitai/have', { method: 'POST', body: items }).then(r => {
    for (const m of r) { const it = items.find(x => x.id === m.id); if (!it) continue; it.installed = m.installed; it.versions.forEach((v, i) => v.files.forEach((fl, j) => { fl.installed = !!m.versions[i]?.files[j]?.installed; })); }
    draw(); if (open) drawModel(); snap();
  }).catch(() => {});
  async function load(reset) {
    if (isPics()) return loadPics(reset);
    if (loading && !reset) return;
    const my = ++seq; loading = true;
    if (reset) { items = []; next = null; $('#cvGrid').innerHTML = skeleton(); }
    $('#cvMore').hidden = true; $('#cvStatus').textContent = reset ? '' : 'Loading…';
    const q = new URLSearchParams({ sort: f.sort, period: f.period, mature: f.mature ? '1' : '0' });
    if (f.query) q.set('query', f.query); if (f.type) q.set('types', f.type); if (!reset && next) q.set('cursor', next);
    for (const b of f.bases) q.append('baseModels', b); // server.mjs passes each one on to CivitAI
    if (f.avail) q.set('avail', f.avail); if (f.lic) q.set('lic', f.lic); if (f.ckpt && f.type === 'Checkpoint') q.set('checkpointType', f.ckpt);
    try {
      const r = await api('/studio/civitai/models?' + q);
      if (my !== seq) return; // a newer search started meanwhile
      const seen = new Set(items.map(m => m.id));
      items.push(...r.items.filter(m => !seen.has(m.id))); next = r.next;
      draw(); $('#cvStatus').textContent = ''; snap();
    } catch (e) {
      if (my !== seq) return;
      if (reset) $('#cvGrid').innerHTML = `<div class="empty">${icon('search')}<b>CivitAI didn't answer</b><span>${esc(e.message)}</span></div>`;
      $('#cvStatus').textContent = reset ? '' : 'Could not load more: ' + e.message;
    } finally { if (my === seq) { loading = false; $('#cvMore').hidden = !next || !items.length; } }
  }
  const skeleton = () => Array(12).fill('<div class="cvcard skel"><div class="cvthumb"></div><div class="cvbody"><i></i><i></i></div></div>').join('');
  const preview = m => m.versions.flatMap(v => v.images)[0] || null; // a newer version may have no SFW picture yet
  function media(img, cls = '') {
    if (!img) return `<span class="cvnone">${icon('image')}No preview</span>`;
    const blur = hidden(img) ? ' blur' : '';
    return img.type === 'video'
      ? `<video class="${cls}${blur}" muted loop playsinline preload="none" data-src="${esc(img.url)}"></video><span class="cvplay" aria-hidden="true">▶</span>`
      : `<img class="${cls}${blur}" loading="lazy" src="${esc(thumb(img.url))}" alt="">`;
  }
  function draw() {
    if (isPics()) return drawPics();
    if (!items.length) { $('#cvGrid').innerHTML = `<div class="empty">${icon('search')}<b>Nothing found</b><span>Try other words, or another type or base model.</span></div>`; return; }
    $('#cvGrid').innerHTML = items.map((m, i) => { const v = m.versions[0] || {}, img = preview(m), bs = baseList(m); return (
      `<article class="cvcard${m.installed ? ' have' : ''}" data-i="${i}">` +
      `<button class="cvthumb" data-open="${i}" aria-label="${esc(m.name)}">${media(img)}${img && hidden(img) ? `<span class="cvmature">Mature · click to show</span>` : ''}` +
      `<span class="cvbadges"><span class="tag">${esc(TYPE_LABEL[m.type] || m.type)}</span>${bs.length > 1 ? `<span class="tag" title="One file for each: ${esc(bs.join(', '))}">${bs.length} base models</span>` : v.baseModel ? `<span class="tag">${esc(v.baseModel)}</span>` : ''}${v.paid ? `<span class="tag pay">${v.paid === 'paid' ? 'Paid' : 'Early access'}</span>` : ''}</span>` +
      (m.installed ? `<span class="cvhave">${icon('check')}Installed</span>` : '') + '</button>' +
      `<div class="cvbody"><b title="${esc(m.name)}">${esc(m.name)}</b><span class="hint">${m.creator ? 'by ' + esc(m.creator) : ''}</span>` +
      `<span class="cvstats hint"><span title="Downloads">${icon('save')}${fmtN(m.stats.downloads)}</span><span title="Likes">${icon('heart')}${fmtN(m.stats.likes)}</span></span></div></article>`); }).join('');
    watchVideos($('#cvGrid'));
  }
  // videos load only when on screen, and play while hovered
  const vio = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting && !e.target.src) { e.target.preload = 'metadata'; e.target.src = e.target.dataset.src + '#t=0.1'; vio.unobserve(e.target); } }), { rootMargin: '200px' });
  const watchVideos = box => box.querySelectorAll('video[data-src]').forEach(v => vio.observe(v));
  for (const box of ['#cvGrid', '#cvdBody']) {
    $(box).addEventListener('pointerover', e => { const v = e.target.closest('.cvthumb, .cvstage')?.querySelector('video'); if (v && !v.classList.contains('blur')) { if (!v.src) v.src = v.dataset.src; v.play().catch(() => {}); } });
    $(box).addEventListener('pointerout', e => { const t = e.target.closest('.cvthumb, .cvstage'); if (t && !t.contains(e.relatedTarget)) t.querySelector('video')?.pause(); });
  }
  $('#cvGrid').addEventListener('error', e => { if (e.target.tagName === 'IMG') e.target.replaceWith(Object.assign(document.createElement('span'), { className: 'cvnone', textContent: 'No preview' })); }, true);
  $('#cvGrid').onclick = e => {
    const ps = e.target.closest('[data-psend]'); if (ps) { const p = pics[+ps.dataset.psend]; return sendMenu(ps, forSend(p, p.meta)); }
    const pb = e.target.closest('[data-popen]');
    if (pb) { const p = pics[+pb.dataset.popen]; if (hidden(p)) { revealed.add(p.url); return drawPics(); } return openPic(p); } // first click shows a mature picture
    const b = e.target.closest('[data-open]'); if (!b) return;
    const m = items[+b.dataset.open], img = preview(m);
    if (img && hidden(img)) { revealed.add(img.url); return draw(); } // first click shows a mature picture
    openModel(m);
  };
  $('#cvMore').onclick = () => load(false);
  new IntersectionObserver(es => { if (es[0].isIntersecting && more() && !loading && $('#civitai').classList.contains('on')) load(false); }, { rootMargin: '400px' }).observe($('#cvMore'));

  // ---------- details drawer ----------
  function openModel(m) {
    open = m; ver = 0; pic = 0;
    $('#cvdName').textContent = m.name; $('#cvdBy').textContent = [TYPE_LABEL[m.type] || m.type, m.creator && 'by ' + m.creator].filter(Boolean).join(' · ');
    $('#cvdLink').href = `https://civitai.com/models/${m.id}`;
    drawModel(); $('#cvDlg').showModal(); $('#cvdBody').scrollTop = 0;
  }
  $('#cvDlg').addEventListener('close', () => { open = null; snap(); });
  // The big picture (1024 wide) takes a moment: the small copy the strip or card already loaded shows underneath until then.
  function stageHtml(v) {
    const imgs = v.images, img = imgs[pic];
    const low = img && img.type !== 'video' && !hidden(img) ? ` style="background: url(&quot;${esc(thumb(img.url, 450))}&quot;) center / contain no-repeat"` : '';
    return `<div class="cvstage"${low}>${img ? (img.type === 'video' ? `<video class="${hidden(img) ? 'blur' : ''}" muted loop playsinline autoplay src="${esc(img.url)}"></video>`
        : `<img class="${hidden(img) ? 'blur' : ''}" src="${esc(thumb(img.url, 1024))}" alt="">`) + (hidden(img) ? '<span class="cvmature">Mature · click to show</span>' : '') : `<span class="cvnone">${icon('image')}No preview</span>`}` +
      (imgs.length > 1 ? `<button class="lbnav prev" data-pic="-1" aria-label="Previous picture">${icon('left')}</button><button class="lbnav next" data-pic="1" aria-label="Next picture">${icon('right')}</button><span class="lbcount">${pic + 1} / ${imgs.length}</span>` : '') +
      (img && img.type !== 'video' ? sendBtn('data-msend', 'mini cvsend') : '') + '</div>';
  }
  const ahead = new Set(); // pictures asked for before they are needed (by url)
  function preload(v) { // the next and the previous picture, so clicking on is instant
    const n = v.images.length; if (n < 2) return;
    for (const d of [1, -1]) { const x = v.images[(pic + d + n) % n]; if (x.type === 'video' || hidden(x) || ahead.has(x.url)) continue; ahead.add(x.url); new Image().src = thumb(x.url, 1024); }
  }
  // The strip scrolls to the picked thumbnail, and nothing else moves (scrollIntoView would drag the whole panel sideways too)
  function stripTo(strip, t) {
    if (!strip || !t) return;
    const a = t.offsetLeft - strip.offsetLeft, b = a + t.offsetWidth;
    if (a < strip.scrollLeft) strip.scrollLeft = a - 8; else if (b > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = b - strip.clientWidth + 8;
  }
  const baseList = m => [...new Set(m.versions.map(x => x.baseModel).filter(Boolean))]; // the base models a page has versions for
  function drawPic() { // another picture of the same version: only the stage and the strip change, the rest of the panel stays put
    const v = open.versions[ver], body = $('#cvdBody'), stage = body.querySelector('.cvstage'); if (!stage) return drawModel();
    stage.outerHTML = stageHtml(v); window.Zoom?.attach(body.querySelector('.cvstage'));
    body.querySelectorAll('.cvstrip .thumb').forEach((b, i) => b.classList.toggle('on', i === pic)); stripTo(body.querySelector('.cvstrip'), body.querySelector('.cvstrip .thumb.on'));
    preload(v); snap();
  }
  const wordsOf = v => v.said ? v.said.words : v.trainedWords.flatMap(w => w.split(',')).map(w => w.trim()).filter(Boolean); // said: what the description says, sent when the creator's list is empty
  function drawModel() {
    const m = open, v = m.versions[ver], imgs = v.images, img = imgs[pic], body = $('#cvdBody');
    const to = [...new Set(v.files.map(fl => fl.folder || m.folder).filter(Boolean))]; // a VAE has a folder of its own (an older server names only the model's)
    const words = wordsOf(v);
    body.innerHTML =
      stageHtml(v) +
      (imgs.length > 1 ? `<div class="strip cvstrip">${imgs.map((x, i) => `<button class="thumb${i === pic ? ' on' : ''}" data-goto="${i}" aria-label="Picture ${i + 1}">${x.type === 'video' ? `<span class="cvnone">▶</span>` : `<img loading="lazy" class="${hidden(x) ? 'blur' : ''}" src="${esc(thumb(x.url, 160))}" alt="">`}</button>`).join('')}</div>` : '') +
      `<div class="cvmeta"><span class="tag">${esc(v.baseModel || '?')}</span>${v.paid ? `<span class="tag pay" title="${esc(payNote(v))}">${v.paid === 'paid' ? 'Paid' : 'Early access'}</span>` : ''}<span class="hint">${icon('save')}${fmtN(m.stats.downloads)} downloads · ${icon('heart')}${fmtN(m.stats.likes)}${v.publishedAt ? ' · published ' + day(v.publishedAt) : ''}</span>${m.tags.slice(0, 8).map(t => `<span class="chip">${esc(t)}</span>`).join('')}</div>` +
      (m.license ? `<p class="hint cvlic" title="What the maker allows, as set on CivitAI">License: ${licenseWords(m.license)}</p>` : '') +
      (m.versions.length > 1 ? `<span class="lbl">Version</span><select id="cvdVer">${m.versions.map((x, i) => `<option value="${i}"${i === ver ? ' selected' : ''}>${esc(x.name)} · ${esc(x.baseModel)}${x.publishedAt ? ' · ' + day(x.publishedAt) : ''}${x.files.some(f => f.installed) ? ' · installed' : ''}${x.paid === 'paid' ? ' · paid' : x.paid ? ' · early access' : ''}</option>`).join('')}</select>` +
        (baseList(m).length > 1 ? `<p class="hint">This page has one file per base model (${esc(baseList(m).join(', '))}). Pick the version for the kind of model you use: a file made for one kind does not work with another.</p>` : '') : '') +
      (words.length ? `<div class="fieldhead"><span>Trigger words</span>${v.said ? '<span class="hint">read from the description</span>' : ''}<button class="mini" id="cvdAddWords">+ Add to prompt</button><button class="mini" id="cvdCopyWords">${icon('copy')}Copy</button></div><div class="chips">${words.map(w => `<button class="chip" data-word="${esc(w)}" title="Copy">${esc(w)}</button>`).join('')}</div>` : v.said?.none ? '<div class="fieldhead"><span>Trigger words</span><span class="hint">The creator says it needs none</span></div>' : '') +
      `<div class="fieldhead"><span>Files</span><span class="hint">${to.length ? `go to Forge's ${esc(to.join(' and '))} folder${to.length > 1 ? 's' : ''}` : ''}</span></div>` +
      `<div class="cvfiles">${v.files.map(fl => fileRow(m, v, fl)).join('') || '<p class="hint">No downloadable model file in this version.</p>'}</div>` +
      `<div id="cvdEx"></div>` +
      (v.description ? `<div class="fieldhead"><span>About this version</span></div><div class="cvdesc" id="cvdVerDesc"></div>` : '') +
      (m.description ? `<div class="fieldhead"><span>Description</span></div><div class="cvdesc" id="cvdDesc"></div>` : '');
    if (v.description) $('#cvdVerDesc').append(safeHtml(v.description));
    if (m.description) $('#cvdDesc').append(safeHtml(m.description));
    window.Zoom?.attach(body.querySelector('.cvstage'));
    preload(v); example(v); if (open) snap();
  }
  const day = d => new Date(d).toLocaleDateString(undefined, { dateStyle: 'medium' });
  const licenseWords = l => [l.credit ? 'credit the maker' : 'no credit needed', l.merge ? 'merges allowed' : 'no merges', l.merge && l.sameLicense ? 'merges keep this license' : '',
    l.images ? 'selling pictures OK' : 'no selling pictures', l.sell ? 'selling or renting the model OK' : 'no selling the model'].filter(Boolean).join(' · ');
  // What a version costs on CivitAI, in words (empty when it is free)
  const payNote = v => v.paid === 'paid' ? 'Paid: needs Buzz on CivitAI. Buy it there first, with the account whose API key is in Settings'
    : v.paid ? `Early access: free on CivitAI from ${v.paidUntil ? new Date(v.paidUntil).toLocaleDateString(undefined, { dateStyle: 'medium' }) : 'later'}. Until then it needs Buzz there` : '';
  function fileRow(m, v, fl) {
    const what = [fl.format, fl.fp, fl.size, fl.type !== 'Model' && fl.type].filter(Boolean).join(' · ');
    const why = !m.folder && fl.type !== 'VAE' ? `Studio can't put a ${TYPE_LABEL[m.type] || m.type} into Forge` : fl.scan ? 'CivitAI flagged this file' : '';
    const job = jobs.find(j => j.name === fl.name && ['waiting', 'downloading'].includes(j.state));
    return `<div class="cvfile"><span><b>${esc(fl.name)}</b><span class="hint">${esc(what)}${what ? ' · ' : ''}${fmtSize(fl.sizeKB)}${fl.primary ? ' · main file' : ''}</span>${v.paid && !fl.installed ? `<span class="hint pay">${esc(payNote(v))}</span>` : ''}</span>` +
      (fl.installed ? `<span class="ok">${icon('check')}Installed</span>` : job ? `<span class="hint">${job.state === 'waiting' ? 'Waiting…' : 'Downloading…'}</span>`
        : why ? `<span class="hint">${esc(why)}</span>` : `<button class="primary sm" data-dl="${fl.id}">${icon('save')}Download</button><button class="ghost sm" data-saveas="${fl.id}" title="Download it under a name you pick">Save as…</button>`) + '</div>';
  }
  const metas = new Map(); // a model's pictures: url → the settings CivitAI has for it, false when it has none
  // Send for the picture on show. The version's answer brings the settings of its first ten pictures; another one's are asked for by its number.
  async function sendShown(btn, img) {
    if (!metas.has(img.url) && img.id) {
      if (btn.ariaBusy) return; btn.ariaBusy = 'true'; // a double-click
      const slow = setTimeout(() => toast('Asking CivitAI for its settings…'), 900), wait = new Promise(ok => setTimeout(ok, 5000)); // too slow: the picture itself can go
      const r = await Promise.race([api(`/studio/civitai/images?imageId=${img.id}&mature=1`).catch(() => null), wait]); // mature: it is on show already
      if (r) metas.set(img.url, r.items[0]?.meta || false); else toast('CivitAI did not say this picture’s settings, so only the picture can be sent now. Try again in a moment.', 'bad');
      clearTimeout(slow); btn.ariaBusy = null;
    }
    if (btn.getClientRects().length) sendMenu(btn, forSend(img, metas.get(img.url))); // still on this picture
  }
  // example settings from the version's first picture that has them
  async function example(v) {
    const box = $('#cvdEx'), my = v;
    try {
      const r = await api(`/studio/civitai/version/${v.id}?mature=${f.mature ? 1 : 0}`);
      for (const i of r.images) if (i.meta) metas.set(i.url, i.meta);
      if (open?.versions[ver] !== my) return;
      const meta = r.images.find(i => i.meta?.prompt || i.meta?.steps)?.meta; if (!meta) return;
      const rows = [['Sampler', meta.sampler], ['Steps', meta.steps], ['CFG', meta.cfgScale], ['Clip skip', meta.clipSkip], ['Size', meta.Size], ['Seed', meta.seed]].filter(x => x[1] !== undefined && x[1] !== '');
      box.innerHTML = `<div class="fieldhead"><span>Example settings</span><span class="hint">from one of its pictures</span>${meta.prompt ? '<button class="mini" id="cvdUsePrompt">Use this prompt</button>' : ''}</div>` +
        `<dl class="pigrid">${rows.map(([k, x]) => `<div><dt>${k}</dt><dd>${esc(x)}</dd></div>`).join('')}</dl>` + (meta.prompt ? `<p class="block cvprompt">${esc(meta.prompt)}</p>` : '');
      box._meta = meta;
    } catch {}
  }
  $('#cvdBody').addEventListener('change', e => { if (e.target.id === 'cvdVer') { ver = +e.target.value; pic = 0; drawModel(); } });
  $('#cvdBody').addEventListener('click', e => {
    const t = e.target, v = open.versions[ver];
    const step = t.closest('[data-pic]'), go = t.closest('[data-goto]');
    if (step || go) { pic = go ? +go.dataset.goto : (pic + +step.dataset.pic + v.images.length) % v.images.length; return drawPic(); }
    const ms = t.closest('[data-msend]'); if (ms) return sendShown(ms, v.images[pic]);
    if (t.closest('.cvstage') && !t.closest('button') && v.images[pic] && hidden(v.images[pic])) { revealed.add(v.images[pic].url); return drawPic(); }
    const w = t.closest('[data-word]'); if (w) return copy(w.dataset.word, 'Trigger word');
    const words = wordsOf(v).join(', ');
    if (t.closest('#cvdCopyWords')) return copy(words, 'Trigger words');
    if (t.closest('#cvdAddWords')) { const p = $('#prompt'); p.selectionStart = p.selectionEnd = p.value.length; insertAt(p, (p.value.trim() && !/[,\s]$/.test(p.value) ? ', ' : '') + words); return landed('#prompt', 'Trigger words added to the prompt'); } // the model stays open: a green toast
    if (t.closest('#cvdUsePrompt')) { const m = $('#cvdEx')._meta; window.Undo?.mark('Used a CivitAI example prompt'); writeForm({ prompt: m.prompt, ...(m.negativePrompt !== undefined && { negative: m.negativePrompt }) }); $('#cvDlg').close(); show('create'); return landed('#prompt', 'Prompt loaded'); }
    const dl = t.closest('[data-dl]'); if (dl) download(open, v, v.files.find(x => x.id === +dl.dataset.dl), dl);
    const sa = t.closest('[data-saveas]'); if (sa) { const fl = v.files.find(x => x.id === +sa.dataset.saveas); askName(open, v, fl, `Save ${fl.name} in Forge as: (the ending stays as it is)`).then(n => { if (n) download(open, v, fl, sa, n); }); }
  });
  addEventListener('keydown', e => { if ($('#cvDlg').open && open && /^Arrow(Left|Right)$/.test(e.key) && !e.target.closest('input, select, textarea')) { e.preventDefault(); const n = open.versions[ver].images.length; if (n > 1) { pic = (pic + (e.key === 'ArrowLeft' ? -1 : 1) + n) % n; drawPic(); } } });

  // ---------- downloads ----------
  let jobs = [], polling = null, announced = new Set();
  // A name to suggest when the file's own name won't do (many are just "Checkpoint.safetensors"): the model's name, the version's when there are several
  const suggestName = (m, v, fl) => `${m.name}${m.versions.length > 1 ? ' ' + v.name : ''}`.replace(/[<>:"|?*\\/]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) + (fl.name.match(/\.[^.]+$/)?.[0] || '');
  async function askName(m, v, fl, message) {
    const n = await ask(message, { title: 'Save as', input: true, value: suggestName(m, v, fl), ok: 'Download', max: 150 });
    return n && n.trim() ? n.trim() : null;
  }
  async function download(m, v, fl, btn, saveAs = '') {
    if (!saveAs && fl.sizeKB > 1048576 && !await ask(`${fl.name} is ${fmtSize(fl.sizeKB)}. Download it into Forge's ${fl.folder || m.folder || 'VAE'} folder?`, { title: 'Big download', ok: 'Download' })) return;
    btn.disabled = true;
    try { await api('/studio/civitai/download', { method: 'POST', body: { versionId: v.id, fileId: fl.id, mature: f.mature, saveAs } }); toast(`Downloading ${saveAs || fl.name}`); trayHidden = false; tray(false); poll(); }
    catch (e) {
      btn.disabled = false;
      if (e.status === 409) { const n = await askName(m, v, fl, `${e.message}. Save this one under another name? The ending stays as it is.`); if (n) return download(m, v, fl, btn, n); return; }
      toast(e.message, 'bad');
    }
  }
  let trayHidden = false, trayFolded = false; // folded: one line with the total, Expand opens it again
  $('#cvTrayHide').onclick = () => { trayHidden = true; tray(false); };
  $('#cvTrayFold').onclick = () => { trayFolded = !trayFolded; drawTray(); };
  const running = j => ['waiting', 'downloading'].includes(j.state);
  $('#cvTrayClear').onclick = async () => { // finished rows only: a running download is never canceled from here
    await Promise.all(jobs.filter(j => !running(j)).map(j => api('/studio/civitai/cancel', { method: 'POST', body: { id: j.id } }).catch(() => {})));
    poll();
  };
  function tray(show) { // re-opened so it sits above an open dialog
    const t = $('#cvTray'), on = t.matches(':popover-open');
    try { if (on && (!show || $('dialog[open]'))) t.hidePopover(); if (show && (!on || $('dialog[open]'))) t.showPopover(); } catch {}
  }
  async function poll() {
    clearTimeout(polling);
    try { jobs = await api('/studio/civitai/downloads'); } catch { polling = setTimeout(poll, 3000); return; }
    for (const j of jobs) if (!announced.has(j.id) && ['done', 'failed'].includes(j.state)) {
      announced.add(j.id);
      if (j.state === 'done') { toast(`Installed ✓ ${j.name}`); markInstalled(j.name); loadLists(true).catch(() => {}); }
      else toast(`${j.name}: ${j.error}`, 'bad');
    }
    drawTray();
    if (jobs.some(j => ['waiting', 'downloading'].includes(j.state))) polling = setTimeout(poll, 1000);
  }
  function markInstalled(name) {
    for (const m of items) for (const v of m.versions) for (const fl of v.files) if (fl.name === name) { fl.installed = true; m.installed = true; }
    if ($('#civitai').classList.contains('on')) draw();
    if ($('#cvDlg').open && open) drawModel();
    if ($('#cvpDlg').open && pRes) findRes(); // the open picture's "What it used": marked again
  }
  function drawTray() {
    const want = !trayHidden && jobs.length > 0; if (want !== $('#cvTray').matches(':popover-open')) tray(want);
    const act = jobs.filter(running), got = act.reduce((s, j) => s + (j.got || 0), 0), all = act.reduce((s, j) => s + (j.total || 0), 0);
    $('#cvTray').classList.toggle('folded', trayFolded);
    $('#cvTrayFold').textContent = trayFolded ? 'Expand' : 'Collapse'; $('#cvTrayFold').setAttribute('aria-expanded', !trayFolded);
    $('#cvTrayClear').hidden = !jobs.some(j => !running(j));
    $('#cvTrayTitle').textContent = !trayFolded ? 'Downloads' : act.length ? `Downloads · ${act.length} running${all ? ` · ${Math.floor(got / all * 100)}%` : ''}` : `Downloads · ${jobs.length} finished`;
    $('#cvJobs').innerHTML = jobs.map(j => { const pct = j.total ? Math.min(100, j.got / j.total * 100) : 0, active = ['waiting', 'downloading'].includes(j.state); return (
      `<div class="cvjob ${j.state}"><div class="row between"><b title="${esc(j.name)}">${esc(j.name)}</b>${active ? `<button class="ghost sm danger" data-cancel="${j.id}" title="Stop this download and delete the part downloaded so far">Cancel</button>` : `<button class="icon ghost sm" data-cancel="${j.id}" title="Clear from the list" aria-label="Clear">${icon('x')}</button>`}</div>` +
      `<div class="cvbar"><i style="width:${j.state === 'done' ? 100 : pct.toFixed(1)}%"></i></div>` +
      `<span class="hint">${{ waiting: 'Waiting for a free slot…', downloading: `${fmtSize(j.got / 1024)}${j.total ? ` of ${fmtSize(j.total / 1024)}` : ''}${j.speed ? ` · ${fmtSize(j.speed / 1024)}/s` : ''}`,
        done: `Installed in ${esc(j.folder)}${j.note ? ' · ' + esc(j.note) : ''}`, failed: esc(j.error || 'Failed'), canceled: 'Stopped: nothing was kept. × clears it from the list' }[j.state]}</span></div>`); }).join('');
    if ($('#cvDlg').open && open) for (const b of $$('#cvdBody [data-dl], #cvdBody [data-saveas]')) b.disabled = jobs.some(j => j.name === open.versions[ver].files.find(x => x.id === +(b.dataset.dl || b.dataset.saveas))?.name && ['waiting', 'downloading'].includes(j.state));
  }
  $('#cvJobs').onclick = async e => { const b = e.target.closest('[data-cancel]'); if (!b) return; await api('/studio/civitai/cancel', { method: 'POST', body: { id: +b.dataset.cancel } }).catch(err => toast(err.message, 'bad')); poll(); };

  // ---------- Settings: the API key (the page only knows whether one is saved) ----------
  const keyState = () => { $('#sCivState').textContent = D.settings.civitaiKeySet ? 'A key is saved ✓' : 'No key saved. Most downloads work without one.'; $('#sCivClear').disabled = !D.settings.civitaiKeySet; };
  async function setKey(key) {
    try { const r = await api('/studio/civitai/key', { method: 'POST', body: { key } }); D.settings.civitaiKeySet = r.civitaiKeySet; $('#sCivKey').value = ''; keyState(); toast(key ? 'CivitAI key saved ✓' : 'CivitAI key removed'); }
    catch (e) { toast(e.message, 'bad'); }
  }
  $('#sCivSave').onclick = () => { const k = $('#sCivKey').value.trim(); if (!k) return toast('Paste your key first'); setKey(k); };
  $('#sCivClear').onclick = async () => { if (await ask('Remove the saved CivitAI API key?', { danger: true, ok: 'Remove' })) setKey(''); };

  // ---------- Settings: new versions of my models (civitai.mjs checkUpdates); the badges in Browse read lists.upd ----------
  let updTimer = 0;
  async function updates() {
    clearTimeout(updTimer);
    let s; try { s = await api('/studio/civitai/updates'); } catch { return; }
    lists.upd = s.items; const n = Object.keys(s.items).length;
    $('#sCivUpd').checked = !!D.settings.civitaiUpdates; $('#sCivUpd').disabled = incog; $('#sCivUpdCheck').disabled = !s.enabled || !!s.busy;
    $('#sCivUpdState').textContent = incog ? 'Off while incognito' : s.busy ? `Reading your model files: ${s.busy.done} of ${s.busy.total}…`
      : s.error ? 'CivitAI did not answer. Studio tries again tomorrow.' : !s.checked ? 'Never checked'
      : `Checked ${new Date(s.checked).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}: ${n ? `${plural(n, 'model')} ${n === 1 ? 'has' : 'have'} a new version` : 'everything is up to date'}`;
    if ($('#netDlg').open) renderNet();
    if (s.busy) updTimer = setTimeout(updates, 3000);
  }
  $('#sCivUpd').onchange = async e => {
    D.settings.civitaiUpdates = e.target.checked;
    try { if (await persist('settings')) updates(); } catch (err) { toast('Could not save: ' + err.message, 'bad'); }
  };
  $('#sCivUpdCheck').onclick = async () => {
    try { await api('/studio/civitai/updates', { method: 'POST', body: { op: 'check' } }); } catch (e) { return toast(e.message, 'bad'); }
    updates();
  };
  // A "New version" badge in Browse, or a picture's "Open": that model's details here, at that version when one is given
  async function openId(id, versionId) {
    show('civitai');
    try {
      const m = await api(`/studio/civitai/model/${id}?mature=${f.mature ? 1 : 0}`); openModel(m);
      const i = versionId ? m.versions.findIndex(v => v.id === +versionId) : -1; if (i > 0) { ver = i; drawModel(); }
    } catch (e) { toast(e.message, 'bad'); }
  }

  // ---------- Pictures: the feed, one picture's panel, its settings into Create ----------
  async function loadPics(reset) {
    if (loading && !reset) return;
    const my = ++seq; loading = true;
    if (reset) { pics = []; picNext = null; $('#cvGrid').innerHTML = skeleton(); }
    $('#cvMore').hidden = true; $('#cvStatus').textContent = reset ? '' : 'Loading…';
    const q = new URLSearchParams({ sort: f.picSort, period: f.period, mature: f.mature ? '1' : '0' }); if (!reset && picNext) q.set('cursor', picNext);
    try {
      const r = await api('/studio/civitai/images?' + q);
      if (my !== seq) return;
      const seen = new Set(pics.map(p => p.id)); pics.push(...r.items.filter(p => !seen.has(p.id))); picNext = r.next;
      drawPics(); $('#cvStatus').textContent = '';
    } catch (e) {
      if (my !== seq) return;
      if (reset) $('#cvGrid').innerHTML = `<div class="empty">${icon('search')}<b>CivitAI didn't answer</b><span>${esc(e.message)}</span></div>`;
      $('#cvStatus').textContent = reset ? '' : 'Could not load more: ' + e.message;
    } finally { if (my === seq) { loading = false; $('#cvMore').hidden = !picNext || !pics.length; } }
  }
  const hasMeta = p => !!(p.meta && (p.meta.prompt || p.meta.steps));
  function drawPics() {
    if (!pics.length) { $('#cvGrid').innerHTML = `<div class="empty">${icon('search')}<b>Nothing found</b><span>Try another sort or time span.</span></div>`; return; }
    $('#cvGrid').innerHTML = pics.map((p, i) => `<article class="cvcard cvpic" data-i="${i}"><button class="cvthumb" data-popen="${i}" aria-label="Picture by ${esc(p.user || 'someone')}">` +
      media({ ...p, type: 'image' }) + (hidden(p) ? '<span class="cvmature">Mature · click to show</span>' : '') + '</button>' +
      `<div class="cvbody"><span class="hint">${p.user ? 'by ' + esc(p.user) : ''}</span><span class="row between"><span class="cvstats hint"><span title="Reactions">${icon('heart')}${fmtN(p.likes)}</span>${hasMeta(p) ? '' : '<span title="Its maker did not share the settings">no settings</span>'}</span>${sendBtn(`data-psend="${i}"`)}</span></div></article>`).join('');
  }
  function openPic(p) {
    pOpen = p; pRes = null;
    $('#cvpName').textContent = p.user ? `Picture by ${p.user}` : 'Picture'; $('#cvpLink').href = `https://civitai.com/images/${p.id}`;
    drawPicPanel(); $('#cvpDlg').showModal(); $('#cvpBody').scrollTop = 0;
  }
  $('#cvpDlg').addEventListener('close', () => { pOpen = pRes = null; });
  const KIND_LABEL = { ckpt: 'checkpoint', lora: 'LoRA', other: 'other' };
  function drawPicPanel() {
    const p = pOpen; if (!p) return;
    const m = p.meta, res = picResources(m), body = $('#cvpBody');
    let html = `<div class="cvstage"><img class="${hidden(p) ? 'blur' : ''}" src="${esc(thumb(p.url, 1024))}" alt="">${hidden(p) ? '<span class="cvmature">Mature · click to show</span>' : ''}</div>`;
    if (!hasMeta(p)) html += `<div class="row dbactions">${sendBtn('data-pact="send"', 'primary sm')}</div><p class="note">This picture’s maker did not share its settings.</p>`;
    else {
      const { prompt, negative, params } = metaParts(m);
      html += `<div class="row dbactions"><button class="primary sm" data-pact="all">Use all settings</button><button class="ghost sm" data-pact="prompt">Use the prompt only</button>${sendBtn('data-pact="send"', 'ghost sm')}</div>` +
        `<div class="fieldhead"><span>Prompt</span></div><p class="block${prompt ? '' : ' none'}">${esc(prompt || 'None')}</p>` +
        `<div class="fieldhead"><span>Negative prompt</span></div><p class="block${negative ? '' : ' none'}">${esc(negative || 'None')}</p>` +
        (Object.keys(params).length ? `<dl class="pigrid">${Object.entries(params).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : '');
    }
    if (res.length) {
      const can = res.some(r => r.versionId || r.hash);
      html += `<div class="fieldhead"><span>What it used</span>${can ? `<button class="mini" data-pact="find"${pRes === 'busy' ? ' disabled' : ''}>${pRes === 'busy' ? 'Looking…' : 'Find these on CivitAI'}</button>` : ''}</div><ul class="cvused">` +
        res.map((r, i) => {
          const a = Array.isArray(pRes) ? pRes[i] : null, name = esc(r.name || a?.name || (r.versionId ? `Version ${r.versionId}` : r.hash)), kind = KIND_LABEL[r.kind];
          const state = !a ? (r.versionId || r.hash ? '' : '<span class="hint">no id or fingerprint: can’t be looked up</span>')
            : a.error ? `<span class="hint">${esc(a.error)}</span>` : a.none ? `<span class="hint">${name}: not found on CivitAI</span>`
            : a.installed ? `<span class="ok">${icon('check')}Installed ✓</span>` : `<span class="hint">Needs: ${esc(a.name)} (${kind}) · not installed</span><button class="ghost sm" data-popenm="${i}">Open</button>`;
          return `<li><b>${a && !a.none && !a.error ? esc(a.name) + (a.version ? ' · ' + esc(a.version) : '') : name}</b><span class="tag">${kind}</span>${r.weight !== undefined && r.kind === 'lora' ? `<span class="hint">${esc(r.weight)}</span>` : ''}${state}</li>`;
        }).join('') + '</ul>';
    }
    body.innerHTML = html; window.Zoom?.attach(body.querySelector('.cvstage'));
  }
  async function findRes() {
    const res = picResources(pOpen?.meta), ask = res.map(r => r.versionId ? { versionId: r.versionId } : r.hash ? { hash: r.hash } : null), my = pOpen;
    pRes = 'busy'; drawPicPanel();
    try {
      const out = (await api('/studio/civitai/resources', { method: 'POST', body: { items: ask.filter(Boolean) } })).items; let j = 0;
      if (pOpen !== my) return;
      pRes = ask.map(x => x ? out[j++] : null);
    } catch (e) { if (pOpen === my) { pRes = null; toast(e.message, 'bad'); } }
    if (pOpen === my) drawPicPanel();
  }
  // A picture's settings, with a tag for each LoRA it used that is on this PC: known by its name, or by what "Find these" said (found,
  // when it was asked). Many are only in CivitAI's lists, not in the prompt (prompt: the file's own, when it holds one). Read as they
  // are, no round trip through infotext. guessed: see fixLoraNames. null: its maker did not share them.
  function partsOf(m, found, prompt = m?.prompt) {
    const guessed = [], mine = picResources(m).map((r, i) => {
      const a = Array.isArray(found) && found[i] || {};
      return r.kind === 'lora' && { ...a, installedName: a.installedName || loraOf(r.name, lists.loras)?.name, name: r.name || a.name, weight: r.weight }; // not here: fixLoraNames leaves it out
    }).filter(Boolean), parts = metaParts({ ...m, prompt: fixLoraNames(prompt, mine, guessed, m?.['Hires prompt']) });
    return parts && { ...parts, guessed };
  }
  function usePic(only) { const parts = partsOf(pOpen.meta, pRes); $('#cvpDlg').close(); window.PngInfo.useAll(parts, only); }
  // A picture for the Send menu (send.js): the feed's, or one of a model's page
  function forSend(img, meta, found) {
    const parts = partsOf(meta, found);
    return { tint: 'civitai', url: img.url, still: true, words: metaParts(meta)?.prompt ? 'prompt' : '', all: !!parts && Object.keys(parts.params).length > 0,
      info: parts && { from: 'CivitAI', parts: prompt => partsOf(meta, found, prompt), text: metaToInfotext(meta), meta },
      write: (what, alone) => { window.PngInfo.useAll(parts, what !== 'all', { quiet: !alone }); return ', with its prompt'; } };
  }
  $('#cvpBody').addEventListener('click', e => {
    const t = e.target, p = pOpen; if (!p) return;
    if (t.closest('.cvstage') && hidden(p)) { revealed.add(p.url); drawPicPanel(); if (pics.length) drawPics(); return; }
    const a = t.closest('[data-pact]')?.dataset.pact;
    if (a === 'find') return findRes();
    if (a === 'all' || a === 'prompt') return usePic(a === 'prompt');
    if (a === 'send') return sendMenu(t.closest('[data-pact]'), forSend(p, p.meta, pRes));
    const o = t.closest('[data-popenm]'); if (o && Array.isArray(pRes)) { const r = pRes[+o.dataset.popenm]; if (r?.modelId) openId(r.modelId, r.versionId); }
  });

  fill();
  (window.COMMANDS ||= []).push({ name: 'CivitAI pictures', hint: 'Pictures with their settings, to use in Create', keys: 'civitai feed images browse',
    run: () => { if (!isPics()) { f.kind = 'pictures'; store.set('civitai', JSON.stringify(f)); fill(); if (started) load(true); } show('civitai'); } });
  window.Civitai = {
    keyState, updates, openId, fmtSize,
    // missing.js: a look-up's answer ({ versionId, version, name, folder, file }), downloaded like a file of a model's page
    get: (r, btn) => download({ name: r.name, folder: r.folder, versions: [0] }, { id: r.versionId, name: r.version }, r.file, btn),
    search(query, type) { // the Models list, searched for a name
      Object.assign(f, { kind: 'models', query, type }); store.set('civitai', JSON.stringify(f)); fill();
      const was = started; show('civitai'); if (was) load(true); // the first visit loads by itself
    },
    shown() { // first visit: filters and the first page; afterward just keep what's there
      syncBlur(); keyState(); fill(); // the blur switch follows Settings (another tab may have changed it)
      if (started) return; started = true;
      bases(); poll();
      let s = null; try { s = JSON.parse(sessionStorage.getItem(SNAP)); } catch {}
      if (!isPics() && s?.key === key() && Array.isArray(s.items) && s.items.length) { // back where you were (models only: the Pictures feed loads again)
        items = s.items; next = s.next || null; draw(); $('#cvMore').hidden = !next;
        const m = s.open && items.find(x => x.id === s.open); if (m) { openModel(m); if (m.versions[s.ver]) { ver = s.ver; pic = Math.min(s.pic || 0, Math.max(0, m.versions[ver].images.length - 1)); drawModel(); } }
        refreshHave(); // the kept "Installed" marks may be stale: a file deleted or downloaded since
      } else load(true);
    },
  };
}
