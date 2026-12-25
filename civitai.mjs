// Forge Studio: CivitAI browser (server side). Proxies CivitAI's public REST API (search, filters, cursor paging, a short
// in-memory cache), and downloads a model file straight into the right Forge models folder, with a sidecar .json and a
// preview picture next to it. Node stdlib only. The API key, if set, is sent only to civitai.com itself.
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { execFile } from 'node:child_process';
import { listed, saidWords, wordsOf, findWords } from './triggerwords.mjs';

const API = 'https://civitai.com/api/v1/';
// Where each CivitAI model type goes inside Forge (relative to FORGE_DIR\models; wildcards go to Dynamic Prompts' folder).
// Other types (workflows are ComfyUI only) can't be downloaded here.
export const FOLDERS = { Checkpoint: 'Stable-diffusion', LORA: 'Lora', LoCon: 'Lora', DoRA: 'Lora', TextualInversion: 'embeddings', VAE: 'VAE', Controlnet: 'ControlNet',
  Upscaler: 'ESRGAN', Wildcards: 'wildcards' };
const MODEL_EXTS = ['.safetensors', '.ckpt', '.pt', '.pth', '.bin', '.gguf'];
const WILDCARD_EXTS = ['.txt', '.yaml', '.yml', '.json', '.zip']; // Dynamic Prompts reads .txt/.yaml/.json; a .zip is unpacked next to it
const extsFor = type => type === 'Wildcards' ? WILDCARD_EXTS : MODEL_EXTS;
const REFRESH = { 'Stable-diffusion': 'refresh-checkpoints', Lora: 'refresh-loras', embeddings: 'refresh-embeddings', VAE: 'refresh-vae' };

// ---------- pure helpers (test.mjs) ----------
// Only https on civitai.com and its CDN hosts (downloads redirect to b2.civitai.com, or Cloudflare R2 buckets named civitai…).
export function allowedUrl(u) {
  try {
    const x = new URL(u);
    if (x.protocol !== 'https:' || x.username || x.password || (x.port && x.port !== '443')) return false;
    const h = x.hostname.toLowerCase();
    return h === 'civitai.com' || h.endsWith('.civitai.com') || /^civitai[a-z0-9-]*\.[a-z0-9]+\.r2\.cloudflarestorage\.com$/.test(h);
  } catch { return false; }
}
// A file name that is safe on Windows: no folders, no reserved characters or names, a model (or wildcard) extension, not too long.
// Is this CivitAI file on disk? have = installed(): names Map(lower-case file name → bytes), shas Set(upper-case sha256).
// By hash when either side has one; else by name, and then only when the size agrees too (many CivitAI files share names like Checkpoint.safetensors).
export function onDisk(have, f, type) {
  const sha = (f.sha256 || f.hashes?.SHA256 || '').toUpperCase(); if (sha && have.shas.has(sha)) return true;
  const n = (safeName(f.name, type) || '').toLowerCase(); if (!have.names.has(n)) return false;
  const want = (f.sizeKB || 0) * 1024, got = have.names.get(n) || 0;
  return !want || !got || Math.abs(got - want) <= Math.max(want * 0.01, 2048);
}
// CivitAI's license flags, in one shape: allowCommercialUse comes as an array or as "{Image,RentCivit}".
export const license = m => { const c = Array.isArray(m.allowCommercialUse) ? m.allowCommercialUse : String(m.allowCommercialUse || '').replace(/[{}]/g, '').split(',').map(s => s.trim()).filter(Boolean);
  return { credit: !m.allowNoCredit, merge: !!m.allowDerivatives, sameLicense: !m.allowDifferentLicense, images: c.includes('Image'), sell: c.some(x => ['Rent', 'RentCivit', 'Sell'].includes(x)) }; };
