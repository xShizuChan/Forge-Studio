// Forge Studio: the video engine (ComfyUI). What gets installed and where it comes from (pinned by size and sha256),
// which graphics cards can run it, the graph templates and how they are filled in, plain-word errors, and (setup) Studio's routes
// and jobs for it. Node stdlib only.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { makeComfy } from './comfy-proc.mjs';
import { makeGetter, diskWhy } from './comfy-get.mjs';
import { videoSize } from './public/video.js';

export const COMFY_PORT = Number(process.env.COMFY_PORT || 8189);
export const MIN_DRIVER = 580; // the engine's CUDA 13 needs the R580 driver branch or newer

export const ENGINE = { version: 'v0.48.0', url: 'https://github.com/Comfy-Org/ComfyUI/releases/download/v0.48.0/ComfyUI_windows_portable_nvidia.7z',
  bytes: 2049102226, sha256: '66356e4e1bf2271f1198c52c6b4260ed6efbc7b606c951aac53df21ab41d3d08', folder: 'ComfyUI_windows_portable', unpackedBytes: 4592262618 };

// Pinned to a commit. kind = ComfyUI's model folder; forge = Forge's models\ subfolder where the same file (name and size) is used in place.
const A = 'https://huggingface.co/Comfy-Org/Wan-Animate-2/resolve/e7181fe1896b7f2ce34120d1a3663413548240d7/';
const B = 'https://huggingface.co/Comfy-Org/Wan-2.2/resolve/5df3a4a3ed0628002308022198249dbbbd045d09/split_files/'; // was Wan_2.2_ComfyUI_Repackaged (Hugging Face redirects)
export const FEATURES = {
  dance: { label: 'Copy a dance', minVram: 24, // tested by simulation on one PC (RTX 5090), 10 Dec 2026
    graph: 'dance.json',
    files: [
      { kind: 'diffusion_models', name: 'wan_animate_2_int8_convrot.safetensors', url: A + 'diffusion_models/wan_animate_2_int8_convrot.safetensors', bytes: 16653175528, sha256: '0580ecdd65e47e97c30df9670d13a6c4a131d26de5a1faf2ccc78392d5167584' },
      { kind: 'clip_vision', name: 'clip_vision_h.safetensors', url: A + 'clip_vision/clip_vision_h.safetensors', bytes: 1264219396, sha256: '64a7ef761bfccbadbaa3da77366aac4185a6c58fa5de5f589b42a65bcc21f161' },
      { kind: 'loras', name: 'lightx2v_I2V_14B_480p_cfg_step_distill_rank64_bf16.safetensors', url: A + 'loras/lightx2v_I2V_14B_480p_cfg_step_distill_rank64_bf16.safetensors', bytes: 738005744, sha256: '85c4a61c30e0497aa44b91d93a893b624708461a56fe5485183b28fa07e2dfb3' },
      { kind: 'text_encoders', name: 'umt5_xxl_fp8_e4m3fn_scaled.safetensors', url: A + 'text_encoders/umt5_xxl_fp8_e4m3fn_scaled.safetensors', bytes: 6735906897, sha256: 'c3355d30191f1f066b26d93fba017ae9809dce6c627dda5f6a66eaa651204f68', forge: 'text_encoder' },
      { kind: 'vae', name: 'wan_2.1_vae.safetensors', url: B + 'vae/wan_2.1_vae.safetensors', bytes: 253815318, sha256: '2fc39d31359a4b0a64f55876d8ff7fa8d780956ae2cb13463b0223e15148976b', forge: 'VAE' },
    ],
    // control → [node id, input name] in the graph
    map: { image: ['189', 'image'], video: ['240', 'file'], width: ['672:600', 'resize_type.width'], height: ['672:600', 'resize_type.height'],
      prompt: ['672:582', 'text'], negative: ['672:581', 'text'], seed: ['672:597', 'noise_seed'], prefix: ['246', 'filename_prefix'] } },
};

// ---------- the graphics card ----------
// The first line of nvidia-smi --query-gpu=name,memory.total,driver_version[,compute_cap] --format=csv,noheader,nounits.
export function parseSmi(text) {
  const line = String(text || '').split(/\r?\n/).map(s => s.trim()).find(Boolean);
  const p = line?.split(',').map(s => s.trim());
  if (!p || p.length < 3 || p.length > 4 || !p[0]) return null;
  const mib = Number(p[1]), cc = p[3] === undefined || p[3] === '' ? NaN : Number(p[3]);
  return { name: p[0], nvidia: true, vramGB: Number.isFinite(mib) && p[1] !== '' ? Math.round(mib / 1024) : null, driver: p[2] || null, cc: Number.isFinite(cc) ? cc : null };
}
// NVIDIA cards below compute capability 7.5 (the engine's torch starts at sm_75), by name: only for when nvidia-smi can't say.
const OLD = [/\bGT[XS]?\s*(?!16\d\d\b)\d{3,4}\b/i, /\bTITAN\b(?!\s*RTX)/i, /\bQuadro\s+(?:[PMK]?\d|GP100|GV100)/i, /\bTesla\s+(?:[PKM]\d|V100)/i, /\bMX\s*[123]\d\d\b/i, /\b\d{3}MX?\b/i];
export const oldCard = name => OLD.some(r => r.test(String(name || '')));

