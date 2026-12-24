// Forge Studio: the guide. "Show me around" goes through the tab on show one spot at a time: the page is dimmed, the spot stays
// lit, and a short note sits beside it (Next / Back, the arrow keys, Esc to stop). The Help menu (the ? button) starts it, and so
// does Ctrl+K; the first visit to a tab offers it once (store 'tourSeen'; "Don't offer these again" sets 'tourOff'). The welcome
// guide's last step runs the Create tour. A spot that is not on screen (hidden, folded away, another mode, nothing loaded yet) is
// left out, so the tours follow Customize, Simple / Advanced and the window size by themselves.
// A module loaded after app.js; uses its helpers ($, esc, store, show, D).

// Where the note goes: under the spot, else over it, else beside it, else at the bottom; always inside the window.
// t: the spot's rect (or null: the middle of the window), n: the note's { w, h }.
export function placeNote(t, n, vw, vh, gap = 12) {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));
  let x = (vw - n.w) / 2, y = (vh - n.h) / 2;
  if (t) {
    if (t.bottom + gap + n.h <= vh - 8) { y = t.bottom + gap; x = t.left + t.width / 2 - n.w / 2; }
    else if (t.top - gap - n.h >= 8) { y = t.top - gap - n.h; x = t.left + t.width / 2 - n.w / 2; }
    else if (t.right + gap + n.w <= vw - 8) { x = t.right + gap; y = t.top + t.height / 2 - n.h / 2; }
    else if (t.left - gap - n.w >= 8) { x = t.left - gap - n.w; y = t.top + t.height / 2 - n.h / 2; }
    else y = vh - n.h - 8; // the spot fills the window: the note goes over its bottom
  }
  return { x: clamp(x, 8, Math.max(8, vw - n.w - 8)), y: clamp(y, 8, Math.max(8, vh - n.h - 8)) };
}

