// Forge Studio: LoRA from one picture (Train a LoRA → Only have one picture?). An Anima checkpoint draws the character of one picture again
// in other poses, places and clothes: the picture is the left half of a wide canvas, the right half is empty, and the prompt says that
// both halves show the same character. The right half is the new picture. The person throws out the bad ones, and the rest goes, with the
// first picture, into LoRA dataset… (pics.js) and on to the Train tab. No extra download. A module loaded after app.js, edit.js, sets.js
// and pics.js (uses $, api, store, toast, plural, lists, listed, forgeUp, mode, incog, shown, isVid, stillUrl, D, show, showResult, queue);
// the helpers at the top touch no DOM (test.mjs).
import { splitParts, isQuality, isLook, isScene } from './cards.js';
import { promptAsTags, pickTagger, tagList } from './picmath.js';
import { parseInfo, pngChunks } from './pnginfo.js';

// The new pictures: a name, what the right half shows (also its caption), other: in other clothes. A bit of everything a LoRA has to
// learn: angles, distances, faces, poses, places, and the character without the usual outfit.
export const VIEWS = [
  { name: 'Full body', view: 'full body, standing straight, front view, whole figure from head to shoes, simple background' },
  { name: 'From behind', view: 'upper body, seen from behind, back view, back of the head, facing away, simple background' },
  { name: 'From the side', view: 'upper body, from the side, profile, looking ahead, simple background' },
  { name: 'Over the shoulder', view: 'upper body, seen from behind, looking back over the shoulder at the viewer, outdoors, street' },
  { name: 'Close-up, smiling', view: 'close-up of the face, looking at viewer, gentle smile, simple background' },
  { name: 'Close-up, serious', view: 'close-up of the face, looking at viewer, serious look, closed mouth, simple background' },
  { name: 'Laughing', view: 'upper body, laughing, eyes closed, open mouth, happy, indoors, cafe' },
  { name: 'Surprised', view: 'upper body, surprised, wide eyes, open mouth, hands near the face, simple background' },
  { name: 'Sitting', view: 'full body, sitting on a chair, hands on the lap, indoors, living room' },
  { name: 'Walking', view: 'full body, walking, outdoors, park, trees, sunny day' },
  { name: 'Turned a little', view: 'upper body, three-quarter view, turned a little to the side, looking away, simple background' },
  { name: 'Reading', view: 'upper body, reading a book, looking down at the book, indoors, library' },
  { name: 'Waving', view: 'upper body, waving one hand, smile, outdoors, beach, sea' },
  { name: 'At night', view: 'upper body, standing in a city street at night, neon lights' },
  { name: 'In a T-shirt', view: 'upper body, wearing a plain white t-shirt and blue jeans, standing, simple background', other: true },
  { name: 'In a winter coat', view: 'upper body, wearing a brown winter coat and a scarf, outdoors, snow, winter', other: true },
];
export const W = 768, H = 1120, GAP = 8; // one half; GAP: the few columns where the halves meet are cut off
const WHO = /^\d\+?(girl|boy)s?$/i;
const WEAR = /\b(shirt|t-shirt|dress|skirt|jacket|coat|sweater|vest|hoodie|kimono|yukata|hakama|uniform|pants|jeans|shorts|boots?|shoes|sandals|socks|thighhighs|stockings|pantyhose|leggings|gloves|hat|cap|beret|hood|ribbons?|bows?|bowtie|necktie|tie|scarf|cape|cloak|robe|armor|apron|glasses|necklace|earrings|jewelry|choker|belt|sash|corset|blouse|cardigan|serafuku|maid|outfit|clothes|costume|sleeves|collar|hairband|headband|hairclip|hairpin|ornament|crown|tiara|flower|rose|eyepatch|bag|headphones)\b/i;
// What a prompt says about the character: { look (who, hair, eyes, body), wear (clothes and what is worn) }, each as one line.
export function whoLooks(prompt) {
  const tags = promptAsTags(prompt).filter(t => !isQuality(t)), who = tags.find(t => WHO.test(t));
  const look = tags.filter(t => !WHO.test(t) && !isScene(t) && isLook(t)), wear = tags.filter(t => !isScene(t) && !isLook(t) && WEAR.test(t) && t.split(' ').length <= 6);
  return { look: [who, ...look].filter(Boolean).join(', '), wear: wear.join(', ') };
}
// The prompt for the wide canvas, and the new picture's own tags (its caption when there is no tagger).
export function viewPrompt(v, look, wear) {
  const parts = splitParts(look), who = parts.find(t => WHO.test(t)) || '1girl', it = /boy/i.test(who) ? 'boy' : 'girl';
  const tags = [who, 'solo', ...parts.filter(t => !WHO.test(t) && t !== 'solo'), ...(v.other ? [] : splitParts(wear))].join(', ');
  return { prompt: `masterpiece, best quality, multiple views, reference sheet, same character twice, ${tags}, on the left: front view. on the right: the same ${it}, ${v.view}`, tags: `${tags}, ${v.view}` };
}
export const VIEW_AVOID = 'worst quality, low quality, blurry, extra hands, bad anatomy, different character, text, speech bubble, border, frame, nsfw, explicit';
// What the trigger word should stand for: the looks, not who and how many (LoRA dataset's "Leave out these tags").
export const lookTags = look => splitParts(look).filter(t => !WHO.test(t) && t !== 'solo').join(', ');
// Which part of a picture (w × h) fills one half: as large as it goes, at (0 left … 1 right) when it is wider than the half. → { x, y, w, h }
export function cropBox(w, h, at = 0.5) {
  const k = Math.min(w / W, h / H), cw = W * k, ch = H * k; // too tall: the top stays, that is where the face is
  return { x: (w - cw) * at, y: 0, w: cw, h: ch };
}
// The model sometimes leaves a strip along a side, white or with a bit of the first picture's background. It ends in a straight line close to
// that side, where nearly every pixel jumps to the next one (at most 8 % in), or in a soft one (6 %); more such lines further in are paving or a
// shelf, and stay. A strip in one plain color may be wider (16 %), and about half of the jumps do, for white next to a cloud is none. Or it is a
// smudge that stands apart: something at the very side, then an empty gap in one color from end to end (10 %). Measured on 47 real pictures.
// RGBA pixels → { x, y, w, h }: the picture without its strips
export function trimEdges(px, w, h) {
  const far = (i, j) => Math.max(Math.abs(px[i] - px[j]), Math.abs(px[i + 1] - px[j + 1]), Math.abs(px[i + 2] - px[j + 2]));
  const side = (len, deep, at) => {
    const count = fn => { let n = 0; for (let k = 0; k < len; k++) if (fn(k)) n++; return n / len; };
    const jump = (d, by = 2, lim = 26) => count(k => far(at(k, d), at(k, d + by)) > lim), near = (d, e, lim) => count(k => far(at(k, d), at(len >> 1, e)) < lim);
    let hard = 0, soft = 0, cut = 0;
    for (let d = 0; d < deep * 0.16; d++) {
      const j = jump(d);
      if (j > 0.75 && d < deep * 0.08 || j > 0.45 && near(d >> 1, d >> 1, 12) > 0.9) hard = d + 2;
      if (d < deep * 0.06 && jump(d, 10, 20) > 0.97) soft = d + 10;
    }
    const edge = hard || soft; let more = false; for (let d = edge + 6; edge && d < deep * 0.24; d++) if (jump(d) > 0.6) more = true;
    if (!more) cut = edge;
    for (let d = 0, odd = []; d < deep * 0.1; d++) { if (near(d, d, 8) > 0.995 && near(d + 5, d, 8) > 0.995) { if (odd.some(o => near(o, d, 40) < 0.97)) cut = Math.max(cut, d); break; } odd.push(d); }
    return cut;
  };
  const l = side(h, w, (k, d) => (k * w + d) * 4), r = side(h, w, (k, d) => (k * w + w - 1 - d) * 4), t = side(w, h, (k, d) => (d * w + k) * 4), b = side(w, h, (k, d) => ((h - 1 - d) * w + k) * 4);
  return { x: l, y: t, w: w - l - r, h: h - t - b };
}

