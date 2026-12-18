// Explain: a small "?" next to a setting opens one shared popover with what it does, the usual range and a Try button
// (#whyPop). The Syntax menu (#syntaxPop) inserts prompt syntax at the caret. The settings check (#checkNote) looks at the
// form when Generate or + Queue is pressed and names the one or two things that usually spoil a picture, each with a fix.
// A module loaded after app.js; uses its helpers ($, $$, esc, readForm, writeForm, placePop, toast, store, mode).
// checkSettings(), explainPicture() and whySlow() are pure (test.mjs).
import { guessArch } from './pnginfo.js';

// Model types whose CFG is really off: the prompt's strength is Shift (distilled CFG). Fast checkpoints: few steps, CFG 1–2.
export const DISTILLED = ['flux', 'krea', 'klein', 'zit'];
const FAST = /lightning|turbo|hyper|lcm|dmd|schnell|-?4step|-?8step/i;
const XL_LIKE = ['xl', 'anima', 'flux', 'krea', 'klein', 'qwen', 'qwen21', 'lumina', 'zit', 'moss', 'pid'];

// Studio's recommended settings per model type, from the makers' own pages (checked Dec 2026). A checkpoint whose name says
// it is a fast one (turbo, lightning…) or a raw base gets that variant. Used by "Recommended settings" and by a model type
// the user never saved defaults for. shift: Flux.1 reads it as Distilled CFG. Wan video keeps video.js's own.
export const RECOMMENDED = {
  sd: { sampler: 'DPM++ 2M', scheduler: 'Karras', steps: 25, cfg: 7, width: 512, height: 768 },
  xl: { sampler: 'Euler a', scheduler: 'Automatic', steps: 28, cfg: 5, width: 832, height: 1216, fast: { steps: 8, cfg: 1.5, scheduler: 'SGM Uniform' } },
  flux: { sampler: 'Euler', scheduler: 'Simple', steps: 20, cfg: 1, shift: 3.5, width: 832, height: 1216 },
  klein: { sampler: 'Euler', scheduler: 'Flux2', steps: 4, cfg: 1, shift: 2, width: 1024, height: 1024 },
  qwen: { sampler: 'Euler', scheduler: 'Simple', steps: 50, cfg: 4, shift: 1.15, width: 928, height: 1664, fast: { steps: 8, cfg: 1 } },
  qwen21: { sampler: 'Euler', scheduler: 'Simple', steps: 40, cfg: 1, shift: 0.69, width: 1536, height: 2048, fast: { steps: 8 } },
  lumina: { sampler: 'Res Multistep', scheduler: 'Linear Quadratic', steps: 30, cfg: 4.5, shift: 6, width: 960, height: 1344 },
  zit: { sampler: 'Res Multistep', scheduler: 'Simple', steps: 9, cfg: 1, shift: 3, width: 832, height: 1216 },
  anima: { sampler: 'ER SDE', scheduler: 'Beta', steps: 32, cfg: 4, shift: 3, width: 896, height: 1152, fast: { steps: 10, cfg: 1 } },
  pid: { sampler: 'LCM', scheduler: 'Simple', steps: 4, cfg: 1, shift: 1.5, width: 1024, height: 1024 },
  krea: { sampler: 'Euler', scheduler: 'Beta', steps: 8, cfg: 1, shift: 1.15, width: 832, height: 1216, raw: { steps: 50, cfg: 3.5 } },
  moss: { sampler: 'Euler', scheduler: 'Simple', steps: 50, cfg: 4, shift: 5, width: 1024, height: 1024 },
};
// The settings for a type and checkpoint name: the base, or its fast / raw variant. undefined for a type without any.
export function recommendFor(a, checkpoint = '') {
  const r = RECOMMENDED[a]; if (!r) return undefined;
  const { fast, raw, ...base } = r, name = String(checkpoint);
  return { ...base, ...(fast && FAST.test(name) && fast), ...(raw && /\braw\b/i.test(name) && raw) };
}

