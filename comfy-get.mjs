// Forge Studio: downloads and installs the video engine (ComfyUI portable) and its model files into one folder (<Studio>\comfy
// by default). Every file is pinned by URL, size and sha256; a .part resumes where it stopped. Node stdlib only, no shell.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { inside } from './civitai.mjs';

// The official 7-Zip console tool, used only when Windows' own tar can't unpack the engine (Windows 10's tar has no LZMA).
// 7-Zip 26.06 from the ip7z/7zip GitHub release, the same link 7-zip.org's download page gives.
export const SEVEN_ZIP = { url: 'https://github.com/ip7z/7zip/releases/download/26.06/7zr.exe', bytes: 600064, sha256: 'e80db2dad715a6c5adabe292d31ed54e11f4e9b99ca349827b50573b175891bc' };
const GB = 1e9, SPARE = 2 * GB, STALL_MS = 60e3, HOPS = 5;
const ARCHIVE = 'engine.7z', TOOL = '7zr.exe', TEMP = 'unpack-temp', VERSION = 'version.txt';
// What Remove everything deletes besides Studio's model files (those by name): the engine, its archive and tools, and the input\ and
// user\ folders the engine makes for itself.
export const REMOVE_ALL = engine => [engine.folder, 'input', 'user', VERSION, ARCHIVE, ARCHIVE + '.part', TOOL, TOOL + '.part', TEMP];
const DAMAGED = 'The download was damaged. Try again.';
const plain = m => Object.assign(new Error(m), { plain: true }); // a message for the user, passed on as is

// ---------- pure helpers (test.mjs) ----------
// https on Hugging Face and GitHub only. Hugging Face answers from huggingface.co and sends the file from a CDN host under
// hf.co (us.aws.cdn.hf.co today; the host depends on region and storage); GitHub sends release files from
// release-assets.githubusercontent.com (objects.githubusercontent.com before 2025). The sha256 pin is the real guarantee.
const HOSTS = ['huggingface.co', 'github.com', 'release-assets.githubusercontent.com', 'objects.githubusercontent.com'];
export function hostOk(u) {
  try {
    const x = new URL(u);
    if (x.protocol !== 'https:' || x.username || x.password || x.port) return false;
    return HOSTS.includes(x.hostname) || x.hostname.endsWith('.hf.co');
  } catch { return false; }
}
// What to do with a .part of partBytes and the server's reply to "Range: bytes=partBytes-" (no Range when partBytes is 0):
// 'append', 'restart' (from zero), 'verify' (the .part is already whole) or 'fail'.
export function resumeFrom({ partBytes, total, status, contentRange }) {
  if (status === 200) return 'restart';
  if (status === 206) {
    const m = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(String(contentRange || '').trim());
    return partBytes > 0 && m && +m[1] === partBytes && +m[2] === total - 1 && +m[3] === total ? 'append' : 'restart';
  }
  if (status === 416) return partBytes === total ? 'verify' : 'restart';
  return 'fail';
}
// The disk check's sentence, or null when there is room. Decimal GB: the need rounded up, the free space down.
export function diskWhy(needBytes, freeBytes, drive) {
  if (freeBytes >= needBytes) return null;
  return `Needs ${Math.ceil(needBytes / GB)} GB free on drive ${String(drive).replace(/:$/, '')}: (you have ${Math.floor(freeBytes / GB)} GB).`;
}

const size = f => { try { return fs.statSync(f).size; } catch { return -1; } };
const rm = f => fs.rmSync(f, { recursive: true, force: true, maxRetries: 3 });
const hashFile = f => new Promise((ok, bad) => { const h = crypto.createHash('sha256'); fs.createReadStream(f).on('error', bad).on('data', d => h.update(d)).on('end', () => ok(h.digest('hex'))); });
const run = (exe, args) => new Promise((ok, bad) => execFile(exe, args, { windowsHide: true, timeout: 3600e3, maxBuffer: 64e6 }, (e, out, err) => e ? bad(Object.assign(e, { detail: String(err || out).trim().slice(-500) })) : ok()));