// → { ok, why }. gpu = { name, nvidia, vramGB, driver, cc } (unknown parts null), or null when there is no card at all.
export function gate(feature, { gpu } = {}) {
  const yours = gpu?.name || 'none found', major = parseInt(gpu?.driver, 10);
  const why = !gpu?.nvidia ? `Needs an NVIDIA graphics card (yours: ${yours}).`
    : (gpu.cc != null ? gpu.cc < 7.5 : oldCard(gpu.name)) ? `Needs a newer NVIDIA graphics card (RTX 20 series, GTX 16 series or newer; yours: ${yours}).`
    : gpu.vramGB != null && gpu.vramGB < feature.minVram ? `Needs a stronger graphics card (${feature.minVram} GB or more; yours has ${gpu.vramGB} GB).`
    : gpu.vramGB == null || !(major >= MIN_DRIVER) ? `Needs a newer NVIDIA driver (${MIN_DRIVER} or newer${gpu.driver ? `; yours is ${gpu.driver}` : ''}). Update it from nvidia.com, then restart Studio.`
    : '';
  return { ok: !why, why };
}

// ---------- graphs ----------
// A copy of the graph with values[control] set at map[control]. Controls the map doesn't have are ignored.
export function fill(graph, map, values) {
  const copy = structuredClone(graph);
  for (const [key, [node, input]] of Object.entries(map)) {
    if (!(key in values)) continue;
    if (!copy[node]?.inputs || !(input in copy[node].inputs)) throw new Error(`graph has no ${node}.${input}`);
    copy[node].inputs[input] = values[key];
  }
  return copy;
}
// The text of the extra model paths file that lets the engine use the models already in Forge's folders.
const q = s => `'${String(s).replace(/'/g, "''")}'`;
export const pathsYaml = ({ models }) => `# Lets the video engine use the models already in Forge's folders (nothing is copied).
forge:
  base_path: ${q(models)}
  text_encoders: text_encoder
  clip: text_encoder
  vae: VAE
  loras: Lora
`;

// ---------- words ----------
// One plain sentence for the page. None of these may match a rule in public\errors.js (the page runs every error through them).
export function plain(raw) {
  const t = String(raw?.message ?? raw ?? '');
  if (/out of memory|OutOfMemoryError|Allocation on device/i.test(t)) return 'The graphics card ran short of memory for this video. Close other programs that use it, or try fewer seconds.';
  if (/moov atom|Invalid data found|could not (?:open|read|decode)|failed to (?:open|decode)|error (?:opening|reading)|cannot (?:open|read|decode)/i.test(t)) return 'The video engine could not read the dance video. Try another clip (MP4 works best).';
  if (/validation|not in list|not found|missing|no such file|FileNotFound/i.test(t)) return 'The video engine is missing a file it needs. Open Settings → Video engine and set this feature up again.';
  return 'The video engine hit a problem. Open Settings → Video engine → Open log for details.';
}