// what: plain words. range: the usual values. try: a value worth a try, per model type ('' = any), or none.
export const WHY = {
  cfg: { name: 'CFG', what: 'How hard the model sticks to your words. Low: more freedom, softer colors. High: follows the prompt harder, but colors burn and details turn crunchy.',
    range: '4–7 for SD 1.5, SDXL, Illustrious and Anima. 1 for Flux, Krea 2, Klein and Z-Image: they were made for CFG 1, and higher only doubles the time. 1–2 for Lightning / Turbo checkpoints.',
    try: { ...Object.fromEntries(Object.entries(RECOMMENDED).map(([a, r]) => [a, r.cfg])), '': 5 } },
  steps: { name: 'Steps', what: 'How many passes the model takes to clear the noise away. Few: blurry or unfinished. Many: slower, and past about 30 nothing changes.',
    range: '20–30 for most models. 4–8 for Lightning / Turbo / Hyper checkpoints. Draft mode also helps while you try prompts.',
    try: { ...Object.fromEntries(Object.entries(RECOMMENDED).map(([a, r]) => [a, r.steps])), '': 25 } },
  shift: { name: 'Shift', what: 'For the newer model types (Krea 2, Z-Image, Qwen, Anima, Klein, Wan): how the steps are spread between the big shapes and the fine detail. Higher spends more steps on the layout, lower on detail and texture. Below 0 breaks the picture. For Flux.1 this box is Distilled CFG instead: how strongly it follows the prompt. SD 1.5 and SDXL have no shift, so the box hides.',
    range: '1.15 for Krea 2, 3 for Z-Image and Anima, 2 for Klein, 3.5 Distilled CFG for Flux.1, 5 for Wan. Small changes matter: try steps of 0.5.',
    try: { ...Object.fromEntries(Object.entries(RECOMMENDED).filter(([, r]) => r.shift !== undefined).map(([a, r]) => [a, r.shift])), wan: 5 } },
  clipSkip: { name: 'Clip skip', what: 'How many of the text reader\'s last layers to skip. Anime models (Illustrious, NoobAI, Pony) were trained with 2, so 2 reads their tags as meant.',
    range: '2 for SDXL anime models, 1 for most others. Flux-type models ignore it.', try: { xl: 2, sd: 1, '': 2 } },
  sampler: { name: 'Sampler', what: 'The way the noise is cleared step by step. They differ in look and speed more than in quality. Euler and DPM++ 2M are safe everywhere; the "a" (ancestral) ones add a bit of randomness at every step, so the picture keeps changing with more steps.',
    range: 'Euler a or DPM++ 2M for most models. Euler for Flux-type models. Keep what the model type loaded unless a model page says otherwise.' },
  scheduler: { name: 'Scheduler', what: 'How the noise level is spread over the steps. Mostly a small change in contrast and detail.',
    range: 'Karras or Automatic for SD and SDXL, Simple or Beta for Flux-type models. SGM Uniform for Lightning checkpoints.' },
  width: { at: 'details[data-sec="size"] > summary > h2', name: 'Size', what: 'The picture\'s size in pixels. Each model type has a size it was trained at; far from it you get doubled people and broken anatomy. Make it sharp afterward with Hires fix or Upscale instead of asking for a huge picture.',
    range: '512–768 px per side for SD 1.5. About 1024 px per side (832×1216, 1216×832, 1024×1024) for SDXL, Illustrious, Anima and Flux.' },
  batch: { name: 'Batch size', what: 'How many pictures are made at the same time, in one pass. Faster per picture, but all of them share your video memory, so a batch that is too big runs out of memory.',
    range: '1 unless you have plenty of video memory. The × box next to Generate makes several one after another instead, which never runs out.' },
  seed: { name: 'Seed', what: 'The random start of the picture. The same seed with the same prompt and settings gives the same picture again. Change one word and keep the seed to see what that word does.',
    range: '-1 picks a new one every time. Reuse a seed with the ↺ button, or turn on a small Variation seed strength for close copies.' },
  subseedStrength: { name: 'Variation strength', what: 'Mixes a second seed in. Small values give pictures that look like the first one with details moved around.',
    range: '0.05–0.2 for close variations, 0 is off.', try: { '': 0.1 } },
  i2iDenoise: { name: 'Denoise', what: 'How much of the start image is redrawn. 0 keeps it as it is, 1 ignores it and only keeps the prompt.',
    range: '0.3–0.5 to polish and keep the picture, 0.6–0.75 to change it while keeping the layout, 0.8 and up for a new picture in the same colors.', try: { '': 0.5 } },
  ipDenoise: { name: 'Denoise', what: 'How much of the painted part is redrawn. Low keeps what was there and only cleans it, high starts the painted part over.',
    range: '0.4–0.55 for fixing hands and faces, 0.7 and up to put something new in the painted part (with Masked content "Latent noise", near 1).', try: { '': 0.5 } },
  hrScale: { name: 'Hires scale', what: 'How much bigger the Hires fix makes the picture, as a factor of the size above.',
    range: '1.5 for most. 2 needs a lot of video memory and time; Upscale after the fact is cheaper.', try: { '': 1.5 } },
  hrDenoise: { name: 'Hires denoise', what: 'How much the Hires pass is allowed to redraw while it adds detail. Too high and the big picture is a different picture.',
    range: '0.3–0.5. Lower keeps the draft exactly, higher adds detail but changes small things.', try: { '': 0.4 } },
  hrSteps: { name: 'Hires steps', what: 'Steps for the second, bigger pass. 0 means the same as Steps above.',
    range: '0, or 10–15 to make the second pass faster.', try: { '': 12 } },
  hrCfg: { name: 'Hires CFG', what: 'The CFG for the second pass. Usually the same as the main CFG.', range: 'Same as CFG, or a little lower.' },
  refinerSwitch: { name: 'Switch at', what: 'When the second checkpoint takes over, as a part of the steps. 0.8 means the first model does 80% of the work.',
    range: '0.8 for an SDXL refiner. 0.875 for Wan 2.2 video.', try: { xl: 0.8, wan: 0.875 } },
  ddAmount: { name: 'Detail Daemon amount', what: 'How much extra detail is pushed into the picture during sampling. Positive adds, negative smooths.',
    range: '0.05–0.15 is a clear change; 0.4 already breaks the picture. Krea (CFG 1) needs more, about 0.3.', try: { krea: 0.3, '': 0.1 } },
  netWeight: { sel: '#netWeight', name: 'LoRA weight', what: 'How strongly the LoRA pulls the picture its way. 1 is the strength it was trained for. Lower blends it in, higher forces it and starts to break the picture.',
    range: '0.6–1 for characters and styles. 0.3–0.6 to mix two or more LoRAs. Over 1.2 almost always burns. Each LoRA\'s own page on CivitAI often says.' },
  vFrames: { name: 'Length', what: 'How many frames the clip has. Wan was trained on 81 frames (5 seconds at 16 a second); longer clips drift or loop.', range: '81. Shorter is faster to try.' },
};

