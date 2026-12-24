// Forge Studio: PNG Info. Reads the generation settings stored in a picture (Forge's png-info API handles PNG text,
// JPEG / WebP EXIF and more; without Forge, the PNG "parameters" chunk is read here), shows them, and puts them back
// into the form ("Use all settings"), also from the gallery's open image. A module loaded after app.js; the helpers at
// the top touch no DOM, so test.mjs can import them.
import { promptAsTags, styleDna, styleWords } from './picmath.js';

// ---------- infotext: "prompt\nNegative prompt: …\nSteps: 20, Sampler: …, Lora hashes: "a: 1, b: 2"" ----------
const RE_PARAM = /\s*([\w][\w \-/]*?):\s*("(?:\\.|[^\\"])+"|[^,]*)(?:,|$)/g; // like A1111's re_param
export function splitParams(line) {
  const out = {};
  for (const [, k, v] of line.matchAll(RE_PARAM)) {
    let val = v.trim();
    if (val.startsWith('"')) try { val = JSON.parse(val); } catch {}
    out[k.trim()] = val;
  }
  return out;
}
export function parseInfo(text = '') {
  const lines = String(text).replace(/\r\n?/g, '\n').trim().split('\n');
  let params = {};
  if (lines.length && Object.keys(splitParams(lines.at(-1))).length >= 3) params = splitParams(lines.pop()); // A1111's rule
  const head = lines.join('\n'), n = head.search(/(^|\n)Negative prompt:/);
  const prompt = (n < 0 ? head : head.slice(0, n)).trim();
  const negative = n < 0 ? '' : head.slice(n).replace(/^\n?Negative prompt:\s?/, '').trim();
  return { prompt, negative, params };
}
// Compare view (app.js): the settings that are not the same in every picture. texts: one infotext per picture ('' = none stored).
// rows: [{ key, values (one per picture; undefined = not set or no settings), parts? }]. parts, for prompt and negative: per picture
// [[piece, marked]] (separators included, so joined they are the text as it was); marked = a comma part not in every picture.
const PROMPT_KEYS = { Prompt: 'prompt', 'Negative prompt': 'negative' };
export function infoDiff(texts) {
  const infos = texts.map(t => t ? parseInfo(t) : null), have = infos.filter(Boolean);
  const val = (i, k) => k in PROMPT_KEYS ? i[PROMPT_KEYS[k]] : i.params[k];
  const keys = [...new Set([...Object.keys(PROMPT_KEYS), ...have.flatMap(i => Object.keys(i.params))])];
  const split = v => String(v ?? '').split(/(\s*,\s*)/); // even places: the parts, odd: the commas between them
  const rows = have.length < 2 ? [] : keys.filter(k => new Set(have.map(i => val(i, k) ?? '')).size > 1).map(k => {
    const values = infos.map(i => i ? val(i, k) : undefined), row = { key: k, values };
    if (k in PROMPT_KEYS) {
      const sets = have.map(i => new Set(split(val(i, k)).filter((_, j) => j % 2 === 0).map(s => s.trim())));
      row.parts = values.map((v, n) => infos[n] ? split(v).map((p, j) => [p, j % 2 === 0 && !!p.trim() && !sets.every(s => s.has(p.trim()))]) : null);
    }
    return row;
  });
  return { rows, compared: have.length };
}
// <lora:name:weight> in a prompt (weight 1 when left out).
export const promptLoras = p => [...String(p).matchAll(/<lora:([^:>]+)(?::([-\d.]+))?[^>]*>/gi)].map(m => ({ name: m[1].trim(), weight: m[2] === undefined ? 1 : +m[2] }));

const bare = s => String(s || '').replace(/\.(safetensors|ckpt|pt|pth|gguf|bin|sft)$/i, '').trim().toLowerCase();
const yes = v => /^true$/i.test(String(v));
const num = v => { const x = parseFloat(v); return Number.isFinite(x) ? x : undefined; };
// Older A1111 pictures put the schedule in the sampler's name ("DPM++ 2M Karras").
const SCHED_SUFFIX = ['Karras', 'Exponential', 'SGM Uniform', 'Polyexponential', 'Uniform', 'Simple', 'Beta', 'Normal', 'Align Your Steps'];

