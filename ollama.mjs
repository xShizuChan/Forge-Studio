// Forge Studio: the prompt helper's link to Ollama, a free program that runs AI text models on this PC. Studio only ever talks
// to Ollama on 127.0.0.1; installing it (winget) and downloading a model happen only when the user presses those buttons and
// says yes. Without Ollama nothing here asks anything: no exe, no request. Node stdlib only.
import fs from 'node:fs';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';

export const HOST = 'http://127.0.0.1:11434'; // ponytail: OLLAMA_HOST is not read; add a setting if someone runs it elsewhere
// The models offered for download, the first is the default. Abliterated (uncensored) instruct models that answer straight away
// (no thinking step): Qwen 2.5 14B is about 9 GB and fits next to Forge on a big card; the 7B one (about 5 GB) for smaller cards.
export const MODELS = ['huihui_ai/qwen2.5-abliterate:14b-instruct', 'huihui_ai/qwen2.5-abliterate:7b-instruct'];
// Models that can look at a picture (the Train tab's captions): about 6 GB and 3 GB.
export const VISION = ['huihui_ai/qwen2.5-vl-abliterated:7b', 'huihui_ai/qwen2.5-vl-abliterated:3b'];
const no = (msg, code = 409) => Object.assign(new Error(msg), { code });

// ---------- pure helpers (test.mjs) ----------
export const modelOk = name => typeof name === 'string' && /^[a-z0-9][\w./-]{0,60}(:[\w.-]{1,40})?$/i.test(name);
const SYSTEM = {
  tags: 'You write prompts for image models that read Danbooru tags. Answer with one line of comma-separated lowercase tags and nothing else: who and how many first (1girl, 1boy…), then looks, clothes, pose, expression, place, light. 15 to 30 tags. No sentences, no explanations, no quotes.',
  sentences: 'You write prompts for image models that read plain English. Answer with one paragraph of 2 to 4 sentences and nothing else: the subject, clothes, pose, expression, place, light and camera. No lists, no explanations, no quotes.',
};
// Surprise me sends the prompt's start and four picks; only the words to add come back, worded to fit.
const SURPRISE = {
  tags: 'You add to prompts for image models that read Danbooru tags. You get the start of a prompt and a pose, an outfit, a place and a mood. Answer with one line of 6 to 15 comma-separated lowercase tags that put those into the picture so they fit the subject, and nothing else. Do not repeat the start. No sentences, no explanations, no quotes.',
  sentences: 'You add to prompts for image models that read plain English. You get the start of a prompt and a pose, an outfit, a place and a mood. Answer with one or two sentences that put those into the picture so they fit the subject, and nothing else. Do not repeat the start. No lists, no explanations, no quotes.',
};
// Story mode (public/story.js) sends a short story; one line per scene comes back: a caption from the story | what the picture shows.
const STORY_START = 'You turn a short story into scenes for a series of pictures. Answer with one line per scene, 3 lines at least and 30 at most (a short story: about one line per sentence), and nothing else. Each line is: a caption of at most 12 words taken from the story, then a | sign, then ';
const STORY_END = '. Do not describe the main character\'s looks and do not name them: that is added later. No numbering, no explanations, no quotes.';
const STORY = {
  tags: STORY_START + 'comma-separated lowercase Danbooru tags for what that picture shows: action, pose, expression, place, light' + STORY_END,
  sentences: STORY_START + 'one plain English sentence for what that picture shows' + STORY_END,
};
export function ollamaPrompt(task, style, text) {
  if (task === 'surprise') return { system: SURPRISE[style], prompt: text };
  if (task === 'story') return { system: STORY[style], prompt: text };
  if (task === 'convert') return { system: SYSTEM[style] + ' Rewrite the text below in that form. Keep every detail and add nothing new. Keep anything inside { } or between double underscores exactly as written.', prompt: text };
  return { system: SYSTEM[style], prompt: `Write a prompt for this idea:\n${text}` };
}
// The model that writes prompts until the user picks one: not a picture reader while there is another.
export const helperDefault = list => list.find(m => !VISION.includes(m)) || list[0];
// What a picture reader is asked for one training picture. leave: what the trigger word stands for, so it must not be named.
export const captionPrompt = (style, leave = []) => (style === 'tags'
  ? 'Describe this picture for training an image model, as one line of 8 to 25 comma-separated lowercase Danbooru tags and nothing else: framing (full body, upper body, close-up), view angle, pose, expression, what is held, clothes, background.'
  : 'Describe this picture for training an image model, in 1 to 3 plain English sentences and nothing else: framing, view angle, pose, expression, what is held, clothes, background. Only what can be seen, no guesses about mood or meaning.')
  + (leave.length ? ` Never mention these, they are known already: ${leave.join(', ')}.` : '');
