// Forge Studio: Prompt X-ray (Vary menu → Look inside). A picture is made again as quick drafts with one seed: once with its whole
// prompt, once without each piece of it. Every piece is then colored by how much leaving it out changed the draft. The drafts are
// ordinary unsaved pictures of a picture set (sets.js) and leave the gallery when the dialog closes. The pure functions touch no DOM
// (test.mjs). A module loaded after sets.js; uses app.js's helpers ($, esc, toast, ask, queue, running, bulk, dropGone…).
import { tidy } from './poses.js';
import { findLoras, promptStyle, tagKey } from './prompttools.js';
import { aboutTime } from './train.js';

// Every number that decides a color, in one place. Tuned by eye on 53 drafts (Anima and SDXL): Xray.results() in the browser's console
// lists the shares while the dialog is open.
export const TUNE = {
  cell: 0.15,                       // a cell (32 × 32 of them) changed clearly from this color difference on (0 to 1); a line that moved a little stays under it
  low: 0.05, mid: 0.18, high: 0.45, // share of changed cells from which a piece is yellow, orange, red; under low: gray
};

// ---------- the pieces of a prompt ----------
// [{ text, start, end, kind: 'lora' | 'text' }] in order. Split at commas, line breaks, BREAK and around each <lora:…>, not inside
// (…) […] {…}; a prompt written as sentences is split after ". " and "; " and at line breaks. A LoRA tag inside brackets stays with them (kind lora).
export function pieces(prompt, style = promptStyle(prompt)) {
  const t = String(prompt ?? ''), loras = findLoras(t), out = [], pair = new Map(), open = [];
  for (let i = 0; i < t.length; i++) { // only brackets that close count, so a ":(" does not swallow the rest
    if (t[i] === '\\') i++;
    else if ('([{'.includes(t[i])) open.push(i);
    else if (')]}'.includes(t[i])) { const k = open.findLastIndex(o => '([{'.indexOf(t[o]) === ')]}'.indexOf(t[i])); if (k >= 0) { pair.set(open[k], i); open.length = k; } }
  }
  const add = (a, b) => {
    while (a < b && /\s/.test(t[a])) a++; while (b > a && /\s/.test(t[b - 1])) b--;
    if (a < b) out.push({ text: t.slice(a, b), start: a, end: b, kind: loras.some(l => l.start >= a && l.end <= b) ? 'lora' : 'text' });
  };
  let from = 0;
  for (let i = 0; i < t.length;) {
    const l = loras.find(x => x.start === i), s = style === 'sentences' ? /^(?:[.;](?=\s)|\n)/.exec(t.slice(i, i + 2)) : /^[,\n]/.exec(t[i]);
    if (l) { add(from, i); add(l.start, l.end); i = from = l.end; }
    else if (pair.has(i)) i = pair.get(i) + 1;
    else if (t.startsWith('BREAK', i) && !/\w/.test(t[i - 1] || '') && !/\w/.test(t[i + 5] || '')) { add(from, i); i = from = i + 5; }
    else if (s) { add(from, style === 'sentences' ? i + 1 : i); i = from = i + 1; }
    else i += t[i] === '\\' ? 2 : 1;
  }
  add(from, t.length);
  return out;
}
// The pieces as groups of neighbors, max groups at most: each alone when they fit, else the LoRAs alone and the text in even groups
// (a group never reaches across a LoRA, unless there are too many of them for that).
export function groupPieces(list, max = 16) {
  if (list.length <= max) return list.map(p => [p]);
  const even = (run, size) => { const n = Math.ceil(run.length / size); return Array.from({ length: n }, (_, i) => run.slice(Math.round(i * run.length / n), Math.round((i + 1) * run.length / n))); };
  const runs = []; let last = null;
  for (const p of list) if (p.kind !== 'lora' && last) last.push(p); else { runs.push([p]); last = p.kind === 'lora' ? null : runs.at(-1); }
  if (runs.length > max) return even(list, Math.ceil(list.length / max));
  for (let size = 2; ; size++) { const g = runs.flatMap(r => even(r, size)); if (g.length <= max) return g; }
}
// The prompt without these pieces, commas and spaces tidied. With none: the whole prompt tidied the same way, so a draft differs from
// the whole one only by its piece. A line that held nothing else goes too; so does a BREAK with nothing left on one side of it.
export function without(prompt, gone) {
  let t = String(prompt ?? '');
  for (const p of [...gone].sort((a, b) => b.start - a.start)) t = t.slice(0, p.start) + '\0' + t.slice(p.end);
  t = t.replace(/^[ \t,\0]*\0[ \t,\0]*(?:\n|$)/gm, '').replace(/\0(?:[ \t,]*\0)+/g, '\0').replace(/\0/g, '');
  t = tidy(t).replace(/ {2,}/g, ' ').trim();
  return t.replace(/\bBREAK\b(?:[\s,]*\bBREAK\b)+/g, 'BREAK').replace(/^BREAK\b[\s,]*|[\s,]*\bBREAK$/g, '');
}
// Does this text hold one of these words (a LoRA's trigger words), as whole words?
export const holds = (text, words) => { const t = ` ${tagKey(text).replace(/,/g, ' ').replace(/\s+/g, ' ')} `; return words.some(w => { const k = tagKey(w); return k && t.includes(` ${k} `); }); };
// Takes out the groups whose level is 'none' and that are not locked. levels, locked: one per group. → { prompt, removed (pieces) }
export function trimmed(prompt, groups, levels, locked = []) {
  const gone = groups.filter((g, i) => levels[i] === 'none' && !locked[i]).flat();
  return { prompt: without(prompt, gone), removed: gone.length };
}