// The picture's settings as Studio form fields (data-k keys), plus notes about what couldn't be matched.
// ctx (all optional, from Forge): models [{title, model_name, hash, sha256}], modules [{model_name}], loras [{name, alias}],
// samplers [names], opts (Forge settings: forge_checkpoint_<type>), archs [type names].
// text: Forge's infotext, or already split ({ prompt, negative, params }: a CivitAI picture's meta, civitai.js metaParts).
export function infotextToForm(text, ctx = {}) {
  const { prompt = '', negative = '', params: p = {} } = text && typeof text === 'object' ? text : parseInfo(text), f = { prompt, negative }, notes = [];
  if (!Object.keys(p).length) return { form: f, notes, loras: loraList(prompt, p, ctx), checkpoint: null, empty: !prompt };
  if (num(p.Steps)) f.steps = num(p.Steps);
  let sampler = p.Sampler, sched = p['Schedule type'];
  if (sampler && !sched && ctx.samplers?.length && !ctx.samplers.includes(sampler)) {
    const s = SCHED_SUFFIX.find(x => sampler.endsWith(' ' + x) && ctx.samplers.includes(sampler.slice(0, -x.length - 1)));
    if (s) { sampler = sampler.slice(0, -s.length - 1); sched = s; }
  }
  if (sampler) f.sampler = sampler;
  f.scheduler = sched || 'Automatic';
  if (num(p['CFG scale']) !== undefined) f.cfg = num(p['CFG scale']);
  const shift = num(p.Shift ?? p['Distilled CFG Scale']); if (shift !== undefined) f.shift = shift;
  if (num(p.Seed) !== undefined) f.seed = num(p.Seed);
  const size = /^(\d+)\s*x\s*(\d+)$/.exec(p.Size || ''); if (size) Object.assign(f, { width: +size[1], height: +size[2] });
  f.clipSkip = num(p['Clip skip']) || 1;
  f.subseed = num(p['Variation seed']) ?? -1; f.subseedStrength = num(p['Variation seed strength']) || 0;

  // hires fix: any "Hires …" line means it was on; without one, "Denoising strength" was image to image's
  const hires = 'Hires upscale' in p || 'Hires upscaler' in p || 'Hires resize' in p;
  f.hr = hires;
  if (hires) {
    const rs = /^(\d+)\s*x\s*(\d+)$/.exec(p['Hires resize'] || '');
    Object.assign(f, rs ? { hrMode: 'size', hrResizeX: +rs[1], hrResizeY: +rs[2] } : { hrMode: 'scale', hrScale: num(p['Hires upscale']) || 2, hrResizeX: 0, hrResizeY: 0 });
    if (p['Hires upscaler']) f.hrUpscaler = p['Hires upscaler'];
    f.hrSteps = num(p['Hires steps']) || 0;
    if (num(p['Denoising strength']) !== undefined) f.hrDenoise = num(p['Denoising strength']);
    f.hrCfg = num(p['Hires CFG Scale']) ?? f.cfg;
    f.hrSampler = p['Hires sampler'] || 'Use same sampler';
    f.hrScheduler = p['Hires schedule type'] || 'Use same scheduler';
    f.hrPrompt = p['Hires prompt'] || ''; f.hrNegative = p['Hires negative prompt'] || '';
  } else if (num(p['Denoising strength']) !== undefined) f.i2iDenoise = num(p['Denoising strength']);

  // checkpoint: by hash first (Forge's short sha256), then by name
  const name = p.Model, hash = (p['Model hash'] || '').toLowerCase(), models = ctx.models || [];
  const hit = (hash && models.find(m => (m.hash && m.hash.toLowerCase() === hash) || m.sha256?.toLowerCase().startsWith(hash)))
    || (name && models.find(m => bare(m.model_name) === bare(name) || bare(m.title.replace(/ \[[0-9a-f]+\]$/i, '')) === bare(name)));
  const checkpoint = name || hash ? { name: name || '', hash, found: !!hit } : null;
  if (hit) f.checkpoint = hit.title.replace(/ \[[0-9a-f]+\]$/i, '');
  else if (checkpoint) notes.push(models.length ? `Checkpoint “${name || hash}” isn't installed, so yours stays` : 'Forge isn\'t connected, so the checkpoint stays as it is');

  // VAE / text encoder: Forge Neo writes "Module 1: …", A1111 writes "VAE: …"
  const wanted = Object.keys(p).filter(k => /^Module \d+$/.test(k)).sort((a, b) => parseInt(a.slice(7)) - parseInt(b.slice(7))).map(k => p[k]);
  if (!wanted.length && p.VAE) wanted.push(p.VAE);
  if (wanted.length && ctx.modules?.length && (hit || !checkpoint)) { // a VAE / encoder without its checkpoint would break yours
    const got = wanted.map(w => ctx.modules.find(m => bare(m.model_name) === bare(w))?.model_name);
    const missing = wanted.filter((_, i) => !got[i]);
    f.modules = got.filter(Boolean);
    if (missing.length) notes.push(`Not installed: ${missing.join(', ')}`);
  }

  // model type: the type whose Forge preset uses this checkpoint, else a guess from the names
  const arch = hit && guessArch(f.checkpoint, wanted, ctx);
  if (arch) f.arch = arch;

  // ADetailer (first and second tab)
  f.ad = 'ADetailer model' in p;
  for (const [n, sfx] of [[1, ''], [2, ' 2nd']]) {
    const g = k => p[`ADetailer ${k}${sfx}`];
    f[`ad${n}On`] = !!g('model');
    if (!g('model')) continue;
    Object.assign(f, { [`ad${n}Model`]: g('model'), [`ad${n}Prompt`]: g('prompt') || '', [`ad${n}Neg`]: g('negative prompt') || '' });
    for (const [k, key] of [['Conf', 'confidence'], ['Denoise', 'denoising strength'], ['Blur', 'mask blur'], ['Pad', 'inpaint padding'], ['Steps', 'steps'], ['Cfg', 'CFG scale']])
      if (num(g(key)) !== undefined) f[`ad${n}${k}`] = num(g(key));
    f[`ad${n}UseSteps`] = yes(g('use separate steps')); f[`ad${n}UseCfg`] = yes(g('use separate CFG scale'));
  }
  if (f.width > MAX_SIDE || f.height > MAX_SIDE) { const k = MAX_SIDE / Math.max(f.width, f.height); f.width = Math.round(f.width * k / 8) * 8; f.height = Math.round(f.height * k / 8) * 8; } // too big: smaller, same shape
  for (const [k, [lo, hi]] of Object.entries(LIMITS)) if (typeof f[k] === 'number') f[k] = Math.min(hi, Math.max(lo, f[k])); // a picture from outside may hold anything
  return { form: f, notes, loras: loraList(prompt, p, ctx), checkpoint, empty: false };
}
// What the form's boxes accept (their min / max, and Forge's own limits where a box has none), for settings read from a picture.
// The size boxes have no max: 8192 a side is far past what any model makes, and a bigger size is scaled down keeping its shape.
const MAX_SIDE = 8192;
const LIMITS = { steps: [1, 150], width: [64, MAX_SIDE], height: [64, MAX_SIDE], cfg: [1, 30], shift: [0, 30], clipSkip: [1, 12], subseedStrength: [0, 1], i2iDenoise: [0, 1],
  hrScale: [1, 4], hrSteps: [0, 150], hrResizeX: [0, 4096], hrResizeY: [0, 4096], hrDenoise: [0, 1], hrCfg: [1, 30],
  ad1Conf: [0, 1], ad2Conf: [0, 1], ad1Denoise: [0, 1], ad2Denoise: [0, 1], ad1Steps: [1, 150], ad2Steps: [1, 150], ad1Cfg: [1, 30], ad2Cfg: [1, 30] };