// Looks at a form the way an experienced user would and names what usually spoils the picture. [{ id, msg, fix, label }],
// worst first. arch: f.arch ('' = unknown type: only type-free rules). m: txt2img | img2img | inpaint | video.
export function checkSettings(f, m = 'txt2img', all = false) {
  const out = [], a = f.arch || '', fast = FAST.test(f.checkpoint || ''), cfg = +f.cfg, steps = +f.steps, w = +f.width, h = +f.height;
  const add = (id, msg, fix, label) => out.push({ id, msg, fix, label });
  if (m === 'video') return out;
  if (fast && (steps > 12 || cfg > 2.5)) add('fast', `"${f.checkpoint}" looks like a Lightning / Turbo checkpoint: those want 4–8 steps at CFG 1–2. ${steps} steps at CFG ${cfg} gives a burnt, over-sharp picture.`, { steps: 8, cfg: 1.5 }, 'Use 8 steps, CFG 1.5');
  else if (DISTILLED.includes(a) && cfg > 1.5) add('dcfg', `CFG ${cfg} on a ${a === 'zit' ? 'Z-Image' : 'Flux-type'} model: it was made for CFG 1, and a CFG above 1 only doubles the time and washes the colors out.`, { cfg: 1 }, 'Set CFG to 1');
  else if (!fast && !DISTILLED.includes(a) && cfg > 10) add('cfg', `CFG ${cfg} is very high: most models want 4–7. Above 10 the colors burn and edges turn crunchy.`, { cfg: a === 'sd' ? 7 : 5 }, `Set CFG to ${a === 'sd' ? 7 : 5}`);
  if (!fast && steps > 0 && steps < 10 && !(RECOMMENDED[a]?.steps < 10)) add('steps', `${steps} steps is few: the picture comes out blurry or unfinished. 20–30 is usual.`, { steps: 25 }, 'Use 25 steps');
  else if (steps > 60) add('many', `${steps} steps: past about 30 nothing changes, it only takes longer.`, { steps: 30 }, 'Use 30 steps');
  if (m === 'txt2img' && w > 0 && h > 0) {
    if (XL_LIKE.includes(a) && Math.min(w, h) < 768) add('small', `${w}×${h} is small for this model type: it was trained near 1024 px, and small pictures come out with broken faces and bodies.`, size(w, h, 1024), `Use ${sizeText(w, h, 1024)}`);
    else if (a === 'sd' && Math.max(w, h) > 768 && !f.hr) add('big', `${w}×${h} without Hires fix on SD 1.5: it was trained at 512 px, and big pictures double people and limbs. Make it small and let Hires fix enlarge it.`, { ...size(w, h, 640), hr: true }, `Use ${sizeText(w, h, 640)} + Hires fix`);
  }
  if (f.hr && m === 'txt2img' && +f.hrDenoise > 0.7) add('hrdn', `Hires denoise ${f.hrDenoise} redraws the picture while enlarging it: the big version becomes a different picture. 0.3–0.5 keeps it.`, { hrDenoise: 0.45 }, 'Set it to 0.45');
  if (+f.clipSkip > 2) add('clip', `Clip skip ${f.clipSkip}: 2 is what anime SDXL models want, 1 everything else. Higher throws away most of what the prompt says.`, { clipSkip: 2 }, 'Set Clip skip to 2');
  return all ? out : out.slice(0, 2);
}
// "Why it looks this way": plain words about a picture's own stored settings. r: what infotextToForm returns. [{ warn, msg }], the
// warnings first, six at most. model: the checkpoint the gallery knows, for a picture whose text does not name one. draft: made as a draft.
export function explainPicture(r, m = 'txt2img', { draft = false, model = '' } = {}) {
  if (m === 'video') return [];
  if (!r || r.empty) return [{ warn: false, msg: 'This picture has no settings stored, so there is nothing to explain. Screenshots, edited pictures and many downloads lose them.' }];
  const f = r.form, name = f.checkpoint || r.checkpoint?.name || model, arch = f.arch || guessArch(name), loras = r.loras || [];
  const found = checkSettings({ ...f, arch, checkpoint: name }, m, true), warn = found.map(x => x.msg), facts = [], denoise = +f.i2iDenoise;
  for (const l of loras) if (l.weight > 1.2) warn.push(`LoRA ${l.name} is at ${l.weight}: above 1.2 a LoRA starts to burn colors and bend shapes.`);
  if (loras.length >= 4) warn.push(`${loras.length} LoRAs pull at once: styles blend and small details get muddy.`);
  if (m !== 'txt2img' && denoise > 0.75) warn.push(`Made from another picture at denoise ${denoise}: above 0.75 very little of the start picture is left.`);
  if (!found.length && Number.isFinite(+f.steps) && Number.isFinite(+f.cfg) && f.steps !== '' && f.cfg !== '') facts.push(`${f.steps} steps at CFG ${f.cfg}${f.sampler ? ` with ${f.sampler}` : ''}: inside the usual range, so the settings are not what shapes this picture. The prompt and the seed are.`);
  if (f.hr) facts.push(`Hires fix made it ${f.hrMode === 'size' ? `${f.hrResizeX}×${f.hrResizeY}` : `×${f.hrScale}`} bigger${Number.isFinite(+f.hrDenoise) && f.hrDenoise !== '' ? ` at denoise ${f.hrDenoise}` : ''}: that second pass is where the fine detail comes from.`);
  if (f.ad) facts.push('ADetailer redrew a part of it after the picture was done (usually the face or the hands), so that part is sharper.');
  if (/(^| )a$|ancestral|sde/i.test(f.sampler || '')) facts.push(`${f.sampler} adds fresh noise at every step: softer, and a different picture when the step count changes.`);
  if (m !== 'txt2img' && denoise < 0.3) facts.push(`Made from another picture at denoise ${denoise}: it stays very close to its start picture.`);
  if (draft) facts.push('This is a draft: made without Hires fix and ADetailer, so it is softer than the finished one.');
  if (!arch) facts.push("Studio can't tell this picture's model type, so only the general checks were made.");
  return [...warn.map(msg => ({ warn: true, msg })), ...facts.map(msg => ({ warn: false, msg }))].slice(0, 6);
}