// Comma parts at the top level: a {a, b|c} slot stays one part.
function splitTop(s) {
  const out = []; let depth = 0, cur = '';
  for (const c of s) {
    if (c === '{') depth++; else if (c === '}') depth = Math.max(0, depth - 1);
    if (depth === 0 && (c === ',' || c === '\n')) { out.push(cur); cur = ''; } else cur += c;
  }
  return [...out, cur];
}
// The model's answer as a prompt: thinking, code fences, wrapping quotes and a "Here is…:" line go. Tags: one comma list, lower
// case, underscores to spaces (short or letterless ones such as ^_^ stay), no repeats, no part over six words, 40 at most.
// Sentences: one paragraph, 1,200 characters at most. '' when nothing usable is left. <lora:…>, <lyco:…>, <hypernet:…> go.
export function cleanAnswer(text, style) {
  let t = String(text || '').replace(/<think>[\s\S]*?(<\/think>|$)/gi, '').replace(/```[\w-]*/g, '').trim();
  t = t.replace(/<\s*(?:lora|lyco|hypernet)\s*:[^>\n]*>?/gi, ''); // LoRA tags the model made up: only the user's own come back (helper.js restore)
  t = t.replace(/^(?:here(?: is|'s|’s)|sure|okay|certainly)\b[^:\n]{0,80}:\s*/i, '').replace(/^(?:positive )?prompt:\s*/i, '').trim();
  const unquote = s => s.replace(/^["“”'`*\s]+|["“”'`*\s]+$/g, '');
  t = unquote(t);
  if (style === 'tags') {
    const seen = new Set(), tags = [];
    for (let p of splitTop(t)) {
      p = unquote(p.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '')).replace(/\.$/, '').trim();
      if (!p || p.split(/\s+/).length > 6) continue;
      if (!/[{}]|__/.test(p)) { p = p.toLowerCase(); if (p.length > 3 && /\p{L}/u.test(p)) p = p.replace(/_/g, ' '); } // slots and wildcards stay as written
      const k = p.toLowerCase(); if (seen.has(k)) continue;
      seen.add(k); tags.push(p); if (tags.length >= 40) break;
    }
    return tags.some(x => /\p{L}/u.test(x)) ? tags.join(', ') : '';
  }
  t = t.replace(/\s*\n+\s*/g, ' ').replace(/\s{2,}/g, ' ').trim();
  if (t.length > 1200) { const cut = t.slice(0, 1200), end = cut.lastIndexOf('. '); t = end > 200 ? cut.slice(0, end + 1) : cut; }
  return /\p{L}/u.test(t) ? t : '';
}
// Every {…} slot and __wildcard__ of the input is still in the answer.
const SLOTS = /\{[^{}]*\}|__[^\s_][^\s]*?__/g;
// A story answer: as cleanAnswer, but the lines stay lines (one scene each). 4,000 characters at most.
export function cleanStory(text) {
  const t = String(text || '').replace(/<think>[\s\S]*?(<\/think>|$)/gi, '').replace(/```[\w-]*/g, '').replace(/<\s*(?:lora|lyco|hypernet)\s*:[^>\n]*>?/gi, '');
  return t.split(/\r?\n/).map(l => l.trim()).filter(Boolean).join('\n').slice(0, 4000);
}
export const slotsKept = (before, after) => (String(before).match(SLOTS) || []).every(s => String(after).includes(s));

// ---------- the program ----------
// A program on PATH; lstat, because winget is a Windows app alias that existsSync says is not there.
function onPath(name) {
  for (const d of String(process.env.PATH || '').split(path.delimiter)) {
    if (!d) continue;
    const f = path.join(d.replace(/^"|"$/g, ''), name);
    try { fs.lstatSync(f); return f; } catch {}
  }
  return '';
}
async function call(method, p, body, ms, signal) {
  const res = await fetch(HOST + p, { method, redirect: 'error', headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(j.error || `Ollama ${res.status}`), { status: res.status });
  return j;
}

// settings(): Studio's settings (helperModel). localAppData: where winget puts Ollama for this Windows user.
export function setup({ settings, localAppData = process.env.LOCALAPPDATA || '' }) {
  let state = null, at = 0, job = null, served = null;
  const exePath = () => { const f = path.join(localAppData, 'Programs', 'Ollama', 'ollama.exe'); return fs.existsSync(f) ? f : onPath('ollama.exe'); };
  const models = async () => ((await call('GET', '/api/tags', null, 800)).models || []).map(m => m.name).filter(modelOk);
  // ponytail: no ollama.exe on this PC → Ollama is not asked at all, so one run elsewhere (Docker, WSL) is not seen; ask anyway if wanted
  async function look(fresh) {
    if (!fresh && state && Date.now() - at < 10e3) return state;
    const exe = exePath(); let up = false, list = [];
    if (exe) try { list = await models(); up = true; } catch {}
    state = { exe: !!exe, up, models: list, winget: !!onPath('winget.exe') }; at = Date.now();
    return state;
  }
  const view = () => job && { kind: job.kind, text: job.text, pct: job.pct, error: job.error, done: job.done };
  function begin(kind, text, work) {
    if (job && !job.done) throw no('Ollama is busy with something else: wait for it or press Stop');
    const j = job = { kind, text, pct: null, error: '', done: false, stop: () => {} };
    work(j).catch(e => { j.error = j.stopped ? 'Stopped' : e.message; }).finally(() => { j.done = true; state = null; });
    return view();
  }

  function install() {
    if (exePath()) throw no('Ollama is installed already');
    const winget = onPath('winget.exe'); if (!winget) throw no('winget is not on this PC: get Ollama from ollama.com');
    return begin('install', 'Installing Ollama with winget…', j => new Promise((ok, bad) => {
      const p = execFile(winget, ['install', '--id', 'Ollama.Ollama', '-e', '--source', 'winget', '--accept-source-agreements', '--accept-package-agreements', '--disable-interactivity'],
        { windowsHide: true, timeout: 20 * 60e3, maxBuffer: 4 << 20 }, (e, out) => {
          if (exePath()) return ok(); // looked for by its full path: this Studio's PATH is from before the install
          bad(new Error(j.stopped ? 'Stopped' : e ? `winget did not install Ollama: ${String(out || e.message).trim().split(/\r?\n/).filter(Boolean).pop() || e.message}` : 'winget finished, but Ollama was not found'));
        });
      j.stop = () => p.kill();
    }));
  }
  async function start() {
    const exe = exePath(); if (!exe) throw no('Ollama is not installed');
    if ((await look(true)).up) return look();
    // not detached: an Ollama that Studio started ends with Studio
    served = spawn(exe, ['serve'], { windowsHide: true, stdio: 'ignore' }); served.on('error', () => {}); served.on('exit', () => { served = null; state = null; });
    let s = await look(true);
    for (let i = 0; i < 20 && !s.up; i++) { await new Promise(ok => setTimeout(ok, 500)); s = await look(true); }
    if (!s.up) throw no('Ollama did not start');
    return s;
  }
  function pull(model) {
    if (!modelOk(model) || ![...MODELS, ...VISION].includes(model)) throw no('Studio downloads only the models it offers', 400); // the page lists MODELS only
    return begin('pull', `Downloading ${model}…`, async j => {
      const ctl = new AbortController(); j.stop = () => ctl.abort();
      const res = await fetch(HOST + '/api/pull', { method: 'POST', redirect: 'error', body: JSON.stringify({ model, name: model, stream: true }), signal: ctl.signal })
        .catch(e => { throw j.stopped ? e : no('Ollama is not running'); });
      if (!res.ok) throw new Error(`Ollama ${res.status}`);
      let rest = '', last = '';
      for await (const chunk of res.body) {
        const lines = (rest + Buffer.from(chunk).toString('utf8')).split('\n'); rest = lines.pop();
        for (const l of lines) {
          let x; try { x = JSON.parse(l); } catch { continue; }
          if (x.error) throw new Error(x.error);
          last = x.status || last; j.text = `${model}: ${last}`;
          if (x.total > 0 && x.completed >= 0) j.pct = Math.min(100, Math.floor(x.completed / x.total * 100));
        }
      }
      if (last !== 'success') throw new Error('The download stopped early');
    });
  }
  async function ask(b, res) {
    const task = ['idea', 'convert', 'surprise', 'story'].includes(b.task) ? b.task : null, style = SYSTEM[b.style] ? b.style : null, text = typeof b.text === 'string' ? b.text.trim() : '';
    if (!task || !style || !text) throw no('Nothing to send to the helper', 400);
    if (text.length > 4000) throw no('That is too long for the helper (4,000 characters at most)', 413);
    let list; try { list = await models(); } catch { state = null; throw no('Ollama is not running'); }
    if (!list.length) throw no('Ollama has no model yet');
    const model = list.includes(settings().helperModel) ? settings().helperModel : helperDefault(list);
    const gone = new AbortController(); res?.on('close', () => { if (!res.writableEnded) gone.abort(); }); // the page ended its request: so does Ollama
    let r;
    try {
      // ponytail: keep_alive 0 unloads the model right away so Forge gets the memory back; each ask loads it again, raise it if that feels slow
      r = await call('POST', '/api/generate', { model, ...ollamaPrompt(task, style, text), stream: false, keep_alive: 0, options: { temperature: 0.8, num_predict: task === 'story' ? 900 : 400 } }, 90e3, gone.signal);
    } catch (e) {
      state = null;
      if (e.name === 'TimeoutError') throw no('The helper took too long');
      if (e.status === 404) throw no(`The helper's model ${model} is gone: pick another in Settings`);
      throw no(e.status ? `Ollama: ${e.message}` : 'Ollama is not running');
    }
    const out = task === 'story' ? cleanStory(r.response) : cleanAnswer(r.response, style);
    return { text: out, slots: slotsKept(text, out), model };
  }

  // The first model that can see pictures ('' = none): Ollama says so in what a model is capable of.
  async function vision() {
    let list; try { list = await models(); } catch { return ''; }
    for (const m of [...list].sort((a, b) => VISION.includes(b) - VISION.includes(a)))
      try { if ((await call('POST', '/api/show', { model: m }, 5000)).capabilities?.includes('vision')) return m; } catch {}
    return '';
  }
  // One picture in words. more: another picture follows, so the model stays loaded for a moment.
  async function describe(file, { model, style, leave, more, signal }) {
    const r = await call('POST', '/api/generate', { model, prompt: captionPrompt(style, leave), images: [fs.readFileSync(file).toString('base64')], stream: false, keep_alive: more ? '2m' : 0, options: { temperature: 0.2, num_predict: 300 } }, 180e3, signal);
    return cleanAnswer(r.response, style);
  }

  const unload = model => call('POST', '/api/generate', { model, keep_alive: 0 }, 5000).catch(() => {});

  async function route(url, req, body, res) {
    const p = url.pathname.slice('/studio/ollama'.length);
    if (p === '' && req.method === 'GET') return { ...await look(url.searchParams.get('fresh') === '1'), job: view(), suggested: MODELS, fallback: state ? helperDefault(state.models) : '' };
    if (req.method !== 'POST') return null;
    const b = JSON.parse(body || '{}');
    if (p === '/install') return install();
    if (p === '/start') return { ...await start(), job: view(), suggested: MODELS };
    if (p === '/pull') return pull(b.model);
    if (p === '/stop') { if (job && !job.done) { job.stopped = true; job.stop(); } return { ok: true }; }
    if (p === '/ask') return ask(b, res);
    return null;
  }
  return Object.assign(route, { vision, describe, unload });
}