// Vary (app.js): the size to redraw a w × h picture at. Its first-pass size (Size in its settings) when that has the picture's
// shape within 2% (a hires or upscaled copy), else the picture's own size, made smaller to 2 megapixels at most, in steps of 16.
export function varySize(text, w, h) {
  const s = /^(\d+)\s*x\s*(\d+)$/.exec(parseInfo(text).params.Size || '');
  if (s && Math.abs(s[1] / s[2] / (w / h) - 1) <= .02) return [+s[1], +s[2]];
  const k = Math.min(1, Math.sqrt(2 ** 21 / (w * h))), r = v => Math.max(64, Math.floor(v * k / 16) * 16);
  return [r(w), r(h)];
}
const ARCH_WORDS = [['anima', /anima/i], ['krea', /krea/i], ['klein', /klein/i], ['zit', /z-?image|\bzit\b/i], ['wan', /\bwan/i], ['qwen', /qwen/i],
  ['flux', /flux/i], ['xl', /illustrious|illust|pony|noob|sdxl|\bxl\b/i], ['lumina', /lumina/i]];
export function guessArch(ckpt, modules = [], ctx = {}) {
  const o = ctx.opts || {}, archs = ctx.archs || ARCH_WORDS.map(a => a[0]);
  const byPreset = Object.keys(o).map(k => /^forge_checkpoint_(\w+)$/.exec(k)?.[1]).find(a => a && o[`forge_checkpoint_${a}`] && bare(o[`forge_checkpoint_${a}`]) === bare(ckpt));
  if (byPreset) return byPreset;
  const hay = [ckpt, ...modules].join(' ');
  return ARCH_WORDS.find(([a, re]) => archs.includes(a) && re.test(hay))?.[0] || '';
}
function loraList(prompt, p, ctx) {
  const have = ctx.loras ? new Set(ctx.loras.flatMap(l => [l.name, l.alias].filter(Boolean).map(x => x.toLowerCase()))) : null;
  const seen = new Map();
  for (const l of promptLoras(prompt)) seen.set(l.name.toLowerCase(), l);
  for (const part of String(p['Lora hashes'] || '').split(',')) { const n = part.slice(0, part.lastIndexOf(':') >>> 0).trim(); if (n && !seen.has(n.toLowerCase())) seen.set(n.toLowerCase(), { name: n }); }
  return [...seen.values()].map(l => ({ ...l, installed: have ? have.has(l.name.toLowerCase()) : null }));
}