// The tours, one per tab: at = a selector (the first one on screen counts; none = a note in the middle), **bold** in the words.
export const TOURS = {
  create: [
    { title: 'Welcome to Create', text: 'This is where pictures are made. Here is a quick look around: **Next** goes on, **Esc** stops whenever you like.' },
    { at: 'header nav', title: 'The tabs', text: '**Create**, **Gallery** and **Learn** are the main ones. **Tools** holds Background remover, Merge, Manga and Train a LoRA; **Find** holds CivitAI, Danbooru and Extensions.' },
    { at: '#forgeStatus', title: 'Forge', text: 'Forge is the program that makes the pictures; Studio is the page you work in. This says whether Forge is ready. Click it to start, stop or restart Forge, or to read new models in.' },
    { at: '#modes', title: 'Modes', text: '**Text → Image** draws from your words. **Image → Image** starts from a picture, **Inpaint** redraws one part of it, and **Video** makes short clips.' },
    { at: '#prompt', title: 'The prompt', text: 'Describe the picture you want. The **Negative prompt** under it lists what to keep out. **Saved** and **Recent** above it bring back prompts you used before.' },
    { at: '.promptcard .row.between', title: 'Add to the prompt', text: '**Add a LoRA…** adds characters and styles. **Poses…**, **Surprise me** and **Styles…** give you ideas in one click.' },
    { at: 'aside.right', title: 'Picture settings', text: 'The model, the size, the seed and the fixes. **Simple** shows the sections most people need, **Advanced** shows them all. The small **?** next to a setting says what it does.' },
    { at: 'aside.left', title: 'Your library', text: '**Presets** keep a whole setup, loaded again in one click. **Characters** keep a character’s LoRA, words, outfits and expressions.' },
    { at: '#frame', title: 'Your picture', text: 'New pictures show up here; click one to see it big. **Use in** and **Vary** under it take it further: animate it, fix a face, redraw it.' },
    { at: '#generate', title: 'Generate', text: 'Makes the picture (or press **Ctrl+Enter**); the number next to it makes several. **+ Queue** lines jobs up, **Forever** keeps going until you stop it, and **Pick from 9** makes quick drafts to choose from.' },
    { at: '#recipeRow', title: 'Then…', text: 'Select any of these to run on every new picture: fix the face or the hands, upscale it, or remove its background.' },
    { at: '#helpBtn', title: 'Help is here', text: 'This button shows a tour of whichever tab you are on, and the keyboard shortcuts. **Ctrl+K** finds any tab, setting or action by name, and the **Learn** tab has short lessons.' },
  ],
  gallery: [
    { at: '#grid', title: 'Every picture', text: 'Newest first, grouped by day. Click one to open it big; **right-click** it for everything you can do with it. An open picture has **Find similar**, **Set as wallpaper** and **Post to Discord…**.' },
    { at: '#gSearch', title: 'Search', text: 'Words from a prompt or a preset. With **Search inside pictures** on (Settings → Saving & privacy), it also finds what is in them, like “cat” or “beach”.' },
    { at: '#gallery .gtools .seg', title: 'Quick filters', text: 'All pictures, your ♥ favorites, videos, and pictures that are not saved yet.' },
    { at: '#gFilterBtn', title: 'Filters', text: 'Narrow the pictures down by model, LoRA, mode, shape, date or character.' },
    { at: '#gSelect', title: 'Select', text: 'Pick several pictures at once: put them in an album, compare, export, make a LoRA dataset, or delete them.' },
    { at: '#gallery .gtools .menuwrap', title: 'More', text: '**Cull** goes through pictures one at a time (K keeps, X rejects). **Import** adds pictures from another folder, and **Find duplicates** spots copies and look-alikes.' },
  ],
  manga: [
    { at: '#manga .mkside', title: 'Your manga', text: 'Pick a manga or start a new one, and add, copy or move its pages. **Book settings** set the page size, the reading order, the look (screentone, gray or color) and the style words every panel starts with.' },
    { at: '#mkStage', title: 'The page', text: 'Click a panel to set it up: who is in it and what happens. Then **Draw it** with Forge, or use a picture from your gallery. Drag the gaps between panels to change the layout.' },
    { at: '#manga .mktools', title: 'Bubbles and sound effects', text: 'Speech, thought, shout and whisper bubbles, narration boxes and big SFX lettering. Drag them where they belong.' },
    { at: '#mkInsp', title: 'The details', text: 'What you clicked is set up here: a panel’s words and picture, a bubble’s text and font, or the page’s layout. **Draw all empty panels** fills a page in one go.' },
    { at: '#mkExport', title: 'Export', text: 'Save one page or all of them to the gallery, or download them as PNGs or one .zip.' },
  ],
  train: [
    { at: '#train .mg > h2', title: 'Train a LoRA', text: 'A LoRA teaches a model one character or style from your own pictures. Training takes from about 20 minutes to a few hours, and Studio shows its guess before you start. Studio uses OneTrainer for it, a free program you install yourself.' },
    { at: '#trDir', title: 'OneTrainer', text: 'Tell Studio where OneTrainer is, then press **Check**.' },
    { at: '#trData', title: 'Your pictures', text: 'A folder of pictures with a text file each. The easy way: in the Gallery, **Select** 15 to 40 good pictures, then **LoRA dataset…**.' },
    { at: '#trBase', title: 'Base model', text: 'The checkpoint the LoRA is made for. It works with that model and others of its kind. Anima, Z-Image, Krea 2 and Flux need some extra files once: Studio offers them here.' },
    { at: '#trTrig', title: 'Trigger word', text: 'The word that wakes the LoRA up in a prompt.' },
    { at: '#trGo', title: 'Start', text: 'The bar shows how far it is and about how long is left. The new LoRA lands in Forge’s Lora folder.' },
  ],
  merge: [
    { at: '#merge .mg > h2', title: 'Merge checkpoints', text: 'Mixes two models into a new one; the originals stay as they are. Both should be the same kind (two SDXL models, say).' },
    { at: '#mgMethodSeg', title: 'How to mix', text: '**Weighted sum** blends A and B. **Add difference** adds what makes B different from C onto A.' },
    { at: '#mgM', title: 'How much', text: '0 is all A, 1 is all B, 0.5 is half and half.' },
    { at: '#mgGo', title: 'Merge', text: 'It takes a few minutes. The new checkpoint then shows up in the Model list.' },
  ],
  cutout: [
    { at: '#coDrop', title: 'Background remover', text: 'Drop, paste or choose any picture, made in Forge or not. You get the subject on a see-through background.' },
    { at: '#coGo', title: 'Remove background', text: 'Cuts the subject out. **Best for** above it picks what kind of picture it is.' },
    { at: '#cutout [data-brush="erase"]', title: 'Touch up', text: '**Erase** rubs out what is left of the background; **Restore** paints the original back.' },
    { at: '#coEmote', title: 'Emote or sticker', text: 'Makes the square sizes Discord or Twitch need, with a white sticker edge if you like.' },
  ],
  pnginfo: [
    { at: '#piDrop', title: 'PNG Info', text: 'Drop a picture made by Forge, Studio, A1111 or CivitAI to read the settings stored inside it. Pictures in the CivitAI and Danbooru tabs get here with **Send**.' },
    { at: '#piUseAll', title: 'Use them', text: '**Use all settings** puts its prompt, model and settings into Create. **Describe this picture** writes tags for a picture that has none.' },
  ],
  civitai: [
    { at: '#cvKind', title: 'Models or pictures', text: '**Models** to download checkpoints and LoRAs; **Pictures** to see what people made, with the settings they shared.' },
    { at: '#cvQuery', title: 'Search', text: 'Search by name, then narrow it down by type, cost and license.' },
    { at: '#cvBaseBtn', title: 'Base model', text: 'Pick the kind of model you use (Illustrious, SDXL, Pony…): a LoRA only works with its own kind.' },
    { at: '#cvGrid', title: 'Results', text: '**Installed** marks what you already have. Open a card to read about it, then **Download** puts the file in the right Forge folder. **Send** on a picture puts it or its prompt into Create or PNG Info.' },
    { at: '#cvNsfw', title: 'SFW or NSFW', text: 'Whether mature pictures show at all. They stay blurred until you click them.' },
  ],
  danbooru: [
    { at: '#dbQuery', title: 'Search by tag', text: 'Danbooru sorts pictures by tags, the same words many anime models learned. Two tags at once without an account.' },
    { at: '#dbGrid', title: 'Pictures', text: 'Click one to see all its tags, keep the ones you want and **Send** them to your prompt, or send the picture itself to Create or PNG Info.' },
  ],
  extbrowse: [
    { at: '#exQuery', title: 'Extensions', text: 'Add-ons for Forge: new tools and settings. Search them here.' },
    { at: '#exShow', title: 'Installed or not', text: 'Everything, only what this Forge has, or only what it does not.' },
    { at: '#exGrid', title: 'Install', text: '**Install** adds one; the switch turns an installed one on or off. Both take effect after **Restart Forge** (click the Forge status up top).' },
  ],
  learn: [
    { at: '#learn .learnside', title: 'Lessons', text: 'Short lessons, from your first picture to video and manga. A check mark shows the ones you finished.' },
    { at: '#learnBody', title: 'Each lesson', text: 'Read, watch or listen. Buttons in a lesson set things up in Create for you, so you can try it right away.' },
  ],
  settings: [
    { at: '#stabs', title: 'Settings', text: '**General**, **Saving & privacy** (where pictures go, incognito, backups), **Appearance** (themes and colors), **Forge**, **Models & CivitAI**, and **About & updates**.' },
    { at: '#sWelcome', title: 'Set-up guide', text: 'Runs the first-start guide again: Forge’s folder, the save folder and a first picture.' },
  ],
};
const NAMES = { create: 'Create', gallery: 'the Gallery', manga: 'Manga', train: 'Train a LoRA', merge: 'Merge', cutout: 'Background remover',
  pnginfo: 'PNG Info', civitai: 'CivitAI', danbooru: 'Danbooru', extbrowse: 'Extensions', learn: 'Learn', settings: 'Settings' };

