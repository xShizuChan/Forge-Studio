// Forge Studio: CivitAI browser (server side). Proxies CivitAI's public REST API (search, filters, cursor paging, a short
// in-memory cache), and downloads a model file straight into the right Forge models folder, with a sidecar .json and a
// preview picture next to it. Node stdlib only. The API key, if set, is sent only to civitai.com itself.
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { execFile } from 'node:child_process';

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
export function safeName(name, type) {
  let n = String(name || '').split(/[\\/]/).pop().normalize('NFC').replace(/[<>:"|?*\x00-\x1f]/g, '_').replace(/[. ]+$/, '').trim();
  const ext = path.extname(n).toLowerCase();
  if (!extsFor(type).includes(ext)) return null;
  let stem = n.slice(0, -ext.length).replace(/^[. ]+/, '');
  if (!stem || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(stem)) stem = '_' + stem;
  return stem.slice(0, 150) + ext;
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
// Pictures CivitAI rates PG or PG-13 (nsfwLevel 1 and 2) count as SFW, like CivitAI's own SFW filter.
export const isMature = img => (+img?.nsfwLevel || 0) > 2;

// ---------- CivitAI requests ----------
function get(u, key, hops = 0) { // GET with redirects checked hop by hop; the key goes to civitai.com only, as a header
  return new Promise((ok, bad) => {
    if (!allowedUrl(u)) return bad(new Error('Not a CivitAI address'));
    const host = new URL(u).hostname.toLowerCase();
    const req = https.get(u, { headers: { 'user-agent': 'ForgeStudio/1.0', accept: '*/*', ...(key && host === 'civitai.com' && { authorization: `Bearer ${key}` }) } }, res => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        res.resume();
        if (hops >= 5) return bad(new Error('Too many redirects'));
        let next; try { next = new URL(res.headers.location, u).href; } catch { return bad(new Error('CivitAI sent a bad redirect')); }
        return get(next, key, hops + 1).then(ok, bad);
      }
      ok(Object.assign(res, { req }));
    });
    req.on('error', bad);
    req.setTimeout(30000, () => req.destroy(new Error('CivitAI did not answer in time')));
  });
}
async function getJson(u, key) {
  const res = await get(u, key), chunks = [];
  for await (const c of res) chunks.push(c);
  const text = Buffer.concat(chunks).toString('utf8');
  let j; try { j = JSON.parse(text); } catch { j = null; }
  if (res.statusCode >= 400 || !j) throw new Error(res.statusCode === 401 ? 'CivitAI says the API key is wrong or missing' : `CivitAI ${res.statusCode}: ${(j?.error?.message || j?.error || text).toString().slice(0, 200)}`);
  return j;
}
const cache = new Map(); // url -> { at, data }: CivitAI's own edge cache is 5 minutes, so 3 here is plenty
async function cached(u, ttl = 180e3) {
  const c = cache.get(u); if (c && Date.now() - c.at < ttl) return c.data;
  const data = await getJson(u); // browsing is anonymous: no key, so nothing personal is cached
  cache.set(u, { at: Date.now(), data });
  if (cache.size > 200) cache.delete(cache.keys().next().value);
  return data;
}

// ---------- what is already on disk (for "Installed ✓") ----------
// forgeDir: a function (Forge's folder is a setting that can change while Studio runs), read on every use.
export function setup({ forgeDir, forge, getKey }) {
  const dirOf = sub => sub === 'wildcards' ? path.join(forgeDir(), 'extensions', 'sd-dynamic-prompts', 'wildcards') : path.join(forgeDir(), 'models', sub);
  let disk = null;
  async function installed() { // { names: Set(lower-case file names), shas: Set(upper-case sha256) }; .part files never count
    if (disk && Date.now() - disk.at < 30e3 && disk.dir === forgeDir()) return disk;
    const names = new Set(), shas = new Set();
    const walk = (dir, depth) => {
      let list; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const e of list) {
        if (e.isDirectory()) { if (depth < 3) walk(path.join(dir, e.name), depth + 1); continue; }
        const ext = path.extname(e.name).toLowerCase();
        if (MODEL_EXTS.includes(ext) || ext === '.zip') names.add(e.name.toLowerCase());
        else if (ext === '.json') try { const j = JSON.parse(fs.readFileSync(path.join(dir, e.name), 'utf8')); if (j?.civitai?.sha256) shas.add(String(j.civitai.sha256).toUpperCase()); } catch {}
      }
    };
    const dir = forgeDir();
    [...new Set(Object.values(FOLDERS))].forEach(sub => walk(dirOf(sub), 0));
    try { for (const m of await forge('GET', '/sdapi/v1/sd-models')) if (m.sha256) shas.add(m.sha256.toUpperCase()); } catch {} // Forge offline: names only
    return disk = { at: Date.now(), dir, names, shas };
  }

  // Only what the page shows, with mature pictures left out unless asked for, and each file marked if it's on disk.
  const slimImg = i => ({ url: i.url, type: i.type, nsfwLevel: i.nsfwLevel, w: i.width, h: i.height });
  function slim(m, mature, have) {
    const isIn = f => have.names.has((safeName(f.name, m.type) || '').toLowerCase()) || (f.hashes?.SHA256 && have.shas.has(f.hashes.SHA256.toUpperCase()));
    const versions = (m.modelVersions || []).map(v => ({
      id: v.id, name: v.name, baseModel: v.baseModel, publishedAt: v.publishedAt, trainedWords: v.trainedWords || [], description: v.description || '',
      downloads: v.stats?.downloadCount || 0,
      images: (v.images || []).filter(i => mature || !isMature(i)).map(slimImg),
      files: (v.files || []).filter(f => safeName(f.name, m.type)).map(f => ({ id: f.id, name: f.name, sizeKB: f.sizeKB, type: f.type, primary: !!f.primary,
        format: f.metadata?.format, fp: f.metadata?.fp, size: f.metadata?.size, sha256: f.hashes?.SHA256 || '', installed: !!isIn(f),
        scan: f.virusScanResult === 'Danger' || f.pickleScanResult === 'Danger' ? 'danger' : '' })),
    }));
    return { id: m.id, name: m.name, type: m.type, nsfw: !!m.nsfw, creator: m.creator?.username || '', tags: m.tags || [], description: m.description || '',
      stats: { downloads: m.stats?.downloadCount || 0, likes: m.stats?.thumbsUpCount || 0, comments: m.stats?.commentCount || 0 },
      folder: FOLDERS[m.type] || null, installed: versions.some(v => v.files.some(f => f.installed)), versions };
  }

  // ---------- downloads: at most 2 at a time, the rest wait ----------
  const jobs = new Map(); let seq = 0;
  const MAX = 2, running = () => [...jobs.values()].filter(j => j.state === 'downloading').length;
  const view = j => ({ id: j.id, name: j.name, model: j.model, folder: j.folder, note: j.note, state: j.state, got: j.got, total: j.total, speed: j.speed, error: j.error, file: j.file });
  function pump() { for (const j of jobs.values()) if (j.state === 'waiting' && running() < MAX) run(j); }

  async function start({ versionId, fileId, mature }) {
    versionId = Number(versionId); fileId = Number(fileId);
    if (!(versionId > 0) || !(fileId > 0)) throw new Error('Pick a file');
    // Ask CivitAI again rather than trusting the page: the type, file name, size and hash come from CivitAI itself.
    const v = await getJson(`${API}model-versions/${versionId}`, getKey());
    const f = (v.files || []).find(x => x.id === fileId); if (!f) throw new Error('That file is not in this version');
    if (f.virusScanResult === 'Danger' || f.pickleScanResult === 'Danger') throw new Error('CivitAI flagged this file as unsafe');
    const sub = f.type === 'VAE' ? 'VAE' : FOLDERS[v.model?.type];
    if (!sub) throw new Error(`Studio can't put a ${v.model?.type || 'file of this type'} into Forge`);
    const wild = sub === 'wildcards';
    const name = safeName(f.name, v.model?.type); if (!name) throw new Error(wild ? 'That is not a wildcard file (.txt, .yaml, .zip…)' : 'That file is not a model file (.safetensors, .ckpt…)');
    const dir = dirOf(sub), dest = path.join(dir, name);
    if (!inside(forgeDir(), dir) || !inside(dir, dest)) throw new Error('Bad file name');
    if (wild && !fs.existsSync(path.dirname(dir))) throw new Error('Install the Dynamic Prompts extension in Forge first');
    if (fs.existsSync(dest)) throw Object.assign(new Error(`${name} is already in Forge's ${sub} folder`), { code: 409 });
    if ([...jobs.values()].some(j => j.dest === dest && ['waiting', 'downloading'].includes(j.state))) throw new Error('Already downloading that file');
    const url = f.downloadUrl || v.downloadUrl; if (!allowedUrl(url)) throw new Error('Not a CivitAI download address');
    const j = { id: ++seq, name, model: v.model?.name || '', folder: sub, dir, dest, part: dest + '.part', url, sha: (f.hashes?.SHA256 || '').toUpperCase(),
      total: Math.round((f.sizeKB || 0) * 1024), got: 0, speed: 0, state: 'waiting', v, mature: !!mature };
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
      if (res.statusCode === 401 || res.statusCode === 403) throw new Error('CivitAI wants an API key for this download: add yours in Settings');
      if (res.statusCode >= 400) throw new Error(`CivitAI ${res.statusCode}`);
      if (/text\/html|application\/json/.test(res.headers['content-type'] || '')) throw new Error('CivitAI sent a page instead of the file (log in or add an API key in Settings)');
      const expect = +res.headers['content-length'] || 0; j.total = expect || j.total;
      const hash = crypto.createHash('sha256'); let t0 = Date.now(), g0 = 0;
      // pipeline: a write error (disk full, say) or a dropped connection fails the job instead of waiting forever
      await pipeline(res, async function* (src) {
        for await (const c of src) {
          if (j.state !== 'downloading') throw new Error('Cancelled');
          hash.update(c); j.got += c.length;
          const now = Date.now(); if (now - t0 > 1000) { j.speed = Math.round((j.got - g0) / ((now - t0) / 1000)); t0 = now; g0 = j.got; }
          yield c;
        }
      }, out);
      if (!out.closed) await new Promise(ok => out.once('close', ok)); // the file must be closed before it is renamed
      if (j.state !== 'downloading') throw new Error('Cancelled');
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
      if (j.state === 'downloading') { j.state = 'failed'; j.error = e.message; } // cancel() already set "cancelled"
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
  async function extras(j) {
    const v = j.v, stem = j.dest.slice(0, -path.extname(j.dest).length);
    const side = stem + '.json';
    if (!fs.existsSync(side)) fs.writeFileSync(side, JSON.stringify({
      description: `${v.model?.name || ''}${v.name ? ` (${v.name})` : ''}`.trim(), 'sd version': sdVersion(v.baseModel),
      'activation text': (v.trainedWords || []).flatMap(w => w.split(',')).map(w => w.trim()).filter(Boolean).join(', '), 'preferred weight': 0, 'negative text': '',
      notes: `From CivitAI: https://civitai.com/models/${v.modelId}?modelVersionId=${v.id}`,
      civitai: { modelId: v.modelId, modelVersionId: v.id, baseModel: v.baseModel, type: v.model?.type, sha256: j.sha },
    }, null, 4), { flag: 'wx' });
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
    if (j.state === 'waiting' || j.state === 'downloading') { j.state = 'cancelled'; j.res?.destroy(new Error('Cancelled')); }
    else jobs.delete(j.id); // a finished row: "clear"
  }

  // ---------- routes under /studio/civitai/ ----------
  const PARAMS = { query: 1, types: 1, baseModels: 1, sort: 1, period: 1, cursor: 1 };
  return async function route(url, req, body) {
    const p = url.pathname.slice('/studio/civitai/'.length);
    if (p === 'models') {
      const q = new URLSearchParams({ limit: '24' }), mature = url.searchParams.get('mature') === '1';
      for (const [k, val] of url.searchParams) if (PARAMS[k] && val) for (const v of k === 'types' ? val.split(',') : [val]) q.append(k, v.trim().slice(0, 200)); // CivitAI wants types repeated
      q.set('nsfw', String(mature));
      const [r, have] = await Promise.all([cached(`${API}models?${q}`), installed()]);
      return { items: (r.items || []).filter(m => mature || !m.nsfw).map(m => slim(m, mature, have)), next: r.metadata?.nextCursor || null };
    }
    if (/^version\/\d+$/.test(p)) { // the example settings of a version's preview pictures
      const v = await cached(`${API}model-versions/${p.split('/')[1]}`), mature = url.searchParams.get('mature') === '1';
      return { images: (v.images || []).filter(i => mature || !isMature(i)).map(i => ({ ...slimImg(i), meta: i.meta || null })) };
    }
    if (p === 'enums') return cached(`${API}enums`, 864e5);
    if (p === 'downloads' && req.method === 'GET') return [...jobs.values()].map(view);
    if (p === 'download' && req.method === 'POST') return start(JSON.parse(body));
    if (p === 'cancel' && req.method === 'POST') { cancel(JSON.parse(body).id); return { ok: true }; }
    return null;
  };
}
