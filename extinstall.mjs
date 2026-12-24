// Installs an extension that one of Studio's panels needs into Forge's extensions folder (the "Install …" button on a
// panel this Forge lacks). Only the extensions listed here, each from its GitHub repository. The only thing it writes in
// Forge's folder is one new folder inside extensions\ (Rembg: packages in Forge's Python), made when the user asks for it.
import fs from 'node:fs';
import path from 'node:path';
import https from 'node:https';
import { execFile, spawnSync } from 'node:child_process';

// LayerDiffuse hands its model over in a form Forge Neo doesn't read anymore: every picture with it ends in an error (its author has stopped).
// So this goes at the end of its script, and its calls go here.
const LAYER = `

# Added by Forge Studio: hands the model over in the form Forge Neo reads
def load_frozen_patcher(unet, filename, state_dict, strength):
    try:
        from modules_forge.packages.comfy.weight_adapter import LoRAAdapter
    except ImportError:  # another Forge, which reads the old form
        return unet.load_frozen_patcher(filename, state_dict, strength)
    parts = {}
    for k, w in state_dict.items():
        key, kind, i = k.split('::')
        parts.setdefault(key, (kind, {}))[1][int(i)] = w
    patches = {k: LoRAAdapter(set(), (v[0], v[1], None, None, None, None)) if kind == 'lora' else (kind, (v[0],)) for k, (kind, v) in parts.items()}
    unet.add_patches(filename=filename, patches=patches, strength_patch=float(strength), strength_model=1.0)
`;
// Panel id (data-sec in index.html) → the repository whose version loads in Forge Neo. The folder is named after the repository. keep: what
// users put in that folder themselves, taken along when it is installed again. mend: [file, what to replace, with what, what to add at its end].
export const EXTENSIONS = {
  adetailer: { name: 'ADetailer', repo: 'Haoming02/ADetailer-Neo', about: 'finds faces and hands after the picture is made and redraws them in more detail' },
  dynprompts: { name: 'Dynamic Prompts', repo: 'abzaloff/sd-dynamic-prompts', keep: 'wildcards', about: 'makes {a|b|c} pick one choice per picture and __name__ pick a line from a wildcard file' },
  couple: { name: 'Forge Couple', repo: 'Haoming02/sd-forge-couple', about: 'gives each part of the picture its own prompt, so two characters don’t mix' },
  layerdiffuse: { name: 'LayerDiffuse', repo: 'lllyasviel/sd-forge-layerdiffuse', about: 'makes pictures with a see-through background',
    mend: ['scripts/forge_layerdiffusion.py', 'unet.load_frozen_patcher(', 'load_frozen_patcher(unet, ', LAYER],
    warn: 'Studio changes a few lines of it, because it does not work in Forge Neo as it is. With your first picture, Forge also downloads its model from huggingface.co (about 1 GB).' },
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
const same = (a, b) => a.toLowerCase() === b.toLowerCase();
// The folder an extension already has in extensions\, if any: the one cloned from its repository (from(folder): repoOf), else one named like it,
// also with a suffix such as "-main" (GitHub's zip unpacked by hand; a clone named like that is another extension: adetailer-ultimate).
export function presentAs(names, { repo, folder }, from = () => '') {
  return names.find(n => same(from(n), repo)) || names.find(n => same(n, folder)) || names.find(n => !from(n) && n.toLowerCase().startsWith(folder.toLowerCase() + '-')) || '';
}
// The GitHub repository ("owner/name") a folder came from: git's note, or Studio's own in a copy it unpacked from a zip; '' for one unpacked by
// hand. Two extensions can have the same folder name.
const FROM = '.from-github';
const repoOf = dir => { for (const f of [path.join('.git', 'config'), FROM]) try { return repoFrom(/^\s*url\s*=\s*(\S+)/m.exec(fs.readFileSync(path.join(dir, f), 'utf8'))?.[1])?.repo || ''; } catch {} return ''; };
// Its script as it came, which Forge Neo can't use (mend above)? Not one that somebody repaired, nor in a Forge that reads the old form (again). And the repair itself.
const NEW_FORM = /LoRAAdapter|weight_adapter/, read = (...p) => fs.readFileSync(path.join(...p), 'utf8');
const unmended = (dir, [file, was]) => { try { return read(dir, file).includes(was) && !fs.readdirSync(dir, { recursive: true }).some(f => f.endsWith('.py') && NEW_FORM.test(read(dir, f))); } catch { return false; } };
const newForm = forgeDir => { try { return fs.existsSync(path.join(forgeDir, 'modules_forge', 'packages', 'comfy', 'weight_adapter')) && !NEW_FORM.test(read(forgeDir, 'backend', 'patcher', 'unet.py')); } catch { return false; } };
export function mend(dir, m) { if (unmended(dir, m)) { fs.writeFileSync(path.join(dir, m[0]), read(dir, m[0]).replace(/\r\n/g, '\n').replaceAll(m[1], m[2]).trimEnd() + '\n' + m[3]); } }
// What went wrong with an extension, from Forge's log: { folder: { why: a sentence, net: no connection } }. Its installer's mistake, else the line its script stopped on.
// Only what goes wrong while Forge starts: an error in the making of a picture ("Error running process: …") doesn't count.
const LOADING = /^\*\*\* (?=Error (?:running (?:install|preload)|loading|calling|creating|# failed|executing callback (?:app_started|before_ui|ui_)))/m;
export function loadErrors(log) {
  const out = {};
  for (const block of String(log || '').replace(/\r/g, '').split(LOADING).slice(1)) {
    const inst = /^Error running/.test(block), all = block.split(/^---$/m)[0].split('\n'), end = inst ? all.findIndex((l, i) => i && !l.startsWith('***')) : -1, lines = end < 0 ? all : all.slice(0, end); // an installer's lines all start with ***
    const dir = lines.map(l => /.*[\\/]extensions[\\/]([^\\/"]+)/.exec(l)?.[1]).find(Boolean)?.replace(/\.$/, '');
    if (!dir || out[dir]) continue;
    const last = re => lines.findLast(l => re.test(l))?.replace(/^(\*\*\*)?\s*(stderr: )?/, ''), net = inst && lines.some(l => /getaddrinfo failed|NewConnectionError|ConnectTimeout|Read timed out/.test(l));
    const say = (last(/^\*\*\* (stderr: )?ERROR: /) || last(/^(\*\*\*)?\s*[\w.]*(Error|Exception)\b/) || lines[0]).slice(0, 200);
    out[dir] = { net, why: net ? 'The packages it needs could not be downloaded: no connection to pypi.org. Forge tries again at every start.' : (inst ? 'Its installer reported a problem: ' : 'Forge could not load it: ') + say.replace(/[.\s]*$/, '.') }; // one whose installer failed may still work
  }
  return out;
}
// The background remover is a package in Forge's own Python (tools\smartselect.py uses it there), so Studio puts just that in. The Rembg
// extension can't anymore: it asks for 2.0.50, which has no version for Python 3.13. --no-deps: rembg's own list would replace Forge's Pillow.
const REMBG = [['pymatting==1.1.15', 'pooch==1.9.0', 'jsonschema'], ['--no-deps', 'rembg>=2.0.50,<=2.0.78']];
export const hasRembg = py => !!py && ['..', '.'].some(up => ['rembg', 'pymatting', 'pooch', 'jsonschema'].every(p => fs.existsSync(path.join(path.dirname(py), up, 'Lib', 'site-packages', p, '__init__.py'))));
async function addRembg(py) {
  if (!py) no('Forge’s Python was not found: start Forge once from Studio so it sets itself up', 424);
  for (const what of REMBG) try { await run(py, ['-I', '-m', 'pip', 'install', '--disable-pip-version-check', '--prefer-binary', ...what], CLONE_MS); }
  catch (e) { if (!/No module named pip/.test(e.message)) throw e; await run('uv', ['pip', 'install', '--python', py, ...what], CLONE_MS); } // a Python that uv set up may have no pip
  try { await run(py, ['-I', '-c', 'import onnxruntime, rembg'], CLONE_MS); } catch (e) { no(`Rembg is there now, but Forge’s Python can’t start it: ${e.message}`); } // as tools\smartselect.py does; rembg alone doesn’t say that onnxruntime is missing
}

const ZIP_MAX = 100e6, CLONE_MS = 5 * 60e3, DOWNLOAD_MS = 5 * 60e3, UNPACK_MS = 2 * 60e3;
const TAR = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'); // Windows' own bsdtar: refuses ".." and absolute paths
const gitEnv = () => ({ ...process.env, GIT_TERMINAL_PROMPT: '0' });
const no = (msg, code = 409) => { throw Object.assign(new Error(msg), { code }); };
const hasGit = () => { const r = spawnSync('git', ['--version'], { windowsHide: true, timeout: 10e3, env: gitEnv() }); return !r.error && r.status === 0; };
const dirs = d => fs.readdirSync(d).filter(n => { try { return fs.statSync(path.join(d, n)).isDirectory(); } catch { return false; } }); // a link to a folder counts, as it does for Forge
// Windows' virus scanner and search hold new files open for a moment, and a folder can't be renamed meanwhile: up to 10 s of patience.
const held = e => /^(EPERM|EBUSY|EACCES)$/.test(e.code);
async function move(from, to) { for (let n = 0; ; n++) try { return fs.renameSync(from, to); } catch (e) { if (n === 20 || !held(e)) throw e; await new Promise(ok => setTimeout(ok, 500)); } }

let busy = null; // one install at a time: the id being installed
async function once(id, go) { if (busy) no('Another extension is being installed: wait until it is finished'); busy = id; try { return await go(); } finally { busy = null; } }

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

// The folders in extensions\, and of(folder): what keeps the extension in it from working. from: the repository it came from. off: switched off in
// Forge's settings ('all': every added one is). wait: it came after this Forge started. why: whole sentences. again: false when another download
// would not help. forge (server.mjs forgeRun): the Forge that runs now.
function folders(forgeDir, forge) {
  const ext = path.join(forgeDir, 'extensions'), errs = loadErrors(forge.log), skip = /--skip-(?:install|prepare-environment)\b/.exec(forge.args || '')?.[0];
  let names = [], cfg = {}; try { names = dirs(ext); } catch {}
  try { cfg = JSON.parse(fs.readFileSync(path.join(forgeDir, 'config.json'), 'utf8')) || {}; } catch {}
  const off = cfg.disabled_extensions || [], none = /--disable-(?:all|extra)-extensions\b/.exec(forge.args || '')?.[0], all = ['all', 'extra'].includes(cfg.disable_all_extensions);
  const lacks = n => skip && /No module named/.test(errs[n]?.why);
  const why = n => none ? `Forge skips every added extension, because it starts with ${none}: take that out of its options (Settings → Forge, or webui-user.bat).` : all ? 'Forge is set to skip every added extension.'
    : errs[n] && errs[n].why + (lacks(n) ? ` Forge starts with ${skip}, so it never installs what this needs: take that out of its options (Settings → Forge, or webui-user.bat).` : '');
  const born = n => { try { return fs.statSync(path.join(ext, n)).birthtimeMs; } catch { return 0; } };
  const repos = new Map(names.map(n => [n, repoOf(path.join(ext, n))]));
  return { ext, names, from: n => repos.get(n), of: n => ({ off: all && !none ? 'all' : off.some(o => same(o, n)), wait: !!forge.started && born(n) > forge.started, why: why(n) || '', again: !none && !lacks(n) && !errs[n]?.net }) };
}
// What the page shows: which extensions are listed, where they would go, what is being installed, and what the ones that are there still need.
export function installState(forgeDir, forge = {}) {
  const f = folders(forgeDir, forge), neo = newForm(forgeDir);
  const list = Object.fromEntries(Object.keys(EXTENSIONS).map(id => {
    const x = extInfo(id), { name, repo, folder, about, warn, keep } = x, at = id === 'rembg' ? hasRembg(forge.py) && 'rembg' || '' : presentAs(f.names, x, f.from), from = at && f.from(at);
    return [id, { name, repo, folder, about, warn, keep, present: at, ...(at && id !== 'rembg' && { other: from && !same(from, repo) ? from : '', ...f.of(at), old: neo && !!x.mend && unmended(path.join(f.ext, at), x.mend) }) }];
  }));
  return { dir: f.ext, busy, list };
}

// git clone when git is on PATH, else GitHub's zip unpacked with tar.exe. Both go into a temporary folder inside extensions\
// first and are renamed into place at the end, so a failure leaves everything as it was. how: { py: Forge's Python, again: put it in the place
// (and under the name) of the one that is there, which moves to extensions-old beside extensions\ }.
export async function installExtension(id, forgeDir, how = {}) {
  const x = extInfo(id); if (!x) no('Unknown extension', 400);
  return once(id, () => id === 'rembg' ? addRembg(how.py) : installRepo(x, forgeDir, how));
}
// One from the Extensions tab: its address must be in Forge Neo's index (checked by the route), and a GitHub one.
export async function installFromIndex(url, forgeDir, how = {}) {
  const r = repoFrom(url), e = (index.data?.extensions || []).find(e => e.url === String(url || '').trim()), own = r && Object.values(EXTENSIONS).find(x => same(x.repo, r.repo));
  if (!r || !e) no('That extension is not in the list', 400);
  return once(e.url, async () => {
    if (same(r.repo, EXTENSIONS.rembg.repo) && !hasRembg(how.py)) await addRembg(how.py); // its own installer can't
    return installRepo({ ...r, name: e.name, keep: own?.keep, mend: own?.mend }, forgeDir, how);
  });
}
async function installRepo(x, forgeDir, { again }) {
  const ext = path.join(forgeDir, 'extensions');
  if (!fs.statSync(ext, { throwIfNoEntry: false })?.isDirectory()) no(`Forge’s folder has no extensions folder (${ext})`);
  const have = presentAs(dirs(ext), x, n => repoOf(path.join(ext, n))), dest = path.join(ext, have || x.folder);
  if (have && !again) no(`${x.name} is already in ${dest}. If Forge doesn’t show it, restart Forge, or check that it is switched on in Forge’s Extensions tab.`);
  let tmp = '';
  try {
    tmp = fs.mkdtempSync(path.join(ext, '.studio-install-'));
    let src, how;
    if (hasGit()) {
      how = 'git'; src = path.join(tmp, x.folder);
      await run('git', ['clone', '--depth', '1', '--', x.url, src], CLONE_MS, gitEnv());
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
      fs.writeFileSync(path.join(src, FROM), `url = ${x.url}\n`);
    }
    if (x.mend) mend(src, x.mend);
    let away = '';
    if (have) { // the one that is there goes only now that the new one is ready, and comes back if that one can't take its place
      if (x.keep && fs.existsSync(path.join(dest, x.keep))) fs.cpSync(fs.realpathSync(path.join(dest, x.keep)), path.join(src, x.keep), { recursive: true, dereference: true }); // theirs win; links: what they point to
      away = path.join(path.dirname(fs.realpathSync(ext)), 'extensions-old', `${have}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}`); fs.mkdirSync(path.dirname(away), { recursive: true });
      try { await move(dest, away); } catch (e) { no(held(e) ? `Forge or another program is using ${dest} (${e.code}), so nothing was changed: stop Forge, then try again` : e.message); }
    } else if (fs.existsSync(dest)) no(`${dest} is in the way: nothing was changed`);
    try { await move(src, dest); }
    catch (e) {
      if (away) try { await move(away, dest); } catch { no(`The new copy could not be put in place (${e.code}). Yours is in ${away}: move it back to ${dest}`); }
      no(`Windows did not let Studio put the new folder in place (${e.code}), so nothing was changed: try again`);
    }
    console.log(`Installed ${x.name} into ${dest} (${how})`);
    return { folder: dest, how };
  } finally {
    if (tmp) try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3 }); } catch (e) { console.error('Could not remove', tmp, e.message); }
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
// { tags, dir, busy, items: [{ name, url, description, tags, stars, added, updated, folder, present, other, off, wait, why }] } (other: its folder
// holds another extension of the list)
export async function extensionIndex(forgeDir, forge = {}) {
  if (!index.data || Date.now() - index.at > 36e5) {
    try { index.data = await fetchIndex(); index.at = Date.now(); } catch (e) { if (!index.data) no('Could not load the extension list: ' + e.message, 502); }
  }
  const f = folders(forgeDir, forge), { ext, names } = f, listed = new Set((index.data.extensions || []).map(e => repoFrom(e.url)?.repo.toLowerCase()));
  const items = (index.data.extensions || []).map(e => {
    const r = repoFrom(e.url); if (!r) return null; // only GitHub ones can be installed from here
    const at = presentAs(names, r, f.from), from = at && f.from(at), other = from && !same(from, r.repo) && listed.has(from.toLowerCase()) ? from : '';
    return { name: e.name, url: e.url, description: e.description || e.github_description || '', tags: e.tags || [], stars: e.stars || 0, added: e.added || '', updated: (e.commit_time || '').slice(0, 10), folder: r.folder, present: other ? '' : at, other, ...(at && !other && f.of(at)) };
  }).filter(Boolean);
  const known = new Set(items.map(i => i.present.toLowerCase()).filter(Boolean));
  const others = names.filter(n => !known.has(n.toLowerCase()) && !n.startsWith('.')); // folders in extensions\ that are not in the list
  return { tags: index.data.tags || {}, dir: ext, busy, items, others };
}