if (globalThis.document) setup();

function setup() {
  const dlg = $('#opDlg'), cv = $('#opPic'), look = $('#opLook'), wear = $('#opWear'), at = $('#opAt'), ckpt = $('#opCkpt'), go = $('#opGo'), E = () => window.Edit;
  let src = null; // { pic (Image), h (its gallery entry, or null: a file), name }
  function draw() {
    const ok = !!src; $('#opHave').hidden = !ok; $('#opDrop').classList.toggle('slim', ok); go.disabled = !ok || !E().ckpts().length || !look.value.trim();
    if (!ok) return;
    const w = src.pic.naturalWidth, h = src.pic.naturalHeight, b = cropBox(w, h, +at.value / 100), x = cv.getContext('2d');
    cv.width = W; cv.height = H; x.imageSmoothingQuality = 'high'; x.drawImage(src.pic, b.x, b.y, b.w, b.h, 0, 0, W, H);
    $('#opAtRow').hidden = b.w > w * 0.92;
  }
  function take(pic, h, prompt = h?.prompt) {
    src = { pic, h }; at.value = 50;
    const t = whoLooks(prompt); look.value = t.look; wear.value = t.wear; $('#opSay').textContent = '';
    $('#opFill').hidden = !(forgeUp && lists.taggers?.length); E().fillCkpt(ckpt, $('#opMore'), h || {}); draw();
  }
  async function open(h) {
    if (mode === 'video') return toast('Leave Video first: the form holds Wan’s settings there', 'bad');
    if (!listed) return toast('Wait until Forge is connected: the model list is not loaded yet');
    src = null; $('#opNeed').hidden = !!E().ckpts().length; $('#opShown').hidden = !shown || isVid(shown); $('#opLast').hidden = !lastLeft().length; look.value = wear.value = ''; E().fillCkpt(ckpt, $('#opMore'), {}); draw(); dlg.showModal();
    if (h && !isVid(h)) try { take(await E().load(stillUrl(h)), h); } catch (e) { toast(e.message, 'bad'); }
  }
  async function file(f) {
    if (!f) return; const url = URL.createObjectURL(f);
    try { const pic = await E().load(url), c = await pngChunks(await f.arrayBuffer()).catch(() => ({})); take(pic, null, parseInfo(c.parameters || '').prompt); } catch { toast('Could not read that picture', 'bad'); } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
  }
  // The WD14 tagger inside Forge says what it sees; the looks and the clothes go into the two boxes.
  async function describe() {
    const b = $('#opFill'), s = src; if (!s) return;
    b.disabled = true; b.textContent = 'Looking…'; if (!store.get('taggerUsed')) toast('The first time, Forge downloads the tagger’s model (a few hundred MB). That can take a few minutes.');
    try {
      const r = await api('/tagger/v1/interrogate', { method: 'POST', body: { image: cv.toDataURL('image/png'), model: pickTagger(lists.taggers), threshold: 0.35 } }), t = whoLooks(tagList(r.caption).join(', ')); store.set('taggerUsed', '1');
      if (s === src) { look.value = t.look; wear.value = t.wear; draw(); }
    } catch (e) { toast('Could not describe the picture: ' + e.message, 'bad'); }
    finally { b.disabled = false; b.textContent = 'Fill these in from the picture'; }
  }

  // ---------- making the pictures ----------
  let last = null; // { set, all }: the newest result, to come back to it after Close
  function results(set, all) { // the window with the views, once nothing else is open
    if (!all.length) return; last = { set, all };
    if ($('dialog[open]')) return setTimeout(() => { if (last?.all === all) results(set, all); }, 500);
    window.Sets.open(set, all, ['<button class="primary" data-foot="use">Use these for a LoRA…</button>', '<button class="ghost" data-foot="again" title="Makes the ones you left out again: they come out different">Make the left-out ones again</button>']);
  }
  function make(views, s) { // s: what this set is made of: { half, look, wear, form, h, png, tags, kept, priv (made in incognito, or from such a picture: it stays that) }
    const wide = E().canvas(W * 2, H), x = wide.getContext('2d'); x.fillStyle = 'rgb(200,200,200)'; x.fillRect(0, 0, W * 2, H); x.drawImage(s.half, 0, 0);
    const mask = E().canvas(W * 2, H), m = mask.getContext('2d'); m.fillStyle = '#000'; m.fillRect(0, 0, W * 2, H); m.fillStyle = '#fff'; m.fillRect(W + GAP / 2, 0, W, H);
    const start = { url: wide.toDataURL('image/png'), w: W * 2, h: H }, black = mask.toDataURL('image/png').split(',')[1];
    const cells = views.map(v => { const p = viewPrompt(v, s.look, s.wear); return { src: start, cap: v.name, data: { v, tags: p.tags }, over: { ...s.form, prompt: p.prompt, negative: VIEW_AVOID } }; });
    return window.Sets.make('onepic', 'New views', cells, { mode: 'img2img', cols: 4,
      hint: 'Leave out the ones that don’t look like your character, or that came out wrong: a LoRA learns mistakes too. 10 good ones are better than 16 with bad ones among them.',
      each(j) {
        Object.assign(j.body.payload, { mask: black, mask_blur: 2, inpainting_fill: 1, inpaint_full_res: false, inpainting_mask_invert: 0 }); // 1: from the gray. Never 2 (noise): with Anima that takes a minute per step
        if (forgeOpts?.anima_do_reference) j.body.payload.override_settings.anima_do_reference = false; // Forge's own edit mode, left on in its settings, would get in the way
        Object.assign(j.body, { priv: s.priv || incog }); Object.assign(j, { pageOnly: true, noRecent: true, hush: true, onEntry: en => { if (stopReq) E().forget(en); } });
      },
      cell(c) { c.wait = cut(c, s).catch(e => { c.lost = true; toast(`Could not keep “${c.cap}”: ${e.message}`, 'bad'); }); },
      async finish(set, made) {
        await Promise.all(made.map(c => c.wait)); results(set, [...s.kept, ...made.filter(c => !c.lost)]);
      },
      none: set => results(set, s.kept), // stopped before the first one: the ones kept from before are still there
      btns: (c, i) => c.out ? `<button class="ghost sm" data-act="in" data-i="${i}">Take it back</button>` : `<button class="ghost sm" data-act="out" data-i="${i}">Leave out</button>`,
      act(c, a) { c.out = a === 'out'; window.Sets.redraw(); },
      foot: {
        use: (_, all) => use(all.filter(c => !c.out), s),
        again: (_, all) => {
          const out = all.filter(c => c.out); if (!out.length) return toast('Press “Leave out” on the ones to make again first');
          if (make(out.map(c => c.data.v), { ...s, kept: all.filter(c => !c.out) })) { $('#setDlg').close(); for (const c of out) E().forget(c.entry); }
        },
      },
    });
  }
  // The right half of the wide picture becomes a gallery picture of its own (unsaved: the dataset gets a copy); the wide one goes.
  async function cut(c, s) {
    const raw = c.entry, pic = await E().load(stillUrl(raw)), half = E().canvas(W - GAP, H); half.getContext('2d').drawImage(pic, -(W + GAP), 0);
    const b = trimEdges(E().pixels(half), W - GAP, H), out = E().canvas(b.w, b.h); out.getContext('2d').drawImage(half, -b.x, -b.y);
    const [en] = await api('/studio/edited', { method: 'POST', body: { file: s.h?.file, time: s.h?.time, view: c.cap, prompt: c.data.tags, model: raw.model, seed: raw.seed, png: out.toDataURL('image/png'), priv: !!raw.incog } });
    c.entry = en; D.history.unshift(en); showResult(en); await E().forget(raw);
  }
  async function use(cells, s) {
    if (cells.length < 4) return toast('Training needs 5 pictures at least: keep 4 of these or more', 'bad');
    let first = s.h; // a file from the PC becomes a gallery picture now, so the dataset can take it
    if (!first) try { [first] = await api('/studio/edited', { method: 'POST', body: { view: 'the first picture', prompt: s.tags, png: s.png, priv: s.priv || incog } }); D.history.unshift(first); s.h = first; } catch (e) { return toast(e.message, 'bad'); }
    window.Pics.openDataset([first, ...cells.map(c => c.entry)], { drop: lookTags(s.look), looks: true, then: (r, word) => { // Cancel there comes back to the views
      $('#setDlg').close(); show('train'); for (const [id, v] of [['trData', r.folder], ['trTrig', word], ['trName', word]]) if (v) { $('#' + id).value = v; $('#' + id).dispatchEvent(new Event('input', { bubbles: true })); }
    } });
  }
  go.onclick = () => {
    const m = E().ckpts().find(x => E().bare(x) === ckpt.value) || E().ckpts()[0], use = m && E().formFor(m); if (!src || !m) return;
    if (!use) return toast('Anima needs a text encoder and a VAE, and Studio found none. Pick them once in Create with the type Anima.', 'bad');
    const k = Math.min(1, 2048 / Math.max(src.pic.naturalWidth, src.pic.naturalHeight));
    const form = { ...cleanForm(), ...use, sampler: 'Euler a', scheduler: 'Simple', steps: 26, cfg: 4.5, shift: 3, i2iSizeMode: 'size', width: W * 2, height: H, i2iResize: '0', i2iDenoise: 1 };
    const half = E().canvas(W, H); half.getContext('2d').drawImage(cv, 0, 0);
    const png = src.h ? '' : E().canvas(Math.round(src.pic.naturalWidth * k), Math.round(src.pic.naturalHeight * k), src.pic).toDataURL('image/png');
    const [l, w] = [look, wear].map(e => e.value.trim().replace(/\s*\n\s*/g, ', ')); // a new line parts tags as a comma does
    if (make(VIEWS, { half, look: l, wear: w, form, h: src.h, priv: incog || !!src.h?.incog, png, tags: viewPrompt({ view: 'front view, looking at viewer' }, l, w).tags, kept: [] })) dlg.close(); // sets.js says so, and opens them when they are done
  };
  at.oninput = draw; look.oninput = draw; $('#opFill').onclick = describe;
  $('#opShown').onclick = async () => { const h = shown; if (h) try { take(await E().load(stillUrl(h)), h); } catch (e) { toast(e.message, 'bad'); } };
  $('#opFile').onchange = e => { file(e.target.files[0]); e.target.value = ''; };
  const drop = $('#opDrop'); drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); }; drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); file([...e.dataTransfer.files].find(f => f.type.startsWith('image/'))); };
  dlg.addEventListener('paste', e => { const f = [...e.clipboardData.files].find(f => f.type.startsWith('image/')); if (f) { e.preventDefault(); file(f); } });
  const lastLeft = () => last ? last.all.filter(c => D.history.includes(c.entry)) : [];
  $('#opLast').onclick = () => { dlg.close(); results(last.set, lastLeft()); };
  $('#opGet').onclick = () => { dlg.close(); show('civitai'); };
  $('#trOne').onclick = () => open(null);
  window.OnePic = { open };
  (window.COMMANDS ||= []).push({ name: 'LoRA from one picture', hint: 'Draws your character again in 16 poses and places, for training', keys: 'train lora single picture one image dataset views character sheet oc', run: () => open($('#lightbox').open ? lbItems[lbIndex] : null) });
}
