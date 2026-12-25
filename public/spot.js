// Forge Studio: Fix a spot (Vary menu → Fix → A spot…). The user circles the part of a picture that went wrong and may say what is
// wrong; only that part is redrawn, in Inpaint with the picture's own settings, as a one-off queue job with its own mask (the Inpaint
// editor's picture and mask are never touched). The typed words go to the negative prompt, and matching fix words to the prompt.
// A new picture; the source stays. A module loaded after app.js (uses $, readForm, family, withMode, snapshot, start, toast, mode,
// incog, canRedo, stillUrl); the helpers at the top touch no DOM (test.mjs).
import { appendTags } from './zoom.js';
import { poseForm } from './poses.js';
import { DISTILLED } from './explain.js';

// The box around some points: { x, y, w, h }
export function loopBox(pts) {
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y), x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
// A drawn loop as points inside a w × h picture. A tap or a tiny scribble becomes a small circle (4% of the long side) around its middle.
export function spotLoop(pts, w, h) {
  const clamp = p => ({ x: Math.min(w, Math.max(0, p.x)), y: Math.min(h, Math.max(0, p.y)) });
  const loop = pts.map(clamp), b = loopBox(loop), long = Math.max(w, h);
  if (Math.max(b.w, b.h) >= long * 0.02) return loop;
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2, r = long * 0.04;
  return Array.from({ length: 24 }, (_, i) => clamp({ x: cx + r * Math.cos(i * Math.PI / 12), y: cy + r * Math.sin(i * Math.PI / 12) }));
}
// Inpaint settings for the biggest loop's box: the strength by model type (as Vary splits it), the room around the spot.
// ponytail: fixed strengths; a slider in the dialog if they turn out wrong for a model
export const spotSettings = (box, fam) => ({ ipDenoise: !fam || ['sd', 'xl'].includes(fam) ? 0.5 : 0.65,
  ipPad: Math.min(128, Math.max(32, Math.round(Math.max(box.w, box.h) / 2))), ipBlur: 8 });
// [pattern, words to add as tags, as text, words to avoid]. Whole words, one or more ("hand", "hands"; not "handbag", "palm tree").
const FIXES = [
  [/\b(hands?|fingers?|thumbs?|palms?(?!\s+trees?))\b/i, 'detailed hands, five fingers', 'a well-drawn hand with five fingers', 'bad hands, extra fingers, missing fingers, fused fingers'],
  [/\b(eyes?|pupils?|iris(es)?(?!\s+flowers?))\b/i, 'detailed eyes, symmetrical eyes', 'clear, symmetrical eyes', 'bad eyes, cross-eyed, uneven eyes'],
  [/\b(faces?|mouths?|noses?|tooth|teeth|lips?)\b/i, 'detailed face', 'a clear, well-drawn face', 'bad face, distorted face'],
  [/\b(foot|feet|toes?)\b/i, 'detailed feet, five toes', 'a well-drawn foot with five toes', 'bad feet, extra toes'],
  [/\b(arms?|legs?|limbs?|elbows?|knees?)\b/i, 'correct anatomy', 'natural, correct anatomy', 'extra limbs, bad anatomy'],
  [/\b(texts?|watermarks?|logos?|signatures?|letters?)\b/i, '', '', 'text, watermark, signature, logo'],
];
// What the typed words (what is wrong) mean for the prompts: { add: words for the prompt, avoid: for the negative prompt }.
// avoid starts with the typed text as it is (commas kept).
export function spotWords(text, style) {
  const typed = String(text || '').trim().slice(0, 200), add = [], avoid = typed ? [typed] : [];
  const put = (list, words) => { for (const w of words.split(',').map(s => s.trim()).filter(Boolean)) if (!list.some(x => x.toLowerCase() === w.toLowerCase())) list.push(w); };
  for (const [re, tags, txt, bad] of FIXES) if (typed && re.test(typed)) { put(add, style === 'tags' ? tags : txt); put(avoid, bad); }
  return { add, avoid };
}

if (globalThis.document) setup();

