// Forge Studio: the Send menu for a picture from another site (danbooru.js, civitai.js). Its words (Danbooru tags or a CivitAI
// prompt), the picture, or both go to a mode of Create; the picture also goes to the pose copier and to PNG Info. The page fetches
// the picture itself: Danbooru's through Studio, CivitAI's straight from its picture host, which lets any page read them.
// A module; uses app.js's helpers ($, $$, esc, icon, toast, landed, placePop, show, setMode, MODES).
//
// A picture, as those tabs describe it:
//   tint, url
//   still   it can go as a picture (a video can't)
//   words   what its text is called: 'tags', 'prompt', or '' when it has none
//   all     it has settings too (model, sampler, seed…)
//   stop    why its text can't go right now ('' or missing: it can)
//   write(what, alone)   puts its text ('all': its settings too) into the form; alone: no picture follows, so it says so itself.
//                        Returns what to add to "Start image set: …"
//   info    what PNG Info should know about it (pnginfo.js read)

const PICTURE_MODES = ['img2img', 'inpaint', 'video'];
// The menu's groups: [[title, [[go, label, tip]]]]; go is '<where> <what>'. Pure (test.mjs).
export function sendRows(p, names) {
  const modes = (what, tip) => PICTURE_MODES.map(m => [`${m} ${what}`, names[m], tip]), tags = p.words === 'tags', rows = [];
  if (p.words || p.all) rows.push([tags ? 'Tags' : 'Prompt', [
    ...(p.all ? [['txt2img all', `${names.txt2img}, all settings`, 'Prompt, model, sampler, seed and size go into Create']] : []),
    ...(p.words ? [['txt2img words', names.txt2img + (p.all ? ', prompt only' : ''), tags ? 'Added to the end of your prompt' : 'Takes the place of your prompt (Undo brings it back)']] : []),
  ]]);
  if (p.words && p.still) rows.push([`Picture and ${p.words}`, modes('both', `The picture becomes the start image; its ${p.words} ${tags ? 'are added to your prompt there' : 'takes the place of your prompt there'}`)]);
  if (p.still) rows.push(['Picture only', [...modes('pic', 'The picture becomes the start image; your prompt stays as it is'),
    ['pose pic', 'Pose', 'Copy the pose of this picture'], ['pnginfo pic', 'PNG Info', 'See what is stored in it, describe it, or find your closest style']]]);
  return rows;
}

export const sendBtn = (attr, cls = 'mini') => `<button type="button" class="${cls}" ${attr} aria-haspopup="menu" title="Send the picture or its text to Create, or the picture to PNG Info">Send ${icon('down')}</button>`;

export function sendMenu(btn, p) {
  const m = $('#sendPop'); m.pic = p; m.dataset.tint = p.tint;
  (btn.closest('dialog') || document.body).append(m); // inside the open drawer, else it can't be clicked
  m.innerHTML = sendRows(p, MODES).map(([title, rows]) => `<h3>${esc(title)}</h3>` +
    rows.map(([go, label, tip]) => `<button type="button" data-go="${go}" title="${esc(tip)}">${esc(label)}</button>`).join('')).join('');
  m.showPopover(); placePop(m, btn);
}
if (globalThis.document) $('#sendPop').onclick = e => {
  const b = e.target.closest('[data-go]'); if (!b) return;
  $('#sendPop').hidePopover(); send($('#sendPop').pic, b.dataset.go);
};

async function getPic(url, sorry = 'That picture could not be fetched. Try again in a moment.') { // → the picture as a Blob, or nothing after saying why
  const slow = setTimeout(() => toast('Getting the picture…'), 900); // CivitAI's originals can be 10 MB and more
  try {
    const r = await fetch(url), b = await r.blob();
    if (!r.ok || !b.type.startsWith('image/')) throw new Error('no picture');
    return b;
  } catch { toast(sorry, 'bad'); }
  finally { clearTimeout(slow); }
}

let clicks = 0; // only the newest start image counts: an earlier one that arrives later is dropped
export async function send(p, go) {
  const [to, what] = go.split(' ');
  if (what !== 'pic' && p.stop) return toast(p.stop, 'bad');
  $$('dialog[open]').forEach(d => d.close()); // the drawer it was sent from, and one under it
  if (to === 'pose') return window.Poses.openCopy(getPic(p.url));
  if (to === 'pnginfo') { show('pnginfo'); return window.PngInfo.read(getPic(p.url), p.info); }
  show('create'); setMode(to); // the mode first: each one keeps its own prompt
  const said = what === 'pic' ? '' : p.write(what, to === 'txt2img');
  if (to === 'txt2img') return;
  const my = ++clicks;
  if (to === 'video') window.Video.wantImage();
  const was = window.Inpaint.image(), pic = await getPic(p.url, said ? `The ${p.words} went in, but the picture could not be fetched. Try again in a moment.` : undefined);
  if (!pic || my !== clicks || window.Inpaint.image() !== was) return; // another start image came meanwhile: sent, dropped or pasted
  await window.Inpaint.setImage(pic);
  if (window.Inpaint.image() === was) return; // it could not be read, and setImage said so
  $('#initCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
  landed('#initCard', `Start image set: ${MODES[to]}${said}`);
}
