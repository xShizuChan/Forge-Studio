// Forge Studio: the Train a LoRA tab (server side). OneTrainer (a separate free program) does the training; Studio finds it, never
// installs it, and runs its own command line: scripts\train.py with one of OneTrainer's built-in LoRA presets plus a small config of
// Studio's (train\<number>\config.json, concepts.json in Studio's folder, a new folder per run). SDXL-family and SD 1.5 checkpoints only. The finished file
// is moved into Forge's Lora folder (never over a LoRA that is there) with a sidecar that names its trigger word. Node stdlib only.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { cleanLog } from './forge-proc.mjs';
import { nameProblem } from './models.mjs';
import { trainProgress, trainSteps } from './public/train.js';
export { trainProgress, trainSteps };

const no = (msg, code = 400) => Object.assign(new Error(msg), { code });
// OneTrainer's own LoRA presets, by Forge's model type (models.mjs arch). Paths inside OneTrainer's folder.
export const PRESETS = { xl: 'training_presets/SDXL/#sdxl 1.0 LoRA.json', sd: 'training_presets/SD1.5/#sd 1.5 LoRA.json' };
export const RANKS = [4, 8, 16, 32, 64], RATES = [5e-5, 1e-4, 3e-4];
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
// so OneTrainer's own training_samples file is never used for this run.
export const trainConfig = ({ base, out, concepts, work, epochs, rank, lr }) => ({
  base_model_name: base, output_model_destination: out, concept_file_name: concepts, workspace_dir: path.join(work, 'workspace'), cache_dir: path.join(work, 'cache'),
  epochs, lora_rank: rank, lora_alpha: rank / 2, learning_rate: lr, tensorboard: false, samples: [] });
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
// root: Studio's folder. forgeDir(): Forge's. models(): a fresh model scan. busy(): a picture, merge, rename or Forge start / stop is under
// way. hold(on): server.mjs's renaming flag (no picture, merge or rename starts while it trains). keepDir(dir): the trainerDir setting.
export function setup({ root, forgeDir, settings, keepDir, models, incognito, busy, hold, forge, forgeUp, forgeCtl, move, explorer }) {
  const rmTree = d => { try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 3 }); } catch (e) { console.error(`Could not delete ${d}: ${e.message}`); } };
  const places = () => ['C:\\OneTrainer', path.join(path.dirname(forgeDir()), 'OneTrainer')];
  const dirNow = () => settings().trainerDir || places().find(d => !trainerProblem(d)) || '';
  const presetBatch = (dir, arch) => { try { return +JSON.parse(fs.readFileSync(path.join(dir, PRESETS[arch]), 'utf8')).batch_size || 1; } catch { return 1; } };
  function look(dataset) { // { images, bare }: pictures in the folder (not its subfolders), and how many of them have no .txt
    if (!localPath(dataset)) throw no('Type the whole path of the dataset folder on this PC, like D:\\datasets\\mika');
    let names; try { names = fs.readdirSync(dataset); } catch { throw no(`There is no folder ${dataset}`, 404); }
    const lower = new Set(names.map(n => n.toLowerCase())), pics = names.filter(n => PICS.test(n));
    return { images: pics.length, bare: pics.filter(n => !lower.has(n.replace(PICS, '.txt').toLowerCase())).length };
  }

  let run = null; // { p (null once ended), name, trigger, epoch, epochs, step, steps, loss, error, done, stopped, tail, warn, restart }
  async function state() {
    const dir = dirNow(), problem = dir ? trainerProblem(dir) : 'not found', up = await forgeUp();
    return { dir, problem, found: !problem, busy: !!run?.p, ...(run && { name: run.name, trigger: run.trigger, epoch: run.epoch, epochs: run.epochs, step: run.step, steps: run.steps,
      loss: run.loss, error: run.error, done: run.done, stopped: run.stopped, warn: run.warn, log: cleanLog(run.tail, 200) }),
      lastDataset: settings().datasetFolder || '', batch: problem ? {} : { xl: presetBatch(dir, 'xl'), sd: presetBatch(dir, 'sd') }, forge: { up, managed: forgeCtl.managed() } };
  }

  async function start(b) {
    if (run?.p) throw no('A LoRA is being trained already', 409);
    if (incognito()) throw no('Training is off while incognito: it writes a LoRA file, a config and a log', 409);
    const dir = dirNow(), why = dir ? trainerProblem(dir) : 'OneTrainer was not found: tell Studio where it is first';
    if (why) throw no(why, 409);
    if (busy()) throw no('Wait until the picture is finished and nothing is being merged, renamed or started, then train', 409);
    const ds = typeof b.dataset === 'string' ? b.dataset.trim() : '', seen = look(ds), dataset = path.win32.resolve(ds);
    if (seen.images < 5) throw no(`That folder has ${seen.images} picture${seen.images === 1 ? '' : 's'}: training needs 5 at least`);
    const c = typeof b.base === 'string' && Object.values(models()).find(x => x.kind === 'ckpt' && x.rel === b.base);
    if (!c) throw no('That checkpoint is not in Forge’s model folders any more', 404);
    if (!PRESETS[c.arch]) throw no('Studio can set up training for SDXL-family and SD 1.5 checkpoints. For other model types, use OneTrainer itself.');
    const name = typeof b.name === 'string' ? b.name.trim() : '', bad = nameProblem(name); if (bad) throw no(bad);
    const loraDir = path.join(forgeDir(), 'models', 'Lora'), target = path.join(loraDir, name + '.safetensors');
    let here = []; try { here = fs.readdirSync(loraDir); } catch {}
    if (loraNameTaken(name, Object.entries(models()).filter(([, x]) => x.kind === 'lora').map(([f]) => f), here))
      throw no(`Forge already has a LoRA called ${name}, or files of that name in its Lora folder: pick another name`, 409);
    const trigger = typeof b.trigger === 'string' ? b.trigger.trim() : '';
    if (trigger.length > 100 || /[\r\n]/.test(trigger)) throw no('The trigger word is one line of 100 characters at most');
    const { epochs, rank, lr, repeats } = b;
    if (!Number.isInteger(epochs) || epochs < 1 || epochs > 100) throw no('Epochs: 1 to 100');
    if (!RANKS.includes(rank)) throw no(`Size of the LoRA: one of ${RANKS.join(', ')}`);
    if (!RATES.includes(lr)) throw no('Pick a learning speed');
    if (!Number.isInteger(repeats) || repeats < 1 || repeats > 50) throw no('Repeats per picture: 1 to 50');
    // The graphics card: a Forge with a model loaded next to a training runs out of memory. The page asks; this is the check.
    let restart = false;
    if (await forgeUp()) {
      if (b.forge === 'stop') { if (!forgeCtl.managed()) throw no('Studio did not start this Forge, so it will not stop it: unload its model instead', 409); await forgeCtl.stop(); restart = true; }
      else if (b.forge === 'unload') await forge('POST', '/sdapi/v1/unload-checkpoint').catch(() => {});
      else throw no('Forge has a model on the graphics card. Unload Forge’s model first (or stop Forge): training next to it runs out of memory.', 409);
    }
    if (run?.p || busy()) { if (restart) forgeCtl.start().catch(() => {}); throw no('Something else started meanwhile: try again in a moment', 409); }

    // A folder of its own per run, named by Studio (D4: no page text in OneTrainer's arguments): an earlier run's folder, with a LoRA it
    // kept after a name clash, is never touched.
    let id = Date.now(); while (fs.existsSync(path.join(root, 'train', String(id)))) id++;
    const home = path.join(root, 'train', String(id)), outDir = path.join(home, 'out'), out = path.join(outDir, name + '.safetensors');
    fs.mkdirSync(outDir, { recursive: true });
    const base = path.win32.isAbsolute(c.rel) ? c.rel : path.join(forgeDir(), 'models', ...c.rel.split('/'));
    const cfg = path.join(home, 'config.json'), concepts = path.join(home, 'concepts.json');
    fs.writeFileSync(concepts, JSON.stringify(trainConcepts({ name, path: dataset, repeats }), null, 2));
    fs.writeFileSync(cfg, JSON.stringify(trainConfig({ base, out, concepts, work: home, epochs, rank, lr }), null, 2));
    fs.mkdirSync(path.join(root, 'logs'), { recursive: true });
    const log = fs.createWriteStream(path.join(root, 'logs', 'train.log'));
    log.on('error', e => console.error('Could not write logs\\train.log:', e.message));
    // Page values reach OneTrainer only through the two JSON files; the arguments are Studio's own. STUDIO_TRAIN_PY: another program (tests).
    const py = process.env.STUDIO_TRAIN_PY || path.join(dir, 'venv', 'Scripts', 'python.exe');
    let p; try { p = spawn(py, ['scripts/train.py', '--preset-path', PRESETS[c.arch], '--config-path', cfg], { cwd: dir, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, PYTHONUNBUFFERED: '1', PYTHONIOENCODING: 'utf-8' } }); }
    catch (e) { log.end(); if (restart) forgeCtl.start().catch(() => {}); throw e; }
    hold(true);
    const me = run = { p, name, trigger, epoch: 0, epochs: 0, step: 0, steps: 0, loss: null, error: '', done: '', stopped: false, tail: '', restart,
      warn: seen.bare ? `${seen.bare} picture${seen.bare === 1 ? ' has' : 's have'} no text file: ${seen.bare === 1 ? 'it trains' : 'they train'} without a description.` : '' };
    let part = '';
    const take = d => {
      const t = d.toString('utf8'); log.write(t); me.tail = (me.tail + t).slice(-64e3);
      const pieces = (part + t).split(/[\r\n]/); part = pieces.pop();
      for (const l of pieces) { const r = trainProgress(l); if (r) Object.assign(me, r); }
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
          try { fs.writeFileSync(side, JSON.stringify({ description: `Trained with OneTrainer on ${path.basename(base)}`, 'sd version': c.arch, 'activation text': trigger,
            'preferred weight': 0, 'negative text': '', notes: `${epochs} epochs, rank ${rank}, learning rate ${lr}, ${repeats} repeats per picture` }, null, 4), { flag: 'wx' }); } catch {}
          me.done = name;
          if (!restart && await forgeUp()) forge('POST', '/sdapi/v1/refresh-loras').catch(() => {});
        }
      } catch (e) { me.error = e.message; console.error('Training:', e.message); }
      finally {
        rmTree(path.join(home, 'workspace')); rmTree(path.join(home, 'cache')); if (!fs.existsSync(out)) rmTree(outDir); // the config and the log stay; a finished LoRA that could not move too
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
      if (b.op === 'look') return look(typeof b.dataset === 'string' ? b.dataset.trim() : '');
      if (b.op === 'reveal') { const dir = dirNow(); if (!dir || trainerProblem(dir)) throw no('OneTrainer was not found', 404); explorer(`"${dir}"`); return { ok: true }; }
      throw no('Unknown action');
    }
    return null;
  }
  route.busy = () => !!run?.p;
  return route;
}