export const LICENSE_FILTERS = { images: l => l.images, sell: l => l.sell, nocredit: l => !l.credit, merge: l => l.merge }; // what the License select offers
export function safeName(name, type) {
  let n = String(name || '').split(/[\\/]/).pop().normalize('NFC').replace(/[<>:"|?*\x00-\x1f]/g, '_').replace(/[. ]+$/, '').trim();
  const ext = path.extname(n).toLowerCase();
  if (!extsFor(type).includes(ext)) return null;
  let stem = n.slice(0, -ext.length).replace(/^[. ]+/, '');
  if (!stem || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(stem)) stem = '_' + stem;
  return stem.slice(0, 150) + ext;
}
// Forge's folder for a file. A VAE goes into VAE, also one that CivitAI files under a checkpoint (Qwen's and Wan's are). By its name and
// size there: a checkpoint with a VAE baked in often says so in its name too, but is never that small.
export const folderOf = (f, type) => f.type === 'VAE' || (type === 'Checkpoint' && /vae/i.test(f.name) && f.sizeKB < 1.5e6) ? 'VAE' : FOLDERS[type];
// The file of a version that a picture's fingerprint names (any of CivitAI's hashes, or the start of its SHA256), else its main one.
export function pickFile(files = [], hash = '') {
  const h = String(hash).toUpperCase(), sha = f => String(f.hashes?.SHA256 || '').toUpperCase();
  return (h && files.find(f => Object.values(f.hashes || {}).some(v => String(v).toUpperCase() === h) || sha(f).startsWith(h))) || files.find(f => f.primary) || files[0];
}
// Is target really inside folder (after resolving ..)? The folder itself and anything outside are refused.
export function inside(folder, target) {
  const r = path.relative(path.resolve(folder), path.resolve(target));
  return !!r && !r.startsWith('..') && !path.isAbsolute(r);
}
// CivitAI's base model → the "sd version" Forge Neo's LoRA metadata uses (its PresetArch names).
export function sdVersion(base = '') {
  const b = base.toLowerCase();
  if (/^(illustrious|pony|noobai|sdxl)/.test(b)) return 'xl';
  if (/^sd 1\./.test(b)) return 'sd';
  if (/^anima/.test(b)) return 'anima';
  if (/^krea 2/.test(b)) return 'krea';
  if (/^flux\.2 klein/.test(b)) return 'klein';
  if (/^flux\.1/.test(b)) return 'flux';
  if (/^wan video/.test(b)) return 'wan';
  if (b === 'qwen 2.1') return 'qwen21';
  if (/^qwen/.test(b)) return 'qwen';
  if (/^zimage/.test(b)) return 'zit';
  if (/^lumina/.test(b)) return 'lumina';
  if (/^moss/.test(b)) return 'moss';
  return 'Unknown';
}
// Pictures CivitAI rates PG or PG-13 (nsfwLevel 1 and 2) count as SFW, like CivitAI's own SFW filter. Unrated (0) or unknown: mature (nsfwNum).
export const isMature = img => nsfwNum(img?.nsfwLevel) > 2;
// The Pictures feed gives nsfwLevel as a word: CivitAI's levels as numbers. Anything unknown counts as mature (32), also 0 (not rated
// yet) and any number that is not one of CivitAI's levels.
const LEVELS = { None: 1, Soft: 2, Mature: 4, X: 8, XXX: 16 };
export const nsfwNum = v => [1, 2, 4, 8, 16, 32].includes(v) ? v : Object.hasOwn(LEVELS, v) ? LEVELS[v] : 32;
// One feed picture as the page needs it; null for videos and anything not on CivitAI's own hosts. meta without the ComfyUI
// workflow copies (big, and nothing here reads them).
export function slimPic(i) {
  if (!i || i.type !== 'image' || !allowedUrl(i.url)) return null;
  const st = i.stats || {}, m = i.meta?.meta || i.meta, // one picture asked for by its number: CivitAI wraps its settings once more
    meta = m && typeof m === 'object' ? Object.fromEntries(Object.entries(m).filter(([k]) => !/^(comfy|workflow)$/i.test(k))) : null;
  return { id: i.id, url: i.url, w: i.width || 0, h: i.height || 0, nsfwLevel: nsfwNum(i.nsfwLevel), user: i.username || '',
    likes: (st.likeCount || 0) + (st.heartCount || 0) + (st.laughCount || 0) + (st.cryCount || 0), meta };
}

// ---------- CivitAI requests ----------
function get(u, key, hops = 0, body) { // GET (POST with a body: JSON text) with redirects checked hop by hop; the key goes to civitai.com only, as a header
  return new Promise((ok, bad) => {
    if (!allowedUrl(u)) return bad(new Error('Not a CivitAI address'));
    const host = new URL(u).hostname.toLowerCase();
    const req = https[body ? 'request' : 'get'](u, { ...(body && { method: 'POST' }), headers: { 'user-agent': 'ForgeStudio/1.0', accept: '*/*', ...(body && { 'content-type': 'application/json' }), ...(key && host === 'civitai.com' && { authorization: `Bearer ${key}` }) } }, res => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        res.resume();
        if (hops >= 5) return bad(new Error('Too many redirects'));
        let next; try { next = new URL(res.headers.location, u).href; } catch { return bad(new Error('CivitAI sent a bad redirect')); }
        return get(next, key, hops + 1, body).then(ok, bad);
      }
      ok(Object.assign(res, { req }));
    });
    req.on('error', bad);
    req.setTimeout(30000, () => req.destroy(new Error('CivitAI did not answer in time')));
    if (body) req.end(body);
  });
}
async function getJson(u, key, body) {
  const res = await get(u, key, 0, body), chunks = [];
  for await (const c of res) chunks.push(c);
  const text = Buffer.concat(chunks).toString('utf8');
  let j; try { j = JSON.parse(text); } catch { j = null; }
  if (res.statusCode >= 400 || !j) throw Object.assign(new Error(res.statusCode === 401 ? 'CivitAI says the API key is wrong or missing' : `CivitAI ${res.statusCode}: ${(j?.error?.message || j?.error || text).toString().slice(0, 200)}`), { status: res.statusCode });
  return j;
}
// Answers kept for a while: url -> { until, data }. CivitAI's own edge cache is 5 minutes, so 3 here is plenty. Expired answers
// go at the next call (not only when there are more than max). shape: what is kept of the answer (the Pictures feed keeps its
// slimmed pages, never the ComfyUI workflows inside). load: for tests.
export function ttlCache(load, max = 200) {
  const cache = new Map();
  return async (u, ttl = 180e3, shape = x => x) => {
    const now = Date.now();
    for (const [k, c] of cache) if (c.until <= now) cache.delete(k);
    const c = cache.get(u); if (c) return c.data;
    const data = shape(await load(u)); // browsing is anonymous: no key, so nothing personal is cached
    cache.set(u, { until: Date.now() + ttl, data });
    if (cache.size > max) cache.delete(cache.keys().next().value);
    return data;
  };
}
const cached = ttlCache(u => getJson(u));
// One feed page as kept: its pictures slimmed (slimPic) and the next page's cursor.
export const slimPage = r => ({ items: (r?.items || []).map(slimPic).filter(Boolean), next: r?.metadata?.nextCursor || null });

