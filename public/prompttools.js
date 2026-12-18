// Prompt tools: LoRA chips under the prompt box, and Danbooru tag suggestions while typing (GET /studio/tags).
// Both change only the exact range they mean to: {a|b} slots, __wildcards__, (emphasis:1.2) and other <lora:…> tags stay as typed.
// A module loaded after app.js; uses its helpers ($, esc, icon, store, lists, listed, forgeUp, remember, syncUI). The pure
// functions touch no DOM (test.mjs).

import { hasParts, removeParts, tidy, poseForm } from './poses.js';

// ---------- Make it… (Vary menu): a few words added to a picture's prompt, a second press adds the stronger ones ----------
// Two strengths per kind, as tags and as text. drop: words that fight the kind, taken out first.
export const MORE = {
  cute: { tags: ['cute, adorable, big eyes, blush', 'chibi, very cute, sparkling eyes'], text: ['cute and adorable, with big eyes and a soft blush', 'drawn in an extra cute chibi style with sparkling eyes'] },
  dark: { tags: ['dark, dim lighting, deep shadows, moody', 'night, low key, dramatic shadows, dark atmosphere'], text: ['in dim and moody light with deep shadows', 'at night in a dark low-key scene with dramatic shadows'] },
  detail: { tags: ['highly detailed, intricate details, detailed background', 'extremely detailed, fine textures, sharp focus'], text: ['highly detailed with intricate details and a detailed background', 'with extremely fine textures in sharp focus'] },
  zoomout: { tags: ['full body, wide shot, zoomed out', 'very wide shot, far away, scenery'], text: ['shown from head to toe in a wide shot', 'seen from far away in a very wide shot of the whole scene'],
    drop: 'close-up, portrait, upper body, cowboy shot, face focus, head shot, bust shot' },
};
// → { prompt, added (the words added, '' when the stronger ones are there already), level (1 or 2) }, or null for an unknown kind
export function morePrompt(prompt, kind, style) {
  const k = MORE[kind]; if (!k) return null;
  const [one, two] = k[style === 'tags' ? 'tags' : 'text'];
  let p = String(prompt || '');
  if (hasParts(p, [two])) return { prompt: p, added: '', level: 2 };
  const words = hasParts(p, [one]) ? two : one;
  for (const w of (k.drop || '').split(',').map(s => s.trim()).filter(Boolean)) if (hasParts(p, [w])) p = removeParts(p, [w]);
  p = p.replace(/[\s,]+$/, '');
  return { prompt: tidy((p ? p + ', ' : '') + words), added: words, level: words === two ? 2 : 1 };
}

// ---------- LoRA tags ----------
const LORA = /<lora:([^:>]+)(?::([^:>]*))?((?::[^>]*)?)>/gi;
// [{ start, end, name, weight, rest }]: weight is undefined when the tag has none; rest keeps any further :parts untouched
export const findLoras = text => [...String(text).matchAll(LORA)].map(m => ({ start: m.index, end: m.index + m[0].length, name: m[1], weight: m[2], rest: m[3] }));
// An edit is [start, end, insert]: what replaces text.slice(start, end). The page applies it with setRangeText (keeps the caret).
export function weightEdit(text, i, w) {
  const t = findLoras(text)[i]; if (!t) return null;
  return [t.start, t.end, `<lora:${t.name}:${w}${t.rest}>`];
}
export function removeEdit(text, i) { // the tag and one following ", " (or ",")
  const t = findLoras(text)[i]; if (!t) return null;
  return [t.start, t.end + (/^, ?/.exec(text.slice(t.end))?.[0].length || 0), ''];
}
const apply = (text, e) => e ? text.slice(0, e[0]) + e[2] + text.slice(e[1]) : text;
export const setLoraWeight = (text, i, w) => apply(text, weightEdit(text, i, w));
export const removeLora = (text, i) => apply(text, removeEdit(text, i));

