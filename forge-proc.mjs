// Forge Studio: starts, watches and stops Forge (the one-window launcher). Node stdlib only.
// Forge runs as <venv>\Scripts\python.exe launch.py in its own folder, with COMMANDLINE_ARGS in the environment: nothing in
// Forge's folder is changed (only its tmp folder made), and the user's own options are read from webui-user.bat (never written).
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import http from 'node:http';
import { spawn, spawnSync } from 'node:child_process';

// ---------- pure helpers (test.mjs) ----------
// webui-user.bat: the last "set COMMANDLINE_ARGS=" that is not a comment, plus VENV_DIR, GIT, PYTHON and SKIP_VENV when set.
export function parseUserBat(text) {
  const out = { args: '', venv: '', git: '', python: '', skipVenv: '' }, key = { COMMANDLINE_ARGS: 'args', VENV_DIR: 'venv', GIT: 'git', PYTHON: 'python', SKIP_VENV: 'skipVenv' };
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.trim().replace(/^@/, '');
    if (/^(::|rem(\s|$))/i.test(line)) continue;
    const m = /^set\s+"([^=]+)=(.*)"\s*$/i.exec(line) || /^set\s+([^=\s"]+)=(.*)$/i.exec(line);
    const k = m && key[m[1].trim().toUpperCase()];
    if (k) out[k] = m[2].replace(/%COMMANDLINE_ARGS%/gi, out.args).trim();
  }
  return out;
}
// "Extra options for Forge" (Settings): what is wrong with them ('' = fine). Studio itself decides where Forge listens.
export const EXTRA_MAX = 300;
export function extraProblem(s) {
  if (typeof s !== 'string') return 'Type the options as text';
  if (s.length > EXTRA_MAX) return `At most ${EXTRA_MAX} characters`;
  if (/[\0-\x1f]/.test(s)) return 'One line only';
  // Forge splits the text like a shell (quotes and \ disappear: "--li"sten = --listen) and its argparse takes any start of an
  // option name (--liste = --listen). So: quotes and \ out, then refuse any option that starts one of these or goes on from one.
  // A bare -- would turn Studio's own options after it into ignored words.
  for (const t of s.replace(/["'\\]/g, '').split(/\s+/)) {
    const n = t.split('=')[0].toLowerCase();
    if (n.startsWith('--') && n !== '--api' && NET_OPTS.some(o => o.startsWith(n) || n.startsWith(o))) return `${t} can’t be used here: Studio decides where Forge listens`;
  }
  return '';
}
const NET_OPTS = ['--listen', '--share', '--ngrok', '--server-name', '--port', '--nowebui', '--api-auth', '--gradio-auth'];
// COMMANDLINE_ARGS for Forge: the user's own part first and unchanged (Forge splits it itself), then Studio's, which win (argparse
// keeps the last). Always --server-name 127.0.0.1: Forge prefers it to a --listen in webui-user.bat (initialize_util.py), and an
// API-only Forge without it listens on every network interface. page: Forge's own web page too.
export function forgeArgs({ user = '', extra = '', port = 7860, page = false } = {}) {
  const api = /(^|\s)--api(\s|$)/.test(user + ' ' + extra) ? [] : ['--api']; // the user's own usually has it already
  return [user.trim(), extra.trim(), ...api, '--port', String(port), '--no-prompt-history', ...(page ? [] : ['--nowebui']), '--server-name', '127.0.0.1'].filter(Boolean).join(' ');
}
// Which Python runs Forge, by webui.bat's own rule: VENV_DIR "-" or SKIP_VENV=1 → PYTHON (default "python": Forge's folder, then
// PATH); otherwise <VENV_DIR, default Forge\venv>\Scripts\python.exe. %~dp0 is Forge's folder; env: what webui.bat would see when
// webui-user.bat does not set it. → { py: full path, '' when missing (needs setup), venv: the venv folder or '' }.
export function forgePython(u, dir, env = {}, exists = fs.existsSync) {
  const D = path.win32.resolve(dir), val = s => String(s || '').replace(/%~dp0/gi, D + '\\').trim().replace(/^"(.*)"$/, '$1');
  const venv = val(u.venv || env.VENV_DIR), found = f => exists(f) ? f : '';
  if (venv !== '-' && val(u.skipVenv || env.SKIP_VENV) !== '1') { const v = path.win32.resolve(D, venv || 'venv'); return { py: found(path.win32.join(v, 'Scripts', 'python.exe')), venv: v }; }
  const p = val(u.python || env.PYTHON) || 'python', exe = /\.exe$/i.test(p) ? p : p + '.exe';
  if (/[\\/:]/.test(p)) return { py: found(path.win32.resolve(D, exe)), venv: '' };
  for (const d of [D, ...String(env.PATH || '').split(';')]) if (d.trim() && found(path.win32.join(val(d), exe))) return { py: path.win32.join(val(d), exe), venv: '' };
  return { py: '', venv: '' };
}
// The tail of Forge's log for the page: color codes out, a progress bar redrawn with \r keeps its last state, one line per
// API request (INFO: 127.0.0.1:… "GET …") left out, also where it lands at the end of a progress bar (a bar ends with \r, not a new line).
const REQUEST = /INFO:\s+\d{1,3}(?:\.\d{1,3}){3}:\d+ - "[^"\r\n]*" \d{3}[^\r\n]*/g;
export function cleanLog(text, lines = 200) {
  return String(text).replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').replace(REQUEST, '\0').split(/\r?\n/)
    .map(l => l.replace(/\0/g, '').split('\r').filter(Boolean).pop() ?? '')
    .filter(l => l.trim()) // also the empty lines Forge's two progress bars leave behind
    .reduce((out, l) => { // one progress bar drawn again on the next line: only its newest state
      const bar = s => /^(.*?)\s*\d+%\|/.exec(s)?.[1];
      if (out.length && bar(l) !== undefined && bar(l) === bar(out.at(-1))) out[out.length - 1] = l; else out.push(l);
      return out;
    }, [])
    .slice(-lines).join('\n');
}
// Which pages are open: one that pinged within a minute, or one that went to sleep (hidden tab) within 12 hours.
export const PAGE_TTL = 60e3, SLEEP_TTL = 12 * 3600e3, CLOSE_AFTER = 15e3, BUSY_WAIT = 10 * 60e3;
export const pageOpen = (p, now) => now - p.at < (p.sleep ? SLEEP_TTL : PAGE_TTL);
// "Studio was closed": a page said hello once, and for CLOSE_AFTER no page has been open. A picture in the making is waited
// for, BUSY_WAIT at most. Returns the new emptySince (0 = some page open) and whether to close now.
export function closeDue({ open, hadPage, emptySince, now, generating }) {
  if (open || !hadPage) return { emptySince: 0, due: false };
  const since = emptySince || now;
  return { emptySince: since, due: now - since >= CLOSE_AFTER && (!generating || now - since >= CLOSE_AFTER + BUSY_WAIT) };
}
// The pages that are open. say(): hello, ping (every 20 s on screen) or sleep (hidden) from a page, bye when it goes (pagehide). line():
// the page holds GET /studio/alive open; Windows closes that the moment the browser or window goes, even when the bye never comes. But the
// browser also cuts it while the page stays (Escape or Stop while a link loads, its network helper restarting), so without a bye the page
// counts for PAGE_TTL more: an open page has a new line or a ping by then (app.js), a browser that is gone does not.
export function pageBook(clock = Date.now) {
  const pages = new Map(), gone = new Set(); // id → { at, sleep, live }; gone: said bye or lost its line
  let had = false, since = 0, until = 0;
  const full = id => pages.size >= 100 && !pages.has(id);
  const put = (id, more) => { gone.delete(id); pages.set(id, { ...pages.get(id), at: clock(), ...more }); had = true; };
  return {
    full, count: () => pages.size,
    open: id => { const p = pages.get(id); return !!p && !gone.has(id) && (!!p.live || pageOpen(p, clock())); },
    say(id, state, ago) { // ago: with a bye, how long ago (ms) the browser asked about leaving with unsaved pictures; none when it did not
      if (state === 'bye') { pages.delete(id); if (gone.size > 500) gone.clear(); gone.add(id); until = ago >= 0 ? clock() - ago : 0; }
      else if (!full(id) && !(state === 'sleep' && gone.has(id))) put(id, { sleep: state === 'sleep' }); // a closing page says sleep too, and that may come last
    },
    line(id, conn) { // → what to call when it closes
      put(id, { live: conn });
      return () => { if (pages.get(id)?.live === conn) { pages.set(id, { at: clock() }); gone.add(id); } }; // not after a bye, nor when a newer line is open
    },
    due(generating) { // → { due, until }; until: when the user was asked about the unsaved pictures as the last page closed; 0: not asked; null: that page went without a bye (a crash)
      const now = clock(); for (const [id, p] of pages) if (!p.live && !pageOpen(p, now)) { pages.delete(id); until = null; }
      const r = closeDue({ open: pages.size, hadPage: had, emptySince: since, now, generating }); since = r.emptySince;
      return { due: r.due, until };
    },
  };
}
const inside = (dir, f) => typeof f === 'string' && f.toLowerCase().startsWith(path.win32.resolve(dir).toLowerCase() + '\\');
const same = (a, b) => typeof a === 'string' && !!b && path.win32.resolve(a).toLowerCase() === path.win32.resolve(b).toLowerCase();
// A process from the list below that is a Forge of this folder: launch.py on its command line, and its program in the folder, or
// the Python that Forge runs with (py: forgePython's, so also a venv elsewhere or no venv), or the folder's launch.py named in full.
export const isForge = (p, dir, py) => /\blaunch\.py\b/i.test(p.cmd || '') &&
  (inside(dir, p.exe) || same(p.exe, py) || String(p.cmd).toLowerCase().includes(path.win32.join(path.win32.resolve(dir), 'launch.py').toLowerCase()));
// What Stop ends: the launcher and the processes in the list it started (a venv's python.exe runs the real Python as its child).
// Not by parent PID alone (taskkill /T): Windows reuses PIDs, so an older process can name our launcher's PID as its parent.
export function killList(list, pid) {
  const me = list?.find(p => p.pid === pid);
  return [pid, ...(me ? list.filter(p => p.ppid === pid && p.pid !== pid && p.created >= me.created).map(p => p.pid) : [])];
}

// ---------- processes ----------
// Every python*.exe whose command line is like the pattern (WQL; default: launch.py): [{ pid, ppid, exe, cmd, created (ms) }].
// Reading only; the pattern is a constant from the caller (letters, digits, % . _ - only). UTF-8 out: Windows PowerShell would write the OEM code page, and a path with é or ü would come back garbled.
const PS = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const LIST_PS = like => "[Console]::OutputEncoding = [Text.Encoding]::UTF8; $ProgressPreference = 'SilentlyContinue'; @(Get-CimInstance Win32_Process -Filter \"Name like 'python%' and CommandLine like '" + like + "'\" | " +
  'ForEach-Object { @{ pid = $_.ProcessId; ppid = $_.ParentProcessId; exe = $_.ExecutablePath; cmd = $_.CommandLine; created = $(if ($_.CreationDate) { $_.CreationDate.ToFileTimeUtc() / 1e4 } else { 0 }) } }) | ConvertTo-Json -Compress';
const taskkill = pids => ['/F', ...pids.flatMap(n => ['/PID', String(n)])];
export function listPythons(like = '%launch.py%') {
  if (!/^[\w%.-]+$/.test(like)) throw new Error('listPythons: unsafe pattern');
  const r = spawnSync(PS, ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(LIST_PS(like), 'utf16le').toString('base64')],
    { encoding: 'utf8', windowsHide: true, timeout: 20e3 });
  if (r.error || r.status !== 0) { console.error('Could not list Forge’s processes:', r.error?.message || r.stderr); return null; }
  try { const j = JSON.parse(r.stdout.trim() || '[]'); return Array.isArray(j) ? j : [j]; } catch { return []; }
}
// Every process, for the tree below: [{ pid, ppid, created }]. null when it can't be read.
const ALL_PS = "[Console]::OutputEncoding = [Text.Encoding]::UTF8; $ProgressPreference = 'SilentlyContinue'; @(Get-CimInstance Win32_Process | " +
  'ForEach-Object { @{ pid = $_.ProcessId; ppid = $_.ParentProcessId; created = $(if ($_.CreationDate) { $_.CreationDate.ToFileTimeUtc() / 1e4 } else { 0 }) } }) | ConvertTo-Json -Compress';
export function listAll() {
  const r = spawnSync(PS, ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(ALL_PS, 'utf16le').toString('base64')], { encoding: 'utf8', windowsHide: true, timeout: 20e3 });
  try { const j = JSON.parse(r.stdout.trim() || '[]'); return Array.isArray(j) ? j : [j]; } catch { return null; }
}
// roots and everything they started, at any depth: what Forge leaves running otherwise (an extension's helper such as
// CivitAI Browser's aria2 downloader) keeps Studio's console window open and piles up with every Forge start. A child counts only
// when it is younger than its parent (Windows reuses PIDs).
export function withChildren(all, roots) {
  const out = new Set(roots); if (!all) return [...out];
  const by = new Map(all.map(p => [p.pid, p]));
  for (let grew = true; grew;) {
    grew = false;
    for (const p of all) if (!out.has(p.pid) && out.has(p.ppid) && p.created >= (by.get(p.ppid)?.created ?? Infinity)) { out.add(p.pid); grew = true; }
  }
  return [...out];
}
export const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
export const portOpen = (host, port) => new Promise(ok => {
  const s = net.connect(port, host), end = v => { s.destroy(); ok(v); };
  s.setTimeout(1000, () => end(false)); s.on('connect', () => end(true)); s.on('error', () => end(false));
});
const apiOk = url => new Promise(ok => {
  const req = http.get(new URL('/sdapi/v1/progress?skip_current_image=true', url), res => { res.resume(); ok(res.statusCode === 200); });
  req.setTimeout(3000, () => req.destroy()); req.on('error', () => ok(false));
});
const envKey = (env, name) => Object.keys(env).find(k => k.toUpperCase() === name.toUpperCase()); // Windows: Path, PATH…

