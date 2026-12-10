// Forge Studio: undo / redo for the Create form (every data-k field: prompt, negative, model, modules, extension panels…).
// Not the mode (Text → Image, Inpaint, Video…): switching it is not a step and undo never switches it back (app.js setMode
// folds the switch into the current step with Undo.rebase). Not the start image or the mask either: the inpaint editor and
// the skeleton editor keep their own undo. A burst of typing is one step (a snapshot ~700 ms after the last change);
// applying a preset, model type defaults, PNG Info settings and a pose are each their own step (Undo.mark before the
// change). A step made in another mode puts its values into the fields of the mode you are in, except the prompt and
// negative (each mode keeps its own, app.js setMode) and the model settings Video swaps for its own (Video.SWAP). A module loaded after app.js; uses its helpers ($, readForm, writeForm, mode, MODES).
// makeHistory touches no DOM (test.mjs).

// Snapshots are strings (JSON); a step that changes nothing is not added. cap: how many steps back.
export function makeHistory(cap = 100) {
  let steps = [], at = -1; // steps[i] = { state, label }: label says what led to that state
  return {
    reset(state) { steps = [{ state, label: '' }]; at = 0; },
    replace(state) { if (at >= 0) steps[at].state = state; else this.reset(state); },
    push(state, label) {
      if (at >= 0 && steps[at].state === state) return false;
      steps = steps.slice(0, at + 1); steps.push({ state, label });
      if (steps.length > cap + 1) steps.shift();
      at = steps.length - 1; return true;
    },
    undo() { return at > 0 ? steps[--at].state : null; },
    redo() { return at < steps.length - 1 ? steps[++at].state : null; },
    get undoLabel() { return at > 0 ? steps[at].label : ''; },
    get redoLabel() { return at < steps.length - 1 ? steps[at + 1].label : ''; },
    get current() { return steps[at]?.state; },
    get size() { return steps.length; },
  };
}

if (globalThis.document) setup();

function setup() {
  const h = makeHistory(100), WAIT = 700;
  let timer = 0, label = '', applying = false;
  const snap = () => JSON.stringify({ mode, form: readForm() });
  function fieldName(k) { // the field's own label, as shown on the page
    const el = $(`[data-k="${CSS.escape(k)}"]`); if (!el) return k;
    const t = (el.closest('summary') && el.closest('.sec')?.querySelector('h2')?.textContent)
      || (el.id && $(`label[for="${CSS.escape(el.id)}"]`)?.textContent) || el.closest('label')?.querySelector('.lbl, b')?.textContent
      || el.getAttribute('aria-label') || (el.previousElementSibling?.matches('.lbl') && el.previousElementSibling.textContent)
      || el.parentElement?.querySelector('.lbl')?.textContent || k;
    return t.trim().replace(/\s+/g, ' ');
  }
  function describe(a, b) { // what changed between two snapshots, in words (the buttons' tooltips)
    if (!a) return 'Changed settings';
    const x = JSON.parse(a), y = JSON.parse(b);
    const keys = Object.keys(y.form).filter(k => JSON.stringify(x.form[k]) !== JSON.stringify(y.form[k]));
    if (keys.length !== 1) return keys.includes('prompt') ? 'Edited the prompt and other settings' : `Changed ${keys.length} settings`;
    const k = keys[0], v = y.form[k];
    if (k === 'prompt') return 'Edited the prompt';
    if (k === 'negative') return 'Edited the negative prompt';
    if (typeof v === 'boolean') return `Turned ${fieldName(k)} ${v ? 'on' : 'off'}`;
    return `Changed ${fieldName(k)}`;
  }
  function draw() {
    const u = $('#undo'), r = $('#redo'), pending = !!timer && !applying;
    u.disabled = !h.undoLabel && !pending; r.disabled = !h.redoLabel || pending;
    u.title = h.undoLabel || pending ? `Undo: ${pending ? describe(h.current, snap()) : h.undoLabel}  (Ctrl+Z)` : 'Nothing to undo';
    r.title = h.redoLabel && !pending ? `Redo: ${h.redoLabel}  (Ctrl+Y)` : 'Nothing to redo';
    u.setAttribute('aria-label', u.title); r.setAttribute('aria-label', r.title);
  }
  // The fields a step from mode a leaves alone in mode b: each mode's own prompts, and across Video's border its swapped model settings
  const apart = (a, b) => [...(a !== b ? ['prompt', 'negative'] : []), ...((a === 'video') !== (b === 'video') ? window.Video?.SWAP || [] : [])];
  const same = (a, b) => { // the same form? The mode alone is no difference, nor the fields that stay apart
    const x = JSON.parse(a), y = JSON.parse(b);
    for (const k of apart(x.mode, y.mode)) { delete x.form[k]; delete y.form[k]; }
    return JSON.stringify(x.form) === JSON.stringify(y.form);
  };
  function commit() {
    clearTimeout(timer); timer = 0;
    if (applying) return;
    const s = snap(); if (h.current && same(h.current, s)) { label = ''; draw(); return; }
    const l = label || describe(h.current, s); label = '';
    h.push(s, l); draw();
  }
  // Every change (app.js remember()): one step once things go quiet for a moment.
  function touch() { if (applying) return; clearTimeout(timer); timer = setTimeout(commit, label ? 0 : WAIT); draw(); }
  // Before a big change: what was there is kept as its own step, and the change becomes one step with this name.
  function mark(l) { if (applying) return; commit(); label = l; timer = setTimeout(commit, 0); }
  function apply(s) {
    if (!s) return;
    const { mode: m, form } = JSON.parse(s);
    for (const k of apart(m, mode)) delete form[k]; // the other mode's prompts and (across Video's border) model settings stay out
    applying = true;
    try { writeForm(form); } finally { applying = false; }
    clearTimeout(timer); timer = 0; label = ''; draw();
  }
  const undo = () => { commit(); apply(h.undo()); }; // a typing burst still waiting becomes its own step first
  const redo = () => { commit(); apply(h.redo()); };
  $('#undo').onclick = undo; $('#redo').onclick = redo;
  // Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z on the Create view, inside the prompt boxes too (so a preset swap can be undone there).
  // Not in a dialog (the skeleton editor), not in search boxes; the inpaint editor takes them first (inpaint.js).
  document.addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const k = e.key.toLowerCase(); if (k !== 'z' && k !== 'y') return;
    if (!$('#create').classList.contains('on') || $('dialog[open]')) return;
    if (e.target.closest?.('input, textarea, select') && !e.target.closest('[data-k], [data-for], #loraChips')) return; // fields, their sliders, the LoRA chips
    e.preventDefault();
    if (k === 'y' || e.shiftKey) redo(); else undo();
  });
  window.Undo = {
    touch, mark, flush: commit, // flush: a typing burst still waiting becomes its own step now
    reset() { clearTimeout(timer); timer = 0; label = ''; h.reset(snap()); draw(); },
    rebase() { clearTimeout(timer); timer = 0; label = ''; h.replace(snap()); draw(); }, // Forge's lists filled in values: not a step of yours
  };
  window.Undo.reset();
}