// From `ffmpeg -i <file>` (its stderr): { w, h, fps, secs, audio }. Numbers are null when ffmpeg didn't say. server.mjs has no helper for this.
export function probeParse(stderr) {
  const s = String(stderr || ''), num = m => m ? Number(m[1]) : null;
  const d = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(s), v = /Stream #[^\n]*Video:[^\n]*/.exec(s)?.[0] || '', size = /,\s*(\d{2,5})x(\d{2,5})\b/.exec(v);
  // a phone video filmed upright is stored on its side with a rotation flag, and ffmpeg turns it upright when it reads it: its size swaps
  const rest = v ? s.slice(s.indexOf(v)).split(/\n\s*Stream #/)[0] : '', rot = /rotation of (-?\d+(?:\.\d+)?)/.exec(rest) || /\brotate\s*:\s*(-?\d+)/.exec(rest);
  const side = !!rot && Math.abs(Math.round(+rot[1])) % 180 === 90, [w, h] = !size ? [null, null] : side ? [+size[2], +size[1]] : [+size[1], +size[2]];
  return { w, h, fps: num(/([\d.]+)\s*fps/.exec(v)) ?? num(/([\d.]+)\s*tbr/.exec(v)),
    secs: d ? +d[1] * 3600 + +d[2] * 60 + +d[3] : null, audio: /Stream #[^\n]*Audio:/.test(s) };
}

// ---------- the server part: routes, the card check, one job at a time (server.mjs hooks H10-H19) ----------
const GB = 1e9, SPARE = 2 * GB, UPLOAD_MAX = 500 * 2 ** 20, IMAGE_MAX = 30 * 2 ** 20, BODY_MAX = 45e6, HELD_MAX = 2 ** 30, IDLE_MS = 30e3;
const allFiles = () => Object.values(FEATURES).flatMap(f => f.files); // every file Studio may download (Remove everything)
const UPLOADS_KEPT = 5, HUNG_MS = 60e3, JOB_MAX_MS = 60 * 60e3; // a 10 s clip takes about 5 minutes
// 480p only (10 Dec 2026): a real test made 720p dance clips take over an hour, even on an RTX 5090.
export const SECONDS = [3, 5, 8, 10], RES = ['480p'];
// Upload kinds: extension → the types a browser may declare for it ('' and application/octet-stream: it didn't know).
export const UPLOAD_TYPES = {
  video: { mp4: ['video/mp4'], webm: ['video/webm'], mov: ['video/quicktime'], mkv: ['video/x-matroska', 'video/mkv'], avi: ['video/x-msvideo', 'video/avi'] },
  audio: { mp3: ['audio/mpeg', 'audio/mp3'], wav: ['audio/wav', 'audio/x-wav', 'audio/wave', 'audio/vnd.wave'], m4a: ['audio/mp4', 'audio/x-m4a'], aac: ['audio/aac', 'audio/x-aac'], flac: ['audio/flac', 'audio/x-flac'], ogg: ['audio/ogg'] },
};
// What the page can see. Checked in test.mjs against public\errors.js.
export const SAY = {
  busy: 'A video is already being made. Wait until it is finished, then try again.',
  forgeBusy: 'A picture is being made. Wait until it is finished, then try again.',
  setup: label => `${label} needs a one-time setup first. Open Settings → Video engine.`,
  feature: 'Studio does not know that video option.',
  clip: 'Add a dance video first.',
  gone: 'The dance video is gone (Studio was restarted, or newer videos replaced it). Add it again.',
  image: 'Add a start picture first (PNG, JPEG or WebP).',
  bigImage: 'The start picture is too big: 30 MB at most.',
  badClip: 'Studio could not read the dance video. Try another clip (MP4 works best).',
  noVideo: 'The video engine finished without a video. Open Settings → Video engine → Open log for details.',
  tooLong: 'The video took more than an hour, so Studio stopped it. Try fewer seconds.',
  big: 'That file is too big: 500 MB at most.',
  empty: 'That file is empty.',
  type: kind => kind === 'audio' ? 'Studio can’t use that kind of file. Use an MP3, WAV, M4A, AAC, FLAC or OGG file.' : 'Studio can’t use that kind of file. Use an MP4, WebM, MOV, MKV or AVI video.',
  downloading: 'A download is already running. Wait until it is finished, or cancel it.',
  cancelFirst: 'Cancel the download first.',
  waitVideo: 'Wait until the video is finished.',
  dirBusy: 'Wait until the download or the video is finished, then change the folder.',
  dirUsed: 'Select Remove everything first: the video engine is installed in the current folder.',
  dirLocal: 'Pick a folder on a drive of this PC, like D:\\Video engine.',
  dirForge: 'Pick a folder outside Forge’s folder.',
  dirUnsaved: 'Pick a folder outside Studio’s unsaved folder.',
  dirFull: 'Pick an empty folder (or a new one): that one already has files in it.',
  dirBad: 'Studio can’t use that folder. Pick another one.',
  prep: 'Getting the dance video ready…',
  starting: 'Starting the video engine…',
  loading: 'Loading models…',
  reading: 'Reading the dance video…',
  making: 'Making frames…',
  part: (n, of) => `Making frames, part ${n} of ${Math.max(n, of)}…`,
  saving: 'Saving the video…',
  handBack: 'Handing the graphics card back…',
  stopping: 'Stopping…',
};
const no = (msg, code = 409) => { throw Object.assign(new Error(msg), { code }); };
const later = msg => { throw Object.assign(new Error(msg), { code: 409, wait: true }); }; // busy for now: a queued job waits and tries again (app.js run)
const wipe = d => { try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 3 }); } catch (e) { console.error(`Could not delete ${d}: ${e.message}`); } };

