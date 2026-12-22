// Forge Studio: what each model file is for (checkpoints, LoRAs, VAEs, text encoders), as one of Forge's model types
// (sd, xl, flux, klein, qwen, lumina, zit, wan, anima, pid, krea, qwen21, moss). Only the safetensors header is read: the
// first 8 bytes give the length of a JSON header that lists every tensor's name and shape; the weights are never read.
// Results are cached in model-cache.json by path, size and modified time. Node stdlib only. classify() touches no disk,
// so test.mjs feeds it headers. The key signatures follow Forge's own detection (huggingface_guess/detection.py).
import fs from 'node:fs';
import path from 'node:path';
import { findLoras } from './public/prompttools.js';

export const ARCHES = ['sd', 'xl', 'flux', 'klein', 'qwen', 'lumina', 'zit', 'wan', 'anima', 'pid', 'krea', 'qwen21', 'moss'];
const MAX_HEADER = 100 * 1024 * 1024; // a real header is a few MB at most
const VERSION = 2;                   // bump when the rules change, so cached answers are worked out again

// ---------- words in names, metadata and sidecars, most specific first (krea before qwen: "qwenImageVAESharpKrea2") ----------
const WORDS = [['anima', /anima/], ['krea', /krea/], ['klein', /klein|flux[ ._-]?2/], ['qwen21', /qwen[ ._-]?(image)?[ ._-]?2\.1/], ['zit', /z[ ._-]?image|(^|[^a-z])zit([^a-z]|$)/],
  ['wan', /(^|[^a-z])wan|lightx2v|umt5/], ['qwen', /qwen/], ['lumina', /lumina/], ['moss', /moss/], ['pid', /(^|[^a-z])pid([^a-z]|$)/], ['flux', /flux/],
  ['xl', /sdxl|sd_xl|stable-diffusion-xl|illustrious|illust|ilust|noob|pony|(^|[^a-z])(xl|il)([^a-z]|$)/], ['sd', /sd[ ._-]?v?1(\.?5)?([^0-9]|$)|stable-diffusion-v1/]];
export const archFromText = (s, only = ARCHES) => { const t = String(s || '').toLowerCase(); return WORDS.find(([a, re]) => only.includes(a) && re.test(t))?.[0] || ''; };
// Sub-family, for nicer headings: Illustrious / Pony / NoobAI under SDXL, image or text to video under Wan.
const SUBS = { xl: [['NoobAI', /noob/], ['Pony', /pony/], ['Illustrious', /illustrious|illust|ilust|ilxl|illu([^a-z]|$)|(^|[^a-z])il([^a-z]|$)/]],
  wan: [['TI2V', /ti2v/], ['I2V', /i2v/], ['T2V', /t2v/]] };
export function subFrom(arch, ...texts) {
  for (const t of texts) { const s = String(t || '').toLowerCase(), hit = SUBS[arch]?.find(([, re]) => re.test(s)); if (hit) return hit[0]; }
  return '';
}

