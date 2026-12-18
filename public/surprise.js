// Forge Studio: Surprise me. A random pose, outfit, place and mood added to the prompt, worded as tags or as text like the pose
// picker does (poses.js poseForm); pressed again, the last surprise is swapped for a new one. With the prompt helper ready
// (helper.js) and its switch on, the helper words the four picks as one scene; any failure gives the plain mix.
// The slot machine (the ▾ beside the button): three reels for character, place and style; lock the ones you like, pull again, then put the
// three in the prompt. It swaps its own last result and Surprise me's, as they share one "last".
// A module loaded after app.js (uses $, readForm, remember, syncUI, toast, D, store…); the helpers at the top touch no DOM (test.mjs).
import { BUILTIN_POSES, ADULT_CAT, poseForm, hasParts, removeParts, tidy } from './poses.js';
import { cardHead } from './cards.js';

const L = list => list.map(([name, tags, text]) => ({ name, tags, text }));
// [name, tags, text]: all plain and safe for work
export const OUTFITS = L([
  ['School uniform', 'school uniform, serafuku, pleated skirt, neckerchief', 'wearing a sailor school uniform with a pleated skirt'],
  ['Summer dress', 'sundress, white dress, sun hat', 'wearing a white sundress and a wide sun hat'],
  ['Hoodie and shorts', 'hoodie, oversized hoodie, shorts, sneakers', 'wearing an oversized hoodie, shorts and sneakers'],
  ['Kimono', 'kimono, floral print, obi, hair ornament', 'wearing a floral kimono with an obi and a hair ornament'],
  ['Office suit', 'business suit, blazer, pencil skirt, white shirt', 'wearing a dark business suit with a blazer and pencil skirt'],
  ['Maid outfit', 'maid, maid headdress, apron, frills', 'wearing a classic maid outfit with a frilled apron and headdress'],
  ['Winter coat', 'winter clothes, coat, scarf, beanie, mittens', 'wearing a warm winter coat, a scarf, a beanie and mittens'],
  ['Sports wear', 'sportswear, track jacket, track pants, sneakers', 'wearing a track jacket, track pants and sneakers'],
  ['Gothic lolita', 'gothic lolita, black dress, frills, lace, bonnet', 'wearing a black gothic lolita dress with lace and a bonnet'],
  ['Denim jacket', 'denim jacket, t-shirt, jeans, casual', 'wearing a denim jacket over a t-shirt and jeans'],
  ['Witch', 'witch, witch hat, cape, long dress', 'dressed as a witch with a pointed hat and a long cape'],
  ['Knight armor', 'armor, knight, gauntlets, cape, sword', 'wearing knight armor with gauntlets and a flowing cape'],
  ['Idol costume', 'idol clothes, frilled skirt, ribbons, microphone', 'wearing a sparkling idol costume with ribbons and a frilled skirt'],
  ['Chef', 'chef, chef hat, apron, white jacket', 'dressed as a chef in a white jacket and a tall hat'],
  ['Pajamas', 'pajamas, striped pajamas, slippers', 'wearing striped pajamas and fluffy slippers'],
  ['Raincoat', 'raincoat, yellow raincoat, rain boots, umbrella', 'wearing a yellow raincoat and rain boots, holding an umbrella'],
  ['Cardigan and skirt', 'cardigan, sweater, long skirt, glasses', 'wearing a soft cardigan, a long skirt and glasses'],
  ['Leather jacket', 'leather jacket, black pants, boots', 'wearing a black leather jacket, black pants and boots'],
  ['Hanfu', 'hanfu, chinese clothes, wide sleeves, hair stick', 'wearing a flowing hanfu with wide sleeves'],
  ['Detective', 'trench coat, deerstalker, magnifying glass', 'dressed as a detective in a trench coat, holding a magnifying glass'],
  ['Sailor', 'sailor, sailor hat, navy uniform', 'wearing a navy sailor uniform and a sailor hat'],
  ['Princess gown', 'ball gown, tiara, long gloves, elegant', 'wearing an elegant ball gown, a tiara and long gloves'],
  ['Overalls', 'overalls, striped shirt, rolled sleeves', 'wearing denim overalls over a striped shirt'],
  ['Turtleneck', 'turtleneck sweater, long coat, scarf', 'wearing a turtleneck sweater under a long coat'],
  ['Cyberpunk', 'cyberpunk, techwear, neon trim, headphones', 'wearing glowing cyberpunk techwear and headphones'],
  ['Nurse', 'nurse, nurse cap, white uniform', 'wearing a white nurse uniform and cap'],
  ['Hiking gear', 'hiking, backpack, windbreaker, hiking boots', 'wearing a windbreaker, hiking boots and a backpack'],
  ['Shrine maiden', 'miko, hakama, white kimono, red hakama', 'dressed as a shrine maiden in a white top and red hakama'],
  ['Band shirt', 'band t-shirt, ripped jeans, wristband', 'wearing a band t-shirt and ripped jeans'],
  ['Lab coat', 'lab coat, glasses, clipboard', 'wearing a lab coat and glasses, holding a clipboard'],
]);
export const SCENES = L([
  ['Cherry blossoms', 'outdoors, cherry blossoms, petals, park', 'under blooming cherry trees with petals drifting in the air'],
  ['Beach', 'beach, ocean, sand, blue sky', 'on a sandy beach by the ocean under a blue sky'],
  ['Cafe', 'indoors, cafe, coffee cup, window', 'in a cozy cafe by the window with a cup of coffee'],
  ['Library', 'library, bookshelf, books, indoors', 'in a quiet library surrounded by tall bookshelves'],
  ['City at night', 'city, night, neon lights, street', 'on a city street at night lit by neon signs'],
  ['Classroom', 'classroom, desk, chalkboard, indoors', 'in a sunny classroom between the desks'],
  ['Forest path', 'forest, path, trees, sunlight through leaves', 'on a forest path with sunlight coming through the leaves'],
  ['Snowy town', 'snow, winter, town, snowing', 'in a small town while snow falls'],
  ['Rooftop', 'rooftop, city skyline, fence, sky', 'on a rooftop above the city skyline'],
  ['Flower field', 'flower field, sunflowers, countryside', 'in a wide field of sunflowers'],
  ['Train station', 'train station, platform, train', 'on a train station platform as a train pulls in'],
  ['Bedroom', 'bedroom, bed, curtains, indoors', 'in a tidy bedroom with soft curtains'],
  ['Shrine', 'shrine, torii, stone lantern, stairs', 'at a shrine with a red torii gate and stone lanterns'],
  ['Castle hall', 'castle, throne room, pillars, banners', 'in a grand castle hall with tall pillars and banners'],
  ['Kitchen', 'kitchen, cooking, indoors, counter', 'in a bright kitchen, cooking at the counter'],
  ['Rainy street', 'rain, street, puddles, umbrella', 'on a rainy street with puddles reflecting the lights'],
  ['Mountain top', 'mountain, summit, clouds, scenery', 'on a mountain top above the clouds'],
  ['Aquarium', 'aquarium, fish, blue light, glass', 'in an aquarium in front of a huge tank of fish'],
  ['Amusement park', 'amusement park, ferris wheel, balloons', 'at an amusement park with a ferris wheel behind'],
  ['Garden', 'garden, roses, fountain, hedge', 'in a rose garden by a small fountain'],
  ['Space station', 'space station, window, earth, sci-fi', 'inside a space station with Earth outside the window'],
  ['Desert', 'desert, sand dunes, sun', 'among golden sand dunes in the desert'],
  ['Lake pier', 'lake, pier, water, reflection', 'on a wooden pier over a calm lake'],
  ['Market', 'market, stalls, lanterns, crowd', 'in a busy market lined with lantern-lit stalls'],
  ['Music room', 'music room, piano, sheet music', 'in a music room next to a grand piano'],
  ['Autumn park', 'autumn, falling leaves, park, bench', 'in a park in autumn with falling orange leaves'],
  ['Greenhouse', 'greenhouse, plants, glass roof', 'in a glass greenhouse full of plants'],
  ['Art studio', 'art studio, easel, canvas, paint', 'in an art studio beside an easel and paints'],
  ['Bridge at sunset', 'bridge, river, sunset', 'on a bridge over a river at sunset'],
  ['Arcade', 'arcade, arcade cabinet, colorful lights', 'in an arcade full of glowing game cabinets'],
]);
export const LOOKS = L([
  ['Golden hour', 'golden hour, warm lighting, lens flare', 'warm golden hour light'],
  ['Soft morning', 'morning, soft lighting, pastel colors', 'soft morning light and pastel colors'],
  ['Moody night', 'night, moody, dark, rim lighting', 'a moody night with rim lighting'],
  ['Dreamy', 'dreamy, bokeh, depth of field, sparkle', 'a dreamy look with soft bokeh'],
  ['Cinematic', 'cinematic lighting, dramatic shadows', 'cinematic light and dramatic shadows'],
  ['Cheerful', 'bright, vivid colors, happy', 'bright vivid colors and a cheerful mood'],
  ['Calm', 'calm, serene, soft colors', 'a calm, serene mood in soft colors'],
  ['Rainy blue', 'blue theme, overcast, wet', 'cool blue tones under an overcast sky'],
  ['Neon glow', 'neon lights, glowing, purple and blue', 'a glow of purple and blue neon'],
  ['Candlelight', 'candlelight, warm, dim lighting', 'warm dim candlelight'],
  ['Backlit', 'backlighting, silhouette glow, sunlight', 'strong backlight from the sun'],
  ['Nostalgic', 'nostalgic, film grain, faded colors', 'a nostalgic look with film grain and faded colors'],
  ['Mysterious', 'fog, mysterious, volumetric lighting', 'mysterious fog with beams of light'],
  ['Sparkling', 'sparkle, glitter, magical, light particles', 'magical sparkles and floating light'],
  ['Studio light', 'studio lighting, simple background, sharp focus', 'clean studio lighting'],
]);