// Unpack archive into the folder into (made if needed): Windows' tar, or the given 7zr.exe. Both refuse paths that leave the folder.
export async function unpack(archive, into, { sevenZip } = {}) {
  fs.mkdirSync(into, { recursive: true });
  if (sevenZip) return run(sevenZip, ['x', archive, '-o' + into, '-y']);
  return run(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', archive, '-C', into]);
}

// again: the button that starts the download, for the message when it stops halfway.
export function makeGetter({ dir, log = console.log, again = 'Set up' }) {
  const STOPPED = `The download stopped. Select ${again} again to continue where it left off.`;
  dir = path.resolve(dir);
  const models = path.join(dir, 'models');
  const st = { busy: false, what: null, file: null, step: null, done: 0, total: 0, error: null };
  let ctl = null, why = null; // the current request's AbortController; why it was stopped ('cancel' or 'stall')

  const target = f => { const t = path.join(models, String(f.kind), String(f.name)); if (!inside(models, t)) throw plain('Bad file name.'); return t; };
  const have = f => size(target(f)) === f.bytes;

  function freeOn() { // free bytes and the drive's name, from the nearest folder that exists
    let d = dir; while (!fs.existsSync(d) && path.dirname(d) !== d) d = path.dirname(d);
    const drive = path.parse(dir).root.replace(/[\\/]+$/, '');
    try { const s = fs.statfsSync(d); return { free: s.bavail * s.bsize, drive }; } catch { throw plain(`Studio can't reach drive ${drive}.`); }
  }

  // One request, following redirects by hand: at most 5 hops, every one of them on an allowed host.
  async function open(url, from) {
    for (let hop = 0; ; hop++) {
      if (!hostOk(url)) throw plain('The download was sent to an address Studio does not trust.');
      const res = await fetch(url, { redirect: 'manual', signal: ctl.signal, headers: { 'user-agent': 'ForgeStudio', ...(from > 0 && { range: `bytes=${from}-` }) } });
      if (![301, 302, 303, 307, 308].includes(res.status)) return res;
      await res.body?.cancel();
      if (hop >= HOPS) throw plain('The download was redirected too many times.');
      url = new URL(res.headers.get('location') || '', url).href;
    }
  }

  // Write the reply into the .part (appending from n, or from zero), keeping the progress line and the stall timer (tick) going.
  // A reply longer than the bytes still missing is cut off there, and its .part deleted.
  async function save(res, part, n, bytes, base, tick) {
    const out = fs.createWriteStream(part, { flags: n ? 'a' : 'w' });
    let big = false;
    try {
      st.done = base + n;
      await pipeline(async function* () { for await (const c of res.body) { tick(); if ((n += c.length) > bytes) { big = true; throw new Error('too long'); } st.done += c.length; yield c; } }, out);
    } catch (e) { if (!big) throw e; }
    finally {
      if (!out.closed) await new Promise(ok => { out.once('close', ok); out.destroy(); }); // closed before anything renames or deletes it
    }
    if (big) { rm(part); log(`${path.basename(part)}: more data than expected, deleted`); throw plain(DAMAGED); }
  }

  // Get one pinned file to dest: resume its .part, check size and sha256, then rename. base: progress before this file.
  async function fetchTo({ url, bytes, sha256 }, dest, base) {
    if (!(bytes > 0) || !/^[0-9a-f]{64}$/i.test(sha256 || '')) throw plain(`${path.basename(dest)} has no checksum.`);
    const part = dest + '.part', name = path.basename(dest);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    st.file = name; st.step = 'downloading';
    let n = Math.max(size(part), 0);
    if (n > bytes) { rm(part); n = 0; }
    st.done = base + n; // a resume shows what is there already, before the server answers
    for (let tries = 0; n < bytes; tries++) {
      ctl = new AbortController(); why = null;
      let timer; // no answer or no data for 60 seconds: stop, keeping the .part
      const tick = () => { clearTimeout(timer); timer = setTimeout(() => { why ||= 'stall'; ctl.abort(); }, STALL_MS); };
      try {
        tick();
        const res = await open(url, n);
        const act = n ? resumeFrom({ partBytes: n, total: bytes, status: res.status, contentRange: res.headers.get('content-range') }) : res.status === 200 ? 'restart' : 'fail';
        if (act === 'fail' || (act === 'restart' && res.status !== 200)) {
          await res.body?.cancel();
          if (act === 'fail' || tries) throw plain(`The download server answered ${res.status}. Try again later.`);
          log(`${name}: the server can't resume (${res.status}), starting over`); rm(part); n = 0; continue;
        }
        if (act === 'verify') { await res.body?.cancel(); break; }
        if (act === 'restart') n = 0;
        log(n ? `${name}: resuming at ${n} of ${bytes} bytes` : `${name}: downloading ${bytes} bytes`);
        await save(res, part, n, bytes, base, tick);
        n = size(part);
        if (n < bytes) throw plain(STOPPED);
      } catch (e) {
        if (why === 'cancel') throw plain('The download was canceled.');
        if (e.plain) throw e;
        log(`${name}: ${why === 'stall' ? 'no data for 60 seconds' : e.cause?.code || e.message}`); throw plain(STOPPED);
      } finally { clearTimeout(timer); ctl = null; }
    }
    st.step = 'checking'; st.done = base + bytes;
    if (size(part) !== bytes || (await hashFile(part)) !== sha256.toLowerCase()) { rm(part); log(`${name}: damaged, deleted`); throw plain(DAMAGED); }
    fs.renameSync(part, dest);
    log(`${name}: sha256 confirmed`);
  }

  // One run at a time: checks the disk (need: bytes still to fetch, plus extra), then runs job with the progress line set up.
  async function go(what, items, extra, job) {
    if (st.busy) throw new Error('Another download is running.');
    Object.assign(st, { busy: true, what, file: null, step: null, done: 0, total: items.reduce((s, f) => s + f.bytes, 0), error: null });
    try {
      const left = items.reduce((s, f) => s + f.bytes - Math.max(0, Math.min(size(f.dest + '.part'), f.bytes)), 0);
      const { free, drive } = freeOn(), no = diskWhy(left + extra + SPARE, free, drive);
      if (no) throw plain(no);
      await job();
    } catch (e) { st.error = e.plain ? e.message : `Setup failed: ${e.message}`; log(`${what}: ${e.message}`); throw new Error(st.error); }
    finally { Object.assign(st, { busy: false, file: null, step: null }); }
  }

  async function getFiles(what, files) {
    const items = files.filter(f => !have(f)).map(f => ({ ...f, dest: target(f) }));
    if (items.length) await go(what, items, 0, async () => { let base = 0; for (const f of items) { await fetchTo(f, f.dest, base); base += f.bytes; } });
  }

  const ready = engine => { try { return fs.readFileSync(path.join(dir, VERSION), 'utf8') === engine.version && fs.existsSync(path.join(dir, engine.folder, 'python_embeded', 'python.exe')); } catch { return false; } };

  async function installEngine(engine) {
    const prog = path.join(dir, engine.folder), archive = path.join(dir, ARCHIVE), temp = path.join(dir, TEMP), ver = path.join(dir, VERSION);
    if (!inside(dir, prog)) throw new Error('Bad engine folder.');
    if (ready(engine)) return;
    await go('engine', [{ ...engine, dest: archive }], engine.unpackedBytes || 0, async () => {
      if (!fs.existsSync(ver) && fs.existsSync(prog)) { log('engine: an earlier unpack was cut off, removing it'); rm(prog); }
      if (size(archive) === engine.bytes) { // left by a failed unpack, or put there by someone else: checked again before it is run
        st.step = 'checking'; st.file = ARCHIVE;
        if ((await hashFile(archive)) !== engine.sha256) { log('engine: the archive in the folder is not the right one, downloading it again'); rm(archive); }
      }
      if (size(archive) !== engine.bytes) await fetchTo(engine, archive, 0);
      st.step = 'unpacking'; st.file = engine.folder;
      rm(ver); rm(prog); rm(temp); // version.txt goes first, so a cut-off unpack is noticed next time
      try { await unpack(archive, temp); }
      catch (e) {
        log(`engine: tar could not unpack it (${e.detail || e.message}), using 7-Zip`);
        const tool = path.join(dir, TOOL);
        if (size(tool) !== SEVEN_ZIP.bytes || (await hashFile(tool)) !== SEVEN_ZIP.sha256) { rm(tool); st.total += SEVEN_ZIP.bytes; await fetchTo(SEVEN_ZIP, tool, st.done); }
        st.step = 'unpacking'; st.file = engine.folder; rm(temp);
        try { await unpack(archive, temp, { sevenZip: tool }); } catch (e2) { log(`engine: 7-Zip failed too (${e2.detail || e2.message})`); throw plain('The video engine could not be unpacked. Check free disk space, then try again.'); }
      }
      if (!fs.existsSync(path.join(temp, engine.folder, 'python_embeded', 'python.exe'))) throw plain('The video engine download is not what Studio expected.');
      fs.renameSync(path.join(temp, engine.folder), prog);
      rm(temp); rm(archive);
      fs.writeFileSync(ver, engine.version); // last: only a finished install has it
      log(`engine: ${engine.version} installed`);
    });
  }

  function cancel() { if (ctl) { why = 'cancel'; ctl.abort(); } }

  function removeFiles(files) {
    if (st.busy) throw new Error('Cancel the download first.');
    for (const f of files) { const t = target(f); rm(t); rm(t + '.part'); }
  }

  // Only what Studio put there; the folder itself goes only when nothing else is left in it. The caller stops the engine first.
  // files: every model file Studio may have downloaded; a file of the user's own in models\ stays, and so does its folder.
  function removeAll(engine, files = []) {
    if (st.busy) throw new Error('Cancel the download first.');
    removeFiles(files); prune(models);
    for (const p of REMOVE_ALL(engine)) { const t = path.join(dir, p); if (inside(dir, t)) rm(t); }
    try { fs.rmdirSync(dir); } catch {} // not empty (or gone already): left alone
  }
  // Empty folders under p go, deepest first (a junction is not followed); a folder with anything in it stays.
  function prune(p) {
    let list = []; try { list = fs.readdirSync(p, { withFileTypes: true }); } catch { return; }
    for (const e of list) if (e.isDirectory()) prune(path.join(p, e.name));
    try { fs.rmdirSync(p); } catch {}
  }
  // Bytes still to download: these files (the ones not there yet) and the engine when it isn't installed, less what their .part
  // files already hold.
  const partBytes = (p, max) => Math.max(0, Math.min(size(p + '.part'), max)), archive = path.join(dir, ARCHIVE);
  const toFetch = (engine, files) => files.reduce((s, f) => s + f.bytes - partBytes(target(f), f.bytes), 0)
    + (!engine || ready(engine) || size(archive) === engine.bytes ? 0 : engine.bytes - partBytes(archive, engine.bytes));
  // True while anything Studio put in the folder is still there: Change folder waits for Remove everything.
  const left = (engine, files = []) => [...(engine ? REMOVE_ALL(engine) : []).map(p => path.join(dir, p)), ...files.flatMap(f => [target(f), target(f) + '.part'])].some(p => fs.existsSync(p));

  return { state: () => ({ ...st }), have, getFiles, installEngine, engineReady: ready, cancel, removeFiles, removeAll, left, toFetch, unpack };
}