// ---------- tensor names and shapes ----------
const one = c => c.length === 1 ? { arch: c[0] } : c.length ? { cands: c } : null; // several: the name (or metadata) picks
const PREFIX = /^(model\.diffusion_model\.|diffusion_model\.|net\.|model\.|transformer\.)/;
export function fromKeys(kind, header) {
  const raw = Object.keys(header).filter(k => k !== '__metadata__');
  if (kind === 'lora') return loraKeys(raw, header);
  const keys = new Map(raw.map(k => [k.replace(PREFIX, ''), header[k]?.shape || []]));
  const has = k => keys.has(k), shape = k => keys.get(k) || [];
  if (kind === 'vae') {
    const c = shape('decoder.conv_in.weight'); // 2D VAEs: [512, latent channels, 3, 3]
    if (c.length === 4) return one({ 4: ['xl', 'sd'], 16: ['flux', 'zit', 'lumina'], 32: ['klein'] }[c[1]] || []);
    if (has('decoder.conv1.weight')) return one(shape('decoder.conv1.weight')[1] === 48 ? ['wan'] : ['wan', 'anima', 'qwen', 'krea', 'qwen21']); // Wan's 3D VAE, which Anima, Qwen-Image and Krea 2 use too
  }
  if (kind === 'te') {
    const vocab = shape('shared.weight')[0] || shape('encoder.embed_tokens.weight')[0];
    if (vocab === 256384) return { arch: 'wan' };                 // umt5-xxl
    if (vocab === 32128) return { arch: 'flux' };                 // t5-xxl
    const clip = shape('text_model.embeddings.token_embedding.weight');
    if (clip.length) return one(clip[1] === 1280 ? ['xl'] : ['flux', 'sd', 'xl']); // CLIP-G is SDXL's; CLIP-L goes with Flux's T5
    const vl = shape('language_model.embed_tokens.weight'), lm = shape('embed_tokens.weight');
    if (vl.length) return one(vl[1] === 2560 ? ['krea'] : ['qwen', 'qwen21']); // Qwen3-VL 4B (Krea 2), Qwen2.5-VL 7B (Qwen-Image)
    if (lm.length) return one({ 1024: ['anima'], 2560: ['zit', 'klein'], 4096: ['klein'], 3584: ['qwen', 'qwen21'], 2304: ['lumina'] }[lm[1]] || []);
  }
  // a checkpoint (or a diffusion model on its own), in the order Forge checks them
  if (has('cap_embedder.1.weight')) return { arch: shape('cap_embedder.1.weight')[0] === 3840 ? 'zit' : 'lumina' };
  if (has('head.modulation')) return { arch: 'wan', sub: { 16: 'T2V', 36: 'I2V', 48: 'TI2V' }[shape('patch_embedding.weight')[1]] || '' };
  if (has('double_blocks.0.img_attn.norm.key_norm.scale') || has('double_blocks.0.img_attn.norm.key_norm.weight')) return { arch: has('double_stream_modulation_img.lin.weight') ? 'klein' : 'flux' };
  if (has('blocks.0.mlp.layer1.weight')) return { arch: 'anima' };
  if (has('lq_proj.latent_proj.0.weight')) return { arch: 'pid' };
  if (has('txt_in.text_norm.weight') && has('modulation.1.weight')) return { arch: 'qwen21' };
  if (has('shared_block_modulation.weight')) return { arch: 'moss' };
  if (has('txt_norm.weight')) return { arch: 'qwen' };
  if (has('txtfusion.projector.weight')) return { arch: 'krea' };
  if (has('input_blocks.0.0.weight')) {
    if (has('label_emb.0.0.weight')) return { arch: 'xl' };      // SDXL's size conditioning (2816 in)
    const ctx = shape('input_blocks.1.1.transformer_blocks.0.attn2.to_k.weight')[1];
    return ctx === 768 ? { arch: 'sd' } : ctx === 2048 ? { arch: 'xl' } : null;
  }
  if (raw.some(k => k.startsWith('conditioner.embedders.1.'))) return { arch: 'xl' };
  return null;
}
// LoRA keys come as kohya (lora_unet_blocks_0_cross_attn_k_proj.alpha) or PEFT (diffusion_model.blocks.0.cross_attn.k.lora_A.weight).
function loraKeys(raw, header) {
  const ks = raw.map(k => k.toLowerCase().replace(/\./g, '_')), any = re => ks.some(k => re.test(k));
  const inDim = re => { const i = ks.findIndex(k => re.test(k)); return i < 0 ? 0 : header[raw[i]]?.shape?.[1] || 0; }; // lora_down / lora_A: [rank, in]
  if (any(/blocks_\d+_(adaln_modulation_cross_attn|(cross|self)_attn_[qkvo]_proj|mlp_layer1)/)) return { arch: 'anima' };
  if (any(/txtfusion|blocks_\d+_attn_w[qkvo]_/)) return { arch: 'krea' };
  if (any(/blocks_\d+_(cross|self)_attn_[qkvo]_|blocks_\d+_ffn_[02]_/)) return { arch: 'wan' };
  if (any(/shared_block_modulation|ffn_up_gate/)) return { arch: 'moss' };
  if (any(/layers_\d+_attention_(to_[qkv]|qkv)_/)) { const d = inDim(/layers_\d+_attention_(to_q|qkv)_(lora_a|lora_down)_weight/); return one(d === 3840 ? ['zit'] : d === 2304 ? ['lumina'] : ['zit', 'lumina']); }
  if (any(/double_stream_modulation/)) return { arch: 'klein' };
  if (any(/double_blocks_\d+|single_blocks_\d+|single_transformer_blocks/)) return one(['flux', 'klein']);
  if (any(/transformer_blocks_\d+_(img_mlp|txt_mlp|img_mod)/)) return one(['qwen', 'qwen21']);
  // SD 1.5 and SDXL UNets: the text encoders, the cross-attention width, then the block layout
  if (any(/lora_te2_|text_encoder_2|label_emb|add_embedding/)) return { arch: 'xl' };
  const ctx = inDim(/attn2_to_k_(lora_down|lora_a)_weight/);
  if (ctx === 2048) return { arch: 'xl' };
  if (ctx === 768) return { arch: 'sd' };
  if (ctx) return null; // 1024: SD 2.x, not one of Forge's types
  if (any(/down_blocks_3_|input_blocks_(9|10|11)_|input_blocks_[12]_1_/)) return { arch: 'sd' }; // blocks only SD 1.5 has
  if (any(/down_blocks_|input_blocks_|middle_block|mid_block|up_blocks_|output_blocks_/)) return one(['xl', 'sd']);
  return null;
}