// ---------- new versions of the user's own models (pure: test.mjs stubs ask and hash) ----------
// The newest version after haveId with the same base model, not early access; null when haveId isn't listed (removed).
// ponytail: a newer version for another base model is never offered; list those too if people ask
export function newerOf(versions, haveId) {
  const t = v => Date.parse(v.publishedAt || v.createdAt) || 0, have = versions.find(v => v.id === haveId); if (!have) return null;
  return versions.filter(v => v.id !== haveId && v.baseModel === have.baseModel && v.availability !== 'EarlyAccess' && t(v) > t(have)).sort((a, b) => t(b) - t(a))[0] || null;
}
// One run over files ({ rel, file, size, mtime, side: the sidecar's civitai block, sha: Forge's hash }), filling cache in place:
// files[path] = { size, mtime, sha, ver: { modelId, versionId } | null (not on CivitAI), at }, models[id] = { at, name, versions },
// items[rel lower] = { modelId, name, latest }. ask(path) answers CivitAI's JSON, null for 404, throws on anything else: that
// ends the run with cache.error, keeping what was learned. At most max requests, wait() between them.
const DAY = 864e5, quiet = m => Object.assign(new Error(m), { quiet: true });
export async function checkUpdates({ files, cache, ask, hash, wait = async () => {}, now = Date.now(), max = 300, save = () => {}, progress = () => {} }) {
  cache.files ||= {}; cache.models ||= {}; let calls = 0;
  const call = async p => { if (calls >= max) throw quiet('enough for one run'); if (calls++) await wait(); return ask(p); };
  const fresh = f => { const c = cache.files[f.file.toLowerCase()]; return c?.size === f.size && c.mtime === f.mtime ? c : null; };
  delete cache.error;
  try {
    const ids = new Set();
    for (const [i, f] of files.entries()) {
      progress(i, files.length);
      const c = fresh(f) || { size: f.size, mtime: f.mtime }; cache.files[f.file.toLowerCase()] = c; // a renamed or replaced file starts over
      if (f.side?.modelId && f.side?.modelVersionId) c.ver = { modelId: f.side.modelId, versionId: f.side.modelVersionId };
      else if (!c.ver && !(c.ver === null && now - c.at < 30 * DAY)) { // not on CivitAI: asked again after 30 days
        if (!c.sha) try { c.sha = String(f.side?.sha256 || f.sha || await hash(f.file)).toUpperCase(); save(); } catch { continue; } // unreadable now: next run
        const v = await call('model-versions/by-hash/' + c.sha);
        c.ver = v ? { modelId: v.modelId, versionId: v.id } : null; c.at = now; save();
      }
      if (c.ver) ids.add(c.ver.modelId);
    }
    for (const id of ids) {
      if (now - (cache.models[id]?.at || 0) < 20 * 36e5) continue;
      const m = await call('models/' + id);
      cache.models[id] = { at: now, name: m?.name || '', versions: (m?.modelVersions || []).map(v => ({ id: v.id, name: v.name, baseModel: v.baseModel, publishedAt: v.publishedAt, createdAt: v.createdAt, availability: v.availability })) };
      save();
    }
  } catch (e) { if (!e.quiet) cache.error = e.message; }
  const have = new Set(files.map(f => fresh(f)?.ver?.versionId).filter(Boolean)), items = {};
  for (const f of files) {
    const v = fresh(f)?.ver, m = v && cache.models[v.modelId], n = m && newerOf(m.versions, v.versionId);
    if (n && !have.has(n.id)) items[f.rel.toLowerCase()] = { modelId: v.modelId, name: m.name, latest: { id: n.id, name: n.name, published: n.publishedAt || n.createdAt } };
  }
  cache.items = items; cache.checked = now; save();
  return cache;
}

