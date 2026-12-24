// Forge Studio: the Ctrl+K command bar. One search box over the tabs, modes, Create's sections, Settings (cards and rows) and the
// actions. The list is collected each time the bar opens, so tabs and sections added later (Manga, extension panels) appear by
// themselves; other files add commands with (window.COMMANDS ||= []).push({ name, hint, run }). Nothing is kept: no recent list.
// A module loaded after app.js; uses its helpers ($, $$, show, setMode, MODES, openSetting, landed, toast, api, esc…).

const plain = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/\p{M}/g, '');
// Items that hold every word of q in name + keys, best first: the name starts with q, then every word starts a word, then anywhere.
// Equal ranks keep the order they came in. An empty q gives the first n as given.
export function cmdMatch(q, items, n = 12) {
  const words = plain(q).split(/\s+/).filter(Boolean);
  if (!words.length) return items.slice(0, n);
  const lead = words.join(' '), out = [];
  items.forEach((it, i) => {
    const name = plain(it.name), hay = name + ' ' + plain(it.keys || '');
    if (!words.every(w => hay.includes(w))) return;
    const tier = name.startsWith(lead) ? 0 : words.every(w => new RegExp('(^|[^a-z0-9])' + w.replace(/[^a-z0-9 ]/g, '\\$&')).test(hay)) ? 1 : 2;
    out.push({ it, tier, i });
  });
  return out.sort((a, b) => a.tier - b.tier || a.i - b.i).slice(0, n).map(x => x.it);
}

if (globalThis.document) setup();

