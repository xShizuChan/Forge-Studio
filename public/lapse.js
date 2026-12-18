// Forge Studio: Time-lapse. The preview steps Forge shows while a picture is made are kept in the page, and "Save time-lapse" in the open
// picture turns them into a short clip ending on the finished picture (server.mjs /studio/timelapse). Frames live in this page only,
// for the last 6 pictures. A module loaded after app.js (uses $, api, toast, D, shown, showResult, stillUrl, isVid, show…);
// the helpers at the top touch no DOM (test.mjs).

// How the clip runs: more frames, a higher rate. The finished picture stays for 1.5 s.
export const lapsePlan = n => { const fps = n <= 24 ? 8 : n <= 60 ? 12 : 16; return { fps, hold: Math.round(fps * 1.5) }; };
// Every second frame, the last one always kept.
export const halve = list => list.filter((_, i) => i % 2 === 0 || i === list.length - 1);
// Halve until max are left.
export function thin(list, max = 120) {
  while (list.length > max) list = halve(list);
  return list;
}
// Which pass of the picture a progress reading belongs to (0 = the main pass, 1 = the Hires pass, then ADetailer's redraws). A new pass
// starts when the step number goes back down or the step total changes. prev: { pass, step, steps } from the reading before ({ pass: 0 } at
// the start); no step number (another engine): the same pass. ponytail: an ADetailer pass whose first reading is not lower than the last
// reading of the pass before is taken for a continuation (polling is every 0.8 s, so only a very short pass can slip through); sameShape
// below is the second line of defense for that.
export function passOf(prev, step, steps) {
  if (!Number.isFinite(step)) return prev;
  const again = prev.step != null && (step < prev.step || (steps && prev.steps && steps !== prev.steps));
  return { pass: prev.pass + (again ? 1 : 0), step, steps };
}
// w × h scaled down to a long side of at most long, both sides even (H.264) and never under 2.
export function fitEven(w, h, long = 768) {
  const k = Math.min(1, long / Math.max(w, h)), even = v => Math.max(2, Math.round(v * k / 2) * 2);
  return [even(w), even(h)];
}
// Is a × b the shape of c × d (within tol)? A last check on each frame.
export const sameShape = (aw, ah, bw, bh, tol = 0.03) => Math.abs(aw / ah / (bw / bh) - 1) <= tol;

if (globalThis.document) setup();

function setup() {
  // Frames are shrunk to JPEG (long side 768, the clip's own size limit) as they arrive, so a full-size preview method costs little memory.
  const CAP = 16e6; // characters of frames held for one picture, at most
  let frames = [], going = false, collecting = false, passes = 1, track = { pass: 0 }, lastRaw = '', queue = Promise.resolve();
  const kept = new Map(); // gallery entry → its preview frames (JPEG data URLs), the last 6 pictures
  const bytes = list => list.reduce((n, s) => n + s.length, 0);
  const shrink = b64 => new Promise(ok => {
    const i = new Image();
    i.onload = () => { const [w, h] = fitEven(i.naturalWidth, i.naturalHeight), c = Object.assign(document.createElement('canvas'), { width: w, height: h }); c.getContext('2d').drawImage(i, 0, 0, w, h); ok(c.toDataURL('image/jpeg', 0.8)); };
    i.onerror = () => ok(''); i.src = 'data:image/png;base64,' + b64;
  });
  const btn = $('#lbLapse');
  const load = src => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = bad; i.src = src; });
  async function make(h) {
    const list = kept.get(h); if (!list || going) return toast('Only a picture made since this page opened has its steps: make one, then try again');
    going = true; btn.disabled = true; btn.textContent = 'Making the clip…';
    try {
      const done = await load(stillUrl(h)), [W, H] = fitEven(done.naturalWidth, done.naturalHeight);
      const cv = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = cv.getContext('2d'), jpgs = [];
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      const put = i => { g.drawImage(i, 0, 0, W, H); return cv.toDataURL('image/jpeg', 0.85); };
      for (const src of list) {
        try { const i = await load(src); if (sameShape(i.naturalWidth, i.naturalHeight, done.naturalWidth, done.naturalHeight)) jpgs.push(put(i)); } catch {} // a frame that won't open is left out
      }
      if (jpgs.length < 4) return toast('Too few preview steps were kept for a time-lapse of this picture');
      jpgs.push(put(done)); // the finished picture is the last frame, and the poster
      const en = await api('/studio/timelapse', { method: 'POST', body: { file: h.file, time: h.time, ...lapsePlan(jpgs.length), frames: jpgs, poster: cv.toDataURL('image/png') } });
      D.history.unshift(en); $('#lightbox').close(); showResult(en);
      if (en.error) toast(en.error, 'bad'); else toast('Time-lapse saved to the gallery'); // made, but not saved where it should be: it is kept as unsaved
    } catch (e) {
      if (e.status === 404 && !e.body?.error) toast('Restart Studio once to finish this update, then try again (Settings → About)', 'bad'); // an older server has no such route
      else toast('Time-lapse: ' + e.message, 'bad');
    } finally { going = false; btn.disabled = false; btn.textContent = 'Save time-lapse'; }
  }
  btn.onclick = () => make(lbItems[lbIndex]);
  window.Lapse = {
    // Only the main pass (and the Hires pass) of a plain picture is kept: not ADetailer's face redraws, and nothing of a fix, an upscale or a clip.
    start(job) {
      collecting = job.kind === 'gen' && job.body?.mode !== 'video' && !job.body?.from; passes = 1 + (job.form?.hr ? 1 : 0);
      frames = []; track = { pass: 0 }; lastRaw = '';
    },
    frame(b64, st = {}) {
      if (!collecting || st.job_count === 0) return; // idle: the numbers are the last job's
      track = passOf(track, st.sampling_step, st.sampling_steps);
      if (track.pass >= passes || !b64 || b64 === lastRaw) return;
      lastRaw = b64; const list = frames;
      queue = queue.then(() => shrink(b64)).then(j => { // in order; the list keeps filling while the finished picture is already on show
        if (!j) return; list.push(j);
        while (list.length > 240 || (list.length > 8 && bytes(list) > CAP)) list.splice(0, list.length, ...halve(list)); // ponytail: the thinned list keeps its rhythm only roughly
      });
    },
    done(job, entries) {
      if (!collecting || entries.length !== 1 || entries[0].grid) return;
      const list = frames, en = entries[0]; frames = []; collecting = false;
      queue = queue.then(() => {
        if (list.length < 4) return;
        list.splice(0, list.length, ...thin(list)); kept.set(en, list);
        while (kept.size > 6) kept.delete(kept.keys().next().value); // ponytail: frames live in this page only; store them with the picture if people want time-lapses of older pictures
        if ($('#lightbox').open && lbItems[lbIndex] === en) btn.hidden = false;
      });
    },
    draw(h) { btn.hidden = !kept.has(h); },
  };
  (window.COMMANDS ||= []).push({ name: 'Save a time-lapse of this picture', hint: 'A clip of the picture forming', keys: 'timelapse clip forming steps video', run: () => make($('#lightbox').open ? lbItems[lbIndex] : shown) });
}
