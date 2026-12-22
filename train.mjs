// Forge Studio: the Train a LoRA tab (server side). OneTrainer (a separate free program) does the training; Studio finds it, never
// installs it, and runs its own command line: scripts\train.py with one of OneTrainer's built-in LoRA presets plus a small config of
// Studio's (train\<number>\config.json, concepts.json in Studio's folder, a new folder per run). Which model types, and what they need: trainfiles.mjs. The finished file
// is moved into Forge's Lora folder (never over a LoRA that is there) with a sidecar that names its trigger word, and up to three earlier
// versions beside it (<name>-e04), until the user picks the best one. Node stdlib only.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { spawn } from 'node:child_process';
import { cleanLog } from './forge-proc.mjs';
import { nameProblem, readHeader, renameFiles, sameFile, sidecars } from './models.mjs';
import { trainProgress, trainSteps, trainLeft, versionPlan, versionEpoch, versionClash } from './public/train.js';
import { captionOf } from './public/picmath.js';
import { VISION } from './ollama.mjs';
import { looksOf } from './picindex.mjs';
import { makeGetter } from './comfy-get.mjs';
import { KINDS, filesOf, trainRes, isSmall, isKlein9, fluxWhy, presetOf, blocksOf, prepare, prepareKrea, prepareFlux } from './trainfiles.mjs';
export { trainProgress, trainSteps };

const no = (msg, code = 400) => Object.assign(new Error(msg), { code });
export const RANKS = [4, 8, 16, 32, 64];
const PICS = /\.(png|jpe?g|webp)$/i;
// As server.mjs localPath: an absolute path on a drive letter, never \\server\… (touching one makes Windows log in to that host).
const localPath = f => typeof f === 'string' && !f.includes('\0') && /^[a-z]:[\\/]/i.test(f) && /^[a-z]:\\/i.test(path.win32.resolve(f));

// What is wrong with a folder as OneTrainer's ('' = fine). exists: for tests.
export function trainerProblem(dir, exists = fs.existsSync) {
  if (!localPath(dir)) return 'Type the whole path of a folder on this PC, like C:\\OneTrainer (network folders can’t be used)';
  const d = path.win32.resolve(dir);
  if (!exists(d)) return `There is no folder ${d}`;
  for (const f of ['scripts\\train.py', 'training_presets', 'venv\\Scripts\\python.exe'])
    if (!exists(path.win32.join(d, f))) return f.startsWith('venv') ? 'OneTrainer is there but not set up yet: run its install.bat once, then press Check again' : `That is not OneTrainer’s folder: it has no ${f}`;
  return '';
}
// Studio's part of OneTrainer's config (the key names are TrainConfig.py's); everything else comes from the preset. samples: none,
// so OneTrainer's own training_samples file is never used for this run. model: the checkpoint, when base is a folder of parts.
// versions (versionPlan): when it also saves the LoRA on the way, into workspace\save.
export const trainConfig = ({ base, out, concepts, work, epochs, rank, lr, model, res, versions }) => ({
  base_model_name: base, output_model_destination: out, concept_file_name: concepts, workspace_dir: path.join(work, 'workspace'), cache_dir: path.join(work, 'cache'),
  epochs, lora_rank: rank, lora_alpha: rank / 2, learning_rate: lr, tensorboard: false, samples: [],
  ...(versions && { save_every: versions.every, save_every_unit: 'EPOCH', save_skip_first: versions.skip }),
  ...(res && { resolution: String(res) }), ...(model !== undefined && { transformer: { model_name: model } }) });
// Who is in the pictures, when most captions say so ("1girl, solo"): a version's test pictures ask for that too, or the checkpoint draws
// somebody else there, or two people.
const WHO = /^(\d\+?(girl|boy|other)s?|multiple (girls|boys)|solo|male focus|no humans|chibi)$/;
export function whoOf(captions) {
  const n = {}; for (const c of captions) for (const t of new Set(c.toLowerCase().split(',').map(x => x.trim()))) if (WHO.test(t)) n[t] = (n[t] || 0) + 1;
  return Object.keys(n).filter(t => n[t] * 2 > captions.length).join(', ');
}
// One concept: the dataset folder, each picture's caption from the .txt beside it (prompt_source "sample"), repeated per epoch.
// Is a LoRA name taken? Forge lists a LoRA by its file name without the extension, in any of its LoRA folders and their subfolders, so
// a .pt or .ckpt of that name counts. loras: the full paths of every LoRA file (the model scan); here: the names in the folder the new
// file goes to, where its sidecar (<name>.json) and previews (<name>.preview.png, <name>.png…) would land too. Windows: case does not count.
export function loraNameTaken(name, loras, here) {
  const n = String(name).toLowerCase(), stem = f => path.win32.basename(f).replace(/\.[^.]+$/, '').toLowerCase();
  return loras.some(f => stem(f) === n) || here.some(f => f.toLowerCase().startsWith(n + '.'));
}
// Is this .safetensors file all there? A trainer that was killed while saving leaves a cut-off one: its header names more bytes than it has.
export function whole(file) {
  const h = readHeader(file); if (!h) return false;
  let fd; try {
    fd = fs.openSync(file, 'r'); const b = Buffer.alloc(8); fs.readSync(fd, b, 0, 8, 0);
    const ends = Object.entries(h).filter(([k]) => k !== '__metadata__').map(([, t]) => t?.data_offsets?.[1]);
    return ends.length > 0 && 8 + Number(b.readBigUInt64LE(0)) + ends.reduce((m, n) => Math.max(m, n), 0) === fs.fstatSync(fd).size;
  } catch { return false; } finally { if (fd !== undefined) fs.closeSync(fd); }
}
export const trainConcepts = ({ name, path: dir, repeats }) => [{ name, path: dir, enabled: true, include_subdirectories: false, balancing: repeats,
  balancing_strategy: 'REPEATS', text: { prompt_source: 'sample' } }];
