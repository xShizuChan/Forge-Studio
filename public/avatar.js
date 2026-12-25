// Forge Studio: Talking avatar (Vary menu → A talking avatar…). Two changes in words (edit.js) close the eyes and open the mouth of a picture;
// of each only that spot goes into the picture, so nothing else moves between the frames. With the background cut out that makes the four
// pictures an avatar app needs (still, blink, talking, talking and blinking). A module loaded after app.js and edit.js (uses $, api, toast,
// start, queue, running, shown, lbItems, lbIndex, stillUrl, fileName, canRedo, listed, mode, fill, CUT_MODELS, cutModel); the helpers at the top touch no DOM (test.mjs).
import { middle, whose } from './edit.js';
import { dilate } from './inpaint.js';
import { alphaBox } from './emote.js';

// Cells that hang together: one of them at least hi, the others at least lo (and inside, when given) → [{ cells, x, y (its middle), w, sum }], biggest first.
function groups(d, cols, rows, hi, lo, inside = () => true) {
  const seen = new Uint8Array(d.length), out = [];
  for (let s = 0; s < d.length; s++) {
    if (seen[s] || d[s] < hi || !inside(s % cols, Math.floor(s / cols))) continue;
    const cells = [s]; let x0 = cols, x1 = 0, y0 = rows, y1 = 0, sum = 0; seen[s] = 1;
    for (let q = 0; q < cells.length; q++) {
      const x = cells[q] % cols, y = (cells[q] - x) / cols; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); sum += d[cells[q]];
      for (let v = Math.max(0, y - 1); v <= Math.min(rows - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(cols - 1, x + 1); u++) { const i = v * cols + u; if (!seen[i] && d[i] >= lo && inside(u, v)) { seen[i] = 1; cells.push(i); } }
    }
    out.push({ cells, x: (x0 + x1) / 2, y: (y0 + y1) / 2, w: x1 - x0 + 1, sum, v: cells.map(i => d[i]).sort((a, b) => b - a)[cells.length >> 2] }); // v: how much its stronger part changed
  }
  return out.sort((p, q) => q.sum - p.sum);
}
const most = v => v.reduce((t, x) => Math.max(t, x), 0);
// Where the eyes are, from how much each cell changed when they closed (changedCells' d): the two spots that are most alike and side by side.
// A ribbon, an earring or a neon sign can change more than they do; eyes that were closed already leave no such pair.
// → { cells, x, y (the middle between them), dx, dy (from the left eye to the right one), one (only one was found) }, or null.
export function eyesOf(d, cols, rows) {
  const top = most(d), all = groups(d, cols, rows, Math.min(0.45, top * 0.55), top * 0.22, (x, y) => x && y && x < cols - 1 && y < rows - 1), like = (p, q) => Math.min(p, q) / Math.max(p, q); let best = null, score = 0;
  all.forEach((a, i) => { for (const b of all.slice(i + 1)) {
    const x = Math.abs(b.x - a.x), y = Math.abs(b.y - a.y), far = Math.hypot(x, y), w = Math.max(a.w, b.w), s = like(a.sum, b.sum) * like(a.w + 1, b.w + 1) * Math.min(a.v, b.v) * x / far, big = s * (a.sum + b.sum);
    if (s > 0.2 && y < x * 0.7 && far > w * 0.8 && far < w * 6 && far < cols * 0.7 && big > score) { score = big; best = a.x < b.x ? [a, b] : [b, a]; }
  } });
  if (!best) { const a = all.find(g => g.v > 0.45 && g.sum > 13); return a ? { cells: a.cells, x: a.x, y: a.y, dx: a.w * 2, dy: 0, one: true } : null; } // winking, or half the face is hidden
  const [l, r] = best; return { cells: [...l.cells, ...r.cells], x: (l.x + r.x) / 2, y: (l.y + r.y) / 2, dx: r.x - l.x, dy: r.y - l.y };
}
// The mouth, from how much each cell changed when it opened: the strongest spot below the middle of the eyes, in the head's own direction
// (a third to a bit over one eye distance down, under half to each side). → { cells }, or null: it did not change (it is open already).
export function mouthOf(d, cols, rows, eyes, dark = d) {
  const far = Math.hypot(eyes.dx, eyes.dy), ux = eyes.dx / far, uy = eyes.dy / far;
  const place = i => { // how likely a mouth is there, 0 to 1: with two eyes it is about two thirds of their distance below them (a button on a collar is not)
    const px = i % cols - eyes.x, py = Math.floor(i / cols) - eyes.y, down = (py * ux - px * uy) / far, side = (px * ux + py * uy) / far;
    return eyes.one ? +(down > 0.32 && down < 1.3 && Math.abs(side) < 0.9) : down > 0.32 && down < 1.2 && Math.abs(side) < 0.45 ? Math.exp(-((down - 0.66) ** 2 + side ** 2) / 0.05) : 0;
  };
  const here = d.filter((_, i) => place(i)), skin = middle(here), over = d.map((v, i) => place(i) ? v - skin : 0); // the skin around it can come back lighter or darker as a whole
  const base = middle(dark.filter((_, i) => place(i))), at = dark.map((v, i) => Math.max(0, v - base) * place(i)), top = most(at); if (top < 0.1) return null;
  const [from] = groups(at, cols, rows, top * 0.55, top * 0.25)[0].cells, lo = Math.max(0.025, 3 * middle(here.map(v => Math.abs(v - skin)))); // all of the old mouth has to go, the thin ends of a smile too
  const g = groups(over, cols, rows, Math.min(over[from], lo * 2), lo).find(g => g.cells.includes(from)); return g?.cells.length > 2 ? g : null; // one cell: an open mouth that opened a little more
}
// A spot's cells as a mask (0 / 255), a little bigger than the spot.
export function spotMask(cells, cols, rows, grow = 2) { const m = new Uint8Array(cols * rows); for (const i of cells) m[i] = 255; return dilate(m, cols, rows, grow); }