// ---------- one file: keys first (what the file really is), then its metadata, its sidecar .json, its name ----------
// A sidecar's "sd version" is set by hand in Forge and can be wrong, so it never overrules the tensors.
const metaArch = (m, only) => [m.ss_base_model_version, m['modelspec.architecture'], m.ss_sd_model_name].map(v => archFromText(v, only)).find(Boolean) || '';
const sideArch = (s, only) => { const v = String(s['sd version'] || '').toLowerCase(); return (only.includes(v) && v) || archFromText(v === 'unknown' ? '' : v, only) || archFromText(s.civitai?.baseModel, only); };
export function classify({ kind, name, header, sidecar }) {
  const meta = header?.__metadata__ || {}, side = sidecar || {}, k = header ? fromKeys(kind, header) : null, only = k?.cands || ARCHES;
  let arch = k?.arch || '', how = arch && 'keys';
  if (!arch && (arch = metaArch(meta, only))) how = 'metadata';
  if (!arch && (arch = sideArch(side, only))) how = 'sidecar';
  if (!arch && (arch = archFromText(name, only))) how = 'name';
  if (!arch && k?.cands) [arch, how] = [k.cands[0], 'keys'];
  const sub = subFrom(arch, k?.sub, meta.ss_sd_model_name, meta['modelspec.architecture'], side.civitai?.baseModel, side['sd version'], name);
  return { arch, sub, how, ...(k?.cands && { cands: k.cands }) };
}

// ---------- the model folders ----------
export function readHeader(file) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const b = Buffer.alloc(8); if (fs.readSync(fd, b, 0, 8, 0) < 8) return null;
    const n = Number(b.readBigUInt64LE(0)); if (!(n > 1) || n > MAX_HEADER) return null;
    const j = Buffer.alloc(n); if (fs.readSync(fd, j, 0, n, 8) < n) return null;
    const h = JSON.parse(j.toString('utf8'));
    return h && typeof h === 'object' && !Array.isArray(h) ? h : null;
  } catch { return null; } finally { if (fd !== undefined) fs.closeSync(fd); }
}
const FOLDERS = { 'Stable-diffusion': 'ckpt', Lora: 'lora', VAE: 'vae', text_encoder: 'te' };
const EXT = /\.(safetensors|sft|gguf|ckpt|pt|pth|bin)$/i;
// { "<full path, lower case>": { kind, rel, arch, sub, how } }; arch '' = couldn't tell (Studio asks).
// extra: [[folder, kind]] Forge was given with --ckpt-dirs / --lora-dirs; their files' rel is the full path (with /).
export function scan(modelsDir, cacheFile, extra = []) {
  let cache = {}; try { cache = JSON.parse(fs.readFileSync(cacheFile, 'utf8')); } catch {}
  const out = {}, next = {}; let dirty = false;
  const walk = (dir, kind, depth, far) => {
    let list; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of list) {
      const f = path.join(dir, e.name);
      // a junction or linked folder too, as Forge follows them (os.walk followlinks); the depth limit also ends a link loop
      let isDir = e.isDirectory(); if (e.isSymbolicLink()) try { isDir = fs.statSync(f).isDirectory(); } catch { continue; }
      if (isDir) { if (depth < 3) walk(f, kind, depth + 1, far); continue; }
      if (!EXT.test(e.name)) continue;
      const side = f.replace(EXT, '.json');
      let st, sm = 0; try { st = fs.statSync(f); } catch { continue; } try { sm = fs.statSync(side).mtimeMs; } catch {}
      const id = f.toLowerCase(), c = cache[id];
      let r = c && c.v === VERSION && c.size === st.size && c.mtime === st.mtimeMs && c.sm === sm ? c.r : null;
      if (!r) {
        let sidecar = null; if (sm) try { sidecar = JSON.parse(fs.readFileSync(side, 'utf8')); } catch {}
        r = classify({ kind, name: e.name, header: /\.(safetensors|sft)$/i.test(e.name) ? readHeader(f) : null, sidecar }); dirty = true;
      }
      next[id] = { v: VERSION, size: st.size, mtime: st.mtimeMs, sm, r };
      out[id] = { kind, rel: (far ? f : path.relative(modelsDir, f)).replace(/\\/g, '/'), size: st.size, ...r };
    }
  };
  for (const [d, kind] of extra) walk(d, kind, 0, true); // first: a folder that is also one of Forge's own keeps its short rel
  for (const [d, kind] of Object.entries(FOLDERS)) walk(path.join(modelsDir, d), kind, 0);
  if (dirty || Object.keys(cache).length !== Object.keys(next).length) {
    try { fs.writeFileSync(cacheFile + '.tmp', JSON.stringify(next)); fs.renameSync(cacheFile + '.tmp', cacheFile); } catch (e) { console.warn('Could not write the model cache:', e.message); }
  }
  return out;
}