// Seconds per training step and before the first one, for a card about as fast as an RTX 5090 (measured on one at 1024, but SD 1.5 is a guess).
// Others by their speed next to it, from their names; a card that is not here: by its memory, and the page says it is a wild guess.
const PACE = { krea: [2.35, 220], flux: [9.6, 95], xl: [1.2, 40], sd: [0.35, 30], anima: [1.21, 60], klein: [1.65, 125], zit: [2.25, 100] };
const CARDS = [[/5090(?! ?(d|laptop))/, 1], [/4090(?! ?laptop)/, .72], [/5080(?! ?laptop)/, .6], [/4080(?! ?laptop)/, .5], [/5070 ?ti(?! ?laptop)/, .5], [/4070 ?ti/, .4], [/5090/, .6], [/4090/, .42], [/3090/, .42], [/5070/, .36], [/4070 ?super/, .34],
  [/4070/, .28], [/3080/, .36], [/5060/, .25], [/4060/, .18], [/3070/, .24], [/3060/, .16], [/a6000|6000 ada/, .6]];
export function pace(kind, blocks, gpu, own, res) { // → { step, start, sure }: seconds, and 2 = measured on this PC, 1 = known card, 0 = guess
  if (own?.step > 0) return { step: own.step, start: own.start || PACE[kind][1], sure: 2 };
  const n = String(gpu?.name || '').toLowerCase(), hit = n && CARDS.find(([re]) => re.test(n))?.[1], f = hit || Math.min(.6, Math.max(.12, (gpu?.gb || 12) / 60));
  return { step: PACE[kind][0] * (kind === 'anima' ? Math.max(1, (blocks || 28) / 28) : 1) * (res ? Math.max(.3, (res / 1024) ** 2) : 1) / f, start: PACE[kind][1] / Math.max(.4, f), sure: hit ? 1 : 0 };
}
// What a finished run teaches about this PC: seconds per step at the end of it, and loading and warming up as the start (not a slow stretch later on, when something else used the card).
export const learned = me => { const step = (me.last - me.at) / 1000 / (me.n - me.from), [w, k] = me.warm || [me.last, me.n]; return { step, start: Math.max(0, (w - me.t0) / 1000 - k * step) }; };
// One progress line taken into a run (me). The step count starts again with each epoch; the speed is measured from step lines only, and
// from the third step on (the first ones are slow: loading, compiling). total: OneTrainer's own count replaces the expected one.
export function noteProgress(me, r, now) {
  if (r.epoch > me.epoch) me.step = 0;
  Object.assign(me, r); if (!('step' in r)) return;
  if (me.epochs && me.steps) me.total = me.epochs * me.steps;
  const n = me.epoch * me.steps + me.step;
  if (!me.at && n >= 3) { me.at = now; me.from = n; }
  if (me.at && n > (me.n || me.from)) { // the speed of the last 40 steps or so: some models warm up for many steps. OneTrainer writes two lines per step: one counts
    me.last = now; me.n = n; (me.seen ||= [[me.at, me.from]]).push([now, n]);
    if (me.seen.length > 41) { me.warm ||= [now, n]; me.seen.shift(); } // warm: past the slow first steps
    [me.at, me.from] = me.seen[0];
  }
}
// root: Studio's folder. forgeDir(): Forge's. models(): a fresh model scan. busy(): a picture, merge, rename or Forge start / stop is under
// way. hold(on): server.mjs's renaming flag (no picture, merge or rename starts while it trains). keepDir(dir): the trainerDir setting.
// recycle(files): to the Recycle Bin → '' or why not. moved(): LoRA files came, went or have a new name.
export function setup({ root, forgeDir, settings, keepDir, models, incognito, busy, hold, forge, forgeUp, forgeCtl, recycle, moved = () => {}, explorer, gpu = async () => ({ name: '', gb: null }), ollama }) {
  const rmTree = d => { try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 3 }); } catch (e) { console.error(`Could not delete ${d}: ${e.message}`); } };
  const places = () => ['C:\\OneTrainer', path.join(path.dirname(forgeDir()), 'OneTrainer')];
  const dirNow = () => settings().trainerDir || places().find(d => !trainerProblem(d)) || '';
  const presetBatch = (dir, arch) => { try { return +JSON.parse(fs.readFileSync(path.join(dir, KINDS[arch].preset), 'utf8')).batch_size || 1; } catch { return 1; } };
  function look(dataset) { // { images, bare }: pictures in the folder (not its subfolders), and how many of them have no .txt
    if (!localPath(dataset)) throw no('Type the whole path of the dataset folder on this PC, like D:\\datasets\\mika');
    let names; try { names = fs.readdirSync(dataset); } catch { throw no(`There is no folder ${dataset}`, 404); }
    const lower = new Set(names.map(n => n.toLowerCase())), pics = names.filter(n => PICS.test(n));
    return { images: pics.length, bare: pics.filter(n => !lower.has(n.replace(PICS, '.txt').toLowerCase())).length };
  }
  const captionsIn = dir => fs.readdirSync(dir).filter(n => PICS.test(n)).slice(0, 500).flatMap(n => { try { return [fs.readFileSync(path.join(dir, n.replace(PICS, '.txt')), 'utf8')]; } catch { return []; } });

  // ---------- training files (trainfiles.mjs): Studio's train\models\<type>, only what the user asked for ----------
  const getter = makeGetter({ dir: path.join(root, 'train'), again: 'Get training files' }), kindDir = k => path.join(root, 'train', 'models', k);
  const missing = (k, main) => filesOf(k, main).filter(f => !getter.have(f));
  // Big files this PC has already (Forge's text encoders and VAEs, another type's files), found by their size and linked instead of
  // downloaded once their checksum matches. A link takes no space, and deleting it leaves the other one alone.
  let twins = null, twinsAt = 0, linking = null, linkNote = null; const notTwin = new Set(); // linking: { what, done, total, stopped }
  const size = f => { try { return fs.statSync(f).size; } catch { return -1; } };
  function twin(f) {
    if (f.bytes < 5e7) return '';
    if (Date.now() - twinsAt > 15e3) {
      twinsAt = Date.now(); twins = [];
      for (const [p, c] of Object.entries(models())) if (c.kind === 'vae' || c.kind === 'te') twins.push([p, size(p)]);
      for (const k of Object.keys(KINDS)) for (const x of filesOf(k, true)) if (x.bytes >= 5e7 && getter.have(x)) twins.push([target(x), x.bytes]);
    }
    return twins.find(([p, n]) => n === f.bytes && p !== target(f) && !notTwin.has(p + f.sha256))?.[0] || '';
  }
  const target = f => path.join(root, 'train', 'models', f.kind, f.name);
  async function linkTwins(need) {
    for (const f of need) for (let p; !linking.stopped && (p = twin(f));) {
      const h = createHash('sha256'); let ok = false;
      try { for await (const c of fs.createReadStream(p, { highWaterMark: 8 << 20 })) { if (linking.stopped) return; h.update(c); linking.done += c.length; } ok = h.digest('hex') === f.sha256; } catch {}
      if (!ok) { notTwin.add(p + f.sha256); linking.other = true; continue; }
      const to = target(f); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.rmSync(to, { force: true }); fs.rmSync(to + '.part', { force: true });
      try { fs.linkSync(p, to); } catch { try { await pipeline(fs.createReadStream(p, { highWaterMark: 8 << 20 }), async function* (src) { for await (const c of src) { if (linking.stopped) throw new Error('stopped'); yield c; } }, fs.createWriteStream(to + '.part')); fs.renameSync(to + '.part', to); } catch { fs.rmSync(to + '.part', { force: true }); if (linking.stopped) return; notTwin.add(p + f.sha256); linking.other = true; continue; } } // another drive: copied
      break;
    }
  }
  const getting = () => linking ? { busy: true, what: linking.what, step: 'checking', done: linking.done, total: linking.total, error: null } : linkNote ? { ...getter.state(), ...linkNote } : getter.state();
  const toGet = l => getter.toFetch(null, l.filter(f => !twin(f)));
  const filesView = () => Object.fromEntries(Object.keys(KINDS).filter(k => KINDS[k].files).map(k => [k, { label: KINDS[k].label, official: KINDS[k].official, license: KINDS[k].license,
    parts: !missing(k, false).length, main: !missing(k, true).length, partsBytes: toGet(missing(k, false)), mainBytes: toGet(missing(k, true)), extra: KINDS[k].convert ? filesOf(k, true).reduce((s, f) => s + f.bytes, 0) : 0, reuse: missing(k, true).reduce((s, f) => s + (twin(f) ? f.bytes : 0), 0),
    any: getter.left(null, filesOf(k, true)) }]));
  // ---------- the base checkpoint: 'main:<type>' is the official model, anything else a checkpoint of Forge's ----------
  const speeds = path.join(root, 'train', 'speeds.json'), speedKey = (k, blocks, res) => `${k}:${blocks || 0}:${res || 0}`; // measured by finished runs on this PC
  const readSpeeds = () => { try { return JSON.parse(fs.readFileSync(speeds, 'utf8')) || {}; } catch { return {}; } };
  async function baseOf(rel) { // { kind, main, name, file, small, blocks, res, pace, why }: why = it can't be trained on, in plain words
    const card = await gpu(), m = /^main:(\w+)$/.exec(typeof rel === 'string' ? rel : ''), main = !!m && !!KINDS[m[1]]?.official;
    let kind = main ? m[1] : '', file = '', small = false, blocks = 0, instead = false, name = main ? KINDS[kind].official : '', why = '';
    if (!main) {
      const c = typeof rel === 'string' && Object.values(models()).find(x => x.kind === 'ckpt' && x.rel === rel);
      if (!c) throw no('That checkpoint is not in Forge’s model folders any more', 404);
      kind = c.arch; if (!KINDS[kind]) throw no(`Studio can train on ${Object.values(KINDS).map(k => k.label).join(', ')} checkpoints. For other model types, use OneTrainer itself.`);
      file = path.resolve(path.win32.isAbsolute(c.rel) ? c.rel : path.join(forgeDir(), 'models', ...c.rel.split('/'))); name = path.basename(file).replace(/\.[^.]+$/, '');
      if (/\.gguf$/i.test(file)) small = true;
      else if (/\.safetensors$/i.test(file)) { const head = readHeader(file); if (!head) why = `Studio could not read ${name}: the file may be damaged.`; else { small = isSmall(head); if (KINDS[kind].files) blocks = blocksOf(head); } }
      if (KINDS[kind].only) { // never on the checkpoint itself
        const nine = kind === 'klein' && (/\.gguf$/i.test(file) ? /9b/i.test(name) : isKlein9(readHeader(file) || {}));
        why = nine ? `${name} is the bigger Klein (9B), and Studio trains LoRAs for Klein 4B: one would not fit it. For Klein 9B, use OneTrainer itself.` : `${KINDS[kind].only} So the LoRA is trained on ${KINDS[kind].official}; it then works with ${KINDS[kind].fits}.`;
        instead = !nine; small = false;
      } else if (small) why = `${name} is compressed to save space, and training needs a full-size checkpoint.`;
      else if (!why && kind === 'flux') { const w = /\.safetensors$/i.test(file) ? fluxWhy(readHeader(file) || {}) : 'is not a .safetensors file'; if (w) why = `${name} ${w}.`; }
      else if (!why && KINDS[kind].files && !blocks) why = `${name} is not a kind of ${KINDS[kind].label} file OneTrainer can read. Pick another checkpoint.`;
    } else blocks = kind === 'anima' ? 28 : 0;
    const ot = dirNow();
    if (ot && !trainerProblem(ot) && !fs.existsSync(path.join(ot, presetOf(kind, card.gb)))) { why = `Your OneTrainer is too old for ${KINDS[kind].label}: update it first (update.bat in its folder).`; small = instead = false; }
    const res = trainRes(kind, card.gb);
    return { kind, main, name, file, small, instead: instead || small, blocks, res, why, how: why && KINDS[kind].how || '', preset: presetOf(kind, card.gb), pace: pace(kind, blocks, card, readSpeeds()[speedKey(kind, blocks, res)], res), card: card.name };
  }
  async function getFiles(kind, main) {
    if (!KINDS[kind]?.files) throw no('There are no training files for that model type');
    if (run?.p || starting) throw no('Wait until the training is done', 409);
    if (getting().busy) throw no('Training files are being downloaded already', 409);
    linkNote = null; const need = missing(kind, main), have = need.filter(twin); linking = { what: kind, done: 0, total: have.reduce((s, f) => s + f.bytes, 0) };
    linkTwins(have).catch(e => console.error('Training files:', e.message)).then(() => {
      const { stopped, other } = linking; linking = null; twinsAt = 0;
      linkNote = other && !stopped ? { what: kind, error: 'A file on this PC looked right but is a different version, so there is more to download than it said.' } : null;
      if (linkNote) return; // the page shows the new size, and asks again
      if (!stopped && missing(kind, main).length) return getter.getFiles(kind, filesOf(kind, main)); // the state has the message
    }).catch(() => {});
    return state();
  }
  // ---------- captions: a .txt for each picture, written by the prompt helper's Ollama ----------
  let cap = null; // { busy, done, of, failed, error, stop }
  async function caption(b) {
    if (cap?.busy) throw no('Captions are being written already', 409);
    if (run?.p || starting) throw no('Wait until the training is done', 409);
    if (incognito()) throw no('Captions are off while incognito: they are written into the dataset folder', 409);
    const dir = path.win32.resolve(typeof b.dataset === 'string' ? b.dataset.trim() : ''), seen = look(typeof b.dataset === 'string' ? b.dataset.trim() : ''); if (!seen.images) throw no('That folder has no pictures');
    const style = b.style === 'sentences' ? 'sentences' : 'tags', trigger = typeof b.trigger === 'string' ? b.trigger.trim() : '';
    if (trigger.length > 100 || /[\r\n]/.test(trigger)) throw no('The trigger word is one line of 100 characters at most');
    const leave = (typeof b.leave === 'string' ? b.leave : '').split(/[,\n]/).map(t => t.trim()).filter(Boolean).slice(0, 40);
    const txt = f => path.join(dir, f.replace(PICS, '.txt')), names = new Set(),
      todo = fs.readdirSync(dir).filter(f => PICS.test(f) && (b.all === true || !fs.existsSync(txt(f))) && !names.has(txt(f).toLowerCase()) && names.add(txt(f).toLowerCase())); // a.png and a.jpg share a.txt: written once
    if (!todo.length) throw no('Every picture has a text file already');
    const ctl = new AbortController(), was = cap, me = cap = { busy: true, done: 0, of: todo.length, failed: 0, error: '', stop: () => { me.stopped = true; ctl.abort(); } };
    let model = ''; try { model = await ollama?.vision(); } catch {}
    if (!model) { cap = was; throw no('The prompt helper has no model that can look at pictures', 409); }
    (async () => {
      let kept = '';
      for (const [i, f] of todo.entries()) {
        if (me.stopped) break;
        try {
          const t = await ollama.describe(path.join(dir, f), { model, style, leave, more: i < todo.length - 1, signal: ctl.signal });
          if (!t) throw new Error('no usable answer');
          const out = style === 'tags' ? captionOf(t.split(',').map(x => x.trim()), { trigger, drop: leave }) : [trigger, t].filter(Boolean).join(', ');
          if (fs.existsSync(txt(f))) { // written again: the old one is kept, in a folder the training does not look into
            if (b.all !== true) continue;
            if (!kept) fs.mkdirSync(kept = path.join(dir, `captions-before-${Date.now()}`));
            fs.copyFileSync(txt(f), path.join(kept, path.basename(txt(f))), fs.constants.COPYFILE_EXCL);
          }
          fs.writeFileSync(txt(f), out); me.done++;
        } catch (e) {
          if (me.stopped) break;
          me.failed++; me.error = e.message; console.warn('Captions:', f + ':', e.message);
          if (me.failed >= 3 && !me.done) break; // it does not work at all: no need to go through them all
        }
      }
    })().catch(e => { me.error = e.message; }).finally(async () => { await ollama.unload(model); me.busy = false; }); // the graphics card is free again before a training may start
    return state();
  }

  // ---------- versions: the LoRA as it was after some of the epochs ----------
  // train\<run>\versions.json says which files belong to a run: { id, name, trigger, kind, base, epochs, target (<name>.safetensors in Forge's
  // Lora folder), side, how, list: [{ epoch, file, bytes, mtime }], moving, closed }. The files wait in Forge's Lora folder as <name>-e04 until
  // the user picks one. A file that is gone, or is not the one Studio put there (another size or date), is left alone and left out.
  const recFile = id => path.join(root, 'train', id, 'versions.json'), runs = () => { try { return fs.readdirSync(path.join(root, 'train')).filter(d => /^\d{13}$/.test(d)); } catch { return []; } };
  const saveRec = rec => { const f = recFile(rec.id); fs.writeFileSync(f + '.tmp', JSON.stringify(rec, null, 2)); fs.renameSync(f + '.tmp', f); };
  const mine = (v, f = v.file) => { try { const s = fs.statSync(f); return s.size === v.bytes && Math.abs(s.mtimeMs - v.mtime) < 2; } catch { return false; } };
  const measure = (v, file) => { const s = fs.statSync(file); return Object.assign(v, { file, bytes: s.size, mtime: s.mtimeMs }); };
  const inLora = (rec, v) => path.dirname(v.file) === path.dirname(rec.target), stemOf = f => path.basename(f).replace(/\.safetensors$/i, '');
  const nameFor = (rec, epoch) => path.join(path.dirname(rec.target), `${rec.name}-e${String(epoch).padStart(2, '0')}.safetensors`);
  const pairs = (from, to) => [[from, to], ...sidecars(fs.readdirSync(path.dirname(from)), stemOf(from)).map(n => [path.join(path.dirname(from), n), path.join(path.dirname(to), stemOf(to) + n.slice(stemOf(from).length))])];
  function readRec(id) {
    let rec; try { rec = JSON.parse(fs.readFileSync(recFile(id), 'utf8')); } catch { return null; }
    if (rec.moving) { // Studio ended in the middle of a move: which of the two names has the file now?
      const v = rec.list.find(x => x.epoch === rec.moving.epoch), { to } = rec.moving;
      if (v && mine(v, to)) {
        const from = v.file; v.file = to;
        if (sameFile(from, to)) fs.rmSync(from, { force: true }); // two names of one file: the old name goes, the file stays
        else if (path.dirname(from) === path.dirname(to) && !fs.existsSync(from)) for (const [a, b] of pairs(from, to).slice(1)) try { if (!fs.existsSync(b)) fs.renameSync(a, b); } catch {}
      }
      delete rec.moving; try { saveRec(rec); } catch (e) { console.error('Training versions:', e.message); }
    }
    return rec;
  }
  // One file to another name, never over a file. Written down first, so a crash in the middle loses track of nothing.
  function shift(rec, v, to, go) {
    if (fs.existsSync(to)) throw Object.assign(new Error(`There is already a file called ${path.basename(to)} in that folder`), { code: 'EEXIST' });
    try { rec.moving = { epoch: v.epoch, to }; saveRec(rec); go(v.file, to); measure(v, to); }
    catch (e) { if (!mine(v) && mine(v, to)) v.file = to; throw e; } // it did move: only a file beside it is stuck
    finally { delete rec.moving; try { saveRec(rec); } catch (e) { console.error('Training versions:', e.message); } }
  }
  const rename = (from, to) => renameFiles(pairs(from, to));
  // Forge remembers a LoRA's fingerprint by its name until the file is newer, and the picked version is older than the one it had before.
  const renameNew = (from, to) => { rename(from, to); const t = new Date(); try { fs.utimesSync(to, t, t); } catch {} };
  const put = (from, to) => { // into another folder, maybe on another drive: a cut-off copy never gets a LoRA's name
    try { return fs.linkSync(from, to); } catch (e) { if (e.code === 'EEXIST') throw e; }
    fs.copyFileSync(from, to + '.part'); renameFiles([[to + '.part', to]]);
  };
  // A run's finished files (the versions in workspace\save, the final one in out\) into Forge's Lora folder. One that can't go there is kept
  // in out\ and tried again when Studio starts. → false: something is still in the workspace, so it must stay.
  function collect(id) {
    const rec = readRec(id), was = JSON.stringify(rec); if (!rec) return !fs.existsSync(recFile(id)); // a record that can't be read just now: everything stays
    const home = path.join(root, 'train', id), out = path.join(home, 'out'), saves = path.join(home, 'workspace', 'save'), dir = path.dirname(rec.target);
    let names = [], safe = true; try { names = fs.readdirSync(saves).sort().reverse(); } catch (e) { safe = e.code === 'ENOENT'; } // the names start with the time: newest first
    const shut = f => { let h; try { h = fs.openSync(f, 'r'); fs.readSync(h, Buffer.alloc(1)); return false; } catch (e) { return e.code !== 'ENOENT'; } finally { if (h !== undefined) fs.closeSync(h); } }; // another program holds it: not a cut-off file
    for (const [epoch, f] of [...names.map(n => [versionEpoch(n), path.join(saves, n)]), [rec.epochs, path.join(out, path.basename(rec.target))]])
      if (epoch != null && !rec.list.some(v => v.epoch === epoch && mine(v))) { if (whole(f)) rec.list = [...rec.list.filter(v => v.epoch !== epoch), measure({ epoch }, f)]; else if (shut(f)) safe = false; }
    for (const v of rec.list.filter(v => mine(v) && !inLora(rec, v))) {
      const from = v.file, to = v.epoch === rec.epochs && !rec.list.some(x => x.file === rec.target && mine(x)) ? rec.target : nameFor(rec, v.epoch);
      try {
        if (!fs.existsSync(dir)) fs.mkdirSync(dir);
        shift(rec, v, to, put); rmTree(from); delete v.why;
        try { fs.writeFileSync(to.replace(/\.safetensors$/, '.json'), JSON.stringify({ ...rec.side, notes: `${v.epoch < rec.epochs ? `Version after ${v.epoch} of ` : ''}${rec.epochs} epochs, ${rec.how}` }, null, 4), { flag: 'wx' }); } catch {}
      } catch (e) {
        v.why = e.code === 'EEXIST' ? `there is another ${path.basename(to)} in it` : e.message; console.error('Training versions:', e.message);
        if (path.dirname(from) === saves) try { fs.mkdirSync(out, { recursive: true }); shift(rec, v, path.join(out, path.basename(to)), put); rmTree(from); } catch { safe = false; }
      }
    }
    if (JSON.stringify(rec) !== was) { saveRec(rec); moved(); }
    return safe;
  }
  // The runs with versions still to choose from. main: which one has the LoRA's own name now (0: none, as after a stopped training).
  const versions = () => runs().map(readRec).filter(r => r && !r.closed).flatMap(r => { const l = r.list.filter(v => mine(v)).sort((a, b) => a.epoch - b.epoch);
    return l.some(v => v.epoch < r.epochs) ? [{ id: r.id, name: r.name, trigger: r.trigger, looks: r.looks, who: r.who, kind: r.kind, base: r.base, epochs: r.epochs, main: l.find(v => v.file === r.target)?.epoch || 0,
      list: l.map(v => ({ epoch: v.epoch, bytes: v.bytes, ...(inLora(r, v) ? { lora: stemOf(v.file) } : { kept: v.file, why: v.why || '' }) })) }] : []; });
  function openRec(b) { // the record a page's request names
    if (run?.p || starting) throw no('Wait until the training is done', 409);
    if (busy()) throw no('Wait until the picture is finished and nothing is being merged, renamed or started, then try again', 409);
    const rec = typeof b.id === 'string' && /^\d{13}$/.test(b.id) && readRec(b.id); if (!rec || rec.closed) throw no('Those versions are not waiting any more', 404);
    return rec;
  }
  // { id, epoch, keep }: that version gets the LoRA's own name; the others go to the Recycle Bin, or stay (keep). Nothing is ever deleted outright.
  async function pick(b) {
    const rec = openRec(b), list = rec.list.filter(v => mine(v)), v = list.find(x => x.epoch === b.epoch), main = list.find(x => x.file === rec.target); let warned = '';
    if (!v) throw no('That version is not in Forge’s Lora folder any more', 404);
    if (!inLora(rec, v)) throw no(`That version is not in Forge’s Lora folder: it is kept in ${v.file}`, 409);
    hold(true); const up = await forgeUp().catch(() => false);
    try {
      if (up) { // Forge keeps the last LoRA's file open and knows it by its name only: it lets go of its model, so the new file is really read
        const late = new Promise(r => setTimeout(r, 5000, null)), st = await Promise.race([forge('GET', '/sdapi/v1/progress?skip_current_image=true'), late]).catch(() => null);
        if (st?.state?.job_count) throw no('Forge is busy with a picture (maybe from its own page): wait until it is finished, then try again', 409);
        await forge('POST', '/sdapi/v1/unload-checkpoint').catch(() => {});
      }
      if (v !== main) try {
        if (main) shift(rec, main, nameFor(rec, main.epoch), rename);
        try { shift(rec, v, rec.target, renameNew); } catch (e) { if (main) shift(rec, main, rec.target, rename); throw e; } // as it was
      } catch (e) {
        console.error('Training versions:', e.message);
        throw no(['EBUSY', 'EPERM', 'EACCES'].includes(e.code) ? 'Forge or another program is using that file: wait until the picture is finished, then try again' : `Not changed: ${e.message}`, 409);
      }
      const others = list.filter(x => x !== v);
      if (b.keep !== true && others.length) { // the LoRA files alone first: what stays keeps its notes and preview
        const beside = others.map(x => pairs(x.file, x.file).slice(1).map(([f]) => f)), why = await recycle(others.map(x => x.file)), left = others.filter(x => fs.existsSync(x.file));
        const why2 = await recycle(others.flatMap((x, i) => left.includes(x) ? [] : beside[i])); if (why || why2) console.error('Recycle Bin:', why || why2);
        if (left.length) warned = `Could not move ${left.map(x => stemOf(x.file)).join(', ')} to the Recycle Bin (${/used by another process|system call level/i.test(why) ? 'a program has it open' : (why || 'Windows did not move it').split(/\r?\n/)[0]}). ${left.length === 1 ? 'It is' : 'They are'} still in Forge’s Lora folder.`;
      }
      if (!warned) { rec.closed = true; saveRec(rec); }
      moved();
    } finally { hold(false); if (up) await forge('POST', '/sdapi/v1/refresh-loras').catch(() => {}); }
    return { ...await state(), warned };
  }

  // Called once this Studio owns its port, never by a second one that only opens the page: Studio was closed or crashed during a training: its working files (a checkpoint's copy is several GB) go, after the versions it had saved are brought to safety. The links in base\ are only unlinked.
  const tidy = () => { for (const d of runs()) try {
    let safe = false; try { safe = collect(d); } catch (e) { console.error('Training versions:', e.message); }
    for (const x of ['base', 'cache', ...(safe ? ['workspace'] : [])]) { const f = path.join(root, 'train', d, x); if (fs.existsSync(f)) rmTree(f); }
  } catch {} };
  let halt = null; // stops the copying before OneTrainer runs
  let starting = false; // between Start and OneTrainer running
  let run = null; // { p (null once ended), name, trigger, epoch, epochs, step, steps, loss, error, done, stopped, tail, warn, restart }
  async function state() {
    const dir = dirNow(), problem = dir ? trainerProblem(dir) : 'not found', up = await forgeUp(), now = Date.now();
    return { dir, problem, found: !problem, busy: !!run?.p || starting, starting: starting && !run?.p, ...(run && !(starting && !run.p) && { name: run.name, trigger: run.trigger, epoch: run.epoch, epochs: run.epochs, step: run.step, steps: run.steps,
      loss: run.loss, error: run.error, done: run.done, stopped: run.stopped, warn: run.warn, note: run.note, run: run.id, elapsed: Math.round((now - run.t0) / 1000), left: run.p ? trainLeft({ ...run, now }) : 0, log: cleanLog(run.tail, 200) }),
      lastDataset: settings().datasetFolder || '', batch: problem ? {} : Object.fromEntries(Object.keys(KINDS).map(k => [k, presetBatch(dir, k)])), files: filesView(), get: getting(), versions: versions(),
      cap: cap && { busy: cap.busy, done: cap.done, of: cap.of, failed: cap.failed, stopped: !!cap.stopped, error: cap.error }, forge: { up, managed: forgeCtl.managed() } };
  }

  async function start(b) {
    if (starting) throw no('A LoRA is being trained already', 409);
    starting = true; halt = new AbortController(); try { return await begin(b); } finally { starting = false; halt = null; }
  }
  async function begin(b) {
    if (cap?.busy) throw no('Wait until the captions are written', 409);
    if (getting().busy) throw no('Wait until the training files are downloaded', 409);
    if (run?.p) throw no('A LoRA is being trained already', 409);
    if (incognito()) throw no('Training is off while incognito: it writes a LoRA file, a config and a log', 409);
    const dir = dirNow(), why = dir ? trainerProblem(dir) : 'OneTrainer was not found: tell Studio where it is first';
    if (why) throw no(why, 409);
    if (busy()) throw no('Wait until the picture is finished and nothing is being merged, renamed or started, then train', 409);
    const ds = typeof b.dataset === 'string' ? b.dataset.trim() : '', seen = look(ds), dataset = path.win32.resolve(ds);
    if (seen.images < 5) throw no(`That folder has ${seen.images} picture${seen.images === 1 ? '' : 's'}: training needs 5 at least`);
    const base = await baseOf(b.base), { kind } = base; if (base.why) throw no(base.why);
    if (KINDS[kind].files && missing(kind, base.main).length) throw no(`Get the training files for ${KINDS[kind].label} first`, 409);
    const name = typeof b.name === 'string' ? b.name.trim() : '', bad = nameProblem(name); if (bad) throw no(bad);
    const loraDir = path.join(forgeDir(), 'models', 'Lora'), target = path.join(loraDir, name + '.safetensors');
    let here = []; try { here = fs.readdirSync(loraDir); } catch {}
    const loras = Object.entries(models()).filter(([, x]) => x.kind === 'lora').map(([f]) => f), older = versionClash(name, [...loras, ...here].map(f => path.win32.basename(f)));
    if (older.length) throw no(`Earlier versions of a LoRA called ${name} are still in Forge’s Lora folder (${older.join(', ')}). Pick one or delete them first, or use another name.`, 409);
    if (loraNameTaken(name, loras, here))
      throw no(`Forge already has a LoRA called ${name}, or files of that name in its Lora folder: pick another name`, 409);
    const trigger = typeof b.trigger === 'string' ? b.trigger.trim() : '';
    if (trigger.length > 100 || /[\r\n]/.test(trigger)) throw no('The trigger word is one line of 100 characters at most');
    const looks = looksOf(dataset), words = [trigger, looks].filter(Boolean).join(', '); // words: what goes into a prompt with this LoRA
    const { epochs, rank, repeats } = b, lr = [0, 1, 2].includes(b.speed) && KINDS[kind].rates[b.speed];
    if (!Number.isInteger(epochs) || epochs < 1 || epochs > 100) throw no('Epochs: 1 to 100');
    if (!RANKS.includes(rank)) throw no(`Size of the LoRA: one of ${RANKS.join(', ')}`);
    if (!lr) throw no('Pick a learning speed');
    if (!Number.isInteger(repeats) || repeats < 1 || repeats > 50) throw no('Repeats per picture: 1 to 50');
    const whole = base.main ? KINDS[kind].convert && path.join(kindDir(kind), KINDS[kind].convert) : KINDS[kind].files && base.file;
    if (whole) { // the checkpoint may be copied for OneTrainer, and goes again afterward
      const need = (kind === 'flux' ? 0 : kind === 'krea' ? filesOf(kind, true).reduce((s, f) => s + f.bytes, 0) : fs.statSync(whole).size) + 4e9, s = fs.statfsSync(root);
      if (s.bavail * s.bsize < need) throw no(`Training needs about ${Math.ceil(need / 1e9)} GB of free space beside Studio while it runs`);
    }
    let versions = versionPlan(epochs), note = '';
    if (versions) { const s = fs.statfsSync(root); if (s.bavail * s.bsize < 3e9) { versions = null; note = 'Under 3 GB of disk space was free, so no earlier versions were saved.'; } }
    // The graphics card: a Forge with a model loaded next to a training runs out of memory. The page asks; this is the check.
    let restart = false;
    if (await forgeUp()) {
      if (b.forge === 'stop') { if (!forgeCtl.managed()) throw no('Studio did not start this Forge, so it will not stop it: unload its model instead', 409); await forgeCtl.stop(); restart = true; }
      else if (b.forge === 'unload') await forge('POST', '/sdapi/v1/unload-checkpoint').catch(() => {});
      else throw no('Forge has a model on the graphics card. Unload Forge’s model first (or stop Forge): training next to it runs out of memory.', 409);
    }
    if (run?.p || busy()) { if (restart) forgeCtl.start().catch(() => {}); throw no('Something else started meanwhile: try again in a moment', 409); }
    hold(true); // from here to the end of the run nothing else may start

    // A folder of its own per run, named by Studio (D4: no page text in OneTrainer's arguments): an earlier run's folder, with a LoRA it
    // kept after a name clash, is never touched.
    let id = Date.now(); while (fs.existsSync(path.join(root, 'train', String(id)))) id++;
    const home = path.join(root, 'train', String(id)), outDir = path.join(home, 'out'), out = path.join(outDir, name + '.safetensors');
    let p, log; try {
    fs.mkdirSync(outDir, { recursive: true });
    const cfg = path.join(home, 'config.json'), concepts = path.join(home, 'concepts.json');
    fs.writeFileSync(concepts, JSON.stringify(trainConcepts({ name, path: dataset, repeats }), null, 2));
    let model = base.main ? { base: kindDir(kind), model: '' } : { base: base.file };
    if (kind === 'krea') model = await prepareKrea({ files: kindDir(kind), home, signal: halt.signal });
    else if (kind === 'flux') model = prepareFlux({ file: base.file, files: kindDir(kind), home });
    else if (!base.main && KINDS[kind].files) model = await prepare({ file: base.file, files: kindDir(kind), home, signal: halt.signal });
    if (halt.signal.aborted) throw new Error('stopped');
    fs.writeFileSync(cfg, JSON.stringify(trainConfig({ base: model.base, model: model.model, res: base.res, out, concepts, work: home, epochs, rank, lr, versions }), null, 2));
    saveRec({ id: String(id), name, trigger, looks, kind, base: b.base, epochs, target, side: { description: `Trained with OneTrainer on ${base.name}`, 'sd version': kind, 'activation text': words, 'preferred weight': 0, 'negative text': '' },
      how: `rank ${rank}, learning rate ${lr}, ${repeats} repeats per picture`, who: whoOf(captionsIn(dataset)), list: [], closed: false });
    fs.mkdirSync(path.join(root, 'logs'), { recursive: true });
    log = fs.createWriteStream(path.join(root, 'logs', 'train.log'));
    log.on('error', e => console.error('Could not write logs\\train.log:', e.message));
    // Page values reach OneTrainer only through the two JSON files; the arguments are Studio's own. STUDIO_TRAIN_PY: another program (tests).
    const py = process.env.STUDIO_TRAIN_PY || path.join(dir, 'venv', 'Scripts', 'python.exe');
    p = spawn(py, ['scripts/train.py', '--preset-path', base.preset, '--config-path', cfg], { cwd: dir, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, ...model.env, PYTHONUNBUFFERED: '1', PYTHONIOENCODING: 'utf-8' } });
    } catch (e) { log?.end(); rmTree(home); hold(false); if (restart) forgeCtl.start().catch(() => {}); if (halt.signal.aborted) throw no('Stopped. Nothing was added to Forge.', 409); throw no(`Training could not start: ${e.message}`, 500); }
    const me = run = { p, id: String(id), note, name, trigger: words, epoch: 0, epochs: 0, step: 0, steps: 0, loss: null, error: '', done: '', stopped: false, tail: '', restart,
      t0: Date.now(), at: 0, from: 0, total: trainSteps(seen.images, repeats, epochs, presetBatch(dir, kind)), pace: base.pace,
      warn: seen.bare ? `${seen.bare} picture${seen.bare === 1 ? ' has' : 's have'} no text file: ${seen.bare === 1 ? 'it trains' : 'they train'} without a description.` : '' };
    let part = '';
    const take = d => {
      const t = d.toString('utf8'); log.write(t); me.tail = (me.tail + t).slice(-64e3);
      const pieces = (part + t).split(/[\r\n]/); part = pieces.pop();
      for (const l of pieces) { const r = trainProgress(l); if (r) noteProgress(me, r, Date.now()); }
    };
    p.stdout.on('data', take); p.stderr.on('data', take);
    const finish = async why => {
      if (me.p !== p) return; me.p = null; hold(false); log.end(); let safe = false; // safe: nothing worth keeping is left in the workspace
      try {
        if (me.stopped) me.error = 'Stopped';
        else if (why) me.error = why;
        else if (!fs.existsSync(out)) me.error = 'OneTrainer ended without writing the LoRA file';
        else { const rec = readRec(me.id); if (!rec) throw new Error(`Studio could not read its notes about this training, so the LoRA stays in ${out}`); rec.list = [measure({ epoch: epochs }, out)]; saveRec(rec); }
        try { safe = collect(me.id); } catch (e) { console.error('Training versions:', e.message); if (!me.error) throw e; }
        const rec = readRec(me.id), last = rec?.list.find(v => v.epoch === epochs && mine(v));
        if (last && inLora(rec, last)) { // a whole final file counts, also when Stop came while OneTrainer was ending
          me.done = name; me.error = ''; me.stopped = false;
          if (me.n - me.from >= 20) try { fs.writeFileSync(speeds, JSON.stringify({ ...readSpeeds(), [speedKey(kind, base.blocks, base.res)]: learned(me) }, null, 2)); } catch {}
        } else if (last) me.error = `The LoRA could not go into Forge’s Lora folder (${last.why}): it is kept in ${last.file}`;
        if (rec?.list.length && !restart && await forgeUp()) forge('POST', '/sdapi/v1/refresh-loras').catch(() => {});
      } catch (e) { me.error = e.message; console.error('Training:', e.message); }
      finally {
        if (safe) rmTree(path.join(home, 'workspace')); rmTree(path.join(home, 'cache')); rmTree(path.join(home, 'base')); // the config and the log stay; a finished LoRA that could not move too
        try { if (!fs.readdirSync(outDir).some(f => /\.safetensors$/i.test(f))) rmTree(outDir); } catch {}
        if (restart) forgeCtl.start().catch(e => console.error('Could not start Forge again:', e.message));
      }
    };
    p.on('error', e => finish(`OneTrainer could not be started: ${e.message}`));
    p.on('close', code => finish(code ? cleanLog(me.tail, 40).split('\n').filter(l => !/\d+%\|/.test(l)).pop() || `OneTrainer stopped with code ${code}` : ''));
    return state();
  }
  // Stop: the whole process tree (venv's python.exe runs the real Python as its child), then finish() tidies up.
  // ponytail: Stop is a hard stop with no resume; OneTrainer's own backups cover that if it is needed
  function stop() {
    if (starting && !run?.p) return halt?.abort();
    if (run?.p) { run.stopped = true; if (process.platform === 'win32') spawn('taskkill', ['/pid', String(run.p.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => run?.p?.kill()); else run.p.kill(); }
  }

  async function route(url, req, body) {
    const p = url.pathname, b = req.method === 'POST' ? JSON.parse(body || '{}') : null;
    if (p === '/studio/train' && !b) return state();
    if (p === '/studio/train/dir' && b) { // { dir }: '' = look in the usual places again
      if (run?.p) throw no('Wait until the training is done', 409);
      const dir = typeof b.dir === 'string' ? b.dir.trim() : '', why = dir && trainerProblem(dir);
      if (why) throw no(why);
      keepDir(dir && path.win32.resolve(dir)); return state();
    }
    if (p === '/studio/train' && b) {
      if (b.op === 'start') return start(b);
      if (b.op === 'stop') { stop(); return state(); }
      if (b.op === 'pick') return pick(b);
      if (b.op === 'versionsdone') { const rec = openRec(b); rec.closed = true; saveRec(rec); return state(); } // keep them all: nothing moves
      if (b.op === 'base') { const { file, ...r } = await baseOf(b.base); return { ...r, ready: !KINDS[r.kind].files || !missing(r.kind, r.main).length }; }
      if (b.op === 'files') return getFiles(b.kind, b.main === true);
      if (b.op === 'filesstop') { if (linking) linking.stopped = true; else getter.cancel(); return state(); }
      if (b.op === 'filesremove') { if (!KINDS[b.kind]?.files) throw no('Unknown model type'); if (run?.p || starting) throw no('Wait until the training is done', 409); if (linking) throw no('Training files are being downloaded', 409); getter.removeFiles(filesOf(b.kind, true)); twinsAt = 0; return state(); }
      if (b.op === 'vision') { const o = await ollama?.(new URL('http://x/studio/ollama?fresh=1'), { method: 'GET' }, ''); return { up: !!o?.up, job: o?.job, model: o?.up ? await ollama.vision() : '', suggested: VISION }; }
      if (b.op === 'caption') return caption(b);
      if (b.op === 'captionstop') { cap?.stop(); return state(); }
      if (b.op === 'look') return look(typeof b.dataset === 'string' ? b.dataset.trim() : '');
      if (b.op === 'reveal') { const dir = dirNow(); if (!dir || trainerProblem(dir)) throw no('OneTrainer was not found', 404); explorer(`"${dir}"`); return { ok: true }; }
      throw no('Unknown action');
    }
    return null;
  }
  route.tidy = tidy;
  route.busy = () => !!run?.p || starting;
  route.working = () => route.busy() || getting().busy || !!cap?.busy; // Studio does not close itself meanwhile
  return route;
}
