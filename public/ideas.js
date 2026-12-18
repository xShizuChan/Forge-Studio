// Forge Studio: Ideas. Ready-made setups in one dialog (#ideasDlg, opened from Library → Presets → Ideas…, from the empty picture area and
// from Ctrl+K): a pick sets the size and adds the words, so the user only types who or what the picture shows. "In season" shows a few
// ideas for Halloween, Christmas and summer at that time of year. Nothing is saved: a pick is one undo step, and picking another swaps
// the last pick's words. A module loaded after app.js (uses $, readForm, writeForm, show, setMode, mode, shape, family, landed, toast…);
// the helpers at the top touch no DOM (test.mjs).
import { hasParts, removeParts, tidy, poseForm } from './poses.js';

export const SEASONS = { halloween: 'Halloween', christmas: 'Christmas', summer: 'Summer' };
// The season of a date (this PC's own): Halloween 1 Oct to 1 Nov, Christmas 1 to 26 Dec, summer June to August; else ''.
// ponytail: fixed dates, northern summer; a setting if someone asks
export function seasonOf(date) {
  const m = date.getMonth(), d = date.getDate();
  return m === 9 || (m === 10 && d === 1) ? 'halloween' : m === 11 && d <= 26 ? 'christmas' : m >= 5 && m <= 7 ? 'summer' : '';
}
// { id, name, hint, shape, tags, text, season? }: all safe for work. tags for the tag models, text for the sentence models.
// Optional: who (the placeholder subject), up / cut (turn on the Then step Upscale / Remove background), count (the × box).
export const IDEAS = [
  { id: 'h-witch', season: 'halloween', name: 'Witch on a broom', hint: 'Night sky and a full moon', shape: 'portrait',
    tags: 'halloween, witch hat, black dress, riding broom, night sky, full moon, bats', text: 'dressed as a witch, riding a broom across a night sky with a full moon and bats' },
  { id: 'h-pumpkin', season: 'halloween', name: 'Pumpkin patch', hint: "Jack-o'-lanterns at dusk", shape: 'landscape',
    tags: "halloween, pumpkin patch, jack-o'-lantern, autumn leaves, dusk, lantern light", text: 'in a pumpkin patch at dusk among glowing jack-o\'-lanterns and autumn leaves' },
  { id: 'h-house', season: 'halloween', name: 'Haunted house', hint: 'Fog and bare trees', shape: 'tall',
    tags: 'halloween, haunted house, fog, bare trees, moonlight, spooky', text: 'in front of a haunted house in the fog, under bare trees and moonlight' },
  { id: 'h-party', season: 'halloween', name: 'Costume party', hint: 'Vampire costume, orange and purple lights', shape: 'square',
    tags: 'halloween, costume party, vampire costume, candy, orange and purple lights', text: 'at a Halloween costume party in a vampire costume, with candy and orange and purple lights' },
  { id: 'c-cabin', season: 'christmas', name: 'Snowy cabin', hint: 'Warm windows, snow falling', shape: 'landscape',
    tags: 'christmas, snowy cabin, pine trees, warm window light, snowing, night', text: 'by a snowy cabin among pine trees, warm light in the windows, snow falling at night' },
  { id: 'c-santa', season: 'christmas', name: 'Santa outfit', hint: 'Red and white, holding a gift', shape: 'portrait',
    tags: 'christmas, santa hat, santa costume, red and white, holding gift, snow', text: 'wearing a red and white Santa outfit and hat, holding a gift in the snow' },
  { id: 'c-market', season: 'christmas', name: 'Christmas market', hint: 'String lights and hot chocolate', shape: 'tall',
    tags: 'christmas market, string lights, wooden stalls, hot chocolate, scarf, evening', text: 'at a Christmas market under string lights, holding hot chocolate, wrapped in a scarf' },
  { id: 'c-fire', season: 'christmas', name: 'By the fireplace', hint: 'Cozy sweater, warm light', shape: 'square',
    tags: 'christmas, fireplace, christmas tree, stockings, cozy sweater, warm lighting, indoors', text: 'sitting by a fireplace next to a Christmas tree in a cozy sweater, in warm light' },
  { id: 's-beach', season: 'summer', name: 'Beach day', hint: 'Sun hat and sundress', shape: 'landscape',
    tags: 'summer, beach, ocean, blue sky, sun hat, sundress, sunlight', text: 'on a sunny beach by the ocean in a sundress and a sun hat' },
  { id: 's-festival', season: 'summer', name: 'Summer festival', hint: 'Yukata, fireworks, lanterns', shape: 'portrait',
    tags: 'summer festival, yukata, fireworks, night, paper lanterns, food stalls', text: 'at a summer night festival in a yukata, with fireworks and paper lanterns behind' },
  { id: 's-icecream', season: 'summer', name: 'Ice cream', hint: 'Cheerful, in the shade', shape: 'square',
    tags: 'summer, eating ice cream, hot day, shade, t-shirt, cheerful', text: 'eating ice cream in the shade on a hot day, cheerful' },
  { id: 's-sunflower', season: 'summer', name: 'Sunflower field', hint: 'Straw hat, bright sky', shape: 'tall',
    tags: 'summer, sunflower field, straw hat, blue sky, clouds, bright', text: 'in a field of sunflowers under a bright blue sky, wearing a straw hat' },
  // Everyday: always on offer, for a first picture
  { id: 'e-profile', name: 'Profile picture', hint: 'Square, centered', shape: 'square',
    tags: 'portrait, upper body, looking at viewer, simple background, centered', text: 'a portrait from the chest up, looking at the viewer, centered on a simple background' },
  { id: 'e-phone', name: 'Phone wallpaper', hint: 'Tall. Then: Upscale', shape: 'tall', up: true,
    tags: 'full body, scenic background, vertical composition, detailed background', text: 'shown full body in a tall vertical picture with a detailed scenic background' },
  { id: 'e-desktop', name: 'Desktop wallpaper', hint: 'Wide. Then: Upscale', shape: 'wide', up: true,
    tags: 'wide shot, scenery, detailed background, cinematic lighting', text: 'in a wide cinematic picture with a detailed scenic background' },
  { id: 'e-stickers', name: 'Sticker pack', hint: '4 pictures. Then: Remove background', shape: 'square', count: 4, cut: true,
    tags: 'chibi, sticker, white outline, simple background, white background, full body', text: 'as a cute chibi sticker with a white outline on a plain white background' },
  { id: 'e-body', name: 'Full-body character', hint: 'Head to toe', shape: 'portrait',
    tags: 'full body, standing, simple background, character design', text: 'standing, shown from head to toe on a simple background' },
  { id: 'e-scenery', name: 'Scenery', hint: 'No people', shape: 'landscape', who: { tags: 'mountain lake at sunrise', text: 'a mountain lake at sunrise' },
    tags: 'scenery, no humans, detailed background, wide shot', text: 'a wide landscape with no people and a detailed background' },
];
// The ideas on offer on a date: the ones for its season first, then the ones for any time.
export function ideasFor(date) {
  const s = seasonOf(date), now = IDEAS.filter(x => s && x.season === s);
  return [...now, ...IDEAS.filter(x => !x.season)];
}
const SIZES = { square: [1024, 1024], portrait: [832, 1216], landscape: [1216, 832], tall: [768, 1344], wide: [1344, 768] };
const SIZES_SD = { square: [512, 512], portrait: [512, 768], landscape: [768, 512], tall: [448, 768], wide: [768, 448] };
export const ideaSize = (shape, arch) => (arch === 'sd' ? SIZES_SD : SIZES)[shape] || SIZES.square;
export const WHO = { tags: '1girl, long hair, smile', text: 'a girl with long hair, smiling' };

