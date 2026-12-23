// Forge Studio: a clip the page draws itself, frame by frame (living.js: living pictures, mangafilm.js: manga to video). The frames go to the server
// while they are drawn (server.mjs /studio/film), so a long clip needs no more memory than a short one. Uses api, apiError and incog of app.js.

export const FPS = 30;
const EACH = 12; // frames per request
// A hidden tab gets its toBlob only now and then, toDataURL at once.
const jpeg = async cv => document.hidden ? (await fetch(cv.toDataURL('image/jpeg', 0.93))).blob()
  : new Promise((ok, bad) => cv.toBlob(b => b ? ok(b) : bad(new Error('Could not read the picture')), 'image/jpeg', 0.93));

// draw(t): paint second t on the canvas cv; sound: a WAV as a Blob, or nothing; meta: { vmode, file and time (its picture) or title, poster (the second
// its gallery picture is from), priv (incognito) }; say(part): 0 to 1 while it goes on; signal: Stop. → the new gallery entry, or throws (an AbortError when stopped).
export async function makeClip({ cv, draw, secs, sound, meta, say = () => {}, signal }) {
  const send = async (what, body, type = 'application/octet-stream', stop = signal) => {
    const r = await fetch(`/studio/film/${what}?id=${id}`, { method: 'POST', body, headers: { 'content-type': type }, signal: stop }), j = await r.json().catch(() => ({}));
    if (!r.ok) throw apiError(r, j); return j;
  };
  const n = Math.max(1, Math.round(secs * FPS)), id = crypto.randomUUID(); let open = true; // named here, so a Stop finds the clip even before the server has answered
  const drop = () => { if (open) navigator.sendBeacon('/studio/film/stop?id=' + id); open = false; }; // a beacon still goes out while the tab closes
  addEventListener('pagehide', drop);
  try {
    await send('start', JSON.stringify({ ...meta, id, w: cv.width, h: cv.height, fps: FPS, priv: incog || !!meta.priv }), 'application/json');
    if (sound) await send('sound', sound);
    let going = null, some = [];
    for (let i = 0; i < n; i++) {
      signal?.throwIfAborted(); await draw(i / FPS); some.push(await jpeg(cv));
      if (some.length < EACH && i < n - 1) continue;
      await going; going = send('frames', new Blob(some)); going.catch(() => {}); some = []; say((i + 1) / n); // the next ones are drawn while these are on their way
    }
    await going; signal?.throwIfAborted(); open = false; return await send('end', '{}', 'application/json', null); // the last second can't be stopped: so the page never says "stopped" about a clip that is in the gallery
  } finally { drop(); removeEventListener('pagehide', drop); }
}
