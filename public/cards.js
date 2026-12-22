// Character cards (sidebar), export / import of presets and cards (Settings → Share), and outfit / expression sheets.
// A card: { id, name, trigger, negative, types: { <model type>: { lora, weight, trigger?, negative? } },
//   outfits: [{ name, text, alt: { <model type>: text } }], expressions: [same] }. An empty per-type wording means "the general one".
// The pure functions touch no DOM (test.mjs). Like prompttools.js, a module loaded after app.js that uses its helpers.
// Prompt edits replace exact pieces only: {a|b} slots, __wildcards__ and other <lora:…> tags stay as typed.
import { findLoras } from './prompttools.js';

const MAX = 20000;
const own = (o, k) => o && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined;
// text from a file or a form: a string, cut, without control characters other than tab and line breaks
export const cleanText = (s, n = MAX) => typeof s === 'string' ? s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').slice(0, n) : '';
export const newId = () => 'c-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// ---------- wording per model type ----------
const typeOf = (card, arch) => own(card.types, arch) || null;
export const cardTrigger = (card, arch) => typeOf(card, arch)?.trigger || card.trigger || '';
export const cardNegative = (card, arch) => typeOf(card, arch)?.negative || card.negative || '';
export const blockText = (block, arch) => own(block.alt, arch) || block.text || '';
const loraTag = t => t?.lora ? `<lora:${t.lora}:${t.weight ?? 1}>` : '';
// "<lora:NAME:W>, TRIGGER": no LoRA part when that type has none
export const cardHead = (card, arch) => [loraTag(typeOf(card, arch)), cardTrigger(card, arch)].filter(Boolean).join(', ');
// every wording of the same thing, longest first (so "light smile" is found before "smile")
const wordings = list => [...new Set(list.filter(Boolean))].sort((a, b) => b.length - a.length);
const allTriggers = card => wordings([card.trigger, ...Object.values(card.types || {}).map(t => t?.trigger)]);
const allNegatives = card => wordings([card.negative, ...Object.values(card.types || {}).map(t => t?.negative)]);
const allBlocks = list => wordings((list || []).flatMap(b => [b.text, ...Object.values(b.alt || {})]));

// The first place where piece stands as a whole part of the prompt: after the start, , { | ( . or a line break, and before
// the end, , } | ) or a line break (spaces between are fine). Inside a <lora:…> tag or a longer part it is not found.
export function findPart(text, piece) {
  if (!piece) return -1;
  for (let i = text.indexOf(piece); i >= 0; i = text.indexOf(piece, i + 1)) {
    const before = text.slice(0, i).replace(/[ \t]+$/, ''), after = text.slice(i + piece.length).replace(/^[ \t]+/, '');
    if ((!before || /[,{|(.\n]$/.test(before)) && (!after || /^[,}|)\n]/.test(after) || /[.!]$/.test(piece))) return i;
  }
  return -1;
}
// Which cards a prompt shows (Gallery → Filters; server.mjs keeps the answer with each new picture) → [{ id, name, outfit?, expression? }].
// A card with a LoRA (any model type's) counts when that LoRA is a <lora:…> tag in the prompt; cards that share it are settled by
// their trigger words (the ones whose trigger is in the prompt win). A card without a LoRA counts by its trigger words alone.
// outfit / expression: the name of the first one with any of its wordings in the prompt.
// ponytail: names as they were then; an outfit renamed later lists its old pictures under the old name.
export function whoIn(prompt, cards) {
  const text = String(prompt ?? ''), tags = new Set(findLoras(text).map(t => t.name.trim().toLowerCase()));
  const loras = c => Object.values(c.types || {}).map(t => t?.lora?.trim().toLowerCase()).filter(Boolean);
  const said = c => allTriggers(c).some(w => splitParts(w).every(p => findPart(text, p) >= 0)); // every part, in any order
  const hit = (Array.isArray(cards) ? cards : []).filter(c => c?.id && (loras(c).length ? loras(c).some(n => tags.has(n)) : said(c)));
  const rivals = c => hit.filter(x => x !== c && loras(x).some(n => tags.has(n) && loras(c).includes(n)));
  const label = list => { const b = (list || []).find(b => [b.text, ...Object.values(b.alt || {})].some(w => w && findPart(text, w) >= 0)); return b ? b.name || String(b.text || '').slice(0, 40) : ''; };
  return hit.filter(c => said(c) || !rivals(c).some(said)).map(c => {
    const o = label(c.outfits), e = label(c.expressions);
    return { id: c.id, name: c.name, ...(o && { outfit: o }), ...(e && { expression: e }) };
  });
}
// text with piece put in at `at`, with ", " where a separator is missing on either side
function joinAt(text, at, piece) {
  const before = text.slice(0, at), after = text.slice(at);
  const lead = !before.trim() || /[{|(\n]\s*$/.test(before) ? '' : /,\s*$/.test(before) ? (/\s$/.test(before) ? '' : ' ') : ', ';
  const tail = !after.trim() || /^\s*[,}|)]/.test(after) ? '' : ', ';
  return [lead + piece + tail, lead.length + piece.length + tail.length];
}