// One pose (never the adult group), outfit (unless outfit: false), place and look, worded as tags or text.
// rand: () => [0, 1). → { kinds: ['Pose', 'Outfit'?, 'Place', 'Mood'], names, parts: the prompt pieces, all in the same order }
export function surprise(rand, style, poses = BUILTIN_POSES, { outfit = true } = {}) {
  const pick = list => list[Math.min(list.length - 1, Math.floor(rand() * list.length))];
  const chosen = [['Pose', pick(poses.filter(p => p.cat !== ADULT_CAT))], outfit && ['Outfit', pick(OUTFITS)], ['Place', pick(SCENES)], ['Mood', pick(LOOKS)]].filter(Boolean);
  return { kinds: chosen.map(c => c[0]), names: chosen.map(c => c[1].name), parts: chosen.map(c => style === 'tags' ? c[1].tags : c[1].text) };
}
// The prompt with the last surprise taken out (only when all of it is still there) and the new parts added at the end.
export function swapSurprise(prompt, old, parts) {
  let p = String(prompt || '');
  if (old?.length && hasParts(p, old)) p = removeParts(p, old);
  p = p.replace(/[\s,]+$/, '');
  return tidy((p ? p + ', ' : '') + parts.join(', '));
}

// Where each reel stops: the old place for a held reel (was: the places of the pull before), else a random one; -1 for a reel with nothing in it.
export const spinReels = (rand, lists, held = [], was = null) => lists.map((l, i) =>
  !l.length ? -1 : held[i] && was && was[i] >= 0 && was[i] < l.length ? was[i] : Math.min(l.length - 1, Math.floor(rand() * l.length)));
