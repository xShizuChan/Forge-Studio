// Forge Studio: what the Train a LoRA tab needs to know about each model type: OneTrainer's preset, the graphics card memory, the
// learning speeds, and (for types whose checkpoints do not hold everything) the official training files, pinned by size and
// sha256 and downloaded only when the user asks (comfy-get.mjs does the downloading). Also what is in a checkpoint's header: is it
// compressed, how many blocks does it have, and a copy with the names OneTrainer reads. Node stdlib only.
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { readHeader } from './models.mjs';

const HF = 'https://huggingface.co/', DETURBO = HF + 'ostris/Z-Image-De-Turbo/resolve/9da355082d6374634080361054e712a08cc54af1/';
// rates: careful, standard, fast. res: [card GB from, training size]: OneTrainer's preset for Anima says 512 so that small cards manage.
// only: a type trained on a model made for training alone, and why (the checkpoints people use are sped-up versions). fits: what the LoRA is for.
// files: [path, bytes, sha256, from (when it is another repository)]; main: the official model itself, needed only to train on it rather than on a checkpoint of the user's.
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
  zit: { label: 'Z-Image', gb: 12, preset: 'training_presets/Z-Image/#z-image DeTurbo LoRA 16GB.json', rates: [1e-4, 3e-4, 5e-4], res: [[24, 1024], [16, 768], [0, 512]],
    only: 'Z-Image Turbo is sped up to need few steps, and training on it directly spoils that.', fits: 'Z-Image Turbo checkpoints',
    official: 'Z-Image De-Turbo (made for training)', license: HF + 'ostris/Z-Image-De-Turbo', from: HF + 'Tongyi-MAI/Z-Image-Turbo/resolve/f332072aa78be7aecdf3ee76d5c247082da564a6/', files: [
      ['scheduler/scheduler_config.json', 173, '3b979ab0956e4f5e8d02ec409ac6a4ece1555191d15bd10788fdc85fea5d13fc'],
      ['text_encoder/config.json', 726, '8ba006f74fecfaaeb392872a60f4a480e7ec9860153d2e1b769ec81f9a147f8a'],
      ['text_encoder/model-00001-of-00003.safetensors', 3957900840, '328a91d3122359d5547f9d79521205bc0a46e1f79a792dfe650e99fc2d651223'],
      ['text_encoder/model-00002-of-00003.safetensors', 3987450520, '6cd087b316306a68c562436b5492edbcf6e16c6dba3a1308279caa5a58e21ca5'],
      ['text_encoder/model-00003-of-00003.safetensors', 99630640, '7ca841ee75b9c61267c0c6148fd8d096d3d21b6d3e161256a9b878154f91fc52'],
      ['text_encoder/model.safetensors.index.json', 32819, '6dc0981b8829fead746441f68f38f24c5ca4a3a66351f652c26c6df0efc43ab2'],
      ['tokenizer/merges.txt', 1671853, '8831e4f1a044471340f7c0a83d7bd71306a5b867e95fd870f74d0c5308a904d5'],
      ['tokenizer/tokenizer.json', 11422654, 'aeb13307a71acd8fe81861d94ad54ab689df773318809eed3cbe794b4492dae4'],
      ['tokenizer/tokenizer_config.json', 9732, 'd5d09f07b48c3086c508b30d1c9114bd1189145b74e982a265350c923acd8101'],
      ['tokenizer/vocab.json', 2776833, 'ca10d7e9fb3ed18575dd1e277a2579c16d108e32f27439684afa0e10b1440910'],
      ['vae/config.json', 805, 'e80af1e64a71883a9d10c3159d2e493e5934508da57852f6a180ae6ae63b14bd'],
      ['vae/diffusion_pytorch_model.safetensors', 167666902, 'f5b59a26851551b67ae1fe58d32e76486e1e812def4696a4bea97f16604d40a3'],
      ['transformer/config.json', 584, '85e3ab69d8c122a52085f167a1f4c63a022b82dd1d7f88286dfd6b0b9cd1e81a', DETURBO],
      ['transformer/diffusion_pytorch_model-00001-of-00002.safetensors', 9973727144, '933398ba2a02d72f1f413883754f6862a817a2c14c3824b985d7899970048957', DETURBO],
      ['transformer/diffusion_pytorch_model-00002-of-00002.safetensors', 2336146728, 'e2bb7cbc7cec468ffb915b529cf248b62e6fbf6d481db231e844d46e3ff9a5b0', DETURBO],
      ['transformer/diffusion_pytorch_model.safetensors.index.json', 48969, '8edf79f7a11cc6dbc5f080f1f8bce44bfcd3c1d9a472d6724ff76b65b359fea4', DETURBO]] },
  klein: { label: 'Flux 2 Klein', gb: 12, preset: 'training_presets/Flux 2/#flux2 LoRA 16GB.json', rates: [3e-5, 1e-4, 3e-4], res: [[16, 1024], [12, 768], [0, 512]],
    only: 'Klein checkpoints are mostly sped up to need few steps, and training on one directly spoils that.', fits: 'Klein 4B checkpoints, not the bigger 9B',
    official: 'Flux 2 Klein Base 4B (made for training)', license: HF + 'black-forest-labs/FLUX.2-klein-base-4B', from: HF + 'black-forest-labs/FLUX.2-klein-base-4B/resolve/a3b4f4849157f664bdbc776fd7453c2783562f4d/', files: [
      ['scheduler/scheduler_config.json', 486, '067afb012cef64553a763447d1efd93daeffcc0123ca7e25b09f8de20b90762e'],
      ['text_encoder/config.json', 1536, '214b4c29a0d975e9fddf9994a5673f22cb2c4c5750352f9227c2c3251ebeab40'],
      ['text_encoder/model-00001-of-00002.safetensors', 4967215360, '8c0506e7f4936fa7e26183a4fd8da4e2bdbc5990ba64ae441f965d51228f36ea'],
      ['text_encoder/model-00002-of-00002.safetensors', 3077766632, '82f2bd839378541b0557bfabaf37c7d3d637071fdcb73302dedd7cf61162ce07'],
      ['text_encoder/model.safetensors.index.json', 32855, '06b3d5319b6d76d1a4a2433419180016cfd54ed62d086a5e6567a809f8c82634'],
      ['tokenizer/added_tokens.json', 707, 'c0284b582e14987fbd3d5a2cb2bd139084371ed9acbae488829a1c900833c680'],
      ['tokenizer/chat_template.jinja', 4168, 'a55ee1b1660128b7098723e0abcd92caa0788061051c62d51cbe87d9cf1974d8'],
      ['tokenizer/merges.txt', 1671853, '8831e4f1a044471340f7c0a83d7bd71306a5b867e95fd870f74d0c5308a904d5'],
      ['tokenizer/special_tokens_map.json', 613, '76862e765266b85aa9459767e33cbaf13970f327a0e88d1c65846c2ddd3a1ecd'],
      ['tokenizer/tokenizer.json', 11422654, 'aeb13307a71acd8fe81861d94ad54ab689df773318809eed3cbe794b4492dae4'],
      ['tokenizer/tokenizer_config.json', 5404, '443bfa629eb16387a12edbf92a76f6a6f10b2af3b53d87ba1550adfcf45f7fa0'],
      ['tokenizer/vocab.json', 2776833, 'ca10d7e9fb3ed18575dd1e277a2579c16d108e32f27439684afa0e10b1440910'],
      ['vae/config.json', 821, '0d6dfb69ae95a5e2ac9836284bbb63d8b38ce67b25ba2dff380752b2a10ab948'],
      ['vae/diffusion_pytorch_model.safetensors', 168120878, 'ca70d2202afe6415bdbcb8793ba8cd99fd159cfe6192381504d6c4d3036e0f04'],
      ['transformer/config.json', 531, 'c8a88c1433f24e52c01f46766c9f519e76d91d1c00bfb43fe0db2e4ed3c84d70'],
      ['transformer/diffusion_pytorch_model.safetensors', 7751109744, 'e109674697ffa1a3983126e32512f5428a9442bd8df59f9c95566ee90a473bb6']] },
};
// The training size for a card (gb: null = not known: the middle one). undefined: the preset's own.
export const trainRes = (k, gb) => KINDS[k]?.res?.find(([from]) => (gb ?? 12) >= from)?.[1];
// A type's files as comfy-get.mjs wants them. main: with the official model itself.
export const filesOf = (k, main) => (KINDS[k]?.files || []).filter(([f]) => main || f !== KINDS[k].main)
  .map(([f, bytes, sha256, from]) => ({ kind: path.posix.join(k, path.posix.dirname(f)), name: path.posix.basename(f), bytes, sha256, url: (from || KINDS[k].from) + f }));

// ---------- a checkpoint's header ----------
// Is the model itself compressed (8-bit or smaller weights)? Training needs the full 16- or 32-bit numbers.
export const isSmall = head => Object.entries(head).some(([k, v]) => k !== '__metadata__' && ((/^(I8|I4|F8|F4)/.test(v.dtype) && (v.shape || []).length > 1) || /(^|\.)(comfy_quant|scaled_fp8|scale_weight)$/.test(k)));
// Klein comes in two sizes whose LoRAs do not fit each other: true = the 9B one.
export const isKlein9 = head => Object.entries(head).some(([k, v]) => /(^|\.)(img_in|x_embedder)\.weight$/.test(k) && v.shape?.[0] === 4096);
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