function setup() {
  const dlg = $('#cmdDlg'), box = $('#cmdQ'), list = $('#cmdList');
  let shownItems = [], sel = 0;
  // press a button of the page; a button that is off now answers with why
  const press = (id, why) => () => { const b = $(id); if (b.disabled) return toast(why); b.click(); };
  const settingsRow = (el, name) => () => { el.dataset.cmdk = ''; try { openSetting('[data-cmdk]'); landed('[data-cmdk]', name); } finally { delete el.dataset.cmdk; } };
  function actions() {
    const A = [
      ['Generate', 'Make a picture with the settings on screen', press('#generate', 'Generate is not available now')],
      ['Add to queue', 'Line this job up behind the others', press('#queueAdd', 'The queue is not available now')],
      ['Stop', 'Stop the running job', press('#stop', 'Nothing is running')],
      ['Open the queue', 'The waiting jobs', () => { show('create'); if ($('#queueBtn').hidden) toast('The queue is empty'); else $('#queuePop').showPopover(); }],
      ['Incognito: switch on or off', 'Studio remembers nothing new while it is on', () => $('#incogBtn').click()],
      ['Save all unsaved pictures', 'Gallery', () => { if ($('#gSaveAll').hidden) toast('No unsaved pictures'); else $('#gSaveAll').click(); }],
      ['Open the save folder', 'Where your pictures are saved', () => api('/studio/open', { method: 'POST', body: {} }).catch(e => toast(e.message, 'bad'))],
      ['Refresh the model lists', 'Read Forge’s models, LoRAs and VAEs again', press('#hdrRefresh', 'Forge is not connected')],
      ['Start Forge', 'Forge', () => { const b = $('#forgePower'); if (b.disabled) toast('Forge is busy: try again in a moment'); else if (b.dataset.act === 'stop') toast('Forge is already running'); else b.click(); }],
      ['Stop Forge', 'Forge', () => { const b = $('#forgePower'); if (b.disabled) toast('Forge is busy: try again in a moment'); else if (b.dataset.act !== 'stop') toast('Forge is not running'); else b.click(); }],
      ['Restart Forge', 'Loads new extensions and settings', press('#hdrRestart', 'Forge is not running, or Studio did not start it')],
      ['Check for updates (Studio and Forge)', 'Settings → About & updates', () => { openSetting('#settings [data-sec="s-about"]'); $('#sUpdCheck').click(); }],
      ['Back up now', 'Settings → Backups', () => { openSetting('#sBackupNow'); landed('#sBackupNow', 'Back up now'); }],
      ['Keyboard shortcuts', 'All the keys', () => $('#helpDlg').showModal()],
    ];
    return [...A.map(([name, hint, run]) => ({ name, hint, keys: 'action', run })), ...(window.COMMANDS || []).map(c => ({ keys: 'action', ...c }))];
  }
  function collect() {
    const tabs = $$('header [data-view]').map(b => ({ name: b.textContent.trim() || b.getAttribute('aria-label') || b.dataset.view, hint: 'Tab', keys: (b.title || '') + ' tab', run: () => show(b.dataset.view) }));
    const modes = Object.entries(MODES).map(([k, v]) => ({ name: v, hint: 'Mode', keys: k + ' mode', run: () => { show('create'); setMode(k); } }));
    const secs = $$('#create details.sec[data-sec]').map(d => ({ name: d.dataset.title || d.querySelector('h2')?.textContent || d.dataset.sec, hint: 'Create section', keys: 'create section',
      run: () => { show('create'); d.open = true; landed(`#create details.sec[data-sec="${CSS.escape(d.dataset.sec)}"]`, d.dataset.title || d.dataset.sec); } }));
    const cards = $$('#settings details.sset').map(d => ({ name: d.querySelector('h2')?.textContent.trim() || d.dataset.sec, hint: 'Settings', keys: 'settings card',
      run: () => { openSetting(`#settings details.sset[data-sec="${CSS.escape(d.dataset.sec)}"]`); landed(`#settings details.sset[data-sec="${CSS.escape(d.dataset.sec)}"] > summary`, d.querySelector('h2')?.textContent.trim() || ''); } }));
    const rows = [];
    for (const d of $$('#settings details.sset')) {
      const card = d.querySelector('h2')?.textContent.trim() || '';
      for (const el of d.querySelectorAll('.switchrow b, .lbl')) {
        if (el.closest('details.more')) continue; // folded away: nothing to land on
        const name = el.textContent.trim().replace(/\s+/g, ' ');
        if (name.length > 1 && name.length < 70) rows.push({ name, hint: 'Settings › ' + card, keys: 'settings ' + card, run: settingsRow(el.closest('.switchrow') || el, name) });
      }
    }
    return [...tabs, ...modes, ...actions(), ...secs, ...cards, ...rows];
  }
  let all = [];
  function draw() {
    list.innerHTML = shownItems.map((it, i) => `<div role="option" id="cmdOpt${i}" data-i="${i}" aria-selected="${i === sel}"${i === sel ? ' class="on"' : ''}><span class="cname">${esc(it.name)}</span><span class="hint">${esc(it.hint || '')}</span></div>`).join('')
      || '<div class="cmdnone">Nothing called that. Try another word.</div>';
    if (shownItems.length) { box.setAttribute('aria-activedescendant', 'cmdOpt' + sel); $('#cmdOpt' + sel)?.scrollIntoView({ block: 'nearest' }); } else box.removeAttribute('aria-activedescendant');
  }
  const refresh = () => { shownItems = cmdMatch(box.value, all); sel = 0; draw(); };
  function run(i) {
    const it = shownItems[i]; if (!it) return;
    dlg.close();
    try { it.run(); } catch (e) { toast(e.message || String(e), 'bad'); }
  }
  function open() {
    if (dlg.open) return dlg.close();
    all = collect(); box.value = ''; refresh(); dlg.showModal(); box.focus();
  }
  box.addEventListener('input', refresh);
  box.addEventListener('keydown', e => {
    const k = e.key;
    if (k === 'ArrowDown' || k === 'ArrowUp') { e.preventDefault(); if (shownItems.length) { sel = (sel + (k === 'ArrowDown' ? 1 : shownItems.length - 1)) % shownItems.length; draw(); } }
    else if (k === 'Enter') { e.preventDefault(); run(sel); }
    else if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); dlg.close(); } // a search box would clear itself first
  });
  list.addEventListener('click', e => { const o = e.target.closest('[data-i]'); if (o) run(+o.dataset.i); });
  list.addEventListener('mousemove', e => { // only the marks move: the rows stay, so a click lands on the row it started on
    const o = e.target.closest('[data-i]'); if (!o || +o.dataset.i === sel) return;
    sel = +o.dataset.i; for (const x of list.children) { x.classList.toggle('on', x === o); x.setAttribute('aria-selected', x === o); } box.setAttribute('aria-activedescendant', o.id);
  });
  window.CmdK = { open };
}