// Put an idea into the prompt. last: what the pick before returned as `last` (or null); have: { recUp, recCut } as the form has them now.
// → { prompt, select ([from, to] of the placeholder subject to type over, or null), form (fields to write), count (the × box, or null
// to leave it), last }. The last pick's words are taken out first (when all of them are still there); what is left is the subject.
// An idea only turns off a Then step or a count that an idea turned on: the user's own stay.
export function applyIdea(prompt, last, idea, style, arch, have = {}) {
  const words = style === 'tags' ? idea.tags : idea.text;
  let subject = String(prompt || '');
  if (last?.parts?.length && hasParts(subject, last.parts)) subject = removeParts(subject, last.parts);
  subject = subject.replace(/[\s,]+$/, '').trim();
  const who = (idea.who || WHO)[style], select = subject ? null : [0, who.length];
  if (!subject) subject = who;
  const [width, height] = ideaSize(idea.shape, arch), form = { width, height }, on = [];
  for (const k of last?.on || []) form[k] = false;
  for (const [k, wants] of [['recUp', idea.up], ['recCut', idea.cut]]) if (wants) { form[k] = true; if (!have[k] || last?.on?.includes(k)) on.push(k); }
  return { prompt: tidy(subject + ', ' + words), select, form, count: idea.count || (last?.count ? 1 : null), last: { parts: [words], on, count: idea.count || 0 } };
}