// The card into the prompt for one model type → { text, caret }.
// 1. A LoRA tag of this card (any type's) becomes this type's tag, or goes when this type has none; the trigger the same way.
//    Neither there: the head goes in at the start of the prompt.
// 2. An outfit: if the prompt holds any wording of any of the card's outfits, exactly that text is replaced by the chosen
//    one's; otherwise it goes in at the caret. 3. The same for an expression.
export function applyCard(prompt, caret, card, arch, pick = {}) {
  let text = String(prompt ?? ''), at = Math.min(Math.max(0, caret ?? text.length), text.length);
  const edit = (s, e, ins) => {
    text = text.slice(0, s) + ins + text.slice(e);
    if (at >= e) at += ins.length - (e - s); else if (at > s) at = s + ins.length;
  };
  const put = (pos, piece) => { const [ins] = joinAt(text, pos, piece); edit(pos, pos, ins); return pos + ins.length; };
  const t = typeOf(card, arch), tag = loraTag(t);
  const names = new Set(Object.values(card.types || {}).map(x => x?.lora?.trim().toLowerCase()).filter(Boolean));
  const mine = () => findLoras(text).filter(l => names.has(l.name.trim().toLowerCase()));
  // extra tags of the card go (last first, so the earlier positions hold); the first one becomes this type's
  for (const l of mine().slice(1).reverse()) edit(l.start, l.end + (/^, ?/.exec(text.slice(l.end))?.[0].length || 0), '');
  let headAt = 0, hasTag = false;
  const first = mine()[0];
  if (first && !tag) edit(first.start, first.end + (/^, ?/.exec(text.slice(first.end))?.[0].length || 0), '');
  else if (first) {
    if (first.name.trim().toLowerCase() !== t.lora.trim().toLowerCase()) edit(first.start, first.end, tag); // same LoRA: your weight stays
    const l = mine()[0]; headAt = l.end + (/^, ?/.exec(text.slice(l.end))?.[0].length || 0); hasTag = true;
  }
  const trig = cardTrigger(card, arch);
  // the trigger is comma parts (a name and looks): only the parts the prompt lacks go in, so a preset's own looks are not doubled
  const parts = splitParts(trig), miss = parts.filter(p => findPart(text, p) < 0);
  let needTrig = '';
  if (miss.length) {
    const other = miss.length === parts.length && allTriggers(card).map(w => [w, findPart(text, w)]).find(([, i]) => i >= 0);
    if (other) edit(other[1], other[1] + other[0].length, trig); else needTrig = miss.join(', ');
  }
  const head = [!hasTag && tag, needTrig].filter(Boolean).join(', ');
  if (head) put(headAt, head);
  for (const [kind, i] of [['outfits', pick.outfit], ['expressions', pick.expression]]) {
    const block = i == null ? null : card[kind]?.[i], want = block && blockText(block, arch);
    if (!want) continue;
    const other = allBlocks(card[kind]).map(w => [w, findPart(text, w)]).find(([, j]) => j >= 0); // longest wording first
    if (other?.[0] === want) continue; // exactly this one is there already
    if (other) edit(other[1], other[1] + other[0].length, want);
    else at = put(at, want);
  }
  return { text, caret: at };
}
// The negative box: another type's wording of the card's negative is swapped for this type's; else it is added at the end.
export function applyNegative(neg, card, arch) {
  neg = String(neg ?? ''); const want = cardNegative(card, arch);
  if (!want || neg.includes(want)) return neg;
  const other = allNegatives(card).find(w => neg.includes(w));
  if (other) { const i = neg.indexOf(other); return neg.slice(0, i) + want + neg.slice(i + other.length); }
  return neg.replace(/[,\s]*$/, neg.trim() ? ', ' : '') + want;
}

// ---------- a draft card from presets ----------
// The prompt's parts: split at commas outside {…} slots, trimmed, empty ones left out.
export function splitParts(text) {
  const out = []; let depth = 0, from = 0;
  const s = String(text ?? '');
  for (let i = 0; i <= s.length; i++) {
    const c = s[i];
    if (c === '{') depth++; else if (c === '}') depth = Math.max(0, depth - 1);
    else if ((c === ',' && !depth) || i === s.length) { const p = s.slice(from, i).trim(); if (p) out.push(p); from = i + 1; }
  }
  return out;
}
const shared = lists => lists.length ? [...new Set(lists[0])].filter(p => lists.every(l => l.includes(p))) : [];
// Quality and style tags ("masterpiece, best quality, score_9, absurdres, very aesthetic, newest, anime coloring…"): they belong to
// the prompt, not to a character, and a card has no field for them, so a draft leaves them out (your presets keep them).
const QUALITY = /^(masterpiece|(best|amazing|high|good|normal|low|worst|medium) quality|score_\d+(_up)?|source_\w+|absurdres|highres|(very )?aesthetic|newest|recent|(very )?awa|year \d{4}|anime coloring|detailed shading|soft lighting|ultra[- ]detailed|extremely detailed|(4|8)k)$/i;
export const isQuality = tag => QUALITY.test(String(tag).trim());
// Looks (hair, eyes, body: short tags) join the name as the card's looks; framing, background and the like belong to the picture.
const LOOK = /\b(hair|eyes?|pupils|bangs|bob|hime|buns?|drills|afro|dreadlocks|beard|mustache|scars?|moles?|heterochromia|braids?|ponytails?|twintails|ahoge|breasts|skin|ears|tail|horns?|wings|freckles|fangs?|eyebrows|eyelashes|petite|muscular|curvy)\b/i;
// …but a hair ribbon, closed eyes or an eye patch belongs to an outfit or an expression
const NOT_LOOK = /\b(ribbons?|ornaments?|bows?|flowers?|bands?|clips?|pins?|ties?|scrunchies?|accessor(y|ies)|closed|wink|patch|covering|tight|towel)\b/i;
const SCENE = /^(solo|\d\+?(girl|boy)s?|(full|upper|lower) body|cowboy shot|portrait|close-?up|wide shot|looking at (the )?viewer|from (above|below|side|behind)|on (left|right) side|.*\bbackground)$/i;
export const isLook = x => LOOK.test(x) && !NOT_LOOK.test(x) && x.split(' ').length <= 4, isScene = x => SCENE.test(x);
// The looks among the tags that a dataset's captions leave out: the ones it was given (onepic.js), and typed ones that read like looks.
export const looksIn = (tags, given) => tags.filter(t => given.includes(t) || isLook(t));
// ponytail: a guess by shared comma parts and the two word lists above (whatever every preset of a type has in common: looks, the rest one
// outfit "From presets"); a sentence stays in the outfit. The editor fixes the rest.
// presets of one character → { name, trigger, negative, types, outfits: [From presets], expressions: [] }. Never changes them.
export function cardFromPresets(presets, name) {
  const by = new Map();
  for (const p of presets) if (p?.arch) { if (!by.has(p.arch)) by.set(p.arch, []); by.get(p.arch).push(p); }
  const per = [...by].map(([arch, ps]) => {
    const tag = findLoras(ps[0].prompt || '')[0], lora = tag ? tag.name.trim() : '', w = Number(tag?.weight);
    const lists = ps.map(p => splitParts(p.prompt).filter(x => !(lora && findLoras(x).some(l => l.name.trim() === lora) && x.startsWith('<lora:'))));
    const firsts = new Set(lists.map(l => l[0] || '')), trigger = firsts.size === 1 && !isQuality([...firsts][0]) ? [...firsts][0] : '';
    const parts = shared(lists).filter(x => x !== trigger && !isQuality(x) && !isScene(x)), look = isLook;
    return { arch, n: ps.length, lora, weight: Number.isFinite(w) && tag.weight !== '' ? w : 1, trigger: [trigger, ...parts.filter(look)].filter(Boolean).join(', '), outfit: parts.filter(x => !look(x)).join(', '),
      negative: shared(ps.map(p => splitParts(p.negative))).join(', ') };
  });
  const main = per.reduce((a, b) => b.n > a.n ? b : a, per[0]) || {}; // the type with the most presets gives the general wording
  const card = { name: String(name || 'Character').slice(0, 80), trigger: main.trigger || '', negative: main.negative || '', types: {},
    outfits: main.outfit || per.some(x => x.outfit) ? [{ name: 'From presets', text: main.outfit || '', alt: {} }] : [], expressions: [] };
  for (const x of per) {
    card.types[x.arch] = { lora: x.lora, weight: x.weight,
      ...(x.trigger !== card.trigger && { trigger: x.trigger }), ...(x.negative !== card.negative && { negative: x.negative }) };
    if (card.outfits[0] && x.outfit !== card.outfits[0].text) card.outfits[0].alt[x.arch] = x.outfit;
  }
  return card;
}