// The extension for an upload, or null: from the allowlist, and matching the type the browser declared (when it declared one).
export function uploadExt(kind, ext, type) {
  const list = Object.hasOwn(UPLOAD_TYPES, kind) ? UPLOAD_TYPES[kind] : null, e = String(ext || '').toLowerCase().replace(/^\./, ''), t = String(type || '').split(';')[0].trim().toLowerCase();
  if (!list || !Object.hasOwn(list, e)) return null;
  return !t || t === 'application/octet-stream' || list[e].includes(t) ? e : null;
}
// A data URL from the page → { buf, ext } when it really is a PNG, JPEG or WebP of 30 MB at most.
export function imageOf(url) {
  const b64 = /^data:image\/(?:png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(typeof url === 'string' ? url : '')?.[1];
  if (!b64) no(SAY.image, 400);
  if (b64.length * 0.75 > IMAGE_MAX + 4) no(SAY.bigImage, 413);
  const buf = Buffer.from(b64, 'base64');
  const ext = buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? 'png' : buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff ? 'jpg'
    : buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP' ? 'webp' : '';
  if (!ext) no(SAY.image, 400);
  if (buf.length > IMAGE_MAX) no(SAY.bigImage, 413);
  return { buf, ext };
}
const UP_ID = new RegExp(`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.(${Object.keys(UPLOAD_TYPES.video).join('|')})$`);
const text = (v, max = 5000) => typeof v === 'string' ? v.slice(0, max) : '';
// The page's /studio/comfy/run body, checked. seed: payload.seed (the page's run() writes it there); -1 or none: Studio picks one.
export function runBody(b, pick = () => crypto.randomInt(2 ** 48 - 1)) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) no(SAY.feature, 400);
  if (!Object.hasOwn(FEATURES, b.feature)) no(SAY.feature, 400);
  if (typeof b.video !== 'string' || !UP_ID.test(b.video)) no(SAY.clip, 400);
  const s = b.payload?.seed;
  return { feature: b.feature, video: b.video, image: imageOf(b.image), seconds: SECONDS.includes(b.seconds) ? b.seconds : 5, res: RES.includes(b.res) ? b.res : '480p',
    prompt: text(b.prompt).trim(), negative: text(b.negative).trim(), seed: Number.isSafeInteger(s) && s >= 0 ? s : pick(), priv: b.priv === true, preset: text(b.preset, 100) || 'custom' };
}
// How many parts the dance graph makes for a clip of n frames (81 frames a part, one frame shared: nodes 672:635 / 672:636).
export const partsFor = n => n > 1 ? 1 + Math.floor((n - 2) / 80) : 1;
// ffmpeg: the dance video trimmed to secs, at most 30 fps, scaled to cover w × h (the graph crops the rest), H.264 + AAC.
export const normArgs = ({ src, out, secs, fps, w, h }) => ['-hide_banner', '-loglevel', 'error', '-y', '-i', src, '-t', String(secs), '-map', '0:v:0', '-map', '0:a:0?',
  '-vf', `fps=${fps},scale=${w}:${h}:force_original_aspect_ratio=increase:force_divisible_by=2`, '-c:v', 'libx264', '-crf', '18', '-preset', 'fast', '-pix_fmt', 'yuv420p',
  '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', out];