// ---------- does it fit the model? Only on evidence: a type read from the file's tensors, or the user's own type tag ----------
// c: app.js modelCat() of a file ({ arch, how, tag, cands }). A file the tensors leave open (cands) or named by its file name proves nothing.
const exact = c => !!c?.arch && (!!c.tag || (c.how === 'keys' && !c.cands));
// The checkpoint's type when sure: read from it, or its guess agrees with the Model type picked. '' = not sure.
export const sureType = (ckpt, picked = '') => exact(ckpt) || (ckpt?.arch && ckpt.arch === picked) ? ckpt.arch : '';
// The types a LoRA is made for when none of them is the checkpoint's (base), else null.
export const loraClash = (lora, base) => { const can = exact(lora) ? [lora.arch] : !lora?.tag && lora?.cands?.length ? lora.cands : null; return base && can && !can.includes(base) ? can : null; };
const SENT = ['flux', 'krea', 'klein', 'qwen', 'qwen21', 'zit'], TAGGY = ['Illustrious', 'NoobAI', 'Pony'];
// 'tags' (mostly short comma parts), 'sentences' (long parts, enough words) or '' (can't tell). <lora:…> tags left out.
export function promptStyle(text) {
  const parts = String(text || '').replace(/<lora:[^>]*>/gi, '').split(/[,\n]/).map(s => s.trim()).filter(Boolean);
  const words = parts.map(p => p.split(/\s+/).length), all = words.reduce((a, b) => a + b, 0);
  return parts.length >= 8 && words.filter(n => n <= 3).length >= parts.length * .8 ? 'tags' : all >= 40 && all / parts.length > 7 ? 'sentences' : '';
}
// A tag list on a model that reads sentences, or sentences on an SDXL family trained on tags: that style, else ''.
export const styleClash = (text, arch, sub) => { const s = promptStyle(text); return s === 'tags' && SENT.includes(arch) ? s : s === 'sentences' && arch === 'xl' && TAGGY.includes(sub) ? s : ''; };