// ---------- cleaners: a card or preset from a file (or the editor) is rebuilt key by key, never spread ----------
const weightOf = v => { const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN; return Number.isFinite(n) && n >= -5 && n <= 5 ? n : 1; };
// a LoRA's name: no folders, no characters that would break the <lora:…> tag
const loraName = v => cleanText(v, 200).split(/[\\/]/).pop().replace(/[:<>]/g, '').trim();
function cleanBlocks(list, archs) {
  if (!Array.isArray(list)) return [];
  return list.slice(0, 100).map(b => {
    const alt = {};
    for (const a of archs) { const v = cleanText(own(own(b, 'alt'), a)); if (v) alt[a] = v; }
    return { name: cleanText(own(b, 'name'), 80).trim(), text: cleanText(own(b, 'text')), alt };
  }).filter(b => b.name || b.text || Object.keys(b.alt).length);
}
// archs: the model types Studio knows (ARCH_LABELS and Forge's own); id: the card's id (a fresh one unless given)
export function cleanCard(raw, archs, id = newId()) {
  const types = {};
  for (const a of archs) {
    const t = own(own(raw, 'types'), a); if (!t || typeof t !== 'object') continue;
    const trigger = cleanText(own(t, 'trigger')), negative = cleanText(own(t, 'negative'));
    types[a] = { lora: loraName(own(t, 'lora')), weight: weightOf(own(t, 'weight')), ...(trigger && { trigger }), ...(negative && { negative }) };
  }
  return { id, name: cleanText(own(raw, 'name'), 80).trim() || 'Character', trigger: cleanText(own(raw, 'trigger')), negative: cleanText(own(raw, 'negative')),
    types, outfits: cleanBlocks(own(raw, 'outfits'), archs), expressions: cleanBlocks(own(raw, 'expressions'), archs) };
}
// Fields that name a model file: a full or network path (C:\…, \\server\…, /…) is cut down to the file's name.
const FILE_KEYS = /^(checkpoint|hrCheckpoint|refinerCheckpoint|modules|hrModules|ad\d+Model|cn\d+Model)$/;
const baseName = s => /^([a-zA-Z]:[\\/]|\\\\|\/)/.test(s) ? s.split(/[\\/]/).pop() : s;
// base: the form's own keys and values (BASE without the per-mode ones): a value is taken only when its type matches.
export function cleanPreset(raw, base, archs) {
  const out = {};
  const name = cleanText(own(raw, 'name'), 80).trim(), arch = own(raw, 'arch'), folder = cleanText(own(raw, 'folder'), 60).trim();
  out.name = name || 'Imported preset';
  out.arch = typeof arch === 'string' && archs.includes(arch) ? arch : '';
  for (const k of Object.keys(base)) {
    if (k === 'name' || k === 'arch' || k === 'folder') continue;
    const b = base[k], v = own(raw, k);
    if (v === undefined) continue;
    const file = FILE_KEYS.test(k);
    if (typeof b === 'boolean') { if (typeof v === 'boolean') out[k] = v; }
    else if (Array.isArray(b)) { if (Array.isArray(v) && v.every(x => typeof x === 'string')) out[k] = v.slice(0, 200).map(x => { const s = cleanText(x, 500); return file ? baseName(s) : s; }); }
    else if (typeof b === 'number' || b === '') {
      if (v === '' || (typeof v === 'number' && Number.isFinite(v))) out[k] = v;
      else if (b === '' && typeof v === 'string') out[k] = file ? baseName(cleanText(v)) : cleanText(v);
    } else if (typeof b === 'string' && typeof v === 'string') out[k] = file ? baseName(cleanText(v)) : cleanText(v);
  }
  if (folder) out.folder = folder;
  return out;
}
// A library file (Settings → Share) → { presets, characters }, cleaned; null when it is not one. Nothing else in it is read.
export function readLibrary(json, base, archs) {
  let j; try { j = JSON.parse(json); } catch { return null; }
  if (own(j, 'app') !== 'forge-studio') return null;
  const list = (k, n) => Array.isArray(own(j, k)) ? own(j, k).slice(0, n).filter(x => x && typeof x === 'object' && !Array.isArray(x)) : [];
  return { presets: list('presets', 500).map(p => cleanPreset(p, base, archs)), characters: list('characters', 200).map(c => cleanCard(c, archs)) };
}
// Sheet layout: rows are outfits, columns expressions; [null] stands for "none of that kind selected" (one row or one column).
export const sheetCells = (outfits, expressions) => (outfits.length ? outfits : [null]).flatMap(o => (expressions.length ? expressions : [null]).map(e => ({ o, e })));

if (globalThis.document) setup();

