// Forge Studio: the Train a LoRA tab (server side). OneTrainer (a separate free program) does the training; Studio finds it, never
// installs it, and runs its own command line: scripts\train.py with one of OneTrainer's built-in LoRA presets plus a small config of
// Studio's (train\<number>\config.json, concepts.json in Studio's folder, a new folder per run). Which model types, and what they need: trainfiles.mjs. The finished file
// is moved into Forge's Lora folder (never over a LoRA that is there) with a sidecar that names its trigger word. Node stdlib only.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { cleanLog } from './forge-proc.mjs';
import { nameProblem, readHeader } from './models.mjs';
import { trainProgress, trainSteps, trainLeft } from './public/train.js';
import { captionOf } from './public/picmath.js';
import { VISION } from './ollama.mjs';
import { makeGetter } from './comfy-get.mjs';
import { KINDS, filesOf, trainRes, isSmall, isKlein9, blocksOf, prepare } from './trainfiles.mjs';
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
export const trainConfig = ({ base, out, concepts, work, epochs, rank, lr, model, res }) => ({
  base_model_name: base, output_model_destination: out, concept_file_name: concepts, workspace_dir: path.join(work, 'workspace'), cache_dir: path.join(work, 'cache'),
  epochs, lora_rank: rank, lora_alpha: rank / 2, learning_rate: lr, tensorboard: false, samples: [],
  ...(res && { resolution: String(res) }), ...(model !== undefined && { transformer: { model_name: model } }) });
// One concept: the dataset folder, each picture's caption from the .txt beside it (prompt_source "sample"), repeated per epoch.
// Is a LoRA name taken? Forge lists a LoRA by its file name without the extension, in any of its LoRA folders and their subfolders, so
// a .pt or .ckpt of that name counts. loras: the full paths of every LoRA file (the model scan); here: the names in the folder the new
// file goes to, where its sidecar (<name>.json) and previews (<name>.preview.png, <name>.png…) would land too. Windows: case does not count.
export function loraNameTaken(name, loras, here) {
  const n = String(name).toLowerCase(), stem = f => path.win32.basename(f).replace(/\.[^.]+$/, '').toLowerCase();
  return loras.some(f => stem(f) === n) || here.some(f => f.toLowerCase().startsWith(n + '.'));
}
export const trainConcepts = ({ name, path: dir, repeats }) => [{ name, path: dir, enabled: true, include_subdirectories: false, balancing: repeats,
  balancing_strategy: 'REPEATS', text: { prompt_source: 'sample' } }];
// Seconds per training step and before the first one, for a card about as fast as an RTX 5090 (measured on one at 1024, but SD 1.5 is a guess).
// Others by their speed next to it, from their names; a card that is not here: by its memory, and the page says it is a wild guess.
const PACE = { xl: [1.2, 40], sd: [0.35, 30], anima: [1.21, 60], klein: [1.65, 125], zit: [2.25, 100] };
const CARDS = [[/5090(?! ?(d|laptop))/, 1], [/4090(?! ?laptop)/, .72], [/5080(?! ?laptop)/, .6], [/4080(?! ?laptop)/, .5], [/5070 ?ti(?! ?laptop)/, .5], [/4070 ?ti/, .4], [/5090/, .6], [/4090/, .42], [/3090/, .42], [/5070/, .36], [/4070 ?super/, .34],
  [/4070/, .28], [/3080/, .36], [/5060/, .25], [/4060/, .18], [/3070/, .24], [/3060/, .16], [/a6000|6000 ada/, .6]];
