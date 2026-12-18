// Forge Studio: Time-lapse. The preview steps Forge shows while a picture is made are kept in the page, and "Save time-lapse" in the open
// picture turns them into a short clip ending on the finished picture (server.mjs /studio/timelapse). Frames live in this page only,
// for the last 6 pictures. A module loaded after app.js (uses $, api, toast, D, shown, showResult, stillUrl, isVid, show…);
// the helpers at the top touch no DOM (test.mjs).

// How the clip runs: more frames, a higher rate. The finished picture stays for 1.5 s.
export const lapsePlan = n => { const fps = n <= 24 ? 8 : n <= 60 ? 12 : 16; return { fps, hold: Math.round(fps * 1.5) }; };
// Half of the frames, the last one always kept, until max are left.
export function thin(list, max = 120) {
  while (list.length > max) list = list.filter((_, i) => i % 2 === 0 || i === list.length - 1);
  return list;
}
// w × h scaled down to a long side of at most long, both sides even (H.264) and never under 2.
export function fitEven(w, h, long = 768) {
  const k = Math.min(1, long / Math.max(w, h)), even = v => Math.max(2, Math.round(v * k / 2) * 2);
  return [even(w), even(h)];
}
// Is a × b the shape of c × d (within tol)? ADetailer's previews are crops of the face: not the picture's shape.
export const sameShape = (aw, ah, bw, bh, tol = 0.03) => Math.abs(aw / ah / (bw / bh) - 1) <= tol;

if (globalThis.document) setup();

function setup() {
  let frames = [], going = false;
  const kept = new Map(); // gallery entry → its preview frames (base64 PNG), the last 6 pictures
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
      for (const b64 of list) {
        try { const i = await load('data:image/png;base64,' + b64); if (sameShape(i.naturalWidth, i.naturalHeight, done.naturalWidth, done.naturalHeight)) jpgs.push(put(i)); } catch {} // a frame that won't open is left out
      }
      if (jpgs.length < 4) return toast('Too few preview steps were kept for a time-lapse of this picture');
      jpgs.push(put(done)); // the finished picture is the last frame, and the poster
      const en = await api('/studio/timelapse', { method: 'POST', body: { file: h.file, time: h.time, ...lapsePlan(jpgs.length), frames: jpgs, poster: cv.toDataURL('image/png') } });
      D.history.unshift(en); $('#lightbox').close(); showResult(en); toast('Time-lapse saved to the gallery');
    } catch (e) {
      if (e.status === 404 && !e.body?.error) toast('Restart Studio once to finish this update, then try again (Settings → About)', 'bad'); // an older server has no such route
      else toast('Time-lapse: ' + e.message, 'bad');
    } finally { going = false; btn.disabled = false; btn.textContent = 'Save time-lapse'; }
  }
  btn.onclick = () => make(lbItems[lbIndex]);
  window.Lapse = {
    start() { frames = []; },
    frame(b64) {
      if (!b64 || b64 === frames.at(-1)) return;
      frames.push(b64); if (frames.length > 240) frames = thin(frames, 120); // ponytail: the thinned list keeps its rhythm only roughly
    },
    done(job, entries) {
      if (job.kind !== 'gen' || job.body?.mode === 'video' || entries.length !== 1 || entries[0].grid || frames.length < 4) return;
      kept.set(entries[0], thin(frames)); frames = [];
      while (kept.size > 6) kept.delete(kept.keys().next().value); // ponytail: frames live in this page only; store them with the picture if people want time-lapses of older pictures
    },
    draw(h) { btn.hidden = !kept.has(h); },
  };
  (window.COMMANDS ||= []).push({ name: 'Save a time-lapse of this picture', hint: 'A clip of the picture forming', keys: 'timelapse clip forming steps video', run: () => make($('#lightbox').open ? lbItems[lbIndex] : shown) });
}
