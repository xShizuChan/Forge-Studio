// Installs an extension that one of Studio's panels needs into Forge's extensions folder (the "Install …" button on a
// panel this Forge lacks). Only the extensions listed here, each from its official GitHub repository. The only thing it
// writes in Forge's folder is one new folder inside extensions\, made when the user asks for it.
import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import { execFile, spawnSync } from 'node:child_process';

// Panel id (data-sec in index.html) → the extension's official repository. The folder is named after the repository.
export const EXTENSIONS = {
  adetailer: { name: 'ADetailer', repo: 'Haoming02/ADetailer-Neo', about: 'finds faces and hands after the picture is made and redraws them in more detail' },
  dynprompts: { name: 'Dynamic Prompts', repo: 'adieyal/sd-dynamic-prompts', about: 'makes {a|b|c} pick one choice per picture and __name__ pick a line from a wildcard file' },
  couple: { name: 'Forge Couple', repo: 'Haoming02/sd-forge-couple', about: 'gives each part of the picture its own prompt, so two characters don’t mix' },
  layerdiffuse: { name: 'LayerDiffuse', repo: 'lllyasviel/sd-forge-layerdiffuse', about: 'makes pictures with a see-through background' },
  detaildaemon: { name: 'Detail Daemon', repo: 'muerrilla/sd-webui-detail-daemon', about: 'adds fine detail (or takes it away) during sampling' },
  rembg: { name: 'Rembg', repo: 'AUTOMATIC1111/stable-diffusion-webui-rembg', about: 'cuts the background out of a picture (Remove background)' },
  tagger: { name: 'WD14 Tagger', repo: 'hirorohi03/stable-diffusion-webui-wd14-tagger', about: 'looks at a picture and lists what is in it as tags',
    warn: 'Heads-up: this extension asks for an older version of a helper package (OpenCV) than this Forge uses. Forge puts its own version back every time it starts, so starting Forge can take longer while the tagger is installed. To undo, delete the folder named above and restart Forge.' },
};
// A GitHub repository address as the index has it → where it goes and how it is fetched; null for anything else.
export function repoFrom(url) {
  const m = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i.exec(String(url || '').trim());
  if (!m || m[1] === '.' || m[1] === '..' || m[2] === '.' || m[2] === '..') return null;
  const repo = `${m[1]}/${m[2]}`;
  return { repo, folder: m[2], url: `https://github.com/${repo}.git`, zipPath: `/${repo}/zip/HEAD` };
}
export function extInfo(id) {
  if (typeof id !== 'string' || !Object.hasOwn(EXTENSIONS, id)) return null;
  const x = EXTENSIONS[id], folder = x.repo.split('/')[1];
  return { id, ...x, folder, url: `https://github.com/${x.repo}.git`, zipPath: `/${x.repo}/zip/HEAD` };
}
// The folder this extension already has in extensions\, if any: the repository's name, also with a suffix such as "-main"
// (what unpacking GitHub's zip by hand makes).
export function presentAs(names, folder) {
  const f = folder.toLowerCase();
  return names.find(n => n.toLowerCase() === f || n.toLowerCase().startsWith(f + '-')) || '';
}

const ZIP_MAX = 100e6, CLONE_MS = 5 * 60e3, DOWNLOAD_MS = 5 * 60e3, UNPACK_MS = 2 * 60e3;
const TAR = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'); // Windows' own bsdtar: refuses ".." and absolute paths
const GIT_ENV = { ...process.env, GIT_TERMINAL_PROMPT: '0' };
const no = (msg, code = 409) => { throw Object.assign(new Error(msg), { code }); };
const hasGit = () => { const r = spawnSync('git', ['--version'], { windowsHide: true, timeout: 10e3, env: GIT_ENV }); return !r.error && r.status === 0; };
const dirs = d => fs.readdirSync(d, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name);

let busy = null; // one install at a time: the id being installed
const done = new Set(); // installed by this run of Studio: Forge loads them at its next start

function run(cmd, args, ms, env) {
  return new Promise((ok, bad) => execFile(cmd, args, { windowsHide: true, timeout: ms, env, maxBuffer: 4e6 }, (e, _out, err) => {
    if (!e) return ok();
    const why = e.killed ? 'it took too long' : String(err || e.message).trim().split(/\r?\n/).filter(Boolean).pop() || e.message;
    bad(new Error(`${path.basename(cmd)} failed: ${why}`));
  }));
}
// GitHub's zip of the default branch: codeload.github.com only, https, status 200 only, no redirect followed, size capped.
function download(p, file) {
  return new Promise((ok, bad) => {
    const out = fs.createWriteStream(file); let n = 0;
    const req = https.get({ host: 'codeload.github.com', path: p, headers: { 'user-agent': 'forge-studio' } }, res => {
      if (res.statusCode !== 200) { res.resume(); return req.destroy(new Error(`GitHub answered ${res.statusCode}`)); }
      if (+res.headers['content-length'] > ZIP_MAX) return req.destroy(new Error('the download is too big'));
      res.on('data', c => { if ((n += c.length) > ZIP_MAX) req.destroy(new Error('the download is too big')); });
      res.pipe(out);
      out.on('finish', () => out.close(e => e ? bad(e) : ok()));
    });
    const t = setTimeout(() => req.destroy(new Error('the download took too long')), DOWNLOAD_MS);
    req.setTimeout(30e3, () => req.destroy(new Error('GitHub stopped answering')));
    req.on('error', e => { out.destroy(); bad(new Error('Download failed: ' + e.message)); });
    req.on('close', () => clearTimeout(t));
  });
}