if (globalThis.document) setup();

function setup() {
  document.body.insertAdjacentHTML('beforeend', `
    <div class="tour" id="tour" hidden role="dialog" aria-modal="true" aria-labelledby="tourTitle" aria-describedby="tourText">
      <div class="tourblock"></div><div class="tourspot" hidden></div>
      <div class="card tournote" id="tourNote"><span class="hint" id="tourCount"></span><h3 id="tourTitle"></h3><p id="tourText"></p>
        <div class="row between"><button type="button" class="ghost sm" id="tourBack">Back</button>
          <span class="row tight"><button type="button" class="ghost sm" id="tourEnd">Close</button><button type="button" class="primary sm" id="tourNext">Next</button></span></div></div>
    </div>
    <div class="card touroffer" id="tourOffer" hidden role="status"><span id="tourOfferText"></span>
      <div class="row tight"><button type="button" class="primary sm" id="tourOfferGo">Show me around</button><button type="button" class="ghost sm" id="tourOfferNo">Not now</button>
        <button type="button" class="mini" id="tourOfferOff" title="The Help menu (the ? button) still has the tours">Don’t offer these again</button></div></div>`);
  const box = $('#tour'), spot = box.querySelector('.tourspot'), note = $('#tourNote'), offer = $('#tourOffer');
  let steps = [], i = 0, onEnd = null, back = null, offerFor = '', timer = 0;
  let seen = new Set(); try { seen = new Set(JSON.parse(store.get('tourSeen') || '[]')); } catch {}
  const markSeen = v => { if (!seen.has(v)) { seen.add(v); store.set('tourSeen', JSON.stringify([...seen])); } };
  const rich = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  const onScreen = el => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden'; };
  const target = s => s.at ? [...document.querySelectorAll(s.at)].find(onScreen) : null;
  const view = () => $('.view.on')?.id || 'create';

  function place() {
    if (box.hidden) return;
    const el = target(steps[i]), vw = innerWidth, vh = innerHeight;
    let r = null;
    if (el) {
      const b = el.getBoundingClientRect(), pad = 6;
      const l = Math.max(4, b.left - pad), t = Math.max(4, b.top - pad), rr = Math.min(vw - 4, b.right + pad), bb = Math.min(vh - 4, b.bottom + pad);
      r = { left: l, top: t, right: rr, bottom: bb, width: rr - l, height: bb - t };
      Object.assign(spot.style, { left: l + 'px', top: t + 'px', width: r.width + 'px', height: r.height + 'px' });
    }
    spot.hidden = !el; box.classList.toggle('dim', !el); // no spot: the whole page is dimmed instead
    const p = placeNote(r, { w: note.offsetWidth, h: note.offsetHeight }, vw, vh);
    note.style.left = p.x + 'px'; note.style.top = p.y + 'px';
  }
  function draw() {
    const s = steps[i], el = target(s);
    if (el) { // brought into view: all of it when it fits, else its top (a tall one whose top shows stays where it is)
      const b = el.getBoundingClientRect(), tall = b.height > innerHeight * .7;
      if (b.top < 0 || b.top > innerHeight - 40 || (!tall && b.bottom > innerHeight) || b.left < 0 || b.right > innerWidth) el.scrollIntoView({ block: tall ? 'start' : 'center', inline: 'nearest' });
    }
    $('#tourCount').textContent = `${i + 1} of ${steps.length}`;
    $('#tourTitle').textContent = s.title; $('#tourText').innerHTML = rich(s.text);
    $('#tourBack').disabled = i === 0;
    $('#tourNext').textContent = i === steps.length - 1 ? 'Done' : 'Next';
    place(); $('#tourNext').focus();
  }
  function go(d) {
    // the spots are looked up again at each step: a step can appear or go away while the tour runs
    const n = i + d;
    if (n >= steps.length) return end();
    if (n < 0) return;
    i = n; draw();
  }
  function start(v = view(), done = null) {
    hideOffer(); if (!box.hidden) end();
    if (v !== view()) show(v);
    v = view(); markSeen(v);
    steps = (TOURS[v] || []).filter(s => !s.at || target(s));
    if (!steps.length) { toast?.('This tab has no tour'); done?.(); return; }
    for (const p of document.querySelectorAll('[popover]')) try { if (p.matches(':popover-open')) p.hidePopover(); } catch {}
    back = document.activeElement; onEnd = done; i = 0;
    box.hidden = false; document.documentElement.classList.add('touring'); draw();
  }
  function end() {
    if (box.hidden) return;
    box.hidden = true; document.documentElement.classList.remove('touring');
    try { back?.focus?.({ preventScroll: true }); } catch {}
    const f = onEnd; onEnd = null; f?.();
  }
  $('#tourNext').onclick = () => go(1);
  $('#tourBack').onclick = () => go(-1);
  $('#tourEnd').onclick = end;
  // while the tour is on, its keys only: Studio's own (1–9 switch tabs, letters open things) would pull the page from under it
  addEventListener('keydown', e => {
    if (box.hidden) return;
    if (e.key === 'Tab') { const b = [...note.querySelectorAll('button:not(:disabled)')], k = b.indexOf(document.activeElement); e.preventDefault(); b[(k + (e.shiftKey ? b.length - 1 : 1)) % b.length]?.focus(); }
    else if (e.key === 'Escape') { e.preventDefault(); end(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    else if (e.key !== 'Enter' && e.key !== ' ') e.preventDefault(); // Enter and Space press the focused button
    e.stopImmediatePropagation();
  }, true);
  addEventListener('resize', place);
  addEventListener('scroll', place, true);

  // ---------- the offer on a tab's first visit ----------
  function hideOffer() { clearTimeout(timer); offer.hidden = true; offerFor = ''; }
  function shown(v) {
    hideOffer();
    if (store.get('tourOff') === '1' || seen.has(v) || !TOURS[v] || !box.hidden) return;
    timer = setTimeout(() => { // not over a dialog, nor before the welcome guide (its last step runs the Create tour)
      if (view() !== v || !box.hidden || document.querySelector('dialog[open]') || D?.settings?.welcome === true) return;
      offerFor = v; $('#tourOfferText').innerHTML = `First time in <b>${esc(NAMES[v] || v)}</b>? A short look around takes a minute.`;
      offer.hidden = false;
    }, 1200);
  }
  $('#tourOfferGo').onclick = () => start(offerFor || view());
  $('#tourOfferNo').onclick = () => { markSeen(offerFor); hideOffer(); };
  $('#tourOfferOff').onclick = () => { store.set('tourOff', '1'); hideOffer(); toast?.('Tours are in the Help menu (the ? button) whenever you want one'); };

  (window.COMMANDS ||= []).push({ name: 'Show me around this tab', hint: 'A guided look at the tab on show', run: () => start() });
  window.Tour = { start, end, shown };
  shown(view()); // the tab Studio opened on
}