// ---------- tag suggestions ----------
// The word being typed: from the caret back to the nearest , { | } < > ( ) : or line break. null where no list belongs:
// shorter than 2, more than 3 words (sentence prompts), inside a <lora:…> tag or a __wildcard__.
export function tagWord(text, caret) {
  const before = text.slice(0, caret);
  let start = Math.max(...[...',{|}<>():\n'].map(c => before.lastIndexOf(c))) + 1;
  while (/[ \t\r]/.test(before[start] || '')) start++;
  const word = before.slice(start);
  if (word.trim().length < 2 || word.trim().split(/\s+/).length > 3) return null;
  if (before.lastIndexOf('<') > before.lastIndexOf('>') || word.includes('__') || (before.match(/__/g) || []).length % 2) return null;
  return { start, word };
}
// What goes in for a tag: spaces for underscores, \( \) for brackets, and ", " unless the next character closes or separates
// (also : ) > ] , so (long hair:1.2) keeps its weight).
export const tagInsert = (tag, next = '') => tag.replace(/_/g, ' ').replace(/[()]/g, '\\$&') + (/^[,|}:)>\]]/.test(next) ? '' : ', ');
// A tag as written in a prompt or as listed ("long_hair", "(long hair:1.2)", "ganyu \\(genshin impact\\)") → one comparable key.
// Brackets and backslashes all go: a tag's own brackets are written escaped or not, and both mean the same tag.
export const tagKey = t => t.toLowerCase().replace(/:\s*-?[\d.]+\s*(?=[)\]]|$)/g, '').replace(/[()[\]{}\\]/g, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
// The tags already in a prompt (split at commas, | and new lines; LoRAs left out), as tagKey keys.
export const promptTags = text => new Set(text.replace(/<[^>]*>/g, ',').split(/[,|\n]/).map(tagKey).filter(Boolean));
export const tagCount = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(n);

// The words for a speech recognition error (the browser's own codes). '' = nothing to say (we stopped it ourselves).
export const speechWhy = code => ({
  'not-allowed': 'The browser blocked the microphone. Allow it for this page (the icon left of the address), then press Speak again.',
  'service-not-allowed': 'The browser blocked the microphone. Allow it for this page (the icon left of the address), then press Speak again.',
  network: 'The browser’s speech service did not answer. Check the internet connection.',
  'no-speech': 'Nothing heard. Press Speak and talk.',
  'audio-capture': 'No microphone was found.',
  aborted: '',
})[code] ?? `Speech input stopped (${code})`;

if (globalThis.document) { setup(); voice(); }

function setup() {
  let wikiT = 0; // the timer for the meaning line under the suggestions (Settings → Prompt box → Show what a tag means)
  const sw = $('#sTagWiki'); if (sw) { sw.checked = store.get('tagWiki') === '1'; sw.onchange = e => store.set('tagWiki', e.target.checked ? '1' : '0'); }
  (window.COMMANDS ||= []).push({ name: 'Danbooru tag meanings: on or off', hint: 'What a tag means, in the suggestion list (asks Danbooru)', keys: 'wiki explain tag meaning danbooru', run: () => {
    const on = store.get('tagWiki') !== '1'; store.set('tagWiki', on ? '1' : '0'); if (sw) sw.checked = on;
    toast(on ? 'Tag meanings are on: the suggestion list shows what a tag means (Studio asks Danbooru)' : 'Tag meanings are off: nothing is asked'); } });
  // ---------- chips: box → chips from syncUI() (every change, writeForm, undo); chips → box through the edits above ----------
  const box = $('#prompt'), el = $('#loraChips');
  let sig = null, held = null; // held: the slider being dragged
  function drawChips(f = readForm()) {
    const tags = findLoras(box.value);
    const known = forgeUp && listed ? new Set(lists.loras.flatMap(l => [l.name, l.alias]).filter(Boolean).map(n => n.trim().toLowerCase())) : null;
    // Settings → "Warn when something doesn't fit the model": a LoRA for another type, a prompt style the model doesn't read well
    const fit = !!known && store.get('fit', '1') === '1' && mode !== 'video';
    const ck = fit ? modelCat(lists.models.find(m => m.title.replace(/ \[[0-9a-f]+\]$/, '') === f.checkpoint)?.filename) : {}, base = sureType(ck, f.arch), clash = new Set();
    const s = JSON.stringify(tags.map(t => t.name));
    if (s !== sig) { // only when the names change: rebuilding while a slider is dragged would end the drag
      sig = s;
      el.innerHTML = tags.map((t, i) => `<span class="lchip" data-i="${i}"><b>${esc(t.name.trim())}</b>` +
        `<input type="range" min="0" max="2" step="0.05" aria-label="Weight of ${esc(t.name)}">` +
        `<input type="number" step="0.05" placeholder="1" aria-label="Weight of ${esc(t.name)}">` +
        `<button type="button" class="mini" data-test title="Four pictures with the same seed at weights 0.4, 0.6, 0.8 and 1, to compare">Test</button>` +
        `<button type="button" class="mini" data-rm title="Remove from the prompt" aria-label="Remove ${esc(t.name)} from the prompt">${icon('x')}</button></span>`).join('');
    }
    el.hidden = !tags.length;
    tags.forEach((t, i) => {
      const c = el.children[i], [r, n] = c.querySelectorAll('input'), w = t.weight ?? '', num = w.trim() !== '' && Number.isFinite(+w);
      const key = t.name.trim().toLowerCase(), miss = !!known && !known.has(key);
      const l = fit && !miss && base && lists.loras.find(l => [l.name, l.alias].some(x => x?.trim().toLowerCase() === key));
      const bad = l ? loraClash(modelCat(l.path), base) : null, types = bad?.map(archLabel).join(' or ');
      if (bad) clash.add(`${t.name.trim()} (${types})`);
      c.classList.toggle('miss', miss); c.classList.toggle('warn', !!bad);
      c.title = miss ? `Not installed: Forge will ignore it\n${t.name}` : bad ? `Made for ${types}, not ${archLabel(base)}: Forge will most likely ignore it\n${t.name}` : t.name;
      if (held !== r) r.value = num ? w : 1; // the slider in your hand and the box you type in keep what you are doing
      if (document.activeElement !== n && !(n.value !== '' && num && +n.value === +w)) n.value = num ? w : '';
    });
    const why = (id, msg) => { $(id).hidden = !msg; $(id).textContent = msg || ''; }, style = fit ? styleClash(f.prompt, base || f.arch, ck.sub) : '';
    why('#loraWhy', clash.size && `Made for another model type than this checkpoint (${archLabel(base)}): ${[...clash].join(', ')}. Forge will most likely ignore ${clash.size > 1 ? 'them' : 'it'}.`);
    why('#styleWhy', style === 'tags' ? `This prompt reads like a tag list. ${archLabel(base || f.arch)} models follow full sentences better.`
      : style && `This prompt reads like sentences. ${ck.sub} models were trained on tags (1girl, long hair, …) and follow those better.`);
    if (style && window.Helper?.ready()) $('#styleWhy').insertAdjacentHTML('beforeend', ` <button type="button" class="mini" data-aiconv="${style === 'tags' ? 'sentences' : 'tags'}">Convert to ${style === 'tags' ? 'sentences' : 'tags'}</button>`); // helper.js
  }
  el.addEventListener('pointerdown', e => { held = e.target.closest('input[type=range]'); });
  addEventListener('pointerup', () => { held = null; }, true); addEventListener('pointercancel', () => { held = null; }, true);
  const edit = e => { if (e) box.setRangeText(e[2], e[0], e[1], 'preserve'); }; // 'preserve' keeps the caret where it was in the text
  // The slider or number: app.js's #create input listener then remembers (one undo step per burst) and redraws.
  el.addEventListener('input', e => {
    const c = e.target.closest('.lchip'); if (!c || e.target.value === '') return; // "1." while typing: not a number yet
    edit(weightEdit(box.value, +c.dataset.i, e.target.value));
  });
  el.addEventListener('click', e => {
    const tb = e.target.closest('[data-test]'); if (tb) return testWeights(+tb.closest('.lchip').dataset.i); // app.js
    const b = e.target.closest('[data-rm]'); if (!b) return;
    const i = +b.closest('.lchip').dataset.i, t = findLoras(box.value)[i]; if (!t) return;
    window.Undo?.mark(`Removed LoRA ${t.name.trim()}`);
    edit(removeEdit(box.value, i)); remember(); syncUI();
  });

  // ---------- tag suggestions on #prompt and #negative ([data-tags]) ----------
  const pop = $('#tagPop'), cache = new Map();
  let at = null, items = [], sel = 0, nav = false, seq = 0, timer = 0, gone = false, quiet = false; // quiet: our own input event after taking a tag; gone: no tag list (missing): stop asking
  const on = () => store.get('tags', '1') === '1', enterFirst = () => store.get('tagEnter', 'arrow') === 'first'; // Settings → Prompt box
  const drawEnter = () => $$('#sTagEnter button').forEach(b => b.classList.toggle('on', (b.dataset.v === 'first') === enterFirst()));
  drawEnter(); $('#sTagEnter').onclick = e => { const b = e.target.closest('[data-v]'); if (b) { store.set('tagEnter', b.dataset.v); drawEnter(); } };
  const isOpen = () => pop.matches(':popover-open');
  function close() {
    clearTimeout(wikiT);
    clearTimeout(timer); seq++;
    if (isOpen()) pop.hidePopover();
    if (at) { at.box.removeAttribute('aria-activedescendant'); at.box.setAttribute('aria-expanded', 'false'); }
    at = null; items = [];
  }
  // Simplification: anchored to the box, not the caret; a hidden mirror element of the text would give the caret's position.
  function place() {
    const r = at.box.getBoundingClientRect(), w = Math.min(Math.max(240, r.width / 2), innerWidth - 16);
    pop.style.width = w + 'px'; pop.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + 'px';
    const h = pop.offsetHeight;
    const below = r.bottom + 4, above = r.top - 4 - h; // under the box, else above it, else (a tall box on a phone) at the window's bottom
    pop.style.top = (below + h <= innerHeight - 8 ? below : above >= 8 ? above : Math.max(8, Math.min(below, innerHeight - 8 - h))) + 'px';
  }
  function draw() {
    pop.innerHTML = items.map((it, i) => `<button type="button" tabindex="-1" role="option" id="tagOpt${i}" data-i="${i}" aria-selected="${i === sel}"${i === sel ? ' class="on"' : ''}>` +
      `<span class="tname">${it.alias ? `${esc(it.alias)} → ` : ''}<b>${esc(it.t)}</b></span>${it.dup ? '<span class="tdup">✓ already in prompt</span>' : `<span class="hint">${tagCount(it.n)}</span>`}</button>`).join('');
    at.box.setAttribute('aria-activedescendant', `tagOpt${sel}`);
    clearTimeout(wikiT); const w = items[sel]?.t; // Settings → Prompt box: what the highlighted tag means, as a last line (asks Danbooru, so off by default)
    if (w && store.get('tagWiki') === '1') wikiT = setTimeout(async () => {
      const r = await window.Danbooru?.wiki(w);
      if (r && at && isOpen() && items[sel]?.t === w) { pop.querySelector('.tagwiki')?.remove(); pop.insertAdjacentHTML('beforeend', `<div class="tagwiki">${esc(r.none ? 'Danbooru has no explanation for this tag.' : r.text)}</div>`); place(); }
    }, 600);
  }
  function showList(list) {
    items = list.slice(0, 8); sel = 0; nav = false;
    if (!items.length) return close();
    const ta = at.box, w = tagWord(ta.value, ta.selectionStart), has = promptTags(w ? ta.value.slice(0, w.start) + ta.value.slice(ta.selectionStart) : ta.value); // the word being typed left out
    items = items.map(it => ({ ...it, dup: has.has(tagKey(it.t)) }));
    draw();
    if (!isOpen()) pop.showPopover();
    at.box.setAttribute('aria-expanded', 'true'); place();
  }
  async function ask(q, my) {
    let ans = cache.get(q);
    if (!ans) {
      try { ans = await (await fetch('/studio/tags?q=' + encodeURIComponent(q))).json(); } catch { return; } // Studio gone: no list, no message
      cache.set(q, ans); if (cache.size > 200) cache.delete(cache.keys().next().value);
    }
    if (ans.missing) { gone = true; return close(); }
    if (my === seq && at) showList(ans.items || []); // a later key made this answer old
  }
  function typed(ta) {
    clearTimeout(timer); const my = ++seq;
    const w = !quiet && !gone && on() && !$('dialog[open]') && ta.selectionStart === ta.selectionEnd ? tagWord(ta.value, ta.selectionStart) : null;
    if (!w) return close();
    at = { box: ta };
    const q = w.word.trim().toLowerCase().replace(/\s+/g, '_');
    timer = setTimeout(() => ask(q, my), 120);
  }
  function accept(i) {
    const it = items[i], ta = at?.box; if (!it || !ta) return close();
    const w = tagWord(ta.value, ta.selectionStart); if (!w) return close(); // the word as it is now (more may have been typed)
    close();
    ta.setRangeText(tagInsert(it.t, ta.value[ta.selectionStart]), w.start, ta.selectionStart, 'end');
    quiet = true; try { ta.dispatchEvent(new Event('input', { bubbles: true })); } finally { quiet = false; } // app.js remembers (undo) and redraws; no new list for the tag just taken
  }
  for (const ta of $$('[data-tags]')) {
    ta.setAttribute('aria-autocomplete', 'list'); ta.setAttribute('aria-controls', 'tagPop'); ta.setAttribute('aria-expanded', 'false');
    ta.addEventListener('input', () => typed(ta));
    ta.addEventListener('blur', close);
    ta.addEventListener('click', close); // the caret moved
    ta.addEventListener('keydown', e => {
      if (!isOpen() || at?.box !== ta) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return close(); // never taken: Ctrl+Enter always generates (app.js)
      const k = e.key;
      if (k === 'ArrowDown' || k === 'ArrowUp') { e.preventDefault(); nav = true; sel = (sel + (k === 'ArrowDown' ? 1 : items.length - 1)) % items.length; draw(); }
      else if (k === 'Tab' && !e.shiftKey) { e.preventDefault(); accept(sel); }
      else if (k === 'Enter' && !e.shiftKey && (nav || enterFirst())) { e.preventDefault(); accept(sel); } // else Enter makes a new line (always with Shift)
      else if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } // not also a drawer's Esc (app.js)
      else if (/^(Arrow(Left|Right)|Home|End|Page(Up|Down)|Enter|Tab)$/.test(k)) close();
    });
  }
  pop.addEventListener('mousedown', e => e.preventDefault()); // keep the caret in the box
  pop.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) accept(+b.dataset.i); });
  addEventListener('scroll', () => { if (at && isOpen()) place(); }, true);
  addEventListener('resize', () => { if (at && isOpen()) place(); });

  window.PromptTools = { drawChips, findLoras, weightEdit, setLoraWeight, more: (prompt, kind, f) => morePrompt(prompt, kind, poseForm(f.arch, f.checkpoint)) };
  drawChips();
}

