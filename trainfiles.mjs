// Forge Studio: what the Train a LoRA tab needs to know about each model type: OneTrainer's preset, the graphics card memory, the
// learning speeds, and (for types whose checkpoints do not hold everything) the official training files, pinned by size and
// sha256 and downloaded only when the user asks (comfy-get.mjs does the downloading). Also what is in a checkpoint's header: is it
// compressed, how many blocks does it have, and a copy with the names OneTrainer reads. Node stdlib only.
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { readHeader } from './models.mjs';

const HF = 'https://huggingface.co/';
// rates: careful, standard, fast. res: [card GB from, training size]: OneTrainer's preset for Anima says 512 so that small cards manage.
// files: [path, bytes, sha256]; main: the official model itself, needed only to train on it rather than on a checkpoint of the user's.
export const KINDS = {
  xl: { label: 'SDXL family', gb: 12, preset: 'training_presets/SDXL/#sdxl 1.0 LoRA.json', rates: [5e-5, 1e-4, 3e-4] },
  sd: { label: 'SD 1.5', gb: 8, preset: 'training_presets/SD1.5/#sd 1.5 LoRA.json', rates: [5e-5, 1e-4, 3e-4] },
  anima: { label: 'Anima', gb: 8, preset: 'training_presets/Anima/#anima LoRA.json', rates: [1.5e-5, 3e-5, 1e-4], res: [[16, 1024], [12, 768], [0, 512]],
    official: 'Anima Base 1.0 (the official one)', license: HF + 'circlestone-labs/Anima', main: 'transformer/diffusion_pytorch_model.safetensors',
    from: HF + 'circlestone-labs/Anima-Base-v1.0-Diffusers/resolve/073c3a9db359c31ad0e8aa268d15775473c2176c/', files: [
      ['scheduler/scheduler_config.json', 487, 'aedcf349fcadd5493b7dcec85827e5cfb38751c1ad7fda0d67ea5fdc08aa826b'],
      ['t5_tokenizer/tokenizer.json', 2424069, '2432e8aa83414a69884a5cbd54a68f528c042d1f30780affbefcbb85091f022e'],
      ['t5_tokenizer/tokenizer_config.json', 2439, '3b5e68830ffc0f92ddf95b0e3994991c27926e38ead3575a9a5c0e0d6e90140d'],
      ['text_conditioner/config.json', 333, '556df47c5db947e108db9b1ad8c40ee22b08b0a65bba72dd9b240ea2cd42a890'],
      ['text_conditioner/diffusion_pytorch_model.safetensors', 269339400, 'fdcf606524892e35b270b96fc8bbd8d77e615ab882675a049f6e7c2ff6b71da3'],
      ['text_encoder/config.json', 1409, '84d477d57a20538af60eb43d1d119cdf0f86fc3ca756f3458394955ec83b016a'],
      ['text_encoder/model.safetensors', 1192133232, '75e8db94adb374b61baca3d898fc2c0d5086d20689a96d4e74576546433a0526'],
      ['tokenizer/chat_template.jinja', 2427, '44d5f08f3f72b837eaad09f13a54c1f9f4eb58d75240334548b7fd52a5437fa5'],
      ['tokenizer/tokenizer.json', 11422924, '476870a1f2fb6f6a2759a6ede2383bf9d5d738f17844563b65c91965b722ae09'],
      ['tokenizer/tokenizer_config.json', 421, '6b589ccd67dac34cfd9e274864e34c819309cec98d99bb76aa1e13faf217d03e'],
      ['transformer/config.json', 728, 'bf42ca1e331067f70063e7596d33869095bf360bfb5fd3ff4cd5a36b95632aa9'],
      ['vae/config.json', 753, 'f9917414da358ab86f0f5b53975015d74fa4fc2973a7dc6a5b1bea5cf2592798'],
      ['vae/diffusion_pytorch_model.safetensors', 253806966, '0c8bc8b758c649abef9ea407b95408389a3b2f610d0d10fcb054fe171d0a8344'],
      ['transformer/diffusion_pytorch_model.safetensors', 3912877104, '81dc5915fc3c3b170684534ca11ed6c535ddea5658793a801fac53b8d5281065']] },
};
// The training size for a card (gb: null = not known: the middle one). undefined: the preset's own.
export const trainRes = (k, gb) => KINDS[k]?.res?.find(([from]) => (gb ?? 12) >= from)?.[1];
// A type's files as comfy-get.mjs wants them. main: with the official model itself.
export const filesOf = (k, main) => (KINDS[k]?.files || []).filter(([f]) => main || f !== KINDS[k].main)
  .map(([f, bytes, sha256]) => ({ kind: path.posix.join(k, path.posix.dirname(f)), name: path.posix.basename(f), bytes, sha256, url: KINDS[k].from + f }));