// ---------- reading the text straight from a PNG (when Forge is offline) ----------
// tEXt, zTXt and iTXt chunks; returns { keyword: text }. Compressed ones are inflated with DecompressionStream.
export async function pngChunks(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), out = {};
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (b.length < 8 || sig.some((v, i) => b[i] !== v)) return out;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), latin = new TextDecoder('latin1'), utf8 = new TextDecoder();
  const inflate = async d => utf8.decode(await new Response(new Blob([d]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  for (let i = 8; i + 8 <= b.length;) {
    const len = dv.getUint32(i), type = latin.decode(b.subarray(i + 4, i + 8)), d = b.subarray(i + 8, i + 8 + len);
    if (type === 'IEND' || i + 12 + len > b.length) break;
    const z = d.indexOf(0), key = z > 0 ? latin.decode(d.subarray(0, z)) : '';
    try {
      if (type === 'tEXt' && key) out[key] = latin.decode(d.subarray(z + 1));
      else if (type === 'zTXt' && key) out[key] = await inflate(d.subarray(z + 2));
      else if (type === 'iTXt' && key) {
        const comp = d[z + 1], lang = d.indexOf(0, z + 3), tr = d.indexOf(0, lang + 1), body = d.subarray(tr + 1);
        out[key] = comp ? await inflate(body) : utf8.decode(body);
      }
    } catch {}
    i += 12 + len;
  }
  return out;
}

// Style DNA: may a gallery entry count as evidence for the dropped picture (text: its infotext)? Not a copy of another picture
// (upscale, cut-out, fix: source), a draft, a grid or a sheet, and not the picture itself (the same stored text).
export const dnaCandidate = (h, text) => !!h?.file && !h.source && !h.draft && !h.grid && !h.sheet
  && !(String(text || '').trim() && String(h.infotext || '').trim() === String(text).trim());

// WD14 Tagger's answer as a prompt: the surest tags first, at most max; long_hair → long hair, but not ^_^ or :d (short or
// letterless tags are faces); brackets escaped so they don't read as weights.
export function tagsToPrompt(caption, max = 40) {
  return Object.entries(caption?.tag || {}).sort((a, b) => b[1] - a[1]).slice(0, max)
    .map(([t]) => (t.length <= 3 || !/[a-z]/i.test(t) ? t : t.replace(/_/g, ' ')).replace(/[()]/g, '\\$&')).join(', ');
}

if (globalThis.document) setup();

function setup() {
  const view = $('#pnginfo'), drop = $('#piDrop'), img = $('#piImg');
  let cur = null; // { url, text, res }

  function ctx() { // what Forge has (app.js lists), for matching names
    const opts = typeof forgeOpts === 'object' ? forgeOpts : {};
    return { models: lists.models, modules: lists.modules, loras: lists.loras, samplers: [...$('#sampler').options].map(o => o.value),
      opts, archs: [...$('#arch').options].map(o => o.value).filter(Boolean) };
  }
  async function read(src) {
    let url;
    try {
      const blob = typeof src !== 'string' ? src : src.startsWith('data:') ? null : await (await fetch(src)).blob(); // a gallery image: same-origin URL
      url = blob ? await new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = bad; r.readAsDataURL(blob); }) : src;
    }
    catch { return toast('Could not read that file', 'bad'); }
    let text = null, how = 'Forge';
    try { text = (await api('/sdapi/v1/png-info', { method: 'POST', body: { image: url } })).info || ''; }
    catch { // Forge offline: read the PNG's own text
      how = 'the file';
      try { const c = await pngChunks(await (await fetch(url)).arrayBuffer()); text = c.parameters || ''; } catch { text = ''; }
    }
    cur = { url, text, res: infotextToForm(text, ctx()), how };
    img.src = url; img.hidden = false; drop.classList.add('has');
    draw();
  }
  function draw() {
    const out = $('#piOut'), r = cur?.res;
    $('#piActions').hidden = !cur;
    $('#piUseAll').disabled = $('#piUsePrompt').disabled = !r || r.empty;
    if (!cur) { out.innerHTML = `<div class="empty what">${icon('list')}<b>What you get</b><span>The prompt, negative prompt, model, sampler, steps, CFG, seed, size, hires fix and ADetailer stored in the picture, with buttons to use them in Create. Pictures from Forge, Studio, A1111 and most from CivitAI carry them.</span></div>`; return; }
    const block = (title, text, id) => `<div class="fieldhead"><span>${title}</span>${text ? `<button class="mini" data-copy="${id}">${icon('copy')}Copy</button>` : ''}</div><p class="block${text ? '' : ' none'}">${esc(text || 'None')}</p>`;
    const tg = cur.tags, tags = !tg ? '' : tg.none
      ? '<div class="fieldhead"><span>Tags</span></div><div class="extneed" data-ext="tagger" data-say="This Forge can’t describe pictures by itself. The WD14 Tagger extension adds that." data-done="Forge can describe pictures now: press Describe this picture."></div>'
      : block('Tags', tg.text, 't') + (tg.text ? '<div class="row"><button class="ghost sm" data-tags="use">Use as prompt</button><button class="ghost sm" data-tags="add">Add to prompt</button></div>' : '') +
        '<p class="hint">These are tags: what a tagger sees in the picture. Models that read tags (Illustrious, NoobAI, Pony, Anima) can use them as they are. Flux, Krea and other models that read sentences follow full sentences better: use the tags as a list of what to mention.</p>' +
        (r.empty ? '' : '<p class="hint">This picture still has its own prompt (above). The tags are a second opinion.</p>');
    if (tg?.none) queueMicrotask(drawMissing); // fills it in (extensions.js)
    const dn = dnaHtml(cur.dna);
    if (r.empty) { out.innerHTML = `<div class="empty">${icon('image')}<b>No settings in this picture</b><span>It has no generation data. Screenshots, edited pictures and many downloads lose it. The picture itself can still go to Image → Image or Inpaint.</span></div>` + tags + dn; out._copy = { t: tg?.text }; return; }
    const { prompt, negative, params: p } = parseInfo(cur.text);
    const groups = [['Generation', k => !/^(Hires|ADetailer|ControlNet|Lora hashes|Denoising strength)/.test(k)], ['Hires fix', k => /^Hires|^Denoising strength/.test(k)],
      ['ADetailer', k => k.startsWith('ADetailer')], ['ControlNet', k => k.startsWith('ControlNet')]];
    const ck = r.checkpoint;
    const grid = groups.map(([g, test]) => { const keys = Object.keys(p).filter(test); return !keys.length ? '' : `<h3>${g}</h3><dl class="pigrid">` + keys.map(k =>
      `<div${k === 'Model' && ck && !ck.found ? ' class="miss"' : ''}><dt>${esc(k)}</dt><dd>${esc(p[k])}${k === 'Model' && ck ? (ck.found ? ' <span class="ok">✓ installed</span>' : ' <span class="no">not installed</span>') : ''}</dd></div>`).join('') + '</dl>'; }).join('');
    const loras = r.loras.length ? `<h3>LoRAs</h3><div class="chips">${r.loras.map(l => `<span class="chip${l.installed === false ? ' miss' : ''}" title="${l.installed === false ? 'Not installed' : l.installed ? 'Installed' : ''}">${esc(l.name)}${l.weight !== undefined ? ` <b>${l.weight}</b>` : ''}${l.installed === false ? ' · missing' : l.installed ? ' ✓' : ''}</span>`).join('')}</div>` : '';
    const why = window.Explain?.html(r, r.form.i2iDenoise !== undefined && !r.form.hr ? 'img2img' : 'txt2img');
    out.innerHTML = block('Prompt', prompt, 'p') + block('Negative prompt', negative, 'n') + tags + dn + loras + '<div id="piMissing"></div>' + grid +
      (r.notes.length ? `<p class="note">${r.notes.map(esc).join('<br>')}</p>` : '') +
      (why ? `<h3>Why it looks this way</h3><ul class="whylist">${why}</ul>` : '') +
      `<details class="more"><summary>Raw text (read by ${esc(cur.how)})</summary><pre class="block">${esc(cur.text)}</pre></details>`;
    out._copy = { p: prompt, n: negative, t: tg?.text };
    window.Missing?.draw(cur.text, r); // missing.js: what isn't installed, into #piMissing
  }
  // Describe this picture: the WD14 Tagger extension inside Forge lists what it sees (tags scored above 0.35).
  async function describe() {
    const c = cur; if (!c) return;
    if (!forgeUp) return toast(forgeInfo.state === 'starting' ? 'Forge is still starting: try again when it is ready' : 'Start Forge first: the tagger runs inside it', 'bad');
    const all = lists.taggers?.length ? lists.taggers : lists.taggers = (await api('/tagger/v1/interrogators').catch(() => null))?.models || null; // asked again: it may have come since
    if (!all?.length) { c.tags = { none: true }; await loadExtState(); if (cur === c) draw(); return; }
    const model = [/wd.*vit.*v3/i, /wd.*v3/i, /wd/i].map(re => all.find(m => re.test(m))).find(Boolean) || all[0];
    const b = $('#piDescribe'); b.disabled = true; b.textContent = 'Describing…';
    if (!store.get('taggerUsed')) toast('The first time, Forge downloads the tagger’s model (a few hundred MB). That can take a few minutes.');
    try { c.tags = { text: tagsToPrompt((await api('/tagger/v1/interrogate', { method: 'POST', body: { image: c.url, model, threshold: 0.35 } })).caption) }; store.set('taggerUsed', '1'); }
    catch (e) { toast('Could not describe the picture: ' + e.message, 'bad'); }
    finally { b.disabled = false; b.textContent = 'Describe this picture'; }
    if (cur === c) draw();
  }
  $('#piDescribe').onclick = describe;
  // Style DNA: the gallery pictures most like this one (by tags), and which of your checkpoints and LoRAs made them. All in the page.
  function dnaHtml(d) {
    if (!d) return '';
    const ev = n => d.used === 1 ? 'made your one similar picture' : `made ${n} of your ${d.used} most similar pictures`;
    const row = (kind, x) => `<li><span><b>${esc(x.name)}</b><span class="hint">${kind === 'ckpt' ? 'Checkpoint' : 'LoRA'} · ${ev(x.n)}${x.clash ? ` · made for ${esc(x.clash)}, not the model in Create` : ''}</span></span>` +
      `<button class="mini" data-dna="${kind}" data-name="${esc(x.name)}">${kind === 'ckpt' ? 'Use' : 'Add'}</button></li>`;
    const own = [d.own.ckpt, ...d.own.loras].filter(Boolean), found = d.checkpoints.length + d.loras.length;
    return '<div id="piDnaBox"><h3>Closest style you own</h3>' +
      (own.length ? `<span class="lbl">Stored in this picture</span><div class="chips">${own.map(n => `<span class="chip">${esc(n)} ✓</span>`).join('')}</div>` : '') +
      (found ? `<span class="lbl">From your gallery</span><ul class="dnalist">${d.checkpoints.map(x => row('ckpt', x)).join('')}${d.loras.map(x => row('lora', x)).join('')}</ul>`
        : '<p class="hint">Nothing in your gallery is close to this picture yet. The more pictures you make, the better this gets.</p>') +
      (d.words.length ? `<span class="lbl">Style words</span><div class="chips">${d.words.map(w => `<span class="chip">${esc(w)}</span>`).join('')}<button class="mini" data-dna="words">Add to prompt</button></div>` : '') +
      (found && !d.listed ? '<p class="note">Forge is not connected, so Studio cannot check that these are still installed.</p>' : '') +
      '<p class="hint">A guess from tags: Studio compared what this picture shows with your own gallery and counted which checkpoint and LoRAs made the most similar pictures. It cannot see a drawing style itself.</p></div>';
  }
  const ckptOf = name => lists.models.find(m => m.title.replace(/ \[[0-9a-f]+\]$/, '') === name || m.model_name === name);
  async function dna() {
    const c = cur; if (!c) return toast('Drop a picture into PNG Info first');
    const tagsNow = () => [...(c.res.empty ? [] : promptAsTags(parseInfo(c.text).prompt)), ...(c.tags?.text ? promptAsTags(c.tags.text) : [])];
    let tags = tagsNow();
    if (tags.length < 3) { await describe(); if (cur !== c) return; tags = tagsNow(); } // describe() says what is missing (Forge off, no tagger)
    if (!tags.length) return;
    const rows = D.history.filter(h => dnaCandidate(h, c.text) && !isVid(h)).map(h => ({ tags: [...(picTags.get(h.file)?.split(', ') || []), ...promptAsTags(h.prompt)],
      model: window.GalFilter.modelOf(h), loras: window.GalFilter.loraNames(h) })); // as Find similar sees them (pics.js)
    const has = (kind, name) => !listed || (kind === 'ckpt' ? !!ckptOf(name) : lists.loras.some(l => l.name.toLowerCase() === name.toLowerCase()));
    const r = c.res, own = { ckpt: !r.empty && r.checkpoint?.found ? r.form.checkpoint : '', loras: r.empty ? [] : r.loras.filter(l => l.installed).map(l => l.name) };
    c.dna = { ...styleDna(tags, rows, { has }), words: styleWords(tags), own, listed };
    for (const x of c.dna.loras) { const k = await loraClashOf(x.name); if (k) x.clash = k.map(archLabel).join(' or '); }
    if (cur === c) { draw(); $('#piDnaBox')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  }
  $('#piDna').onclick = dna;
  // The model types a LoRA is made for when the checkpoint in Create is none of them (prompttools.js loraClash), else null.
  async function loraClashOf(name) {
    const l = lists.loras.find(x => x.name.toLowerCase() === name.toLowerCase()); if (!l) return null;
    const { sureType, loraClash } = await import('./prompttools.js'), f = readForm(); // loaded by the page already
    return loraClash(modelCat(l.path), sureType(modelCat(ckptOf(f.checkpoint)?.filename), f.arch));
  }
  async function dnaUse(kind, name) {
    if (kind === 'ckpt') { // as Compare checkpoints → Use this checkpoint: another model type brings its type, defaults and VAE / text encoder
      const m = ckptOf(name), f = readForm();
      if (!m) { window.Undo?.mark('Style DNA'); writeForm({ checkpoint: name }); return toast(`Checkpoint in Create: ${name}`); } // Forge's list not loaded
      const { shootoutForm } = await import('./sets.js'); // loaded by the page already
      const value = m.title.replace(/ \[[0-9a-f]+\]$/, ''), now = ckptOf(f.checkpoint), formA = f.arch || (now && modelCat(now.filename).arch) || '';
      const arch = modelCat(m.filename).arch || formA, vt = netMeta(m.filename).json?.vae_te, memory = D.settings.ckptMemory !== false ? D.ckptSettings || {} : {};
      const use = shootoutForm({ ...f, arch: formA }, value, arch, arch ? typeDefaults(arch) : {}, memory[value] || (({ how, ...s }) => s)(window.CkptMem?.seed(value) || {}), Array.isArray(vt) ? vt.map(fileName) : []);
      if (!use) return toast(`${value} needs a text encoder and VAE, and none is set for ${archLabel(arch)}. Pick them once in Create with that type, or in Browse.`, 'bad');
      window.Undo?.mark('Style DNA');
      writeForm(use);
      const other = use.arch && use.arch !== f.arch; if (other) { selPreset = null; renderPresets(); } // a new model type, as the type box does
      return toast(`Checkpoint in Create: ${value}${other ? `, with the ${archLabel(use.arch)} model type and its settings` : ''}`);
    }
    if (kind === 'lora') { // as a click in Browse → LoRAs: its usual weight and trigger words come along
      if (window.LoraPick.hasLora($('#prompt').value, name)) return toast(`${name} is in the prompt already`);
      const k = await loraClashOf(name);
      if (k) return toast(`${name} is made for ${k.map(archLabel).join(' or ')}, not for the checkpoint in Create, so it was not added`, 'bad');
      const l = lists.loras.find(x => x.name.toLowerCase() === name.toLowerCase()), j = l ? netMeta(l.path).json || {} : {};
      return window.LoraPick.pick({ name: l?.name || name, neg: j['negative text'] || '', weight: +j['preferred weight'] || 0 });
    }
    const p = readForm().prompt.trim().replace(/,$/, ''), have = new Set(promptAsTags(p).map(t => t.toLowerCase()));
    const add = cur.dna.words.filter(w => !have.has(w)); if (!add.length) return toast('The prompt has these words already');
    window.Undo?.mark('Style DNA');
    writeForm({ prompt: p ? `${p}, ${add.join(', ')}` : add.join(', ') }); toast(`Added to the prompt: ${add.join(', ')}`);
  }
  // Put the settings into the form. Shared with the gallery's open image.
  function useAll(text, only) {
    const r = infotextToForm(text, ctx());
    if (r.empty) return toast('This picture has no settings to use', 'bad');
    window.Undo?.mark(only ? 'Used a picture’s prompt' : 'Used all settings from a picture');
    if (window.Missing) r.form.prompt = window.Missing.fix(text, r.form.prompt); // LoRAs found under another name
    writeForm(only ? { prompt: r.form.prompt, negative: r.form.negative } : r.form);
    if (!only) { selPreset = null; renderPresets(); }
    show('create');
    if (r.notes.length) toast((only ? 'Prompt loaded. ' : 'Settings loaded. ') + r.notes.join('. '), 'bad');
    else toast(only ? 'Prompt loaded' : 'All settings loaded');
    const miss = r.loras.filter(l => l.installed === false && !window.Missing?.owned(text, l.name));
    if (miss.length) toast(`LoRA${miss.length > 1 ? 's' : ''} not installed: ${miss.map(l => l.name).join(', ')}`, 'bad');
  }

  view.addEventListener('change', e => { if (e.target.type === 'file' && e.target.files[0]) { read(e.target.files[0]); e.target.value = ''; } });
  view.addEventListener('dragover', e => e.preventDefault());
  view.addEventListener('drop', e => {
    e.preventDefault();
    const file = e.dataTransfer.files[0]; if (file) return file.type.startsWith('image/') ? read(file) : toast('That is not an image', 'bad');
    const u = (e.dataTransfer.getData('text/uri-list') || '').split('\n')[0].trim(); // a picture dragged from Studio itself
    try { if (u && new URL(u, location.href).origin === location.origin) return fetch(u).then(r => r.blob()).then(read); } catch {}
    toast('Drop an image file', 'bad');
  });
  document.addEventListener('paste', e => {
    if (!view.classList.contains('on') || $('dialog[open]')) return;
    const file = [...(e.clipboardData?.files || [])].find(f => f.type.startsWith('image/'));
    if (file) { e.preventDefault(); read(file); }
  });
  $('#piOut').addEventListener('click', e => {
    const d = e.target.closest('[data-dna]'); if (d && cur?.dna) return dnaUse(d.dataset.dna, d.dataset.name);
    const b = e.target.closest('[data-copy]'); if (b) return copy($('#piOut')._copy[b.dataset.copy], { p: 'Prompt', n: 'Negative prompt', t: 'Tags' }[b.dataset.copy]);
    const u = e.target.closest('[data-tags]'), t = cur?.tags?.text; if (!u || !t) return;
    const add = u.dataset.tags === 'add', p = readForm().prompt.trim().replace(/,$/, '');
    window.Undo?.mark(add ? 'Added a picture’s tags to the prompt' : 'Used a picture’s tags as the prompt');
    writeForm({ prompt: add && p ? `${p}, ${t}` : t }); show('create'); landed('#prompt', add ? 'Tags added to the prompt' : 'Tags loaded as the prompt', { from: add && p ? p.length + 2 : 0 });
  });
  $('#piUseAll').onclick = () => cur && useAll(cur.text);
  $('#piUsePrompt').onclick = () => cur && useAll(cur.text, true);
  $('#piActions').addEventListener('click', async e => {
    const b = e.target.closest('[data-pisend]'); if (!b || !cur) return;
    show('create'); setMode(b.dataset.pisend); if (b.dataset.pisend === 'video') window.Video.wantImage(); await window.Inpaint.setImage(cur.url);
    toast(`Start image set: ${MODES[b.dataset.pisend]}`);
  });
  $('#piClear').onclick = () => { cur = null; img.hidden = true; img.removeAttribute('src'); drop.classList.remove('has'); draw(); };
  // the gallery's open image: its stored infotext
  $('#lbAll').onclick = () => { const h = lbItems[lbIndex]; $('#lightbox').close(); useAll(h.infotext || h.prompt); };
  $('#lbInfoOpen').onclick = () => { const h = lbItems[lbIndex]; $('#lightbox').close(); show('pnginfo'); read(stillUrl(h)); };
  draw();
  (window.COMMANDS ||= []).push({ name: 'Style DNA: find my closest style', hint: 'PNG Info: the checkpoint, LoRAs and style words you own that come closest',
    keys: 'style dna closest checkpoint lora match picture', run: () => { show('pnginfo'); dna(); } });
  const redraw = () => { if (cur) { cur.res = infotextToForm(cur.text, ctx()); draw(); } }; // Forge's lists changed
  window.PngInfo = { read, parseInfo, infoDiff, formOf: t => infotextToForm(t, ctx()), varySize, useAll, redraw };
}
