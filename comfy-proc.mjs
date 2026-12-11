// Forge Studio: starts, watches and stops the hidden video engine (ComfyUI, the portable build). Node stdlib only.
// Mirrors makeForge (forge-proc.mjs), but simpler: Studio always starts its own engine, on the first video job, never attaches to one.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { listPythons, listAll, withChildren, killList, cleanLog, alive, portOpen } from './forge-proc.mjs';

// ---------- pure helpers (test.mjs) ----------
// The engine's command line after python.exe (cwd: <dir>\ComfyUI_windows_portable). Checked against ComfyUI v0.48.0:
// --base-directory moves models, custom_nodes, user and the default input / output / temp folders to dir; Studio's own folders
// then replace input, output and temp. ComfyUI puts its temp files in <paths.temp>\temp (main.py adds "temp"). No log file is
// written (only --verbose LEVEL FILE makes one) and the asset database stays off (it needs --enable-assets).
// --offline only adds a Content-Security-Policy header and drops the partner (paid cloud) nodes.
// guard: comfy-guard.py, which runs main.py with a Host check in front (the engine alone answers any host name). Studio never
// uploads through the engine's API, so its upload limit is 1 MB (the graph is far smaller).
export const GUARD = fileURLToPath(new URL('./comfy-guard.py', import.meta.url));
export function comfyArgs({ dir, port, paths, guard = GUARD }) {
  return ['-s', guard, 'ComfyUI\\main.py', '--listen', '127.0.0.1', '--port', String(port),
    '--disable-auto-launch', '--disable-all-custom-nodes', '--disable-metadata', '--offline', '--max-upload-size', '1',
    '--base-directory', dir, '--extra-model-paths-config', paths.yaml,
    '--input-directory', paths.input, '--output-directory', paths.output, '--temp-directory', paths.temp];
}
// A process from listPythons() that is an engine of this folder: ComfyUI\main.py on its command line, its program inside dir.
const inside = (dir, f) => typeof f === 'string' && f.toLowerCase().startsWith(path.win32.resolve(dir).toLowerCase() + '\\');
export const isComfy = (p, dir) => /comfyui\\main\.py/i.test(p?.cmd || '') && inside(dir, p.exe);
export const LIKE = '%main.py%'; // the WQL pre-filter for listPythons; isComfy decides
export const LOG_MAX = 2 * 1024 * 1024;

