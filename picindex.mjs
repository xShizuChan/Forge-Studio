// Forge Studio: the picture index (server side). What the WD14 Tagger extension inside Forge sees in each gallery picture, a small
// look-alike fingerprint the page works out (dh) and SHA-256 for exact copies (sha), kept in picture-index.json in Studio's folder:
// { v: 1, files: { "<path, lower case>": { size, mtime, tags?, dh?, sha? } } }. A row counts only while its file's size and time match.
// Also the LoRA dataset exporter (pictures + one caption .txt each). Node stdlib only. Incognito pictures are never looked at,
// listed or written here; the tagger is never asked while a picture is being made or a model file is being renamed.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { tagList, captionOf, promptAsTags, pickTagger } from './public/picmath.js';
import { promptStyle } from './public/prompttools.js';

const sleep = ms => new Promise(ok => setTimeout(ok, ms));
const no = (msg, code = 400) => Object.assign(new Error(msg), { code });
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif' };
const TAG_MAX = 20 * 2 ** 20, HEX16 = /^[0-9a-f]{16}$/;
// A dataset folder's marker: Import and the save-folder scan skip that folder (its pictures are copies). Trainers ignore it (not a picture).
export const DATASET_MARK = '.studio-dataset';
// What a character looks like, noted in that marker when all pictures were made from one (onepic.js): its trigger word has only seen one
// outfit, so in other clothes a strong color spreads to the hair unless the prompt names it. The trained LoRA lists these words too.
export const looksOf = dir => { try { return /^Looks: (.+)$/m.exec(fs.readFileSync(path.join(dir, DATASET_MARK), 'utf8'))?.[1].trim() || ''; } catch { return ''; } };
export const TAG_WAIT = { ms: 180e3 }; // how long one tagger answer may take (test.mjs makes it short)
const hashFile = f => new Promise((ok, bad) => { const h = crypto.createHash('sha256'); fs.createReadStream(f).on('error', bad).on('data', d => h.update(d)).on('end', () => ok(h.digest('hex'))); });

