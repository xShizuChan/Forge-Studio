// Forge Studio: a small local server. Serves the web page, forwards /sdapi/* to Forge,
// and does the things a browser can't (save files, open Explorer). Node stdlib only.
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync, execFile } from 'node:child_process';
import { once } from 'node:events';
import { pipeline, PassThrough } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { setup as civitaiSetup } from './civitai.mjs';
import { setup as picsSetup, DATASET_MARK } from './picindex.mjs';
import { setup as ollamaSetup } from './ollama.mjs';
import { setup as trainSetup } from './train.mjs';
import { setup as comfySetup, SAY as COMFY_SAY, probeParse } from './comfy.mjs';
import { route as danbooru } from './danbooru.mjs';
import { scan as scanModels, planRename, planDelete, planMerge, renameFiles, usedKeys, seedUse, noteUse } from './models.mjs';
import { renameIn } from './public/rename.mjs';
import { whoIn } from './public/cards.js';
import { pngChunks } from './public/pnginfo.js';
import { markBox, stampSpec } from './public/mark.js';
import { loadTags, searchTags, tagQuery } from './tags.mjs';
import { makeForge, extraProblem, pageBook, forgePython, parseUserBat } from './forge-proc.mjs';
import { installState, installExtension, installFromIndex, extensionIndex, hasRembg } from './extinstall.mjs';
import { makeSmart } from './smartselect.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const FORGE = new URL(process.env.FORGE_URL || 'http://127.0.0.1:7860');
const PORT = Number(process.env.PORT || 7900); // away from 7860+, which Forge counts up through when it starts twice
const DATA = path.join(ROOT, 'studio-data.json');
const DEFAULTS = path.join(ROOT, 'default-data.json');
const PUBLIC = path.join(ROOT, 'public');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4' }; // .txt, .mp3…: the Learn tab's lessons
// The Learn tab's lessons: every .txt in public\learn, by file name; the title is the "# " line, the time the "~ " line.
export function lessons(dir = path.join(PUBLIC, 'learn')) {
  let names = []; try { names = fs.readdirSync(dir).filter(n => n.endsWith('.txt')).sort(); } catch { return []; }
  return names.map(file => {
    const head = fs.readFileSync(path.join(dir, file), 'utf8').split(/\r?\n/, 12);
    return { file, title: (head.find(l => l.startsWith('# ')) || '').slice(2).trim() || file.replace(/^\d+[-_ ]*/, '').replace(/\.txt$/, ''), minutes: (head.find(l => l.startsWith('~')) || '').slice(1).trim() };
  });
}
const IMAGES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif' };
const MEDIA = { ...IMAGES, '.mp4': 'video/mp4' }; // what /studio/file serves: gallery pictures, videos and their exports
const FFMPEG = process.env.FFMPEG || 'ffmpeg'; // Video mode encodes and exports with ffmpeg from PATH
const SMI = process.env.NVIDIA_SMI || 'nvidia-smi'; // the graphics card meter in the header reads its numbers from NVIDIA's own program
export const VERSION = '2.3.0';
// Update check: "owner/name" of Studio's GitHub repository (STUDIO_UPDATE_REPO overrides it; set it to "" for no check at all).
const UPDATE_REPO = (r => /^[\w.-]+\/[\w.-]+$/.test(r) ? r : '')(process.env.STUDIO_UPDATE_REPO ?? 'xShizuChan/Forge-Studio');
// Forge's folder (read: models, tags, wildcards; written: CivitAI downloads into its model folders, and a model file renamed in Settings → Models). The FORGE_DIR environment
// variable wins over the setting (Settings → Forge, or the welcome guide); without either, the one Forge found in the usual
// places (findForgeDirs), else Forge Neo's standard folder.
const STD_FORGE_DIR = 'C:\\sd-webui-forge-classic-neo\\sd-webui-forge-classic-neo';
const FORGE_BASES = ['C:\\', 'D:\\', os.homedir(), ...['Desktop', 'Documents', 'Downloads'].map(d => path.join(os.homedir(), d)), path.dirname(ROOT)];
let foundForge = null; // the folders findForgeDirs found, looked up once (again when Settings or the welcome guide ask)
const foundOne = () => { foundForge ??= findForgeDirs(FORGE_BASES); return foundForge.length === 1 ? foundForge[0] : ''; };
const forgeDir = () => process.env.FORGE_DIR || data.settings.forgeDir || foundOne() || STD_FORGE_DIR;
const modelDirs = () => ['Lora', 'Stable-diffusion'].map(d => path.join(forgeDir(), 'models', d));
// Model folders Forge was given in its options (webui-user.bat or Settings → Forge): --ckpt-dirs / --lora-dirs, each may come
// more than once, with "=" or a space, quoted when the path has spaces. → [[folder, 'ckpt' | 'lora']]. Studio reads their files'
// types; it renames and puts previews only in Forge's own folders.
export function argDirs(s) {
  const t = (String(s).match(/(?:"[^"]*"|'[^']*'|[^\s"']+)+/g) || []).map(x => x.replace(/["']/g, '')), out = [];
  for (let i = 0; i < t.length; i++) {
    const [, n, v] = /^(--[\w-]+)(?:=(.*))?$/.exec(t[i]) || [], kind = { '--ckpt-dir': 'ckpt', '--ckpt-dirs': 'ckpt', '--lora-dir': 'lora', '--lora-dirs': 'lora' }[n?.toLowerCase()];
    const dir = v ?? (kind && t[i + 1] && !t[i + 1].startsWith('--') ? t[++i] : '');
    if (kind && dir) out.push([dir, kind]);
  }
  return out;
}
const extraModelDirs = () => argDirs(`${forgeCtl.info().user || ''} ${data.settings.forgeArgs || ''}`).map(([d, k]) => [path.resolve(forgeDir(), d), k]);
// Started by the desktop shortcut ("Start Forge Studio.bat" min): Studio runs in the background with no window, so closing
// Studio's page is what ends Studio.
const HIDDEN = process.env.STUDIO_HIDDEN === '1';
if (HIDDEN) for (const k of ['log', 'warn', 'error']) { const say = console[k]; console[k] = (...a) => say(new Date().toLocaleString('sv'), ...a); } // logs\studio.log says when
const LAUNCHER = process.env.STUDIO_LAUNCHER === '1'; // started by "Start Forge Studio.bat": exit code 75 makes it start Studio again (Restart Studio)
const BG = process.env.STUDIO_BG === '1'; // the background copy (below): Restart Studio starts a new one itself
// "node server.mjs --background" (the .bat's "min"): start this server again with no window and no console, its messages in
// logs\studio.log, then end. Node's own detached start: no script host, nothing hidden by a script.
function startBackground(extra = {}) {
  fs.mkdirSync(path.join(ROOT, 'logs'), { recursive: true });
  const log = fs.openSync(path.join(ROOT, 'logs', 'studio.log'), 'a');
  spawn(process.execPath, [fileURLToPath(import.meta.url)], { cwd: ROOT, detached: true, windowsHide: true, stdio: ['ignore', log, log],
    env: { ...process.env, STUDIO_HIDDEN: '1', STUDIO_BG: '1', ...extra } }).unref();
  fs.closeSync(log);
}
if (process.argv.includes('--background')) { startBackground(); process.exit(0); }

// ---------- data file (settings, presets, prompt library, gallery history) ----------
// Backups (Settings → Saving → Backups): copies of the data file in .\backups, one a day made just before that day's first write
// (studio-data-YYYY-MM-DD.json), and timed ones ("Back up now", before a restore: -HHMMSS). The newest 14 are kept.
const BACKUPS = path.join(ROOT, 'backups');
export const BACKUP_NAME = /^studio-data-\d{4}-\d{2}-\d{2}(-\d{6})?\.json$/;
const two = n => String(n).padStart(2, '0');
export const backupDay = (d = new Date()) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const backupKey = n => n.slice(0, -5); // a day's own backup sorts before that day's timed ones
const backupsByAge = names => names.filter(n => BACKUP_NAME.test(n)).sort((a, b) => backupKey(a) < backupKey(b) ? -1 : 1);
export const backupsToDrop = (names, keep = 14) => { const b = backupsByAge(names); return b.slice(0, Math.max(0, b.length - keep)); };
let loadNote = ''; // said on the page when it opens (forPage notice): the data file could not be read at start
let leftOver = new Set(); // the unsaved pictures from last time (clearUnsaved at start): said the same way for as long as they are unsaved
function loadData() {
  if (!fs.existsSync(DATA)) fs.copyFileSync(DEFAULTS, DATA);
  const read = f => { const d = JSON.parse(fs.readFileSync(f, 'utf8')); if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('not a data file'); return d; };
  let d;
  try { d = read(DATA); } catch (e) { // unreadable: kept in backups, the newest backup that reads is loaded (else the defaults)
    console.error(`Studio's data file could not be read (${e.message})`);
    fs.mkdirSync(BACKUPS, { recursive: true }); fs.renameSync(DATA, path.join(BACKUPS, `broken-${Date.now()}.json`));
    for (const n of backupsByAge(fs.readdirSync(BACKUPS)).reverse()) try { d = read(path.join(BACKUPS, n)); fs.copyFileSync(path.join(BACKUPS, n), DATA);
      loadNote = `Studio's data file could not be read, so the backup from ${n.slice(12, 22)} was loaded. The unreadable file is kept in the backups folder.`; break; } catch {}
    if (!d) { fs.copyFileSync(DEFAULTS, DATA); d = read(DATA); loadNote = 'Studio’s data file could not be read and there was no backup, so Studio starts fresh. The unreadable file is kept in the backups folder.'; }
  }
  return { ckptSettings: {}, catalog: [], ...JSON.parse(fs.readFileSync(DEFAULTS, 'utf8')), ...d }; // new keys from later versions get their defaults (ckptSettings, catalog: default-data.json is left alone)
}
let data = loadData();
data.settings.saveFolder ||= path.join(os.homedir(), 'Pictures', 'Forge Studio'); // a fresh install: this PC's Pictures folder
data.rev ||= {}; // per collection: bumped on every write, so a stale tab can't overwrite a newer copy (PUT /studio/data)
// Incognito (POST /studio/incognito): null, or { settings } = the settings as they were at switch-on. While it is on, the
// file gets those settings and no incognito pictures, whoever calls saveData(); switching off puts them back in memory too.
let incog = null;
// This run of the server: a page that sees another one knows Studio restarted (incognito ended, unsaved pictures gone).
const BOOT = globalThis.crypto.randomUUID();
export const forDisk = (d, inc) => ({ ...d, history: d.history.filter(h => !h.incog), ...(inc && { settings: inc.settings }) });
// A setting the server itself changes (CivitAI key, Forge's folders): kept in incognito too (no personal content).
function keep(key, value) {
  for (const s of [data.settings, incog?.settings].filter(Boolean)) if (value === undefined) delete s[key]; else s[key] = structuredClone(value);
}
// Secrets the server keeps (each set only by its own route, through keep()): the page never gets the value, only a yes / no flag
// under the name on the right (it is never written back either: see the PUT route and restoreData).
export const SECRETS = { civitaiKey: 'civitaiKeySet', discordWebhook: 'discordSet' };
export function pageSettings(settings) {
  const out = { ...settings };
  for (const [k, flag] of Object.entries(SECRETS)) { delete out[k]; out[flag] = !!settings[k]; }
  return out;
}
const dropFlags = s => { const out = { ...s }; for (const flag of Object.values(SECRETS)) delete out[flag]; return out; };
let backedUp = ''; // the day whose backup is there
function saveData() {
  const day = backupDay();
  if (backedUp !== day) try { if (!fs.existsSync(path.join(BACKUPS, `studio-data-${day}.json`))) backupNow(); backedUp = day; } // never blocks a save
  catch (e) { console.error('Could not back up the data file:', e.message); }
  fs.writeFileSync(DATA + '.tmp', JSON.stringify(forDisk(data, incog), null, 2));
  fs.renameSync(DATA + '.tmp', DATA); // atomic-ish: never leaves a half-written file
}
// The data file as it is on disk now (so never anything from incognito); tag: '' (the day's own) or -HHMMSS. The oldest past 14 go.
function backupNow(tag = '') {
  fs.mkdirSync(BACKUPS, { recursive: true });
  const name = `studio-data-${backupDay()}${tag}.json`;
  fs.copyFileSync(DATA, path.join(BACKUPS, name));
  for (const n of backupsToDrop(fs.readdirSync(BACKUPS))) rm(path.join(BACKUPS, n));
  return name;
}
const backupTime = (d = new Date()) => '-' + [d.getHours(), d.getMinutes(), d.getSeconds()].map(two).join('');
// A save folder the page may set: on a drive of this PC once its [tokens] are filled in (\\server\share would be touched on every save).
const saveFolderOk = f => localPath(fillTokens(String(f ?? ''), SAMPLE));
// Restore: the collections and settings of backup b over cur. History, albums, revisions, the server's own settings (CivitAI key,
// Forge's folder…) and the background stay as they are now; so does the save folder when the backup's is not one the page may set.
export function restoreData(cur, b, folderOk = saveFolderOk) {
  const plain = v => !!v && typeof v === 'object' && !Array.isArray(v);
  if (!plain(b) || !plain(b.settings) || !Array.isArray(b.presets) || !Array.isArray(b.prompts)) throw Object.assign(new Error('That backup can’t be read'), { code: 400 });
  const out = { ...cur }, s = dropFlags(b.settings);
  for (const k of ['presets', 'prompts', 'characters', 'poses', 'folders', 'modelTags', 'typeExtras', 'loraPrefs', 'ckptSettings', 'manga']) if (b[k] !== undefined) out[k] = b[k];
  if (b.catalog !== undefined) out.catalog = Array.isArray(b.catalog) ? b.catalog.slice(0, 500) : []; // the style catalog: a list, 500 at most
  for (const x of [...SERVER_ONLY, 'background']) { delete s[x]; if (cur.settings[x] !== undefined) s[x] = cur.settings[x]; }
  if (!folderOk(s.saveFolder)) s.saveFolder = cur.settings.saveFolder;
  out.settings = s;
  return out;
}
// GET /studio/backups: newest first
function backupList() {
  let names = []; try { names = fs.readdirSync(BACKUPS); } catch {}
  return backupsByAge(names).reverse().flatMap(name => { try { const st = fs.statSync(path.join(BACKUPS, name)); return [{ name, bytes: st.size, time: st.mtime.toISOString() }]; } catch { return []; } });
}
// POST /studio/backups { op: now | reveal | restore, name }
function backupOp({ op, name }) {
  const no = (msg, code) => { throw Object.assign(new Error(msg), { code }); };
  if (op === 'now') return { name: backupNow(backupTime()), items: backupList() };
  if (op === 'reveal') { fs.mkdirSync(BACKUPS, { recursive: true }); explorer(`"${BACKUPS}"`); return { ok: true }; }
  if (op !== 'restore') no('Unknown action', 400);
  const f = typeof name === 'string' && BACKUP_NAME.test(name) && path.join(BACKUPS, name);
  if (!f || !fs.existsSync(f)) no('That backup is not there any more', 404);
  if (incog) no('Switch incognito off first, then restore', 409);
  if (making()) no('Wait until the picture is finished, then restore', 409);
  if (renaming) no(busyMsg(), 409);
  let b; try { b = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { no('That backup can’t be read', 400); }
  const next = restoreData(data, b); // checked before anything is written
  backupNow(backupTime()); // what is there now, so the restore can be undone
  data = next;
  for (const k of KEYS) data.rev[k] = (data.rev[k] || 0) + 1; // every tab takes the collections again
  saveData();
  return forPage();
}

// ---------- Forge calls (http.request: no 5-minute fetch timeout on long generations) ----------
// raw: resolve the response as a Buffer (a video's frames can be hundreds of MB, more than one JS string holds).
function forge(method, p, body, raw) {
  return new Promise((resolve, reject) => {
    const req = http.request(new URL(p, FORGE), { method, headers: { 'content-type': 'application/json' } }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        if (res.statusCode >= 400) return reject(new Error(`Forge ${res.statusCode}: ${buf.toString('utf8', 0, 2000)}`));
        if (raw) return resolve(buf);
        const text = buf.toString('utf8');
        try { resolve(JSON.parse(text)); } catch { resolve(text); }
      });
    });
    req.on('error', e => reject(new Error(`Can't reach Forge at ${FORGE.origin} (is it running with --api?) ${e.message}`)));
    if (body !== undefined) req.write(JSON.stringify(body));
    req.end();
  });
}

// Is anything listening on Forge's port? A plain TCP connect (no HTTP, so Forge's log gets no line per check).
// The port opens some seconds before the API answers: the page loads its lists before it calls Forge connected.
const forgeUp = () => new Promise(ok => {
  const s = net.connect(+FORGE.port || 80, FORGE.hostname.replace(/^\[|\]$/g, ''));
  const end = up => { s.destroy(); ok(up); };
  s.setTimeout(1000, () => end(false)); s.on('connect', () => end(true)); s.on('error', () => end(false));
});

