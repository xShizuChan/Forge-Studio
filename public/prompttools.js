// Prompt tools: LoRA chips under the prompt box, and Danbooru tag suggestions while typing (GET /studio/tags).
// Both change only the exact range they mean to: {a|b} slots, __wildcards__, (emphasis:1.2) and other <lora:…> tags stay as typed.
// A module loaded after app.js; uses its helpers ($, esc, icon, store, lists, listed, forgeUp, remember, syncUI). The pure
// functions touch no DOM (test.mjs).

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
export const tagCount = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(n);

if (globalThis.document) setup();

function setup() {
  // ---------- chips: box → chips from syncUI() (every change, writeForm, undo); chips → box through the edits above ----------
  const box = $('#prompt'), el = $('#loraChips');
  let sig = null, held = null; // held: the slider being dragged
  function drawChips() {
    const tags = findLoras(box.value);
    const known = forgeUp && listed ? new Set(lists.loras.flatMap(l => [l.name, l.alias]).filter(Boolean).map(n => n.trim().toLowerCase())) : null;
    const s = JSON.stringify(tags.map(t => t.name));
    if (s !== sig) { // only when the names change: rebuilding while a slider is dragged would end the drag
      sig = s;
      el.innerHTML = tags.map((t, i) => `<span class="lchip" data-i="${i}"><b>${esc(t.name.trim())}</b>` +
        `<input type="range" min="0" max="2" step="0.05" aria-label="Weight of ${esc(t.name)}">` +
        `<input type="number" step="0.05" placeholder="1" aria-label="Weight of ${esc(t.name)}">` +
        `<button type="button" class="mini" data-rm title="Remove from the prompt" aria-label="Remove ${esc(t.name)} from the prompt">${icon('x')}</button></span>`).join('');
    }
    el.hidden = !tags.length;
    tags.forEach((t, i) => {
      const c = el.children[i], [r, n] = c.querySelectorAll('input'), w = t.weight ?? '', num = w.trim() !== '' && Number.isFinite(+w);
      const miss = !!known && !known.has(t.name.trim().toLowerCase());
      c.classList.toggle('miss', miss); c.title = miss ? `Not installed: Forge will ignore it\n${t.name}` : t.name;
      if (held !== r) r.value = num ? w : 1; // the slider in your hand and the box you type in keep what you are doing
      if (document.activeElement !== n && !(n.value !== '' && num && +n.value === +w)) n.value = num ? w : '';
    });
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
    const b = e.target.closest('[data-rm]'); if (!b) return;
    const i = +b.closest('.lchip').dataset.i, t = findLoras(box.value)[i]; if (!t) return;
    window.Undo?.mark(`Removed LoRA ${t.name.trim()}`);
    edit(removeEdit(box.value, i)); remember(); syncUI();
  });

  // ---------- tag suggestions on #prompt and #negative ([data-tags]) ----------
  const pop = $('#tagPop'), cache = new Map();
  let at = null, items = [], sel = 0, nav = false, seq = 0, timer = 0, gone = false, quiet = false; // quiet: our own input event after taking a tag; gone: no tag list (missing): stop asking
  const on = () => store.get('tags', '1') === '1';
  const isOpen = () => pop.matches(':popover-open');
  function close() {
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
      `<span class="tname">${it.alias ? `${esc(it.alias)} → ` : ''}<b>${esc(it.t)}</b></span><span class="hint">${tagCount(it.n)}</span></button>`).join('');
    at.box.setAttribute('aria-activedescendant', `tagOpt${sel}`);
  }
  function showList(list) {
    items = list.slice(0, 8); sel = 0; nav = false;
    if (!items.length) return close();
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
      else if (k === 'Enter' && nav) { e.preventDefault(); accept(sel); } // Enter makes a new line unless the list was moved through
      else if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } // not also a drawer's Esc (app.js)
      else if (/^(Arrow(Left|Right)|Home|End|Page(Up|Down)|Enter|Tab)$/.test(k)) close();
    });
  }
  pop.addEventListener('mousedown', e => e.preventDefault()); // keep the caret in the box
  pop.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) accept(+b.dataset.i); });
  addEventListener('scroll', () => { if (at && isOpen()) place(); }, true);
  addEventListener('resize', () => { if (at && isOpen()) place(); });

  window.PromptTools = { drawChips };
  drawChips();
}