// ---------- the drafts ----------
// The picture's shape at 0.4 megapixels (SD 1.5) or 0.6 (every other type) at most, in steps of 16, never bigger than the picture.
export function draftPlan(arch, w, h, steps) {
  const k = Math.min(1, Math.sqrt((arch === 'sd' ? 0.4e6 : 0.6e6) / (w * h))), r = v => Math.max(64, Math.floor(v * k / 16) * 16);
  return { width: r(w), height: r(h), steps: steps <= 12 ? steps : Math.max(12, Math.round(steps * 0.6)) };
}
const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return !s.length ? 0 : s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
// Seconds n drafts take, from the checkpoint's last timed pictures (explain.js, store 'usual'); 0 when there are none to go by.
export const estimate = (samples, plan, n) => median((samples || []).filter(s => !s.hr && !s.ad && s.secs > 0 && s.w * s.h * s.steps > 0)
  .map(s => s.secs / (s.w * s.h * s.steps * (s.batch || 1)))) * plan.width * plan.height * plan.steps * n;

// ---------- how much changed ----------
// a, b: two pictures as RGBA pixels of the same few cells. share: part of the cells whose color changed clearly, by the channel that changed
// most (a mean over the three misses a change of hue).
export function picDiff(a, b) {
  let hit = 0; for (let i = 0; i < a.length; i += 4) if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > TUNE.cell * 255) hit++;
  return { share: hit * 4 / a.length };
}
export const levelOf = d => d.share < TUNE.low ? 'none' : d.share < TUNE.mid ? 'low' : d.share < TUNE.high ? 'mid' : 'high';
export const changeText = d => levelOf(d) === 'none' ? 'Hardly any change' : `Changed ${Math.round(d.share * 100)}% of the picture`;

if (globalThis.document) setup();

