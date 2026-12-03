// Forge Studio: what each model file is for (checkpoints, LoRAs, VAEs, text encoders), as one of Forge's model types
// (sd, xl, flux, klein, qwen, lumina, zit, wan, anima, pid, krea, qwen21, moss). Only the safetensors header is read: the
// first 8 bytes give the length of a JSON header that lists every tensor's name and shape; the weights are never read.
// Results are cached in model-cache.json by path, size and modified time. Node stdlib only. classify() touches no disk,
// so test.mjs feeds it headers. The key signatures follow Forge's own detection (huggingface_guess/detection.py).
import fs from 'node:fs';
import path from 'node:path';

export const ARCHES = ['sd', 'xl', 'flux', 'klein', 'qwen', 'lumina', 'zit', 'wan', 'anima', 'pid', 'krea', 'qwen21', 'moss'];
const MAX_HEADER = 100 * 1024 * 1024; // a real header is a few MB at most
const VERSION = 1;                    // bump when the rules change, so cached answers are worked out again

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
  return { arch, sub, how };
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
export function scan(modelsDir, cacheFile) {
  let cache = {}; try { cache = JSON.parse(fs.readFileSync(cacheFile, 'utf8')); } catch {}
  const out = {}, next = {}; let dirty = false;
  const walk = (dir, kind, depth) => {
    let list; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of list) {
      const f = path.join(dir, e.name);
      if (e.isDirectory()) { if (depth < 3) walk(f, kind, depth + 1); continue; }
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
      out[id] = { kind, rel: path.relative(modelsDir, f).replace(/\\/g, '/'), ...r };
    }
  };
  for (const [d, kind] of Object.entries(FOLDERS)) walk(path.join(modelsDir, d), kind, 0);
  if (dirty || Object.keys(cache).length !== Object.keys(next).length) {
    try { fs.writeFileSync(cacheFile + '.tmp', JSON.stringify(next)); fs.renameSync(cacheFile + '.tmp', cacheFile); } catch (e) { console.warn('Could not write the model cache:', e.message); }
  }
  return out;
}
