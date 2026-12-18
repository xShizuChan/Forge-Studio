// Forge Studio: a character's whole set. One click on a character card (Make… → The whole set…) makes seven pictures of it: a
// profile picture, a phone wallpaper, four stickers (cut out when the background remover is installed) and a manga cameo that
// goes into the manga on one more click. The pictures go through Sets.make (sets.js) and its result dialog. A module loaded after
// app.js (uses $, readForm, family, mode, ask, api, toast, archLabel, cutJob, show…); the helpers at the top touch no DOM (test.mjs).
import { IDEAS, ideaSize } from './ideas.js';
import { applyCard, applyNegative, blockText, splitParts, isQuality } from './cards.js';
import { tidy, poseForm } from './poses.js';

// The prompt for one picture of a character: the card's LoRA, trigger words (and outfit / expression of pick), then the words, then
// the quality words. Story mode uses it too.
export const withCard = (card, arch, words, quality = [], pick = {}) =>
  tidy([applyCard('', 0, card, arch, pick).text, words, quality.join(', ')].filter(Boolean).join(', '));
// The quality words of a prompt ("masterpiece, best quality"…): they carry over to the set, the rest of the prompt does not.
export const qualityOf = prompt => splitParts(prompt).filter(isQuality);
// The form's model and settings, not its extras (as a character sheet: cards.js makeSheet). Story mode uses it too.
export function plainOver(f) {
  const own = { hrPrompt: '', hrNegative: '', cn: false, fc: false, ld: false, subseed: -1, subseedStrength: 0 };
  for (const k of Object.keys(f)) if (/^ad\d+(Prompt|Neg)$/.test(k)) own[k] = '';
  return own;
}

// Expressions for the stickers when the card has fewer than four of its own: [name, tags, text]
const FACES = [['Happy', 'smile, happy', 'smiling happily'], ['Sad', 'sad, teary eyes', 'sad, with teary eyes'],
  ['Angry', 'angry, pout', 'angry and pouting'], ['Surprised', 'surprised, open mouth', 'surprised, with an open mouth']];
const CAMEO = { tags: 'monochrome, greyscale, manga panel, upper body, dynamic angle, screentone',
  text: 'as a black and white manga panel from the chest up, at a dynamic angle, with screentone shading' };
// The seven pictures of a set → [{ key, cap, shape, words, pick, cut }]. style: 'tags' or 'text' (poses.js poseForm).
export function kitCells(card, arch, style) {
  const idea = id => IDEAS.find(x => x.id === id), say = x => style === 'tags' ? x.tags : x.text;
  const outfit = card.outfits?.length ? { outfit: 0 } : {}; // the same clothes in every picture
  const profile = idea('e-profile'), phone = idea('e-phone'), sticker = idea('e-stickers');
  const own = (card.expressions || []).slice(0, 4).map((b, i) => ({ name: b.name || blockText(b, arch).slice(0, 40), pick: { expression: i }, words: '' }));
  const taken = new Set(own.map(x => x.name.toLowerCase()));
  const more = FACES.filter(([n]) => !taken.has(n.toLowerCase())).slice(0, 4 - own.length).map(([name, tags, text]) => ({ name, pick: {}, words: style === 'tags' ? tags : text }));
  return [
    { key: 'profile', cap: 'Profile picture', shape: profile.shape, words: say(profile), pick: outfit, cut: false },
    { key: 'wallpaper', cap: 'Phone wallpaper', shape: phone.shape, words: say(phone), pick: outfit, cut: false },
    ...[...own, ...more].map((x, i) => ({ key: `sticker${i}`, cap: `Sticker · ${x.name}`, shape: sticker.shape,
      words: [say(sticker), x.words].filter(Boolean).join(', '), pick: { ...outfit, ...x.pick }, cut: true })),
    { key: 'cameo', cap: 'Manga cameo', shape: 'portrait', words: say(CAMEO), pick: outfit, cut: false },
  ];
}

if (globalThis.document) setup();