// ---------- file naming, like Forge's "Images filename pattern" + "replace action" ----------
const pad = n => String(n).padStart(2, '0');
const clean = s => String(s).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim();
export function fillTokens(pattern, t) {
  const d = t.date;
  const map = {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}-${pad(d.getMinutes())}-${pad(d.getSeconds())}`,
    seed: t.seed, preset: t.preset || 'custom', model: (t.model || '').replace(/\.[^.]+$/, ''),
  };
  return pattern.replace(/\[(\w+)\]/g, (m, k) => (k in map ? clean(map[k]) : m));
}
// The filled file name pattern as one safe Windows name: no \ / : * ? " < > |, no trailing dots or spaces, not CON, NUL, COM1…
export function fileBase(s) {
  let n = clean(s).replace(/[. ]+$/, '');
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(n)) n = '_' + n;
  return n || 'image';
}
// tails: other files that take the same name (a video's ".poster.png", " 128x128 12fps.gif"): a name is used only if all are free.
export function pickFilename(dir, base, action, exists = fs.existsSync, ext = '.png', tails = []) {
  const taken = b => [ext, ...tails].some(t => exists(path.join(dir, b + t)));
  if (action === 'Override') return path.join(dir, base + ext);
  let b = base;
  for (let n = 1; taken(b); n++) b = `${base}-${n}`;
  return path.join(dir, b + ext);
}
// Local paths only: an absolute path on a drive letter. \\server\share, //server, \\?\ and \\.\ are refused before any
// file call, because just touching \\host\… makes Windows log in to that host (and hand it a password hash).
export const localPath = f => typeof f === 'string' && !f.includes('\0') && /^[a-z]:[\\/]/i.test(f) && /^[a-z]:\\/i.test(path.win32.resolve(f));
// Is target inside folder (strings only, no file calls; Windows paths ignore case)? The folder itself is not.
const within = (folder, target) => { const r = path.win32.relative(folder.toLowerCase(), target.toLowerCase()); return !!r && !r.startsWith('..') && !path.win32.isAbsolute(r); };

// ---------- unsaved images (auto-save off): kept in ./unsaved until Studio is closed, like Forge's gallery ----------
const UNSAVED = path.join(ROOT, 'unsaved');
const INCOG = path.join(UNSAVED, 'incognito'); // incognito pictures: wiped when Studio closes and again at the next start
const rm = f => { try { fs.rmSync(f, { force: true, maxRetries: 3 }); } catch (e) { console.error(`Could not delete ${f}: ${e.message}`); } }; // a locked file is left, never fatal
// Forge's own copy of a clip goes to unsaved\forge-<start time> (see generate). Only files written within a few hours of
// that time are this job's; anything newer was put there by Forge itself (its video folder pointed here) and is kept.
// Simplification: time-window guess, a per-job file list from Forge would be exact (its API doesn't report the path).
function dropForgeTmp(dir) {
  const t0 = +/forge-(\d+)$/.exec(dir)?.[1] || 0;
  let names = []; try { names = fs.readdirSync(dir); } catch { return; }
  for (const n of names) {
    const f = path.join(dir, n);
    try { const st = fs.statSync(f); if (st.isFile() && st.mtimeMs >= t0 - 6e4 && st.mtimeMs < t0 + 3 * 36e5) rm(f); } catch {}
  }
  try { fs.rmdirSync(dir); } catch (e) { if (e.code !== 'ENOENT') console.warn(`Kept ${dir}: it holds files Forge saved there. Move them somewhere safe.`); }
}
const rmTree = d => { try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 3 }); } catch (e) { console.error(`Could not delete ${d}: ${e.message}`); } }; // a temp folder: a locked file is left, never fatal (quit and start go on)
const filesOf = h => [h.file, h.poster, ...(h.exports || []).map(x => x.file)];
const dropFiles = h => { for (const f of filesOf(h)) if (localPath(f) && within(UNSAVED, f)) rm(f); };
// A temp folder for a copy Studio makes of a picture (a watermarked copy, a post to Discord): inside unsaved\ (incognito\ for an
// incognito picture), never %TEMP%, so a copy of an incognito picture can't outlive Studio. The caller removes it; the wipes below
// and clearUnsaved() remove what a crash left (tmp-*).
const tmpFor = en => { const base = en?.incog || incog ? INCOG : UNSAVED; fs.mkdirSync(base, { recursive: true }); return fs.mkdtempSync(path.join(base, 'tmp-')); };
// The incognito folder is Studio's own: everything in it goes (a clip's forge-* folder by dropForgeTmp's rule).
function wipeIncog() {
  let names = []; try { names = fs.readdirSync(INCOG); } catch { return; }
  for (const n of names) if (/^forge-\d+$/.test(n)) dropForgeTmp(path.join(INCOG, n)); else if (/^tmp-/.test(n)) rmTree(path.join(INCOG, n)); else rm(path.join(INCOG, n));
  try { fs.rmdirSync(INCOG); } catch {}
}
// When Studio closes: delete the files of unsaved gallery entries (and Studio's forge-* temp folders), and the incognito folder.
// An unsaved picture in a manga's panel stays (until you save or delete it), else the panel would be empty after the restart.
// until (ms): only what was there when the browser asked (pageBook due); a picture that was finished later stays. 0, as at start: nobody
// was asked (a crash, or a page nobody clicked in), so they all stay and the page says so (leftNote). None given: all (Quit, Restart, the
// console window). ponytail: the question covers another tab's pictures too; send the page's own count with the bye if that ever matters.
function clearUnsaved(until = Infinity) {
  wipeIncog();
  const used = new Set(), walk = n => { if (!n || typeof n !== 'object') return; if (n.pic?.file) used.add(n.pic.file); for (const v of Object.values(n)) if (v && typeof v === 'object' && v !== n.pic) walk(v); };
  for (const b of data.manga || []) for (const pg of b.pages || []) walk(pg.root);
  const goes = h => { try { return !localPath(h.file) || fs.statSync(h.file).mtimeMs <= until; } catch (e) { return e.code === 'ENOENT'; } }; // no file, no entry
  const gone = data.history.filter(h => h.saved === false && (h.incog || !used.has(h.file) && goes(h)));
  data.history = data.history.filter(h => !gone.includes(h));
  for (const h of gone) dropFiles(h);
  let names = []; try { names = fs.readdirSync(UNSAVED); } catch {}
  for (const n of names) if (/^forge-\d+$/.test(n)) dropForgeTmp(path.join(UNSAVED, n)); else if (/^tmp-/.test(n)) rmTree(path.join(UNSAVED, n));
  leftOver = new Set(data.history.filter(h => h.saved === false && !used.has(h.file)).map(h => h.file));
  if (gone.length) saveData();
}
// Starting and ending go on in any case: another program (a virus scanner, a backup) may hold the data file just now.
const tidyUp = until => { try { clearUnsaved(until); } catch (e) { console.error('Could not clear the unsaved pictures:', e.message); } };
const leftNote = () => {
  const n = leftOver.size && data.history.filter(h => h.saved === false && leftOver.has(h.file)).length;
  return n ? `${n === 1 ? 'An unsaved picture from last time is' : `${n} unsaved pictures from last time are`} still here (Gallery, Unsaved). Save what you want to keep: the rest goes when you close Studio.` : '';
};
// Save into the chosen folder using the name rules (used by auto-save and the Save button). tails: see pickFilename.
function saveTarget(entry, ext = '.png', tails = [], action = data.settings.replaceAction) {
  const s = data.settings, tok = { date: new Date(entry.time), seed: entry.seed, preset: entry.preset, model: entry.model };
  const dir = fillTokens(s.saveFolder, tok);
  fs.mkdirSync(dir, { recursive: true });
  return pickFilename(dir, fileBase(fillTokens(s.filenamePattern, tok)), action, fs.existsSync, ext, tails);
}
// Remove background: rembg in Forge's Python (extinstall.mjs puts it there) cuts the subject out, through the helper that keeps
// the model loaded (smartselect.mjs; Forge's own POST /rembg loads it again for every picture). The result is a new transparent PNG.
export const REMBG_MODELS = ['birefnet-general', 'isnet-anime', 'u2net_human_seg', 'isnet-general-use', 'u2net'];
async function cutout({ file, time, model, priv: asked }) {
  const src = entryOf(file, time);
  if (!src || src.kind === 'video' || !fs.existsSync(file)) throw Object.assign(new Error('not in gallery'), { code: 404 });
  if (!REMBG_MODELS.includes(model)) throw Object.assign(new Error('Pick a background remover model first'), { code: 400 });
  const priv = !!incog || asked === true || !!src.incog, img = fs.readFileSync(file);
  if (renaming) throw Object.assign(new Error(busyMsg()), { code: 409 });
  upscaling++;
  let res; try { res = await rembg(file, model, ' (▾ next to Remove background)'); } finally { upscaling--; }
  return derived(src, res, priv, 'cut', { cutout: model });
}
// The Cutout tab: any picture (a data URL from the page), its background removed; nothing is kept (the page saves its edit through sheet()).
async function cutoutAny(req) {
  const { image, model } = JSON.parse(await readCapped(req, SHEET_MAX * 1.4, 'The picture is too big: 40 MB at most'));
  if (!REMBG_MODELS.includes(model)) throw Object.assign(new Error('Pick a background remover model first'), { code: 400 });
  const file = picFile(image); upscaling++;
  try { return { image: 'data:image/png;base64,' + (await rembg(file, model, '')).image }; } finally { upscaling--; rmTree(path.dirname(file)); }
}
// A picture from the page (a data URL) as a file for the helper: each in a folder of its own, so two at once never get mixed up. It may be an
// incognito one, so it goes where the wipes find it. The caller removes the folder.
function picFile(image) {
  const b64 = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(typeof image === 'string' ? image : '')?.[2];
  if (!b64) throw Object.assign(new Error('That is not a PNG, JPEG or WebP picture'), { code: 400 });
  const file = path.join(tmpFor({ incog: true }), 'pic.png'); fs.writeFileSync(file, Buffer.from(b64, 'base64')); return file;
}
async function rembg(file, model, where) {
  try { return await smart.ask({ op: 'remove', path: file, model }); }
  catch (e) { throw /No module named/.test(e.message) && !hasRembg(forgePy().py) ? Object.assign(new Error(`This Forge has no background remover: install Rembg${where}`), { code: 424 }) : e; }
}
// Forge's Python (by webui-user.bat's settings): { py: '' when not found, cwd: Forge's folder }
function forgePy() {
  const dir = forgeDir(); let u; try { u = parseUserBat(fs.readFileSync(path.join(dir, 'webui-user.bat'), 'utf8')); } catch { u = parseUserBat(''); }
  return { py: forgePython(u, dir, process.env).py, cwd: dir };
}
// The Forge that runs, for extinstall.mjs: its Python, its options, since when it runs, and how the log of one that Studio started begins (an extension that does not load says why there)
function forgeRun() {
  const i = forgeCtl.info(); let log = '';
  if (i.managed) try { const fd = fs.openSync(forgeCtl.logFile, 'r'), b = Buffer.alloc(1e6), n = fs.readSync(fd, b, 0, b.length, 0); fs.closeSync(fd); log = b.toString('utf8', 0, n); } catch {}
  return { py: forgePy().py, args: i.args, started: i.started, log };
}
// Smart select (Background remover tab): { image: data URL } once per picture, then { x, y } per click → { mask: base64 PNG }.
// The picture's file stays until the next one, or until Studio closes: a helper that was stopped meanwhile reads it again.
const smart = makeSmart(path.join(ROOT, 'tools', 'smartselect.py'), forgePy); let smartPic = '';
async function smartSelect(req) {
  const { image, x, y } = JSON.parse(await readCapped(req, SHEET_MAX * 1.4, 'The picture is too big: 40 MB at most'));
  if (image !== undefined) {
    const old = smartPic; smartPic = picFile(image);
    try { return await smart.ask({ op: 'image', path: smartPic }); } finally { if (old) rmTree(path.dirname(old)); }
  }
  if (![x, y].every(Number.isFinite)) throw Object.assign(new Error('Click on the picture'), { code: 400 });
  return smart.ask({ op: 'point', x, y });
}
// Move a file. overwrite false: never replaces anything (link + unlink, or an exclusive copy across drives); EEXIST if taken.
function move(from, to, overwrite) {
  if (overwrite) { try { return fs.renameSync(from, to); } catch (e) { if (e.code !== 'EXDEV') throw e; } fs.copyFileSync(from, to); return fs.unlinkSync(from); }
  try { fs.linkSync(from, to); } catch (e) { if (e.code === 'EEXIST') throw e; fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL); }
  rm(from);
}
const posterOf = f => f.replace(/\.mp4$/i, '.poster.png'); // a video's first frame, next to it (gallery thumbnail, "Use in")
// A copy made from another gallery entry (fixed, upscaled, cut out, changed, joined clips) has its source's seed and date, so the name
// rules give both the same name: Override never lets one of the two replace the other, whichever is saved first.
const isCopy = e => !!(e.fixed || e.upscaled || e.cutout || e.edited || e.view || ['join', 'living', 'manga'].includes(e.vmode));
export const mayReplace = (entry, to, history) => !isCopy(entry) && !history.some(h => h !== entry && isCopy(h) && h.file.toLowerCase() === to.toLowerCase());
function saveEntry(entry) {
  const was = path.parse(entry.file).name, ext = path.extname(entry.file); let over = data.settings.replaceAction === 'Override';
  const tails = [...(entry.poster ? ['.poster.png'] : []), ...(entry.exports || []).map(x => path.basename(x.file).slice(was.length))]; // "<name> 128x128 12fps.gif"
  let to;
  for (let tries = 0; ; tries++) { // Number Suffix: if a name gets taken between the check and the move, pick the next one
    to = saveTarget(entry, ext, tails, over ? undefined : 'Number Suffix');
    if (over && !mayReplace(entry, to, data.history)) { over = false; continue; }
    try { move(entry.file, to, over); break; } catch (e) { if (e.code !== 'EEXIST' || tries > 20) throw e; }
  }
  const dir = path.dirname(to), now = path.parse(to).name;
  const follow = (from, t) => { // poster and exports follow the new name; never onto an existing file
    let dest = path.join(dir, now + t);
    for (let n = 1; ; n++) try { move(from, dest, over); return dest; } catch (e) { if (e.code !== 'EEXIST' || n > 20) throw e; dest = path.join(dir, `${now}${t.replace(/(\.[^.]+)$/, `-${n}$1`)}`); }
  };
  entry.file = to; entry.saved = true; // the main file has moved: record that even if a sidecar fails below
  try {
    if (entry.poster) entry.poster = follow(entry.poster, '.poster.png');
    for (const x of entry.exports || []) x.file = follow(x.file, path.basename(x.file).slice(was.length));
  } finally { saveData(); }
  return entry;
}

// Forge's infotext is "prompt\nNegative prompt: …\nSteps: …, Seed: …". Split it back up.
export function parseInfotext(t = '') {
  const m = /\n(Steps: [^\n]*)$/.exec(t), head = m ? t.slice(0, m.index) : t, n = head.indexOf('\nNegative prompt: ');
  const seed = m && /(?:^|, )Seed: (-?\d+)/.exec(m[1]);
  return { prompt: n < 0 ? head : head.slice(0, n), negative: n < 0 ? '' : head.slice(n + 18), seed: seed ? Number(seed[1]) : undefined };
}
// Which returned images to keep. images = [grids…, pictures…, extras…]: grids come before index_of_first_image,
// extras (ControlNet maps, LayerDiffuse previews) after the last infotext. A batch's grid is a duplicate, so it is
// dropped; a script's grid (X/Y/Z, Prompt matrix) is the result, so it is kept.
export function keepIndexes(count, info, isScript) {
  const first = info.index_of_first_image || 0, texts = info.infotexts?.length || 0;
  return [...Array(count).keys()].filter(i => (i >= first || isScript) && (!texts || i < texts));
}
// Forge's answer is {"images": ["<base64>", ...], "parameters": ..., "info": "..."}. A video's frames together can be bigger
// than one JS string, so each base64 string is decoded straight from the Buffer and the rest is parsed without them.
export function splitImages(buf) {
  const at = buf.indexOf('"images"'), head = at < 0 ? null : /^"images"\s*:\s*\[/.exec(buf.toString('latin1', at, at + 40));
  if (!head) return JSON.parse(buf.toString('utf8'));
  const images = [];
  let i = at + head[0].length;
  for (;;) {
    while (i < buf.length && buf[i] !== 0x22 && buf[i] !== 0x5d) i++; // the next " (an image) or ] (the end)
    if (buf[i] !== 0x22) break;
    const end = buf.indexOf(0x22, i + 1); // base64 has no quotes or escapes
    images.push(Buffer.from(buf.toString('latin1', i + 1, end), 'base64'));
    i = end + 1;
  }
  return { ...JSON.parse(Buffer.concat([buf.subarray(0, at), Buffer.from('"images":[]'), buf.subarray(i + 1)]).toString('utf8')), images };
}

// ---------- ffmpeg: the clip (PNG frames piped in, no temp files) and the GIF / WebP / MP4 exports ----------
const HEAD = ['-hide_banner', '-loglevel', 'error', '-y'];
export function videoArgs({ fps = 16, out, info = '' }) {
  return [...HEAD, '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'png', '-i', '-',
    '-c:v', 'libx264', '-crf', '16', '-preset', 'fast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
    ...(info ? ['-metadata', `description=${info.slice(0, 4000)}`] : []), out];
}
// A time-lapse: the page's JPEG frames piped in (mjpeg), the same H.264 clip as the others.
export function lapseArgs({ fps, out }) {
  return [...HEAD, '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-',
    '-c:v', 'libx264', '-crf', '18', '-preset', 'fast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out];
}
// The page's frames: 4 to 130 data:image/jpeg strings, each a real JPEG of 2 MB at most. → the Buffers.
export function lapseFrames(list) {
  const no = () => Object.assign(new Error('That is not a time-lapse'), { code: 400 });
  if (!Array.isArray(list) || list.length < 4 || list.length > 130) throw no();
  return list.map(s => {
    const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(typeof s === 'string' ? s : ''), b = m && Buffer.from(m[1], 'base64');
    if (!b || b.length < 4 || b.length > 2 * 2 ** 20 || b[0] !== 0xFF || b[1] !== 0xD8 || b[2] !== 0xFF) throw no();
    return b;
  });
}
const SOUND = ['-map', '0:a?', '-c:a', 'copy']; // the clip's own sound as it is, if it has any
// w x h: scale to cover, then crop (a square pfp from a portrait clip): centered across, and at the top, middle or
// bottom (at: top keeps a character's face). 0 x 0 keeps the clip's size.
// fps over 16: Studio draws the frames in between (minterpolate, after the size step: less work). loop 'pingpong': forward, then
// backward, so the loop has no jump. mark { stamp, tw, th, x, y }: the user's watermark laid over the result (a second input).
// own: fps is the clip's own rate, so nothing is drawn in between. An MP4 keeps the clip's sound, except backward (ping-pong).
export function exportArgs({ kind, src, out, w = 0, h = 0, fps = 16, at = 'top', loop = '', mark, own }) {
  if (kind === 'mp4') { w -= w % 2; h -= h % 2; } // H.264 4:2:0 needs even sides
  const y = { top: '0', middle: '(ih-oh)/2', bottom: 'ih-oh' }[at] || '0';
  const fit = w && h ? `scale=${w}:${h}:force_original_aspect_ratio=increase:flags=lanczos,crop=${w}:${h}:(iw-ow)/2:${y}` : '';
  const smooth = fps > 16 && !own, rate = smooth ? `minterpolate=fps=${fps}:mi_mode=mci:mc_mode=aobmc:me_mode=bidir` : `fps=${fps}`;
  const vf = (smooth ? [fit, rate] : [rate, fit]).filter(Boolean).join(',');
  const complex = loop === 'pingpong' || !!mark; // a loop or a mark needs a filter graph; the plain case keeps -vf
  // ponytail: the first frame shows twice where the loop restarts; trim it if anyone notices
  let g = (loop === 'pingpong' ? '[0:v]split[f][b];[b]reverse,trim=start_frame=1,setpts=PTS-STARTPTS[r];[f][r]concat=n=2:v=1:a=0,' : '[0:v]') + vf;
  if (mark) g += `[v];[1:v]scale=${mark.tw}:${mark.th}:flags=lanczos[wm];[v][wm]overlay=x=${mark.x}:y=${mark.y}:format=auto`;
  const tail = {
    gif: ['-filter_complex', `${complex ? g : vf},split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`, '-loop', '0'],
    webp: [...(complex ? ['-filter_complex', g] : ['-vf', vf]), '-c:v', 'libwebp_anim', '-quality', '80', '-compression_level', '5', '-loop', '0'],
    mp4: [...(complex ? ['-filter_complex', g] : ['-vf', vf]), '-c:v', 'libx264', '-crf', '18', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'],
  }[kind];
  if (!tail) throw new Error('Unknown export: ' + kind);
  return [...HEAD, '-i', src, ...(mark ? ['-i', mark.stamp] : []), ...tail, ...(kind === 'mp4' && !loop ? [...(complex ? [] : ['-map', '0:v:0']), ...SOUND] : ['-an']), out];
}
// The watermark on a still picture: overlay's format=auto and a fixed pixel format leave every pixel outside the mark as it was
// (without format=auto the whole picture goes through YUV and changes). alpha: keep a see-through background (a cutout).
// as: 'png', or 'jpg' / 'webp' for a JPEG or WebP picture, written in its own format at a high quality, with no metadata (as a clean copy).
export function markArgs({ src, stamp, out, box, alpha, as = 'png' }) {
  const enc = as === 'jpg' ? ['-map_metadata', '-1', '-c:v', 'mjpeg', '-q:v', '2', '-pix_fmt', 'yuvj444p'] : as === 'webp' ? ['-map_metadata', '-1', '-c:v', 'libwebp', '-q:v', '90', '-pix_fmt', alpha ? 'yuva420p' : 'yuv420p']
    : ['-update', '1', '-pix_fmt', alpha ? 'rgba' : 'rgb24'];
  return [...HEAD, '-i', src, '-i', stamp, '-filter_complex', `[1:v]scale=${box.tw}:${box.th}:flags=lanczos[wm];[0:v][wm]overlay=x=${box.x}:y=${box.y}:format=auto`,
    '-frames:v', '1', ...enc, out];
}
// The watermark on a whole clip (a copy for Export… or a post): re-encoded as the clips are, its sound as it is.
export function markClipArgs({ src, stamp, out, box, strip }) {
  return [...HEAD, '-i', src, '-i', stamp, '-filter_complex', `[1:v]scale=${box.tw}:${box.th}:flags=lanczos[wm];[0:v][wm]overlay=x=${box.x}:y=${box.y}:format=auto`,
    '-c:v', 'libx264', '-crf', '16', '-preset', 'fast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', ...SOUND, ...(strip ? ['-map_metadata', '-1'] : []), out];
}
// Clips joined into one, in one run. clips: [{ file, secs, audio, cut }], secs: its picture's length without what is cut, cut: seconds left out at its
// start (0, or one frame: a clip made with Continue starts with the frame the one before ends on). Everything goes to w x h (black bars) at fps.
// fade: neighbors melt into each other for about 0.3 s. song: a sound file under it all, instead of the clips' own sound.
// Every length is a whole number of frames of the result, and each clip's sound is cut or filled to its picture, so nothing drifts at the joins.
export function joinArgs({ clips, w, h, fps, fade, song, out, info = '' }) {
  const n = clips.length, len = clips.map(c => Math.round(c.secs * fps) / fps), over = fade ? Math.max(1, Math.round(0.3 * fps)) / fps : 0, s = v => String(+v.toFixed(5));
  const total = len.reduce((a, b) => a + b, 0) - over * (n - 1), own = !song && clips.some(c => c.audio), snd = 'aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo';
  const g = clips.map((c, i) => `[${i}:v]${c.cut ? 'trim=start_frame=1,setpts=PTS-STARTPTS,' : ''}scale=${w}:${h}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps=${fps},format=yuv420p[v${i}]`);
  if (own) clips.forEach((c, i) => g.push(c.audio ? `[${i}:a]${c.cut ? `atrim=start=${s(c.cut)},asetpts=PTS-STARTPTS,` : ''}${snd},apad,atrim=duration=${s(len[i])}[a${i}]` : `anullsrc=r=48000:cl=stereo,atrim=duration=${s(len[i])}[a${i}]`));
  if (!fade) g.push(clips.map((c, i) => `[v${i}]${own ? `[a${i}]` : ''}`).join('') + `concat=n=${n}:v=1:a=${own ? 1 : 0}[v]${own ? '[a]' : ''}`);
  else for (let i = 1, at = 0; i < n; i++) {
    at += len[i - 1] - over;
    g.push(`[${i > 1 ? 'x' + (i - 1) : 'v0'}][v${i}]xfade=transition=fade:duration=${s(over)}:offset=${s(at)}[${i < n - 1 ? 'x' + i : 'v'}]`);
    if (own) g.push(`[${i > 1 ? 'y' + (i - 1) : 'a0'}][a${i}]acrossfade=d=${s(over)}[${i < n - 1 ? 'y' + i : 'a'}]`);
  }
  if (song) g.push(`[${n}:a]${snd},apad,atrim=duration=${s(total)},afade=t=out:st=${s(Math.max(0, total - 1))}:d=1[a]`);
  return [...HEAD, ...[...clips.map(c => c.file), ...(song ? [song] : [])].flatMap(f => ['-i', f]), '-filter_complex', g.join(';'), '-map', '[v]', ...(own || song ? ['-map', '[a]', '-c:a', 'aac', '-b:a', '192k'] : ['-an']),
    '-c:v', 'libx264', '-crf', '16', '-preset', 'fast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-map_metadata', '-1', ...(info ? ['-metadata', `description=${info.slice(0, 4000)}`] : []), out];
}
// A clip the page draws itself: its JPEG frames piped in as they come, with the page's own sound under it. The browser's JPEGs are BT.601,
// video players expect BT.709: without the conversion the colors shift a little.
export function filmArgs({ fps, song, out }) {
  return [...HEAD, '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', ...(song ? ['-i', song] : []), '-map', '0:v', ...(song ? ['-map', '1:a', '-c:a', 'aac', '-b:a', '192k'] : ['-an']),
    '-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-c:v', 'libx264', '-crf', '17', '-preset', 'fast', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-movflags', '+faststart', '-map_metadata', '-1', out];
}
// What a clip (or a song) is: probeParse's { w, h, fps, secs, audio } plus frames, its pictures counted (one line per picture on stdout, nothing is
// decoded). A clip's length is frames / fps: the file's own length can be its sound's.
export const probeClip = f => new Promise(ok => execFile(FFMPEG, ['-hide_banner', '-nostdin', '-i', f, '-map', '0:v:0?', '-c', 'copy', '-f', 'framecrc', '-'], { windowsHide: true, timeout: 60e3, maxBuffer: 2 ** 26 },
  (e, out, err) => ok({ ...probeParse(err), frames: String(out).split('\n').filter(l => l.startsWith('0,')).length })));
let hasFfmpeg;
const ffmpegOk = () => hasFfmpeg ??= !spawnSync(FFMPEG, ['-version'], { windowsHide: true }).error;
const NO_FFMPEG = 'ffmpeg was not found. Install it and make sure "ffmpeg" works in a new terminal, then restart Studio.';
const ffRuns = new Set(); // what runs now: closing Studio ends it first, else its files are locked and the incognito ones could not be deleted
const endFf = () => { for (const p of ffRuns) p.kill(); return ffRuns.size; };
// Runs ffmpeg (an args array, never a shell). frames: Buffers (a list, or a stream of them) written to its stdin, with backpressure; signal: ends it.
function ffmpeg(args, frames, signal) {
  return new Promise((ok, bad) => {
    const p = spawn(FFMPEG, args, { stdio: [frames ? 'pipe' : 'ignore', 'ignore', 'pipe'], windowsHide: true, signal });
    let err = ''; ffRuns.add(p); p.on('close', () => ffRuns.delete(p));
    p.stderr.on('data', d => { err = (err + d).slice(-2000); });
    p.on('error', e => e.name === 'AbortError' || bad(new Error(e.code === 'ENOENT' ? NO_FFMPEG : e.message))); // ended by signal: 'close' tells when it is really gone and its file free
    p.on('close', code => code === 0 ? ok() : bad(new Error(/No space left on device/.test(err) ? 'Your disk is full. Free some space, then try again.' : `ffmpeg failed (${code}): ${err.trim().split('\n').pop()}`)));
    if (frames) {
      p.stdin.on('error', () => {}); // ffmpeg quit early: its own error comes through 'close'
      (async () => { for await (const f of frames) if (!p.stdin.write(f)) await once(p.stdin, 'drain'); p.stdin.end(); })().catch(() => {});
    }
  });
}

// ---------- the graphics card meter (header): nvidia-smi's own numbers, read at most every 2 s ----------
// "4564, 32607, 35.31, 18" = memory used and total (MiB), temperature (°C, may have decimals), busy (%). null when a part is not a number.
// ponytail: first card only (the first line), list all of them when someone has two
export function parseGpu(text) {
  const line = String(text ?? '').split(/\r?\n/).find(l => l.trim()), p = line ? line.split(',').map(x => x.trim()) : [];
  if (p.length !== 4 || !p.every(x => /^-?\d+(\.\d+)?$/.test(x))) return null;
  const [used, total, temp, load] = p.map(Number);
  return total > 0 ? { used: Math.round(used), total: Math.round(total), temp: Math.round(temp), load: Math.round(load) } : null;
}
let gpuModel = null; // the card's name, read once: the trainer's time estimate
const gpuCard = async () => { const g = await gpuInfo(); gpuModel ??= g ? await new Promise(ok => execFile(SMI, ['--query-gpu=name', '--format=csv,noheader'], { windowsHide: true, timeout: 3000 }, (e, out) => ok(e ? '' : String(out).split(/\r?\n/)[0].trim()))) : null; return { name: gpuModel || '', gb: g ? Math.round(g.total / 1024) : null }; };
// After one read (code: its error, g: its numbers or null). A busy card can answer too late for a while: the last numbers stay for two failed reads,
// then the meter hides and Studio keeps asking, every 15 s. Only a PC that never had NVIDIA's program is not asked again (none).
export const gpuNext = (s, code, g) => g ? { last: g, fails: 0, seen: true, none: false, wait: 2000 }
  : { last: s.fails < 2 ? s.last : null, fails: s.fails + 1, seen: s.seen, none: code === 'ENOENT' && !s.seen, wait: s.fails < 2 ? 2000 : 15000 };
let gpuAt = 0, gpuBusy = null, gpuState = { last: null, fails: 0, seen: false, none: false, wait: 2000 };
function gpuInfo() {
  if (gpuState.none || Date.now() - gpuAt < gpuState.wait) return Promise.resolve(gpuState.last);
  return gpuBusy ||= new Promise(ok => {
    execFile(SMI, ['--query-gpu=memory.used,memory.total,temperature.gpu,utilization.gpu', '--format=csv,noheader,nounits'], { windowsHide: true, timeout: 3000 }, (err, out) => {
      gpuAt = Date.now(); gpuBusy = null;
      gpuState = gpuNext(gpuState, err?.code, err ? null : parseGpu(out));
      ok(gpuState.last);
    });
  });
}

// ---------- generate: forward to Forge, save each image (or keep it unsaved), record in the gallery ----------
// mode: txt2img, img2img or inpaint (both of the last two go to Forge's img2img; the page adds the image and mask),
// or video: Wan 2.2, txt2img for Text -> video, img2img with the start image otherwise. Forge answers with every frame.
// What Studio adds to Forge's override_settings. Image → Image / Inpaint: Forge's "Return mask" settings would add the mask
// as an extra picture. Video: Forge also writes its own mp4 of every clip (no API flag stops that), into tmp.
export const overridesFor = (mode, tmp) => mode === 'video' ? { outdir_videos: tmp }
  : mode === 'img2img' || mode === 'inpaint' ? { return_mask: false, return_mask_composite: false } : {};
// Draft (the page's Draft switch): the form fields a draft left out or kept, so Finish can make it in full. Plain values only,
// never the prompt, negative or seed (the entry has those); null when it is not a plain object or too big.
export function cleanDraft(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
  const ok = v => typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length <= 5000)
    || (Array.isArray(v) && v.length <= 50 && v.every(x => typeof x === 'string' && x.length <= 500));
  const out = Object.fromEntries(Object.entries(d).filter(([k, v]) => /^\w{1,60}$/.test(k) && !['__proto__', 'prompt', 'negative', 'seed'].includes(k) && ok(v)));
  return JSON.stringify(out).length > 20000 ? null : out;
}
// When each model file was last used (Settings → Models): a small file of its own, not part of studio-data.json or its backups.
const MODEL_USE = path.join(ROOT, 'model-use.json');
let modelUse = null;
function saveUse() {
  try { fs.writeFileSync(MODEL_USE + '.tmp', JSON.stringify(modelUse)); fs.renameSync(MODEL_USE + '.tmp', MODEL_USE); }
  catch (e) { console.warn('Could not write the record of used models:', e.message); }
}
// cats: a fresh scan(). No file yet: started from the gallery (never from incognito pictures).
function useRecord(cats) {
  if (modelUse) return modelUse;
  try { const j = JSON.parse(fs.readFileSync(MODEL_USE, 'utf8')); if (j?.used && typeof j.used === 'object') return modelUse = j; } catch {}
  if (!Object.keys(cats).length) return { since: Date.now(), used: {} }; // no model folders found yet: started once there are
  modelUse = seedUse(data.history.filter(h => !h.incog), cats); saveUse();
  return modelUse;
}
const modelCats = () => scanModels(path.join(forgeDir(), 'models'), path.join(ROOT, 'model-cache.json'), extraModelDirs());
// A picture was just made with this request. Never allowed to fail it.
function noteModelUse(payload) {
  try {
    const o = payload.override_settings || {}, hr = payload.enable_hr ? payload : {}, cats = modelCats(), rec = useRecord(cats);
    const keys = usedKeys(cats, { models: [o.sd_model_checkpoint, hr.hr_checkpoint_name, payload.refiner_checkpoint], prompts: [payload.prompt, hr.hr_prompt],
      modules: [...(o.forge_additional_modules || []), ...(hr.hr_additional_modules || [])] });
    if (noteUse(rec, keys) && rec === modelUse) saveUse();
  } catch (e) { console.warn('Could not note the models used:', e.message); }
}
const afterOk = (t, priv) => typeof t === 'string' && data.history.some(h => h.time === t && h.kind === 'video' && (!h.incog || priv)) ? t : undefined;
let generating = 0; // Studio jobs running: Forge's settings are not saved meanwhile (they hold the override above)
let upscaling = 0; // upscales running (no override): with generating, what Stop / Restart / Quit and "Studio was closed" wait for
const making = () => generating + upscaling + joining + !!film + comfy.making(); // joining clips, a clip the page draws and a video engine job count too
// from: { file, time, what } for Fix face / hands (the page's ADetailer with "Skip img2img" on a gallery picture): a picture that comes
// back unchanged (nothing found) is dropped, and a new one keeps the source's settings text, prompt and seed (Forge's would say Steps 1).
// after: the time of the clip this one continues (the page's Continue), for Join clips. A normal clip never remembers an incognito one.
async function generate({ payload, preset, mode, vmode, priv: asked, autoSave: want, draft, from, after }) {
  if (!['img2img', 'inpaint', 'video'].includes(mode)) mode = 'txt2img';
  const src = from ? entryOf(from.file, from.time) : null;
  if (from && (mode !== 'img2img' || !src || src.kind === 'video' || !fs.existsSync(src.file))) throw Object.assign(new Error('not in gallery'), { code: 404 });
  const video = mode === 'video', route = mode === 'txt2img' || (video && !payload.init_images) ? 'txt2img' : 'img2img';
  // judged once, when the request starts; asked: the job was queued in incognito (or by a tab that still thinks it is on)
  const priv = !!incog || asked === true || !!src?.incog, dir = priv ? INCOG : UNSAVED, srcBytes = src && fs.readFileSync(src.file);
  if (video) await ensureGuard().catch(() => {}); // learn Forge's real video folder before the first clip changes it
  const tmp = video && path.join(dir, `forge-${Date.now()}`);
  payload.override_settings = { ...payload.override_settings, ...overridesFor(mode, tmp) };
  if (renaming) throw Object.assign(new Error(busyMsg()), { code: 409, wait: true }); // checked after the request's body arrived; wait: a queued job waits (app.js run)
  if (comfy.making()) throw Object.assign(new Error(COMFY_SAY.busy), { code: 409, wait: true }); // a dance clip (maybe another tab's) has the graphics card
  generating++;
  try {
    const res = splitImages(await forge('POST', `/sdapi/v1/${route}`, payload, true));
    const used = () => { if (!priv) setImmediate(noteModelUse, payload); }; // it looks through the model folders: only once everything is on the disk
    const info = typeof res.info === 'string' ? JSON.parse(res.info) : res.info || {};
    const first = info.index_of_first_image || 0;
    // on unless turned off; never in incognito. Switched on while this ran: the auto-save from before it counts.
    // want: false for a job that keeps its pictures unsaved (a sheet's cells)
    const autoSave = !priv && want !== false && (incog?.settings || data.settings).autoSave !== false;
    const keep = keepIndexes(res.images.length, info, !!payload.script_name), dr = mode === 'txt2img' ? cleanDraft(draft) : null;
    if (video && keep.length > 1) { const clip = await saveVideo(keep.map(i => res.images[i]), info.infotexts?.[keep[0]] || '', { payload, preset, vmode, autoSave, tmp, priv, seed: info.all_seeds?.[0] ?? info.seed, after: afterOk(after, priv) }); used(); return [clip]; }
    const entries = [];
    fs.mkdirSync(dir, { recursive: true });
    for (const i of keep) {
      if (src && samePixels(res.images[i], srcBytes)) continue; // best effort: a picture Forge encoded anew counts as changed
      const date = new Date(), buf = src ? pngText(res.images[i], src.infotext || '') : res.images[i];
      const infotext = info.infotexts?.[i] || '', it = parseInfotext(infotext);
      const seed = it.seed ?? info.all_seeds?.[i - first] ?? info.seed;
      const model = payload.override_settings?.sd_model_checkpoint;
      const file = path.join(dir, `${date.getTime()}-${i}.png`);
      fs.writeFileSync(file, buf); // PNG already carries Forge's metadata. Kept here first: a failed save still keeps it
      const png = buf.toString('latin1', 1, 4) === 'PNG', prompt = infotext ? it.prompt : payload.prompt; // the actual prompt after Dynamic Prompts picked
      const entry = {
        file, time: date.toISOString(), mode, preset, seed, model, saved: false, fav: false, prompt, ...charsOf(prompt),
        negative: infotext ? it.negative : payload.negative_prompt,
        infotext, ...(png && { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) }),
        ...(i < first && { grid: true }), ...(dr && i >= first && { draft: dr }),
      };
      if (src) { for (const k of ['mode', 'preset', 'seed', 'model', 'prompt', 'chars', 'negative', 'infotext']) if (src[k] === undefined) delete entry[k]; else entry[k] = src[k];
        entry.fixed = from.what === 'hands' ? 'hands' : 'face'; }
      addEntry(entry, priv);
      entries.push(autoSave ? trySave(entry) : entry);
    }
    saveData(); used();
    return entries;
  } finally {
    generating--;
    if (tmp) dropForgeTmp(tmp);
    // then check Forge's folders again (not while another Studio job, with its own override, runs)
    if (tmp && !generating) await guardForgeDirs().catch(e => console.error('Could not check Forge\'s output folders:', e.message));
  }
}
// Upscale (the preview's and the lightbox's button, ×1.5 to ×4): Forge's extras upscaler makes a bigger copy of a gallery picture, which
// becomes a new entry like a generated one (incognito and auto-save as for a generation). The source stays as it is.
const pngSize = buf => buf.toString('latin1', 1, 4) === 'PNG' && buf.length >= 24 ? [buf.readUInt32BE(16), buf.readUInt32BE(20)] : null;
async function upscale({ file, time, scale, upscaler, priv: asked }) {
  const src = entryOf(file, time);
  if (!src || src.kind === 'video' || !fs.existsSync(file)) throw Object.assign(new Error('not in gallery'), { code: 404 });
  scale = Math.min(4, Math.max(1, Number(scale) || 2));
  if (typeof upscaler !== 'string' || !upscaler || upscaler.length > 80) throw Object.assign(new Error('Pick an upscaler first'), { code: 400 });
  const img = fs.readFileSync(file), [w, h] = pngSize(img) || [src.w, src.h];
  if (w * h * scale * scale > 67e6) throw Object.assign(new Error(`That would be ${Math.round(w * scale)} × ${Math.round(h * scale)}: too big (67 megapixels at most)`), { code: 400 });
  const priv = !!incog || asked === true || !!src.incog;
  if (renaming) throw Object.assign(new Error(busyMsg()), { code: 409, wait: true }); // checked after the request's body arrived; wait: a queued job waits (app.js run)
  if (comfy.making()) throw Object.assign(new Error(COMFY_SAY.busy), { code: 409, wait: true }); // a dance clip (maybe another tab's) has the graphics card
  upscaling++;
  let res; try { res = await forge('POST', '/sdapi/v1/extra-single-image', { image: img.toString('base64'), resize_mode: 0, upscaling_resize: scale, upscaler_1: upscaler }); } finally { upscaling--; }
  return derived(src, res, priv, 'up', { upscaled: { by: scale, with: upscaler } });
}
// A new gallery entry for a picture Forge made from a gallery picture (upscale, background removed): the source's prompt and
// settings, its own file and size. Incognito and auto-save as for a generation; the source stays as it is.
function derived(src, res, priv, tag, extra, save = true) { // save false: never saved by itself
  const buf = Buffer.from(String(res?.image || '').replace(/^data:[^,]*,/, ''), 'base64'), size = pngSize(buf);
  if (!buf.length) throw new Error('Forge sent no picture back');
  const date = new Date(), dir = priv ? INCOG : UNSAVED, out = path.join(dir, `${date.getTime()}-${tag}.png`);
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(out, src.infotext ? pngText(buf, src.infotext) : buf); // the source's settings in the file too (rembg's PNG has none); not a PNG: as it is
  const entry = {
    file: out, time: date.toISOString(), ...(src.mode && { mode: src.mode }), preset: src.preset, seed: src.seed, model: src.model, saved: false, fav: false,
    prompt: src.prompt, ...(src.chars && { chars: src.chars }), negative: src.negative, infotext: src.infotext, ...(size && { w: size[0], h: size[1] }), source: src.file, ...extra, ...(src.grid && { grid: true }), ...(src.sheet && { sheet: true }),
  };
  addEntry(entry, priv);
  const autoSave = save && !priv && (incog?.settings || data.settings).autoSave !== false; // as in generate()
  const done = autoSave ? trySave(entry) : entry;
  saveData();
  return [done];
}
// A character sheet (cards.js): the page puts the cells together on a canvas and sends the PNG. The server picks the file name;
// the entry is like a generated grid (incognito and auto-save as for a generation).
const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), SHEET_MAX = 40e6;
// A PNG's chunks ([{ type, data }], up to IEND), or [] for anything else.
export function pngParts(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 8 || !buf.subarray(0, 8).equals(PNG_SIG)) return [];
  const out = [];
  for (let i = 8; i + 12 <= buf.length;) {
    const len = buf.readUInt32BE(i), type = buf.toString('latin1', i + 4, i + 8);
    if (i + 12 + len > buf.length) break;
    out.push({ type, data: buf.subarray(i + 8, i + 8 + len) }); i += 12 + len;
    if (type === 'IEND') break;
  }
  return out;
}
const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc32 = b => { let c = ~0; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
const pngChunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length); b.write(type, 4, 'latin1'); data.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
// The same PNG with its "parameters" text (tEXt, zTXt or iTXt) replaced by text (one UTF-8 iTXt after IHDR; none for ''). Anything else: as it is.
export function pngText(buf, text) {
  const parts = pngParts(buf); if (!parts.length) return buf;
  const key = d => d.toString('latin1', 0, Math.max(0, d.indexOf(0)));
  const keep = parts.filter(p => !(['tEXt', 'zTXt', 'iTXt'].includes(p.type) && key(p.data) === 'parameters'));
  const it = text ? [pngChunk('iTXt', Buffer.concat([Buffer.from('parameters\0\0\0\0\0', 'latin1'), Buffer.from(text, 'utf8')]))] : [];
  return Buffer.concat([PNG_SIG, ...keep.flatMap((p, i) => [pngChunk(p.type, p.data), ...(i === 0 ? it : [])])]);
}
// Both PNGs, with the same header and the same pixel data (as encoded: the same picture encoded anew counts as different).
export function samePixels(a, b) {
  const px = ps => Buffer.concat(ps.filter(p => p.type === 'IHDR' || p.type === 'IDAT').map(p => p.data)), pa = pngParts(a), pb = pngParts(b);
  return pa.length > 0 && pb.length > 0 && px(pa).equals(px(pb));
}
export function sheetPng(png, max = SHEET_MAX) {
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(typeof png === 'string' ? png : '');
  const buf = m && Buffer.from(m[1], 'base64');
  if (!buf || buf.length < 24 || !buf.subarray(0, 8).equals(PNG_SIG)) throw Object.assign(new Error('That is not a PNG picture'), { code: 400 });
  if (buf.length > max) throw Object.assign(new Error(`The picture is too big: ${max / 1e6} MB at most`), { code: 413 });
  return buf;
}
async function sheet(req) {
  const { png, title, card, seed, model, priv: asked, cut } = JSON.parse(await readCapped(req, SHEET_MAX * 1.4, 'The sheet is too big: 40 MB at most')); // base64 is a third bigger
  const buf = sheetPng(png), [w, h] = pngSize(buf), priv = !!incog || asked === true, dir = priv ? INCOG : UNSAVED;
  const date = new Date(), file = path.join(dir, `${date.getTime()}-${cut === true ? 'cut' : 'sheet'}.png`), c = typeof card === 'string' && data.characters?.find(x => x.id === card);
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, buf);
  const entry = { file, time: date.toISOString(), mode: 'txt2img', preset: cut === true ? 'cutout' : 'sheet', seed: Number.isFinite(seed) ? seed : -1,
    model: typeof model === 'string' ? model.slice(0, 300) : '', saved: false, fav: false, prompt: typeof title === 'string' ? title.slice(0, 500) : 'Sheet',
    negative: '', infotext: '', w, h, ...(cut === true ? { cutout: 'by hand' } : { grid: true, sheet: true }), ...(c && { chars: [{ id: c.id, name: c.name }] }) };
  addEntry(entry, priv);
  const done = !priv && (incog?.settings || data.settings).autoSave !== false ? trySave(entry) : entry; // as in generate()
  saveData();
  return done;
}
// A picture the page made. A change in words, with only the changed part pasted into a gallery picture (edit.js: file, time, words); or a
// new view of a character to train a LoRA on (onepic.js: view, with its own prompt, checkpoint and seed; file: the gallery picture it was
// made from, none for one from the PC). A view is never saved by itself: the dataset gets a copy.
// What a change in words notes on the new picture: all its changes so far, and that it is still see-through (solid: it has a background now).
export const editNotes = (src, b) => ({ edited: [...(Array.isArray(src.edited) ? src.edited : []), (typeof b.words === 'string' ? b.words : '').trim().slice(0, 300)].slice(-20), ...(src.cutout && b.solid !== true && { cutout: src.cutout }) });
async function edited(req) {
  const max = 160e6; // a picture upscaled as far as Studio goes (67 megapixels) fits
  const b = JSON.parse(await readCapped(req, max * 1.4, 'The picture is too big: 160 MB at most')), src = b.file && entryOf(b.file, b.time), str = (v, n) => typeof v === 'string' ? v.trim().slice(0, n) : '';
  if (b.view === undefined || b.file ? !src || src.kind === 'video' : false) throw Object.assign(new Error('not in gallery'), { code: 404 });
  const image = sheetPng(b.png, max).toString('base64'), priv = !!incog || b.priv === true || !!src?.incog;
  if (b.view === undefined) return derived(src, { image }, priv, 'edit', editNotes(src, b));
  return derived({ file: src?.file, mode: 'img2img', preset: 'training view', prompt: str(b.prompt, 5000), negative: '', infotext: '', model: str(b.model, 300), seed: Number.isFinite(b.seed) ? b.seed : -1 },
    { image }, priv, 'view', { view: str(b.view, 80) || 'view' }, false);
}
// Tag suggestions: Forge's tag-autocomplete list, read on first use and kept (until Forge's folder changes). Missing: an empty
// answer, one console line.
let tagIndex = null, tagFile = '';
function tags() {
  const f = path.join(forgeDir(), 'extensions', 'a1111-sd-webui-tagcomplete', 'tags', 'danbooru.csv');
  if (f !== tagFile) { tagFile = f; tagIndex = loadTags(f).then(ix => { if (!ix) console.warn(`Tag suggestions are off: no tag list at ${f}`); return ix; }); }
  return tagIndex;
}

// The character cards a new picture's prompt shows (cards.js whoIn): { chars } for the entry, or nothing.
const charsOf = p => { const who = whoIn(p, data.characters); return who.length ? { chars: who } : {}; };
// Every new gallery entry. priv: made in incognito (memory only: saveData() leaves it out, its files are wiped at exit).
function addEntry(entry, priv = !!incog) { if (priv) entry.incog = true; data.history.unshift(entry); return entry; }
// Auto-save: on failure the picture stays unsaved (it can still be saved from the gallery) and the page is told why.
function trySave(entry) {
  try { return saveEntry(entry); } catch (e) { console.error(e); entry.error = `Could not save it to your folder (${e.message}). It is kept as unsaved: press Save to try again.`; return entry; }
}
// One clip: an H.264 mp4 (16 fps) saved like an image, plus its first frame as the poster. The frames aren't kept.
// If Studio's ffmpeg fails, Forge's own mp4 of the clip (in tmp) is kept instead, so a long generation is never lost.
async function saveVideo(frames, infotext, { payload, preset, vmode, autoSave, tmp, priv, seed, after }) {
  const date = new Date(), it = parseInfotext(infotext), model = payload.override_settings?.sd_model_checkpoint, dir = priv ? INCOG : UNSAVED;
  seed = it.seed ?? seed;
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${date.getTime()}.mp4`);
  fs.writeFileSync(posterOf(file), frames[0]); // PNG with Forge's metadata
  let error;
  try {
    if (!ffmpegOk()) throw new Error(NO_FFMPEG);
    await ffmpeg(videoArgs({ fps: 16, out: file, info: infotext }), frames);
  } catch (e) {
    const forgeMp4 = (() => { try { return fs.readdirSync(tmp).filter(n => /\.mp4$/i.test(n)).map(n => path.join(tmp, n)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0]; } catch {} })();
    if (!forgeMp4) { rm(posterOf(file)); throw e; }
    move(forgeMp4, file, true);
    error = `Studio could not encode the clip (${e.message}); Forge's own copy is kept instead.`;
  }
  const png = frames[0].toString('latin1', 1, 4) === 'PNG';
  const entry = addClip({ file, frames: frames.length, fps: 16, date, vmode, preset, seed, model, prompt: infotext ? it.prompt : payload.prompt,
    negative: infotext ? it.negative : payload.negative_prompt, infotext, ...(png && { w: frames[0].readUInt32BE(16), h: frames[0].readUInt32BE(20) }), priv, autoSave, ...(after && { after }) });
  if (error) entry.error = entry.error ? `${error} ${entry.error}` : error;
  return entry;
}
// A finished clip's gallery entry (its mp4 and poster already in place): Forge's clips (saveVideo) and the video engine's (comfy.mjs).
function addClip({ file, frames, fps, date, vmode, preset, seed, model, prompt, negative, infotext, w, h, priv, autoSave, ...extra }) {
  const entry = {
    file, poster: posterOf(file), kind: 'video', vmode, frames, fps, exports: [],
    time: date.toISOString(), mode: 'video', preset, seed, model, saved: false, fav: false,
    prompt, negative, infotext, ...(w && { w, h }), ...charsOf(prompt), ...extra,
  };
  addEntry(entry, priv);
  saveData();
  if (autoSave) trySave(entry);
  return entry;
}