function setup() {
  const dlg = $('#spotDlg'), img = $('#spotImg'), cv = $('#spotCv'), ctx = cv.getContext('2d'), text = $('#spotText'), plan = $('#spotPlan'), go = $('#spotGo');
  let h = null, src = null, own = null, fam = '', loops = [], past = [], drawing = null, color = '', pid = null; // past: the circles before each step (Undo); pid: the pointer drawing now (a second finger is ignored)

  const at = e => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * cv.width / r.width, y: (e.clientY - r.top) * cv.height / r.height }; };
  function draw() {
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.lineWidth = Math.max(2, Math.max(cv.width, cv.height) * 0.004); ctx.lineJoin = 'round'; ctx.strokeStyle = ctx.fillStyle = color;
    for (const l of [...loops, ...(drawing ? [drawing] : [])]) {
      ctx.beginPath(); l.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
      if (l !== drawing) { ctx.closePath(); ctx.globalAlpha = 0.35; ctx.fill(); }
      ctx.globalAlpha = 1; ctx.stroke();
    }
    go.disabled = $('#spotClear').disabled = !loops.length; $('#spotUndo').disabled = !past.length;
    showPlan();
  }
  function showPlan() {
    if (!loops.length) { plan.textContent = ''; return; }
    const w = spotWords(text.value, poseForm(fam, own.checkpoint)), s = spotSettings(biggest(), fam).ipDenoise, flux = DISTILLED.includes(fam);
    plan.textContent = !text.value.trim() ? `Studio redraws only the circled part with the picture's own prompt, at strength ${s}.`
      : [`Studio redraws only the circled part, at strength ${s}.`, w.add.length && `It asks for: ${w.add.join(', ')}.`, !flux && `It avoids: ${w.avoid.join(', ')}.`,
        flux && 'This model type does not use a negative prompt, so only the words it asks for count.'].filter(Boolean).join(' ');
  }
  const biggest = () => loops.map(loopBox).reduce((a, b) => b.w * b.h > a.w * a.h ? b : a);

  const set = list => { past.push(loops); loops = list; drawing = null; draw(); };
  const undo = () => { if (drawing || !past.length) return; loops = past.pop(); draw(); };
  cv.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !src || drawing) return;
    try { cv.setPointerCapture(e.pointerId); } catch {} pid = e.pointerId; drawing = [at(e)]; draw();
  });
  cv.addEventListener('pointermove', e => { if (drawing && e.pointerId === pid) { drawing.push(at(e)); draw(); } });
  const end = e => { if (!drawing || e.pointerId !== pid) return; set([...loops, spotLoop(drawing, cv.width, cv.height)]); };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  text.addEventListener('input', showPlan);
  $('#spotClear').onclick = () => set([]);
  $('#spotUndo').onclick = undo;
  addEventListener('keydown', e => { if (dlg.open && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z' && !e.target.closest?.('input, textarea')) { e.preventDefault(); undo(); } });

  async function open(pic) {
    if (!canRedo(pic)) return;
    if (mode === 'video') return toast('Leave Video first: the form holds Wan’s settings there', 'bad');
    try { src = await window.Inpaint.read(stillUrl(pic)); } catch { return toast('Could not read that picture', 'bad'); }
    h = pic; const r = window.PngInfo.formOf(h.infotext || '');
    own = { ...r.form, ...(!r.form.checkpoint && h.model && { checkpoint: h.model }) }; fam = family({ ...readForm(), ...own });
    img.src = src.url; cv.width = src.w; cv.height = src.h; loops = []; past = []; drawing = null; text.value = '';
    const probe = document.createElement('i'); probe.style.color = 'var(--accent)'; dlg.append(probe); color = getComputedStyle(probe).color; probe.remove(); // the theme's accent, as the canvas can read it
    dlg.showModal(); fit(); draw();
  }
  // The picture as big as fits (half the window's height at most, so the dialog needs no scrolling), its own shape kept; a small one is shown bigger so it can be circled
  function fit() {
    if (!src) return;
    const body = dlg.querySelector('.sheetbody'), cs = getComputedStyle(body), room = body.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const s = Math.min(room / src.w, innerHeight * 0.5 / src.h);
    img.style.width = Math.floor(src.w * s) + 'px'; img.style.height = Math.floor(src.h * s) + 'px';
  }
  addEventListener('resize', () => { if (dlg.open) fit(); });
  go.onclick = () => {
    if (!loops.length) return;
    const f = readForm(), r = window.PngInfo.formOf(h.infotext || ''), w = spotWords(text.value, poseForm(fam, own.checkpoint));
    const base = h.prompt?.trim() ? h.prompt : f.prompt; if (!base.trim()) return toast('This picture has no prompt stored: write one first, it guides the fix');
    const prompt = appendTags(base, w.add).text, negative = DISTILLED.includes(fam) ? h.negative ?? '' : appendTags(h.negative ?? '', w.avoid).text;
    const m = document.createElement('canvas'); m.width = src.w; m.height = src.h; const x = m.getContext('2d');
    x.fillStyle = '#000'; x.fillRect(0, 0, src.w, src.h);
    x.fillStyle = x.strokeStyle = '#fff'; x.lineWidth = Math.max(2, Math.max(src.w, src.h) * 0.01); x.lineJoin = 'round';
    for (const l of loops) { x.beginPath(); l.forEach((p, i) => i ? x.lineTo(p.x, p.y) : x.moveTo(p.x, p.y)); x.closePath(); x.fill(); x.stroke(); }
    const mask = m.toDataURL('image/png'), [width, height] = window.PngInfo.varySize(h.infotext || '', src.w, src.h);
    const over = { ...own, prompt, negative, seed: -1, subseed: -1, subseedStrength: 0, styles: [], batch: 1, script: '', ad: false, cn: false, fc: false, ld: false, dd: false,
      recFace: false, recHands: false, recUp: false, recCut: false, i2iSizeMode: 'size', width, height, i2iResize: '0',
      ipArea: 'masked', ipFill: '1', ipInvert: '0', ipSoft: false, ...spotSettings(biggest(), fam) };
    const job = withMode('inpaint', () => snapshot(over, 1, { ...src, mask })); if (!job) return; // snapshot said why
    job.body.priv = incog || !!h.incog; // as Vary: an incognito picture's fix stays incognito
    Object.assign(job, { thumb: stillUrl(h), label: 'Fix a spot · ' + prompt.slice(0, 60) });
    start(job); if (running !== job && !queue.includes(job)) return; // the queue is full (its toast says so): the circles stay
    dlg.close();
    if (r.notes.length) toast(r.notes.join('. '), 'bad');
  };
  dlg.addEventListener('close', () => { img.removeAttribute('src'); src = null; }); // the picture's data URL can be large

  window.Spot = { open };
  (window.COMMANDS ||= []).push({ name: 'Fix a spot on this picture', hint: 'Circle what went wrong: only that part is redrawn', keys: 'fix spot circle hand eye inpaint repair',
    run: () => { const pic = $('#lightbox').open ? lbItems[lbIndex] : shown; if (!canRedo(pic)) return toast('Make or open a picture first'); if ($('#lightbox').open) $('#lightbox').close(); open(pic); } });
}