// file: the index file. history(): the gallery (newest first). busy(): a picture is being made or a model file renamed.
// exportDir(folder): checked and made (server.mjs, as Export… does). keepFolder(dir): the last dataset folder (not called in incognito).
export function setup({ file, forge, forgeUp, busy, history, entryOf, incognito, settings, exportDir, keepFolder }) {
  let idx = null, saveTimer = null;
  const load = () => idx ||= (() => { try { const j = JSON.parse(fs.readFileSync(file, 'utf8')); if (j?.v === 1 && j.files && typeof j.files === 'object' && !Array.isArray(j.files)) return j; } catch {} return { v: 1, files: {} }; })();
  const listed = () => history().filter(h => !h.incog && typeof h.file === 'string'); // never an incognito picture
  const stillOf = h => h.kind === 'video' ? h.poster : h.file; // a clip is looked at through its first frame
  function save() { // rows whose file left the gallery (or was incognito) go
    saveTimer = null;
    const keep = new Set(listed().flatMap(h => [h.file, h.poster]).filter(f => typeof f === 'string').map(f => f.toLowerCase()));
    for (const k of Object.keys(idx.files)) if (!keep.has(k)) delete idx.files[k];
    try { fs.writeFileSync(file + '.tmp', JSON.stringify(idx)); fs.renameSync(file + '.tmp', file); } catch (e) { console.warn('Could not write the picture index:', e.message); }
  }
  const dirty = () => { if (!saveTimer) { saveTimer = setTimeout(save, 2000); saveTimer.unref?.(); } }; // at most every 2 s: closing Studio loses 2 s of tags at most
  // A file's row, checked against the disk once per gallery entry in this run (time: the entry's own), so a big gallery is not read
  // from disk on every request. A changed file starts a new row. null: the file is gone.
  // ponytail: a file changed outside Studio after its first check keeps its old row until Studio restarts; stat on every request if that matters
  const seen = new Map();
  function rowOf(f, time) {
    if (typeof f !== 'string') return null;
    const files = load().files, k = f.toLowerCase(); let r = files[k];
    if (r && seen.get(k) === time) return r;
    let st; try { st = fs.statSync(f); } catch { return null; }
    if (!r || r.size !== st.size || r.mtime !== st.mtimeMs) { r = files[k] = { size: st.size, mtime: st.mtimeMs }; dirty(); }
    seen.set(k, time); return r;
  }

  // ---------- the tagger (WD14 Tagger extension's own API, as PNG Info uses it) ----------
  let tagger = null; // { at, model }: the list is asked again after 5 minutes, or after Forge was off
  async function taggerModel() { // '' = no tagger in this Forge; throws when Forge can't be reached
    if (tagger && Date.now() - tagger.at < 300e3) return tagger.model;
    let models = [];
    try { const r = await forge('GET', '/tagger/v1/interrogators'); models = Array.isArray(r?.models) ? r.models.filter(m => typeof m === 'string') : []; }
    catch (e) { if (/^Can't reach Forge/.test(e.message)) throw e; return ''; } // Forge answered with an error: no tagger now; not kept (Forge opens its port before the tagger's API is ready)
    tagger = { at: Date.now(), model: pickTagger(models) };
    return tagger.model;
  }
  // A request that gives up after ms, or as soon as stopped() says so (the dataset's Stop). The request itself runs out in Forge.
  const timed = (p, ms, stopped = () => false) => new Promise((ok, fail) => {
    const end = () => { clearInterval(poll); clearTimeout(to); };
    const poll = setInterval(() => { if (stopped()) { end(); fail(no('Stopped', 409)); } }, 500), to = setTimeout(() => { end(); fail(new Error('The tagger did not answer in time')); }, ms);
    p.then(v => { end(); ok(v); }, e => { end(); fail(e); });
  });
  async function tagFile(f, stopped) { // its tags, surest first, as "tag, tag"
    if (fs.statSync(f).size > TAG_MAX) throw no('That picture is too big for the tagger: 20 MB at most', 413);
    const model = await taggerModel(); if (!model) throw no('Needs the WD14 Tagger extension', 409);
    const image = `data:${MIME[path.extname(f).toLowerCase()] || 'image/png'};base64,` + fs.readFileSync(f).toString('base64');
    // 3 minutes: the first time, Forge downloads the tagger's model
    return tagList((await timed(forge('POST', '/tagger/v1/interrogate', { image, model, threshold: 0.35 }), TAG_WAIT.ms, stopped))?.caption).join(', ');
  }

  // ---------- the background run: one picture at a time, newest first, only while Forge is idle ----------
  let run = null, rest = 0, fails = 0;
  const bad = new Set(); // files Forge's tagger failed on: not asked again until a rest
  const skip = new Set(); // files Studio itself can't send (too big, unreadable): not asked again in this run of Studio
  // Studio's own refusals (too big) and file errors (ENOENT, EBUSY…) are about the file, not about Forge
  const studioSide = e => e.code === 413 || typeof e.code === 'string';
  const want = () => settings().autoTag === true && !incognito();
  const canAsk = async () => want() && !busy() && await forgeUp() && !!await taggerModel();
  async function work() {
    for (const h of listed()) {
      const f = stillOf(h), k = typeof f === 'string' && f.toLowerCase(); if (!k || bad.has(k) || skip.has(k)) continue;
      const r = rowOf(f, h.time); if (!r || typeof r.tags === 'string') continue;
      if (!await canAsk()) return; // a picture started, Forge went, incognito or the switch went off: the next tick goes on
      try { r.tags = await tagFile(f); dirty(); fails = 0; }
      catch (e) {
        console.warn('Picture search: the tagger could not look at', path.basename(f) + ':', e.message);
        if (studioSide(e)) { skip.add(k); continue; }
        bad.add(k);
        if (++fails >= 3) { rest = Date.now() + 300e3; fails = 0; bad.clear(); return; } // Forge failed three in a row: 5 minutes of rest
      }
      await sleep(250);
    }
  }
  function kick() { if (!run && Date.now() >= rest && want()) run = work().catch(() => {}).finally(() => { run = null; }); }
  let timer = null;
  const start = () => { timer ||= setInterval(kick, 20e3); timer.unref?.(); setTimeout(kick, 5e3).unref?.(); };

  async function state(fresh) { // fresh: the tagger list asked again (Settings is open: an extension may have come or gone)
    let done = 0, total = 0; const tags = {};
    for (const h of listed()) {
      const r = rowOf(stillOf(h), h.time); if (!r) continue;
      total++; if (typeof r.tags === 'string') { done++; if (r.tags) tags[h.file] = r.tags; }
    }
    const up = await forgeUp(); if (!up || fresh) tagger = null;
    let has = null; if (up) try { has = !!await taggerModel(); } catch { has = null; }
    const st = !want() ? 'off' : has === null ? 'forge-off' : !has ? 'no-tagger' : done < total ? 'working' : 'done';
    kick();
    return { state: st, tagger: has, done, total, tags };
  }

  // ---------- duplicates: exact copies (same bytes) on the server; look-alike fingerprints come from the page ----------
  // Each file is read again here (a kept hash is used only while size and time still match), and counted once: two gallery entries
  // for the same file (a name that was overwritten) or two names for the same file on disk (a hard link) are one file, not copies.
  async function exact() {
    const bySize = new Map(), files = load().files, once = new Set();
    for (const h of listed()) {
      if (typeof h.file !== 'string') continue;
      let st, id; try { st = fs.statSync(h.file); const b = fs.statSync(h.file, { bigint: true }); id = b.ino ? `${b.dev}:${b.ino}` : path.resolve(h.file).toLowerCase(); } catch { continue; }
      if (once.has(id)) continue; once.add(id);
      const k = h.file.toLowerCase(); let r = files[k];
      if (!r || r.size !== st.size || r.mtime !== st.mtimeMs) { r = files[k] = { size: st.size, mtime: st.mtimeMs }; seen.delete(k); dirty(); }
      if (!bySize.has(r.size)) bySize.set(r.size, []); bySize.get(r.size).push([h, r]);
    }
    const groups = [];
    for (const list of bySize.values()) {
      if (list.length < 2) continue;
      const bySha = new Map();
      for (const [h, r] of list) {
        try { if (!r.sha) { r.sha = await hashFile(h.file); dirty(); } } catch { continue; }
        if (!bySha.has(r.sha)) bySha.set(r.sha, []); bySha.get(r.sha).push({ file: h.file, time: h.time });
      }
      for (const g of bySha.values()) if (g.length > 1) groups.push(g);
    }
    return { groups };
  }
  const hashes = () => Object.fromEntries(listed().filter(h => h.kind !== 'video').flatMap(h => { const r = rowOf(h.file, h.time); return r?.dh ? [[h.file, r.dh]] : []; }));
  function putHashes(rows) {
    let kept = 0;
    for (const x of (Array.isArray(rows) ? rows : []).slice(0, 500)) {
      const h = x && entryOf(x.file, x.time); if (!h || h.incog || h.kind === 'video' || !HEX16.test(x.dh)) continue;
      const r = rowOf(h.file, h.time); if (r) { r.dh = x.dh; kept++; }
    }
    if (kept) dirty();
    return { kept };
  }

  // ---------- LoRA dataset: the pictures copied as 001.png…, each with 001.txt "trigger, tag, tag…" (Train reuses this) ----------
  let ds = null; // { busy, done, total, error, folder, images, skipped, stop }
  const dsView = () => ds ? { busy: ds.busy, done: ds.done, total: ds.total, error: ds.error, folder: ds.folder, images: ds.images, skipped: ds.skipped, stopped: ds.stop } : { busy: false };
  async function makeDataset(b) {
    if (ds?.busy) throw no('A dataset is being made: wait until it is done, or stop it', 409);
    const trigger = typeof b.trigger === 'string' ? b.trigger.trim() : '';
    if (trigger.length > 100 || /[\r\n]/.test(trigger)) throw no('The trigger word is one line of 100 characters at most');
    const max = b.max === undefined ? 40 : b.max; if (!Number.isInteger(max) || max < 5 || max > 100) throw no('Keep 5 to 100 tags');
    const tags = l => (Array.isArray(l) ? l : []).filter(x => typeof x === 'string').slice(0, 200).map(x => x.slice(0, 100)), drop = tags(b.drop), looks = tags(b.looks).slice(0, 20).join(', ').replace(/\s+/g, ' ').trim();
    const asked = (Array.isArray(b.files) ? b.files : []).slice(0, 5000), hits = [...new Set(asked.map(x => x && entryOf(x.file, x.time)).filter(Boolean))];
    if (!hits.length) throw no('None of these pictures is in the gallery any more', 404);
    const dir = exportDir(b.folder);
    if (fs.readdirSync(dir).length) throw no('That folder already has files in it: pick a new one', 409);
    fs.writeFileSync(path.join(dir, DATASET_MARK), 'A LoRA dataset made by Forge Studio. Studio\'s Import skips this folder: its pictures are copies.\n' + (looks ? `Looks: ${looks}\n` : ''));
    if (!incognito()) keepFolder(dir); // the Train tab offers it later; not remembered while incognito
    const job = ds = { busy: true, done: 0, total: hits.length, error: '', folder: dir, images: 0, skipped: asked.length - hits.length, stop: false };
    fill(job, hits, { trigger, drop, max, tagger: b.tagger !== false });
    return dsView();
  }
  async function fill(job, hits, opt) {
    let useTagger = opt.tagger;
    try {
      for (const h of hits) {
        if (job.stop) break;
        if (h.kind === 'video' || !fs.existsSync(h.file)) { job.skipped++; job.done++; continue; } // clips are not training pictures
        const r = opt.tagger && !h.incog && rowOf(h.file, h.time); // an incognito picture's tags are used for its caption, never kept
        let tags = r && typeof r.tags === 'string' ? (r.tags ? r.tags.split(', ') : []) : null; // what the tagger saw before
        if (!tags && useTagger) {
          while (busy() && !job.stop) await sleep(1000); // never while a picture is being made
          if (job.stop) break;
          try { if (await forgeUp() && await taggerModel()) { const t = await tagFile(h.file, () => job.stop); tags = t ? t.split(', ') : []; if (r) { r.tags = t; dirty(); } } else useTagger = false; }
          catch (e) { if (job.stop) break; console.warn('Dataset: the tagger could not look at', path.basename(h.file) + ':', e.message); }
        }
        tags ||= h.view || promptStyle(h.prompt) === 'tags' ? promptAsTags(h.prompt) : []; // no tagger: the prompt's own tags (h.view: a training view of onepic.js, always tags), or the trigger alone
        const name = String(job.images + 1).padStart(3, '0');
        fs.copyFileSync(h.file, path.join(job.folder, name + path.extname(h.file).toLowerCase()), fs.constants.COPYFILE_EXCL);
        fs.writeFileSync(path.join(job.folder, name + '.txt'), captionOf(tags, opt), { flag: 'wx' }); // never over a file that is there
        job.images++; job.done++;
      }
    } catch (e) { job.error = e.message; console.error('Dataset:', e.message); } // a full disk: what was copied stays
    finally { job.busy = false; }
  }

  // ---------- routes under /studio/pics/ ----------
  route.start = start; // server.mjs, once it listens: the background run's timer
  route.flush = () => { if (saveTimer) { clearTimeout(saveTimer); save(); } }; // Quit: what is not written yet
  route.tagFile = tagFile; route.makeDataset = makeDataset; route.dataset = dsView; // for the Train tab
  return route;
  async function route(url, req, body) {
    const p = url.pathname.slice('/studio/pics/'.length), b = req.method === 'POST' ? JSON.parse(body || '{}') : null;
    if (p === 'tags' && req.method === 'GET') return state(url.searchParams.get('fresh') === '1');
    if (p === 'tag' && b) { // { file, time }: this picture now (Find similar)
      const h = entryOf(b.file, b.time); if (!h) throw no('not in gallery', 404);
      if (h.incog || incognito()) throw no('Off while incognito', 409);
      if (busy()) throw no('Wait until the picture is finished', 409);
      if (!await forgeUp()) throw no('Start Forge first: the tagger runs inside it', 409);
      const f = stillOf(h), r = rowOf(f, h.time); if (!r) throw no('not in gallery', 404);
      if (typeof r.tags !== 'string') { r.tags = await tagFile(f); dirty(); }
      return { tags: r.tags };
    }
    if (p === 'exact' && b) return exact();
    if (p === 'hashes' && req.method === 'GET') return hashes();
    if (p === 'hashes' && b) return putHashes(b.rows);
    if (p === 'dataset' && req.method === 'GET') return dsView();
    if (p === 'dataset' && b) { if (b.op === 'stop') { if (ds) ds.stop = true; return dsView(); } return makeDataset(b); }
    return null;
  }
}