function setup() {
  // The model types a card or preset may hold: Studio's names and whatever Forge lists in Model.
  const knownArchs = () => [...new Set([...Object.keys(ARCH_LABELS), ...[...$('#arch').options].map(o => o.value).filter(Boolean)])];
  const formArch = () => $('#arch').value;
  const chars = () => (D.characters ||= []);
  const byId = id => chars().find(c => c.id === id);
  const blockName = (b, a) => b.name || blockText(b, a).slice(0, 40);
  const hintOf = c => [...Object.entries(c.types).map(([t, x]) => archLabel(t) + (x.lora ? ` ${x.weight}` : '')),
    c.outfits.length && plural(c.outfits.length, 'outfit'), c.expressions.length && plural(c.expressions.length, 'expression')].filter(Boolean).join(', ');
  // a preset folder a first card could come from: the first one holding presets with a model type
  const presetFolder = () => (D.folders?.presets || []).find(n => D.presets.some(p => p.folder === n && p.arch)) || '';
  // Forge's LoRAs made for one model type (all of them while Studio doesn't know the types yet)
  const lorasFor = t => lists.loras.filter(l => !catsKnown() || modelCat(l.path).arch === t).map(l => l.name);
  async function save(msg) { // explicit save: kept in incognito too (persist() says so once)
    render();
    try { const ok = await persist('characters'); if (ok && msg) toast(msg); return ok; } catch (e) { toast('Could not save: ' + e.message, 'bad'); return false; }
  }

  // ---------- the list ----------
  const ul = $('#charList'), pop = $('#charPop');
  function render() {
    const f = presetFolder();
    ul.innerHTML = chars().map(c => `<li data-id="${esc(c.id)}" tabindex="0"><b>${esc(c.name)}</b><span class="hint">${esc(hintOf(c) || 'Nothing set yet: press ⋯ → Edit')}</span>` +
      `<button class="limenu" data-cmenu="${esc(c.id)}" title="Edit, duplicate, make pictures or delete" aria-label="“${esc(c.name)}”: edit, duplicate, make pictures or delete">${icon('dots')}</button></li>`).join('')
      || (f ? `<li class="cfrom"><span class="hint">No characters yet.</span><button class="ghost sm" data-from="${esc(f)}">${icon('user')}Make a card from your “${esc(f)}” presets</button></li>` : '');
    if (pop.matches(':popover-open')) drawPop();
  }
  ul.onclick = e => {
    const m = e.target.closest('[data-cmenu]'); if (m) return cardMenu(m.dataset.cmenu, m);
    const fr = e.target.closest('[data-from]'); if (fr) return fromPresets(fr.dataset.from);
    const li = e.target.closest('li[data-id]'); if (li) openPop(li.dataset.id, li);
  };
  $('#charNew').onclick = () => editCard({ name: '', trigger: '', negative: '', types: formArch() ? { [formArch()]: { lora: '', weight: 1 } } : {}, outfits: [], expressions: [] }, true);
  $('#charFrom').onclick = () => fromPresets();

  // ---------- a card's popover: Insert, outfits and expressions for the model type in use ----------
  let popFor = null, popView = '', popAt = null; // popView 'make': the list of what the card can make; popAt: the card it opened at
  function openPop(id, at) { popFor = id; popView = ''; popAt = at; drawPop(); try { pop.showPopover(); } catch {} placePop(pop, at); }
  function drawPop() {
    const c = byId(popFor); if (!c) { try { pop.hidePopover(); } catch {} return; }
    const a = formArch(), t = c.types[a], nPics = D.history.filter(h => whoOf(h).some(x => x.id === c.id)).length;
    if (popView === 'make') { // in place of the card's view: Back returns to it
      const row = (act, name, hint) => `<button type="button" class="ghost mkrow" data-act="${act}"><b>${name}</b><span class="hint">${hint}</span></button>`;
      pop.innerHTML = `<h3>Make with ${esc(c.name)}</h3>` + row('sheet', 'A sheet…', 'one picture per outfit and expression') +
        row('kit', 'The whole set…', 'profile picture, phone wallpaper, 4 stickers and a manga cameo') +
        row('story', 'A story…', 'write a short story, get a picture per scene') +
        `<div class="row tight"><button type="button" class="mini" data-act="back">Back</button></div>`;
      return;
    }
    const chips = kind => c[kind].map((b, i) => `<button type="button" class="chip" data-kind="${kind}" data-i="${i}" title="${esc(blockText(b, a))}">${esc(blockName(b, a))}</button>`).join('');
    pop.innerHTML = `<h3>${esc(c.name)}</h3><span class="hint">For: ${esc(archLabel(a) || 'no model type picked')}${t?.lora ? ` · ${esc(t.lora)} at ${esc(t.weight)}` : ''}</span>` +
      (t?.lora ? '' : `<p class="note">${a ? `No LoRA set for ${esc(archLabel(a))}: only the words go in.` : 'Pick a model type in Model to use its LoRA.'} <button type="button" class="mini" data-act="edit">Edit the card</button></p>`) +
      `<div class="row tight"><button type="button" class="primary sm" data-act="insert" title="LoRA, trigger words and negative for ${esc(archLabel(a) || 'this model')}">Insert</button>` +
      `<button type="button" class="ghost sm" data-act="edit">Edit</button><button type="button" class="ghost sm" data-act="make" title="A sheet, the whole set of pictures, or a story">Make…</button>` +
      `<button type="button" class="ghost sm" data-act="pics"${nPics ? "" : " disabled"} title="The gallery's pictures of ${esc(c.name)}">Pictures (${nPics})</button></div>` +
      (c.outfits.length ? `<span class="lbl">Outfits</span><div class="chips">${chips('outfits')}</div>` : '') +
      (c.expressions.length ? `<span class="lbl">Expressions</span><div class="chips">${chips('expressions')}</div>` : '') +
      `<p class="hint">An outfit or expression replaces the card's other one in the prompt, or goes in where the cursor was. Ctrl+Z takes it back.</p>`;
  }
  $('#arch').addEventListener('change', () => { if (pop.matches(':popover-open')) drawPop(); });
  pop.onclick = e => {
    const b = e.target.closest('button'), c = byId(popFor); if (!b || !c) return;
    if (b.dataset.act === 'edit') { pop.hidePopover(); return editCard(c); }
    if (b.dataset.act === 'make' || b.dataset.act === 'back') { popView = b.dataset.act === 'make' ? 'make' : ''; drawPop(); if (popAt?.isConnected) placePop(pop, popAt); return pop.querySelector('button')?.focus(); } // placed again: the other view is taller or shorter
    if (b.dataset.act === 'sheet') { pop.hidePopover(); return sheetDialog(c); }
    if (b.dataset.act === 'kit') { pop.hidePopover(); return window.Kit.make(c); }
    if (b.dataset.act === 'story') { pop.hidePopover(); return window.Story.open(c.id); }
    if (b.dataset.act === 'pics') { pop.hidePopover(); if (drawerIs('lib')) setDrawer(''); return showCharacter(c.id); } // app.js
    const kind = b.dataset.kind, i = +b.dataset.i, a = formArch();
    if (!kind && b.dataset.act !== 'insert') return;
    const box = $('#prompt'), neg = $('#negative');
    window.Undo?.mark(kind ? `${c.name}: ${blockName(c[kind][i], a)}` : `Inserted ${c.name}`);
    const r = applyCard(box.value, box.selectionStart ?? box.value.length, c, a, kind ? { [kind === 'outfits' ? 'outfit' : 'expression']: i } : {});
    box.value = r.text; box.selectionStart = box.selectionEnd = r.caret;
    if (!kind) neg.value = applyNegative(neg.value, c, a); // a card changes prompt text only: model, size and the preset stay
    remember(); syncUI();
    if (drawerIs('lib')) { pop.hidePopover(); setDrawer(''); } // on a phone: back to the prompt (the toast confirms)
    toast(kind ? `${blockName(c[kind][i], a)} put in` : `${c.name} put in for ${archLabel(a) || 'this model'}`);
  };

  // ---------- the ⋯ menu (the library's popover) ----------
  function cardMenu(id, btn) {
    const c = byId(id), m = $('#libMenu'); if (!c) return;
    menuFor = null; // app.js's handler of this popover then leaves the click to us
    m.innerHTML = `<h3>${esc(c.name)}</h3><button data-cact="edit">Edit…</button><button data-cact="dup">Duplicate</button>` +
      `<button data-cact="sheet">Make a sheet…${mode === 'video' ? ' (not in Video)' : mode !== 'txt2img' ? ' (made in Text → Image)' : ''}</button>` +
      `<button data-cact="kit">Make the whole set…${mode === 'video' ? ' (not in Video)' : mode !== 'txt2img' ? ' (made in Text → Image)' : ''}</button><button data-cact="del" class="danger">Delete</button>`;
    m.dataset.tint = 'characters'; m.dataset.char = id;
    try { m.showPopover(); } catch {}
    placePop(m, btn); m.querySelector('button')?.focus();
  }
  $('#libMenu').addEventListener('click', async e => {
    const b = e.target.closest('[data-cact]'), m = $('#libMenu'); if (!b) return;
    const c = byId(m.dataset.char); m.hidePopover(); if (!c) return;
    const act = b.dataset.cact;
    if (act === 'edit') editCard(c);
    else if (act === 'sheet') sheetDialog(c);
    else if (act === 'kit') window.Kit.make(c);
    else if (act === 'dup') { chars().push(cleanCard({ ...c, name: `${c.name} (copy)` }, knownArchs())); save(`“${c.name} (copy)” made`); }
    else if (act === 'del' && await ask(`Delete the character “${c.name}”?\n\nYour presets, prompts and pictures stay as they are.`, { danger: true })) {
      D.characters = chars().filter(x => x !== c); save(`“${c.name}” deleted`);
    }
  });

  // ---------- the editor ----------
  let draft = null, wt = ''; // wt: the model type whose own wording the outfit and expression rows show
  const SENTENCES = ['anima', 'flux', 'krea', 'klein', 'qwen', 'qwen21', 'zit', 'lumina', 'wan'];
  const example = (a, kind) => SENTENCES.includes(a) ? (kind === 'outfits' ? 'e.g. She wears a black dress with a red ribbon.' : 'e.g. She smiles shyly and blushes.')
    : kind === 'outfits' ? 'e.g. black dress, red ribbon' : 'e.g. shy smile, blush';
  const opt = (v, t, on) => `<option value="${esc(v)}"${on ? ' selected' : ''}>${esc(t)}</option>`;
  function drawEditor() {
    const types = Object.keys(draft.types), rest = knownArchs().filter(a => !types.includes(a));
    if (!types.includes(wt)) wt = types[0] || '';
    const loraSel = (t, cur) => { const names = lorasFor(t), there = !cur || names.includes(cur);
      return `<select data-f="types.${t}.lora" aria-label="LoRA for ${esc(archLabel(t))}">${opt('', 'None', !cur)}${names.map(n => opt(n, n, n === cur)).join('')}` +
        `${there ? '' : opt(cur, `${cur} (${listed ? 'not in Forge' : 'waiting for Forge'})`, true)}</select>`; };
    const typeRow = t => { const x = draft.types[t];
      return `<div class="ctype"><span class="ctname">${esc(archLabel(t))}</span>` +
        `<label><span class="lbl">LoRA</span>${loraSel(t, x.lora)}</label>` +
        `<label class="cwl"><span class="lbl">Weight</span><span class="cw"><input type="range" min="0" max="2" step="0.05" data-w="${t}" value="${esc(x.weight)}" aria-label="Weight slider for ${esc(archLabel(t))}"><input type="number" step="0.05" min="-5" max="5" data-f="types.${t}.weight" value="${esc(x.weight)}"></span></label>` +
        `<button type="button" class="mini crm" data-rmtype="${t}" title="Remove ${esc(archLabel(t))} from this card">Remove</button>` +
        `<details class="more"${x.trigger || x.negative ? ' open' : ''}><summary>Different looks or negative for ${esc(archLabel(t))} (optional)</summary>` +
        `<label><span class="lbl">Looks and trigger words for ${esc(archLabel(t))} only (empty: the ones at the top)</span><input data-f="types.${t}.trigger" value="${esc(x.trigger || '')}" spellcheck="false"></label>` +
        `<label><span class="lbl">Negative (empty: the general one)</span><textarea data-f="types.${t}.negative" rows="2" spellcheck="false">${esc(x.negative || '')}</textarea></label></details></div>`; };
    const blockRow = (kind, b, i) => `<div class="cblock"><label><span class="lbl">Name</span><input data-f="${kind}.${i}.name" value="${esc(b.name)}" maxlength="80"></label>` +
      `<button type="button" class="mini crm" data-rmblock="${kind}.${i}">Remove</button>` +
      `<label><span class="lbl">Words (used for every model type)</span><textarea data-f="${kind}.${i}.text" rows="2" spellcheck="false" placeholder="${esc(example('xl', kind))}">${esc(b.text)}</textarea></label>` +
      (wt ? `<label><span class="lbl">${esc(archLabel(wt))}'s own words (optional: used instead of the ones above with ${esc(archLabel(wt))} checkpoints)</span><textarea data-f="${kind}.${i}.alt" rows="2" spellcheck="false" placeholder="${esc(example(wt, kind) + ' Empty: the words above are used.')}">${esc(b.alt?.[wt] || '')}</textarea></label>` : '') + '</div>';
    $('#charBody').innerHTML =
      `<div class="two"><label><span class="lbl">Name</span><input data-f="name" value="${esc(draft.name)}" maxlength="80" required></label>` +
      `<label title="What never changes about them: the LoRA's trigger word, hair, eyes, body. Outfits and expressions go below"><span class="lbl">Looks and trigger words</span><input data-f="trigger" value="${esc(draft.trigger)}" spellcheck="false" placeholder="e.g. Aria, long silver hair, pink eyes"></label></div>` +
      `<label><span class="lbl">Negative (added to the negative box)</span><textarea data-f="negative" rows="2" spellcheck="false">${esc(draft.negative)}</textarea></label>` +
      `<h3>LoRA per model type</h3><p class="hint">Insert uses the row of the model type picked in Model. A type without a row gets the words only.</p>` +
      types.map(typeRow).join('') +
      (rest.length ? `<label><span class="lbl">Add a model type</span><select id="charAddType">${opt('', 'Choose…')}${rest.map(a => opt(a, archLabel(a))).join('')}</select></label>` : '') +
      `<h3>Outfits and expressions</h3><p class="hint">Click one on the card to put it in the prompt; clicking another outfit (or expression) swaps it.</p>` +
      `<p class="note"><b>Tip: two boxes, one is optional.</b> Write the outfit once in <b>Words</b>. Some model types follow a different style better: Anima, Flux and Krea like whole sentences (“She wears a black dress with a red ribbon.”), SDXL / Illustrious likes tags (“black dress, red ribbon”). If you use both kinds of checkpoints, put tags in Words and the sentence in the model type's own box; Studio picks the right one for the checkpoint in Model when you click. Leave the second box empty when one wording is fine for both.</p>` +
      (types.length ? `<label${types.length > 1 ? '' : ' hidden'}><span class="lbl">Which model type's own words to show below</span><select id="charWt">${types.map(t => opt(t, archLabel(t), t === wt)).join('')}</select></label>` : '') +
      `<span class="lbl">Outfits</span>${draft.outfits.map((b, i) => blockRow('outfits', b, i)).join('')}<div class="row"><button type="button" class="ghost sm" data-add="outfits">+ Outfit</button></div>` +
      `<span class="lbl">Expressions</span>${draft.expressions.map((b, i) => blockRow('expressions', b, i)).join('')}<div class="row"><button type="button" class="ghost sm" data-add="expressions">+ Expression</button></div>`;
  }
  const body = $('#charBody');
  const typed = e => {
    const el = e.target;
    if (el.id === 'charWt') { wt = el.value; return drawEditor(); }
    if (el.id === 'charAddType') { if (el.value) { draft.types[el.value] = { lora: '', weight: 1 }; wt ||= el.value; drawEditor(); } return; }
    if (el.dataset.w) { draft.types[el.dataset.w].weight = el.value; el.nextElementSibling.value = el.value; return; }
    const p = el.dataset.f?.split('.'); if (!p) return;
    if (p[0] === 'types') { draft.types[p[1]][p[2]] = el.value; if (p[2] === 'weight' && el.value !== '') el.parentNode.firstElementChild.value = el.value; }
    else if (p.length === 3) { const b = draft[p[0]][+p[1]]; if (p[2] === 'alt') (b.alt ||= {})[wt] = el.value; else b[p[2]] = el.value; }
    else draft[p[0]] = el.value;
  };
  body.addEventListener('input', typed); body.addEventListener('change', typed);
  body.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.rmtype) delete draft.types[b.dataset.rmtype];
    else if (b.dataset.rmblock) { const [k, i] = b.dataset.rmblock.split('.'); draft[k].splice(+i, 1); }
    else if (b.dataset.add) draft[b.dataset.add].push({ name: '', text: '', alt: {} });
    else return;
    drawEditor();
    if (b.dataset.add) body.querySelector(`[data-f="${b.dataset.add}.${draft[b.dataset.add].length - 1}.name"]`)?.focus();
  });
  // Opens the editor on a copy; Save cleans it (cards.js cleanCard) and stores it. A save that met a newer copy from another tab
  // opens the editor again with your edits, so "make it again" is one press of Save.
  async function editCard(card, isNew = false) {
    draft = structuredClone(card); draft.id ||= newId();
    const a = formArch(); wt = draft.types[a] ? a : Object.keys(draft.types)[0] || '';
    for (;;) {
      $('#charTitle').textContent = isNew ? 'New character' : `Edit “${card.name}”`;
      drawEditor();
      if (await dlgResult($('#charDlg')) !== 'save') return;
      const c = cleanCard(draft, knownArchs(), draft.id), i = chars().findIndex(x => x.id === c.id);
      if (i >= 0) chars()[i] = c; else chars().push(c);
      if (await save(`Character “${c.name}” saved`)) return;
    }
  }
  // A draft from presets you pick in a list (grouped by folder; folder: that folder's are picked already). The presets stay as they are.
  async function fromPresets(folder) {
    const all = D.presets.filter(p => p.arch); if (!all.length) return toast('No presets with a model type yet: save one in the Presets list first', 'bad');
    const groups = new Map(); for (const p of all) { const g = p.folder || ''; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(p); }
    const low = (folder || '').toLowerCase();
    $('#fromList').innerHTML = [...groups].sort(([a], [b]) => !a - !b || a.localeCompare(b)).map(([g, ps]) => `<div class="checkhead">${esc(g || 'Not in a folder')}</div>` +
      ps.map(p => `<label><input type="checkbox" value="${D.presets.indexOf(p)}"${low && g.toLowerCase() === low ? ' checked' : ''}><span class="cklabel">${esc(p.name)}</span><span class="hint">${esc(archLabel(p.arch) || p.arch)}</span></label>`).join('')).join('');
    const picked = () => [...$('#fromList').querySelectorAll('input:checked')].map(x => D.presets[+x.value]).filter(Boolean);
    let typed = false; $('#fromName').value = folder || '';
    const sync = () => { const ps = picked(); $('#fromGo').disabled = !ps.length; $('#fromGo').textContent = ps.length > 1 ? `Make a draft from ${ps.length} presets` : 'Make a draft';
      if (!typed && ps.length) $('#fromName').value = ps[0].folder || ps[0].name.split(/[\s\-–—_·:]+/)[0]; };
    $('#fromList').onchange = sync; $('#fromName').oninput = () => { typed = true; }; sync();
    if (await dlgResult($('#fromDlg')) !== 'ok') return;
    const ps = picked(), v = $('#fromName').value.trim() || ps[0].name; if (!ps.length) return;
    const left = [...new Set(ps.flatMap(p => splitParts(p.prompt)).filter(isQuality))];
    toast(`Draft from ${plural(ps.length, 'preset')}: check it, then Save. Your presets stay as they are.${left.length ? ` Quality tags (${left.slice(0, 3).join(', ')}${left.length > 3 ? '…' : ''}) are left out of the card: they stay in your presets.` : ''}`);
    editCard(cleanCard(cardFromPresets(ps, v.trim()), knownArchs()), true);
  }

  // ---------- sheets: one queue job per cell, put together on a canvas when every cell is done ----------
  const sheets = [];
  const ticked = el => [...el.querySelectorAll('input:checked')].map(x => +x.value);
  const countSheet = () => {
    const n = ticked($('#sheetOutfits')).length || ticked($('#sheetExpr')).length ? sheetCells(ticked($('#sheetOutfits')), ticked($('#sheetExpr'))).length : 0;
    $('#sheetGo').textContent = n ? `Make the sheet: ${plural(n, 'picture')}` : 'Select an outfit or expression'; $('#sheetGo').disabled = !n;
  };
  $('#sheetDlg').addEventListener('change', countSheet);
  async function sheetDialog(c) {
    if (mode === 'video') return toast('Leave Video first: a sheet is made of pictures (Text → Image)', 'bad');
    if (!c.outfits.length && !c.expressions.length) return toast(`“${c.name}” has no outfits or expressions yet: add some with Edit`, 'bad');
    const a = formArch(), f = readForm();
    const list = (el, items) => { el.innerHTML = items.map((b, i) => `<label><input type="checkbox" value="${i}" checked> ${esc(blockName(b, a))}</label>`).join('') || '<span class="hint">None on this card</span>'; };
    $('#sheetTitle').textContent = `Sheet of ${c.name}`;
    const off = [f.cn && 'ControlNet', f.fc && 'Forge Couple', f.ld && 'LayerDiffuse'].filter(Boolean); // makeSheet leaves them out
    $('#sheetFor').textContent = `For ${archLabel(a) || 'the model in the form'}, with the checkpoint, size and settings in the form now${off.length ? ` (not its ${off.join(', ').replace(/, (?=[^,]*$)/, ' or ')})` : ''}${mode !== 'txt2img' ? ', made in Text → Image' : ''}. One picture per outfit and expression, each its own job in the queue.`;
    list($('#sheetOutfits'), c.outfits); list($('#sheetExpr'), c.expressions);
    $('#sheetSeed').value = typeof f.seed === 'number' && f.seed >= 0 ? f.seed : Math.floor(Math.random() * 2 ** 32); // one fixed seed for every cell
    $('#sheetKeep').checked = false;
    $('#sheetSlots').hidden = !/\{[^{}]*\|[^{}]*\}/.test(f.prompt);
    countSheet();
    if (await dlgResult($('#sheetDlg')) !== 'ok') return;
    const cells = sheetCells(ticked($('#sheetOutfits')), ticked($('#sheetExpr')));
    const seed = Math.trunc(+$('#sheetSeed').value), keep = $('#sheetKeep').checked;
    if (!cells.length || !Number.isFinite(seed)) return;
    if (cells.length > 24 && !await ask(`That is ${cells.length} pictures. Make them all?`, { ok: 'Make them' })) return;
    if (queue.length + cells.length > Q_MAX) return toast(`The queue holds ${Q_MAX} waiting jobs at most: ${plural(cells.length, 'picture')} don't fit now`, 'bad');
    makeSheet(structuredClone(c), a, cells, seed < 0 ? Math.floor(Math.random() * 2 ** 32) : seed, keep);
  }
  function makeSheet(card, a, cells, seed, keep) {
    const f = readForm(), negative = applyNegative(f.negative, card, a), jobs = [];
    // Create's model and settings (its styles too: the cells start from its prompt), but not its extras: its ControlNet picture,
    // regions, transparency, variation seed and the own prompts of hires fix and ADetailer would land in every cell (empty: the cell's prompt)
    const own = { hrPrompt: '', hrNegative: '', cn: false, fc: false, ld: false, subseed: -1, subseedStrength: 0 };
    for (const k of Object.keys(f)) if (/^ad\d+(Prompt|Neg)$/.test(k)) own[k] = '';
    const name = (kind, i) => i == null ? '' : blockName(card[kind][i], a);
    for (const cell of cells) {
      const prompt = applyCard(f.prompt, f.prompt.length, card, a, { outfit: cell.o, expression: cell.e }).text;
      const job = withMode('txt2img', () => snapshot({ ...own, prompt, negative, seed, batch: 1, script: '' }, 1));
      if (!job) return; // snapshot said why
      const what = [name('outfits', cell.o), name('expressions', cell.e)].filter(Boolean).join(' · ');
      Object.assign(job, { per: 0, label: `Sheet ${card.name} · ${what}`, onDone: en => { cell.entry = en.find(x => !x.grid) || en[0]; }, pageOnly: true }); // pageOnly: the saved queue can't keep onDone
      if (!keep) job.body.autoSave = false; // the cells stay unsaved (server.mjs generate)
      cell.job = job; jobs.push(job);
    }
    sheets.push({ card, cells, seed, name, rows: [...new Set(cells.map(x => x.o))], cols: [...new Set(cells.map(x => x.e))] });
    queue.push(...jobs); pump();
    toast(`Sheet of ${card.name}: ${plural(jobs.length, 'picture')} in the queue${!forgeUp ? '. It starts when Forge is back' : qPaused ? ' (paused: press Resume in Queue)' : ''}`);
  }
  // From syncDock() (app.js), after every change of the queue: a sheet with every cell made is put together; one whose cell
  // failed, was skipped, stopped or cleared is dropped (no half sheet), and its waiting cells leave the queue.
  function tick() {
    for (const s of [...sheets]) {
      const lost = s.cells.some(x => x.job.done >= x.job.count ? !x.entry : x.job !== running && !queue.includes(x.job));
      if (!lost && !s.cells.every(x => x.entry)) continue;
      sheets.splice(sheets.indexOf(s), 1);
      if (!lost) { finish(s); continue; }
      const left = s.cells.filter(x => queue.includes(x.job)).map(x => x.job), made = s.cells.filter(x => x.entry).length;
      if (left.length) { queue = queue.filter(j => !left.includes(j)); if (!queue.length) qPaused = false; }
      toast(`Sheet not finished: ${made} of ${plural(s.cells.length, 'picture')} ${made === 1 ? 'was' : 'were'} made${made ? '; they are in the gallery' : ''}${left.length ? `. Its other ${plural(left.length, 'job')} left the queue` : ''}`, 'bad');
      if (left.length) syncDock();
    }
  }
  const load = src => new Promise((ok, bad) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => bad(new Error('A picture of the sheet could not be read')); im.src = src; });
  async function finish(s) {
    try {
      const imgs = await Promise.all(s.cells.map(x => load(stillUrl(x.entry))));
      const head = (kind, list) => list.filter(i => i != null).map(i => s.name(kind, i)).join(', ');
      const title = `${s.card.name} sheet: ${[head('outfits', s.rows), head('expressions', s.cols)].filter(Boolean).join(' × ')}`.slice(0, 500);
      const en = await api('/studio/sheet', { method: 'POST', body: { png: drawSheet(s, imgs), title, card: s.card.id, seed: s.seed, model: s.cells[0].entry.model, priv: incog || s.cells.some(x => x.entry.incog) } });
      D.history.unshift(en); showResult(en);
      toast(en.error || `Sheet of ${s.card.name} ready ✓`, en.error ? 'bad' : '');
    } catch (e) { fail(e, 'Sheet'); }
  }
  // The sheet as a PNG: a head row with the expressions, a head column with the outfits, each cell at most 512 px on its long
  // side, 12 px gaps, no side over 8192 px. White and dark text whatever the theme: it is a picture.
  function drawSheet(s, imgs) {
    const GAP = 12, cv = document.createElement('canvas'), cx = cv.getContext('2d');
    const rowsNamed = s.rows.some(i => i != null), colsNamed = s.cols.some(i => i != null);
    const iw = Math.max(...imgs.map(i => i.naturalWidth)), ih = Math.max(...imgs.map(i => i.naturalHeight));
    cx.font = '600 20px system-ui, "Segoe UI", sans-serif';
    const fit = (t, w) => { if (cx.measureText(t).width <= w) return t; while (t && cx.measureText(t + '…').width > w) t = t.slice(0, -1); return t + '…'; };
    const headW = rowsNamed ? Math.min(320, Math.max(100, ...s.rows.map(i => cx.measureText(s.name('outfits', i)).width + GAP * 2))) : 0, headH = colsNamed ? 44 : 0;
    let long = 512, cw, ch, W, H;
    for (let k = 0; k < 4; k++) {
      const sc = long / Math.max(iw, ih); cw = Math.round(iw * sc); ch = Math.round(ih * sc);
      W = GAP + headW + s.cols.length * (cw + GAP); H = GAP + headH + s.rows.length * (ch + GAP);
      if (Math.max(W, H) <= 8192) break;
      long = Math.floor(long * 8192 / Math.max(W, H)) - 2;
    }
    cv.width = W; cv.height = H;
    cx.fillStyle = '#ffffff'; cx.fillRect(0, 0, W, H);
    cx.fillStyle = '#1f1f24'; cx.font = '600 20px system-ui, "Segoe UI", sans-serif'; cx.textBaseline = 'middle';
    if (rowsNamed && colsNamed) { cx.textAlign = 'left'; cx.fillText(fit(s.card.name, headW - GAP), GAP, GAP + headH / 2); }
    cx.textAlign = 'center';
    s.cols.forEach((e, j) => { if (e != null) cx.fillText(fit(s.name('expressions', e), cw), GAP + headW + j * (cw + GAP) + cw / 2, GAP + headH / 2); });
    cx.textAlign = 'left';
    s.rows.forEach((o, r) => { if (o != null) cx.fillText(fit(s.name('outfits', o), headW - GAP * 2), GAP, GAP + headH + r * (ch + GAP) + ch / 2); });
    s.cells.forEach((x, n) => {
      const im = imgs[n], r = s.rows.indexOf(x.o), j = s.cols.indexOf(x.e), k = Math.min(cw / im.naturalWidth, ch / im.naturalHeight);
      const w = im.naturalWidth * k, h = im.naturalHeight * k;
      cx.drawImage(im, GAP + headW + j * (cw + GAP) + (cw - w) / 2, GAP + headH + r * (ch + GAP) + (ch - h) / 2, w, h);
    });
    return cv.toDataURL('image/png');
  }

  // ---------- Settings → Share: export and import of presets and character cards ----------
  const base = () => noMode(BASE);
  $('#shareExport').onclick = async () => {
    const tick = (i, name) => `<label><input type="checkbox" value="${i}" checked> ${esc(name)}</label>`;
    const folders = [...(D.folders?.presets || []), ''];
    $('#exportPresets').innerHTML = folders.map(n => { const items = D.presets.map((p, i) => [p, i]).filter(([p]) => n ? p.folder === n : !folders.includes(p.folder));
      return items.length ? `<div class="checkhead">${esc(n || 'Not in a folder')}</div>` + items.map(([p, i]) => tick(i, p.name)).join('') : ''; }).join('') || '<span class="hint">No presets</span>';
    $('#exportChars').innerHTML = chars().map((c, i) => tick(i, c.name)).join('') || '<span class="hint">No characters</span>';
    if (await dlgResult($('#exportDlg')) !== 'ok') return;
    const ps = ticked($('#exportPresets')).map(i => D.presets[i]), cs = ticked($('#exportChars')).map(i => chars()[i]), archs = knownArchs();
    if (!ps.length && !cs.length) return toast('Nothing selected, so nothing was exported');
    const file = { app: 'forge-studio', kind: 'library', version: 1, exported: new Date().toISOString(),
      presets: ps.map(p => cleanPreset(p, base(), archs)), characters: cs.map(c => { const { id, ...card } = cleanCard(c, archs); return card; }) };
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' })), download: 'forge-studio-library.json' });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
    toast(`Exported ${plural(ps.length, 'preset')} and ${plural(cs.length, 'character')} to forge-studio-library.json in your downloads`);
  };
  $('#shareImport').onclick = () => $('#shareFile').click();
  $('#shareFile').onchange = async e => {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    if (file.size > 5e6) return toast('That file is too big for a library file (5 MB at most). Nothing was changed.', 'bad');
    importLibrary(await file.text(), file.name);
  };
  // Only presets and character cards are read (cards.js readLibrary); a name you already have gets Keep both / Replace / Skip.
  async function importLibrary(text, fileName) {
    const lib = readLibrary(text, base(), knownArchs());
    if (!lib) return toast('That is not a Forge Studio library file, or it is damaged. Nothing was changed.', 'bad');
    if (!lib.presets.length && !lib.characters.length) return toast('That file holds no presets or characters. Nothing was changed.');
    const same = (list, n) => list.findIndex(x => x.name.toLowerCase() === n.toLowerCase());
    const row = (kind, it, i) => { const c = same(kind === 'p' ? D.presets : chars(), it.name) >= 0;
      return `<li><span><b>${esc(it.name)}</b> <span class="hint">${kind === 'p' ? `Preset${it.arch ? ' · ' + esc(archLabel(it.arch)) : ''}${it.folder ? ' · ' + esc(it.folder) : ''}` : 'Character'}${c ? ' · you have one with this name' : ''}</span></span>` +
        (c ? `<select data-c="${kind}${i}" aria-label="What to do with “${esc(it.name)}”">${opt('both', 'Keep both')}${opt('replace', 'Replace mine')}${opt('skip', 'Skip')}</select>` : '') + '</li>'; };
    $('#importInfo').textContent = `${fileName}: ${plural(lib.presets.length, 'preset')} and ${plural(lib.characters.length, 'character')}. Nothing else is read from the file. Models it names that you don't have show as “missing”.`;
    $('#importList').innerHTML = lib.presets.map((p, i) => row('p', p, i)).join('') + lib.characters.map((c, i) => row('c', c, i)).join('');
    if (await dlgResult($('#importDlg')) !== 'ok') return;
    const choice = id => $(`#importList select[data-c="${id}"]`)?.value || 'both';
    const reps = $$('#importList select').filter(s => s.value === 'replace').length;
    if (reps && !await ask(`Replace ${plural(reps, 'item')} you have with the file's version?`, { ok: 'Replace', danger: true })) return;
    let n = 0;
    const merge = (list, items, kind) => items.forEach((it, i) => {
      const how = choice(kind + i), at = same(list, it.name);
      if (how === 'skip') return;
      n++;
      if (at >= 0 && how === 'replace') return void (list[at] = kind === 'c' ? { ...it, id: list[at].id } : it);
      if (at >= 0) { let k = 1, nm; do nm = `${it.name} (imported${k > 1 ? ' ' + k : ''})`; while (same(list, nm) >= 0 && ++k); it.name = nm; }
      list.push(it);
    });
    merge(D.presets, lib.presets, 'p'); merge(chars(), lib.characters, 'c');
    const fs = D.folders?.presets || [], add = [...new Set(lib.presets.map(p => p.folder).filter(f => f && !fs.includes(f)))];
    if (add.length) D.folders = { ...D.folders, presets: [...fs, ...add] };
    renderPresets(); render();
    try { if (await persist('presets', 'folders', 'characters')) toast(n ? `Imported ${plural(n, 'item')}` : 'Nothing imported: everything was skipped'); }
    catch (e) { toast('Could not save: ' + e.message, 'bad'); }
  }

  window.Cards = { render, tick, importLibrary, whoIn };
  render();
}