// ---------- Forge's output folders: a clip's override (outdir_videos → unsaved\forge-…) must never stick ----------
// It sticks if Forge saves its settings while a clip is being made (Forge's UI, or Forge restoring only keys it had).
// Studio remembers Forge's real folders (settings.forgeOutdirs, read when no Studio job runs) and puts them back.
const OUTDIRS = ['outdir_samples', 'outdir_videos'];
export async function guardForgeDirs(call = forge, s = data.settings, learn = false, root = ROOT) {
  const o = await call('GET', '/sdapi/v1/options'), good = s.forgeOutdirs ||= {}, fix = {};
  let learned = false;
  for (const k of OUTDIRS) {
    const v = typeof o?.[k] === 'string' ? o[k] : '';
    // only absolute paths: Forge's own defaults can be relative to Forge's folder, which says nothing about Studio's
    if (path.win32.isAbsolute(v) && (within(root, v) || !path.win32.relative(root.toLowerCase(), v.toLowerCase()))) fix[k] = good[k] ?? (k === 'outdir_videos' ? path.join(forgeDir(), 'output', 'videos') : '');
    else if (learn && good[k] !== v) { good[k] = v; learned = true; }
  }
  if (Object.keys(fix).length) {
    console.warn(`Warning: Forge's output folder pointed inside Forge Studio (${OUTDIRS.filter(k => k in fix).map(k => `${k} = ${o[k]}`).join(', ')}). Putting back: ${JSON.stringify(fix)}`);
    await call('POST', '/sdapi/v1/options', fix);
  }
  return { fix, learned };
}
let guarded = null; // the check at start (retried until Forge answers): also learns the known-good folders
function ensureGuard() {
  return guarded ||= guardForgeDirs(forge, data.settings, true).then(r => { if (r.learned) { keep('forgeOutdirs', data.settings.forgeOutdirs); saveData(); } return r; }, e => { guarded = null; throw e; });
}
// Export a clip as GIF / animated WebP / MP4, next to it. Listed on the clip's gallery entry (entry.exports).
// fps: one of FPS, or the clip's own. 32 and 60 are "smooth" (Studio draws the frames in between); loop: '' or 'pingpong'; mark: true / false from the Add my watermark box.
const FPS = [8, 12, 16, 32, 60];
async function exportVideo({ file, time, kind, w = 0, h = 0, fps = 16, at, loop = '', mark }) {
  const en = entryOf(file, time);
  if (en?.kind !== 'video') throw Object.assign(new Error('not in gallery'), { code: 404 });
  const side = v => v === 0 || (Number.isInteger(v) && v >= 16 && v <= 4096);
  if (!['gif', 'webp', 'mp4'].includes(kind) || !(FPS.includes(fps) || fps === en.fps) || !['', 'pingpong'].includes(loop) || !side(w) || !side(h) || !w !== !h) throw Object.assign(new Error('bad export settings'), { code: 400 });
  if (kind === 'gif' && fps > 16) throw Object.assign(new Error('A GIF can’t go above 16 frames per second: pick WebP or MP4'), { code: 400 });
  if (!ffmpegOk()) throw new Error(NO_FFMPEG);
  const m = wantMark(typeof mark === 'boolean' ? mark : undefined), ow = (w || en.w) - (kind === 'mp4' ? (w || en.w) % 2 : 0), oh = (h || en.h) - (kind === 'mp4' ? (h || en.h) % 2 : 0);
  if (m && !(ow > 0 && oh > 0)) throw Object.assign(new Error('The size of this clip is not known, so it can’t get a watermark'), { code: 409 });
  const { dir, name } = path.parse(file);
  const out = pickFilename(dir, [name, w && `${w}x${h}`, `${fps}fps`, loop].filter(Boolean).join(' '), 'Number Suffix', fs.existsSync, '.' + kind);
  if (kind === 'mp4' && !w && fps === en.fps && !loop && !m) fs.copyFileSync(file, out, fs.constants.COPYFILE_EXCL); // a plain copy: nothing to change
  else await ffmpeg(exportArgs({ kind, src: file, out, w, h, fps, at, loop, own: fps === en.fps, mark: m && { stamp: m.file, ...markBox(ow, oh, m.sw, m.sh, m.spec) } }));
  en.exports = [...(en.exports || []), { file: out, kind, w: w || en.w, h: h || en.h, fps, ...(loop && { loop }), ...(m && { marked: true }), bytes: fs.statSync(out).size, time: new Date().toISOString() }];
  saveData();
  return en;
}

// POST /studio/timelapse { file, time, fps, hold, frames: [jpeg data URLs], poster: png data URL }: the frames of a picture forming, then the
// finished picture held for `hold` frames, as a clip in the gallery. The source picture stays as it is.
async function timelapse(req) {
  const { file, time, fps, hold, frames, poster } = JSON.parse(await readCapped(req, 40e6, 'The time-lapse is too big'));
  const src = entryOf(file, time);
  if (!src || src.kind === 'video') throw Object.assign(new Error('not in gallery'), { code: 404 });
  if (![8, 12, 16].includes(fps) || !Number.isInteger(hold) || hold < 0 || hold > 48) throw Object.assign(new Error('bad time-lapse settings'), { code: 400 });
  const bufs = lapseFrames(frames), png = sheetPng(poster);
  if (!ffmpegOk()) throw Object.assign(new Error(NO_FFMPEG), { code: 501 });
  const priv = !!incog || !!src.incog, dir = priv ? INCOG : UNSAVED, date = new Date(), out = path.join(dir, `${date.getTime()}-lapse.mp4`), [w, h] = pngSize(png) || [src.w, src.h];
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(posterOf(out), png);
  try { await ffmpeg(lapseArgs({ fps, out }), [...bufs, ...Array(hold).fill(bufs.at(-1))]); } catch (e) { rm(posterOf(out)); rm(out); throw e; } // a half-written mp4 must not stay in unsaved
  return addClip({ file: out, frames: bufs.length + hold, fps, date, vmode: 'timelapse', preset: src.preset, seed: src.seed, model: src.model, prompt: src.prompt, negative: src.negative,
    infotext: src.infotext, w, h, priv, autoSave: !priv && (incog?.settings || data.settings).autoSave !== false }); // auto-save as in sheet()
}

// POST /studio/join { files: [{ file, time }], fade, song }: 2 to 20 clips of the gallery as one, in that order (public/join.js). song: the id of a sound
// file sent to /studio/comfy/upload just before. Made in a tmp- folder, so a failure or a crash leaves nothing; the clips themselves stay as they are.
let joining = false;
async function join(req) {
  const { files, fade, song, priv: asked } = JSON.parse(await readCapped(req, 1e5, 'That is too much at once')), no = (msg, code = 400) => { throw Object.assign(new Error(msg), { code }); };
  if (!Array.isArray(files) || files.length < 2 || files.length > 20) no('Join 2 to 20 clips at a time');
  if (!ffmpegOk()) no(NO_FFMPEG, 501);
  if (joining) no('Studio is already joining clips. Try again in a moment.', 409);
  const src = files.map(x => entryOf(x?.file, x?.time));
  src.forEach((h, i) => { if (h?.kind !== 'video' || !fs.existsSync(h.file)) no(`Clip ${i + 1} is no longer on disk`, 404); });
  const tune = song ? comfy.upFile(song) : null, gone = 'The song is gone: choose it again';
  if (song && !tune) no(gone);
  const priv = !!incog || asked === true || src.some(h => h.incog), first = { ...src[0] }, autoSave = !priv && (incog?.settings || data.settings).autoSave !== false; // judged at the start, as generate() does
  let tmp; joining = true;
  try {
    if (tune && !(await probeClip(tune)).audio) no('Studio found no sound in that song file: choose another one');
    const ps = []; for (const [i, h] of src.entries()) { const p = await probeClip(h.file); if (!p.w || !p.fps || !p.frames) no(`Clip ${i + 1} could not be read`); ps.push(p); }
    const clips = ps.map((p, i) => { const cut = i > 0 && p.frames > 1 && !!src[i].after && src[i].after === src[i - 1].time ? 1 / p.fps : 0; return { file: src[i].file, secs: p.frames / p.fps - cut, audio: p.audio, cut }; });
    const w = ps[0].w - ps[0].w % 2, h = ps[0].h - ps[0].h % 2, fps = Math.min(60, Math.max(...ps.map(p => p.fps)));
    tmp = tmpFor({ incog: priv });
    const made = path.join(tmp, 'join.mp4');
    await ffmpeg(joinArgs({ clips, w, h, fps, fade: fade === true && clips.every(c => c.secs >= 1), song: tune, out: made, info: first.infotext }));
    const o = await probeClip(made), dir = priv ? INCOG : UNSAVED, date = new Date(), file = path.join(dir, `${date.getTime()}-join.mp4`);
    try { fs.copyFileSync(first.poster, path.join(tmp, 'p.png')); } catch { await ffmpeg([...HEAD, '-i', made, '-frames:v', '1', path.join(tmp, 'p.png')]); } // its poster is gone: made anew
    fs.renameSync(path.join(tmp, 'p.png'), posterOf(file));
    try { fs.renameSync(made, file); } catch (e) { rm(posterOf(file)); throw e; }
    return addClip({ file, frames: o.frames, fps, date, vmode: 'join', preset: first.preset, seed: first.seed, model: first.model, prompt: first.prompt, negative: first.negative,
      infotext: first.infotext, w, h, priv, autoSave, parts: src.length, ...(o.audio && { sound: true }) });
  } finally { joining = false; if (tmp) rmTree(tmp); }
}

// A clip the page draws itself (public/film.js: living pictures, manga to video). start { id (the page's), vmode, w, h, fps, file and time (its picture)
// or title, poster, priv }; sound?id= takes its WAV, frames?id= JPEGs, one right after the other, any number per request; end?id= → the gallery entry;
// stop?id=. One at a time, in a tmp- folder until it is finished. Its page gone (60 s without a request) or Studio quitting ends it.
const FILMS = ['living', 'manga'];
let film = null; // { id, ac, pipe, over: ffmpeg's run (from the first frames on), dir, out, song, b, src, priv, autoSave, seen, timer }
function filmOf(id) {
  if (!film || film.id !== id) throw Object.assign(new Error('This clip was stopped. Start it again.'), { code: 409 });
  clearTimeout(film.timer); film.timer = setTimeout(stopFilm, 60e3, id); film.seen = Date.now(); return film;
}
async function stopFilm(id) {
  const f = film; if (!f || f.id !== id) return {};
  film = null; clearTimeout(f.timer); f.ac.abort(); await f.over?.catch(() => {}); rmTree(f.dir); return {};
}
async function filmRoute(what, req, id) {
  const no = (msg, code = 400) => { throw Object.assign(new Error(msg), { code }); };
  if (what === 'start') {
    const b = JSON.parse(await readCapped(req, 1e5, 'That is too much at once')), side = v => Number.isInteger(v) && v >= 64 && v <= 4096 && v % 2 === 0;
    if (!FILMS.includes(b.vmode) || !side(b.w) || !side(b.h) || !FPS.includes(b.fps) && b.fps !== 30 || !/^[0-9a-f-]{36}$/.test(b.id)) no('bad clip settings');
    const src = b.file ? entryOf(b.file, b.time) : null;
    if (b.file && !src) no('not in gallery', 404);
    if (!ffmpegOk()) no(NO_FFMPEG, 501);
    if (film && Date.now() - film.seen > 10e3) await stopFilm(film.id); // its page is gone
    if (film) no('Studio is already making a clip. Try again when it is finished.', 409);
    const priv = !!incog || b.priv === true || !!src?.incog, dir = tmpFor({ incog: priv });
    film = { id: b.id, ac: new AbortController(), pipe: new PassThrough(), dir, out: path.join(dir, 'film.mp4'), b, src, priv, autoSave: !priv && (incog?.settings || data.settings).autoSave !== false };
    film.pipe.on('error', () => {}); filmOf(b.id); return {};
  }
  if (what === 'stop') return stopFilm(id);
  if (what === 'sound') { const buf = await readCapped(req, 2e8, 'That is too much at once'), f = filmOf(id); fs.writeFileSync(f.song = path.join(f.dir, 'sound.wav'), buf); return {}; }
  if (what === 'frames') {
    const buf = await readCapped(req, 1e8, 'That is too much at once'), f = filmOf(id);
    if (buf.length < 4 || buf.readUInt16BE(0) !== 0xFFD8 || buf.readUInt16BE(buf.length - 2) !== 0xFFD9) no('Those are not JPEG pictures');
    if (!f.over) { f.over = ffmpeg(filmArgs({ fps: f.b.fps, song: f.song, out: f.out }), f.pipe, f.ac.signal); f.over.catch(() => {}); } // it ends early: the next request tells
    if (f.pipe.destroyed || !f.pipe.write(buf) && !await Promise.race([once(f.pipe, 'drain'), f.over]).catch(() => 0)) { filmOf(id); await f.over; no('The clip broke off: try again', 500); } // stopped, or ffmpeg ended early and says why
    return {};
  }
  if (what !== 'end') no('not found', 404);
  const f = filmOf(id), { b, src, priv } = f; clearTimeout(f.timer); f.seen = Date.now() + 6e5; // finishing a long one takes a while: it is not abandoned
  try {
    f.pipe.end(); await f.over;
    const o = await probeClip(f.out); if (!o.frames) no('The clip came out empty: try again', 500);
    const dir = priv ? INCOG : UNSAVED, date = new Date(), file = path.join(dir, `${date.getTime()}-${b.vmode}.mp4`), at = Math.min(Math.max(0, +b.poster || 0), Math.max(0, (o.frames - 2) / b.fps));
    await ffmpeg([...HEAD, '-ss', String(at), '-i', f.out, '-frames:v', '1', path.join(f.dir, 'p.png')]);
    fs.renameSync(path.join(f.dir, 'p.png'), posterOf(file));
    try { fs.renameSync(f.out, file); } catch (e) { rm(posterOf(file)); throw e; }
    return addClip({ file, frames: o.frames, fps: b.fps, date, vmode: b.vmode, preset: src ? src.preset : b.vmode, seed: src ? src.seed : -1, model: src?.model || '', prompt: src ? src.prompt : typeof b.title === 'string' ? b.title.slice(0, 500) : '',
      negative: src?.negative || '', infotext: src?.infotext || '', w: b.w, h: b.h, priv, autoSave: f.autoSave, ...(o.audio && { sound: true }) });
  } finally { await stopFilm(id); }
}

