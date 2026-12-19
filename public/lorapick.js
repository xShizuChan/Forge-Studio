// LoRA picking (the Browse LoRAs dialog, app.js renderNet): a click adds the LoRA to the prompt, a second click on the same
// LoRA takes it out again. What goes in with it is the user's choice per LoRA (D.loraPrefs, saved on the server): the name
// shown, the weight, which of its trigger words (all off until picked), extra tags, and whether its negative words go in.
// The pencil on a card opens that editor (#loraEditDlg). The pure helpers touch no DOM (test.mjs).
import { removeParts } from './poses.js';

export const prefKey = name => String(name).trim().toLowerCase();
// Every word a LoRA brings: its trigger words (activation text, comma or newline separated) and its most common training tags.
export const loraWords = it => [...new Set([...String(it.trig || '').split(/[,\n]/), ...(it.tags || [])].map(s => s.trim()).filter(Boolean))];
// Is this LoRA in the prompt? Forge matches the name as written in the tag, case apart.
export const hasLora = (text, name) => new RegExp(`<lora:${esc_(String(name).trim())}(?::[^>]*)?>`, 'i').test(text);
const esc_ = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// What a click puts in: the <lora:…> tag at that weight, then the chosen tags. w: the weight to use.
export const loraText = (name, w, pref = {}) => `<lora:${name}:${w}>` + [...(pref.tags || []), ...String(pref.extra || '').split(',').map(s => s.trim()).filter(Boolean)].map(t => `, ${t}`).join('') + ', ';
// The prompt without the LoRA's tag and without the given tags (the last copy of each, as its own comma-separated part), commas tidied.
export function removeLoraText(text, name, tags = []) {
  return removeParts(text.replace(new RegExp(`<lora:${esc_(String(name).trim())}(?::[^>]*)?>\\s*,?\\s*`, 'gi'), ''), tags);
}

if (globalThis.document) setup();

function setup() {
  const dlg = $('#loraEditDlg');
  const prefs = () => (D.loraPrefs ||= {});
  const pref = it => prefs()[prefKey(it.name)] || {};
  // The weight a click uses: the dialog's Weight box when filled, else the LoRA's own saved weight, else the file's suggestion, else 1.
  const weightFor = it => $('#netWeight').value !== '' ? +$('#netWeight').value : pref(it).weight || it.weight || 1;
  const shownName = it => pref(it).name || it.name;

  // into: another box the picker writes in until it closes (a + LoRA button: the story's looks, the manga's style words, a panel)
  let into = null;
  $('#netDlg').addEventListener('close', () => { into = null; });
  const told = ta => { if (ta !== $('#prompt')) ta.dispatchEvent(new Event('input', { bubbles: true })); }; // the box's own page keeps it
  function pick(it) {
    const ta = into?.isConnected ? into : $('#prompt'), p = pref(it), name = shownName(it);
    if (hasLora(ta.value, it.name)) {
      window.Undo?.mark(`Removed LoRA ${name}`);
      ta.value = removeLoraText(ta.value, it.name, [...(p.tags || []), ...String(p.extra || '').split(',')]); remember(); syncUI(); told(ta);
      renderNet(); return toast(`Removed ${name}`);
    }
    const w = weightFor(it);
    window.Undo?.mark(`Added LoRA ${name}`);
    const before = ta.value.slice(0, ta.selectionStart ?? ta.value.length); // a comma first unless the text before ends with one (or is empty / a new line)
    insertAt(ta, (before.trim() && !/[,\n]\s*$/.test(before) ? ', ' : '') + loraText(it.name, w, p)); told(ta);
    if (ta === $('#prompt') && p.neg && it.neg && !$('#negative').value.includes(it.neg)) { const n = $('#negative'); n.value = n.value.replace(/[,\s]*$/, n.value.trim() ? ', ' : '') + it.neg; remember(); }
    renderNet(); toast(`Added ${name} (weight ${w})${p.tags?.length || p.extra ? ' with its tags' : ''}. Click it again to take it out.`);
  }

  let editing = null;
  function edit(it) {
    editing = it; const p = pref(it), words = loraWords(it);
    $('#leTitle').textContent = shownName(it); $('#leFile').textContent = `File: ${it.name}`;
    $('#leName').value = p.name || ''; $('#leName').placeholder = it.name;
    $('#leWeight').value = p.weight ?? ''; $('#leWeight').placeholder = it.weight ? String(it.weight) : '1';
    $('#leWeightHint').textContent = it.weight ? `Empty: ${it.weight}, the weight saved with the file` : 'Empty: 1';
    $('#leTags').innerHTML = words.map(w => `<label><input type="checkbox" value="${esc(w)}"${(p.tags || []).includes(w) ? ' checked' : ''}> ${esc(w)}</label>`).join('') || '<span class="hint">This LoRA has no trigger words saved. Type what it needs under Other tags, or check its page on CivitAI.</span>';
    $('#leAll').hidden = $('#leNone').hidden = !words.length;
    $('#leExtra').value = p.extra || '';
    $('#leNegRow').hidden = !it.neg; $('#leNegText').textContent = it.neg || ''; $('#leNeg').checked = !!p.neg;
    dlg.showModal(); $('#leName').focus();
  }
  $('#leAll').onclick = () => $$('#leTags input').forEach(x => x.checked = true);
  $('#leNone').onclick = () => $$('#leTags input').forEach(x => x.checked = false);
  dlg.addEventListener('close', async () => {
    if (dlg.returnValue !== 'save' || !editing) return;
    const it = editing, w = $('#leWeight').value;
    const p = { name: $('#leName').value.trim(), weight: w === '' ? 0 : +w, tags: $$('#leTags input:checked').map(x => x.value), extra: $('#leExtra').value.trim(), neg: $('#leNeg').checked, fav: pref(it).fav };
    for (const k of Object.keys(p)) if (!p[k] || (Array.isArray(p[k]) && !p[k].length)) delete p[k]; // only what differs from the plain file
    if (Object.keys(p).length) prefs()[prefKey(it.name)] = p; else delete prefs()[prefKey(it.name)];
    renderNet();
    try { if (await persist('loraPrefs')) toast(`Saved how ${p.name || it.name} is added`); } catch (e) { toast('Could not save: ' + e.message, 'bad'); }
  });

  // The heart on a card: a favorite comes first in Browse and under its Favorites chip.
  async function fav(it) {
    const k = prefKey(it.name), p = prefs()[k] || {};
    if (p.fav) { delete p.fav; if (Object.keys(p).length) prefs()[k] = p; else delete prefs()[k]; } else prefs()[k] = { ...p, fav: true };
    renderNet();
    try { await persist('loraPrefs'); } catch (e) { toast('Could not save the favorite: ' + e.message, 'bad'); }
  }
  window.LoraPick = { into: el => { into = el; }, pick, edit, pref, shownName, hasLora, fav };
}