// ---------- Speak: the browser's speech recognition types into the prompt box ----------
// Edge and Chrome send the audio to Microsoft / Google; Studio itself sends and keeps nothing. Firefox has none: no button.
function voice() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition, btn = $('#micBtn'), live = $('#micLive'), box = $('#prompt');
  if (!SR || !btn) return;
  btn.hidden = false;
  let rec = null, undone = false, watch = [];
  const NOTE = 'Your browser turns speech into text with its maker’s online service (Microsoft in Edge, Google in Chrome), so what you say is sent there. Studio itself sends nothing and keeps no recording. Go on?';
  const stop = () => { try { rec?.stop(); } catch {} };
  function ended() { rec = null; watch.forEach(o => o.disconnect()); watch = []; btn.setAttribute('aria-pressed', 'false'); btn.textContent = 'Speak'; live.hidden = true; live.textContent = ''; }
  async function start() {
    if (store.priv || store.get('voiceOk') !== '1') { // incognito: asked every time, never remembered
      if (!await ask(NOTE, { title: 'Speak your prompt', ok: 'Use the microphone' })) return;
      if (!store.priv) store.set('voiceOk', '1');
    }
    rec = new SR(); undone = false;
    rec.lang = navigator.language; rec.interimResults = true; rec.continuous = true;
    rec.onresult = e => {
      if ($('dialog[open]')) return stop();
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i], text = r[0].transcript.trim();
        if (!r.isFinal) { interim += ' ' + text; continue; }
        if (!text) continue;
        if (!undone) { undone = true; window.Undo?.mark('Spoke a prompt'); } // one undo step for the whole listening
        const at = box.selectionStart ?? box.value.length;
        insertAt(box, (at && !/\s$/.test(box.value.slice(0, at)) ? ' ' : '') + text + ' ');
      }
      live.textContent = interim.trim(); live.hidden = !interim.trim();
    };
    rec.onerror = e => { const m = speechWhy(e.error); if (m) toast(m, e.error === 'no-speech' ? '' : 'bad'); };
    rec.onend = ended;
    try { rec.start(); } catch { return ended(); }
    btn.setAttribute('aria-pressed', 'true'); btn.textContent = 'Listening… click to stop';
    // a window that opens, or leaving the Create tab, ends it
    watch = [new MutationObserver(() => { if ($('dialog[open]')) stop(); }), new MutationObserver(() => { if (!$('#create').classList.contains('on')) stop(); })];
    watch[0].observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] }); watch[1].observe($('#create'), { attributes: true, attributeFilter: ['class'] });
  }
  btn.onclick = () => rec ? stop() : start();
  (window.COMMANDS ||= []).push({ name: 'Speak your prompt', hint: 'Microphone', keys: 'voice dictate microphone', run: () => { show('create'); if (!rec) start(); } });
}