// ---------- the controller ----------
// root: Studio's folder (forge.pid, logs\forge.log). dir(): Forge's folder. url: Forge's address (its port is the one Forge gets).
// opts(): { extra, page } from the settings, read at every start.
// States: off, starting, ready, stopping, crashed (exit), external (running, not started by Studio), needs-setup.
export function makeForge({ root, dir, url, opts }) {
  const PIDFILE = path.join(root, 'forge.pid'), LOGS = path.join(root, 'logs'), LOG = path.join(LOGS, 'forge.log');
  const host = url.hostname.replace(/^\[|\]$/g, ''), port = +url.port || 80;
  let st = { state: 'off', since: Date.now() }, child = null, pid = 0, ext = [], job = null, timer = null, last = null;
  const set = (state, more = {}) => { if (st.state !== state) st = { state, since: Date.now(), ...more }; };
  const dropPid = () => { pid = 0; child = null; try { fs.rmSync(PIDFILE, { force: true }); } catch {} };
  const user = () => { try { return parseUserBat(fs.readFileSync(path.join(dir(), 'webui-user.bat'), 'utf8')); } catch { return parseUserBat(''); } };
  const python = (u = user()) => forgePython(u, dir(), process.env);
  const forgeOf = () => { const py = python().py; return p => isForge(p, dir(), py); };
  const plan = () => { const u = user(), o = opts(); return { u, page: !!o.page, args: forgeArgs({ user: u.args, extra: o.extra || '', port, page: !!o.page }) }; };
  // Is pid still a Forge of this folder (a Windows PID can be reused)? One process we hold a handle to cannot be.
  const ours = (n, list) => { if (!n) return false; if (child?.pid === n && child.exitCode === null) return true; const f = forgeOf(); return !!(list ?? listPythons())?.some(p => p.pid === n && f(p)); };

  // Take over a Forge that an earlier Studio started (forge.pid), else note any Forge of this folder that is running.
  function scan() {
    if (pid) return;
    const list = listPythons() || [];
    let saved = null; try { saved = JSON.parse(fs.readFileSync(PIDFILE, 'utf8')); } catch {}
    if (saved?.pid && saved.port === port && ours(saved.pid, list)) { pid = saved.pid; last = saved; ext = []; return set('starting'); }
    if (saved) dropPid();
    ext = list.filter(forgeOf()).map(p => p.pid);
  }
  function spawnForge() {
    const p = plan(), { py, venv } = python(p.u);
    if (!py) return set('needs-setup');
    try { fs.mkdirSync(path.join(dir(), 'tmp'), { recursive: true }); } catch {} // webui.bat makes it: without it Forge Couple does not load
    fs.mkdirSync(LOGS, { recursive: true });
    try { fs.renameSync(LOG, path.join(LOGS, 'forge.prev.log')); } catch {}
    const fd = fs.openSync(LOG, 'w'), env = { ...process.env };
    for (const k of ['NoDefaultCurrentDirectoryInExePath', 'COMMANDLINE_ARGS', 'SD_WEBUI_RESTARTING', 'VIRTUAL_ENV', 'PYTHONHOME']) { const x = envKey(env, k); if (x) delete env[x]; }
    const pk = envKey(env, 'PATH') || 'PATH';
    Object.assign(env, { COMMANDLINE_ARGS: p.args, PYTHONUNBUFFERED: '1', PYTHONIOENCODING: 'utf-8', ERROR_REPORTING: 'FALSE',
      ...(venv && { VIRTUAL_ENV: venv, [pk]: path.dirname(py) + ';' + (env[pk] || '') }), // no venv: as webui.bat, PATH unchanged
      ...(p.page && { SD_WEBUI_RESTARTING: '1' }), ...(!envKey(env, 'U2NET_HOME') && { U2NET_HOME: path.join(dir(), 'models', 'u2net') }), // rembg's API: Forge's models\u2net, as its Extras tab uses, not a second copy in the user folder
      ...(p.u.git && { GIT: p.u.git, GIT_PYTHON_GIT_EXECUTABLE: p.u.git }) });
    // Not detached: Forge shares Studio's (hidden) console, so the helpers it starts open no window of their own.
    try { child = spawn(py, ['launch.py'], { cwd: dir(), windowsHide: true, stdio: ['ignore', fd, fd], env }); } finally { fs.closeSync(fd); }
    const me = child;
    me.on('error', e => { console.error('Could not start Forge:', e.message); if (child === me) { dropPid(); set('crashed', { exit: e.message }); } });
    me.on('exit', code => { if (child !== me) return; const stopping = st.state === 'stopping'; dropPid(); if (!stopping) set('crashed', { exit: code, ...(oldSettings() && { why: 'settings' }) }); });
    if (!child.pid) return;
    pid = child.pid; ext = [];
    last = { pid, port, started: new Date().toISOString(), args: p.args, page: p.page };
    fs.writeFileSync(PIDFILE, JSON.stringify(last));
    set('starting');
    console.log(`Forge started (process ${pid}), log: ${LOG}`);
  }
  // Every 2 s: starting → ready once the API answers; a taken-over Forge that is gone → crashed; someone else's → external / off.
  async function tick() {
    if (job) return;
    const s = st.state;
    if (pid) {
      if (!child && !alive(pid)) { dropPid(); return set('crashed', { exit: null }); }
      if (s === 'starting' && await portOpen(host, port) && await apiOk(url)) set('ready');
      return;
    }
    ext = ext.filter(alive);
    if (await portOpen(host, port) || ext.length) set('external');
    else if (s === 'external' || s === 'stopping') set('off');
  }
  // Start only when no Forge of this folder runs and nothing answers on Forge's port: never a second Forge.
  async function startIfFree() {
    scan();
    if (pid) return;
    if (ext.length || await portOpen(host, port)) return set('external');
    spawnForge();
  }
  const serial = fn => (...a) => job ||= (async () => { try { return await fn(...a); } finally { job = null; } })(); // one start / stop at a time
  const start = serial(startIfFree);
  async function stopNow() {
    if (!pid) return;
    const list = listPythons();
    if (!ours(pid, list)) { dropPid(); return set('off'); } // not a Forge any more: never touch it
    set('stopping');
    const p = pid;
    await new Promise(ok => spawn('taskkill', taskkill(withChildren(listAll(), killList(list, p))), { windowsHide: true, stdio: 'ignore' }).on('close', ok).on('error', ok));
    for (let i = 0; i < 60 && (alive(p) || await portOpen(host, port)); i++) await new Promise(r => setTimeout(r, 500));
    dropPid(); set('off');
  }
  // Forge after a big update stops at once with "You are updating from an older version… delete both the config.json and
  // ui-config.json files" (its VERSION_UID check): the log's tail says so.
  const oldSettings = () => { try { return /You are updating from an older version/.test(fs.readFileSync(LOG, 'utf8').slice(-20000)); } catch { return false; } };
  // Its own way out: the two files set aside (renamed, kept as backups beside them); Forge makes new ones at its next start.
  function resetSettings() {
    if (pid) throw Object.assign(new Error('Forge is running: stop it first'), { code: 409 });
    const tag = '.before-reset-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.bak', moved = [];
    for (const f of ['config.json', 'ui-config.json']) { const p = path.join(dir(), f); if (fs.existsSync(p)) { fs.renameSync(p, p + tag); moved.push(f + tag); } }
    return moved;
  }
  const stop = serial(stopNow);
  const restart = serial(async () => { await stopNow(); await startIfFree(); });
  return {
    // At Studio's start (only in the copy that owns Studio's port): take over or note a running Forge, else start one if asked.
    async init(autoStart) {
      if (autoStart) await start(); else { scan(); await tick(); } // start(): a Start pressed meanwhile waits for this one
      timer = setInterval(() => tick().catch(e => console.error('Forge watch:', e.message)), 2000); timer.unref();
    },
    start, stop, restart, resetSettings: serial(async () => resetSettings()),
    managed: () => !!pid,
    busy: () => !!job, // a start / stop / restart is under way
    // On the way out (Studio closing): synchronous, so it also works from a signal handler.
    stopSync() {
      const list = pid ? listPythons() : null;
      if (!pid || !ours(pid, list)) return;
      st = { state: 'stopping', since: Date.now() };
      spawnSync('taskkill', taskkill(withChildren(listAll(), killList(list, pid))), { windowsHide: true, stdio: 'ignore', timeout: 15e3 });
      dropPid();
    },
    info() { const p = plan(); return { ...st, managed: !!pid, mode: (pid ? last?.page : p.page) ? 'page' : 'api', args: pid && last?.args || p.args, user: p.u.args,
      started: pid ? Date.parse(last?.started) || 0 : st.state === 'external' ? st.since : 0 }; }, // ms; of one that Studio did not start: when Studio first saw it
    log(lines = 200) {
      try {
        const fd = fs.openSync(LOG, 'r'), size = fs.fstatSync(fd).size, n = Math.min(size, 64 * 1024), buf = Buffer.alloc(n);
        fs.readSync(fd, buf, 0, n, size - n); fs.closeSync(fd);
        return cleanLog(buf.toString('utf8'), lines);
      } catch { return ''; }
    },
    logFile: LOG,
  };
}
