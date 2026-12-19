// Forge Studio: Story mode. A short story becomes scenes, one picture each, of a character card (or of a looks line), and then, on
// one more click, a manga with each line of the story as a caption. The prompt helper (helper.js; ollama.mjs task 'story') splits
// the story when it is ready, else each sentence is a scene. The pictures go through Sets.make (sets.js) and its result dialog, the
// manga through Manga.take (manga.js). A module loaded after app.js (uses $, esc, D, mode, incog, readForm, toast, plural, show,
// archLabel); the helpers at the top touch no DOM (test.mjs).
import { withCard, qualityOf, plainOver } from './kit.js';
import { applyNegative } from './cards.js';
import { poseForm, tidy } from './poses.js';

const END = /[\s.!?…。！？]+$/; // a sentence's end mark
// Where a sentence ends: after 。！？ (and closing quotes), after . ! ? … followed by a space, and at a line break. "3.5" never splits.
const SPLIT = /(?<=[。！？]["'”’)\]」』]*)(?![。！？"'”’)\]」』])|(?<=[.!?…]["'”’)\]」』]*)(?=\s)|\n/;
const ABBR = /(?:^|[\s(])(?:mr|mrs|ms|dr|st|jr|sr|vs|etc|e\.g|i\.e)\.$/i, INITIAL = /(?:^|\s)\p{Lu}\.$/u; // "Mr. Sato", "J. K. Rowling" go on
const letters = s => (s.match(/\p{L}/gu) || []).length;
const LIST = /^\d+[.)]\s+/; // "1. " in front of a numbered line
const unquote = s => s.replace(/^["“”'`*\s]+|["“”'`*\s]+$/g, '');
// A caption of at most n characters, cut where a word ends.
const clip = (s, n = 200) => s.length <= n ? s : (s.slice(0, n - 1).replace(/\s+\S*$/, '') || s.slice(0, n - 1)) + '…';
// The story's sentences. A piece that is only a number ("1."), ends in an abbreviation or an initial, or is a quote followed by
// small letters ("Wait!" she said) goes on with the next one.
function sentences(text) {
  const out = [];
  for (const p of String(text || '').split(SPLIT).map(x => x.trim()).filter(Boolean)) {
    const prev = out.at(-1);
    const goesOn = prev !== undefined && (letters(prev) < 2 || ABBR.test(prev) || INITIAL.test(prev) || (/["'”’)\]」』]$/.test(prev) && /^\p{Ll}/u.test(p)));
    if (goesOn) out[out.length - 1] = `${prev} ${p}`; else out.push(p);
  }
  if (out.length > 1 && letters(out.at(-1)) < 2) { const end = out.pop(); out[out.length - 1] += ' ' + end; } // a stray end goes with the one before
  return out.filter(x => letters(x)).map(x => x.replace(LIST, ''));
}
export const MAX_SCENES = 30; // the queue holds 30 jobs
// A story by sentences. More than max → neighbors are joined evenly. → [{ caption, prompt }]
export function splitStory(text, max = MAX_SCENES) {
  const s = sentences(text), n = s.length;
  const groups = n <= max ? s : Array.from({ length: max }, (_, i) => s.slice(Math.floor(i * n / max), Math.floor((i + 1) * n / max)).join(' '));
  return groups.map(g => ({ caption: clip(g), prompt: g.replace(END, '') }));
}
// The helper's answer, one scene a line: "caption | what the picture shows". A leading number, dash or quote goes; a line without
// a | or with an empty half is skipped. → [{ caption, prompt }]
export function parseScenes(text, max = MAX_SCENES) {
  const out = [];
  for (const line of String(text || '').split(/\r?\n/)) {
    const l = line.replace(/^\s*(?:\d+\s*[.):-]|[-*•])\s*/, ''), i = l.indexOf('|'); if (i < 0) continue;
    const caption = unquote(l.slice(0, i)).slice(0, 200), prompt = unquote(l.slice(i + 1));
    if (caption && prompt) out.push({ caption, prompt });
    if (out.length >= max) break;
  }
  return out;
}
// The Manga page template for the pictures' shape: four for portrait, three rows for landscape, six for square (within 5%).
export const storyTpl = (w, h) => Math.abs(w / h - 1) <= 0.05 ? 'six' : w < h ? 'four' : 'three';
// The manga's name: the first four words of the story's first sentence, 40 characters at most.
export const storyName = text => (sentences(text)[0] || '').split(/\s+/).slice(0, 4).join(' ').slice(0, 40).replace(END, '').trim() || 'My story';

if (globalThis.document) setup();

function setup() {
  const dlg = $('#storyDlg'), list = $('#storyScenes'), who = $('#storyWho');
  let scenes = [], asking = null, lastWho = null; // asking: the AbortController of a split by the helper; lastWho: the last choice ('' = nobody)
  const card = () => (D.characters || []).find(c => c.id === who.value) || null;
  function syncWho() {
    const c = card(), a = $('#arch').value;
    $('#storyLooksRow').hidden = !!c;
    const note = c && !c.types?.[a]?.lora ? `This card has no LoRA for ${archLabel(a) || 'the model type in Model'}: only its words go in, so the character may change between scenes.` : '';
    $('#storyWhoNote').textContent = note; $('#storyWhoNote').hidden = !note;
  }
  function drawScenes() {
    list.innerHTML = scenes.map((s, i) => `<li data-i="${i}">` +
      `<label><span class="lbl">The line of the story</span><textarea data-scene="cap" rows="2" maxlength="200" aria-label="Scene ${i + 1}: the line of the story">${esc(s.caption)}</textarea></label>` +
      `<label><span class="lbl">What the picture shows</span><textarea data-scene="prompt" rows="2" maxlength="600" aria-label="Scene ${i + 1}: what the picture shows">${esc(s.prompt)}</textarea></label>` +
      `<button type="button" class="mini" data-scene="del" title="Remove this scene" aria-label="Remove scene ${i + 1}">✕</button></li>`).join('');
    list.hidden = !scenes.length;
    drawPlan();
    const go = $('#storyGo'); go.disabled = !scenes.length; go.textContent = scenes.length ? `Draw ${plural(scenes.length, 'picture')}` : 'Draw the pictures';
  }
  // The pages the manga will get: set up like the manga open in Manga (its page size, reading order, look, and the layout of the
  // page on show there); with no manga yet, Manga's defaults and a layout for the pictures' shape. Change them in Manga first.
  const tplOf = () => window.Manga?.like()?.tpl || storyTpl(readForm().width, readForm().height);
  function drawPlan() {
    const p = $('#storyPlan'); p.hidden = !scenes.length; if (!scenes.length) return;
    const like = window.Manga?.like(), plan = window.Manga?.plan(scenes.length, tplOf()) || [];
    p.textContent = `${plural(scenes.length, 'picture')} → ${plural(plan.length, 'page')}${plan.length > 1 ? ` (${plan.map(x => x.n).join(' + ')} panels)` : ''}. ` +
      (like ? `Set up like your manga “${like.book}”: ${like.size}, ${like.dir}${like.layout ? `, ${like.layout} layout` : ''}. To change that, change it in Manga first.`
        : 'To pick the page size and layout, set them up in Manga first.');
  }
  function open(cardId) {
    if (mode === 'video') return toast('Leave Video first: the story is drawn as pictures (Text → Image)', 'bad');
    const cs = D.characters || [], keep = cardId ?? lastWho;
    who.innerHTML = cs.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('') + '<option value="">Nobody from my cards</option>';
    who.value = keep === '' || cs.some(c => c.id === keep) ? keep : cs[0]?.id || ''; lastWho = who.value;
    syncWho(); drawScenes(); dlg.showModal(); $('#storyText').focus();
  }
  who.onchange = () => { lastWho = who.value; syncWho(); };
  dlg.addEventListener('close', () => asking?.abort()); // Cancel while the helper thinks
  list.addEventListener('input', e => {
    const t = e.target.closest('textarea[data-scene]'), s = t && scenes[+t.closest('li').dataset.i];
    if (s) s[t.dataset.scene === 'cap' ? 'caption' : 'prompt'] = t.value;
  });
  list.addEventListener('click', e => {
    const b = e.target.closest('[data-scene="del"]'); if (!b) return;
    const i = +b.closest('li').dataset.i; scenes.splice(i, 1); drawScenes();
    (list.querySelectorAll('[data-scene="del"]')[Math.min(i, scenes.length - 1)] || $('#storySplit')).focus();
  });

  // ---------- split: by the prompt helper when it is ready, else by sentences ----------
  $('#storySplit').onclick = async () => {
    const text = $('#storyText').value.trim(); if (!text) return toast('Write the story first');
    if (asking) return;
    const style = poseForm($('#arch').value, readForm().checkpoint), why = [], b = $('#storySplit');
    let got = [];
    if (window.Helper?.ready()) {
      asking = new AbortController(); b.disabled = true; b.textContent = 'Splitting…'; $('#storyNote').textContent = '';
      try {
        got = parseScenes((await window.Helper.ask('story', style === 'tags' ? 'tags' : 'sentences', text, { signal: asking.signal })).text);
        if (got.length < 2) why.push('The prompt helper gave fewer than two scenes.');
      } catch (e) {
        if (e.name === 'AbortError') return;
        why.push(e.status === 400 ? 'Restart Studio once to let the prompt helper do this.' : e.message.replace(/[^.!?]$/, '$&.')); // 400: a server from before Story mode
      } finally { asking = null; b.disabled = false; b.textContent = 'Split into scenes'; }
    } else why.push('The prompt helper is not set up (Settings → Prompt helper).');
    const helped = got.length >= 2;
    scenes = helped ? got : splitStory(text);
    $('#storyNote').textContent = helped ? 'Split by the prompt helper. Change any scene before you draw.'
      : ['Split by sentences, one picture each.', ...why, ...(style === 'tags' ? ['This checkpoint reads tags, so plain sentences are followed loosely: rewrite a scene as tags if it comes out wrong.'] : [])].join(' ');
    const n = sentences(text).length;
    if (!helped && n > MAX_SCENES) $('#storyNote').textContent += ` The story has ${n} sentences: neighbors were joined to make ${MAX_SCENES} scenes, the most at once.`;
    drawScenes();
  };

  // ---------- draw: one Text → Image picture per scene, in the story's order ----------
  $('#storyGo').onclick = () => {
    if (mode === 'video') return toast('Leave Video first: the story is drawn as pictures (Text → Image)', 'bad');
    const c = card(), looks = $('#storyLooks').value.trim();
    if (!c && !looks) return toast('Pick a character or say what the main character looks like');
    const todo = scenes.map(s => ({ caption: s.caption.trim(), prompt: s.prompt.trim().replace(END, '') || s.caption.trim().replace(END, '') })).filter(s => s.prompt);
    if (!todo.length) return toast('Write what the pictures show first');
    const f = readForm(), a = $('#arch').value, quality = qualityOf(f.prompt), text = $('#storyText').value.trim(), name = storyName(text), tpl = tplOf();
    const c0 = c && structuredClone(c), own = plainOver(f), negative = c0 ? applyNegative(f.negative, c0, a) : f.negative;
    const prompt = words => c0 ? withCard(c0, a, words, quality, c0.outfits?.length ? { outfit: 0 } : {}) : tidy([looks, words, quality.join(', ')].filter(Boolean).join(', '));
    const cells = todo.map((s, i) => ({ over: { ...own, prompt: prompt(s.prompt), negative, seed: -1, batch: 1, script: '' },
      cap: s.caption ? `${i + 1} · ${s.caption.length > 40 ? s.caption.slice(0, 38).trim() + '…' : s.caption}` : String(i + 1), data: { caption: s.caption } }));
    const set = window.Sets.make('story', 'Story: ' + name, cells, {
      mode: 'txt2img', keep: true, btns: () => '', act() {},
      hint: 'One picture per scene, in the story\'s order. Send to Manga makes a new manga with the pictures in its panels and each line of the story as a caption.',
      foot: { manga: (s, made) => toManga(made, name, tpl) },
      finish: (s, made) => window.Sets.open(s, made, ['<button class="primary" data-foot="manga">Send to Manga</button>']),
    });
    if (set) dlg.close();
  };
  async function toManga(made, name, tpl) {
    const b = $('#setFoot [data-foot="manga"]'); if (b.disabled) return;
    b.disabled = true;
    try {
      const r = await window.Manga.take({ name, tpl, items: made.map(c => ({ en: c.fin || c.entry, caption: c.data.caption })) });
      if (!r.pages) { b.disabled = false; return; } // not added: take() or place() has said why
      if (b.isConnected) $('#setDlg').close(); // else another set's result is on show now: it stays
      show('manga');
      toast(`“${r.book}” is a new manga with ${plural(r.pages, 'page')}. Each panel has its line of the story as a caption: change or delete them as you like.` +
        (incog ? ' Incognito: the manga and its captions are kept like any manga you make; its pictures are not.' : ''), 'long');
    } catch (e) { b.disabled = false; toast('Could not make the manga: ' + e.message, 'bad'); }
  }

  $('#mkStory').onclick = () => open();
  window.Story = { open };
  (window.COMMANDS ||= []).push({ name: 'Story mode: pictures from a short story', hint: 'Each scene becomes a picture of your character, then a manga',
    keys: 'story scenes manga comic write', run: () => open() });
}