// "Why was it slow?": now and each of past are { secs, w, h, steps, hr, ad, batch, ckpt }; past: earlier pictures of the same checkpoint,
// oldest first. ctx: { prevCkpt (the picture before used this checkpoint?), gpu (the card's memory in use, 0 to 1, 0 = unknown) }.
// null unless it took at least twice the usual time and at least 10 s more; else { secs, usual, times, reasons }.
export function median(list) {
  const s = list.map(Number).sort((a, b) => a - b), n = s.length;
  return !n ? 0 : n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}
export function whySlow(now, past, ctx = {}) {
  if (past.length < 2) return null;
  const usual = median(past.map(p => p.secs));
  if (now.secs < 2 * usual || now.secs - usual < 10) return null;
  const fewer = k => past.filter(p => p[k]).length < past.length / 2, reasons = [];
  if (ctx.prevCkpt && ctx.prevCkpt !== now.ckpt) reasons.push('Forge had to load this checkpoint first: the picture before used another one.');
  if (now.hr && fewer('hr')) reasons.push('Hires fix was on: the picture is drawn a second time, bigger.');
  if (now.ad && fewer('ad')) reasons.push('ADetailer was on: it redraws faces or hands after the picture is done.');
  if (now.w * now.h >= 1.3 * median(past.map(p => p.w * p.h))) reasons.push('It is bigger than your usual pictures.');
  if (now.steps >= 1.3 * median(past.map(p => p.steps))) reasons.push('It used more steps than usual.');
  if (now.batch > median(past.map(p => p.batch))) reasons.push(`It was a batch of ${now.batch} pictures made together.`);
  if (ctx.gpu >= 0.92) reasons.push("The graphics card's memory was almost full, so Forge had to work in small pieces. Closing other programs that use the card helps.");
  if (!reasons.length) reasons.push('Nothing in your settings explains it: another program may have been using the graphics card, or Forge was still loading the model.');
  return { secs: now.secs, usual, times: Math.round(now.secs / usual), reasons };
}