// ---------- what is already on disk (for "Installed ✓") ----------
// forgeDir: a function (Forge's folder is a setting that can change while Studio runs), read on every use.
// What a checkpoint's CivitAI page says, in short (the Model section's "CivitAI notes" button): the settings the creator's sample
// pictures used most, the base model and the trigger words. Pure: test.mjs.
export function notesFrom(v) {
  if (!v?.id) return null;
  const top = k => { const m = new Map(); for (const im of v.images || []) { const x = im.meta?.[k]; if (x == null || x === '') continue; m.set(String(x), (m.get(String(x)) || 0) + 1); } return [...m].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null; };
  return { name: v.model?.name || '', version: v.name || '', base: v.baseModel || '', words: v.trainedWords || [], url: `https://civitai.com/models/${v.modelId}?modelVersionId=${v.id}`,
    sampler: top('sampler'), steps: +top('steps') || null, cfg: +top('cfgScale') || null, clip: +top('Clip skip') || null, n: (v.images || []).filter(i => i.meta).length };
}
// A checkpoint's sidecar keeps what the creator's sample pictures used, so picking it the first time starts from those (modelnotes.js)
export function creatorOf(v) {
  if (v?.model?.type !== 'Checkpoint') return {};
  const n = notesFrom(v), c = n && Object.fromEntries(['sampler', 'steps', 'cfg', 'clip'].filter(k => n[k]).map(k => [k, n[k]]));
  return c && Object.keys(c).length ? { creator: c } : {};
}
export function setup({ forgeDir, forge, getKey, listModels = async () => [], canAuto = () => false, incognito = () => false, cacheFile, mayWrite = () => false, blocked = () => '' }) {
  const dirOf = sub => sub === 'wildcards' ? path.join(forgeDir(), 'extensions', 'sd-dynamic-prompts', 'wildcards') : path.join(forgeDir(), 'models', sub);
  let disk = null;
  // { names: Map(lower-case file name → bytes), shas: Set(upper-case sha256), bySha: Map(sha → the model file's name without ending) };
  // .part files never count. A sidecar .json has its model's file stem, so its civitai.sha256 names that model.
  async function installed() {
    if (disk && Date.now() - disk.at < 30e3 && disk.dir === forgeDir()) return disk;
    const names = new Map(), shas = new Set(), bySha = new Map();
    const walk = (dir, depth) => {
      let list; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const e of list) {
        if (e.isDirectory()) { if (depth < 3) walk(path.join(dir, e.name), depth + 1); continue; }
        const ext = path.extname(e.name).toLowerCase();
        if (MODEL_EXTS.includes(ext) || ext === '.zip') { let size = 0; try { size = fs.statSync(path.join(dir, e.name)).size; } catch {} names.set(e.name.toLowerCase(), size); }
        else if (ext === '.json') try { const j = JSON.parse(fs.readFileSync(path.join(dir, e.name), 'utf8')); if (j?.civitai?.sha256) { const h = String(j.civitai.sha256).toUpperCase(); shas.add(h); bySha.set(h, e.name.slice(0, -5)); } } catch {}
      }
    };
    const dir = forgeDir();
    [...new Set(Object.values(FOLDERS))].forEach(sub => walk(dirOf(sub), 0));
    try { for (const m of await forge('GET', '/sdapi/v1/sd-models')) if (m.sha256 && (!m.filename || fs.existsSync(m.filename))) { shas.add(m.sha256.toUpperCase()); if (!bySha.has(m.sha256.toUpperCase()) && m.filename) bySha.set(m.sha256.toUpperCase(), path.basename(m.filename).replace(/\.[^.]+$/, '')); } } catch {} // Forge offline: names only; a file Forge still lists but that is gone (deleted before its list was read again) doesn't count
    return disk = { at: Date.now(), dir, names, shas, bySha };
  }
  // The page's kept models, marked again (after a delete or a download the flags it kept may be stale)
  const remark = (m, have) => { for (const v of m.versions || []) for (const f of v.files || []) f.installed = onDisk(have, f, m.type); m.installed = (m.versions || []).some(v => (v.files || []).some(f => f.installed)); return m; };

  // Only what the page shows, with mature pictures left out unless asked for, and each file marked if it's on disk.
  const slimImg = i => ({ id: i.id, url: i.url, type: i.type, nsfwLevel: nsfwNum(i.nsfwLevel), w: i.width, h: i.height });
  function slim(m, mature, have) {
    let about; const versions = (m.modelVersions || []).map(v => ({
      id: v.id, name: v.name, baseModel: v.baseModel, publishedAt: v.publishedAt, trainedWords: v.trainedWords || [], description: v.description || '',
      ...(FOLDERS[m.type] === 'Lora' && !listed(v).length && { said: saidWords(v.description, about ||= saidWords(m.description)) }), // the list is empty: what the text says
      downloads: v.stats?.downloadCount || 0,
      paid: v.paidAccess?.permanent ? 'paid' : v.paidAccess ? 'early' : '', paidUntil: (!v.paidAccess?.permanent && v.paidAccess?.endsAt) || null, // CivitAI: Buzz needed; early access turns free at paidUntil
      images: (v.images || []).filter(i => mature || !isMature(i)).map(slimImg),
      files: (v.files || []).filter(f => safeName(f.name, m.type)).map(f => ({ id: f.id, name: f.name, sizeKB: f.sizeKB, type: f.type, folder: folderOf(f, m.type), primary: !!f.primary,
        format: f.metadata?.format, fp: f.metadata?.fp, size: f.metadata?.size, sha256: f.hashes?.SHA256 || '', installed: onDisk(have, f, m.type),
        scan: f.virusScanResult === 'Danger' || f.pickleScanResult === 'Danger' ? 'danger' : '' })),
    }));
    return { id: m.id, name: m.name, type: m.type, nsfw: !!m.nsfw, creator: m.creator?.username || '', tags: m.tags || [], description: m.description || '', license: license(m),
      stats: { downloads: m.stats?.downloadCount || 0, likes: m.stats?.thumbsUpCount || 0, comments: m.stats?.commentCount || 0 },
      folder: FOLDERS[m.type] || null, installed: versions.some(v => v.files.some(f => f.installed)), versions };
  }

  // ---------- downloads: at most 2 at a time, the rest wait ----------
  const jobs = new Map(); let seq = 0;
  const MAX = 2, running = () => [...jobs.values()].filter(j => j.state === 'downloading').length;
  const view = j => ({ id: j.id, name: j.name, model: j.model, folder: j.folder, note: j.note, state: j.state, got: j.got, total: j.total, speed: j.speed, error: j.error, file: j.file });
  function pump() { for (const j of jobs.values()) if (j.state === 'waiting' && running() < MAX) run(j); }

  async function start({ versionId, fileId, mature, saveAs }) {
    versionId = Number(versionId); fileId = Number(fileId);
    if (!(versionId > 0) || !(fileId > 0)) throw new Error('Pick a file');
    // Ask CivitAI again rather than trusting the page: the type, file name, size and hash come from CivitAI itself.
    const v = await getJson(`${API}model-versions/${versionId}`, getKey());
    const f = (v.files || []).find(x => x.id === fileId); if (!f) throw new Error('That file is not in this version');
    if (f.virusScanResult === 'Danger' || f.pickleScanResult === 'Danger') throw new Error('CivitAI flagged this file as unsafe');
    const sub = folderOf(f, v.model?.type);
    if (!sub) throw new Error(`Studio can't put a ${v.model?.type || 'file of this type'} into Forge`);
    const wild = sub === 'wildcards';
    const ext = path.extname(f.name), stem = saveAs ? String(saveAs).trim().replace(new RegExp(ext.replace(/\./g, '\\.') + '$', 'i'), '') : '';
    if (saveAs && !stem.trim()) throw Object.assign(new Error('Give the file a name'), { code: 400 });
    const name = safeName(stem ? stem + ext : f.name, v.model?.type); if (!name) throw new Error(wild ? 'That is not a wildcard file (.txt, .yaml, .zip…)' : 'That file is not a model file (.safetensors, .ckpt…)');
    const dir = dirOf(sub), dest = path.join(dir, name);
    if (!inside(forgeDir(), dir) || !inside(dir, dest)) throw new Error('Bad file name');
    if (wild && !fs.existsSync(path.dirname(dir))) throw new Error('Install the Dynamic Prompts extension in Forge first');
    if (fs.existsSync(dest)) throw Object.assign(new Error(`${name} is already in Forge's ${sub} folder`), { code: 409 });
    if ([...jobs.values()].some(j => j.dest === dest && ['waiting', 'downloading'].includes(j.state))) throw new Error('Already downloading that file');
    const url = f.downloadUrl || v.downloadUrl; if (!allowedUrl(url)) throw new Error('Not a CivitAI download address');
    const j = { id: ++seq, name, model: v.model?.name || '', folder: sub, dir, dest, part: dest + '.part', url, sha: (f.hashes?.SHA256 || '').toUpperCase(),
      total: Math.round((f.sizeKB || 0) * 1024), got: 0, speed: 0, state: 'waiting', v, mature: !!mature };
    // The model's text, for its trigger words: asked for now, so that it is mostly here before the file is. hurry() goes on without it.
    if (sub === 'Lora' && !listed(v).length) j.about = new Promise(ok => { j.hurry = () => ok(''); cached(`${API}models/${v.modelId}`).then(m => ok(m.description), j.hurry); });
    jobs.set(j.id, j); pump();
    return view(j);
  }

  async function run(j) {
    j.state = 'downloading';
    let out, mine = false; // mine: this job created the .part, so only then may it delete it
    try {
      fs.mkdirSync(j.dir, { recursive: true });
      out = fs.createWriteStream(j.part, { flags: 'wx' }); // fails if a .part of that name exists already (never touch it)
      await new Promise((ok, bad) => { out.once('open', ok); out.once('error', bad); }); mine = true;
      const res = await get(j.url, getKey()); j.res = res;
      if (res.statusCode === 401 || res.statusCode === 403) throw new Error(incognito() ? 'CivitAI wants to know who you are for this download, and in incognito Studio leaves your API key out. Turn incognito off for this one' : j.v.paidAccess ? 'CivitAI says no: this version costs Buzz there (early access or paid). Buy it on CivitAI with the account whose API key is in Settings, then try again'
        : 'CivitAI wants an API key for this download: add yours in Settings');
      if (res.statusCode >= 400) throw new Error(`CivitAI ${res.statusCode}`);
      if (/text\/html|application\/json/.test(res.headers['content-type'] || '')) throw new Error('CivitAI sent a page instead of the file (log in or add an API key in Settings)');
      const expect = +res.headers['content-length'] || 0; j.total = expect || j.total;
      const hash = crypto.createHash('sha256'); let t0 = Date.now(), g0 = 0;
      // pipeline: a write error (disk full, say) or a dropped connection fails the job instead of waiting forever
      await pipeline(res, async function* (src) {
        for await (const c of src) {
          if (j.state !== 'downloading') throw new Error('Canceled');
          hash.update(c); j.got += c.length;
          const now = Date.now(); if (now - t0 > 1000) { j.speed = Math.round((j.got - g0) / ((now - t0) / 1000)); t0 = now; g0 = j.got; }
          yield c;
        }
      }, out);
      if (!out.closed) await new Promise(ok => out.once('close', ok)); // the file must be closed before it is renamed
      const late = setTimeout(() => j.hurry?.(), 5000); await j.about; clearTimeout(late); // the page reads its lists again as soon as it hears "done": the words must be there then
      if (j.state !== 'downloading') throw new Error('Canceled');
      if (expect && j.got !== expect) throw new Error('The download stopped early');
      const sum = hash.digest('hex').toUpperCase();
      if (j.sha && sum !== j.sha) throw new Error('The file is damaged (its SHA256 does not match CivitAI\'s)');
      if (fs.existsSync(j.dest)) throw new Error('A file with that name appeared meanwhile; nothing was replaced');
      fs.renameSync(j.part, j.dest);
      j.file = j.dest; j.sha = sum; j.state = 'done'; disk = null;
      if (j.folder === 'wildcards') { if (path.extname(j.dest).toLowerCase() === '.zip') await unzip(j); } // no sidecar: Dynamic Prompts would read a .json as a wildcard
      else await extras(j).catch(() => {}); // sidecar + preview: nice to have, never fatal
      if (j.folder === 'ESRGAN') j.note = 'Restart Forge to see it in the upscaler lists';
      if (REFRESH[j.folder]) forge('POST', `/sdapi/v1/${REFRESH[j.folder]}`).catch(() => {});
    } catch (e) {
      j.res?.destroy();
      if (out) { if (!out.closed) await new Promise(ok => { out.once('close', ok); out.destroy(); }); if (mine) try { fs.unlinkSync(j.part); } catch {} }
      if (j.state === 'downloading') { j.state = 'failed'; j.error = e.message; } // cancel() already set "canceled"
    } finally { delete j.res; pump(); }
  }

  // A wildcard pack: unpack <name>.zip into <name>\ next to it (the .zip stays, so "Installed ✓" still finds it).
  // Windows' own tar (bsdtar) reads zips and by default refuses absolute paths, ".." and links out of the folder.
  async function unzip(j) {
    const to = j.dest.slice(0, -4);
    if (fs.existsSync(to)) { j.note = `${path.basename(to)} folder already exists: the .zip was not unpacked`; return; }
    fs.mkdirSync(to);
    const tar = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'); // not Git's tar, which can't read zips
    try { await new Promise((ok, bad) => execFile(tar, ['-xf', j.dest, '-C', to], { timeout: 120e3 }, e => e ? bad(e) : ok())); j.note = `Unpacked into ${path.basename(to)}`; }
    catch { j.note = 'The .zip did not unpack cleanly (unsafe or broken entries are skipped): check the wildcards folder'; }
  }

  // Next to the model: <name>.json (Forge's "edit metadata" format, plus a civitai block) and <name>.preview.<ext>.
  const pageOf = v => `https://civitai.com/models/${v.modelId}?modelVersionId=${v.id}`;
  const sideFor = (v, sha, { words, from }) => ({
    description: `${v.model?.name || ''}${v.name ? ` (${v.name})` : ''}`.trim(), 'sd version': sdVersion(v.baseModel),
    'activation text': words.join(', '), 'preferred weight': 0, 'negative text': '',
    notes: `From CivitAI: ${pageOf(v)}${from === 'text' ? '\nThe trigger words were read from its description.' : ''}`,
    civitai: { modelId: v.modelId, modelVersionId: v.id, baseModel: v.baseModel, type: v.model?.type, sha256: sha, ...creatorOf(v) },
  });
  async function extras(j) {
    const v = j.v, stem = j.dest.slice(0, -path.extname(j.dest).length);
    const side = stem + '.json';
    if (!fs.existsSync(side)) {
      const w = j.about ? wordsOf(v, await j.about) : { words: listed(v) };
      fs.writeFileSync(side, JSON.stringify(sideFor(v, j.sha, w), null, 4), { flag: 'wx' });
    }
    const img = (v.images || []).find(i => i.type === 'image' && (j.mature || !isMature(i)));
    if (!img || !allowedUrl(img.url)) return;
    const res = await get(img.url.replace(/\/original=true\//, '/width=768/'));
    const ext = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp' }[(res.headers['content-type'] || '').split(';')[0]];
    if (res.statusCode !== 200 || !ext) return res.resume();
    const to = `${stem}.preview${ext}`;
    if (!inside(j.dir, to) || fs.existsSync(to)) return res.resume();
    const w = fs.createWriteStream(to, { flags: 'wx' });
    try { await new Promise((ok, bad) => { w.once('open', ok); w.once('error', bad); }); } catch (e) { res.resume(); throw e; } // taken: not ours to touch
    try { await pipeline(res, w); } catch (e) { try { fs.unlinkSync(to); } catch {} throw e; } // no half picture left behind
  }

  function cancel(id) {
    const j = jobs.get(Number(id)); if (!j) return;
    if (j.state === 'waiting' || j.state === 'downloading') { j.state = 'canceled'; j.hurry?.(); j.res?.destroy(new Error('Cancelled')); }
    else jobs.delete(j.id); // a finished row: "clear"
  }

  // ---------- new versions of the user's models: off until switched on (canAuto), never in incognito ----------
  // Only SHA-256 fingerprints and CivitAI's own ids are sent, never the key. Results and hashes stay in cacheFile (Studio's folder).
  let upd = null, busy = null, stopping = false; // busy: { done, total } while a run goes
  const loadUpd = () => upd ||= (() => { try { const j = JSON.parse(fs.readFileSync(cacheFile, 'utf8')); return j && typeof j === 'object' && !Array.isArray(j) ? j : {}; } catch { return {}; } })();
  const saveUpd = () => { try { fs.writeFileSync(cacheFile + '.tmp', JSON.stringify(upd)); fs.renameSync(cacheFile + '.tmp', cacheFile); } catch (e) { console.warn('Could not write the CivitAI cache:', e.message); } };
  const hashFile = f => new Promise((ok, bad) => { const h = crypto.createHash('sha256'); fs.createReadStream(f).on('error', bad).on('data', d => h.update(d)).on('end', () => ok(h.digest('hex'))); });
  const ask = async p => { if (stopping) throw quiet('stopped'); try { return await getJson(API + p); } catch (e) { if (e.status === 404) return null; throw e; } };
  async function runCheck() {
    if (busy) return; busy = { done: 0, total: 0 }; stopping = false;
    const c = loadUpd(); c.tried = Date.now();
    try {
      const files = await listModels(); busy.total = files.length;
      await checkUpdates({ files, cache: c, ask, hash: hashFile, wait: () => new Promise(ok => setTimeout(ok, 1000)), save: saveUpd, progress: i => { busy.done = i; } });
    } catch (e) { c.error = e.message; } finally { busy = null; saveUpd(); }
  }

  // ---------- trigger words for the LoRAs that have none saved (Browse LoRAs, "Find trigger words…"), only when asked for ----------
  // Only the files' fingerprints are sent, without the key. Nothing is written until the user has seen the words (saveWords).
  let look = null; // the last look-up: { busy, done, total, error, found (triggerwords.mjs findWords) }
  const sideOf = f => f.replace(/\.[^.\\/]+$/, '.json'), nameOf = f => path.basename(f).replace(/\.[^.]+$/, '');
  async function wordless() { // [the ones to look up, how many more sit outside Forge's own folders: Browse doesn't read what is saved there]
    const all = (await listModels()).filter(f => f.kind === 'lora' && !f.words), mine = all.filter(f => mayWrite(sideOf(f.file)));
    return [mine, all.length - mine.length];
  }
  async function findRun() {
    const my = look = { busy: true, done: 0, total: 0, error: '', found: [] };
    try {
      const [files] = await wordless(); my.total = files.length;
      my.found = await findWords({ files, cache: loadUpd(), hash: hashFile, save: saveUpd, progress: i => { my.done = i; }, stopped: () => look !== my || incognito(),
        versionsOf: async shas => { const r = await getJson(API + 'model-versions/by-hash', '', JSON.stringify(shas)); return Array.isArray(r) ? r : []; },
        modelsOf: async ids => (await getJson(`${API}models?${new URLSearchParams({ ids: ids.join(','), limit: '100', nsfw: 'true' })}`)).items || [] });
    } catch (e) { my.error = e.message; } finally { my.busy = false; }
  }
  // A .json that would lose something by being written again is left alone: not UTF-8, not one object, a whole number too big for JavaScript.
  const whole = buf => {
    const j = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buf), (k, v) => { if (Number.isInteger(v) && !Number.isSafeInteger(v)) throw new Error('too big'); return v; });
    if (!j || typeof j !== 'object' || Array.isArray(j)) throw new Error('not an object'); return j;
  };
  function putWords(f, words) { // into the LoRA's .json: made when there is none, else only what is missing in it is filled in
    if (!f || !fs.existsSync(f.file)) throw new Error('the file is gone');
    const side = sideOf(f.file), name = path.basename(side), tmp = side + '.tmp'; let old = {};
    if (!mayWrite(side)) throw new Error('it is in a folder outside Forge’s own');
    if (words.length > 20000) throw new Error('that is too much text');
    if (fs.existsSync(side)) try { old = whole(fs.readFileSync(side)); } catch { throw new Error(`${name} can’t be read, so it was left alone`); }
    const has = String(old['activation text'] || '').trim(); if (has === words) return;
    if (has) throw new Error('it has other trigger words by now');
    const it = look?.found.find(x => x.f.file === f.file && x.f.size === f.size && x.f.mtime === f.mtime), from = words === it?.words.join(', ') ? it.from : ''; // what CivitAI said about this very file
    try { fs.writeFileSync(tmp, JSON.stringify({ ...(it?.v && sideFor(it.v, it.sha, { words: [], from })), ...old, 'activation text': words }, null, 4)); fs.renameSync(tmp, side); }
    catch (e) { fs.rmSync(tmp, { force: true }); throw new Error(`${name} can’t be written (${e.code || e.message})`); }
  }
  async function saveWords(items) { // the files are looked for again: Studio may have been started again since the look-up
    const files = new Map((await listModels()).filter(f => f.kind === 'lora').map(f => [f.rel, f])), failed = []; let saved = 0;
    if (blocked()) throw Object.assign(new Error(blocked()), { code: 409 });
    for (const x of Array.isArray(items) ? items : []) {
      const words = String(x?.words || '').split(/[,\n]/).map(w => w.replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim()).filter(Boolean).join(', '); if (!words) continue; // a new line is a comma too
      try { putWords(files.get(x.rel), words); saved++; } catch (e) { failed.push({ rel: x.rel, why: e.message }); }
    }
    disk = null; return { saved, failed };
  }

  // ---------- routes under /studio/civitai/ ----------
  const PARAMS = { query: 1, types: 1, baseModels: 1, sort: 1, period: 1, cursor: 1, checkpointType: 1 };
  const PIC_PARAMS = { sort: 1, period: 1, cursor: 1, modelId: 1, modelVersionId: 1, username: 1, imageId: 1 };
  // One resource of a feed picture ({ versionId } or { hash }) as CivitAI knows it, and whether it is on disk: installedName is the
  // name Forge knows it by (a LoRA's <lora:…> name). files: the version's file names without ending (a prompt's tag may use one).
  async function resource(it, have) {
    const id = Number(it?.versionId), h = String(it?.hash || '').replace(/[^0-9a-f]/gi, '');
    let v = null;
    try { v = id > 0 ? await cached(`${API}model-versions/${id}`, 864e5) : h.length >= 8 ? await cached(`${API}model-versions/by-hash/${h}`, 864e5) : null; }
    catch (e) { if (e.status === 404) return { none: true }; return { error: e.message }; }
    if (!v?.id) return { none: true };
    const type = v.model?.type, files = v.files || [], stem = n => String(n || '').replace(/\.[^.]+$/, '');
    const sha = files.map(f => (f.hashes?.SHA256 || '').toUpperCase()).find(x => x && have.bySha.has(x)), on = files.find(f => onDisk(have, f, type));
    const get = pickFile(files, h), usable = !!get && !!safeName(get.name, type); // the one to download, and where it goes
    return { modelId: v.modelId, versionId: v.id, name: v.model?.name || '', version: v.name || '', type, baseModel: v.baseModel || '', installed: !!(sha || on),
      ...(usable && { file: { id: get.id, name: get.name, sizeKB: get.sizeKB }, folder: folderOf(get, type) || '' }),
      installedName: sha ? have.bySha.get(sha) : on ? stem(safeName(on.name, type)) : '', files: files.map(f => stem(f.name)).filter(Boolean) };
  }
  route.busy = () => !!busy || !!look?.busy; // server.mjs: no rename while files are being read
  route.forget = () => { disk = null; }; // server.mjs: a model file was deleted or renamed, so the disk scan is stale
  return route;
  async function route(url, req, body) {
    const p = url.pathname.slice('/studio/civitai/'.length);
    if (p === 'updates' && req.method === 'GET') { // the state; also starts the daily run (at most one try an hour)
      const c = loadUpd(), now = Date.now();
      if (canAuto() && !busy && now - (c.checked || 0) > DAY && now - (c.tried || 0) > 36e5) runCheck();
      const have = new Set((await listModels()).map(f => f.rel.toLowerCase()));
      return { enabled: canAuto(), checked: c.checked || null, busy, error: c.error || '', items: Object.fromEntries(Object.entries(c.items || {}).filter(([k]) => have.has(k))) };
    }
    if (p === 'updates' && req.method === 'POST') {
      const op = JSON.parse(body || '{}').op;
      if (op === 'stop') { stopping = true; return { ok: true }; }
      if (op !== 'check') throw Object.assign(new Error('Unknown request'), { code: 400 });
      if (incognito()) throw Object.assign(new Error('Off while incognito'), { code: 409 });
      if (!canAuto()) throw Object.assign(new Error('Switch “Look for new versions” on first'), { code: 409 });
      runCheck(); return { ok: true };
    }
    if (/^model\/\d+$/.test(p)) return slim(await cached(API + 'models/' + p.split('/')[1]), url.searchParams.get('mature') === '1', await installed()); // a badge's model, for its details
    if (p === 'models') {
      const q = new URLSearchParams({ limit: '24' }), mature = url.searchParams.get('mature') === '1';
      for (const [k, val] of url.searchParams) if (PARAMS[k] && val) for (const v of k === 'types' ? val.split(',') : [val]) q.append(k, v.trim().slice(0, 200)); // CivitAI wants types repeated
      q.set('nsfw', String(mature));
      const avail = url.searchParams.get('avail'); if (avail === 'early') q.set('earlyAccess', 'true'); // CivitAI filters early access itself; "free" and the license it can't, so those are done here
      const lic = LICENSE_FILTERS[url.searchParams.get('lic')] || null;
      const keep = m => (mature || !m.nsfw) && !(avail === 'free' && m.hasActivePaidAccess) && (!lic || lic(license(m)));
      const have = await installed(), items = []; let next = null;
      for (let i = 0; i < 4; i++) { // a filter done here can thin a page out: fetch the next page(s) too until there is something to show
        const r = await cached(`${API}models?${q}`);
        items.push(...(r.items || []).filter(keep).map(m => slim(m, mature, have))); next = r.metadata?.nextCursor || null;
        if (!next || items.length >= 12 || (avail !== 'free' && !lic)) break;
        q.set('cursor', next);
      }
      return { items, next };
    }
    if (/^version\/\d+$/.test(p)) { // the example settings of a version's preview pictures
      const v = await cached(`${API}model-versions/${p.split('/')[1]}`), mature = url.searchParams.get('mature') === '1';
      return { images: (v.images || []).filter(i => mature || !isMature(i)).map(i => ({ ...slimImg(i), meta: i.meta || null })) };
    }
    if (p === 'images') { // the Pictures feed: anonymous, like all browsing; mature pictures only when asked for, and filtered here in any case
      const mature = url.searchParams.get('mature') === '1', q = new URLSearchParams({ limit: '60', withMeta: 'true', browsingLevel: mature ? '31' : '3' });
      for (const [k, val] of url.searchParams) if (PIC_PARAMS[k] && val) q.set(k, val.trim().slice(0, 200));
      const items = []; let next = null;
      for (let i = 0; i < 3; i++) { // a page can come back thin (videos, mature ones left out): the next page too, until there is something to show
        const r = await cached(`${API}images?${q}`, 180e3, slimPage);
        items.push(...r.items.filter(x => mature || !isMature(x))); next = r.next;
        if (!next || items.length >= 12) break;
        q.set('cursor', next);
      }
      return { items, next };
    }
    if (p === 'resources' && req.method === 'POST') { // { items: [{ versionId } | { hash }] }, 20 at most → { items: [one answer each, in order] }
      const list = JSON.parse(body || '{}').items; if (!Array.isArray(list)) throw Object.assign(new Error('Nothing to look up'), { code: 400 });
      const have = await installed();
      return { items: await Promise.all(list.slice(0, 20).map(it => resource(it, have))) };
    }
    if (p === 'words') { // GET: how many LoRAs have none, the running look-up or what it found; POST { op: 'find' | 'stop' | 'save', items: [{ rel, words }] }
      const b = req.method === 'POST' ? JSON.parse(body || '{}') : {};
      if (b.op === 'stop') { look = null; return { ok: true }; } // in incognito too
      if (incognito()) throw Object.assign(new Error('Off while incognito: the words are saved next to your LoRAs'), { code: 409 });
      if (b.op === 'find') { if (!look?.busy) findRun(); return { ok: true }; }
      if (b.op === 'save') return saveWords(b.items);
      if (look?.busy) return { busy: true, done: look.done, total: look.total };
      const [mine, outside] = await wordless();
      return { missing: mine.length, outside, error: look?.error || '', found: (look?.found || []).map(x => ({ rel: x.f.rel, name: nameOf(x.f.file), words: x.words.join(', '), from: x.from, none: x.none, url: x.v ? pageOf(x.v) : '' })) };
    }
    if (p === 'enums') return cached(`${API}enums`, 864e5);
    if (p === 'have' && req.method === 'POST') { const have = await installed(), list = JSON.parse(body); return (Array.isArray(list) ? list : []).filter(m => m && typeof m === 'object').map(m => remark(m, have)); }
    if (p === 'notes') { // a checkpoint by its hash (modelnotes.js); null when CivitAI has no such file
      const h = String(url.searchParams.get('hash') || '').replace(/[^0-9a-f]/gi, ''); if (h.length < 8) return { none: true };
      try { return notesFrom(await cached(`${API}model-versions/by-hash/${h}`, 864e5)) || { none: true }; } catch (e) { if (/\b404\b|not found/i.test(e.message)) return { none: true }; throw e; }
    }
    if (p === 'downloads' && req.method === 'GET') return [...jobs.values()].map(view);
    if (p === 'download' && req.method === 'POST') return start(JSON.parse(body));
    if (p === 'cancel' && req.method === 'POST') { cancel(JSON.parse(body).id); return { ok: true }; }
    return null;
  }
}