function setup() {
  const dlg = $('#xrayDlg'), box = $('#xrPieces'), N = 32;
  let X = null, timer = 0; // X: the X-ray on screen. A part (a group of pieces): { pieces, text, lock, entry?, px?, diff?, lost? }; so are X.whole and X.both

  async function thumb(en) { // the picture as N × N RGBA
    const img = new Image(); await new Promise((ok, bad) => { img.onload = ok; img.onerror = () => bad(new Error('Could not read a draft')); img.src = stillUrl(en); }); // not decode(): it can wait for as long as the tab is hidden
    const c = document.createElement('canvas'); c.width = c.height = N;
    const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, N, N);
    return g.getImageData(0, 0, N, N).data;
  }
  // Why a piece is never taken out by itself: a LoRA, or a word that LoRA needs. '' = it may go.
  function lockOf(list, loras) {
    if (list.some(p => p.kind === 'lora')) return 'A LoRA is never taken out for you';
    const l = loras.find(l => list.some(p => holds(p.text, l.words)));
    return l ? `Never taken out for you: “${l.name}” needs its trigger words` : '';
  }
  const partOf = (x, list) => ({ pieces: list, text: list.map(p => p.text).join(', '), lock: lockOf(list, x.loras) });
  const gray = x => x.parts.filter(p => p.diff && !p.lock && levelOf(p.diff) === 'none');
  const tested = x => x.parts.filter(p => p.diff).length;
  const may = x => gray(x).length === 1 || !!x.both?.diff; // the gray pieces may go: only one, or they were tested together and you see that draft
  const count = list => list.reduce((n, p) => n + p.pieces.length, 0);
  const trimOf = x => trimmed(x.prompt, x.parts.map(p => p.pieces), x.parts.map(p => p.diff ? levelOf(p.diff) : ''), x.parts.map(p => p.lock)).prompt;

  async function start(h) {
    if (!canVary(h)) return toast('Prompt X-ray works on pictures made in Text → Image');
    if (X) return toast('Close the open Prompt X-ray first');
    if (mode === 'video') return toast('Leave Video first: the form holds Wan’s settings there', 'bad');
    const r = window.PngInfo.formOf(h.infotext || ''), own = { ...r.form, ...(!r.form.checkpoint && h.model && { checkpoint: h.model }) }, f = { ...readForm(), ...own }; // as makeMore()
    const seed = typeof r.form.seed === 'number' && r.form.seed >= 0 ? r.form.seed : +h.seed;
    if (h.seed == null || !(seed >= 0)) return toast('This picture has no seed stored, so it cannot be made again the same way', 'bad');
    const prompt = h.prompt || '', list = pieces(prompt);
    if (list.length < 2) return toast('This prompt has only one piece: nothing to compare');
    const [w, hh] = r.form.width && r.form.height ? [r.form.width, r.form.height] : dims(h), plan = draftPlan(family(f), w, hh, +f.steps || 20);
    const x = { h, prompt, n: list.length, plan, whole: { pieces: [], text: '' }, both: null, sel: null, drafts: [], was: shown, work: Promise.resolve(), stopped: false,
      loras: findLoras(prompt).map(t => { const k = t.name.trim().toLowerCase(), l = lists.loras.find(l => [l.name, l.alias].some(a => a?.trim().toLowerCase() === k));
        return { name: t.name.trim(), words: String(netMeta(l?.path || '').json?.['activation text'] || '').split(/[,\n]/).filter(s => s.trim()) }; }),
      over: { ...cleanForm(), checkpoint: f.checkpoint, arch: f.arch, modules: f.modules, ...own, negative: h.negative ?? '', seed, subseed: r.form.subseed ?? -1, subseedStrength: r.form.subseedStrength ?? 0, styles: [], batch: 1, script: '',
        cn: false, fc: false, ld: false, hr: false, ad: false, ...plan } };
    x.parts = groupPieces(list).map(g => partOf(x, g)); const n = x.parts.length;
    let usual = []; try { usual = JSON.parse(store.get('usual') || '{}')[f.checkpoint]; } catch {}
    const secs = estimate(usual, plan, n + 1), grouped = n < list.length;
    if (!await ask(`Prompt X-ray makes ${n + 1} quick drafts of this picture (${plan.width} × ${plan.height}, ${plan.steps} steps, same seed): one whole, and one without each ${grouped ? 'group of pieces' : 'piece'}.` +
      `${grouped ? ' This prompt is long, so pieces are tested in groups.' : ''} ${secs ? aboutTime(secs).replace(/^./, c => c.toUpperCase()) + ' on this PC.' : 'The first draft shows how long each takes.'} You can stop any time and keep what is done.`, { title: 'Prompt X-ray', ok: 'Start' })) return;
    if (!make(x, [x.whole, ...x.parts])) return; // its toast says why
    X = x; dlg.showModal(); draw();
    clearInterval(timer); timer = setInterval(say, 1000);
    if (r.notes.length) toast(r.notes.join('. '), 'bad');
  }
  // Queues one draft per part. → the set, or null.
  function make(x, parts) {
    const over = s => { s.done = true; return x.work.then(() => { x.set = null; for (const p of parts) p.lost = !p.diff && p !== x.whole; ended(x); }); };
    x.stopped = false;
    x.set = window.Sets.make('xray', 'Prompt X-ray', parts.map(p => ({ over: { ...x.over, prompt: without(x.prompt, p.pieces) }, cap: p === x.whole ? 'whole prompt' : `without ${p.text.slice(0, 40)}`, data: p })), {
      mode: 'txt2img', quiet: true, finish: over, none: over,
      each(job) { // the cleanup lives in this page, so the kept queue leaves these jobs out; onEntry: a stopped, half-made draft has to go too
        Object.assign(job, { pageOnly: true, noRecent: true, hush: true, thumb: stillUrl(x.h), onEntry: en => x.drafts.push(en) });
        job.body.priv = incog || !!x.h.incog;
      },
      cell(c) { // measured one after another: the whole draft comes first
        const p = c.data; p.entry = c.entry;
        x.work = x.work.then(async () => {
          p.px = await thumb(p.entry); p.diff = p === x.whole || !x.whole.px ? null : picDiff(x.whole.px, p.px);
          if (x === X) draw();
        }).catch(e => { p.entry = null; console.error(e); });
      },
    });
    return x.set;
  }
  function ended(x) {
    if (x !== X) return clean(x); // closed meanwhile
    const all = tested(x) === x.parts.length, g = gray(x);
    if (all && !x.stopped && !x.both && g.length > 1 && trimOf(x)) return together(x);
    if (x.both?.diff) x.sel = x.both; // the two pictures to decide by
    else if (all && g.length === 1 && trimOf(x)) x.sel = g[0]; // the same: “Remove the gray piece” is offered now
    else if (!x.sel && tested(x)) x.sel = [...x.parts].filter(p => p.diff).sort((a, b) => b.diff.share - a.diff.share)[0]; // the biggest change, to start with
    draw();
  }
  // Two pieces that hardly matter one at a time (two words for the same thing) can matter together: one more draft without all of them.
  function together(x) {
    const g = gray(x), both = { pieces: g.flatMap(p => p.pieces), text: `the ${count(g)} gray pieces` };
    if (make(x, [both])) x.both = both;
    draw();
  }
  function stop(x) {
    if (!x.set) return;
    const ids = new Set(x.set.cells.map(c => c.jobId)); x.stopped = true;
    queue = queue.filter(j => !ids.has(j.id)); if (!queue.length) qPaused = false;
    if (running && ids.has(running.id)) { stopReq = true; api('/sdapi/v1/interrupt', { method: 'POST' }).catch(() => {}); } // as the queue's Skip
    syncDock();
  }
  // The drafts leave the gallery and the disk (one you saved meanwhile stays); the preview goes back to the picture it showed.
  async function clean(x) {
    const mine = new Set(x.drafts), go = D.history.filter(h => mine.has(h) && h.saved === false); if (!go.length) return;
    const r = await bulk('forget', go); if (!r) return;
    if (mine.has(shown) && D.history.includes(x.was)) shown = x.was;
    dropGone(r.gone); drawImages();
  }

  // ---------- the dialog ----------
  function draw() {
    const x = X; if (!x) return;
    const n = x.parts.length, live = !!x.set && !x.set.done;
    $('#xrGroups').hidden = n === x.n; $('#xrGroups').textContent = `This prompt has ${x.n} pieces, tested in ${n} groups.`;
    if (box.children.length !== n) box.innerHTML = x.parts.map((_, i) => `<button type="button" class="xrp" data-i="${i}"><span></span><b></b></button>`).join('');
    x.parts.forEach((p, i) => { // changed in place, so the keyboard stays where it is
      const b = box.children[i], lv = p.diff ? levelOf(p.diff) : '';
      b.dataset.lv = lv || (p.lost ? 'lost' : 'wait'); b.setAttribute('aria-pressed', x.sel === p);
      b.firstChild.textContent = p.text; b.lastChild.textContent = lv && lv !== 'none' ? `${Math.round(p.diff.share * 100) || '<1'}%` : '';
      b.title = [p.diff ? changeText(p.diff) : p.lost ? 'Not tested' : 'Waiting for its draft', p.lock].filter(Boolean).join('. ');
    });
    // the two pictures; before the whole draft is there, the picture itself
    const pic = (en, cap, i, verdict = '') => `<figure>${en ? `<button type="button" class="setpic" data-pic="${i}" title="Open it big"><img src="${esc(stillUrl(en))}" alt="${esc(cap)}"></button>` : `<div class="xrnone hint">${i ? !x.sel ? 'Click a piece to see the picture without it.' : x.sel.lost ? 'This draft was not made.' : 'This draft is still to come.' : ''}</div>`}<figcaption><b>${esc(cap)}</b><span>${esc(verdict)}</span></figcaption></figure>`;
    const html = pic(x.whole.entry || x.h, x.whole.entry ? 'Whole prompt' : 'The picture itself', 0) + pic(x.sel?.entry, x.sel ? `Without: ${x.sel.text}` : 'Without the piece', 1, x.sel?.diff && changeText(x.sel.diff));
    if ($('#xrPics').dataset.sig !== html) { $('#xrPics').dataset.sig = html; $('#xrPics').innerHTML = html; }
    $('#xrOne').hidden = live || !x.whole.px || !(x.sel?.pieces.length > 1) || x.sel === x.both;
    const g = gray(x), all = tested(x) === n;
    $('#xrGo').hidden = live || !all || !g.length || !may(x) || !trimOf(x); $('#xrGo').textContent = count(g) === 1 ? 'Remove the gray piece' : `Remove the ${count(g)} gray pieces`;
    $('#xrBoth').hidden = live || !all || g.length < 2 || !!x.both?.diff || !trimOf(x);
    $('#xrSee').hidden = live || !x.both?.diff || x.sel === x.both; $('#xrStop').hidden = !live;
    say();
  }
  // The line that says where it stands (every second: the time left, and why it waits).
  function say() {
    const x = X; if (!x) return; if (!dlg.open) return shut();
    const n = x.parts.length, k = tested(x), g = gray(x), word = n < x.n ? 'groups' : 'pieces', live = !!x.set && !x.set.done; let t;
    if (live) {
      const cells = x.set.cells, made = cells.filter(c => c.entry), ours = cells.some(c => c.jobId === running?.id), left = cells.length - made.length;
      const wait = !forgeUp ? 'Waiting for Forge…' : !ours && running ? 'Waiting for the job before it…' : qPaused && !running ? 'The queue is paused.' : '';
      t = wait || (cells[0].data === x.both ? `Checking the ${count(g)} gray pieces together…` : !made.length ? cells[0].data === x.whole ? 'Making the draft with the whole prompt first…' : 'Making the first draft…'
        : `${made.length} of ${cells.length} drafts done · ${aboutTime(median(made.map(c => c.entry.secs || 0)) * left)} left`);
    } else if (!x.whole.px) t = 'The whole-prompt draft was not made, so there is nothing to compare with.';
    else if (k < n) t = `Stopped: ${k} of ${n} ${word} tested.`;
    else if (!g.length) t = 'Done. Every piece that may be removed changes the picture.';
    else if (!trimOf(x)) t = 'Done. No piece changes the picture much by itself, but a prompt needs at least one, so none is removed.';
    else if (g.length > 1 && !x.both?.diff) t = `Done. ${count(g)} pieces hardly change anything by themselves. Check them together before removing them.`;
    else if (g.length > 1 && levelOf(x.both.diff) !== 'none') t = `Done. Taken out together, the ${count(g)} gray pieces change ${Math.round(x.both.diff.share * 100)}% of the picture. Compare the two, then decide.`;
    else t = `Done. ${count(g) === 1 ? '1 piece hardly changes' : `${count(g)} pieces hardly change`} this picture${g.length > 1 ? ', together too' : ''}.`;
    const kept = x.parts.filter(p => p.lock && p.diff && levelOf(p.diff) === 'none'); // gray, but not counted above: say why
    if (!live && k === n && kept.length && (!g.length || !$('#xrGo').hidden)) t += ` Kept anyway: ${kept.map(p => p.text).join(', ')} (a LoRA and its trigger words are never removed for you).`;
    if ($('#xrState').textContent !== t) $('#xrState').textContent = t;
    $('#xrResume').hidden = !(live && forgeUp && qPaused && !running);
  }
  box.onclick = e => { const b = e.target.closest('[data-i]'); if (b && X) { X.sel = X.parts[+b.dataset.i]; draw(); } };
  $('#xrPics').onclick = e => {
    const b = e.target.closest('[data-pic]'); if (!b || !X) return;
    const two = [X.whole.entry || X.h, X.sel?.entry].filter(Boolean); openLb(+b.dataset.pic ? X.sel.entry : two[0], two); // ← → flips between them
  };
  $('#xrStop').onclick = () => { if (X) { stop(X); draw(); } };
  $('#xrResume').onclick = () => { qPaused = false; pump(); say(); };
  $('#xrBoth').onclick = () => together(X);
  $('#xrSee').onclick = () => { X.sel = X.both; draw(); };
  $('#xrOne').onclick = () => {
    const x = X, p = x.sel, parts = groupPieces(p.pieces).map(g => partOf(x, g)); if (!make(x, parts)) return;
    x.parts.splice(x.parts.indexOf(p), 1, ...parts); x.both = x.sel = null; draw();
  };
  $('#xrGo').onclick = async () => {
    const x = X, k = count(gray(x)), prompt = trimOf(x), now = readForm().prompt.trim();
    if (now && now !== x.prompt.trim() && !await ask('The prompt box holds another prompt now. Replace it with this picture’s prompt, trimmed?', { ok: 'Replace it' })) return;
    dlg.close(); show('create');
    window.Undo?.mark(`Prompt X-ray: removed ${plural(k, 'piece')}`); writeForm({ prompt });
    toast(`Removed ${plural(k, 'piece')} that hardly changed the picture. Undo brings ${k === 1 ? 'it' : 'them'} back.`, 'long');
  };
  dlg.addEventListener('cancel', e => { if (X?.set && !X.set.done) { e.preventDefault(); toast('Still making drafts: press Stop or Close'); } }); // a stray click beside the dialog does not end it
  function shut() {
    const x = X; if (!x) return;
    X = null; clearInterval(timer); stop(x); clean(x); // a draft still being made goes when it comes in (ended)
    box.innerHTML = $('#xrPics').innerHTML = $('#xrPics').dataset.sig = '';
  }
  dlg.addEventListener('close', shut); // a browser can deliver this late (a tab in the background): say() looks too, every second
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-xray]'); if (!b) return;
    const h = b.closest('#lightbox') ? lbItems[lbIndex] : shown; if (!h) return;
    if ($('#lightbox').open) $('#lightbox').close();
    start(h);
  });
  window.Xray = { start, results: () => X?.parts.map(p => ({ piece: p.text, level: p.diff ? levelOf(p.diff) : '', ...p.diff })) };
  (window.COMMANDS ||= []).push({ name: 'Prompt X-ray', hint: 'How much each piece of this picture’s prompt changes it', keys: 'xray prompt pieces words remove trim useless compare without',
    run: () => { const h = $('#lightbox').open ? lbItems[lbIndex] : shown; if (!h) return toast('Make or open a picture first'); if ($('#lightbox').open) $('#lightbox').close(); start(h); } });
}