// ---------- the user's own watermark (public/mark.js): on copies only (Export…, clip exports, Post to Discord), never on saved originals ----------
// The stamp is a transparent PNG the page drew once (text or logo, opacity already in it): .\watermark\stamp.png. Its settings (size, place,
// margin, the switch) are settings.watermark, set by the page and cleaned here through stampSpec. Every program is started with an args array.
const MARK_DIR = path.join(ROOT, 'watermark'), STAMP = path.join(MARK_DIR, 'stamp.png'), STAMP_MAX = 2 * 2 ** 20;
const stampSide = v => Number.isInteger(v) && v >= 16 && v <= 4096;
// { file, sw, sh, spec } (the stamp's size is read from its own picture), or null when no watermark is saved.
function loadMark() {
  try { const sz = pngSize(headOf(STAMP, 24)); return sz && data.settings.watermark ? { file: STAMP, sw: sz[0], sh: sz[1], spec: stampSpec(data.settings.watermark) } : null; } catch { return null; }
}
// What to put on a copy: null for none. asked: true / false from a button's checkbox, else the saved switch ("Add it when I export or share").
// A box that was selected but cannot be honored says why (409); a switch that is only on by default quietly marks nothing.
function wantMark(asked) {
  if (!(asked ?? stampSpec(data.settings.watermark).on.export)) return null;
  const m = ffmpegOk() ? loadMark() : null;
  if (!m && asked === true) throw Object.assign(new Error(ffmpegOk() ? 'No watermark is saved: make one in Settings → Saving first' : 'Watermarks need ffmpeg (the same program Video uses). ' + NO_FFMPEG), { code: 409 });
  return m;
}
// A marked copy of a picture (PNG, JPEG, WebP) or a clip in a new temp folder: { dir, file } (the caller removes dir), or null for any
// other kind of file. A PNG gets its settings text back (ffmpeg's PNG has none); a JPEG or WebP stays in its format, without metadata
// (Studio can't write its settings back in there); strip: a clip leaves its metadata out.
async function markedCopy(en, m, strip = false) {
  const clip = en.kind === 'video', buf = clip ? null : fs.readFileSync(en.file), type = clip ? 'mp4' : imageType(buf);
  if (!['mp4', 'png', 'jpg', 'webp'].includes(type)) return null;
  const dir = tmpFor(en), file = path.join(dir, 'm.' + type);
  try {
    let src = en.file, head = buf;
    if (type === 'jpg' || type === 'webp') { src = path.join(dir, 's.png'); await ffmpeg([...HEAD, '-i', en.file, '-frames:v', '1', src]); head = headOf(src, 32); } // its size and see-through, as a PNG
    const size = clip ? [en.w, en.h] : pngSize(head);
    if (!size || !size[0] || !size[1]) throw Object.assign(new Error('The size of this clip is not known, so it can’t get a watermark'), { code: 409 });
    const box = markBox(size[0], size[1], m.sw, m.sh, m.spec);
    if (clip) await ffmpeg(markClipArgs({ src: en.file, stamp: m.file, out: file, box, strip }));
    else {
      await ffmpeg(markArgs({ src, stamp: m.file, out: file, box, alpha: head[25] === 4 || head[25] === 6, as: type })); // byte 25: the PNG's color type (4 and 6 have see-through)
      if (type === 'png') fs.writeFileSync(file, pngText(fs.readFileSync(file), en.infotext || (await pngHead(buf))?.infotext || ''));
    }
    return { dir, file };
  } catch (e) { rmTree(dir); throw e; }
}
// POST /studio/watermark { png }: the stamp picture as a data URL ('' removes it). Not while incognito (it would be kept).
async function setStamp(req) {
  const { png } = JSON.parse(await readCapped(req, STAMP_MAX * 1.4, 'The watermark is too big: 2 MB at most')), no = (msg, code = 400) => Object.assign(new Error(msg), { code });
  if (incog) throw no('Your watermark can’t be changed while incognito', 409);
  if (png === '') { rm(STAMP); return { w: 0, h: 0 }; }
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(typeof png === 'string' ? png : ''), buf = m && Buffer.from(m[1], 'base64');
  if (!buf || buf.length < 24 || !buf.subarray(0, 8).equals(PNG_SIG)) throw no('That is not a PNG picture');
  if (buf.length > STAMP_MAX) throw no('The watermark is too big: 2 MB at most', 413);
  const [w, h] = pngSize(buf);
  if (!stampSide(w) || !stampSide(h)) throw no('The watermark must be 16 to 4096 pixels on each side');
  fs.mkdirSync(MARK_DIR, { recursive: true }); fs.writeFileSync(STAMP + '.tmp', buf); fs.renameSync(STAMP + '.tmp', STAMP);
  return { w, h };
}

// ---------- Post to Discord (a channel's webhook: no bot, no login). The address is a secret like the CivitAI key (SECRETS) ----------
const DISCORD_HOSTS = ['discord.com', 'discordapp.com', 'ptb.discord.com', 'canary.discord.com'], DISCORD_MAX = 10 * 2 ** 20;
export function webhookOk(u) {
  let x; try { x = new URL(String(u)); } catch { return false; }
  return x.protocol === 'https:' && DISCORD_HOSTS.includes(x.hostname) && !x.username && !x.password && !x.port && !x.search && !x.hash && /^\/api(\/v\d+)?\/webhooks\/\d+\/[\w-]+$/.test(x.pathname);
}
// The same PNG without any text or Exif chunk (a Forge picture's whole prompt and settings sit in one): anything else as it is.
export function stripPngText(buf) {
  const parts = pngParts(buf); if (!parts.length) return buf;
  return Buffer.concat([PNG_SIG, ...parts.filter(p => !['tEXt', 'zTXt', 'iTXt', 'eXIf'].includes(p.type)).map(p => pngChunk(p.type, p.data))]);
}
// The multipart message: payload_json (nobody can be pinged: allowed_mentions parse is empty) and the file.
export function discordBody({ name, type, bytes, content }) {
  const boundary = 'studio' + globalThis.crypto.randomUUID().replace(/-/g, ''), part = (n, extra, ct) => `--${boundary}\r\nContent-Disposition: form-data; name="${n}"${extra}\r\nContent-Type: ${ct}\r\n\r\n`;
  const body = Buffer.concat([Buffer.from(part('payload_json', '', 'application/json') + JSON.stringify({ content: String(content ?? ''), allowed_mentions: { parse: [] } }) + '\r\n'),
    Buffer.from(part('files[0]', `; filename="${String(name).replace(/["\r\n\\]/g, '_')}"`, type)), bytes, Buffer.from(`\r\n--${boundary}--\r\n`)]);
  return { boundary, body };
}
// What Discord's answer means, in words for the user: null when it went through.
export function discordAnswer(status, text) {
  if (status >= 200 && status < 300) return null;
  if (status === 401 || status === 404) return { code: 409, msg: 'Discord says this webhook is gone: make a new one and save it in Settings' };
  if (status === 413) return { code: 413, msg: 'Discord says this file is too big' };
  if (status === 429) return { code: 409, msg: 'Discord asks to wait a moment: try again' };
  let m = ''; try { m = String(JSON.parse(text).message || ''); } catch {}
  return { code: 500, msg: m ? `Discord says: ${m.slice(0, 200)}` : `Discord answered with ${status}` };
}
// A still's bytes for posting without its settings. A PNG loses its text chunks. Any other kind (Forge set to jpg or webp keeps the prompt,
// seed, model and LoRAs in EXIF, even under a .png name: the magic bytes decide) is re-encoded with ffmpeg in its own format with the
// metadata left out (a PNG would be several times bigger and could pass Discord's size limit); no ffmpeg → 409.
// Re-encodes for a picture without its settings, best quality first: a step down when the copy would pass the size cap.
// bitexact: ffmpeg leaves out its own name (a JPEG comment "Lavc…"), so a clean copy has no comment at all.
const EXACT = ['-fflags', '+bitexact', '-flags:v', '+bitexact'];
const CLEAN_AS = { jpg: ['.jpg', [2, 5, 9].map(q => ['-c:v', 'mjpeg', '-q:v', String(q), ...EXACT])], webp: ['.webp', [90, 75, 60].map(q => ['-c:v', 'libwebp', '-q:v', String(q), ...EXACT])] };
const WEBP_OK = new Set(['VP8 ', 'VP8L', 'VP8X', 'ALPH', 'ICCP', 'ANIM', 'ANMF']);
const APP_OK = { 0xe0: ['JFIF\0', 'JFXX\0'], 0xe2: ['ICC_PROFILE\0'], 0xee: ['Adobe'] }; // JPEG segments that hold no text: format, color profile
// Anything in a JPEG or WebP that can carry text (the prompt): a JPEG's EXIF / XMP (APP1), other APPn segments and comments (COM);
// a WebP's EXIF and XMP chunks. true when some is left; a file that can't be read through counts as not clean.
export function metaLeft(b, type = imageType(b)) {
  if (type === 'jpg') { // every segment to the end is read (a progressive JPEG has more after its first scan), and it must end with EOI
    if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return true;
    for (let i = 2; i + 1 < b.length;) {
      if (b[i] !== 0xff) return true;
      const m = b[i + 1]; if (m === 0xff) { i++; continue; }
      if (m === 0xd9) return i + 2 !== b.length; // the end: nothing may follow it
      if ((m >= 0xd0 && m <= 0xd7) || m === 0x01) { i += 2; continue; }
      if (i + 4 > b.length) return true;
      const len = b.readUInt16BE(i + 2); if (len < 2 || i + 2 + len > b.length) return true;
      if (m === 0xfe || (m >= 0xe0 && m <= 0xef && !(APP_OK[m] || []).some(t => b.toString('latin1', i + 4, i + 2 + len).startsWith(t)))) return true;
      i += 2 + len;
      if (m === 0xda) while (i + 1 < b.length && !(b[i] === 0xff && b[i + 1] !== 0 && !(b[i + 1] >= 0xd0 && b[i + 1] <= 0xd7))) i++; // the picture data, up to the next marker
    }
    return true; // no end marker
  }
  if (type === 'webp') { // only the chunks that hold pictures and the color profile, each exactly as long as it says
    if (b.length < 20 || b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WEBP' || 8 + b.readUInt32LE(4) !== b.length) return true;
    for (let i = 12; i < b.length;) {
      if (i + 8 > b.length || !WEBP_OK.has(b.toString('latin1', i, i + 4))) return true;
      const n = b.readUInt32LE(i + 4); i += 8 + n + (n & 1);
      if (i > b.length) return true;
    }
    return false;
  }
  return type !== 'png';
}
// A still without its settings: a PNG without its text chunks, or a JPEG / WebP encoded again (a step down while over cap). If anything
// that can hold text is still in the copy, it becomes a PNG without text instead (fail closed). left: for tests.
export async function cleanStill(file, dir, { cap = Infinity, left = metaLeft } = {}) {
  const type = imageType(headOf(file));
  if (type === 'png') return { bytes: stripPngText(fs.readFileSync(file)), ext: '.png' };
  if (!ffmpegOk()) throw Object.assign(new Error('This picture is not a PNG, so its settings can’t be taken out without ffmpeg. ' + NO_FFMPEG), { code: 409 });
  const [ext, tries] = CLEAN_AS[type] || ['.png', [[]]];
  if (ext !== '.png') for (const codec of tries) {
    const out = path.join(dir, 'clean' + ext);
    await ffmpeg([...HEAD, '-i', file, '-map_metadata', '-1', ...codec, '-frames:v', '1', out]);
    const bytes = fs.readFileSync(out);
    if (left(bytes, type)) break; // not proven clean: the PNG below
    if (bytes.length <= cap || codec === tries.at(-1)) return { bytes, ext };
  }
  const out = path.join(dir, 'clean.png');
  await ffmpeg([...HEAD, '-i', file, '-map_metadata', '-1', '-frames:v', '1', out]);
  return { bytes: stripPngText(fs.readFileSync(out)), ext: '.png' }; // newer ffmpeg builds can write an eXIf chunk into a PNG: stripped too
}
// One POST to the saved address (checked by webhookOk), no redirect followed. Errors carry no address.
// readAnswer: settles once, with the status already received, when the answer ends or the connection drops (a dropped one must not
// leave "Posting to Discord…" hanging).
export function readAnswer(res, ok) {
  let text = '', done = false;
  const fin = () => { if (!done) { done = true; ok({ status: res.statusCode, text }); } };
  res.on('data', d => { if (text.length < 4000) text += d; });
  for (const ev of ['end', 'close', 'aborted', 'error']) res.on(ev, fin);
}
function postWebhook(address, { boundary, body }) {
  return new Promise((ok, bad) => {
    const req = https.request(new URL(address + '?wait=true'), { method: 'POST', headers: { 'content-type': `multipart/form-data; boundary=${boundary}`, 'content-length': body.length }, timeout: 30e3 }, res => readAnswer(res, ok));
    req.on('timeout', () => req.destroy(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })));
    req.on('error', e => bad(new Error(`Could not reach Discord (${e.code || 'network error'}): check your connection and try again`)));
    req.end(body);
  });
}
// How a file goes to Discord: 'big' (refused), 'as is', or 'encode' (cleanStill: settings out, a step down in quality when too big).
// A PNG's settings text can still make up the last few KB. A JPEG or WebP is encoded again; a marked one (markedCopy) holds no
// settings either way, so it is encoded again also when the prompt goes along, but only when it is too big.
export function postFit({ clip, withPrompt, marked, png, size }) {
  const redo = marked && !clip && !png;
  if (size > DISCORD_MAX + 65536 && !redo && (clip || withPrompt || marked || png)) return 'big';
  return clip || (withPrompt && !(redo && size > DISCORD_MAX)) ? 'as is' : 'encode';
}
// POST /studio/discord/send { file, time, prompt, note, mark }: a gallery picture or clip. Without prompt === true, the settings text inside
// a PNG and the metadata of a clip are taken out first. Studio keeps no list of what was posted.
async function discordSend({ file, time, prompt, note, mark }) {
  const en = entryOf(file, time), no = (msg, code) => Object.assign(new Error(msg), { code }), url = data.settings.discordWebhook;
  if (!en || !fs.existsSync(en.file)) throw no('not in gallery', 404);
  if (!webhookOk(url)) throw no('Add a Discord webhook in Settings first', 409);
  const withPrompt = prompt === true, clip = en.kind === 'video', m = wantMark(typeof mark === 'boolean' ? mark : undefined);
  const dirs = [], mb = n => (n / 2 ** 20).toFixed(1);
  try {
    const copy = m ? await markedCopy(en, m, !withPrompt) : null; // null for a still that is not a PNG
    if (copy) dirs.push(copy.dir);
    let src = copy?.file || en.file;
    if (clip && !withPrompt && !copy) { // a clip's own metadata holds its prompt: copy the streams into a new file without it
      if (!ffmpegOk()) throw no(NO_FFMPEG, 409);
      const dir = tmpFor(en); dirs.push(dir); src = path.join(dir, 'c.mp4');
      await ffmpeg([...HEAD, '-i', en.file, '-map_metadata', '-1', '-c', 'copy', src]);
    }
    const size = fs.statSync(src).size, how = postFit({ clip, withPrompt, marked: !!copy, png: imageType(headOf(src)) === 'png', size });
    if (how === 'big') throw no(`Discord takes files up to 10 MB: this one is ${mb(size)} MB`, 413);
    let bytes, ext = path.extname(en.file).toLowerCase();
    if (how === 'as is') bytes = fs.readFileSync(src);
    else { const dir = tmpFor(en); dirs.push(dir); ({ bytes, ext } = await cleanStill(src, dir, { cap: DISCORD_MAX })); } // a picture without its prompt: a PNG's text chunks, or a clean re-encode
    if (bytes.length > DISCORD_MAX) throw no(`Discord takes files up to 10 MB: this one is ${mb(bytes.length)} MB`, 413);
    const content = [typeof note === 'string' ? note.slice(0, 500) : '', withPrompt ? String(en.prompt || '').slice(0, 1500) : ''].filter(Boolean).join('\n').slice(0, 2000);
    const { status, text } = await postWebhook(url, discordBody({ name: (clip ? 'clip' : 'picture') + ext, type: MEDIA[ext] || 'application/octet-stream', bytes, content }));
    const bad = discordAnswer(status, text); if (bad) throw no(bad.msg, bad.code);
    return { ok: true, ...(m && !copy && { unmarked: true }) };
  } finally { dirs.forEach(rmTree); }
}

// ---------- gallery: many pictures at once (the gallery's Select), albums ----------
// data.albums: the album names in order (server-owned, like the gallery). A picture's albums sit on its entry (entry.albums), so a
// picture that is saved (and so moved) keeps them, and a removed one takes its membership with it.
export const albumName = s => { const n = typeof s === 'string' ? s.trim() : ''; return n && n.length <= 60 && !/[\x00-\x1f]/.test(n) ? n : null; };
const sameDir = (a, b) => !path.win32.relative(a.toLowerCase(), b.toLowerCase());
// Export (copy) folder: a local folder that is neither Studio's or Forge's own folder nor inside them. Strings only, no file call.
export const exportOk = (f, roots = [ROOT, forgeDir()]) => localPath(f) && !roots.some(r => sameDir(r, f) || within(r, f));
// Recycle Bin: the files of a saved entry that Studio knows (picture or clip, a clip's poster and exports): local, a picture or
// video by name, never Studio's own files (its code, its unsaved pictures, its backups). A save folder inside Studio's folder is fine.
// recycleWhy says, in words for the user, why a file can't go ('' when it can).
const OWN = () => [PUBLIC, path.join(ROOT, 'tools'), path.join(ROOT, 'node_modules'), UNSAVED, BACKUPS];
export const recycleWhy = (f, isKnown = known, own = OWN()) =>
  !localPath(f) ? (/^\\\\/.test(String(f)) ? 'a network path has no Recycle Bin' : 'not a file on this PC')
  : !isKnown(f) ? 'not a gallery file' : !MEDIA[path.extname(f).toLowerCase()] ? 'not a picture or video'
  : own.some(d => within(d, f)) ? "one of Studio's own files" : '';
export const recycleFiles = (h, isKnown = known, own = OWN()) => filesOf(h).filter(f => !recycleWhy(f, isKnown, own));
// JSON with everything outside ASCII as \u escapes: PowerShell reads its stdin in the console's code page, ConvertFrom-Json decodes these.
export const psJson = v => JSON.stringify(v).replace(/[\u007f-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
// The paths arrive on stdin, never in the command text (names come from the user's pattern and may hold ' $ ; and the like).
// Only files on a fixed drive: a USB stick or network drive has no Recycle Bin, and Windows would delete there for good.
// Simplification: a file bigger than the Recycle Bin's size limit is still deleted for good by Windows; check the limit if pictures ever get that big.
const RECYCLE_PS = [
  "$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'",
  'Add-Type -AssemblyName Microsoft.VisualBasic',
  'foreach ($p in ([Console]::In.ReadToEnd() | ConvertFrom-Json)) {',
  '  try {',
  '    if (-not (Test-Path -LiteralPath $p -PathType Leaf)) { continue }',
  "    if ((New-Object IO.DriveInfo ([IO.Path]::GetPathRoot($p))).DriveType -ne [IO.DriveType]::Fixed) { [Console]::Error.WriteLine('Not on a fixed drive (no Recycle Bin): ' + $p); continue }",
  "    [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($p, 'OnlyErrorDialogs', 'SendToRecycleBin')",
  '  } catch { [Console]::Error.WriteLine($_.Exception.Message) }',
  '}',
].join('\n');
function toRecycleBin(paths) { // resolves with PowerShell's error text ('' when all went well)
  return new Promise(ok => {
    if (!paths.length) return ok('');
    const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const p = spawn(ps, ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(RECYCLE_PS, 'utf16le').toString('base64')],
      { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true, timeout: 60e3 });
    let err = '';
    p.stderr.on('data', d => { err = (err + d).slice(-4000); });
    p.on('error', e => ok(e.message)); p.on('close', () => ok(err.trim()));
    p.stdin.on('error', () => {});
    p.stdin.end(psJson(paths));
  });
}
// ---------- Set as wallpaper (the lightbox): Windows keeps the file's own path, so only a saved picture qualifies ----------
// '' when this entry can be a wallpaper, else { msg, code } in words for the user.
export function wallpaperWhy(en, platform = process.platform) {
  if (platform !== 'win32') return { msg: 'Setting the wallpaper works on Windows only', code: 501 };
  if (!en) return { msg: 'not in gallery', code: 404 };
  if (en.kind === 'video') return { msg: 'A clip can’t be a wallpaper: pick a picture', code: 400 };
  if (en.incog || en.saved === false) return { msg: 'Save the picture first: Windows needs the file to stay where it is', code: 409 };
  return '';
}
// The path arrives on stdin (psJson), never in the command text. Fill, not tiled: WallpaperStyle 10, TileWallpaper 0. SPI_SETDESKWALLPAPER = 20,
// updated and broadcast (3) so the desktop changes now and the choice is kept.
const WALLPAPER_PS = [
  "$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'",
  '$f = ([Console]::In.ReadToEnd() | ConvertFrom-Json).file',
  "if (-not (Test-Path -LiteralPath $f -PathType Leaf)) { throw 'The file is gone' }",
  "Set-ItemProperty -Path 'HKCU:\\Control Panel\\Desktop' -Name WallpaperStyle -Value '10'",
  "Set-ItemProperty -Path 'HKCU:\\Control Panel\\Desktop' -Name TileWallpaper -Value '0'",
  "Add-Type -TypeDefinition 'using System.Runtime.InteropServices; public static class StudioWall { [DllImport(\"user32.dll\", CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool SystemParametersInfo(int a, int b, string c, int d); }'",
  "if (-not [StudioWall]::SystemParametersInfo(20, 0, $f, 3)) { throw 'Windows did not accept this picture' }",
  "'ok'",
].join('\n');
// POST /studio/wallpaper { file, time }: a saved PNG or JPEG. Studio keeps no note of it.
async function setWallpaper({ file, time }) {
  const en = entryOf(file, time), why = wallpaperWhy(en), no = (msg, code) => Object.assign(new Error(msg), { code });
  if (why) throw no(why.msg, why.code);
  if (!fs.existsSync(en.file)) throw no('not in gallery', 404);
  if (!['png', 'jpg'].includes(imageType(headOf(en.file)))) throw no('Windows can’t use this kind of file as wallpaper', 400);
  const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  await new Promise((ok, bad) => {
    const p = spawn(ps, ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(WALLPAPER_PS, 'utf16le').toString('base64')], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, timeout: 15e3 });
    let out = '', err = '';
    p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { err = (err + d).slice(-2000); });
    p.on('error', e => bad(new Error(e.message))); p.on('close', code => code === 0 && /\bok\b/.test(out) ? ok() : bad(new Error(`Windows did not set the wallpaper${err.trim() ? ': ' + err.trim().split(/\r?\n/)[0] : ''}`)));
    p.stdin.on('error', () => {}); p.stdin.end(psJson({ file: en.file }));
  });
  return { ok: true };
}
const headOf = (f, n = 16) => { const b = Buffer.alloc(n), fd = fs.openSync(f, 'r'); try { return b.subarray(0, fs.readSync(fd, b, 0, n, 0)); } finally { fs.closeSync(fd); } }; // a file's first bytes