// ---------- when Studio last made a picture with each file (Settings → Models): { since, used: { rel, lower case: ms } } ----------
const lastPart = s => String(s || '').split(/[\\/]/).pop().toLowerCase();
// What one picture was made with, as keys of the files in cats (a scan()). Names as Forge takes them: a checkpoint with its sub-folder
// (a " [hash]" may follow), a LoRA by its file name without ending, a VAE / text encoder by file name, with or without ending.
export function usedKeys(cats, { models = [], prompts = [], modules = [] }) {
  const all = Object.values(cats), out = new Set(), add = c => out.add(c.rel.toLowerCase()), stem = s => lastPart(s).replace(EXT, '');
  for (const m of models) {
    const n = String(m || '').replace(/ \[[0-9a-f]+\]$/i, '').replace(/\\/g, '/').toLowerCase();
    if (!n || n === 'use same checkpoint') continue;
    const ck = all.filter(c => c.kind === 'ckpt'), exact = ck.filter(c => c.rel.toLowerCase() === 'stable-diffusion/' + n);
    const bare = s => '/' + s.replace(EXT, ''), found = exact.length ? exact : ck.filter(c => c.rel.toLowerCase().endsWith('/' + n));
    (found.length ? found : ck.filter(c => bare(c.rel.toLowerCase()).endsWith(bare(n)))).forEach(add); // an imported picture names it without its ending
  }
  const loras = new Set(prompts.flatMap(p => findLoras(p || '').map(t => lastPart(t.name.trim()))));
  const mods = new Set(modules.map(lastPart).filter(n => n && n !== 'use same choices'));
  for (const c of all) {
    if (c.kind === 'lora' && loras.has(stem(c.rel))) add(c);
    if ((c.kind === 'vae' || c.kind === 'te') && (mods.has(lastPart(c.rel)) || mods.has(stem(c.rel)))) add(c);
  }
  return [...out];
}
// The first record, from the gallery: each file's newest picture; since = the oldest picture (now when there is none).
export function seedUse(history, cats, now = Date.now()) {
  let since = now; const used = {};
  for (const h of history) {
    const t = Date.parse(h.time); if (!t) continue;
    since = Math.min(since, t);
    const modules = [...String(h.infotext || '').matchAll(/Module \d+: ([^,\n]+)/g)].map(m => m[1].trim());
    for (const k of usedKeys(cats, { models: [h.model], prompts: [h.prompt], modules })) used[k] = Math.max(used[k] || 0, t);
  }
  return { since, used };
}
// keys were used now → true when rec changed (at most one write an hour per file). Past 3000 files the longest unused go.
export function noteUse(rec, keys, now = Date.now()) {
  let changed = false;
  for (const k of keys) if (!(now - rec.used[k] < 36e5)) { rec.used[k] = now; changed = true; }
  const all = Object.entries(rec.used);
  if (all.length > 3000) { rec.used = Object.fromEntries(all.sort((a, b) => b[1] - a[1]).slice(0, 2500)); changed = true; }
  return changed;
}