// ---------- a checkpoint's header ----------
// Is the model itself compressed (8-bit or smaller weights)? Training needs the full 16- or 32-bit numbers.
export const isSmall = head => Object.entries(head).some(([k, v]) => k !== '__metadata__' && ((/^(I8|I4|F8|F4)/.test(v.dtype) && (v.shape || []).length > 1) || /(^|\.)(comfy_quant|scaled_fp8|scale_weight)$/.test(k)));
// Anima's blocks (28, or 40 in the bigger merges); the small text part has blocks of its own, which do not count.
export const blocksOf = head => Object.keys(head).reduce((n, k) => { const m = /^(?:net\.|model\.diffusion_model\.|diffusion_model\.)?blocks\.(\d+)\./.exec(k); return m ? Math.max(n, +m[1] + 1) : n; }, 0);
// OneTrainer reads Anima's tensors only under the names "net.…": the same file with another beginning is copied with those names.
export const renamed = head => Object.fromEntries(Object.entries(head).filter(([k]) => k !== '__metadata__').map(([k, v]) => [k.replace(/^(model\.)?diffusion_model\.|^net\.|^(?=blocks\.|final_layer\.|t_embedd|x_embedder\.|llm_adapter\.)/, 'net.'), v]));
export async function copyRenamed(file, dest) {
  const b = Buffer.alloc(8), fd = fs.openSync(file, 'r'); try { fs.readSync(fd, b, 0, 8, 0); } finally { fs.closeSync(fd); }
  const at = 8 + Number(b.readBigUInt64LE()), head = readHeader(file); let h = JSON.stringify(renamed(head)); h += ' '.repeat(-Buffer.byteLength(h) & 7);
  const n = Buffer.alloc(8); n.writeBigUInt64LE(BigInt(Buffer.byteLength(h)));
  fs.writeFileSync(dest, Buffer.concat([n, Buffer.from(h)]));
  await pipeline(fs.createReadStream(file, { start: at, highWaterMark: 8 << 20 }), fs.createWriteStream(dest, { flags: 'a' }));
}
// What OneTrainer gets as its model for a checkpoint of a type with training files: a base folder in home (links to the official parts,
// the checkpoint's own block count) and the checkpoint, copied with other names when it needs them. files: that type's folder.
export async function prepare({ file, files, home }) {
  const head = readHeader(file); if (!head) throw new Error('the checkpoint’s file could not be read');
  const base = path.join(home, 'base'), blocks = blocksOf(head);
  if (!blocks) throw new Error('that checkpoint has no model OneTrainer can read');
  fs.mkdirSync(path.join(base, 'transformer'), { recursive: true });
  for (const d of fs.readdirSync(files, { withFileTypes: true })) if (d.isDirectory() && d.name !== 'transformer') fs.symlinkSync(path.join(files, d.name), path.join(base, d.name), 'junction');
  const cfg = JSON.parse(fs.readFileSync(path.join(files, 'transformer', 'config.json'), 'utf8'));
  fs.writeFileSync(path.join(base, 'transformer', 'config.json'), JSON.stringify({ ...cfg, num_layers: blocks }, null, 2));
  if (Object.keys(head).some(k => /^net\.blocks\./.test(k))) return { base, model: file };
  const model = path.join(base, 'model.safetensors'); await copyRenamed(file, model);
  return { base, model };
}