// A folder to copy into (Export…, the LoRA dataset): checked, made if new, and checked again as the disk sees it. Answers its full path.
function exportDir(folder) {
  const no = msg => { throw Object.assign(new Error(msg), { code: 400 }); };
  if (!exportOk(folder)) no('Pick a folder on this PC, outside Studio’s and Forge’s own folders');
  const dir = path.win32.resolve(folder);
  fs.mkdirSync(dir, { recursive: true });
  const real = fs.realpathSync.native(dir), roots = [ROOT, forgeDir()].flatMap(r => { try { return [r, fs.realpathSync.native(r)]; } catch { return [r]; } });
  if (!exportOk(real, roots)) no('Pick a folder on this PC, outside Studio’s and Forge’s own folders'); // a link or short name into them
  return dir;
}
// POST /studio/bulk { op, files: [{ file, time }], album?, to?, folder? }: each goes through entryOf(); unknown ones are skipped and counted.
async function bulk({ op, files, album, to, folder, mark }) {
  const found = (Array.isArray(files) ? files : []).filter(x => typeof x?.file === 'string').map(x => entryOf(x.file, x.time)), hits = [...new Set(found.filter(Boolean))];
  const out = { done: 0, skipped: found.filter(x => !x).length, failed: [], gone: [] };
  const no = (msg, code = 400) => { throw Object.assign(new Error(msg), { code }); };
  const albums = data.albums ||= [], taken = (n, but) => albums.some(a => a !== but && a.toLowerCase() === n.toLowerCase());
  const forget = hs => { const drop = new Set(hs); data.history = data.history.filter(h => !drop.has(h)); for (const h of hs) { if (h.saved === false) dropFiles(h); out.gone.push(h.file); } };
  const setAlbum = (h, name, on) => { const a = (h.albums || []).filter(x => x !== name); if (on) a.push(name); if (a.length) h.albums = a; else delete h.albums; };
  if (/^album-(new|rename)$/.test(op) && incog) no('New album names are off while incognito (they would be kept)', 409);
  if (op === 'fav' || op === 'unfav') for (const h of hits) { h.fav = op === 'fav'; out.done++; }
  else if (op === 'album-new') {
    const n = albumName(album); if (!n) no('An album name has 1 to 60 characters'); if (taken(n)) no(`There is already an album called “${n}”`);
    albums.push(n); for (const h of hits) { setAlbum(h, n, true); out.done++; }
  } else if (op === 'album-rename') {
    const n = albumName(to); if (!albums.includes(album)) no('No such album', 404); if (!n) no('An album name has 1 to 60 characters'); if (taken(n, album)) no(`There is already an album called “${n}”`);
    albums[albums.indexOf(album)] = n;
    for (const h of data.history) if (h.albums?.includes(album)) { h.albums = h.albums.map(x => x === album ? n : x); out.done++; }
  } else if (op === 'album-delete') {
    if (!albums.includes(album)) no('No such album', 404);
    data.albums = albums.filter(a => a !== album);
    for (const h of data.history) if (h.albums?.includes(album)) { setAlbum(h, album, false); out.done++; }
  } else if (op === 'album-add' || op === 'album-remove') {
    if (!albums.includes(album)) no('No such album', 404);
    for (const h of hits) { setAlbum(h, album, op === 'album-add'); out.done++; }
  } else if (op === 'forget') { forget(hits); out.done = hits.length; }
  else if (op === 'export') { // copies (a clip: its mp4) under a free name: nothing there is ever overwritten
    const dir = exportDir(folder);
    const m = wantMark(typeof mark === 'boolean' ? mark : undefined); // the watermark goes on the copies only; a file that can't carry it is copied as it is and counted
    if (m) out.unmarked = 0;
    for (const h of hits) {
      const { name, ext } = path.parse(h.file); let copy = null;
      try {
        if (m) { copy = await markedCopy(h, m); if (!copy) out.unmarked++; }
        for (let n = 0; ; n++) try { fs.copyFileSync(copy?.file || h.file, pickFilename(dir, name, 'Number Suffix', fs.existsSync, ext), fs.constants.COPYFILE_EXCL); out.done++; break; }
        catch (e) { if (e.code !== 'EEXIST' || n > 20) { out.failed.push(path.basename(h.file)); break; } }
      } catch (e) { console.error('Export:', e.message); out.failed.push(path.basename(h.file)); }
      finally { if (copy) rmTree(copy.dir); }
    }
    data.settings.exportFolder = dir; // SERVER_ONLY; in incognito only in memory (saveData writes the settings from before)
  } else if (op === 'recycle') {
    if (process.platform !== 'win32') no('The Recycle Bin is only there on Windows', 501);
    const temp = hits.filter(h => h.saved === false), keep = hits.filter(h => h.saved !== false); // never saved: Studio's own temp files, as forget
    forget(temp);
    const blocked = keep.map(h => recycleWhy(h.file)).find(Boolean) || ''; // a file Studio won't touch: its reason, before PowerShell's
    const why = await toRecycleBin(keep.flatMap(h => recycleFiles(h)));
    const gone = keep.filter(h => !fs.existsSync(h.file)); // leaves the gallery only when its file is really gone
    forget(gone);
    for (const h of keep) if (!gone.includes(h)) out.failed.push(path.basename(h.file));
    if (why) console.error('Recycle Bin:', why);
    if (out.failed.length) out.why = (why || blocked).split(/\r?\n/)[0] || 'Windows did not move it: is the file open somewhere, or on a drive without a Recycle Bin?';
    out.done = temp.length + gone.length;
  } else no('Unknown action');
  if (op.startsWith('album-')) data.rev.albums = (data.rev.albums || 0) + 1; // other tabs take the album list again
  saveData();
  return { ...out, albums: data.albums, rev: data.rev };
}
// ---------- Import (the gallery's Import…): PNGs with Forge's settings from another folder join the gallery where they are ----------
// They count as saved (only the gallery's Delete removes a file). Nothing is copied, moved or written in that folder; links and junctions
// are not followed. Duplicates by path, any case (the same picture reached by two paths comes in twice).
export async function pngHead(buf) { // its settings text and size, from the first bytes of a PNG; null without settings
  if (!Buffer.isBuffer(buf) || buf.length < 24 || !buf.subarray(0, 8).equals(PNG_SIG)) return null;
  const infotext = (await pngChunks(buf)).parameters;
  return infotext ? { infotext, w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) } : null;
}
// A LoRA dataset Studio made: its marker file (DATASET_MARK, written by picindex.mjs makeDataset). Only the marker counts: Forge's
// "write infotext to a text file" puts a .txt beside every picture, so pictures with captions alone say nothing. entries: Dirent-like.
export const datasetDir = entries => entries.some(e => e.isFile() && e.name.toLowerCase() === DATASET_MARK);
export const importOk = (f, root = ROOT) => localPath(f) && !sameDir(root, f) && !within(root, f);
const IMPORT_MAX = 5000, IMPORT_NAMES = 50000, IMPORT_DEPTH = 6;
let importing = false;
// auto: the save folder's own scan (scanSaveFolder): it may sit inside Studio's folder, and PNGs found without settings before
// (scan-cache.json) are not read again. skip: that set, lower-case paths; new ones are added to it.
async function importFolder({ folder, dry, auto = false, skip = null }) {
  const no = (msg, code = 400) => { throw Object.assign(new Error(msg), { code }); };
  if (incog) no('Importing is off while incognito: the pictures would be kept', 409);
  if (importing) no('Another import is running: wait until it is finished', 409);
  if (!localPath(folder)) no('Pick a folder on this PC (network folders can’t be used)'); // before any file call
  const dir = path.win32.resolve(folder);
  let st = null; try { st = fs.statSync(dir); } catch {}
  if (!st?.isDirectory()) no(`There is no folder ${dir}`, 404);
  const real = fs.realpathSync.native(dir), roots = [ROOT]; try { roots.push(fs.realpathSync.native(ROOT)); } catch {}
  if (!auto && !roots.every(r => importOk(dir, r) && importOk(real, r))) no('Pick a folder outside Studio’s own folder');
  importing = true;
  try {
    const have = new Set(data.history.flatMap(filesOf).filter(Boolean).map(f => f.toLowerCase())), found = [];
    let names = 0, dup = 0, plain = 0, more = false;
    const head = async f => { // the first 64 KB: Forge writes its settings before the pixels
      let fh; try { fh = await fs.promises.open(f, 'r'); const b = Buffer.alloc(65536), { bytesRead } = await fh.read(b, 0, b.length, 0), r = await pngHead(b.subarray(0, bytesRead));
        return r && { ...r, time: (await fh.stat()).mtime.toISOString() }; } catch { return null; } finally { await fh?.close(); }
    };
    const walk = async (d, depth) => {
      let list = []; try { list = await fs.promises.readdir(d, { withFileTypes: true }); } catch {}
      list.sort((a, b) => b.name.localeCompare(a.name)); // Forge's dated folders and numbered files: newest first, so the cap keeps the new ones
      if (datasetDir(list)) return; // a LoRA dataset Studio made (its marker file): copies, not gallery pictures
      for (const e of list) {
        if (more) return;
        if (e.isSymbolicLink()) continue; // links and junctions (Windows reports a junction as a link)
        const f = path.join(d, e.name);
        if (e.isDirectory()) { if (depth < IMPORT_DEPTH && !roots.some(r => sameDir(r, f))) await walk(f, depth + 1); continue; } // never Studio's own folder
        if (!e.isFile() || !/\.png$/i.test(e.name)) continue;
        if (have.has(f.toLowerCase())) { dup++; continue; }
        if (skip?.has(f.toLowerCase())) { plain++; continue; } // seen before, no settings in it
        if (++names > IMPORT_NAMES) { more = true; return; }
        const x = await head(f); if (x) found.push({ file: f, ...x }); else { plain++; skip?.add(f.toLowerCase()); }
      }
    };
    await walk(real, 0);
    found.sort((a, b) => b.time.localeCompare(a.time));
    const counts = { folder: real, found: found.length, take: Math.min(found.length, IMPORT_MAX), dup, plain, more };
    if (dry) return counts;
    if (incog) no('Importing is off while incognito: the pictures would be kept', 409); // switched on while the folder was read
    const added = found.slice(0, IMPORT_MAX).filter(x => !known(x.file)).map(x => { // known: added by another tab meanwhile
      const it = parseInfotext(x.infotext), model = /(?:^|, )Model: ([^,]*)/.exec(x.infotext.split('\n').pop())?.[1] || ''; // ponytail: Forge's short model name, so the Filters' model list may show one checkpoint twice; map it through Forge's list if that bothers
      return { file: x.file, time: x.time, preset: 'imported', seed: it.seed ?? -1, model, saved: true, fav: false, prompt: it.prompt, ...charsOf(it.prompt),
        negative: it.negative, infotext: x.infotext, w: x.w, h: x.h, imported: true };
    });
    data.history = [...data.history, ...added].sort((a, b) => b.time.localeCompare(a.time)); // the history as it is now (no await since)
    saveData();
    return { ...counts, added };
  } finally { importing = false; }
}
// The save folder's own pictures: PNGs with settings that are already in it (from before Studio, or made by Forge alone) join the
// gallery by themselves, at start and when the folder changes in Settings. The page learns of it from /studio/forge (scan) and
// takes the data again. scan-cache.json: the files looked at before that hold no settings, so a start doesn't read them all again.
let lastScan = null; // { at, added, folder }
export const scanBase = f => { const head = String(f || '').split('[')[0]; return localPath(head) ? path.win32.resolve(head) : ''; }; // the save folder up to its first [token]
const SCAN_CACHE = path.join(ROOT, 'scan-cache.json'), SCAN_KEEP = 50000;
async function scanSaveFolder() {
  const base = scanBase(data.settings.saveFolder); if (!base || incog || importing) return;
  let skip = new Set(); try { skip = new Set(JSON.parse(fs.readFileSync(SCAN_CACHE, 'utf8')).plain); } catch {}
  let r; try { r = await importFolder({ folder: base, auto: true, skip }); } catch (e) { if (e.code !== 404) console.error('Save folder scan:', e.message); return; }
  try { fs.writeFileSync(SCAN_CACHE, JSON.stringify({ plain: [...skip].slice(-SCAN_KEEP) })); } catch {}
  if (!r.added.length) return;
  lastScan = { at: new Date().toISOString(), added: r.added.length, folder: r.folder };
  console.log(`Found ${r.added.length} picture${r.added.length === 1 ? '' : 's'} with settings in the save folder: added to the gallery`);
}

// ---------- model browser: sidecar .json and preview images next to LoRAs and checkpoints (read only) ----------
const PREVIEW_EXTS = Object.keys(IMAGES);
function netInfo() { // { "<model path without extension, lower case>": { json, preview } }
  const out = {};
  const walk = dir => {
    let names; try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    const files = new Set(names.filter(n => n.isFile()).map(n => n.name.toLowerCase()));
    for (const n of names) {
      if (n.isDirectory()) { walk(path.join(dir, n.name)); continue; }
      const m = /^(.*)\.(safetensors|ckpt|pt|gguf|bin)$/i.exec(n.name); if (!m) continue;
      const stem = m[1], e = {};
      if (files.has(stem.toLowerCase() + '.json')) try { e.json = JSON.parse(fs.readFileSync(path.join(dir, stem + '.json'), 'utf8')); } catch {}
      const pv = PREVIEW_EXTS.flatMap(x => [stem + x, stem + '.preview' + x]).find(f => files.has(f.toLowerCase()));
      if (pv) { e.preview = path.join(dir, pv); try { e.pv = Math.round(fs.statSync(e.preview).mtimeMs); } catch {} } // pv: a new picture, a new thumbnail URL
      out[path.join(dir, stem).toLowerCase()] = e;
    }
  };
  modelDirs().forEach(walk);
  return out;
}
// Use as preview (the lightbox): the preview Browse shows for a model now (netInfo's order: name.png, name.preview.png, name.jpg, …)
// and the file to write: name.png when that is one (it is the one shown), else name.preview.png. names: its folder's files.
export function previewPlan(names, stem) {
  const has = n => names.find(x => x.toLowerCase() === n.toLowerCase()) || '';
  return { now: PREVIEW_EXTS.flatMap(x => [stem + x, stem + '.preview' + x]).map(has).find(Boolean) || '', to: has(stem + '.png') || has(stem + '.preview.png') || stem + '.preview.png' };
}
// A preview file may be written only inside Forge's Lora / Stable-diffusion folders once links and junctions are resolved (its
// folder is resolved: the file itself may not be there yet). A model in a linked folder elsewhere is left alone.
export function modelDirTarget(to, dirs = modelDirs(), real = fs.realpathSync) {
  if (!localPath(to)) return false;
  try {
    const rp = path.win32.join(real(path.win32.dirname(to)), path.win32.basename(to));
    return localPath(rp) && dirs.some(d => { try { return within(real(d), rp); } catch { return false; } });
  } catch { return false; }
}
// POST /studio/model-preview { file, time, rel, replace }: a gallery picture becomes a checkpoint's or LoRA's preview. Nothing from
// the request is a path: the picture is a gallery entry's, the model one a fresh scan found by rel. A preview that is there
// already is replaced only with replace: true (else → { exists: its name }). The bytes checked are the bytes written.
async function modelPreview({ file, time, rel, replace }) {
  const no = (msg, code) => { throw Object.assign(new Error(msg), { code }); };
  const en = entryOf(file, time);
  if (!en || en.kind === 'video' || !fs.existsSync(file)) no('not in gallery', 404);
  if (incog || en.incog) no('Model previews are off while incognito: the picture would be kept', 409);
  if (renaming) no(busyMsg(), 409);
  if (fs.statSync(file).size > BG_MAX) no('That picture is too big: 15 MB at most', 413);
  let buf = fs.readFileSync(file);
  const type = imageType(buf);
  if (type === 'jpg' || type === 'webp') { // Forge set to save JPEG or WebP: the preview becomes a PNG copy (ffmpeg)
    if (!ffmpegOk()) no('Only a PNG picture can be a preview, and turning this one into a PNG needs ffmpeg. ' + NO_FFMPEG, 400);
    const tmp = tmpFor(en);
    try { await ffmpeg([...HEAD, '-i', file, '-frames:v', '1', path.join(tmp, 'pv.png')]); buf = fs.readFileSync(path.join(tmp, 'pv.png')); } finally { rmTree(tmp); }
  } else if (type !== 'png') no('Only a PNG, JPEG or WebP picture can be a preview', 400);
  if (renaming) no(busyMsg(), 409); // again: the copy took a moment
  const models = path.join(forgeDir(), 'models');
  const c = typeof rel === 'string' && Object.values(scanModels(models, path.join(ROOT, 'model-cache.json'), extraModelDirs())).find(x => x.rel === rel && (x.kind === 'ckpt' || x.kind === 'lora'));
  if (!c) no('That model is not in Forge’s model folders any more', 404);
  const from = path.join(models, ...c.rel.split('/')), dir = path.dirname(from), p = previewPlan(fs.readdirSync(dir), path.basename(from, path.extname(from))), to = path.join(dir, p.to);
  if (!modelDirTarget(to)) no('That model sits in a linked folder outside Forge’s model folders: put the preview there yourself', 400);
  if (p.now && replace !== true) return { exists: p.now };
  let st = null; try { st = fs.lstatSync(to); } catch {}
  if (st && !st.isFile()) no(`${p.to} is not a plain file, so it is left alone`, 409);
  fs.writeFileSync(to, buf, { flag: st ? 'w' : 'wx' });
  return { name: p.to };
}
// Only image files that really sit inside Forge's Lora / Stable-diffusion folders. Checked as strings first (no file call
// for anything else, UNC paths above all), then again after resolving links and junctions.
export function insideModelDirs(f, dirs = modelDirs(), real = fs.realpathSync) {
  if (!localPath(f) || !IMAGES[path.extname(f).toLowerCase()]) return false;
  const p = path.win32.resolve(f);
  if (!dirs.some(d => within(path.win32.resolve(d), p))) return false;
  try {
    const rp = real(p);
    return localPath(rp) && dirs.some(d => { try { return within(real(d), rp); } catch { return false; } });
  } catch { return false; }
}

// ---------- Forge's defaults per model type, since its new presets (11 Dec 2026) ----------
// Forge used to keep them in its settings (forge_checkpoint_anima, anima_t2i_step, …). Now presets\builtin.json has one preset per type,
// presets\overrides.json the changed ones, and the setting forge_preset_models the checkpoint and VAE / text encoders by preset name.
// Studio keeps working with the old names: these two translate. null: an older Forge, which has them in its settings itself.
const readJson = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
export function typePresets(dir) {
  const all = readJson(path.join(dir, 'presets', 'builtin.json')); if (!Array.isArray(all)) return null;
  let over = null; try { over = readJson(path.join(dir, 'presets', 'overrides.json')); } catch {} // unreadable: Forge uses its built-in ones then, too
  return Object.fromEntries(all.filter(p => p && /^\w+$/.test(p.arch) && p.t2i).map(p => [p.arch, over?.[p.arch]?.t2i ? { ...over[p.arch], saved: true } : p])); // saved: the user's own, else Studio's recommended ones apply
}
export function presetOpts(types, models) {
  const o = {};
  for (const [a, p] of Object.entries(types)) {
    const m = models?.[p.name] || {}, t = p.t2i, h = p.hr || {}, cfg2 = a === 'flux' ? p.distill && 'dcfg' : p.shift && 'shift';
    Object.assign(o, { [`forge_checkpoint_${a}`]: m.checkpoint || '', [`forge_additional_modules_${a}`]: m.modules || [], [`${a}_t2i_sampler`]: t.sampler, [`${a}_t2i_scheduler`]: t.scheduler,
      [`${a}_t2i_step`]: t.step, [`${a}_t2i_hr_step`]: h.step, [`${a}_t2i_cfg`]: t.cfg, [`${a}_t2i_hr_cfg`]: h.cfg, [`${a}_t2i_width`]: t.width, [`${a}_t2i_height`]: t.height, [`${a}_t2i_saved`]: !!p.saved,
      ...(cfg2 && { [`${a}_t2i_dcfg`]: t[cfg2], [`${a}_t2i_hr_dcfg`]: h[cfg2] }) });
  }
  return o;
}
// The type's preset with Studio's values (old names) in it; what Studio does not set (Image → Image, the hires sampler, the name) stays.
export function presetWith(p, a, o) {
  const g = k => o[`${a}_t2i_${k}`], num = v => Number.isFinite(v) && v >= 0, str = v => typeof v === 'string' && v, n = structuredClone(p), cfg2 = a === 'flux' ? 'dcfg' : 'shift';
  delete n.saved; const put = (to, k, v, ok) => { if (ok(v)) to[k] = v; };
  n.hr ||= { ...n.t2i };
  put(n.t2i, 'sampler', g('sampler'), str); put(n.t2i, 'scheduler', g('scheduler'), str);
  for (const k of ['step', 'cfg', 'width', 'height']) put(n.t2i, k, g(k), num);
  put(n.hr, 'step', g('hr_step'), num); put(n.hr, 'cfg', g('hr_cfg'), num); put(n.t2i, cfg2, g('dcfg'), num); put(n.hr, cfg2, g('hr_dcfg'), num);
  return n;
}
async function saveTypePreset({ arch, values }) {
  const no = (msg, code = 400) => { throw Object.assign(new Error(msg), { code }); };
  const dir = forgeDir(), p = typePresets(dir)?.[arch]; if (!p || !values || typeof values !== 'object') no('Forge has no such model type');
  const f = path.join(dir, 'presets', 'overrides.json'); let over;
  try { over = readJson(f) || {}; } catch { no('Forge’s presets\\overrides.json can’t be read: repair or delete it first', 409); }
  const models = (await forge('GET', '/sdapi/v1/options')).forge_preset_models || {}, ck = values[`forge_checkpoint_${arch}`], mods = values[`forge_additional_modules_${arch}`];
  await forge('POST', '/sdapi/v1/options', { forge_preset_models: { ...models, [p.name]: { ...models[p.name], ...(typeof ck === 'string' && ck && { checkpoint: ck }), ...(Array.isArray(mods) && { modules: mods.filter(m => typeof m === 'string') }) } } });
  fs.writeFileSync(f + '.tmp', JSON.stringify({ ...over, [arch]: presetWith(p, arch, values) }, null, 2)); fs.renameSync(f + '.tmp', f);
  return { ok: true };
}