// ---------- renaming a model file (Settings → Models): same folder, same extension, its sidecars follow ----------
// What is wrong with a new name (the part before the extension), '' = fine. Never fixed silently: the user retypes it.
export function nameProblem(stem) {
  if (typeof stem !== 'string' || !stem) return 'Type a name';
  if (/[<>:"/\\|?*{}]/.test(stem)) return 'A name can’t hold any of these: < > : " / \\ | ? * { }';
  if (/[\x00-\x1f\x7f]/.test(stem)) return 'A name can’t hold control characters';
  if (/^[. ]|[. ]$/.test(stem)) return 'A name can’t start or end with a dot or a space';
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(stem)) return `${stem} is a name Windows keeps for itself`;
  if (stem.length > 150) return 'At most 150 characters';
  return '';
}
// Files that belong to a model by name: a fixed list of tails after its stem (never "starts with": foo.high.safetensors is not foo's).
const IMG_TAILS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif', 'jxl', 'heif', 'mp4', 'webm'].flatMap(x => ['.' + x, '.preview.' + x]);
const TAILS = ['.json', '.api_info.json', '.civitai.info', '.html', '.txt', '.description.txt', '.yaml', ...IMG_TAILS];
export const sidecars = (names, stem) => names.filter(n => n.length > stem.length && n.slice(0, stem.length).toLowerCase() === stem.toLowerCase() && TAILS.includes(n.slice(stem.length).toLowerCase()));
const no = (msg, code) => { throw Object.assign(new Error(msg), { code }); };
// cats: a fresh scan(); rel: as the scan gave it; name: the new stem. Nothing from the request becomes a path: the file is the scan's.
// → { kind, from, to, rel, was, now, pairs: [[from, to], …] }. was / now: how Forge and presets name it (checkpoint: sub\x.safetensors;
// LoRA: its stem; VAE / text encoder: its file name).
export function planRename(cats, modelsDir, rel, name, list = fs.readdirSync) {
  const c = typeof rel === 'string' && Object.values(cats).find(x => x.rel === rel);
  if (!c) no('That file is not in Forge’s model folders any more. Press Read again.', 404);
  const why = nameProblem(name); if (why) no(why, 400);
  const from = path.join(modelsDir, ...c.rel.split('/')), dir = path.dirname(from), base = path.basename(from);
  const ext = EXT.exec(base)[0], stem = base.slice(0, -ext.length), to = path.join(dir, name + ext);
  if (name === stem) no('That is its name already', 400);
  const names = list(dir), lower = s => s.toLowerCase();
  const twin = names.some(n => lower(n) !== lower(base) && EXT.test(n) && lower(n.replace(EXT, '')) === lower(stem)); // foo.safetensors + foo.gguf: whose sidecars?
  const pairs = [[from, to], ...(twin ? [] : sidecars(names, stem).map(n => [path.join(dir, n), path.join(dir, name + n.slice(stem.length))]))];
  if (pairs.some(([, t]) => t.length > 259)) no('That name makes the path too long for Windows: pick a shorter one', 400);
  for (const [f, t] of pairs) if (names.some(n => n !== path.basename(f) && lower(n) === lower(path.basename(t)))) no(`There is already a file called ${path.basename(t)} in that folder`, 409);
  // Forge names LoRAs by stem, and VAEs and text encoders by file name, whatever their folder: those must stay one of a kind
  const others = Object.values(cats).filter(x => x !== c && (c.kind === 'lora' ? x.kind === 'lora' : c.kind !== 'ckpt' && (x.kind === 'vae' || x.kind === 'te')));
  if (others.some(x => lower(path.posix.basename(x.rel)) === lower(name + ext) || (c.kind === 'lora' && lower(path.posix.basename(x.rel).replace(EXT, '')) === lower(name))))
    no(`Another ${c.kind === 'lora' ? 'LoRA' : 'VAE or text encoder'} is already called ${name}: Forge would mix them up`, 409);
  const key = n => c.kind === 'ckpt' ? [...c.rel.split('/').slice(1, -1), n + ext].join('\\') : c.kind === 'lora' ? n : n + ext;
  return { kind: c.kind, from, to, rel: [...c.rel.split('/').slice(0, -1), name + ext].join('/'), was: key(stem), now: key(name), pairs };
}
// Delete (Settings → Models): the file and, unless a twin (foo.gguf beside foo.safetensors) shares its stem, its sidecars.
// rel may be a full path (--ckpt-dirs / --lora-dirs). → { kind, file, sides } (the sidecars' paths).
export function planDelete(cats, modelsDir, rel, list = fs.readdirSync) {
  const c = typeof rel === 'string' && Object.values(cats).find(x => x.rel === rel);
  if (!c) no('That file is not in Forge’s model folders any more. Press Read again.', 404);
  const file = path.win32.isAbsolute(c.rel) ? path.win32.resolve(c.rel) : path.join(modelsDir, ...c.rel.split('/')), dir = path.dirname(file), base = path.basename(file);
  const ext = EXT.exec(base)[0], stem = base.slice(0, -ext.length), names = list(dir), lower = s => s.toLowerCase();
  const twin = names.some(n => lower(n) !== lower(base) && EXT.test(n) && lower(n.replace(EXT, '')) === lower(stem));
  return { kind: c.kind, file, sides: twin ? [] : sidecars(names, stem).map(n => path.join(dir, n)) };
}
// Merge (the Merge tab): a, b, c are checkpoints' rel from a fresh scan(); method 'sum' (A·(1−M) + B·M) or 'diff' (A + (B − C)·M);
// name: the new file's stem (empty: Forge's own wording of the recipe). → { a, b, c (paths), method, m, name, out }. The new file goes
// into Forge's Stable-diffusion folder, never over another checkpoint there.
export function planMerge(cats, modelsDir, { a, b, c, method, m, name } = {}, list = fs.readdirSync) {
  const pick = (rel, letter) => {
    if (!rel) no(`Pick checkpoint ${letter} first`, 400);
    const x = typeof rel === 'string' && Object.values(cats).find(y => y.rel === rel && y.kind === 'ckpt');
    if (!x) no(`Checkpoint ${letter} is not in Forge’s folders any more. Press Read again.`, 404);
    return { file: path.win32.isAbsolute(x.rel) ? path.win32.resolve(x.rel) : path.join(modelsDir, ...x.rel.split('/')), stem: path.posix.basename(x.rel).replace(EXT, '') };
  };
  if (!['sum', 'diff'].includes(method)) no('Pick how to merge', 400);
  m = Number(m); if (!(m >= 0 && m <= 1)) no('The multiplier goes from 0 to 1', 400);
  const A = pick(a, 'A'), B = pick(b, 'B'), C = method === 'diff' ? pick(c, 'C') : null, r2 = x => Math.round(x * 100) / 100;
  name = typeof name === 'string' ? name.trim() : '';
  if (!name) name = method === 'sum' ? `${r2(1 - m)}(${A.stem}) + ${r2(m)}(${B.stem})` : `${A.stem} + ${r2(m)}(${B.stem} - ${C.stem})`;
  const why = nameProblem(name); if (why) no(why, 400);
  const dir = path.join(modelsDir, 'Stable-diffusion'), out = path.join(dir, name + '.safetensors'), lower = s => s.toLowerCase();
  if (out.length > 259) no('That name makes the path too long for Windows: pick a shorter one', 400);
  let names = []; try { names = list(dir); } catch {}
  if (names.some(n => EXT.test(n) && lower(n.replace(EXT, '')) === lower(name))) no(`There is already a checkpoint called ${name}: pick another name`, 409);
  return { a: A.file, b: B.file, c: C ? C.file : '', method, m, name, out };
}
// One file under both names (a case-only rename)? Asked of the file system: JS's toLowerCase is not NTFS's (the Kelvin sign K
// lower-cases to k, NTFS keeps them apart). An unknown file id (0, as on some drives) counts as two files.
export function sameFile(a, b) {
  try { const x = fs.statSync(a, { bigint: true }), y = fs.statSync(b, { bigint: true }); return x.ino !== 0n && x.ino === y.ino && x.dev === y.dev; } catch { return false; }
}
// Model file first, then its sidecars; on any failure the ones already moved go back, in reverse order. If one of those can't go
// back, a ROLLBACK error says which file now has which name (and the caller must not try again).
// ponytail: exists-then-rename race (another program could make the target in between); a no-replace move needs a native call.
export function renameFiles(pairs, exists = fs.existsSync, mv = fs.renameSync, same = sameFile) {
  const done = [];
  try {
    for (const [f, t] of pairs) {
      if (exists(t) && !same(f, t)) throw Object.assign(new Error(`${path.basename(t)} already exists`), { code: 'EEXIST' });
      mv(f, t); done.push([f, t]);
    }
  } catch (e) {
    const stuck = [];
    for (const [f, t] of done.reverse()) try { mv(t, f); } catch (b) { console.error(`Could not put back ${f}: ${b.message}`); stuck.push(`${path.basename(t)} (was ${path.basename(f)})`); }
    if (stuck.length) throw Object.assign(new Error(`Renamed only in part (${e.code || e.message}), and these could not be put back: ${stuck.join(', ')}. Give them their old names in Explorer`), { code: 'ROLLBACK', cause: e });
    throw e;
  }
}