// The same shape at a new shorter side, in multiples of 64.
function size(w, h, short) { const k = short / Math.min(w, h), r = v => Math.round(v * k / 64) * 64; return { width: r(w), height: r(h) }; }
const sizeText = (w, h, s) => { const z = size(w, h, s); return `${z.width}×${z.height}`; };

if (globalThis.document) setup();

function setup() {
  window.RECOMMENDED = RECOMMENDED; window.recommendFor = recommendFor; // app.js: Recommended settings, type defaults
  // ---------- Why it looks this way: a fold in the open picture (#lbWhy), and a section of PNG Info ----------
  const items = list => list.map(x => `<li${x.warn ? ' class="warn"' : ''}>${esc(x.msg)}</li>`).join('');
  window.Explain = {
    html: (r, m, extra) => items(explainPicture(r, m, extra)),
    picture(h) { // the fold is only there for a picture that carries its settings
      const r = !isVid(h) && h.infotext && window.PngInfo?.formOf(h.infotext), list = r ? explainPicture(r, h.mode || 'txt2img', { draft: !!h.draft, model: h.model || '' }) : [];
      $('#lbWhy').hidden = !list.length; if (list.length) $('#lbWhyList').innerHTML = items(list);
    },
  };
  (window.COMMANDS ||= []).push({ name: 'Why does this picture look this way?', hint: 'Plain words about its own settings', keys: 'explain settings cfg steps',
    run: () => { if (!shown) return toast('Make or open a picture first'); openLb(shown, D.history); const f = $('#lbWhy'); if (!f.hidden) f.open = true; } });
  const pop = $('#whyPop'), SEL = k => WHY[k].sel || `[data-k="${k}"]`;
  // ---------- the "?" buttons ----------
  for (const k of Object.keys(WHY)) {
    const el = $(SEL(k)); if (!el) continue;
    const lbl = (WHY[k].at && $(WHY[k].at)) || (el.id && $(`label.lbl[for="${el.id}"]`)) || el.closest('label')?.querySelector('.lbl') || el.closest('label'); // at: where the "?" goes when the field's own label has no room
    if (!lbl || lbl.querySelector('.why')) continue;
    lbl.insertAdjacentHTML('beforeend', `<button type="button" class="why" data-why="${k}" aria-label="What is ${esc(WHY[k].name)}?" title="What is this?">?</button>`);
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('.why'); if (!b) return;
    e.preventDefault(); e.stopPropagation(); // inside a <label>: don't focus or toggle the input
    const k = b.dataset.why, w = WHY[k], f = readForm(), a = f.arch || '', t = w.try && (a in w.try ? w.try[a] : w.try['']);
    pop.innerHTML = `<h3>${esc(w.name)}</h3><p>${esc(w.what)}</p><p><b>Usual:</b> ${esc(w.range)}</p>` +
      (t !== undefined && String(f[k]) !== String(t) ? `<button data-try="${k}" data-v="${t}">Try ${t}${a ? ` <span class="hint">(${esc(archLabel(a))})</span>` : ''}</button>` : '');
    pop.showPopover(); placePop(pop, b);
  }, true);
  pop.onclick = e => {
    const b = e.target.closest('[data-try]'); if (!b) return;
    const k = b.dataset.try, v = +b.dataset.v; pop.hidePopover();
    if (WHY[k].sel) { const el = $(WHY[k].sel); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); return; }
    window.Undo?.mark(`${WHY[k].name} → ${v}`); writeForm({ [k]: v }); toast(`${WHY[k].name} set to ${v}`);
  };

  // ---------- Syntax menu: wraps the selection, or inserts the example with its placeholder selected ----------
  let target = $('#prompt');
  document.addEventListener('focusin', e => { if (e.target.matches('#prompt, #negative')) target = e.target; });
  const SYN = [
    ['Stronger', '(word:1.2)', 'Weighs that part more. 1.1–1.3 is plenty; above 1.5 breaks the picture.', '(', ':1.2)'],
    ['Weaker', '(word:0.8)', 'Weighs it less, without taking it out.', '(', ':0.8)'],
    ['Random pick', '{a|b|c}', 'Each picture picks one. Any number of choices. Needs Dynamic Prompts on.', '{', '|other}'],
    ['Wildcard', '__name__', 'A random line from the wildcard file name.txt (Dynamic Prompts).', '__', '__'],
    ['Take turns', '[a|b]', 'Switches between them every step: a blend of both.', '[', '|other]'],
    ['Switch midway', '[from:to:0.5]', 'Starts with the first, changes to the second at that part of the steps.', '[', ':other:0.5]'],
    ['New chunk', 'BREAK', 'Starts a fresh chunk of 75 tokens: keeps the parts of a long prompt from bleeding into each other.', 'BREAK ', ''],
  ];
  $('#syntaxPop').innerHTML = '<h3>Prompt syntax</h3>' + SYN.map(([n, ex, d], i) => `<button data-s="${i}"><b>${esc(n)}</b> <code>${esc(ex)}</code><span class="hint">${esc(d)}</span></button>`).join('') +
    `<button data-s="lora"><b>LoRA</b> <code>&lt;lora:name:1&gt;</code><span class="hint">Opens your LoRA list.</span></button>`;
  $('#syntaxPop').addEventListener('toggle', e => { if (e.newState === 'open') placePop($('#syntaxPop'), $('#syntaxBtn')); });
  $('#syntaxPop').onclick = e => {
    const b = e.target.closest('[data-s]'); if (!b) return;
    $('#syntaxPop').hidePopover();
    if (b.dataset.s === 'lora') return $('#loraBtn').click();
    const [, , , pre, post] = SYN[+b.dataset.s], ta = target, s = ta.selectionStart, en = ta.selectionEnd;
    const sel = ta.value.slice(s, en) || (pre === 'BREAK ' ? '' : 'word');
    ta.focus(); ta.setRangeText(pre + sel + post, s, en, 'end');
    if (!ta.value.slice(s, en) && pre !== 'BREAK ') ta.setSelectionRange(s + pre.length, s + pre.length + sel.length); // the placeholder, ready to type over
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  };

  // ---------- settings check ----------
  const note = $('#checkNote'), muted = () => new Set(JSON.parse(store.get('checkMute') || '[]'));
  const on = () => store.get('check', '1') === '1';
  $('#sCheck').checked = on(); $('#sCheck').onchange = e => { store.set('check', e.target.checked ? '1' : '0'); if (!e.target.checked) note.hidden = true; };
  $('#sCheckReset').onclick = e => { e.preventDefault(); store.set('checkMute', '[]'); toast('Every check is back'); }; // inside the switch's label: don't flip it
  function check() {
    if (!on()) return;
    const m = muted(), found = checkSettings(readForm(), mode).filter(x => !m.has(x.id));
    note.hidden = !found.length; if (!found.length) return;
    note.innerHTML = found.map(x => `<div class="checkrow"><span>${esc(x.msg)}</span><span class="row tight"><button class="ghost sm" data-fix="${x.id}">${esc(x.label)}</button><button class="mini" data-mute="${x.id}" title="Keep my settings, and don't mention this again">Keep mine</button></span></div>`).join('');
    note.found = found;
  }
  $('#generate').addEventListener('click', check); $('#queueAdd').addEventListener('click', check);
  note.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.fix) { const x = note.found.find(x => x.id === b.dataset.fix); window.Undo?.mark('Settings check'); writeForm(x.fix); toast(`${x.label} ✓ for the next picture`); }
    if (b.dataset.mute) { const m = muted(); m.add(b.dataset.mute); store.set('checkMute', JSON.stringify([...m])); }
    b.closest('.checkrow').remove(); if (!note.querySelector('.checkrow')) note.hidden = true;
  };

  // ---------- Why was it slow?: a row in the same note, after a picture that took much longer than usual ----------
  // store 'usual': { [checkpoint]: the last 8 timed pictures }, 20 checkpoints at most. Memory only while incognito (store).
  let prevCkpt = '';
  window.Explain.timed = (job, entries) => {
    const f = job.form, en = entries[0];
    if (job.kind !== 'gen' || job.body.mode !== 'txt2img' || job.set || job.body.from || job.body.draft || !f || f.script || entries.length > (+f.batch || 1) || !en || isVid(en) || !(en.secs > 0)) return; // sets, fixes, drafts and scripts (X/Y/Z, prompt matrix: many pictures per job) are not "usual"
    const ck = f.checkpoint || '', sample = { secs: en.secs, w: f.width, h: f.height, steps: f.steps, hr: !!f.hr, ad: !!f.ad, batch: +f.batch || 1, ckpt: ck };
    let all = {}; try { all = JSON.parse(store.get('usual') || '{}'); } catch {}
    const past = all[ck] || [], slow = whySlow(sample, past, { prevCkpt, gpu: window.gpuPeak?.() || 0 });
    prevCkpt = ck; delete all[ck]; all[ck] = [...past, sample].slice(-8);
    for (const k of Object.keys(all).slice(0, -20)) delete all[k]; // the one written longest ago goes
    store.set('usual', JSON.stringify(all));
    if (!slow || !on() || muted().has('slow')) return;
    if (note.hidden) note.innerHTML = ''; // the rows left in it are stale
    note.querySelector('[data-slow]')?.remove();
    note.insertAdjacentHTML('beforeend', `<div class="checkrow" data-slow><span>This picture took ${dur(slow.secs * 1000)}, about ${slow.times} times longer than usual (${dur(slow.usual * 1000)}). ${slow.reasons.map(esc).join(' ')}</span><span class="row tight"><button class="mini" data-ok>OK</button><button class="mini" data-mute="slow" title="Don't mention slow pictures again">Don't tell me</button></span></div>`);
    note.hidden = false;
  };
}