if (globalThis.document) setup();

function setup() {
  const dlg = $('#avDlg'), cv = $('#avPic'), say = $('#avSay'), go = $('#avGo'), cut = $('#avCut'), by = $('#avCutBy'), ckpt = $('#avCkpt'), E = () => window.Edit;
  const NAMES = ['1 still', '2 blink', '3 talking', '4 talking and blinking'];
  let av = null; // the picture on show: { h, pic, busy, eyes, mouth (canvases with only that spot), shut (the mouth one is the closed mouth: it was open), alone (without its background), frames }
  const made = new Map(); // the last four of this visit by their picture's file, as they were left: big canvases, so not more
  let mic = null, asking = false, raf = 0, talk = 0, blink = 0, nextBlink = 0, fake = 0, on = -1; // talk, blink, fake: until when (performance.now()); on: the frame on the canvas

  // ---------- making the frames ----------
  // One change of the picture (edit.js): the answer and how much each cell moved. It waits its turn in the queue.
  const changed = (a, words) => new Promise((ok, bad) => {
    let came = false, j = null;
    E().change(a.h, words, async (raw, small) => {
      came = true; try { const ans = await E().load(stillUrl(raw)); await E().forget(raw); ok({ ans, ...E().compare(ans, small) }); } catch (e) { bad(e); }
    }, ckpt.value).then(job => {
      if (!(j = job)) return bad(new Error('')); // change said why
      start(j); const t = setInterval(() => {
        if (came) return clearInterval(t); if (running?.id === j.id) { a.now = $('#progText').textContent; return; }
        if (!queue.some(q => q.id === j.id)) { clearInterval(t); bad(new Error('Stopped.')); }
      }, 400);
    }, bad);
  });
  async function make(a) { // → { eyes, mouth, shut, alone, note }: an avatar made before stays until all of it is there
    const who = whose(a.h.prompt), W = a.pic.width, H = a.pic.height;
    const layer = (c, cells) => { // in the tone right around the spot: a patch of skin that is only a little lighter would flicker
      const mask = spotMask(cells, c.cols, c.rows), rim = spotMask(cells, c.cols, c.rows, 4).map((v, i) => v && !mask[i]);
      return E().part(c.ans, { ...c, shift: c.ch.map(v => middle(v.filter((_, i) => rim[i])) * 255) }, mask, W, H);
    };
    // One change at a time until one of them shows: the model does not always do it, and now and then another picture comes back
    const step = async (n, tries, find) => { for (const [text, words, by] of tries) {
      a.step = `${text} (${n} of 2)…`; a.now = ''; const c = await changed(a, words), found = c.same && find(c, by); if (found) return { c, found, by };
    } };
    const doze = ['Closing the eyes', `Close ${who} eyes, sleeping.`]; // without "sleeping" a small face did it in 3 of 6 tries, with it in 6 of 6
    const eyes = await step(1, [doze, doze, doze], c => eyesOf(c.d, c.cols, c.rows));
    if (!eyes) throw new Error('Could not find the eyes. It works best when the face is large and seen from the front, with open eyes.');
    const opens = ['Opening the mouth', `Open ${who} mouth.`, -0.5], closes = ['Closing the mouth', `Close ${who} mouth.`, 0.5]; // no change when it opens: it is open in the picture already
    const mouth = await step(2, [opens, closes, opens, closes], (c, by) => mouthOf(c.d, c.cols, c.rows, eyes.found, c.ch[1].map((v, i) => (v + c.ch[2][i]) * by))); // an open mouth is darker or redder than skin
    if (!mouth) throw new Error('Could not find the mouth. It works best when the face is large and seen from the front.');
    let note = '', alone = null; a.step = 'Cutting out the background…'; a.now = ''; if (!a.h.cutout) alone = await without(a).catch(e => { note = /no background remover/i.test(e.message) ? 'The background stays: this Forge has no background remover. The Cutout tab can install it.' : 'The background stays: ' + e.message; return null; });
    return { eyes: layer(eyes.c, eyes.found.cells), mouth: layer(mouth.c, mouth.found.cells), shut: mouth.by > 0, alone, note };
  }
  // The picture without its background (the background remover chosen in Studio): its edges have none of the background's color left.
  async function without(a) {
    const { pic } = a, model = cutModel(); if (model === 'birefnet-general' && !store.get('birefnetOk')) toast('The first time, Forge downloads this background remover (about 1 GB), so it can take a few minutes');
    const { image } = await api('/studio/rembg-any', { method: 'POST', body: { image: E().canvas(pic.width, pic.height, pic).toDataURL('image/png'), model } });
    if (model === 'birefnet-general') store.set('birefnetOk', '1'); a.by = model; return E().canvas(pic.width, pic.height, await E().load(image));
  }
  function frames(a) { // still, blink, talking, both: all cut to the same box, so they sit exactly on each other
    const W = a.pic.width, H = a.pic.height, open = !!a.shut;
    const all = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([eyes, talks]) => {
      const c = E().canvas(W, H, a.alone && cut.checked ? a.alone : a.pic), x = c.getContext('2d'); x.globalCompositeOperation = 'source-atop'; // only on the character
      if (eyes) x.drawImage(a.eyes, 0, 0); if (!!talks !== open) x.drawImage(a.mouth, 0, 0); return c;
    });
    const b = alphaBox(E().pixels(all[0]), W, H); if (!b) return all;
    return all.map(c => { const o = E().canvas(b.w, b.h); o.getContext('2d').drawImage(c, -b.x, -b.y); return o; });
  }

  // ---------- the window ----------
  function draw() {
    const a = av; if (!a) return; const has = !!a.frames;
    $('#avHave').hidden = !has; $('#avMore').hidden = has || ckpt.options.length < 2; $('#avAgain').hidden = !has; $('#avAgain').disabled = a.busy; $('#avCutRow').hidden = !a.alone; $('#avCutWith').hidden = !a.alone || !cut.checked; if (!(by.disabled = !!a.busy)) by.value = a.by || cutModel();
    go.textContent = has ? 'Download the 4 pictures' : 'Make it talk'; go.disabled = a.busy || !(has || E().ready('av')); $('#avMic').textContent = mic ? 'Stop the microphone' : 'Test with my microphone'; on = -1;
    if (has) { if (!raf) raf = requestAnimationFrame(loop); } else { cv.width = a.pic.width; cv.height = a.pic.height; cv.getContext('2d').drawImage(a.pic, 0, 0); }
  }
  async function run() {
    const a = av; if (!a || a.busy) return; a.busy = true; draw();
    const t = setInterval(() => { if (av === a) say.textContent = a.now ? `${a.step} ${a.now}` : a.step || ''; }, 300);
    try { Object.assign(a, await make(a)); a.frames = frames(a); a.end = a.note || 'Done. It blinks by itself; test the voice below.'; if (!dlg.open || av !== a) toast('Your talking avatar is ready: open it again from the same picture’s Vary menu'); }
    catch (e) { a.end = e.message + (a.frames && e.message ? ' The one you had is still here.' : ''); }
    clearInterval(t); a.busy = false; if (av === a) { say.textContent = a.end; draw(); }
  }
  async function open(h) {
    if (!canRedo(h)) return;
    if (mode === 'video') return toast('Leave Video first: the form holds Wan’s settings there', 'bad');
    if (!listed) return toast('Wait until Forge is connected: the model list is not loaded yet');
    if (av?.h.file !== h.file) {
      let a = made.get(h.file); if (!a) try {
        const p = await E().load(stillUrl(h)), k = 2048 / Math.max(p.width, p.height); // bigger than any stream shows it, and an avatar is seven pictures of this size
        a = { h, pic: k < 1 ? E().canvas(Math.round(p.width * k), Math.round(p.height * k), p) : p };
      } catch (e) { return toast(e.message, 'bad'); }
      if (dlg.open) return; av = a; say.textContent = a.end || ''; E().fillCkpt(ckpt, $('#avMore'), h);
      made.delete(h.file); made.set(h.file, a); for (const [k, v] of made) if (made.size > 4 && v !== a && !v.busy) made.delete(k);
    }
    fill(by, CUT_MODELS, av.by || cutModel()); E().ready('av'); draw(); dlg.showModal(); draw();
  }

  // ---------- alive: it blinks by itself and opens its mouth when it hears you ----------
  function level() { // how loud it is now, and whether that is speech: clearly over what the room sounds like
    mic.an.getFloatTimeDomainData(mic.buf); let t = 0; for (const v of mic.buf) t += v * v; const v = Math.sqrt(t / mic.buf.length);
    mic.room += (v - mic.room) * (v < mic.room ? 0.2 : 0.002); return v > Math.max(0.01, mic.room * 2.5);
  }
  function loop(t) {
    raf = 0; const a = av; if (!dlg.open || !a?.frames) return;
    if (t > nextBlink) { if (nextBlink) blink = t + 130; nextBlink = t + 2200 + Math.random() * 3800; }
    if (mic ? level() : t < fake && Math.sin(t / 47) + Math.sin(t / 131) > -0.2 && Math.sin(t / 620) > -0.6) talk = t + 90; // fake: syllables and short breaks
    const n = (t < blink ? 1 : 0) + (t < talk ? 2 : 0);
    if (n !== on) { on = n; const f = a.frames[n]; if (cv.width !== f.width || cv.height !== f.height) { cv.width = f.width; cv.height = f.height; } const x = cv.getContext('2d'); x.clearRect(0, 0, cv.width, cv.height); x.drawImage(f, 0, 0); }
    raf = requestAnimationFrame(loop);
  }
  function hush() { if (!mic) return; for (const t of mic.stream.getTracks()) t.stop(); mic.ctx.close().catch(() => {}); mic = null; }
  $('#avMic').onclick = async () => {
    if (mic) { hush(); return draw(); }
    if (asking) return; asking = true; // a second click would open a second stream that nothing stops
    let stream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { return toast(e.name === 'NotAllowedError' ? 'The browser did not allow the microphone. Click the icon left of the address to change that.' : 'No microphone found', 'bad'); } finally { asking = false; }
    if (!dlg.open) return stream.getTracks().forEach(t => t.stop()); // closed while the browser asked
    const ctx = new AudioContext(), an = ctx.createAnalyser(); an.fftSize = 1024; ctx.createMediaStreamSource(stream).connect(an); mic = { stream, ctx, an, buf: new Float32Array(an.fftSize), room: 0.01 }; fake = 0; draw();
  };
  $('#avFake').onclick = () => { hush(); fake = performance.now() + 6000; draw(); };
  cut.onchange = () => { if (av?.frames) { av.frames = frames(av); draw(); } };
  by.onchange = async () => { // only the cutout again, with another background remover
    const a = av; store.set('cutModel', by.value); if (!a?.alone || a.busy) return; a.busy = true; say.textContent = a.end = 'Cutting out the background…'; draw();
    try { a.alone = await without(a); a.frames = frames(a); a.end = 'Cut out again.'; } catch (e) { a.end = 'The cutout stays as it was: ' + e.message; }
    a.busy = false; if (av === a) { say.textContent = a.end; draw(); }
  };
  ckpt.onchange = () => store.set('edCkpt', ckpt.value);
  $('#avAgain').onclick = run;
  go.onclick = () => {
    if (!av?.frames) return run();
    const name = fileName(av.h.file).replace(/\.[^.]+$/, '');
    av.frames.forEach((c, i) => setTimeout(() => { const a = document.createElement('a'); a.href = c.toDataURL('image/png'); a.download = `${name} ${NAMES[i]}.png`; a.click(); }, i * 250)); // as the emote sizes in Cutout
    toast('Four pictures are on their way to your Downloads folder');
  };
  dlg.addEventListener('close', () => { hush(); fake = 0; if (raf) cancelAnimationFrame(raf); raf = 0; });
  document.addEventListener('click', e => { // in the Vary menus, under the preview and in an open picture
    const b = e.target.closest('.libmenu [data-avatar]'); if (!b) return;
    const h = b.closest('#lightbox') ? lbItems[lbIndex] : shown; if (!h) return;
    if ($('#lightbox').open) $('#lightbox').close(); open(h);
  });
  (window.COMMANDS ||= []).push({ name: 'Talking avatar', hint: 'Makes a picture blink and talk along with your voice', keys: 'pngtuber vtuber avatar veadotube microphone stream talk mouth blink',
    run: () => { const h = $('#lightbox').open ? lbItems[lbIndex] : shown; if (!canRedo(h)) return toast('Make or open a picture first'); if ($('#lightbox').open) $('#lightbox').close(); open(h); } });
}