function setup() {
  async function make(card) {
    if (mode === 'video') return toast('Leave Video first: the set is made of pictures (Text → Image)', 'bad');
    const f = readForm(), a = $('#arch').value, size = family(f), list = kitCells(card, a, poseForm(a, f.checkpoint)), name = card.name; // size: the checkpoint's own type, as Ideas
    const noLora = !card.types?.[a]?.lora;
    const q = `Make ${list.length} pictures of ${name}: a profile picture, a phone wallpaper, 4 stickers and a manga cameo? They use the checkpoint and settings in the form now.` +
      (noLora ? `\n\nThis card has no LoRA for ${archLabel(a) || 'the model type in Model'}: only its words go in, so ${name} may not look the same in every picture.` : '');
    if (!await ask(q, { title: 'The whole set', ok: 'Make them' })) return;
    const cut = await api('/studio/extensions').then(s => !!s.list?.rembg?.present).catch(() => false);
    const c0 = structuredClone(card), quality = qualityOf(f.prompt), negative = applyNegative(f.negative, c0, a);
    const own = plainOver(f);
    const cells = list.map(x => { const [width, height] = ideaSize(x.shape, size);
      return { over: { ...own, prompt: withCard(c0, a, x.words, quality, x.pick), negative, seed: -1, batch: 1, script: '', width, height }, cap: x.cap, data: { key: x.key, cut: x.cut } }; });
    window.Sets.make('kit', `${name}: the whole set`, cells, {
      mode: 'txt2img', keep: true, cols: 4, // seven pictures in two rows: the cameo's button needs no scrolling
      hint: 'Click a picture to open it, with everything you can do to a picture.' + (cut ? '' : ' Install the background remover to get see-through stickers (open a picture → Remove background ▾).'),
      cuts: [], cutting: false,
      // The stickers are cut out one after another, each when the one before has landed. One that fails ends the chain (the rest stay
      // as drawn) and, as a soft job, does not pause the user's other waiting jobs.
      cell(c, s) { if (c.data.cut && cut) { s.cuts.push(c); if (!s.cutting) nextCut(s); } },
      btns: (c, i) => c.data.key !== 'cameo' ? '' : c.manga === 'in' ? '<span class="hint">In your manga ✓</span>'
        : `<button class="ghost sm" data-act="manga" data-i="${i}"${c.manga ? ' disabled' : ''}>Add to my manga</button>`,
      async act(c) {
        if (c.manga) return;
        c.manga = 'busy'; window.Sets.redraw();
        try {
          const r = await window.Manga.take({ tpl: 'splash', items: [{ en: c.fin || c.entry }] });
          c.manga = r.pages ? 'in' : ''; // not added: take() or place() has said why
          if (r.pages) toast(`Added as a new page at the end of “${r.book}”`);
        } catch (e) { c.manga = ''; toast('Could not add it to your manga: ' + e.message, 'bad'); }
        window.Sets.redraw();
      },
      finish: (s, made) => window.Sets.open(s, made),
    });
  }
  function nextCut(s) {
    const c = s.cuts.shift(); s.cutting = !!c; if (!c) return;
    cutJob(c.entry, undefined, ens => { const en = ens?.find(x => x.file && !x.error); if (en) { c.fin = en; window.Sets.redraw(); } nextCut(s); }, true);
  }
  window.Kit = { make };
  (window.COMMANDS ||= []).push({ name: 'Character: make the whole set', hint: 'A profile picture, a phone wallpaper, 4 stickers and a manga cameo',
    keys: 'character kit everything profile wallpaper stickers manga cameo', run() {
      const cs = D.characters || [];
      if (!cs.length) return toast('Make a character card first (Library → Characters)');
      if (cs.length === 1) return make(cs[0]);
      show('create'); if (!PINNED.matches || document.documentElement.dataset.lib === 'off') $('#libToggle').click();
      $('#charList').scrollIntoView({ block: 'nearest' }); toast('Click a character, then Make…');
    } });
}
