// The Background remover's helper: tools/smartselect.py (rembg models and SAM smart select) in Forge's own Python, started on
// first use and stopped after 10 idle minutes, so a model loads once rather than for every picture. One question at a time (the
// helper reads a line, answers a line). Smart select's picture is remembered, so a helper stopped meanwhile gets it again.
import { spawn } from 'node:child_process';
import readline from 'node:readline';
import path from 'node:path';

const IDLE = 10 * 60e3;
// script: the .py; where(): { py, cwd } (py '' = Forge's Python not found)
export function makeSmart(script, where) {
  let p = null, waiting = [], idle = null, chain = Promise.resolve(), pic = null, loaded = false;
  const stop = () => { p?.kill(); p = null; };
  const line = q => new Promise(ok => { waiting.push(ok); if (q) p.stdin.write(JSON.stringify(q) + '\n'); });
  async function start() {
    const { py, cwd } = where();
    if (!py) throw Object.assign(new Error('Forge’s Python was not found: start Forge once from Studio so it sets itself up'), { code: 424 });
    p = spawn(py, ['-I', script], { cwd, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'], env: { U2NET_HOME: path.join(cwd, 'models', 'u2net'), ...process.env, PYTHONIOENCODING: 'utf-8' } }); // the model in Forge's models\u2net, like rembg there
    const me = p; loaded = false;
    readline.createInterface({ input: p.stdout }).on('line', l => { let j; try { j = JSON.parse(l); } catch { return; } waiting.shift()?.(j); });
    p.on('error', () => {});
    p.on('exit', () => { if (p === me) p = null; for (const w of waiting.splice(0)) w({ error: 'The background remover stopped. Try again' }); });
    const r = await line(); // the ready line
    if (!r.ready) throw new Error(r.error || 'The background remover could not start');
  }
  async function run(q) {
    clearTimeout(idle);
    try {
      if (!p) await start();
      if (q.op === 'image') { pic = q.path; loaded = false; }
      else if (q.op === 'point' && !pic) throw Object.assign(new Error('Send the picture first'), { code: 400 });
      let a;
      for (const one of q.op === 'point' && !loaded ? [{ op: 'image', path: pic }, q] : [q]) {
        a = await line(one);
        if (a.error) throw new Error(a.error);
        if (one.op === 'image') loaded = true;
      }
      return a;
    } finally { idle = setTimeout(stop, IDLE); }
  }
  return {
    ask(q) { const r = chain.then(() => run(q)); chain = r.catch(() => {}); return r; },
    stop,
  };
}