// ---------- rename a model file (Settings → Models): the file and its sidecars, then what names it here and in Forge ----------
// Past pictures, recent prompts, the model type defaults' extras and other tabs keep the old name. One rename at a time; no
// generation meanwhile (generate() and upscale() refuse while renaming is set).
let renaming = false;
const MODEL_KEYS = ['presets', 'prompts', 'characters', 'poses'];
// Forge's settings that name the file: { key: new value } to post. Checkpoints by name (with or without " [hash]"), VAEs and text
// encoders by full path (that entry's own folder, new file name). LoRAs are in none.
export function forgeFix(opts, { kind, was, now, from, to }) {
  const out = {}, same = (a, b) => a.replace(/\//g, '\\').toLowerCase() === b.replace(/\//g, '\\').toLowerCase();
  const hit = p => typeof p === 'string' && same(path.win32.resolve(p), from), name = path.win32.basename(to || '');
  for (const [k, v] of Object.entries(opts || {})) {
    if (kind === 'ckpt' && (k === 'sd_model_checkpoint' || k.startsWith('forge_checkpoint_')) && typeof v === 'string' && same(v.replace(/ \[[0-9a-f]+\]$/i, ''), was)) out[k] = now;
    if ((kind === 'vae' || kind === 'te') && /^forge_additional_modules(_\w+)?$/.test(k) && Array.isArray(v) && v.some(hit))
      out[k] = v.map(p => hit(p) ? p.slice(0, p.length - path.win32.basename(p).length) + name : p);
    if (k === 'forge_preset_models' && v && typeof v === 'object') { // the newer Forge: { preset name: { checkpoint, modules } }, the same two kinds
      const n = Object.fromEntries(Object.entries(v).map(([p, m]) => { const x = forgeFix({ forge_checkpoint_x: m?.checkpoint, forge_additional_modules_x: m?.modules }, { kind, was, now, from, to });
        return [p, { ...m, ...(x.forge_checkpoint_x && { checkpoint: x.forge_checkpoint_x }), ...(x.forge_additional_modules_x && { modules: x.forge_additional_modules_x }) }]; }));
      if (JSON.stringify(n) !== JSON.stringify(v)) out[k] = n;
    }
  }
  return out;
}
async function renameModel({ rel, name }) {
  const no = (msg, code = 409) => { throw Object.assign(new Error(msg), { code }); };
  if (typeof rel === 'string' && path.isAbsolute(rel)) no('This model is in a folder Forge was given with --ckpt-dirs or --lora-dirs: rename it there yourself, then press Read again', 400);
  if (incog) no('Renaming files is off while incognito (the new names would be kept)');
  if (making()) no('Wait until the picture is finished, then rename');
  if (forgePulling || forgeCtl.busy()) no('Forge is starting, stopping or updating: try again in a moment');
  if (renaming) no(busyMsg());
  if (civitai.busy()) no('Studio is looking your models up on CivitAI: try again in a few minutes');
  renaming = true; // before any await: one rename at a time, and no generation starts meanwhile
  try {
    const models = path.join(forgeDir(), 'models'), cache = path.join(ROOT, 'model-cache.json'), cats = scanModels(models, cache, extraModelDirs());
    const p = planRename(cats, models, rel, name), old = Object.values(cats).find(c => c.rel === rel);
    if ((p.kind === 'vae' || p.kind === 'te') && !forgeCtl.managed()) no('Studio did not start this Forge, so it can’t restart it to learn the new name. Close Forge, start it from Studio, then rename');
    // Forge idle first: a refresh waits behind its queue, and a busy Forge may be reading the file
    const idle = async () => {
      const late = new Promise((_, bad) => setTimeout(bad, 5000, new Error('no answer'))); late.catch(() => {});
      const st = await Promise.race([forge('GET', '/sdapi/v1/progress?skip_current_image=true'), late]).catch(() => no('Forge is not connected: start it, then rename'));
      if (st?.state?.job_count) no('Forge is busy with a picture (maybe from its own page): wait until it is finished, then rename');
    };
    await idle();
    let unloaded = false;
    const move = () => { try { renameFiles(p.pairs); } catch (e) { // fs errors in plain words, with a status the page understands
      if (e.code === 'ROLLBACK') throw Object.assign(new Error(e.message), { code: 500 }); // never tried again: the names are mixed now
      if (['EBUSY', 'EPERM', 'EACCES'].includes(e.code)) throw Object.assign(new Error('Not renamed: the file is in use (by Forge, or a program that has it open). Close that program, then try again'), { code: 409, locked: true });
      throw Object.assign(new Error(e.code === 'EEXIST' ? `Not renamed: ${e.message}` : e.code === 'ENOENT' ? 'Not renamed: a file has gone missing. Press Read again' : `Not renamed: Windows refused (${e.code || e.message})`), { code: e.code === 'ENOENT' ? 404 : 409 });
    } };
    try { move(); } catch (e) {
      if (!e.locked) throw e;
      await idle(); // never unload a model under a picture someone just started
      unloaded = true; // Forge may hold the file open (a loaded GGUF): it lets go of its model, then once more
      await forge('POST', '/sdapi/v1/unload-checkpoint').catch(() => {});
      await new Promise(r => setTimeout(r, 1500));
      move();
    }
    // the files have moved: from here on nothing undoes that. Studio's own collections follow (no await until saved).
    civitai.forget();
    const r = { kind: p.kind, was: p.was, now: p.now }, changed = [];
    for (const k of MODEL_KEYS) {
      const v = data[k] === undefined ? undefined : renameIn(data[k], r);
      if (JSON.stringify(v) !== JSON.stringify(data[k])) { data[k] = v; changed.push(k); }
    }
    // your own type for the file moves with it; none, and the new name reads as another type: the old one is kept as yours
    const after = Object.values(scanModels(models, cache, extraModelDirs())).find(c => c.rel === p.rel), from = rel.toLowerCase(), to = p.rel.toLowerCase();
    const tags = { ...data.modelTags }, tag = tags[from];
    if (tag && from !== to) { delete tags[from]; tags[to] = tag; }
    else if (!tag && old.arch && after && after.arch !== old.arch) tags[to] = old.arch;
    try { // when it was last used moves with it too
      const rec = useRecord(cats);
      if (from !== to && rec.used[from]) { rec.used[to] = rec.used[from]; delete rec.used[from]; saveUse(); }
    } catch (e) { console.warn('Could not move the record of use:', e.message); }
    if (JSON.stringify(tags) !== JSON.stringify(data.modelTags || {})) { data.modelTags = tags; changed.push('modelTags'); }
    for (const k of changed) data.rev[k] = (data.rev[k] || 0) + 1;
    const warns = []; let restarted = false;
    if (changed.length) try { saveData(); } catch (e) { // the files have moved: Forge still has to hear of it
      console.error('After the rename:', e.message);
      warns.push(`Studio could not save its data file (${e.code || e.message}): presets, prompts and cards show the new name only until Studio closes`);
    }
    // Forge: read its lists again, and its settings that name the file. A VAE / text encoder list is read only when Forge starts.
    try {
      if (p.kind === 'lora') await forge('POST', '/sdapi/v1/refresh-loras');
      else {
        if (p.kind === 'ckpt') await forge('POST', '/sdapi/v1/refresh-checkpoints');
        const fix = forgeFix(await forge('GET', '/sdapi/v1/options'), p);
        if (Object.keys(fix).length) await forge('POST', '/sdapi/v1/options', fix);
        if (p.kind !== 'ckpt') { await forgeCtl.restart(); restarted = true; }
      }
    } catch (e) {
      console.error('After the rename:', e.message);
      warns.push(`Forge did not take the new name: ${p.kind === 'vae' || p.kind === 'te' ? 'restart Forge' : 'press Read again'}, and check the model type defaults`);
    }
    const warn = warns.length ? `Renamed, but ${warns.join('. Also, ')}` : '';
    return { ok: true, kind: p.kind, was: p.was, now: p.now, rel: p.rel, file: p.to, moved: p.pairs.length, changed, unloaded, restarted, ...(warn && { warn }), data: forPage() };
  } finally { renaming = false; }
}

// ---------- delete a model file (Settings → Models): to the Recycle Bin with its sidecars, then Forge reads its lists again ----------
// Presets, prompts and cards that name it are left alone: they show it as missing, as after a delete in Explorer.
async function deleteModel({ rel }) {
  const no = (msg, code = 409) => { throw Object.assign(new Error(msg), { code }); };
  if (process.platform !== 'win32') no('The Recycle Bin is only there on Windows', 501);
  if (making()) no('Wait until the picture is finished, then delete');
  if (forgePulling || forgeCtl.busy()) no('Forge is starting, stopping or updating: try again in a moment');
  if (renaming) no(busyMsg());
  if (civitai.busy()) no('Studio is looking your models up on CivitAI: try again in a few minutes');
  renaming = true; // one file at a time, and no generation starts meanwhile
  try {
    const models = path.join(forgeDir(), 'models'), cache = path.join(ROOT, 'model-cache.json'), cats = scanModels(models, cache, extraModelDirs());
    const p = planDelete(cats, models, rel);
    if (!localPath(p.file)) no('That file is not on this PC: delete it where it is yourself', 400);
    if (OWN().some(d => within(d, p.file))) no('That is one of Studio’s own files', 400);
    // Forge idle first (a refresh waits behind its queue, and a restart would kill its job); Forge off is fine: nothing holds the file
    const late = new Promise(r => setTimeout(r, 5000, null));
    const st = await Promise.race([forge('GET', '/sdapi/v1/progress?skip_current_image=true'), late]).catch(() => null);
    if (st?.state?.job_count) no('Forge is busy with a picture (maybe from its own page): wait until it is finished, then delete');
    // the model file alone first: a file Forge holds open (a loaded GGUF) stays, and its sidecars must stay with it
    let why = await toRecycleBin([p.file]);
    if (fs.existsSync(p.file) && st) { // locked and Forge is on: it lets go of its model, then once more
      await forge('POST', '/sdapi/v1/unload-checkpoint').catch(() => {});
      await new Promise(r => setTimeout(r, 1500));
      why = await toRecycleBin([p.file]);
    }
    if (why) console.error('Recycle Bin:', why);
    if (fs.existsSync(p.file)) no(/being used by another process/i.test(why) ? 'Not deleted: the file is in use (by Forge, or a program that has it open). Close that program, then try again'
      : `Not deleted: ${why.split(/\r?\n/)[0] || 'Windows did not move it: is the file open somewhere, or on a drive without a Recycle Bin?'}`);
    const sideWhy = await toRecycleBin(p.sides), left = p.sides.filter(f => fs.existsSync(f)).length, warns = [];
    if (sideWhy) console.error('Recycle Bin:', sideWhy);
    if (left) warns.push(`${left} of the files beside it stayed (${sideWhy.split(/\r?\n/)[0]})`);
    civitai.forget(); // the CivitAI tab's "Installed" marks: read the folders again
    const key = rel.toLowerCase();
    try { const rec = useRecord(cats); if (rec.used[key]) { delete rec.used[key]; saveUse(); } } catch (e) { console.warn('Could not drop the record of use:', e.message); }
    if (data.modelTags?.[key] !== undefined) { // your own type for it goes too
      const tags = { ...data.modelTags }; delete tags[key]; data.modelTags = tags; data.rev.modelTags = (data.rev.modelTags || 0) + 1;
      try { saveData(); } catch (e) { console.error('After the delete:', e.message); }
    }
    let restarted = false;
    try { // Forge: read its lists again. A VAE / text encoder list is read only when Forge starts.
      if (p.kind === 'lora') await forge('POST', '/sdapi/v1/refresh-loras');
      else if (p.kind === 'ckpt') await forge('POST', '/sdapi/v1/refresh-checkpoints');
      else if (forgeCtl.managed()) { await forgeCtl.restart(); restarted = true; }
      else warns.push('Forge learns that a VAE or text encoder is gone only when it starts again: restart it');
    } catch (e) { console.error('After the delete:', e.message); warns.push('Forge did not read its lists again: if it is running, press Read again'); }
    const warn = warns.length ? `Deleted, but ${warns.join('. Also, ')}` : '';
    return { ok: true, kind: p.kind, rel, file: p.file, moved: 1 + p.sides.length - left, restarted, ...(warn && { warn }), data: forPage() };
  } finally { renaming = false; }
}

// ---------- custom background (Settings → Appearance): options in settings.background, the picture in .\backgrounds ----------
// The server names the file; old ones are deleted. Incognito: the picture stays in memory (incog.bg), nothing is written or deleted.
const BG_DIR = path.join(ROOT, 'backgrounds'), BG_NAME = /^bg-\d+\.(png|jpg|webp|gif)$/, BG_MAX = 15 * 2 ** 20;
// What a picture is, from its first bytes only (never from its name or the type the browser sent).
export function imageType(b) {
  const s = (i, j) => b.length >= j ? b.toString('latin1', i, j) : '';
  return s(0, 4) === '\x89PNG' ? 'png' : s(0, 3) === '\xff\xd8\xff' ? 'jpg' : s(0, 4) === 'GIF8' ? 'gif' : s(0, 4) === 'RIFF' && s(8, 12) === 'WEBP' ? 'webp' : null;
}
// The background options as the page may set them; file is always the server's own (the name it gave the picture).
export function cleanBackground(b, file) {
  b = b && typeof b === 'object' ? b : {};
  const col = (v, d) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : d;
  const num = (v, lo, hi, d) => typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d;
  const kind = ['color', 'gradient', 'image'].includes(b.kind) && (b.kind !== 'image' || file) ? b.kind : 'default';
  return { kind, color: col(b.color, '#f4d9e6'), c1: col(b.c1, '#ffd6e7'), c2: col(b.c2, '#cfe3ff'), angle: num(b.angle, 0, 360, 135),
    fit: ['cover', 'contain', 'tile'].includes(b.fit) ? b.fit : 'cover', blur: num(b.blur, 0, 40, 0), dim: num(b.dim, 0, .9, .35), glass: b.glass === true, ...(file && { file }) };
}
// Like readBody, with a cap: past it the rest is read and dropped, then 413 (answering mid-upload would cut the connection).
const readCapped = (req, cap, msg = 'That picture is too big: 15 MB at most') => new Promise((ok, bad) => {
  const c = []; let n = 0;
  req.on('data', x => { n += x.length; if (n <= cap) c.push(x); });
  req.on('end', () => n > cap ? bad(Object.assign(new Error(msg), { code: 413 })) : ok(Buffer.concat(c)));
  req.on('error', bad);
});
const dropBackgrounds = (keep) => { let names = []; try { names = fs.readdirSync(BG_DIR); } catch {} for (const n of names) if (n !== keep && BG_NAME.test(n)) rm(path.join(BG_DIR, n)); };
// POST /studio/background: the raw picture as the body; or JSON { from: <gallery file> } (Use as background) or { reset: true }.
async function setBackground(req) {
  const body = await readCapped(req, BG_MAX), json = /^application\/json\b/i.test(req.headers['content-type'] || '');
  const b = json ? JSON.parse(body) : {}, cur = data.settings.background;
  if (b.reset) {
    if (incog) incog.bg = null;
    data.settings.background = cleanBackground({});
  } else {
    let buf = body;
    if (json) { // a picture from the gallery: only a file Studio itself made
      const en = localPath(b.from) && typeof b.time === 'string' && data.history.find(h => h.time === b.time && filesOf(h).includes(b.from));
      if (!en || !fs.existsSync(b.from)) throw Object.assign(new Error('not in gallery'), { code: 404 });
      if (en.incog && !incog) throw Object.assign(new Error('That picture was made in incognito: it can’t become a background that is kept'), { code: 409 });
      if (fs.statSync(b.from).size > BG_MAX) throw Object.assign(new Error('That picture is too big: 15 MB at most'), { code: 413 });
      buf = fs.readFileSync(b.from);
    }
    const ext = imageType(buf);
    if (!ext) throw Object.assign(new Error('That is not a PNG, JPEG, WebP or GIF picture'), { code: 400 });
    const name = `bg-${Date.now()}.${ext}`;
    if (incog) incog.bg = { name, buf, type: IMAGES['.' + ext] };
    else { fs.mkdirSync(BG_DIR, { recursive: true }); fs.writeFileSync(path.join(BG_DIR, name), buf); }
    data.settings.background = { ...cleanBackground(cur, cur?.file), kind: 'image', file: name };
  }
  data.rev.settings = (data.rev.settings || 0) + 1;
  saveData();
  if (!incog) dropBackgrounds(data.settings.background.file); // after the data file names the new one
  return { background: data.settings.background, rev: data.rev };
}

// ---------- CivitAI browser (civitai.mjs). The API key stays here: the page only learns whether one is set ----------
// The checkpoints and LoRAs the "new version" check and the trigger word look-up go through: size and time (a changed file is hashed again),
// the sidecar's civitai block (Studio's downloads), whether it has trigger words, and Forge's own hash of a checkpoint when it has one.
async function civitaiModels() {
  const models = path.join(forgeDir(), 'models'), shas = {};
  try { for (const m of await forge('GET', '/sdapi/v1/sd-models')) if (m.sha256 && m.filename) shas[path.resolve(m.filename).toLowerCase()] = m.sha256; } catch {} // Forge off: Studio hashes
  return Object.values(scanModels(models, path.join(ROOT, 'model-cache.json'), extraModelDirs())).filter(c => c.kind === 'ckpt' || c.kind === 'lora').flatMap(c => {
    const file = path.win32.isAbsolute(c.rel) ? path.resolve(c.rel) : path.join(models, ...c.rel.split('/')); let st, j = null; // --ckpt-dirs / --lora-dirs: rel is the full path
    try { st = fs.statSync(file); } catch { return []; }
    try { j = JSON.parse(fs.readFileSync(file.replace(/\.[^.\\/]+$/, '.json'), 'utf8')); } catch {}
    return [{ rel: c.rel, kind: c.kind, file, size: st.size, mtime: st.mtimeMs, side: j?.civitai || null, words: !!String(j?.['activation text'] || '').trim(), sha: shas[file.toLowerCase()] }];
  });
}
// getKey: a key says who you are, so none goes out in incognito.
const civitai = civitaiSetup({ forgeDir, forge, getKey: () => incog ? '' : data.settings.civitaiKey || '', listModels: civitaiModels, canAuto: () => !incog && data.settings.civitaiUpdates === true,
  incognito: () => !!incog, cacheFile: path.join(ROOT, 'civitai-cache.json'), mayWrite: f => modelDirTarget(f), blocked: () => renaming ? busyMsg() : '' });
// The prompt helper (ollama.mjs): Ollama on 127.0.0.1 only; installing it and downloading a model only when the user asks.
const ollama = ollamaSetup({ settings: () => data.settings });
// What is in each gallery picture (picindex.mjs): tags from the WD14 Tagger, look-alike and exact fingerprints, the LoRA dataset export.
const pics = picsSetup({ file: path.join(ROOT, 'picture-index.json'), forge, forgeUp, busy: () => !!(making() || renaming), history: () => data.history, entryOf: (f, t) => entryOf(f, t), incognito: () => !!incog,
  settings: () => data.settings, exportDir, keepFolder: dir => { data.settings.datasetFolder = dir; saveData(); } });
// ---------- the video engine (comfy.mjs): ComfyUI, installed into settings.comfyDir (SERVER_ONLY; default <Studio>\comfy) ----------
const comfy = comfySetup({ root: ROOT, unsaved: UNSAVED, incogDir: INCOG, forgeDir, forge, forgeBusy: () => forgePulling || forgeCtl.busy() ? 'Forge is starting, stopping or updating: try again in a moment' : renaming ? busyMsg() : generating + upscaling > 0, ffmpeg, ffmpegPath: FFMPEG,
  ffmpegWhy: () => ffmpegOk() ? '' : NO_FFMPEG, getDir: () => data.settings.comfyDir || path.join(ROOT, 'comfy'), setDir: d => { keep('comfyDir', d); saveData(); },
  addClip: o => addClip({ ...o, autoSave: !o.priv && (incog?.settings || data.settings).autoSave !== false }), incognito: () => !!incog }); // auto-save as in generate()
// Pictures deleted outside Studio (in Explorer): their gallery entries go too. Only while their drive is there, so an unplugged
// drive keeps them; never while a picture is being made, saved or renamed. Answers the files forgotten.
function forgetMissing() {
  if (renaming || making()) return [];
  const drives = new Map(), drive = f => { const r = path.parse(f).root; if (!drives.has(r)) drives.set(r, !!r && fs.existsSync(r)); return drives.get(r); };
  const gone = data.history.filter(h => typeof h.file === 'string' && !fs.existsSync(h.file) && drive(h.file));
  if (!gone.length) return [];
  const g = new Set(gone); data.history = data.history.filter(h => !g.has(h)); gone.forEach(dropFiles); saveData();
  console.log(`${gone.length} picture${gone.length > 1 ? 's were' : ' was'} deleted outside Studio: removed from the gallery`);
  return gone.map(h => h.file);
}
const forPage = () => ({ ...data, settings: pageSettings(data.settings), ffmpeg: ffmpegOk(), incognito: !!incog, boot: BOOT, saveSuggestion: saveSuggestion(), notice: loadNote || leftNote() || undefined });

// ---------- Forge's folder (Settings → Forge, the welcome guide): settings.forgeDir, set only through POST /studio/forge-dir ----------
// What is wrong with a folder the user typed ('' = nothing). A local path first (no file call at all for \\server\…), then
// the folder must exist and hold Forge's own start files. exists: for tests.
// ---------- Merge tab: two or three checkpoints into a new one, done by tools\merge.py under Forge's own Python ----------
// One merge at a time. While it runs, renaming is set: the files being read are not renamed or deleted, and no picture starts
// (the merge needs the memory). The result is written as .part and renamed when done, so a stopped merge leaves nothing behind.
let merge = null; // { p (null once ended), text, pct, name, out, done (the new file), error, stopped }
function busyMsg() { return merge?.p ? 'Checkpoints are being merged: wait until that is done' : train.busy() ? 'A LoRA is being trained: wait until it is done, or stop it in the Train tab' : 'A model file is being renamed or deleted: try again in a moment'; }
const mergeState = () => merge ? { busy: !!merge.p, text: merge.text, pct: merge.pct, name: merge.name, done: merge.done, error: merge.error } : { busy: false };
function startMerge(body) {
  const no = (msg, code = 409) => { throw Object.assign(new Error(msg), { code }); };
  if (merge?.p) no('A merge is running already');
  if (making()) no('Wait until the picture is finished, then merge');
  if (forgePulling || forgeCtl.busy()) no('Forge is starting, stopping or updating: try again in a moment');
  if (renaming) no(busyMsg());
  if (civitai.busy()) no('Studio is looking your models up on CivitAI: try again in a few minutes');
  const dir = forgeDir(), models = path.join(dir, 'models');
  const plan = planMerge(scanModels(models, path.join(ROOT, 'model-cache.json'), extraModelDirs()), models, body);
  const { py } = forgePy();
  if (!py) no('Forge’s Python was not found: start Forge once from Studio so it sets itself up');
  const args = [path.join(ROOT, 'tools', 'merge.py'), '--a', plan.a, '--b', plan.b, '--method', plan.method, '--m', String(plan.m), '--out', plan.out,
    ...(plan.c ? ['--c', plan.c] : []), ...(body.meta === false ? ['--no-meta'] : [])];
  const p = spawn(py, args, { cwd: dir, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PYTHONUNBUFFERED: '1', PYTHONIOENCODING: 'utf-8' } });
  renaming = true;
  const me = merge = { p, text: 'Starting', pct: 0, name: plan.name, out: plan.out, done: null, error: '', stopped: false };
  let buf = '', err = '';
  const finish = async why => {
    if (me.p !== p) return; me.p = null; renaming = false;
    if (me.stopped) { me.error = 'Stopped'; me.done = null; }
    else if (why || !me.done) { me.error = me.error || why || 'The merge stopped before it finished'; me.done = null; }
    if (!me.done) { const rm = () => { try { fs.rmSync(plan.out + '.part', { force: true }); } catch {} }; rm(); setTimeout(rm, 1500); return; }
    me.text = 'Done'; me.pct = 100;
    if (await forgeUp()) forge('POST', '/sdapi/v1/refresh-checkpoints').catch(() => {});
  };
  p.stdout.on('data', d => {
    buf += d; const lines = buf.split('\n'); buf = lines.pop();
    for (const l of lines) { let j; try { j = JSON.parse(l); } catch { continue; } if (j.text) me.text = j.text; if (j.pct != null) me.pct = j.pct; if (j.error) me.error = j.error; if (j.done) me.done = j.done; }
  });
  p.stderr.on('data', d => { err = (err + d).slice(-4000); });
  p.on('error', e => finish(e.message));
  p.on('exit', code => finish(code ? err.trim().split('\n').pop() || `Forge’s Python stopped with code ${code}` : ''));
}
// Stop: the whole process tree (a venv's python.exe may run the real Python as its child), then finish() tidies up
function stopMerge() {
  if (merge?.p) { merge.stopped = true; if (process.platform === 'win32') spawn('taskkill', ['/pid', String(merge.p.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => merge?.p?.kill()); else merge.p.kill(); }
  return mergeState();
}
export function forgeDirProblem(dir, exists = fs.existsSync) {
  if (!localPath(dir)) return 'Type the whole path of a folder on this PC, like C:\\Forge (network folders can’t be used)';
  const d = path.win32.resolve(dir);
  if (!exists(d)) return `There is no folder ${d}`;
  if (!exists(path.join(d, 'webui.bat')) && !exists(path.join(d, 'launch.py'))) return 'That is not Forge’s folder: it has no webui.bat or launch.py';
  return '';
}
// Forge folders in the usual places: Forge Neo's standard folder and its parent, and every folder with "forge" in its name in
// one of the bases (also one level in when the folder inside has the same name, as unzipping often makes, or is called webui,
// as in Forge's one-click package). Only folders forgeDirProblem accepts count. exists, list: for tests.
const subdirs = d => { try { return fs.readdirSync(d, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name); } catch { return []; } };
export function findForgeDirs(bases, exists = fs.existsSync, list = subdirs) {
  const found = new Map(), add = d => { const r = path.win32.resolve(d); if (!found.has(r.toLowerCase()) && !forgeDirProblem(r, exists)) found.set(r.toLowerCase(), r); };
  add(STD_FORGE_DIR); add(path.win32.dirname(STD_FORGE_DIR));
  for (const b of bases) for (const n of list(b)) if (/forge/i.test(n)) {
    const d = path.win32.join(b, n); add(d);
    for (const m of list(d)) if ([n.toLowerCase(), 'webui'].includes(m.toLowerCase())) add(path.win32.join(d, m));
  }
  return [...found.values()];
}
// Forge's folder from Forge's own answer (/sdapi/v1/sd-models): the part of the first checkpoint's path before \models\.
export function forgeDirFrom(models) {
  const f = typeof models?.[0]?.filename === 'string' ? models[0].filename : '', i = f.toLowerCase().replace(/\//g, '\\').indexOf('\\models\\');
  return i > 0 && localPath(f) ? path.win32.resolve(f.slice(0, i)) : '';
}
// The folder a running Forge says it is in (/sdapi/v1/cmd-flags; with --port its answer is an error with the options in it)
export const dataDir = flags => { const m = /"data_dir":\s*("(?:[^"\\]|\\.)+")/.exec(flags); return m ? JSON.parse(m[1]) : ''; };
// A Forge that Studio did not start can run from another folder than the one Studio is set to, and what Studio installs never
// reaches it → that folder, else ''. Asked once per run: the answer can be long, also in Forge's log.
// ponytail: a Forge with its own --data-dir is not noticed
let ranFrom = { since: 0, dir: '' };
async function otherForge() {
  const i = forgeCtl.info(), real = d => { try { return fs.realpathSync.native(d); } catch { return path.win32.resolve(d); } };
  if (i.state !== 'external') return '';
  if (ranFrom.since !== i.since) try {
    const dir = dataDir(await (await fetch(new URL('/sdapi/v1/cmd-flags', FORGE), { signal: AbortSignal.timeout(3000) })).text());
    if (dir) ranFrom = { since: i.since, dir };
  } catch {}
  return ranFrom.since === i.since && !forgeDirProblem(ranFrom.dir) && !sameDir(real(ranFrom.dir), real(forgeDir())) ? path.win32.resolve(ranFrom.dir) : '';
}
// What is wrong with the folder an extension would go into ('' = nothing). Rembg goes into the Python that Studio itself uses.
async function extDirProblem(id) {
  const why = forgeDirProblem(forgeDir()); if (why) return `Set Forge’s folder first (Settings → Forge): ${why}`;
  const runs = id === 'rembg' ? '' : await otherForge(); return runs && `Forge is running from ${runs}, but Studio is set to ${forgeDir()}. Press Use this folder in Settings → Forge first`;
}
const forgeFrom = () => process.env.FORGE_DIR ? 'env' : data.settings.forgeDir ? 'setting' : foundOne() ? 'found' : 'default';
async function forgeDirInfo() {
  foundForge = findForgeDirs(FORGE_BASES); // look again: Forge may have been installed or moved since
  const dir = forgeDir(), why = forgeDirProblem(dir);
  let suggestion = await otherForge(); // asked by the server: the path never comes from the page
  if (!suggestion && await forgeUp()) try {
    const s = forgeDirFrom(await Promise.race([forge('GET', '/sdapi/v1/sd-models'), new Promise((_, no) => setTimeout(no, 3000))]));
    if (s && !forgeDirProblem(s)) suggestion = s;
  } catch {}
  if (!suggestion && why && foundForge.length) suggestion = foundForge[0]; // several found: offer the first, the user decides
  return { dir, from: forgeFrom(), ok: !why, why, hasVenv: !why && fs.existsSync(path.join(dir, 'venv', 'Scripts', 'python.exe')), suggestion };
}
// The welcome guide's save folder: the current one when the folder it sits in is on this PC, else Pictures\Forge Studio.
function saveSuggestion() {
  const f = data.settings.saveFolder, head = typeof f === 'string' ? f.split('[')[0] : '';
  try { if (localPath(head) && fs.existsSync(path.dirname(head))) return f; } catch {}
  return path.join(os.homedir(), 'Pictures', 'Forge Studio');
}

// ---------- update check: GitHub's newest release of UPDATE_REPO, once a day. Nothing about the user or the PC is sent ----------
// Is latest newer than current? A leading v is dropped and the dot-separated numbers compared ("1.10.0" is newer than "v1.2").
export function newerVersion(latest, current) {
  const n = v => String(v ?? '').trim().replace(/^v/i, '').split('.').map(x => parseInt(x, 10) || 0), a = n(latest), b = n(current);
  for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
  return false;
}
const updatesOn = () => !!UPDATE_REPO && data.settings.updates !== false;
// The version in Studio's folder: after an update it is newer than the running one (VERSION) until Studio restarts.
const installedVersion = () => { try { return /^export const VERSION = '([\w.-]+)'/m.exec(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8'))?.[1] || VERSION; } catch { return VERSION; } };
let lastTry = 0; // a failed daily check is tried again after an hour at the earliest
// api.github.com only (the host is fixed here); status 200 only, no redirect followed, 300 KB and 8 s at most.
function latestRelease() {
  return new Promise((ok, bad) => {
    const req = https.get({ host: 'api.github.com', path: `/repos/${UPDATE_REPO}/releases/latest`, headers: { 'user-agent': 'forge-studio', accept: 'application/vnd.github+json' } }, res => {
      if (res.statusCode !== 200) { res.resume(); return bad(res.statusCode === 404 ? Object.assign(new Error('No release has been published yet'), { noRelease: true }) : new Error(`GitHub answered ${res.statusCode}`)); }
      const c = []; let n = 0;
      res.on('data', x => { if ((n += x.length) > 300e3) req.destroy(new Error('GitHub’s answer was too big')); else c.push(x); });
      res.on('end', () => { try { ok(JSON.parse(Buffer.concat(c).toString('utf8'))); } catch { bad(new Error('GitHub’s answer could not be read')); } });
    });
    const t = setTimeout(() => req.destroy(new Error('GitHub did not answer within 8 seconds')), 8000);
    req.on('error', bad); req.on('close', () => clearTimeout(t));
  });
}
async function checkUpdate() {
  lastTry = Date.now();
  const j = await latestRelease(), str = (v, n) => typeof v === 'string' ? v.slice(0, n) : '', base = `https://github.com/${UPDATE_REPO}/`;
  const r = { at: new Date().toISOString(), repo: UPDATE_REPO, tag: str(j.tag_name, 100), name: str(j.name, 200), notes: str(j.body, 20000), published: str(j.published_at, 40),
    url: typeof j.html_url === 'string' && j.html_url.startsWith(base) ? j.html_url : base + 'releases' };
  console.log(`Update check: the newest release of ${UPDATE_REPO} is ${r.tag || '(no tag)'}`);
  if (incog) data.settings.updateCheck = r; // memory only: saveData() writes the settings from before incognito
  else { keep('updateCheck', r); saveData(); }
  return r;
}
// One-click update: git pull for a git copy of Studio without local changes (.gitignore keeps Studio's own files out of git status),
// the release's zip unpacked over this folder for a zip copy (zipUpdate below). git never waits for a password nobody can type; GIT_DIR & co. from outside would point every git call at another copy
const GIT_ENV = Object.fromEntries(Object.entries({ ...process.env, GIT_TERMINAL_PROMPT: '0' }).filter(([k]) => !/^GIT_(DIR|WORK_TREE|INDEX_FILE)$/i.test(k)));
const isGit = () => fs.existsSync(path.join(ROOT, '.git'));
function gitClean() {
  if (!isGit()) return false;
  const r = spawnSync('git', ['status', '--porcelain'], { cwd: ROOT, windowsHide: true, timeout: 10000, encoding: 'utf8', env: GIT_ENV });
  return !r.error && r.status === 0 && !r.stdout.trim();
}
// GET /studio/update (checks first when the stored answer is older than a day) and POST { op: 'check' } (force).
async function updateState(force) {
  const installed = installedVersion();
  if (!updatesOn()) return { current: VERSION, installed, repo: !!UPDATE_REPO, enabled: false };
  let c = data.settings.updateCheck?.repo === UPDATE_REPO ? data.settings.updateCheck : null;
  if (force || (!(Date.now() - Date.parse(c?.at) < 864e5) && Date.now() - lastTry > 36e5))
    try { c = await checkUpdate(); } catch (e) { if (force) throw e; if (!e.noRelease) console.warn('Update check failed:', e.message); } // no release yet: nothing to say
  return { current: VERSION, installed, repo: true, enabled: true, canPull: isGit() ? gitClean() : true, zip: !isGit(),
    ...(c && { latest: { tag: c.tag, name: c.name, notes: c.notes, url: c.url, published: c.published }, newer: newerVersion(c.tag, installed), checked: c.at }) };
}
// POST { op: 'pull' }: git pull --ff-only in Studio's folder (a git copy), else the newest release's zip over it (zipUpdate).
async function pullUpdate() {
  const no = msg => { throw Object.assign(new Error(msg), { code: 409 }); };
  if (!updatesOn()) no('Update checks are off');
  if (generating) no('Wait until the picture is finished, then update');
  if (!isGit()) return zipUpdate(data.settings.updateCheck?.tag);
  if (!gitClean()) no('Studio’s folder is a git copy with changes of its own: run git pull yourself, or update it from the release page');
  return new Promise(ok => {
    const p = spawn('git', ['pull', '--ff-only'], { cwd: ROOT, windowsHide: true, timeout: 120e3, env: GIT_ENV });
    let out = ''; const add = d => { out = (out + d).slice(-2000); };
    p.stdout.on('data', add); p.stderr.on('data', add);
    p.on('error', e => ok({ ok: false, output: e.message }));
    p.on('close', code => ok({ ok: code === 0, output: out.trim() }));
  });
}
// A zip copy: GitHub's zip of the release (api.github.com/repos/…/zipball/TAG, which sends on to codeload.github.com) into the temp
// folder, unpacked there by PowerShell and copied over this folder. Only the repository's files are in it, so studio-data.json, the
// unsaved pictures, backups and backgrounds are untouched. Files that the new version no longer has stay (harmless). 300 MB at most.
const GH_HOST = /^([\w-]+\.)*github(usercontent)?\.com$/i;
function download(url, file, hops = 0) {
  return new Promise((ok, bad) => {
    const u = new URL(url); if (u.protocol !== 'https:' || !GH_HOST.test(u.hostname)) return bad(new Error('The download is not from GitHub: ' + u.hostname));
    const req = https.get(u, { headers: { 'user-agent': 'forge-studio', accept: '*/*' } }, res => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && hops < 4) { res.resume(); return ok(download(new URL(res.headers.location, u).href, file, hops + 1)); }
      if (res.statusCode !== 200) { res.resume(); return bad(new Error(`GitHub answered ${res.statusCode}`)); }
      let n = 0; res.on('data', x => { if ((n += x.length) > 300 * 2 ** 20) req.destroy(new Error('The download is too big')); });
      pipeline(res, fs.createWriteStream(file), e => e ? bad(e) : ok(n));
    });
    req.setTimeout(120e3, () => req.destroy(new Error('GitHub did not answer in time'))); req.on('error', bad);
  });
}
const UNZIP_PS = [
  "$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'",
  '$a = [Console]::In.ReadToEnd() | ConvertFrom-Json',
  'if (Test-Path -LiteralPath $a.dir) { Remove-Item -LiteralPath $a.dir -Recurse -Force }',
  'Expand-Archive -LiteralPath $a.zip -DestinationPath $a.dir -Force',
  '$top = Get-ChildItem -LiteralPath $a.dir -Directory | Select-Object -First 1',
  "if (-not $top) { throw 'The zip holds no folder' }",
  "if (-not (Test-Path -LiteralPath (Join-Path $top.FullName 'server.mjs'))) { throw 'The zip is not a Forge Studio release' }",
  "Copy-Item -Path (Join-Path $top.FullName '*') -Destination $a.root -Recurse -Force",
  'Remove-Item -LiteralPath $a.dir -Recurse -Force; Remove-Item -LiteralPath $a.zip -Force',
].join('\n');
let zipping = false;
async function zipUpdate(tag) {
  const no = msg => { throw Object.assign(new Error(msg), { code: 409 }); };
  if (!/^[\w.-]+$/.test(tag || '')) no('Check for updates first');
  if (zipping) no('The update is running already');
  zipping = true;
  const zip = path.join(os.tmpdir(), 'forge-studio-update.zip'), dir = path.join(os.tmpdir(), 'forge-studio-update');
  try {
    await download(`https://api.github.com/repos/${UPDATE_REPO}/zipball/${tag}`, zip);
    const err = await new Promise(ok => {
      const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
      const p = spawn(ps, ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(UNZIP_PS, 'utf16le').toString('base64')], { stdio: ['pipe', 'ignore', 'pipe'], windowsHide: true, timeout: 300e3 });
      let e = ''; p.stderr.on('data', d => { e = (e + d).slice(-4000); });
      p.on('error', x => ok(x.message)); p.on('close', code => ok(code === 0 ? '' : e.trim() || 'PowerShell could not unpack the zip'));
      p.stdin.on('error', () => {}); p.stdin.end(psJson({ zip, dir, root: ROOT }));
    });
    if (err) { console.error('Update:', err); return { ok: false, output: err.split(/\r?\n/).find(x => /\S/.test(x)) || err }; }
    console.log(`Updated to ${tag} from the release zip`);
    return { ok: true, output: 'Updated to ' + tag };
  } catch (e) { console.error('Update:', e.message); return { ok: false, output: e.message }; }
  finally { zipping = false; fs.rmSync(zip, { force: true }); fs.rmSync(dir, { recursive: true, force: true }); }
}

// ---------- Forge updates: git fetch in Forge's folder (a git copy only), once a day when the page asks; pull --ff-only on a click.
// fetch, rev-parse, rev-list, log and pull --ff-only; Forge's own changes are set aside (git stash) for the pull and put back after.
// A change that is only Windows line endings (a file opened and saved by some program) is dropped first: it carries nothing, and
// would clash with every update of that file. Never reset or clean ----------
// git in dir: { code (null = stopped at timeout, -1 = could not run), out, err, missing: git is not installed }
const gitIn = (dir, args, timeout = 30e3) => new Promise(ok => {
  const p = spawn('git', ['-c', 'core.longpaths=true', ...args], { cwd: dir, windowsHide: true, timeout, env: GIT_ENV });
  let out = '', err = ''; p.stdout.on('data', d => { out = (out + d).slice(-20000); }); p.stderr.on('data', d => { err = (err + d).slice(-4000); });
  p.on('error', e => ok({ code: -1, out: '', err: e.message, missing: e.code === 'ENOENT' }));
  p.on('close', (code, sig) => ok({ code, out: out.trim(), err: err.trim() || (sig ? 'git took too long and was stopped' : '') }));
});
// A folder of another Windows user: the one git names (forward slashes, as git prints it), else dir. The user allows it once
// (git config --global --add safe.directory); Studio never does that itself.
export const ownerDir = (text, dir = '') => /dubious ownership in repository at '([^'\r\n]+)'/i.exec(text)?.[1] || dir.replace(/\\/g, '/');
// git's answer in plain words for the page.
export function gitWords(text) {
  const s = String(text ?? ''), files = (s.match(/^\t.+$/gm) || []).map(f => f.trim()).slice(0, 5).join(', ');
  if (/dubious ownership/i.test(s)) return `Forge’s folder belongs to another Windows user. Run this once in a command window, then try again: git config --global --add safe.directory "${ownerDir(s)}"`;
  if (/local changes to the following files would be overwritten/i.test(s)) return `Forge has changes of its own that block the update: ${files}`;
  if (/untracked working tree files would be (overwritten|removed)/i.test(s)) return `Forge has files of its own that block the update: ${files}`;
  if (/not possible to fast-forward|have diverged|divergent/i.test(s)) return 'Forge’s copy has commits of its own, so it can’t be updated by itself';
  if (/could not resolve host|unable to access|could not read from remote|timed out/i.test(s)) return 'Could not reach GitHub. Check the internet connection and try again';
  if (/not a git repository/i.test(s)) return 'Forge is not a git copy: update it the way you installed it';
  const lines = s.split(/\r?\n/).map(x => x.trim()).filter(Boolean);
  return lines.find(x => /^(fatal|error):/.test(x)) || lines[0] || 'git did not work';
}
// forgePulling: the folder being updated ('' = none); Forge's start / stop stay on it meanwhile (forgeCtl below).
let forgeTry = 0, forgeChecking = null, forgePulling = ''; // a failed daily check: again after an hour; one check / pull at a time
// Is dir the top of a git copy (not a folder inside one)? null = yes, else { noGit | owner, dir } and why in plain words.
async function gitTop(dir) {
  const top = fs.existsSync(dir) ? await gitIn(dir, ['rev-parse', '--show-toplevel']) : {};
  if (top.missing) return { noGit: true, why: 'Git is not installed, so Studio can’t update Forge' };
  if (/dubious ownership/i.test(top.err)) return { owner: true, dir: ownerDir(top.err, dir), why: gitWords(top.err) };
  return top.code === 0 && sameDir(top.out, dir) ? null : { why: 'Forge is not a git copy: update it the way you installed it' };
}
async function checkForge(dir, fetch = true) {
  forgeTry = Date.now();
  const g = (...a) => gitIn(dir, a), r = { at: new Date().toISOString(), dir, branch: (await g('rev-parse', '--abbrev-ref', 'HEAD')).out, upstream: '', behind: 0, log: '' };
  if ((await g('rev-parse', '--abbrev-ref', '@{u}')).code === 0) { // no upstream (a local branch): nothing to compare with
    if (fetch) { const f = await gitIn(dir, ['fetch', '--quiet'], 120e3); if (f.code !== 0) throw new Error(gitWords(f.err)); }
    r.upstream = (await g('rev-parse', '@{u}')).out;
    r.behind = parseInt((await g('rev-list', '--count', 'HEAD..@{u}')).out, 10) || 0;
    r.log = (await g('log', '--format=%h%x09%s', '-n', '30', 'HEAD..@{u}')).out;
  }
  console.log(`Forge update check: ${r.behind} new commit(s) on ${r.branch}`);
  if (incog) data.settings.forgeUpdateCheck = r; // as updateCheck: memory only in incognito
  else { keep('forgeUpdateCheck', r); saveData(); }
  return r;
}
// GET /studio/forge-update (checks first when the stored answer is older than a day or for another folder) and POST { op: 'check' } (force).
async function forgeUpdateState(force) {
  if (!updatesOn()) return { enabled: false };
  const dir = forgeDir(), t = await gitTop(dir);
  if (t) return { enabled: true, git: false, ...t };
  let c = data.settings.forgeUpdateCheck; if (typeof c?.dir !== 'string' || !sameDir(c.dir, dir)) c = null;
  if (!forgePulling && (force || (!(Date.now() - Date.parse(c?.at) < 864e5) && Date.now() - forgeTry > 36e5)))
    try { c = await (forgeChecking ||= checkForge(dir).finally(() => { forgeChecking = null; })); } catch (e) { if (force) throw e; console.warn('Forge update check failed:', e.message); }
  if (c?.behind && !force && !forgePulling) { const n = await gitIn(dir, ['rev-list', '--count', 'HEAD..@{u}']); if (n.code === 0) c = { ...c, behind: parseInt(n.out, 10) || 0 }; } // Forge may have been updated outside Studio since that check
  return { enabled: true, git: true, ...(c && { branch: c.branch, upstream: !!c.upstream, hash: c.upstream, behind: c.behind, log: c.log, checked: c.at }) };
}
// POST { op: 'pull' }: a Forge that Studio started is stopped, updated and started again (also when the pull fails).
async function pullForge() {
  const no = msg => { throw Object.assign(new Error(msg), { code: 409 }); };
  if (!updatesOn()) no('Update checks are off');
  if (making()) no('Wait until the picture is finished, then update');
  if (train.busy()) no('A LoRA is being trained: update Forge when it is done, or stop the training in the Train tab first');
  if (forgePulling) no('Forge is being updated already');
  const dir = forgeDir(); forgePulling = dir; // before any await: one pull, one folder (checked, pulled, stopped and started)
  try {
    const t = await gitTop(dir); if (t) no(t.why); // also a folder inside another git copy
    if (forgeCtl.busy()) no('Forge is starting or stopping, try again in a moment');
    const ours = forgeCtl.managed();
    if (!ours && (forgeCtl.info().state === 'external' || await forgeUp())) no('Close Forge first, then update');
    await forgeChecking?.catch(() => {}); // a check's fetch would hold git's lock
    const again = () => forgeCtl.start().catch(e => console.error('Could not start Forge:', e.message));
    if (ours) {
      await forgeCtl.stop();
      if (forgeCtl.managed() || await forgeUp()) { await again(); no('Forge did not close, so it was not updated. Try again in a moment'); }
    }
    const g = (...a) => gitIn(dir, a);
    const eol = (await g('diff', '--name-only')).out.split('\n').filter(Boolean), real = (await g('diff', '--name-only', '--ignore-cr-at-eol', '--ignore-space-at-eol')).out.split('\n');
    const only = eol.filter(f => !real.includes(f)); if (only.length) await g('checkout', '--', ...only); // line endings only: dropped
    const own = (await g('status', '--porcelain', '--untracked-files=no')).out; // the user's own changes to Forge's files, if any
    const stashed = !!own && (await g('stash', 'push', '--quiet', '-m', 'Forge Studio: your own changes, set aside for the update')).code === 0;
    const r = await gitIn(dir, ['pull', '--ff-only'], 600e3);
    let kept = ''; // changes of the user's that did not fit the new version: left in git stash, named for the user
    if (stashed && (await g('stash', 'pop', '--quiet')).code !== 0) {
      const clash = (await g('diff', '--name-only', '--diff-filter=U')).out.split('\n').filter(Boolean);
      await g('checkout', 'HEAD', '--', ...(clash.length ? clash : ['.'])); await g('reset', '--quiet'); // the new version's files; the stash stays
      kept = clash.slice(0, 5).join(', ') || 'some files';
    }
    if (ours) await again();
    if (r.code !== 0) no(gitWords(r.err || r.out));
    await checkForge(dir, false).catch(() => {}); // behind is 0 now
    return { ok: true, restarted: ours, kept };
  } finally { forgePulling = ''; }
}

// ---------- Forge started by Studio (forge-proc.mjs) and "Studio was closed" ----------
// Settings (read with fallbacks: existing users never got them): forgeAutoStart (true), forgeWebui (false: Forge's API only),
// forgeArgs (extra options, SERVER_ONLY), onClose ('stop' | 'keep'), openAs ('tab' | 'app').
const forgeCtl = makeForge({ root: ROOT, dir: () => forgePulling || forgeDir(), url: FORGE, opts: () => ({ extra: data.settings.forgeArgs || '', page: !!data.settings.forgeWebui }) });
const pages = pageBook(); let quitting = false; // the open pages: POST /studio/page and GET /studio/alive
const BUSY = { error: 'A picture is being made (maybe in another tab). Wait until it is finished, or confirm to stop it.', busy: true };
// Quit and Restart: what is under way, for the page's question (app.js askFirst). A training is a child of Studio: closing Studio ends it.
const busyNow = () => making() ? BUSY : forgePulling ? { ...BUSY, error: 'Forge is being updated. Wait until it is finished, or confirm to stop it.' }
  : { ...BUSY, training: true, error: 'A LoRA is being trained. Closing Studio stops it, and nothing is added to Forge.' };
function watchPages() { // HIDDEN only: no page open for a while → Studio was closed
  const r = pages.due(making() || !!forgePulling || train.working() || comfy.busy());
  if (r.due && data.settings.onClose !== 'keep') quit(r.until === null ? 'its page went away without closing (the browser crashed or was ended)' : 'its page was closed', 0, r.until || 0);
}
// ---------- the saved queue: the page runs the queue; the waiting jobs are kept here, so a reload or a restart finds them ----------
// queue\<id>.json per job (written once) and queue\index.json = { token, page, startAt, order: [ids], done: { id: rounds started } }.
// token: the tab that owns the jobs (kept in its sessionStorage, so a reload is the same tab); page: its PAGE_ID now. A job put while
// incognito is on (or queued in incognito: body.priv) lives in qMem only, never on disk, and goes when incognito ends or Studio closes.
const QDIR = path.join(ROOT, 'queue'), QINDEX = path.join(QDIR, 'index.json');
let qIdx = { token: '', page: '', startAt: 0, order: [], done: {} }, qUpAt = 0;
const qMem = new Map();
// May the tab with this token use the kept jobs? Yes when none wait, or when it owns them (a reload keeps the token). take: the GET
// that hands the jobs over, which may also move them to a new tab when the owner's page is gone (alive(page): that page is open) or
// nobody owns them (a Studio restart keeps the owner). A POST never takes them: a tab that never got the jobs must not reorder or drop
// them. Two tabs never run the same jobs.
export const queueFor = (q, token, alive, take = false) => !q.order.length || q.token === token || (take && (!q.token || !alive(q.page)));
// The owner's page counts as open for Q_GRACE after Studio starts (qLoad keeps its id): a tab left open over a restart has that long
// to say hello again before another tab may take its jobs (it may be running one of them right now).
export const Q_GRACE = 30e3;
export const ownerOpen = (q, id, seen, now, upAt) => seen || (!!id && id === q.page && now - upAt < Q_GRACE);
const qFile = id => path.join(QDIR, id + '.json');
function qSave() {
  if (!qIdx.order.length && !fs.existsSync(QDIR)) return; // nothing ever kept: no folder
  const out = { ...qIdx, order: qIdx.order.filter(id => !qMem.has(id)), done: Object.fromEntries(Object.entries(qIdx.done).filter(([id]) => !qMem.has(+id))) };
  try { fs.mkdirSync(QDIR, { recursive: true }); fs.writeFileSync(QINDEX + '.tmp', JSON.stringify(out)); fs.renameSync(QINDEX + '.tmp', QINDEX); }
  catch (e) { console.error('Could not write the queue:', e.message); }
}
function qDrop(ids) {
  for (const id of ids) { if (!qMem.delete(id)) rm(qFile(id)); delete qIdx.done[id]; }
  qIdx.order = qIdx.order.filter(id => !ids.includes(id));
}
function qLoad() { // at start: the index, and nothing in the folder that it does not name
  qUpAt = Date.now();
  try {
    const j = JSON.parse(fs.readFileSync(QINDEX, 'utf8'));
    if (Array.isArray(j?.order)) qIdx = { token: String(j.token || ''), page: String(j.page || ''), startAt: +j.startAt || 0, order: j.order.filter(Number.isSafeInteger),
      done: j.done && typeof j.done === 'object' && !Array.isArray(j.done) ? j.done : {} };
  } catch {}
  let names = []; try { names = fs.readdirSync(QDIR); } catch { return; }
  const keepNames = new Set(['index.json', ...qIdx.order.map(id => id + '.json')]);
  for (const n of names) if (!keepNames.has(n)) rm(path.join(QDIR, n));
}
// GET ?token=&page= → { ids, startAt } for the tab that may take them (it becomes the owner), else { ids: [], held: true } (plus wait: ms
// when only the owner's grace after a restart holds them: ask again then). Then
// GET ?token=&page=&id= → { job } (or { lost: true }), one at a time: 30 jobs with start images are hundreds of MB, too big for one answer.
// POST { token, page, op, … }, the owner only: put { job } · order { ids } (the jobs kept, in order; any other goes) · drop { ids } ·
// round { id, done } · clear · at { startAt }.
function queueRoute(req, url, body) {
  const seen = pages.open, alive = id => ownerOpen(qIdx, id, seen(id), Date.now(), qUpAt);
  const b = req.method === 'POST' ? JSON.parse(body || '{}') : { token: url.searchParams.get('token'), page: url.searchParams.get('page') };
  const token = String(b.token || ''), page = String(b.page || ''), one = req.method !== 'POST' && url.searchParams.has('id');
  if (!/^[\w-]{8,64}$/.test(token) || !/^[\w-]{8,64}$/.test(page)) throw Object.assign(new Error('bad page'), { code: 400 });
  if (!queueFor(qIdx, token, alive, req.method !== 'POST' && !one)) return req.method === 'POST' || one ? { held: true }
    : { ids: [], held: true, ...(queueFor(qIdx, token, seen, true) && { wait: Math.max(1000, qUpAt + Q_GRACE - Date.now()) }) };
  Object.assign(qIdx, { token, page });
  if (one) {
    const id = Number(url.searchParams.get('id'));
    if (!qIdx.order.includes(id)) return { lost: true };
    let j = qMem.get(id); if (!j) try { j = JSON.parse(fs.readFileSync(qFile(id), 'utf8')); } catch {}
    const from = j?.body?.from?.file; // a picture in unsaved\ is gone after a restart
    if (!j || typeof j !== 'object' || (from && !(localPath(from) && fs.existsSync(from)))) { qDrop([id]); qSave(); return { lost: true }; }
    return { job: { ...j, done: qIdx.done[id] ?? j.done ?? 0 } };
  }
  if (req.method !== 'POST') { qSave(); return { ids: [...qIdx.order], startAt: qIdx.startAt }; }
  const ids = v => (Array.isArray(v) ? v : []).filter(Number.isSafeInteger);
  if (b.op === 'put') {
    const j = b.job;
    if (!j || typeof j !== 'object' || !Number.isSafeInteger(j.id) || j.id < 1) throw Object.assign(new Error('bad job'), { code: 400 });
    if (!qIdx.order.includes(j.id)) {
      if (incog || j.body?.priv === true) qMem.set(j.id, j); // the server's own incognito state decides, and the page's flag only adds to it
      else { fs.mkdirSync(QDIR, { recursive: true }); fs.writeFileSync(qFile(j.id), JSON.stringify(j)); }
      qIdx.order.push(j.id);
    }
  } else if (b.op === 'order') { const want = ids(b.ids).filter(id => qIdx.order.includes(id)); qDrop(qIdx.order.filter(id => !want.includes(id))); qIdx.order = want; }
  else if (b.op === 'drop') qDrop(ids(b.ids));
  else if (b.op === 'round') { if (qIdx.order.includes(b.id) && Number.isSafeInteger(b.done)) qIdx.done[b.id] = b.done; }
  else if (b.op === 'clear') qDrop([...qIdx.order]);
  else if (b.op === 'at') qIdx.startAt = Number.isSafeInteger(b.startAt) && b.startAt > 0 ? b.startAt : 0;
  else throw Object.assign(new Error('Unknown action'), { code: 400 });
  qSave(); return { ok: true };
}
// End Studio: a Forge it started goes too (it would anyway: Windows ends a non-detached child with its parent).
async function quit(why, code = 0, until) { // until: see clearUnsaved
  if (quitting) return; quitting = true;
  console.log(`Studio is closing: ${why}`);
  try { if (forgeCtl.managed()) await forgeCtl.stop(); } catch (e) { console.error('Could not stop Forge:', e.message); }
  try { await comfy.stop(); } catch (e) { console.error('Could not stop the video engine:', e.message); }
  if (film) await stopFilm(film.id);
  endFf(); for (let i = 0; ffRuns.size && i < 40; i++) await new Promise(ok => setTimeout(ok, 50));
  tidyUp(until); pics.flush(); // the last tags of picture search
  if (code === 75 && BG) { server.close(); startBackground({ STUDIO_RESTARTED: '1' }); process.exit(0); } // no .bat to start it again: a new background copy
  process.exit(code);
}
const SHORTCUT_PS = path.join(ROOT, 'tools', 'make-shortcut.ps1');
function makeShortcut() { // tools\make-shortcut.ps1: "Forge Studio" on the desktop; answers the shortcut's path
  const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const r = spawnSync(ps, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', SHORTCUT_PS], { encoding: 'utf8', windowsHide: true, timeout: 30e3 });
  if (r.error || r.status !== 0) throw new Error('Could not make the shortcut: ' + (r.error?.message || r.stderr.trim().split(/\r?\n/)[0]));
  return r.stdout.trim();
}

// ---------- HTTP ----------
// A path from the page: only a local one that is a file Studio itself made (string compare, before any file call).
// ponytail: scans the whole history per request; a Set of paths if galleries grow past ~20,000 pictures (Import makes that easier).
const known = f => localPath(f) && data.history.some(h => h.file === f || h.poster === f || h.exports?.some(x => x.file === f));
// time: the entry's own time as the page saw it. A file name can be reused after a delete, so a stale tab must not act on the new picture.
const entryOf = (f, time) => localPath(f) && typeof time === 'string' ? data.history.find(x => x.file === f && x.time === time) : undefined;
// The page's jobs, by the key it gives each (app.js askFor). The browser can cut a running request off while the page stays ("Failed to
// fetch", see pageBook): Studio goes on with it, and the page asks again with the same key, so it gets that answer, not a second picture.
const asked = new Map();
function sameJob(req, fn) {
  const key = req.headers['x-job']; if (!/^[\w-]{8,64}$/.test(key || '')) return fn();
  let p = asked.get(key);
  if (p) req.resume(); // the same body again
  else { asked.set(key, p = fn()); p.then(() => setTimeout(() => asked.delete(key), 60e3).unref(), () => asked.delete(key)); }
  return p;
}
function send(res, code, body, type = 'application/json') {
  if (res.headersSent) return res.destroy(); // an error after the answer started: just cut it off
  res.writeHead(code, { 'content-type': type, ...(type === 'application/json' && { 'cache-control': 'no-store' }) }); // no prompts in the browser's cache
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
}
// Stream a file or Forge's answer; a read error or a closed tab ends that one answer, never the server.
const stream = (from, res) => pipeline(from, res, e => { if (e && e.code !== 'ERR_STREAM_PREMATURE_CLOSE') console.error('Streaming stopped:', e.message); });
// A file whole, or the part a player asks for (seeking, looping) with a 206: without this a video can't be rewound or skipped ahead
const sendRange = (req, res, f, head) => {
  const size = fs.statSync(f).size, r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  head = { ...head, 'accept-ranges': 'bytes' };
  if (r && (r[1] || r[2])) {
    const start = r[1] ? +r[1] : Math.max(0, size - +r[2]), end = r[1] && r[2] ? Math.min(+r[2], size - 1) : size - 1;
    if (start > end) { res.writeHead(416, { 'content-range': `bytes */${size}` }); return res.end(); }
    res.writeHead(206, { ...head, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1 });
    return stream(fs.createReadStream(f, { start, end }), res);
  }
  res.writeHead(200, { ...head, 'content-length': size });
  return stream(fs.createReadStream(f), res);
};
// No size limit: img2img / inpaint bodies carry the start image and mask as base64 (easily 20-40 MB).
const readBody = req => new Promise((ok, bad) => {
  const c = []; req.on('data', x => c.push(x)); req.on('end', () => ok(Buffer.concat(c))); req.on('error', bad);
});
// What the page may write, one revision each. modelTags: { "lora/x.safetensors": "anima" | "skip" }, your own model types;
// folders: { presets: [names], prompts: [names] } (an item's folder is its own "folder" field).
const KEYS = ['settings', 'presets', 'prompts', 'typeExtras', 'poses', 'modelTags', 'folders', 'characters', 'loraPrefs', 'ckptSettings', 'catalog', 'manga'];
const SERVER_ONLY = ['civitaiKey', 'discordWebhook', 'forgeOutdirs', 'exportFolder', 'datasetFolder', 'forgeDir', 'updateCheck', 'forgeArgs', 'forgeUpdateCheck', 'trainerDir', 'comfyDir']; // settings the page never sets (the key is set below; the folders by
// guardForgeDirs; exportFolder by bulk; datasetFolder by the LoRA dataset (picindex.mjs); forgeDir by POST /studio/forge-dir; updateCheck / forgeUpdateCheck by the update checks; forgeArgs by POST /studio/forge;
// trainerDir by POST /studio/train/dir; comfyDir by POST /studio/comfy/dir)
// Explorer on a folder or file (an argument made here, never text from the page).
const explorer = arg => spawn('explorer.exe', [arg], { windowsVerbatimArguments: true, detached: true, stdio: 'ignore' }).unref();
const FORGE_FOLDERS = { forge: '.', ckpt: 'models/Stable-diffusion', lora: 'models/Lora', vae: 'models/VAE', te: 'models/text_encoder', controlnet: 'models/ControlNet', esrgan: 'models/ESRGAN' };
const SAMPLE = { date: new Date(), seed: '1', preset: 'p', model: 'm' }; // to check a save folder with its [tokens] filled in

// Train a LoRA (train.mjs): OneTrainer, found on this PC, never installed by Studio. While it trains, renaming is set, as for a merge:
// no picture, upscale, merge or rename starts (the graphics card and the base checkpoint are the trainer's).
const train = trainSetup({ root: ROOT, forgeDir, settings: () => data.settings, keepDir: dir => { keep('trainerDir', dir || undefined); saveData(); },
  models: () => scanModels(path.join(forgeDir(), 'models'), path.join(ROOT, 'model-cache.json'), extraModelDirs()), incognito: () => !!incog,
  busy: () => !!(making() || renaming || forgePulling || forgeCtl.busy() || civitai.busy()), hold: on => { renaming = on; }, forge, forgeUp, forgeCtl, recycle: toRecycleBin, moved: () => civitai.forget(), explorer, gpu: gpuCard, ollama });
export const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    // DNS rebinding: a website whose name points at 127.0.0.1 would send its own Host. Only Studio's own address is answered.
    const host = String(req.headers.host || '').toLowerCase();
    if (host !== `127.0.0.1:${PORT}` && host !== `localhost:${PORT}`) return send(res, 403, { error: 'bad host' });
    // Only this page may call the write endpoints (stops other websites from poking the local server).
    if (req.method !== 'GET' && req.headers.origin && req.headers.origin !== `http://127.0.0.1:${PORT}` && req.headers.origin !== `http://localhost:${PORT}`)
      return send(res, 403, { error: 'bad origin' });
    // ...and no other website may make the browser fetch Studio's data or files (an <img> on another site, say).
    const site = req.headers['sec-fetch-site'];
    if (site && site !== 'same-origin' && site !== 'none' && /^\/(studio|sdapi|controlnet|adetailer|tagger)\//.test(url.pathname)) return send(res, 403, { error: 'cross-site request' });

    if (/^\/(sdapi|controlnet|adetailer|tagger)\//.test(url.pathname)) { // plain pass-through to Forge (and its ControlNet / ADetailer / WD14 Tagger routes)
      // while a video engine job runs, the page's progress poll and Stop / Skip are about that job
      if (comfy.making() && (url.pathname === '/sdapi/v1/progress' || (req.method === 'POST' && /^\/sdapi\/v1\/(interrupt|skip)$/.test(url.pathname)))) return send(res, 200, comfy.forgeAnswer(url.pathname));
      // Saving Forge's settings while a Studio job runs would also save that job's temporary overrides (its video folder).
      if (generating && url.pathname === '/sdapi/v1/options' && req.method === 'POST') return send(res, 409, { error: 'Wait until the generation has finished, then save again' });
      const body = await readBody(req);
      const fr = http.request(new URL(url.pathname + url.search, FORGE), { method: req.method, headers: { 'content-type': 'application/json' } }, f => {
        res.writeHead(f.statusCode, { 'content-type': f.headers['content-type'] || 'application/json', 'cache-control': 'no-store' }); stream(f, res); // progress holds the preview picture
      });
      fr.on('error', e => send(res, 502, { error: `Can't reach Forge at ${FORGE.origin}: ${e.message}` })); // mid-answer: send() cuts it off
      return fr.end(body.length ? body : undefined);
    }

    if (url.pathname === '/studio/forge' && req.method === 'GET') // the page asks every few seconds
      return send(res, 200, { up: await forgeUp(), boot: BOOT, ...forgeCtl.info(), extra: data.settings.forgeArgs || '', hidden: HIDDEN, restartable: LAUNCHER || BG, url: FORGE.origin, pages: pages.count(), scan: lastScan });
    if (url.pathname === '/studio/gpu' && req.method === 'GET') { // the header's graphics card meter: { gpu } (null: no answer just now), or { none: true } for good
      const gpu = await gpuInfo();
      return send(res, 200, gpuState.none ? { none: true } : { gpu });
    }
    if (url.pathname === '/studio/forge' && req.method === 'POST') { // { op: start | stop | restart | args | reveal-log, value }
      const { op, value, force } = JSON.parse(await readBody(req));
      if (['stop', 'restart'].includes(op) && !forgeCtl.managed()) return send(res, 409, { error: 'Studio did not start this Forge, so it will not stop it' });
      if (['stop', 'restart'].includes(op) && making() && force !== true) return send(res, 409, BUSY); // maybe another tab's picture: the page asks, then sends force
      if (['start', 'restart', 'reset-settings'].includes(op) && forgePulling) return send(res, 409, { error: 'Forge is being updated: it starts again by itself' });
      if (['start', 'restart', 'reset-settings'].includes(op) && train.busy()) return send(res, 409, { error: 'A LoRA is being trained and needs the graphics card to itself: start Forge when it is done (a Forge that Studio stopped for it starts again by itself)' });
      if (op === 'start') await forgeCtl.start();
      else if (op === 'stop') await forgeCtl.stop();
      else if (op === 'restart') await forgeCtl.restart();
      else if (op === 'reset-settings') { await forgeCtl.resetSettings(); await forgeCtl.start(); } // Forge's "updating from an older version" stop
      else if (op === 'args') { // checked here; it goes into an environment variable for Forge's own argument reader, never a command text
        const why = extraProblem(value); if (why) return send(res, 400, { error: why });
        keep('forgeArgs', value.trim() || undefined); saveData();
      } else if (op === 'reveal-log') { // Explorer on Studio's own log file (a fixed path)
        const f = forgeCtl.logFile;
        if (fs.existsSync(path.dirname(f))) explorer(fs.existsSync(f) ? `/select,"${f}"` : `"${path.dirname(f)}"`);
      } else return send(res, 400, { error: 'Unknown action' });
      return send(res, 200, { up: await forgeUp(), ...forgeCtl.info(), extra: data.settings.forgeArgs || '' });
    }
    if (url.pathname === '/studio/forge/log' && req.method === 'GET') // ?lines=200: the tail of logs\forge.log, cleaned
      return send(res, 200, { log: forgeCtl.log(Math.min(1000, Math.max(1, parseInt(url.searchParams.get('lines'), 10) || 200))) });
    if (url.pathname === '/studio/page' && req.method === 'POST') { // { id, state: hello | ping | sleep | bye, ago (pageBook) }
      const { id, state, ago } = JSON.parse(await readBody(req));
      if (typeof id !== 'string' || !/^[\w-]{8,64}$/.test(id) || !['hello', 'ping', 'sleep', 'bye'].includes(state)) return send(res, 400, { error: 'bad page' });
      pages.say(id, state, ago); return send(res, 200, { ok: true });
    }
    if (url.pathname === '/studio/alive' && req.method === 'GET') { // a page's open line (EventSource): while it is open, so is the page
      const id = url.searchParams.get('id');
      if (typeof id !== 'string' || !/^[\w-]{8,64}$/.test(id) || pages.full(id)) return send(res, 400, { error: 'bad page' });
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }); res.write(':\n\n');
      req.on('close', pages.line(id, req)); return;
    }
    if (url.pathname === '/studio/restart' && req.method === 'POST') { // Settings → About: the .bat that started Studio starts it again (exit code 75)
      if (!LAUNCHER && !BG) return send(res, 409, { error: 'Studio was not started with “Start Forge Studio.bat” or its desktop shortcut, so it can’t start itself again. Close it and start it again.' });
      const b = await readBody(req);
      if ((making() || forgePulling || train.busy()) && (b.length ? JSON.parse(b) : {}).force !== true) return send(res, 409, busyNow());
      send(res, 200, { ok: true });
      setTimeout(() => quit('restarting', 75), 200); // the answer goes out first
      return;
    }
    if (url.pathname === '/studio/quit' && req.method === 'POST') {
      const b = await readBody(req);
      if ((making() || forgePulling || train.busy()) && (b.length ? JSON.parse(b) : {}).force !== true) return send(res, 409, busyNow());
      send(res, 200, { ok: true }); return void setTimeout(() => quit('Quit was pressed'), 100);
    }
    if (url.pathname === '/studio/shortcut' && req.method === 'POST') return send(res, 200, { path: makeShortcut() });
    if (url.pathname === '/studio/data' && req.method === 'GET') { // ?head=1: without the gallery (a tab coming back to the front)
      if (url.searchParams.get('head') !== '1') forgetMissing();
      const d = forPage(); if (url.searchParams.get('head') === '1') delete d.history;
      return send(res, 200, d);
    }
    if (url.pathname === '/studio/forget-missing' && req.method === 'POST') return send(res, 200, { gone: forgetMissing() });
    if (url.pathname === '/studio/import' && req.method === 'POST') return send(res, 200, await importFolder(JSON.parse(await readBody(req))));
    if (url.pathname === '/studio/data' && req.method === 'PUT') { // settings / presets / prompts (history stays server-owned)
      // { presets: [...], rev: { presets: 3 } }: only the collections sent, and only if this tab saw their latest revision.
      const b = JSON.parse(await readBody(req)), sent = KEYS.filter(k => b[k] !== undefined);
      // a tab from before a restart (boot) may hold incognito-time settings with a revision that matches by chance
      if ((b.boot && b.boot !== BOOT) || sent.some(k => (b.rev?.[k] || 0) !== (data.rev[k] || 0))) return send(res, 409, { error: 'Changed in another tab', data: forPage() });
      if (b.settings !== undefined && !saveFolderOk(b.settings?.saveFolder))
        return send(res, 400, { error: 'The save folder must be on a drive of this PC, like D:\\Pictures\\Forge Studio' });
      for (const k of sent) {
        if (k === 'settings') {
          const s = dropFlags(b.settings);
          for (const x of SERVER_ONLY) { delete s[x]; if (data.settings[x] !== undefined) s[x] = data.settings[x]; }
          const bg = data.settings.background; // checked; its picture's name stays the server's
          if (s.background !== undefined || bg) s.background = cleanBackground(s.background ?? bg, bg?.file);
          const moved = scanBase(s.saveFolder) !== scanBase(data.settings.saveFolder);
          data.settings = s;
          if (moved) scanSaveFolder(); // a new save folder: its pictures join the gallery (the page hears of it from /studio/forge)
        } else data[k] = k === 'catalog' ? (Array.isArray(b[k]) ? b[k].slice(0, 500) : []) : b[k]; // the style catalog: a list, 500 at most
        data.rev[k] = (data.rev[k] || 0) + 1;
      }
      saveData(); return send(res, 200, { ok: true, rev: data.rev });
    }
    if (url.pathname === '/studio/incognito' && req.method === 'POST') { // { on: true | false } or { purge: true }
      const b = JSON.parse(await readBody(req));
      if (b.purge) { // the unsaved incognito pictures, now (hand-saved ones keep their file)
        const gone = data.history.filter(h => h.incog && h.saved === false);
        data.history = data.history.filter(h => !gone.includes(h)); gone.forEach(dropFiles);
        return send(res, 200, { ok: true, removed: gone.length });
      }
      if (!!b.on !== !!incog) { // switching on twice must not take the incognito settings as the ones to go back to
        if (b.on) { incog = { settings: structuredClone(data.settings) }; data.settings.autoSave = false; }
        else { data.settings = incog.settings; incog = null; if (qMem.size) { qDrop([...qMem.keys()]); qSave(); } } // jobs queued in incognito go with it
        data.rev.settings = (data.rev.settings || 0) + 1; // other tabs take the settings again
      }
      return send(res, 200, forPage());
    }
    if (url.pathname === '/studio/forge-dir' && req.method === 'GET') return send(res, 200, await forgeDirInfo());
    if (url.pathname === '/studio/forge-dir' && req.method === 'POST') { // { dir }: checked, then kept (in incognito too: no personal content)
      if (process.env.FORGE_DIR) return send(res, 409, { error: 'The Forge folder is set by the launcher (FORGE_DIR), so it can’t be changed here' });
      if (forgePulling) return send(res, 409, { error: 'Forge is being updated: wait until it is finished' });
      const { dir } = JSON.parse(await readBody(req)), why = forgeDirProblem(dir);
      if (why) return send(res, 400, { error: why });
      keep('forgeDir', path.win32.resolve(dir)); saveData(); // the tag list and CivitAI's "installed" list follow on their next use
      return send(res, 200, await forgeDirInfo());
    }
    if (url.pathname === '/studio/extensions' && req.method === 'GET') return send(res, 200, { ...installState(forgeDir(), forgeRun()), runs: await otherForge() });
    if (url.pathname === '/studio/extensions' && req.method === 'POST') { // { id, again }: one of extinstall.mjs's list, never a URL or folder from the page. again: the one that is there goes
      const { id, again } = JSON.parse(await readBody(req)), why = await extDirProblem(id);
      if (why) return send(res, 409, { error: why });
      const r = await installExtension(id, path.win32.resolve(forgeDir()), { py: forgePy().py, again: again === true });
      if (id === 'rembg') smart.stop(); // the helper that ran without it
      return send(res, 200, r || {});
    }
    if (url.pathname === '/studio/learn' && req.method === 'GET') return send(res, 200, lessons()); // the Learn tab: public\learn\*.txt in name order
    if (url.pathname === '/studio/extindex' && req.method === 'GET') return send(res, 200, await extensionIndex(forgeDir(), forgeRun())); // the Extensions tab
    if (url.pathname === '/studio/extindex' && req.method === 'POST') { // { url, again }: must be an address in the index
      const { url: u, again } = JSON.parse(await readBody(req)), why = await extDirProblem();
      if (why) return send(res, 409, { error: why });
      return send(res, 200, await installFromIndex(u, path.win32.resolve(forgeDir()), { py: forgePy().py, again: again === true }));
    }
    if (url.pathname === '/studio/backups' && req.method === 'GET') return send(res, 200, { keep: 14, items: backupList() });
    if (url.pathname === '/studio/backups' && req.method === 'POST') return send(res, 200, backupOp(JSON.parse(await readBody(req))));
    if (url.pathname === '/studio/update' && req.method === 'GET') return send(res, 200, await updateState());
    if (url.pathname === '/studio/update' && req.method === 'POST') {
      const { op } = JSON.parse(await readBody(req));
      if (op === 'check') return updatesOn() ? send(res, 200, await updateState(true)) : send(res, 409, { error: 'Update checks are off' });
      if (op === 'pull') return send(res, 200, await pullUpdate());
      return send(res, 400, { error: 'Unknown action' });
    }
    if (url.pathname === '/studio/forge-update' && req.method === 'GET') return send(res, 200, await forgeUpdateState());
    if (url.pathname === '/studio/forge-update' && req.method === 'POST') { // { op: 'check' | 'pull' }
      const { op } = JSON.parse(await readBody(req));
      if (op === 'check') return updatesOn() ? send(res, 200, await forgeUpdateState(true)) : send(res, 409, { error: 'Update checks are off' });
      if (op === 'pull') return send(res, 200, { ...await pullForge(), ...await forgeUpdateState() });
      return send(res, 400, { error: 'Unknown action' });
    }
    if (url.pathname === '/studio/background' && req.method === 'POST') return send(res, 200, await setBackground(req));
    if (url.pathname.startsWith('/studio/background/') && req.method === 'GET') { // the name as the server gave it, nothing else
      const name = url.pathname.slice(19), mem = incog?.bg?.name === name && incog.bg, f = path.join(BG_DIR, name);
      if (!BG_NAME.test(name) || (!mem && !fs.existsSync(f))) return send(res, 404, { error: 'not found' });
      if (mem) { res.writeHead(200, { 'content-type': mem.type, 'cache-control': 'no-store' }); return res.end(mem.buf); }
      res.writeHead(200, { 'content-type': IMAGES[path.extname(name)], 'cache-control': 'max-age=31536000, immutable' }); // a new picture gets a new name
      return stream(fs.createReadStream(f), res);
    }
    if (url.pathname === '/studio/generate' && req.method === 'POST')
      return send(res, 200, await sameJob(req, async () => generate(JSON.parse(await readBody(req)))));
    if (url.pathname === '/studio/rembg-any' && req.method === 'POST') return send(res, 200, await cutoutAny(req));
    if (url.pathname === '/studio/smart' && req.method === 'POST') return send(res, 200, await smartSelect(req));
    if (url.pathname === '/studio/rembg' && req.method === 'POST') return send(res, 200, await sameJob(req, async () => cutout(JSON.parse(await readBody(req)))));
    if (url.pathname === '/studio/upscale' && req.method === 'POST') return send(res, 200, await sameJob(req, async () => upscale(JSON.parse(await readBody(req)))));
    if (url.pathname === '/studio/sheet' && req.method === 'POST') return send(res, 200, await sheet(req));
    if (url.pathname === '/studio/edited' && req.method === 'POST') return send(res, 200, await edited(req));
    if (url.pathname === '/studio/tags' && req.method === 'GET') { // ?q=long_h&limit=12. Queries are never logged or stored.
      const q = tagQuery(url.searchParams.get('q')), limit = Math.min(30, Math.max(1, parseInt(url.searchParams.get('limit'), 10) || 12)), ix = await tags();
      return send(res, 200, !ix ? { items: [], missing: true } : { items: q ? searchTags(ix, q, limit) : [] });
    }
    if (url.pathname === '/studio/save' && req.method === 'POST') { // the Save button (auto-save off)
      const b = JSON.parse(await readBody(req)), h = entryOf(b.file, b.time);
      if (!h) return send(res, 404, { error: 'not in gallery' });
      return send(res, 200, h.saved === false ? saveEntry(h) : h);
    }
    if (url.pathname === '/studio/timelapse' && req.method === 'POST') return send(res, 200, await timelapse(req));
    if (url.pathname === '/studio/join' && req.method === 'POST') return send(res, 200, await join(req));
    if (url.pathname.startsWith('/studio/film/') && req.method === 'POST') return send(res, 200, await filmRoute(url.pathname.slice(13), req, url.searchParams.get('id')));
    if (url.pathname === '/studio/export' && req.method === 'POST') return send(res, 200, await exportVideo(JSON.parse(await readBody(req))));
    if (url.pathname === '/studio/fav' && req.method === 'POST') {
      const { file, time, fav } = JSON.parse(await readBody(req));
      const h = entryOf(file, time); if (h) h.fav = !!fav;
      saveData(); return send(res, 200, { ok: true });
    }
    if (url.pathname === '/studio/forget' && req.method === 'POST') { // remove from gallery list; saved files stay on disk, unsaved ones are deleted
      const b = JSON.parse(await readBody(req)), h = entryOf(b.file, b.time);
      if (h) {
        data.history = data.history.filter(x => x !== h); saveData();
        if (h.saved === false) dropFiles(h);
      }
      return send(res, 200, { ok: true });
    }
    if (url.pathname === '/studio/bulk' && req.method === 'POST') return send(res, 200, await bulk(JSON.parse(await readBody(req)))); // the gallery's Select
    if (url.pathname === '/studio/open' && req.method === 'POST') {
      const { file } = JSON.parse(await readBody(req));
      const target = known(file) ? `/select,"${file}"` : `"${fillTokens(data.settings.saveFolder, { date: new Date(), seed: '' })}"`;
      explorer(target);
      return send(res, 200, { ok: true });
    }
    if (url.pathname === '/studio/open-folder' && req.method === 'POST') { // { key }: Forge's folder or one of its model folders, by a fixed name
      const { key } = JSON.parse(await readBody(req)), sub = Object.hasOwn(FORGE_FOLDERS, key) ? FORGE_FOLDERS[key] : null;
      if (sub === null) return send(res, 400, { error: 'Unknown folder' });
      const dir = path.win32.resolve(forgeDir(), sub);
      if (!localPath(dir) || !fs.existsSync(dir)) return send(res, 404, { error: `There is no folder ${dir} (yet)` }); // local only: a network path is never touched
      explorer(`"${dir}"`);
      return send(res, 200, { ok: true });
    }
    if (url.pathname === '/studio/file') { // gallery images: only files Studio itself saved
      const f = url.searchParams.get('path');
      if (!known(f) || !fs.existsSync(f)) return send(res, 404, { error: 'not found' });
      const priv = data.history.some(h => h.incog && filesOf(h).includes(f)); // incognito: no copy in the browser's disk cache
      // no-cache + ETag: a file name used again after a delete is a new file, so the browser must never show the old one from its cache
      const st = fs.statSync(f), size = st.size, etag = `"${size}-${Math.round(st.mtimeMs)}"`;
      const head = { 'content-type': MEDIA[path.extname(f).toLowerCase()] || 'application/octet-stream', 'cache-control': priv ? 'no-store' : 'no-cache', ...(!priv && { etag }) };
      if (!priv && !req.headers.range && req.headers['if-none-match'] === etag) { res.writeHead(304, { etag, 'cache-control': 'no-cache' }); return res.end(); }
      return sendRange(req, res, f, head);
    }
    if (url.pathname === '/studio/wallpaper' && req.method === 'POST') return send(res, 200, await setWallpaper(JSON.parse(await readBody(req)))); // { file, time }
    if (url.pathname === '/studio/watermark' && req.method === 'POST') return send(res, 200, await setStamp(req)); // { png }: the stamp picture ('' removes it)
    if (url.pathname === '/studio/watermark/stamp' && req.method === 'GET') { // the stamp, for the preview in Settings
      if (!loadMark()) return send(res, 404, { error: 'no watermark saved' });
      res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store' }); return stream(fs.createReadStream(STAMP), res);
    }
    if (url.pathname === '/studio/discord/webhook' && req.method === 'POST') { // { url }: empty removes it. Like the CivitAI key: kept here, never sent to the page
      const u = String(JSON.parse(await readBody(req)).url || '').trim();
      if (u && !webhookOk(u)) return send(res, 400, { error: 'That is not a Discord webhook address' });
      keep('discordWebhook', u ? new URL(u).origin + new URL(u).pathname : undefined);
      saveData(); return send(res, 200, { ok: true, discordSet: !!u });
    }
    if (url.pathname === '/studio/discord/send' && req.method === 'POST') return send(res, 200, await discordSend(JSON.parse(await readBody(req))));
    if (url.pathname === '/studio/civitai/key' && req.method === 'POST') { // set or clear (empty) the CivitAI API key
      const key = String(JSON.parse(await readBody(req)).key || '').trim();
      if (key && !/^[\w-]{16,128}$/.test(key)) return send(res, 400, { error: 'That doesn’t look like a CivitAI API key' });
      keep('civitaiKey', key || undefined);
      saveData(); return send(res, 200, { ok: true, civitaiKeySet: !!key });
    }
    if (url.pathname === '/studio/comfy' || url.pathname.startsWith('/studio/comfy/')) { // comfy.mjs: the video engine's settings, setup, uploads and jobs
      const out = await sameJob(req, () => comfy.route(url, req));
      return out ? send(res, 200, out) : send(res, 404, { error: 'not found' });
    }
    if (url.pathname.startsWith('/studio/civitai/')) {
      const out = await civitai(url, req, req.method === 'POST' ? (await readBody(req)).toString('utf8') : '');
      return out ? send(res, 200, out) : send(res, 404, { error: 'not found' });
    }
    if (url.pathname === '/studio/ollama' || url.pathname.startsWith('/studio/ollama/')) {
      const out = await ollama(url, req, req.method === 'POST' ? (await readBody(req)).toString('utf8') : '', res);
      return out ? send(res, 200, out) : send(res, 404, { error: 'not found' });
    }
    if (url.pathname.startsWith('/studio/pics/')) { // picture search, duplicates, the LoRA dataset (picindex.mjs)
      const out = await pics(url, req, req.method === 'POST' ? (await readBody(req)).toString('utf8') : '');
      return out ? send(res, 200, out) : send(res, 404, { error: 'not found' });
    }
    if (url.pathname.startsWith('/studio/danbooru/') && req.method === 'GET') { // danbooru.mjs: posts, tag autocomplete, pictures streamed through
      const out = await danbooru(url, req, res);
      return out === true ? undefined : out ? send(res, 200, out) : send(res, 404, { error: 'not found' });
    }
    if (url.pathname === '/studio/type-presets' && req.method === 'GET') { // the newer Forge's defaults per model type, under their old names; {} for an older one
      const t = typePresets(forgeDir()); return send(res, 200, t ? presetOpts(t, (await forge('GET', '/sdapi/v1/options')).forge_preset_models) : {});
    }
    if (url.pathname === '/studio/type-presets' && req.method === 'POST') return send(res, 200, await saveTypePreset(JSON.parse(await readBody(req))));
    if (url.pathname === '/studio/netinfo') return send(res, 200, netInfo());
    // what each model file is for (models.mjs): Forge's own folders, headers only; nothing from the request is a path
    if (url.pathname === '/studio/models') { // a map of files and nothing else: the page reads every key. used: ms, when known
      const cats = modelCats(), { used } = useRecord(cats);
      return send(res, 200, Object.fromEntries(Object.entries(cats).map(([id, c]) => [id, { ...c, used: used[c.rel.toLowerCase()] }])));
    }
    if (url.pathname === '/studio/model-use' && req.method === 'GET') return send(res, 200, { since: useRecord(modelCats()).since });
    if (url.pathname === '/studio/queue') return send(res, 200, queueRoute(req, url, req.method === 'POST' ? (await readBody(req)).toString('utf8') : '')); // the saved queue (app.js qSync)
    if (url.pathname === '/studio/train' || url.pathname.startsWith('/studio/train/')) { // Train a LoRA (train.mjs, OneTrainer)
      const out = await train(url, req, req.method === 'POST' ? (await readBody(req)).toString('utf8') : '');
      return out ? send(res, 200, out) : send(res, 404, { error: 'not found' });
    }
    if (url.pathname === '/studio/merge' && req.method === 'GET') return send(res, 200, mergeState()); // the Merge tab asks every second while one runs
    if (url.pathname === '/studio/merge' && req.method === 'POST') { // { a, b, c, method, m, name, meta } starts one; { op: 'stop' } ends it
      const b = JSON.parse(await readBody(req)); if (b.op === 'stop') return send(res, 200, stopMerge());
      startMerge(b); return send(res, 200, mergeState());
    }
    if (url.pathname === '/studio/rename-model' && req.method === 'POST') return send(res, 200, await renameModel(JSON.parse(await readBody(req)))); // { rel, name }: rel is looked up in a fresh scan
    if (url.pathname === '/studio/delete-model' && req.method === 'POST') return send(res, 200, await deleteModel(JSON.parse(await readBody(req)))); // { rel }: the file and its sidecars to the Recycle Bin
    if (url.pathname === '/studio/model-preview' && req.method === 'POST') return send(res, 200, await modelPreview(JSON.parse(await readBody(req))));
    if (url.pathname === '/studio/thumb') { // model preview images, only from Forge's model folders
      const f = url.searchParams.get('path');
      if (!insideModelDirs(f)) return send(res, 404, { error: 'not found' });
      res.writeHead(200, { 'content-type': IMAGES[path.extname(f).toLowerCase()], 'cache-control': 'max-age=300' });
      return stream(fs.createReadStream(path.win32.resolve(f)), res);
    }

    // static files
    const p = path.join(PUBLIC, url.pathname === '/' ? 'index.html' : path.normalize(url.pathname));
    if (!p.startsWith(PUBLIC) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) return send(res, 404, 'Not found', 'text/plain');
    const type = TYPES[path.extname(p)] || 'application/octet-stream';
    if (/^(video|audio)\//.test(type)) return sendRange(req, res, p, { 'content-type': type }); // the Learn tab's videos and narration: players seek by asking for parts
    send(res, 200, fs.readFileSync(p), type);
  } catch (e) {
    console.error(e);
    send(res, [400, 404, 409, 413, 501].includes(e.code) ? e.code : 500, { error: e.message, ...(e.wait && { wait: true }) });
  }
});
server.requestTimeout = 0; // generations can take many minutes

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === '--forge-dir') console.log(forgeDir()); // prints the Forge folder, for launch scripts
else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const page = `http://127.0.0.1:${PORT}`;
  // The launchers don't open the page: Studio does, once it is listening (or the running copy's page, see below).
  // settings.openAs 'app': its own window (Edge, else Chrome, with --app); otherwise, or with neither installed, the default browser.
  const appBrowser = () => [[process.env['ProgramFiles(x86)'], 'Microsoft\\Edge'], [process.env.ProgramFiles, 'Microsoft\\Edge'], [process.env.ProgramFiles, 'Google\\Chrome'],
    [process.env['ProgramFiles(x86)'], 'Google\\Chrome'], [process.env.LOCALAPPDATA, 'Google\\Chrome']].filter(([b]) => b)
    .map(([b, d]) => path.join(b, d, 'Application', d.endsWith('Edge') ? 'msedge.exe' : 'chrome.exe')).find(f => fs.existsSync(f));
  const openPage = () => {
    if (process.env.STUDIO_NO_BROWSER || process.env.STUDIO_RESTARTED) return; // restarted: the open page reloads itself
    const app = data.settings.openAs === 'app' && appBrowser();
    if (app) spawn(app, ['--app=' + page, '--no-first-run'], { detached: true, stdio: 'ignore' }).unref();
    else spawn('cmd.exe', ['/c', 'start', '""', page], { windowsVerbatimArguments: true, detached: true, stdio: 'ignore', windowsHide: true }).unref();
  };
  // A bug in one request must not take the server down: a restart would throw away every unsaved picture.
  process.on('uncaughtException', e => console.error('Unexpected error (Studio keeps running):', e));
  process.on('unhandledRejection', e => console.error('Unexpected error (Studio keeps running):', e));
  let waits = 0;
  server.on('error', e => {
    if (e.code !== 'EADDRINUSE') { console.error(e); process.exit(1); }
    if (process.env.STUDIO_RESTARTED && waits++ < 40) return setTimeout(() => server.listen(PORT, '127.0.0.1'), 500); // Restart Studio: the old copy is still letting go of the port
    console.error(`\nPort ${PORT} is already in use: Forge Studio is probably already running. Opening its page: ${page}\n`);
    openPage();
    process.exit(1);
  });
  // clear only once we own the port, so a second copy that fails to start can't touch the first one's images
  // Closing Studio (Ctrl+C, the console window's X, Ctrl+Break, a stop): the unsaved and incognito pictures go first.
  // A Forge that Studio started goes with it (Windows would end it anyway: it is Studio's child).
  for (const sig of ['SIGINT', 'SIGHUP', 'SIGBREAK', 'SIGTERM']) process.on(sig, () => {
    try { forgeCtl.stopSync(); } catch {} try { comfy.stopSync(); } catch {}
    if (endFf()) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 400); // Windows frees its files a moment later
    tidyUp(); pics.flush(); process.exit(0);
  });
  server.listen(PORT, '127.0.0.1', () => {
    tidyUp(0); qLoad(); train.tidy();
    comfy.init().catch(e => console.error('Could not clear the video engine\'s leftovers:', e.message)); // its working folder, and an engine left from a crash
    console.log(`Forge Studio: ${page}  (Forge: ${FORGE.origin})`);
    openPage();
    scanSaveFolder(); // pictures already in the save folder
    pics.start(); // picture search: looks at pictures in the background while Forge is idle, once switched on
    // Forge's output folders, checked once Forge answers (it may still be starting): see guardForgeDirs.
    const check = () => ensureGuard().catch(() => setTimeout(check, 15e3));
    check();
    // Forge: take over or note a running one, else start it. Only here, in the one Studio that owns the port: never a second Forge.
    forgeCtl.init(process.env.STUDIO_FORGE_AUTOSTART !== '0' && data.settings.forgeAutoStart !== false).catch(e => console.error('Could not start Forge:', e.message));
    if (HIDDEN) setInterval(watchPages, 2000);
    // Started from the desktop shortcut: one made before v1.3 ran "Forge Studio.vbs" (hidden), so point it at the .bat (minimized).
    if (HIDDEN && process.platform === 'win32') spawn(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', SHORTCUT_PS, '-IfOld'], { windowsHide: true, stdio: 'ignore' }).on('error', () => {});
  });
}
