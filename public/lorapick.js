// LoRA picking (the Browse LoRAs dialog, app.js renderNet): a click adds the LoRA to the prompt, a second click on the same
// LoRA takes it out again. What goes in with it is the user's choice per LoRA (D.loraPrefs, saved on the server): the name
// shown, the weight, which of its trigger words (all off until picked), extra tags, and whether its negative words go in.
// The pencil on a card opens that editor (#loraEditDlg). Find trigger words… (#twDlg) fills in the words of LoRAs that have none saved.
// The pure helpers touch no DOM (test.mjs).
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
    $('#leTags').innerHTML = (it.trig ? '' : `<span class="hint">No trigger words saved${words.length ? ': these are its most common training tags' : ''}. Find trigger words… at the top of Browse looks for them on CivitAI, or type your own below.</span>`) + words.map(w => `<label><input type="checkbox" value="${esc(w)}"${(p.tags || []).includes(w) ? ' checked' : ''}> ${esc(w)}</label>`).join('');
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

  // ---------- Find trigger words…: CivitAI knows a LoRA by its file's fingerprint (civitai.mjs words) ----------
  // Every LoRA without words gets a box: with what was found, or empty, to type them in from its page. Nothing is saved before Save.
  const tw = $('#twDlg'), twUrl = '/studio/civitai/words', twPost = body => api(twUrl, { method: 'POST', body }), twStop = () => twPost({ op: 'stop' }).catch(() => {});
  let twNo = 0, twRuns = false; // openings, starts and closings so far: an answer from before the last one is too late; whether a look-up is followed here
  const twShow = (body, act = '') => { $('#twBody').innerHTML = body; $('#twFoot').innerHTML = act; };
  const TW_FROM = { list: 'From the creator’s list', text: 'Read from the description, so have a look' };
  const twRow = x => `<div class="twrow"><b>${esc(x.name)}</b><span class="hint">${TW_FROM[x.from] || (x.none ? 'The creator says it needs none' : '')}</span>${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">Open on CivitAI</a>` : ''}` +
    `<textarea rows="1" spellcheck="false" data-rel="${esc(x.rel)}" aria-label="Trigger words of ${esc(x.name)}" placeholder="Type them here, comma separated">${esc(x.words)}</textarea></div>`;
  function twFound(s) {
    const got = s.found.filter(x => x.words), bare = s.found.filter(x => !x.words && x.url), own = s.found.filter(x => !x.url);
    const more = (list, t) => list.length ? `<details${got.length ? '' : ' open'}><summary>${t} (${list.length})</summary>${list.map(twRow).join('')}</details>` : '';
    twShow(`<p>${got.length ? `Found the trigger words of ${plural(got.length, 'LoRA')}. Change what doesn’t fit; an empty box saves nothing.` : 'CivitAI has no trigger words for these LoRAs. You can type them in yourself.'}</p>` + got.map(twRow).join('') +
      more(bare, 'On CivitAI, but no words found there') + more(own, 'Not on CivitAI: your own, or taken down'), '<button class="primary" data-tw="save">Save</button>');
  }
  async function twWatch(no) { // follows the running look-up, then shows what it found
    twRuns = true;
    while (no === twNo) {
      let s; try { s = await api(twUrl); } catch (e) { s = { error: e.message }; twStop(); }
      if (no !== twNo) return;
      if (!s.busy) twRuns = false;
      if (!s.busy) return s.error ? twShow(`<p>The look-up failed: ${esc(s.error)}</p>`, '<button class="primary" data-tw="find">Try again</button>') : s.found.length ? twFound(s) : tw.close(); // nothing at all: stopped from another window
      twShow(`<p aria-live="polite">${s.done < s.total ? `Reading file ${s.done + 1} of ${s.total}…` : 'Asking CivitAI…'}</p><progress class="dsbar" max="${s.total || 1}" value="${s.done}"></progress>`);
      await new Promise(ok => setTimeout(ok, 400));
    }
  }
  async function findWords() {
    if (incog) return toast('Off while incognito: the words are saved next to your LoRAs', 'bad');
    let s; try { s = await api(twUrl); } catch (e) { return toast(e.message, 'bad'); }
    if (tw.open) return; // Ctrl+K in this very window: what is typed there stays
    const out = s.outside ? `${plural(s.outside, 'LoRA')} outside Forge’s own LoRA folder ${s.outside === 1 ? 'is' : 'are'} left out.` : '';
    if (!s.busy && !s.missing) return toast(`Every LoRA has its trigger words saved. ${out}`);
    const no = ++twNo;
    if (s.busy) twWatch(no); // from another window
    else twShow(`<p>${plural(s.missing, 'LoRA')} ${s.missing === 1 ? 'has' : 'have'} no trigger words saved. Studio can look for them on CivitAI: in the creator’s list, and in the description when that list is empty.</p><p class="hint">Only the files’ fingerprints go to CivitAI, not the files or their names. You see the words before anything is saved. ${out}</p>`,
      '<button class="primary" data-tw="find">Look them up</button>');
    tw.showModal();
  }
  $('#netWords').onclick = findWords;
  tw.addEventListener('close', () => { twNo++; if (twRuns) twStop(); twRuns = false; twShow(''); });
  const twAsk = async e => { // Esc or a click beside the window does not drop what was typed
    if (!e.cancelable || !$$('#twBody textarea').some(t => t.value !== t.defaultValue)) return;
    e.preventDefault(); if (await ask('Close without saving the words you typed?', { ok: 'Close without saving' })) tw.close();
  };
  tw.addEventListener('cancel', twAsk);
  // The key too: browsers let a page refuse Esc's cancel event only once per click or typed letter
  addEventListener('keydown', e => { if (e.key === 'Escape' && tw.open && !$('#askDlg').open && !e.defaultPrevented && !e.isComposing) twAsk(e); });
  $('#twFoot').onclick = async e => {
    const b = e.target.closest('[data-tw]'); if (!b) return; b.disabled = true;
    try {
      if (b.dataset.tw === 'find') { const no = ++twNo; await twPost({ op: 'find' }); return no === twNo ? twWatch(no) : twStop(); } // closed meanwhile
      const no = twNo, boxes = $$('#twBody textarea').filter(t => t.value.trim()); if (!boxes.length) return tw.close();
      const r = await twPost({ op: 'save', items: boxes.map(t => ({ rel: t.dataset.rel, words: t.value })) }), why = new Map(r.failed.map(x => [x.rel, x.why])), n = why.size; lists.net = await api('/studio/netinfo').catch(() => lists.net); if ($('#netDlg').open) renderNet();
      const said = `Trigger words saved for ${plural(r.saved, 'LoRA')}. `, bad = why => toast(`${r.saved ? `${said}Not for ${n}` : 'Nothing saved'}: ${why}`, 'bad');
      if (!n) { if (no === twNo) tw.close(); return toast(said + 'The pencil on a card picks which go in with it'); }
      if (no !== twNo) return bad(r.failed[0].why); // the window was closed meanwhile
      for (const t of boxes) { const row = t.closest('.twrow'), h = row.querySelector('.hint'); if (!why.has(t.dataset.rel)) row.remove(); else { h.className = 'hint bad'; h.textContent = `Not saved: ${why.get(t.dataset.rel)}`; } } // these stay, with their words
      $('#twBody .hint.bad').scrollIntoView({ block: 'center' });
      bad(`the reason is next to ${n === 1 ? 'the' : 'each'} name`);
    } catch (err) { toast(err.message, 'bad'); } finally { b.disabled = false; }
  };
  (window.COMMANDS ||= []).push({ name: 'Find trigger words', hint: 'For LoRAs that have none saved, from CivitAI', keys: 'lora words tags activation civitai', run: () => { show('create'); findWords(); } });
  window.LoraPick = { into: el => { into = el; }, pick, edit, pref, shownName, hasLora, fav };
}