export function pace(kind, blocks, gpu, own, res) { // → { step, start, sure }: seconds, and 2 = measured on this PC, 1 = known card, 0 = guess
  if (own?.step > 0) return { step: own.step, start: own.start || PACE[kind][1], sure: 2 };
  const n = String(gpu?.name || '').toLowerCase(), hit = n && CARDS.find(([re]) => re.test(n))?.[1], f = hit || Math.min(.6, Math.max(.12, (gpu?.gb || 12) / 60));
  return { step: PACE[kind][0] * (kind === 'anima' ? Math.max(1, (blocks || 28) / 28) : 1) * (res ? Math.max(.3, (res / 1024) ** 2) : 1) / f, start: PACE[kind][1] / Math.max(.4, f), sure: hit ? 1 : 0 };
}
// One progress line taken into a run (me). The step count starts again with each epoch; the speed is measured from step lines only, and
// from the third step on (the first ones are slow: loading, compiling). total: OneTrainer's own count replaces the expected one.
export function noteProgress(me, r, now) {
  if (r.epoch > me.epoch) me.step = 0;
  Object.assign(me, r); if (!('step' in r)) return;
  if (me.epochs && me.steps) me.total = me.epochs * me.steps;
  const n = me.epoch * me.steps + me.step;
  if (!me.at && n >= 3) { me.at = now; me.from = n; }
  if (me.at && n > me.from) { me.last = now; me.n = n; }
}
// root: Studio's folder. forgeDir(): Forge's. models(): a fresh model scan. busy(): a picture, merge, rename or Forge start / stop is under
// way. hold(on): server.mjs's renaming flag (no picture, merge or rename starts while it trains). keepDir(dir): the trainerDir setting.
export function setup({ root, forgeDir, settings, keepDir, models, incognito, busy, hold, forge, forgeUp, forgeCtl, move, explorer, gpu = async () => ({ name: '', gb: null }), ollama }) {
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

  // ---------- training files (trainfiles.mjs): Studio's train\models\<type>, only what the user asked for ----------
  const getter = makeGetter({ dir: path.join(root, 'train'), again: 'Get training files' }), kindDir = k => path.join(root, 'train', 'models', k);
  const missing = (k, main) => filesOf(k, main).filter(f => !getter.have(f));
  const filesView = () => Object.fromEntries(Object.keys(KINDS).filter(k => KINDS[k].files).map(k => [k, { label: KINDS[k].label, official: KINDS[k].official, license: KINDS[k].license,
    parts: !missing(k, false).length, main: !missing(k, true).length, partsBytes: getter.toFetch(null, missing(k, false)), mainBytes: getter.toFetch(null, missing(k, true)),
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
      else if (!why && KINDS[kind].files && !blocks) why = `${name} is not a kind of ${KINDS[kind].label} file OneTrainer can read. Pick another checkpoint.`;
    } else blocks = kind === 'anima' ? 28 : 0;
    const ot = dirNow();
    if (ot && !trainerProblem(ot) && !fs.existsSync(path.join(ot, KINDS[kind].preset))) { why = `Your OneTrainer is too old for ${KINDS[kind].label}: update it first (update.bat in its folder).`; small = instead = false; }
    const res = trainRes(kind, card.gb);
    return { kind, main, name, file, small, instead: instead || small, blocks, res, why, pace: pace(kind, blocks, card, readSpeeds()[speedKey(kind, blocks, res)], res), card: card.name };
  }
  async function getFiles(kind, main) {
    if (!KINDS[kind]?.files) throw no('There are no training files for that model type');
    if (run?.p || starting) throw no('Wait until the training is done', 409);
    if (getter.state().busy) throw no('Training files are being downloaded already', 409);
    getter.getFiles(kind, filesOf(kind, main)).catch(() => {}); // the state has the message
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

  // Studio was closed or crashed during a training: its working files (a checkpoint's copy is several GB) go. The links in base\ are only unlinked.
  try { for (const d of fs.readdirSync(path.join(root, 'train'))) if (/^\d{13}$/.test(d)) for (const x of ['base', 'cache', 'workspace']) { const f = path.join(root, 'train', d, x); if (fs.existsSync(f)) rmTree(f); } } catch {}
  let starting = false; // between Start and OneTrainer running
  let run = null; // { p (null once ended), name, trigger, epoch, epochs, step, steps, loss, error, done, stopped, tail, warn, restart }
  async function state() {
    const dir = dirNow(), problem = dir ? trainerProblem(dir) : 'not found', up = await forgeUp(), now = Date.now();
    return { dir, problem, found: !problem, busy: !!run?.p || starting, starting: starting && !run?.p, ...(run && !(starting && !run.p) && { name: run.name, trigger: run.trigger, epoch: run.epoch, epochs: run.epochs, step: run.step, steps: run.steps,
      loss: run.loss, error: run.error, done: run.done, stopped: run.stopped, warn: run.warn, elapsed: Math.round((now - run.t0) / 1000), left: run.p ? trainLeft({ ...run, now }) : 0, log: cleanLog(run.tail, 200) }),
      lastDataset: settings().datasetFolder || '', batch: problem ? {} : Object.fromEntries(Object.keys(KINDS).map(k => [k, presetBatch(dir, k)])), files: filesView(), get: getter.state(),
      cap: cap && { busy: cap.busy, done: cap.done, of: cap.of, failed: cap.failed, stopped: !!cap.stopped, error: cap.error }, forge: { up, managed: forgeCtl.managed() } };
  }

  async function start(b) {
    if (starting) throw no('A LoRA is being trained already', 409);
    starting = true; try { return await begin(b); } finally { starting = false; }
  }
  async function begin(b) {
    if (cap?.busy) throw no('Wait until the captions are written', 409);
    if (getter.state().busy) throw no('Wait until the training files are downloaded', 409);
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
    if (loraNameTaken(name, Object.entries(models()).filter(([, x]) => x.kind === 'lora').map(([f]) => f), here))
      throw no(`Forge already has a LoRA called ${name}, or files of that name in its Lora folder: pick another name`, 409);
    const trigger = typeof b.trigger === 'string' ? b.trigger.trim() : '';
    if (trigger.length > 100 || /[\r\n]/.test(trigger)) throw no('The trigger word is one line of 100 characters at most');
    const { epochs, rank, repeats } = b, lr = [0, 1, 2].includes(b.speed) && KINDS[kind].rates[b.speed];
    if (!Number.isInteger(epochs) || epochs < 1 || epochs > 100) throw no('Epochs: 1 to 100');
    if (!RANKS.includes(rank)) throw no(`Size of the LoRA: one of ${RANKS.join(', ')}`);
    if (!lr) throw no('Pick a learning speed');
    if (!Number.isInteger(repeats) || repeats < 1 || repeats > 50) throw no('Repeats per picture: 1 to 50');
    if (!base.main && KINDS[kind].files) { // the checkpoint may be copied for OneTrainer, and goes again afterward
      const need = fs.statSync(base.file).size + 4e9, s = fs.statfsSync(root);
      if (s.bavail * s.bsize < need) throw no(`Training needs about ${Math.ceil(need / 1e9)} GB of free space beside Studio while it runs`);
    }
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
    if (!base.main && KINDS[kind].files) model = await prepare({ file: base.file, files: kindDir(kind), home });
    fs.writeFileSync(cfg, JSON.stringify(trainConfig({ ...model, res: base.res, out, concepts, work: home, epochs, rank, lr }), null, 2));
    fs.mkdirSync(path.join(root, 'logs'), { recursive: true });
    log = fs.createWriteStream(path.join(root, 'logs', 'train.log'));
    log.on('error', e => console.error('Could not write logs\\train.log:', e.message));
    // Page values reach OneTrainer only through the two JSON files; the arguments are Studio's own. STUDIO_TRAIN_PY: another program (tests).
    const py = process.env.STUDIO_TRAIN_PY || path.join(dir, 'venv', 'Scripts', 'python.exe');
    p = spawn(py, ['scripts/train.py', '--preset-path', KINDS[kind].preset, '--config-path', cfg], { cwd: dir, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, PYTHONUNBUFFERED: '1', PYTHONIOENCODING: 'utf-8' } });
    } catch (e) { log?.end(); rmTree(home); hold(false); if (restart) forgeCtl.start().catch(() => {}); throw no(`Training could not start: ${e.message}`, 500); }
    const me = run = { p, name, trigger, epoch: 0, epochs: 0, step: 0, steps: 0, loss: null, error: '', done: '', stopped: false, tail: '', restart,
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
      if (me.p !== p) return; me.p = null; hold(false); log.end();
      try {
        if (me.stopped) me.error = 'Stopped';
        else if (why) me.error = why;
        else if (!fs.existsSync(out)) me.error = 'OneTrainer ended without writing the LoRA file';
        else {
          try { move(out, target, false); } catch (e) { throw no(`${e.code === 'EEXIST' ? `A LoRA called ${name} appeared in Forge’s Lora folder meanwhile` : `Could not move the LoRA into Forge’s Lora folder (${e.message})`}: the new one is kept in ${out}`); }
          const side = target.replace(/\.safetensors$/, '.json');
          try { fs.writeFileSync(side, JSON.stringify({ description: `Trained with OneTrainer on ${base.name}`, 'sd version': kind, 'activation text': trigger,
            'preferred weight': 0, 'negative text': '', notes: `${epochs} epochs, rank ${rank}, learning rate ${lr}, ${repeats} repeats per picture` }, null, 4), { flag: 'wx' }); } catch {}
          me.done = name;
          if (me.n - me.from >= 20) try { fs.writeFileSync(speeds, JSON.stringify({ ...readSpeeds(), [speedKey(kind, base.blocks, base.res)]: { step: (me.last - me.at) / 1000 / (me.n - me.from), start: (me.at - me.t0) / 1000 } }, null, 2)); } catch {}
          if (!restart && await forgeUp()) forge('POST', '/sdapi/v1/refresh-loras').catch(() => {});
        }
      } catch (e) { me.error = e.message; console.error('Training:', e.message); }
      finally {
        rmTree(path.join(home, 'workspace')); rmTree(path.join(home, 'cache')); rmTree(path.join(home, 'base')); if (!fs.existsSync(out)) rmTree(outDir); // the config and the log stay; a finished LoRA that could not move too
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
      if (b.op === 'base') { const { file, ...r } = await baseOf(b.base); return { ...r, ready: !KINDS[r.kind].files || !missing(r.kind, r.main).length }; }
      if (b.op === 'files') return getFiles(b.kind, b.main === true);
      if (b.op === 'filesstop') { getter.cancel(); return state(); }
      if (b.op === 'filesremove') { if (!KINDS[b.kind]?.files) throw no('Unknown model type'); if (run?.p || starting) throw no('Wait until the training is done', 409); getter.removeFiles(filesOf(b.kind, true)); return state(); }
      if (b.op === 'vision') { const o = await ollama?.(new URL('http://x/studio/ollama?fresh=1'), { method: 'GET' }, ''); return { up: !!o?.up, job: o?.job, model: o?.up ? await ollama.vision() : '', suggested: VISION }; }
      if (b.op === 'caption') return caption(b);
      if (b.op === 'captionstop') { cap?.stop(); return state(); }
      if (b.op === 'look') return look(typeof b.dataset === 'string' ? b.dataset.trim() : '');
      if (b.op === 'reveal') { const dir = dirNow(); if (!dir || trainerProblem(dir)) throw no('OneTrainer was not found', 404); explorer(`"${dir}"`); return { ok: true }; }
      throw no('Unknown action');
    }
    return null;
  }
  route.busy = () => !!run?.p || starting;
  route.working = () => route.busy() || getter.state().busy || !!cap?.busy; // Studio does not close itself meanwhile
  return route;
}