// ---------- the controller ----------
// root: Studio's folder (comfy.pid, logs\comfy.log). dir: the engine folder (ComfyUI_windows_portable\, models\).
// States: off, starting, ready, stopping, crashed, external (someone else holds the port), needs-setup.
export function makeComfy({ root, dir, port, paths, log = console.log }) {
  const PIDFILE = path.join(root, 'comfy.pid'), LOGS = path.join(root, 'logs'), LOG = path.join(LOGS, 'comfy.log');
  const HOME = path.join(dir, 'ComfyUI_windows_portable'), PY = path.join(HOME, 'python_embeded', 'python.exe');
  const url = `http://127.0.0.1:${port}`;
  const SAY = {
    setup: 'The video engine is not installed yet.',
    port: `Another program is using the video engine's port (${port}). Close it and try again.`,
    crash: 'The video engine stopped unexpectedly. Open the log for details.',
    gpu: 'The video engine could not use your graphics card. Update your NVIDIA driver.',
    slow: 'The video engine took too long to start. Open the log for details.',
    guard: 'The video engine failed its safety check, so Studio stopped it. Open the log for details.',
    stopped: 'The video engine was stopped.',
  };
  let st = 'off', why = '', child = null, booting = null, stopping = null, want = false, hush = false, size = 0;
  const set = (s, w = '') => { st = s; why = w; };
  const fail = (s, w) => { set(s, w); return new Error(w); };
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  // The log: raw output, cleaned when read (logTail). Over LOG_MAX, only the newer half is kept.
  const tail = n => {
    const fd = fs.openSync(LOG, 'r');
    try { const sz = fs.fstatSync(fd).size, k = Math.min(sz, n), b = Buffer.alloc(k); fs.readSync(fd, b, 0, k, sz - k); return b; } finally { fs.closeSync(fd); }
  };
  function write(buf) {
    if (hush) return;
    try {
      fs.appendFileSync(LOG, buf); size += buf.length;
      if (size > LOG_MAX) { const t = tail(LOG_MAX / 2), keep = t.subarray(t.indexOf(10) + 1); fs.writeFileSync(LOG, keep); size = keep.length; }
    } catch {}
  }

  // Ends pid and what it started, only when it is an engine of this folder (or the process we hold a handle to), then waits
  // until it is gone and the port is closed, 10 s at most.
  async function kill(pid) {
    const list = listPythons(LIKE), mine = child?.pid === pid && child.exitCode === null;
    if (list?.some(p => p.pid === pid && isComfy(p, dir))) {
      const pids = withChildren(listAll(), killList(list, pid));
      await new Promise(ok => spawn('taskkill', ['/F', ...pids.flatMap(n => ['/PID', String(n)])], { windowsHide: true, stdio: 'ignore' }).on('close', ok).on('error', ok));
    } else if (mine) child.kill(); // the list could not be read: the handle still names our process
    else return false;
    for (let i = 0; i < 20 && (alive(pid) || await portOpen('127.0.0.1', port)); i++) await sleep(500);
    return true;
  }
  async function halt() {
    const me = child;
    if (!me) return;
    set('stopping');
    await kill(me.pid);
    if (child === me) child = null;
    try { fs.rmSync(PIDFILE, { force: true }); } catch {}
    set('off');
  }
  const stats = async () => {
    try { const r = await fetch(url + '/system_stats', { signal: AbortSignal.timeout(3000) }); return r.status === 200 ? await r.json() : null; } catch { return null; }
  };
  // The guard's self-test: the status code of GET /system_stats sent with this Host header (0: no answer).
  const statusFor = host => new Promise(ok => {
    const r = http.get({ host: '127.0.0.1', port, path: '/system_stats', headers: { host }, timeout: 3000 }, res => { res.resume(); ok(res.statusCode); });
    r.on('timeout', () => r.destroy()); r.on('error', () => ok(0));
  });

  async function boot() {
    if (stopping) await stopping;
    if (!fs.existsSync(PY)) throw fail('needs-setup', SAY.setup);
    if (await portOpen('127.0.0.1', port)) throw fail('external', SAY.port);
    if (!want) { set('off'); throw new Error(SAY.stopped); }
    fs.mkdirSync(LOGS, { recursive: true });
    try { if (fs.statSync(LOG).size) fs.renameSync(LOG, path.join(LOGS, 'comfy.prev.log')); } catch {} // an empty log (a private run) keeps the last real one
    fs.writeFileSync(LOG, ''); size = 0;
    const env = { ...process.env, PYTHONUNBUFFERED: '1', PYTHONIOENCODING: 'utf-8' };
    // Not detached: it shares Studio's hidden console, and Windows ends it when Studio's process ends, even when killed (checked):
    // a crash of Studio leaves only comfy.pid behind, which init() clears.
    const me = child = spawn(PY, comfyArgs({ dir, port, paths }), { cwd: HOME, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env });
    me.stdout.on('data', write); me.stderr.on('data', write);
    me.on('error', e => { log(`Could not start the video engine: ${e.message}`); if (child === me) { child = null; if (st !== 'stopping') set('crashed', SAY.crash); } });
    me.on('exit', code => {
      if (child !== me) return;
      child = null; try { fs.rmSync(PIDFILE, { force: true }); } catch {}
      if (st !== 'stopping') { set('crashed', SAY.crash); log(`The video engine stopped (exit code ${code}), log: ${LOG}`); }
    });
    set('starting');
    if (me.pid) fs.writeFileSync(PIDFILE, JSON.stringify({ pid: me.pid, port, started: new Date().toISOString() }));
    log(`Video engine starting (process ${me.pid}), log: ${LOG}`);
    // The first start compiles and caches a lot: 180 s.
    for (const end = Date.now() + 180e3; ;) {
      if (child !== me || st !== 'starting') throw new Error(st === 'crashed' ? why : SAY.stopped);
      const s = await stats();
      if (s && child === me && st === 'starting') {
        if (s.devices?.[0]?.type === 'cuda') {
          const [foreign, own] = [await statusFor(`example.com:${port}`), await statusFor(`127.0.0.1:${port}`)];
          if (child !== me || st !== 'starting') continue; // stopped or ended meanwhile: the loop's first line says so
          if (foreign !== 403 || own !== 200) { log(`The video engine's guard failed its check (a foreign host got ${foreign}, Studio got ${own})`); await halt(); throw fail('crashed', SAY.guard); }
          set('ready'); log(`Video engine ready: ${s.devices[0].name || 'cuda'} (guard checked)`); return;
        }
        log(`The video engine sees no CUDA device: ${JSON.stringify(s.devices?.[0] || null)}`);
        await halt(); throw fail('crashed', SAY.gpu);
      }
      if (Date.now() > end) { await halt(); throw fail('crashed', SAY.slow); }
      await sleep(1000);
    }
  }

  return {
    state: () => st,
    why: () => ['crashed', 'external', 'needs-setup'].includes(st) ? why : '',
    url,
    // Resolves once the engine answers on the card; a second call while starting gets the same promise.
    start() {
      want = true;
      if (st === 'ready' && child) return Promise.resolve();
      if (!booting && st !== 'stopping') set('starting'); // the last engine is still stopping: its exit must not read as a crash
      return booting ||= boot().catch(e => { // anything unplanned (a folder that can't be written…): a plain sentence, details to the log
        if (st !== 'starting') throw e;
        log(`Could not start the video engine: ${e.message}`); throw fail('crashed', SAY.crash);
      }).finally(() => { booting = null; });
    },
    // Resolves when the engine is gone and its port closed (10 s at most).
    stop() { want = false; return stopping ||= halt().finally(() => { stopping = null; }); },
    // At Studio's start: an engine left over from a crash of Studio (comfy.pid) is ended, then the pidfile goes.
    async init() {
      let saved = null; try { saved = JSON.parse(fs.readFileSync(PIDFILE, 'utf8')); } catch {}
      if (saved?.pid && alive(saved.pid) && await kill(saved.pid)) log(`Ended a video engine left over from before (process ${saved.pid})`);
      try { fs.rmSync(PIDFILE, { force: true }); } catch {}
    },
    // A signal (Ctrl+C, the console's X): ends Studio's own live engine at once. Never reads comfy.pid: that pid may be another
    // program's by now. While Node holds the process's handle, Windows can't give its pid to another program.
    stopSync() {
      if (child?.exitCode !== null || !child?.pid) return;
      const r = spawnSync('taskkill', ['/T', '/F', '/PID', String(child.pid)], { windowsHide: true, timeout: 5000 });
      if (r.status !== 0) child.kill();
    },
    // On: the engine's output is not written to the log (private jobs) until quiet(false).
    quiet(on) { hush = !!on; },
    logTail(n = 200) { try { return cleanLog(tail(64 * 1024).toString('utf8'), n); } catch { return ''; } },
    logFile: LOG,
  };
}