// A folder the page asked for as the install folder → [the resolved path, ''] or [null, why]. list: fs.readdirSync (throws ENOENT when it isn't there).
export function dirCheck(d, { forge, unsaved, list = fs.readdirSync }) {
  if (typeof d !== 'string' || d.includes('\0') || !/^[a-z]:[\\/]/i.test(d.trim())) return [null, SAY.dirLocal];
  const r = path.win32.resolve(d.trim()), under = (a, b) => { const x = path.win32.relative(a.toLowerCase(), b.toLowerCase()); return !x || (!x.startsWith('..') && !path.win32.isAbsolute(x)); };
  if (!/^[a-z]:\\/i.test(r)) return [null, SAY.dirLocal];
  if (path.win32.parse(r).root === r || /[. ](?:\\|$)/.test(r)) return [null, SAY.dirLocal]; // a drive root; a name ending in a dot or space (Windows drops them)
  if (forge && (under(forge, r) || under(r, forge))) return [null, SAY.dirForge];
  if (under(unsaved, r) || under(r, unsaved)) return [null, SAY.dirUnsaved];
  try { if (list(r).length) return [null, SAY.dirFull]; } catch (e) { if (e.code !== 'ENOENT') return [null, SAY.dirBad]; }
  return [r, ''];
}
// Uploads: only the newest few files in dir stay (by time written), and never keep (the running job's clip). The newest stays
// even with an older clock on it: queued jobs share an upload, and the page uploads a clip once, when it is dropped.
export function pruneUploads(dir, keep, n = UPLOADS_KEPT) {
  let files = []; try { files = fs.readdirSync(dir).map(f => { try { return [f, fs.statSync(path.join(dir, f)).mtimeMs]; } catch { return null; } }).filter(Boolean); } catch { return; }
  for (const [f] of files.sort((a, b) => b[1] - a[1]).slice(n)) if (f !== keep) wipe(path.join(dir, f));
}
// The page's Forge progress poll, answered from a running job (app.js progress() reads progress, eta_relative, state.sampling_step /
// sampling_steps, current_image; textinfo is the step text). Without step events (no WebSocket) the text goes by time.
export function progressOf(job, now = Date.now()) {
  if (!job) return { progress: 0, eta_relative: 0, state: { job_count: 0, sampling_step: 0, sampling_steps: 0 }, current_image: null, textinfo: '' };
  const of = Math.max(job.parts, job.part), frac = job.part ? (job.part - 1 + (job.max ? job.value / job.max : 0)) / of : 0;
  const step = job.sent && !job.live && job.step === SAY.loading ? (now - job.sent < 30e3 ? SAY.loading : SAY.making) : job.step;
  return { progress: Math.min(0.99, frac), eta_relative: 0, state: { job: 'comfy', job_count: 1, sampling_step: job.value, sampling_steps: job.max, interrupted: !!job.stopped, skipped: false },
    current_image: null, textinfo: step };
}
// One message from the engine's WebSocket → the job's step text and progress. graph: the filled graph (node id → class_type).
// Inside the graph's loop the engine names a node "<loop id>.<n>.<n>.<iteration>_<node id>" (672:642.0.0.1_672:597).
const LOADERS = /Loader|TextEncode|VisionEncode/;
export function track(job, graph, m) {
  const d = m?.data || {}, cls = id => graph[String(id).replace(/^.*_/, '')]?.class_type || '';
  if (m?.type === 'executing' && d.node != null) {
    const c = cls(d.display_node ?? d.node);
    if (LOADERS.test(c)) job.step = SAY.loading;
    else if (c === 'LoadVideo') job.step = SAY.reading;
    else if (c === 'SaveVideo' || c === 'CreateVideo') job.step = SAY.saving;
  } else if (m?.type === 'progress' && cls(d.node) === 'SamplerCustom' && d.max > 0) {
    if (!job.part || d.value < job.value) job.part++;
    job.value = d.value; job.max = d.max; job.step = SAY.part(job.part, job.parts);
  }
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
const fsize = f => { try { return fs.statSync(f).size; } catch { return -1; } };
const readCapped = (req, cap) => new Promise((ok, bad) => {
  const c = []; let n = 0;
  req.on('data', x => { n += x.length; if (n > cap) { bad(Object.assign(new Error(SAY.bigImage), { code: 413 })); req.destroy(); } else c.push(x); });
  req.on('end', () => ok(Buffer.concat(c))); req.on('error', bad);
});
const run = (exe, args, timeout = 15e3) => new Promise((ok, bad) => execFile(exe, args, { windowsHide: true, timeout }, (e, out) => e ? bad(e) : ok(out)));
const PS = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');

// root: Studio's folder. unsaved / incogDir: where results go (server.mjs UNSAVED / INCOG). getDir / setDir: settings.comfyDir.
// forge(method, path, body): Forge's API. forgeBusy(): truthy while Forge can't lend the card (a string says why). ffmpeg(args): server.mjs's helper.
// addClip(o): server.mjs's gallery entry for a finished clip (H12). incognito(): Studio's incognito switch.
export function setup({ root, unsaved, incogDir, forgeDir, getDir, setDir, forge, forgeBusy, ffmpeg, ffmpegPath = 'ffmpeg', ffmpegWhy = () => '', addClip, incognito, log = console.log }) {
  const W = path.join(unsaved, 'comfy'), UP = path.join(W, 'up'), IN = path.join(W, 'in'), OUT = path.join(W, 'out'), TEMP = path.join(W, 'temp');
  const paths = { yaml: path.join(W, 'paths.yaml'), input: IN, output: OUT, temp: W }; // the engine puts its temp files in W\temp
  const CID = crypto.randomUUID(); // client_id on every /prompt (without one the engine writes a user\used_headlessly marker)
  let dir, getter, proc, job = null, settingUp = null, gpuP = null, idle = null;
  const use = d => { dir = path.resolve(d); getter = makeGetter({ dir, log }); proc = makeComfy({ root, dir, port: COMFY_PORT, paths, log }); };
  use(getDir());

  // ---------- the card: read once a session ----------
  async function readGpu() {
    if (process.env.COMFY_FAKE_GPU) return parseSmi(process.env.COMFY_FAKE_GPU);
    const q = f => run('nvidia-smi', [`--query-gpu=${f}`, '--format=csv,noheader,nounits']).then(parseSmi);
    const smi = await q('name,memory.total,driver_version,compute_cap').catch(() => null) || await q('name,memory.total,driver_version').catch(() => null);
    if (smi) return smi;
    const names = String(await run(PS, ['-NoProfile', '-NonInteractive', '-Command', 'Get-CimInstance Win32_VideoController | ForEach-Object Name']).catch(() => ''))
      .split(/\r?\n/).map(s => s.trim()).filter(Boolean), nv = names.find(n => /nvidia/i.test(n));
    return nv ? { name: nv, nvidia: true, vramGB: null, driver: null, cc: null } : names.length ? { name: names.join(', '), nvidia: false, vramGB: null, driver: null, cc: null } : null;
  }
  const gpu = () => gpuP ||= readGpu();

  // ---------- what is installed ----------
  const forgeHas = f => !!f.forge && fsize(path.join(forgeDir(), 'models', f.forge, f.name)) === f.bytes; // used in place (paths.yaml)
  const missing = feat => feat.files.filter(f => !getter.have(f) && !forgeHas(f));
  const engineOk = () => getter.engineReady(ENGINE);
  const ready = feat => engineOk() && !missing(feat).length;
  const sum = list => list.reduce((s, f) => s + f.bytes, 0);
  function disk() { // free bytes on the install folder's drive, from the nearest folder that exists
    let d = dir; while (!fs.existsSync(d) && path.dirname(d) !== d) d = path.dirname(d);
    const drive = path.parse(dir).root.replace(/[\\/]+$/, '');
    try { const s = fs.statfsSync(d); return { drive, freeBytes: s.bavail * s.bsize }; } catch { return { drive, freeBytes: null }; }
  }
  const featureOf = k => Object.hasOwn(FEATURES, k) ? FEATURES[k] : no(SAY.feature, 400);

  async function status() {
    const g = await gpu();
    return {
      gpu: g, dir, ...disk(), engine: { state: proc.state(), why: proc.why(), installed: engineOk(), version: ENGINE.version },
      setup: { ...getter.state(), feature: settingUp },
      features: Object.fromEntries(Object.entries(FEATURES).map(([k, f]) => [k, { label: f.label, ...gate(f, { gpu: g }), ready: ready(f),
        needBytes: getter.toFetch(ENGINE, missing(f)), sizeBytes: sum(f.files) }])),
      job: job && { feature: job.feature, step: progressOf(job).textinfo, started: job.t0 },
    };
  }

  // ---------- setup and removal ----------
  async function setUp({ feature }) {
    const feat = featureOf(feature), { ok, why } = gate(feat, { gpu: await gpu() });
    if (!ok) no(why);
    if (settingUp || getter.state().busy) no(SAY.downloading);
    const files = missing(feat), need = getter.toFetch(ENGINE, files) + (engineOk() ? 0 : ENGINE.unpackedBytes);
    if (!files.length && engineOk()) return status(); // a whole .part (Studio closed while it was checked) still needs its check: not done yet
    const { drive, freeBytes } = disk(), full = need > 0 && freeBytes != null && diskWhy(need + SPARE, freeBytes, drive);
    if (full) no(full);
    settingUp = feature;
    (async () => { await getter.installEngine(ENGINE); await getter.getFiles(feature, missing(feat)); })()
      .catch(e => log(`Video engine setup: ${e.message}`)).finally(() => { settingUp = null; });
    return status();
  }
  async function remove({ feature, all }) {
    if (job) no(SAY.waitVideo);
    if (settingUp || getter.state().busy) no(SAY.cancelFirst);
    const feat = all === true ? null : featureOf(feature);
    await proc.stop(); // the engine holds the model files open
    if (!feat) getter.removeAll(ENGINE, allFiles());
    else {
      const id = f => `${f.kind}/${f.name}`, used = new Set(Object.values(FEATURES).filter(f => f !== feat && ready(f)).flatMap(f => f.files.map(id)));
      getter.removeFiles(feat.files.filter(f => !used.has(id(f)))); // Studio's own copies only: Forge's files are never touched
    }
    return status();
  }
  async function changeDir({ dir: want }) {
    if (job || settingUp || getter.state().busy) no(SAY.dirBusy);
    if (getter.left(ENGINE, allFiles())) no(SAY.dirUsed); // only Studio's own files block it: anything else there is the user's and stays
    const [d, why] = dirCheck(want, { forge: forgeDir(), unsaved });
    if (why) no(why);
    try { fs.mkdirSync(d, { recursive: true }); } catch { no(SAY.dirBad); }
    await proc.stop(); setDir(d); use(d);
    return status();
  }

  // ---------- uploads: kept in up\ until Studio closes, so queued jobs can share one ----------
  async function upload(url, req) {
    const kind = url.searchParams.get('kind'), ext = uploadExt(kind, url.searchParams.get('ext'), req.headers['content-type']);
    if (!ext) no(SAY.type(kind), 400);
    if (Number(req.headers['content-length']) > UPLOAD_MAX) no(SAY.big, 413);
    fs.mkdirSync(UP, { recursive: true });
    const id = `${crypto.randomUUID()}.${ext}`, f = path.join(UP, id);
    let n = 0;
    try {
      await pipeline(req, async function* (src) { for await (const c of src) { n += c.length; if (n > UPLOAD_MAX) no(SAY.big, 413); yield c; } }, fs.createWriteStream(f));
      if (!n) no(SAY.empty, 400);
    } catch (e) { wipe(f); throw e; }
    pruneUploads(UP, job?.video);
    return { id };
  }

  // ---------- the engine's API (never with the page's Origin: the engine answers 403 when Origin and Host disagree) ----------
  async function call(method, p, body, ms = 30e3) {
    const r = await fetch(proc.url + p, { method, ...(body && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), signal: AbortSignal.timeout(ms) });
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {}
    if (!r.ok) throw new Error(`engine ${r.status}: ${t.slice(0, 2000)}`);
    return j;
  }
  // The card's free memory as the engine sees it (system_stats devices[0].vram_free: the whole card, every program). torch_vram_total
  // won't do: the engine keeps model weights outside torch's own allocator (its "DynamicVRAM"), so that stays small while it holds GBs.
  const vramFree = () => call('GET', '/system_stats', null, 3000).then(s => s?.devices?.[0]?.vram_free ?? null, () => null);
  // After every job: forget it, unload, and wait up to 10 s until the card has its free memory from before the job back (base, read
  // just before the job went in; 1 GB of slack for other programs). Otherwise end the engine, which always frees the card.
  async function handBack(base) {
    await call('POST', '/history', { clear: true }).catch(() => {});
    await call('POST', '/free', { unload_models: true, free_memory: true }).catch(() => {});
    if (base == null) return; // no job went in: the engine holds no models
    for (const end = Date.now() + 10e3; Date.now() < end; await sleep(500)) {
      const free = await vramFree();
      if (free != null && free >= base - HELD_MAX) return;
    }
    log('The video engine kept its graphics card memory after the job: stopping it');
    await proc.stop();
  }
  const probe = f => new Promise(ok => execFile(ffmpegPath, ['-hide_banner', '-i', f], { windowsHide: true, timeout: 60e3 }, (e, out, err) => ok(probeParse(err))));
  function watch(me, graph) { // step text from the engine's WebSocket (Node 22+); resolves once it is open (2 s at most)
    if (!globalThis.WebSocket) return Promise.resolve(null);
    const ws = new WebSocket(`${proc.url.replace(/^http/, 'ws')}/ws?clientId=${CID}`);
    ws.onmessage = ev => { if (typeof ev.data !== 'string' || job !== me) return; try { track(me, graph, JSON.parse(ev.data)); me.live = true; } catch {} };
    return new Promise(ok => { ws.onopen = () => ok(ws); ws.onerror = () => ok(ws); setTimeout(() => ok(ws), 2000); });
  }

  // ---------- one job: POST /studio/comfy/run → [entry], or [] when stopped ----------
  async function runJob(req) {
    if (job) later(SAY.busy);
    const fb = forgeBusy(); if (fb) later(typeof fb === 'string' ? fb : SAY.forgeBusy); // a string: server.mjs says why (Forge starting, a LoRA training)
    clearTimeout(idle);
    const me = job = { feature: null, step: SAY.prep, t0: Date.now(), part: 0, parts: 1, value: 0, max: 0, stopped: false, live: false, sent: 0 };
    let ws = null, base = null;
    try {
      const raw = await readCapped(req, BODY_MAX); // first: a request that is cut off while Forge is asked would never end, and block every job after it
      const fp = await Promise.race([forge('GET', '/sdapi/v1/progress?skip_current_image=true'), sleep(3000)]).catch(() => null);
      if (fp?.state?.job_count > 0) later(SAY.forgeBusy); // a picture from Forge's own page, or another program
      const b = runBody(JSON.parse(raw.toString('utf8') || '{}')), feat = FEATURES[b.feature];
      me.feature = b.feature; me.video = b.video; // pruneUploads leaves this clip alone
      const { ok, why } = gate(feat, { gpu: await gpu() });
      if (!ok) no(why);
      if (!ready(feat)) no(SAY.setup(feat.label));
      const src = path.join(UP, b.video), noFf = ffmpegWhy();
      if (!fs.existsSync(src)) no(SAY.gone);
      if (noFf) no(noFf);
      const priv = !!incognito() || b.priv, key = crypto.randomUUID();
      await forge('POST', '/sdapi/v1/unload-checkpoint').catch(() => {}); // Forge lets go of the card; its model choice stays
      // the inputs, in the engine's input folder
      const a = await probe(src);
      if (!a.w || !a.h) no(SAY.badClip, 400);
      const [w, h] = videoSize(b.res, 'auto', a.w / a.h), clip = key + '.mp4', img = `${key}.${b.image.ext}`;
      fs.mkdirSync(IN, { recursive: true }); fs.mkdirSync(OUT, { recursive: true });
      await ffmpeg(normArgs({ src, out: path.join(IN, clip), secs: b.seconds, fps: Math.min(30, a.fps || 30), w, h })).catch(e => { if (!priv) log(`Could not prepare the dance video: ${e.message}`); no(SAY.badClip, 400); });
      const n = await probe(path.join(IN, clip));
      me.parts = partsFor(Math.round((n.secs || b.seconds) * (n.fps || 30)));
      fs.writeFileSync(path.join(IN, img), b.image.buf);
      if (me.stopped) return [];
      // the engine
      me.step = SAY.starting; proc.quiet(priv);
      fs.writeFileSync(paths.yaml, pathsYaml({ models: path.join(forgeDir(), 'models') }));
      await proc.start();
      if (me.stopped) return [];
      const graph = fill(JSON.parse(fs.readFileSync(new URL(`./comfy-graphs/${feat.graph}`, import.meta.url), 'utf8')), feat.map, {
        image: img, video: clip, width: w, height: h, seed: b.seed, prefix: `studio/${key}`, ...(b.prompt && { prompt: b.prompt }), ...(b.negative && { negative: b.negative }) });
      ws = await watch(me, graph);
      if (me.stopped) return [];
      me.step = SAY.loading; base = await vramFree();
      if (me.stopped) return [];
      const id = (await call('POST', '/prompt', { prompt: graph, client_id: CID }).catch(e => { if (!priv) log(`The video engine refused the job: ${e.message}`); throw new Error(plain(e)); }))?.prompt_id;
      me.sent = Date.now();
      if (me.stopped) await cancel(); // Stop came while the job was on its way, when the engine had nothing to stop yet
      for (;;) { // the job's history entry appears when it ends (done, failed or stopped)
        await sleep(1000);
        if (proc.state() !== 'ready') throw new Error(proc.why() || plain(''));
        if (Date.now() - me.t0 > JOB_MAX_MS && !me.stopped) { log('The video took more than an hour: stopping the video engine'); await proc.stop(); throw new Error(SAY.tooLong); }
        const h = (await call('GET', `/history/${id}`, null, 10e3).catch(() => null))?.[id];
        if (h?.status?.status_str === 'error' || (h && me.stopped)) {
          if (me.stopped) return [];
          const err = h.status.messages?.find(m => m[0] === 'execution_error')?.[1] || {};
          if (!priv) log(`The video engine failed: ${err.exception_type || ''} ${err.exception_message || ''}`);
          throw new Error(plain(`${err.exception_type || ''} ${err.exception_message || ''}`));
        }
        if (h?.status?.completed) break;
        if (me.stopped) { const q = await call('GET', '/queue', null, 3000).catch(() => null); if (q && !q.queue_running?.length && !q.queue_pending?.length) return []; }
      }
      // the result, by its name, into the gallery
      me.step = SAY.saving;
      const name = (() => { try { return fs.readdirSync(path.join(OUT, 'studio')).find(f => f.startsWith(key) && /\.mp4$/i.test(f)); } catch {} })();
      if (!name) throw new Error(SAY.noVideo);
      const date = new Date(), into = priv ? incogDir : unsaved, file = path.join(into, `${date.getTime()}.mp4`), poster = file.replace(/\.mp4$/i, '.poster.png');
      fs.mkdirSync(into, { recursive: true });
      fs.renameSync(path.join(OUT, 'studio', name), file);
      const o = await probe(file);
      // no poster: the clip goes too, or it would stay in unsaved\ with no gallery entry (private ones are wiped anyway)
      await ffmpeg(['-hide_banner', '-loglevel', 'error', '-y', '-i', file, '-frames:v', '1', poster]).catch(e => { if (!priv) { wipe(file); wipe(poster); } throw e; });
      return [addClip({ file, date, frames: Math.round((o.secs || 0) * (o.fps || 0)), fps: o.fps, w: o.w, h: o.h, vmode: b.feature, preset: b.preset, seed: b.seed,
        model: feat.files[0].name.replace(/\.safetensors$/, ''), prompt: b.prompt, negative: b.negative, infotext: '', priv, ...(o.audio && { sound: true }) })];
    } catch (e) {
      if (me.stopped && !e.code) return [];
      throw e;
    } finally {
      ws?.close();
      if (proc.state() === 'ready') { me.step = SAY.handBack; await handBack(base); }
      // ponytail: even unloaded, the idle engine keeps about 0.7-0.9 GB of the card (its CUDA context), so it ends 30 s after the last
      // job; queued clips that follow at once skip the restart. Keep it longer if restarts (about 15 s) start to bite.
      idle = setTimeout(() => { if (!job) proc.stop().catch(() => {}); }, IDLE_MS);
      for (const d of [IN, OUT, TEMP]) wipe(d);
      proc.quiet(false);
      if (job === me) job = null;
    }
  }
  // Stop (the page's Forge interrupt / skip while a job runs): the engine stops the job and drops the queue. An engine that hangs
  // in a node can't do that: still there 60 s later, the engine is ended, and the job's loop ends through its error path.
  async function stopJob() {
    const me = job; if (!me || me.stopped) return;
    me.stopped = true; me.step = SAY.stopping;
    setTimeout(() => { if (job === me) { log('The video engine did not stop the job within 60 seconds: ending it'); proc.stop().catch(() => {}); } }, HUNG_MS).unref();
    if (['starting', 'stopping'].includes(proc.state())) return void proc.stop().catch(() => {}); // an engine on its way: it is not started
    if (proc.state() === 'ready') await cancel();
  }
  // The engine drops the running job and its queue.
  async function cancel() { await call('POST', '/interrupt', {}, 5000).catch(() => {}); await call('POST', '/queue', { clear: true }, 5000).catch(() => {}); }

  async function route(url, req) {
    const p = url.pathname.replace(/^\/studio\/comfy\/?/, ''), post = req.method === 'POST';
    if (!p && !post) return status();
    if (p === 'log' && !post) return { log: proc.logTail(Math.min(1000, Math.max(1, parseInt(url.searchParams.get('lines'), 10) || 200))) };
    if (!post) return null;
    if (p === 'upload') return upload(url, req);
    if (p === 'run') return runJob(req);
    const body = JSON.parse((await readCapped(req, 1e5)).toString('utf8') || '{}');
    if (p === 'setup') return setUp(body);
    if (p === 'setup/cancel') { getter.cancel(); return status(); }
    if (p === 'remove') return remove(body);
    if (p === 'dir') return changeDir(body);
    return null;
  }

  return {
    route,
    making: () => job ? 1 : 0, // server.mjs making(): a running job counts like a picture
    // An uploaded file's path by its id (server.mjs join: the song), or null.
    upFile(id) { const f = typeof id === 'string' && /^[0-9a-f-]{36}\.\w+$/.test(id) && path.join(UP, id); return f && fs.existsSync(f) ? f : null; },
    busy: () => !!settingUp || getter.state().busy, // a download: Studio waits for it before closing by itself
    // server.mjs's /sdapi/v1/progress, /interrupt and /skip while a job runs
    forgeAnswer(p) { if (p.endsWith('/progress')) return progressOf(job); stopJob(); return {}; },
    // At start: the working folder goes (uploads too), and an engine left over from a crash of Studio.
    async init() { wipe(W); await proc.init(); },
    // Quit: the job stops, the engine ends (10 s at most), the working folder goes.
    async stop() { await stopJob(); await proc.stop(); wipe(W); },
    // A signal (Ctrl+C, the console's X): no time for anything slow. Only Studio's own live engine is ended (comfy-proc.mjs).
    stopSync() {
      try { proc.stopSync(); } catch {}
      wipe(W);
    },
  };
}