if (globalThis.document) setup();

function setup() {
  const dlg = $('#ideasDlg'), buttons = [$('#ideasBtn'), $('#ideasEmpty')];
  let last = null; // what the last pick put in (this page visit only)
  const season = () => seasonOf(new Date());
  const refresh = () => {
    const any = ideasFor(new Date()).length > 0;
    $('#ideasBtn').hidden = !any; $('#ideasEmpty').hidden = !any;
    $('#ideasEmpty').textContent = season() ? `See ideas for ${SEASONS[season()]}` : 'Not sure what to make? See ideas';
  };
  function open() {
    const list = ideasFor(new Date()); if (!list.length) return toast('No seasonal ideas right now');
    const arch = family(readForm());
    const group = (title, items) => !items.length ? '' : `<h3>${esc(title)}</h3><div class="sizegrid">` + items.map(x => { const [w, h] = ideaSize(x.shape, arch);
      return `<button class="sizeopt" data-idea="${x.id}">${shape(w, h)}<span><b>${esc(x.name)}</b><span class="hint">${esc(x.hint)} · ${w} × ${h}</span></span></button>`; }).join('') + '</div>';
    $('#ideasList').innerHTML = group(`In season: ${SEASONS[season()]}`, list.filter(x => x.season)) + group('Everyday', list.filter(x => !x.season));
    dlg.showModal();
  }
  async function pick(id) {
    let idea = IDEAS.find(x => x.id === id), told = '', after = ''; if (!idea) return;
    if (idea.cut) { // the cut-out needs Forge's background remover: without it the pictures are made as they are
      const x = await api('/studio/extensions').then(s => s.list?.rembg).catch(() => null);
      if (x && !x.present) { idea = { ...idea, cut: false }; after = 'the pictures will not be cut out. Install the background remover to have them cut out (open a picture → Remove background ▾).'; }
    }
    if (mode !== 'txt2img') { show('create'); setMode('txt2img'); told = 'Switched to Text → Image. '; } // each mode keeps its own prompt: read the form after
    const f = readForm();
    window.Undo?.mark('Idea: ' + idea.name);
    const r = applyIdea(f.prompt, last, idea, poseForm(f.arch, f.checkpoint), family(f), { recUp: f.recUp, recCut: f.recCut });
    writeForm({ ...r.form, prompt: r.prompt });
    if (typeof r.count === 'number') $('#count').value = r.count; // ponytail: the × count is not part of Undo
    last = r.last; dlg.close();
    const p = $('#prompt'); p.focus(); if (r.select) p.setSelectionRange(...r.select); // the placeholder, ready to type over
    landed('#prompt', `${told}${idea.name} set up: type who or what it shows, then press Generate`);
    if (after) toast(`${idea.name}: ${after}`); // a toast stays longer than the note at the prompt
  }
  $('#ideasList').onclick = e => { const b = e.target.closest('[data-idea]'); if (b) pick(b.dataset.idea); };
  buttons.forEach(b => b.onclick = open);
  refresh();
  (window.COMMANDS ||= []).push({ name: 'Ideas: ready-made setups', hint: 'Sets the size and adds the words', keys: 'ideas starter recipes seasonal halloween christmas summer wallpaper sticker profile',
    run: () => { show('create'); open(); } });
}