// What the page shows: which extensions are listed, where they would go, and what is being or was installed.
export function installState(forgeDir) {
  const ext = path.join(forgeDir, 'extensions');
  let names = []; try { names = dirs(ext); } catch {}
  const list = Object.fromEntries(Object.keys(EXTENSIONS).map(id => { const x = extInfo(id); return [id, { name: x.name, repo: x.repo, folder: x.folder, about: x.about, warn: x.warn, present: presentAs(names, x.folder) }]; }));
  return { dir: ext, busy, done: [...done], list };
}

// git clone when git is on PATH, else GitHub's zip unpacked with tar.exe. Both go into a temporary folder inside extensions\
// first and are renamed into place at the end, so a failure leaves nothing behind.
export async function installExtension(id, forgeDir) {
  const x = extInfo(id); if (!x) no('Unknown extension', 400);
  return installRepo(x, forgeDir, id);
}
// One from the Extensions tab: its address must be in Forge Neo's index (checked by the route), and a GitHub one.
export async function installFromIndex(url, forgeDir) {
  const r = repoFrom(url), e = (index.data?.extensions || []).find(e => e.url === String(url || '').trim());
  if (!r || !e) no('That extension is not in the list', 400);
  return installRepo({ ...r, name: e.name }, forgeDir, e.url);
}
async function installRepo(x, forgeDir, id) {
  if (busy) no('Another extension is being installed: wait until it is finished');
  const ext = path.join(forgeDir, 'extensions'), dest = path.join(ext, x.folder);
  if (!fs.statSync(ext, { throwIfNoEntry: false })?.isDirectory()) no(`Forge’s folder has no extensions folder (${ext})`);
  const have = presentAs(dirs(ext), x.folder);
  if (have) no(`${x.name} is already in ${path.join(ext, have)}. If Forge doesn’t show it, restart Forge, or check that it is switched on in Forge’s Extensions tab.`);
  busy = id;
  let tmp = '';
  try {
    tmp = fs.mkdtempSync(path.join(ext, '.studio-install-'));
    let src, how;
    if (hasGit()) {
      how = 'git'; src = path.join(tmp, x.folder);
      await run('git', ['clone', '--depth', '1', '--', x.url, src], CLONE_MS, GIT_ENV);
    } else {
      how = 'zip';
      if (!fs.existsSync(TAR)) no('Windows’ tar.exe is missing, and git is not installed: install Git for Windows, then try again');
      const zip = path.join(tmp, 'download.zip'), out = path.join(tmp, 'unpacked');
      await download(x.zipPath, zip);
      fs.mkdirSync(out);
      await run(TAR, ['-xf', zip, '-C', out], UNPACK_MS);
      const top = dirs(out);
      if (top.length !== 1) no('The download did not hold one folder as expected');
      src = path.join(out, top[0]);
    }
    if (fs.existsSync(dest)) no(`${dest} appeared while installing: nothing was changed`);
    fs.renameSync(src, dest);
    done.add(id); if (id !== x.repo) done.add(x.url.replace(/\.git$/, ''));
    console.log(`Installed ${x.name} into ${dest} (${how})`);
    return { id, folder: dest, how };
  } finally {
    if (tmp) try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3 }); } catch (e) { console.error('Could not remove', tmp, e.message); }
    busy = null;
  }
}

// ---------- the Extensions tab: Forge Neo's own index (the list Forge's Extensions → Available tab loads) ----------
const INDEX_URL = process.env.WEBUI_EXTENSIONS_INDEX || 'https://raw.githubusercontent.com/eduardoabreu81/forge-neo-extensions/main/index.json';
const index = { data: null, at: 0 }; // kept an hour; the old copy is used when GitHub doesn't answer
function fetchIndex() {
  return new Promise((ok, bad) => {
    const req = https.get(INDEX_URL, { headers: { 'user-agent': 'forge-studio', accept: 'application/json' } }, res => {
      if (res.statusCode !== 200) { res.resume(); return bad(new Error(`GitHub answered ${res.statusCode}`)); }
      const chunks = []; res.on('data', c => chunks.push(c)); res.on('end', () => { try { ok(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { bad(new Error('The list could not be read')); } });
    });
    req.on('error', bad); req.setTimeout(30e3, () => req.destroy(new Error('GitHub did not answer in time')));
  });
}
// { tags, dir, busy, items: [{ name, url, description, tags, stars, added, updated, folder, present, done }] }
export async function extensionIndex(forgeDir) {
  if (!index.data || Date.now() - index.at > 36e5) {
    try { index.data = await fetchIndex(); index.at = Date.now(); } catch (e) { if (!index.data) no('Could not load the extension list: ' + e.message, 502); }
  }
  const ext = path.join(forgeDir, 'extensions'); let names = []; try { names = dirs(ext); } catch {}
  const items = (index.data.extensions || []).map(e => {
    const r = repoFrom(e.url); if (!r) return null; // only GitHub ones can be installed from here
    return { name: e.name, url: e.url, description: e.description || e.github_description || '', tags: e.tags || [], stars: e.stars || 0, added: e.added || '', updated: (e.commit_time || '').slice(0, 10), folder: r.folder, present: presentAs(names, r.folder), done: done.has(e.url) };
  }).filter(Boolean);
  const known = new Set(items.map(i => i.present.toLowerCase()).filter(Boolean));
  const others = names.filter(n => !known.has(n.toLowerCase()) && !n.startsWith('.')); // folders in extensions\ that are not in the list
  return { tags: index.data.tags || {}, dir: ext, busy, items, others };
}