// The words a reel's pick adds: a card's LoRA and trigger or a catalog style (add), else the tags or the sentence.
export const reelPart = (item, style) => !item ? '' : item.add || (style === 'tags' ? item.tags : item.text) || '';

if (globalThis.document) setup();

function setup() {
  let last = null, going = false; // last: the parts the last press put in (in this page only)
  const btn = $('#surpriseBtn');
  async function press() {
    if (going) return;
    const f = readForm(), style = poseForm(f.arch, f.checkpoint), prompt = $('#prompt').value;
    const outfit = !(window.Cards?.whoIn(prompt, D.characters) || []).some(c => c.outfit); // a character card's outfit is in already
    const s = surprise(Math.random, style, BUILTIN_POSES, { outfit });
    let parts = s.parts;
    if (window.Helper?.ready() && D.settings.surpriseHelper !== false) {
      going = true; btn.disabled = true; btn.textContent = 'Thinking…';
      try {
        const base = last && hasParts(prompt, last) ? removeParts(prompt, last) : prompt, protectedBase = window.Helper.protect(base).text;
        const r = await window.Helper.ask('surprise', style === 'tags' ? 'tags' : 'sentences',
          `Start: ${protectedBase.slice(0, 600) || '(empty)'}\n${s.kinds.map((k, i) => `${k}: ${s.parts[i]}`).join('\n')}`,
          { signal: AbortSignal.timeout(20e3) });
        const words = style === 'tags' ? r.text.split(/,\s*/).filter(t => t && !hasParts(base, [t])).join(', ') : r.text; // tags the prompt has already stay out
        if (words) parts = [words];
      } catch {} // 20 s, Ollama gone, nothing usable: the plain mix
      finally { going = false; btn.disabled = false; btn.textContent = 'Surprise me'; }
    }
    const now = $('#prompt').value; // typed meanwhile: work on that
    window.Undo?.mark('Surprise me');
    $('#prompt').value = swapSurprise(now, last, parts); last = parts; remember(); syncUI();
    toast(`Surprise: ${s.names.join(' · ')}. Press again for another, Ctrl+Z to undo`);
  }
  btn.onclick = press;

  // ---------- the slot machine ----------
  const pop = $('#slotPop'), wins = $$('#slotPop .reelwin'), locks = $$('#slotPop [data-lock]'), pull = $('#slotPull'), use = $('#slotUse');
  let reels = [], style = 'tags', was = null, spinning = false, timers = [];
  const part = i => reelPart(reels[i][was?.[i]], style);
  pop.addEventListener('beforetoggle', e => {
    if (e.newState !== 'open') return;
    const f = readForm(), arch = window.Sets?.formType(f) ?? f.arch ?? '', cards = (D.characters || []).map(c => ({ name: c.name, add: cardHead(c, arch) || c.name }));
    style = poseForm(f.arch, f.checkpoint); was = null; use.disabled = true;
    reels = [cards.length ? cards : OUTFITS, SCENES, [...(D.catalog || []).filter(x => !x.arch || x.arch === arch).map(x => ({ name: x.name, add: x.add })), ...LOOKS]];
    $('#slotPop [data-reel="0"] .lbl').textContent = cards.length ? 'Character' : 'Outfit';
    $('#slotNote').textContent = cards.length ? '' : 'Make a character card (Library → Characters) and this reel spins your own characters.';
    wins.forEach(w => w.textContent = '?'); locks.forEach(l => l.checked = false);
  });
  pop.addEventListener('toggle', e => { if (e.newState === 'open') placePop(pop, $('#surpriseMore')); else { timers.forEach(clearTimeout); timers = []; spinning = false; pull.disabled = false; } });
  pull.onclick = () => {
    if (spinning) return;
    const held = locks.map(l => l.checked), next = spinReels(Math.random, reels, held, was), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    spinning = true; pull.disabled = use.disabled = true;
    const name = i => reels[i][next[i]]?.name ?? '–';
    wins.forEach((w, i) => {
      if (calm || (held[i] && was) || next[i] < 0) return void (w.textContent = name(i)); // a locked reel does not move
      const flip = setInterval(() => { w.textContent = reels[i][Math.floor(Math.random() * reels[i].length)].name; w.classList.toggle('flip'); }, 70);
      timers.push(flip, setTimeout(() => { clearInterval(flip); w.classList.remove('flip'); w.textContent = name(i); }, 500 + i * 300));
    });
    timers.push(setTimeout(() => { was = next; spinning = false; pull.disabled = false; use.disabled = false; }, calm ? 0 : 1100));
  };
  use.onclick = () => {
    if (!was) return;
    const parts = reels.map((_, i) => part(i)).filter(Boolean), names = reels.map((r, i) => r[was[i]]?.name).filter(Boolean);
    window.Undo?.mark('Slot machine');
    $('#prompt').value = swapSurprise($('#prompt').value, last, parts); last = parts; remember(); syncUI();
    pop.hidePopover(); toast(`In the prompt: ${names.join(' · ')}. Ctrl+Z to undo`);
  };
  (window.COMMANDS ||= []).push({ name: 'Slot machine', hint: 'Three reels: character, place and style', keys: 'slots random lever spin idea', run: () => { show('create'); $('#surpriseMore').click(); } });
  (window.COMMANDS ||= []).push({ name: 'Surprise me', hint: 'A random pose, outfit, place and mood', keys: 'random idea prompt', run: () => { show('create'); press(); } });
}
