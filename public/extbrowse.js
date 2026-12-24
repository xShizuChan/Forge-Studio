// Forge Studio: the Extensions tab. Forge Neo's own extension list (server.mjs → extinstall.mjs), with what this Forge has
// installed marked. Install puts the repository into Forge's extensions folder; the switch on an installed one sets Forge's
// "Disable these extensions" setting (disabled_extensions). Both take effect when Forge restarts.
// A module loaded after app.js; uses its helpers ($, $$, api, esc, icon, store, toast, ask).

// The list as the page shows it: the search words (name, description, tags), the kind, what is installed, the sort.
export function filterExts(items, { query = '', tag = '', show = 'all', sort = 'neo' } = {}) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const hay = x => `${x.name} ${x.description} ${x.folder} ${x.tags.join(' ')}`.toLowerCase();
  const out = items.filter(x => (!tag || x.tags.includes(tag)) && (show === 'all' || (show === 'in') === !!x.present) && words.every(w => hay(x).includes(w)));
  const by = { stars: (a, b) => b.stars - a.stars, updated: (a, b) => (b.updated || '').localeCompare(a.updated || ''), name: (a, b) => a.name.localeCompare(b.name),
    neo: (a, b) => (b.tags.includes('forge-neo') - a.tags.includes('forge-neo')) || b.stars - a.stars };
  return out.sort(by[sort] || by.neo);
}
// The page's sections when nothing narrows the list down: what is installed, then a few well-known ones, then the rest.
// With a search, a kind, Installed / Not installed or another sort, it is one flat list in that order.
export const POPULAR = ['adetailer', 'controlnet', 'dynamic-prompts', 'tagcomplete', 'rembg', 'ultimate-upscale', 'regional-prompter', 'infinite-image-browsing'];
export function groupExts(list, f = {}) {
  if (f.query || f.tag || (f.show && f.show !== 'all') || (f.sort && f.sort !== 'neo')) return [['', list]];
  const pop = x => POPULAR.some(k => `${x.folder} ${x.url || ''}`.toLowerCase().includes(k));
  const inst = list.filter(x => x.present), popular = list.filter(x => !x.present && pop(x)), rest = list.filter(x => !x.present && !pop(x));
  return [['Installed', inst], ['Popular', popular], ['Everything else', rest]].filter(([, l]) => l.length);
}
// Forge's disabled list after switching one folder on or off (names as Forge has them: the folder)
export const toggled = (disabled, folder, on) => on ? disabled.filter(d => d.toLowerCase() !== folder.toLowerCase()) : disabled.some(d => d.toLowerCase() === folder.toLowerCase()) ? disabled : [...disabled, folder];

if (globalThis.document) setup();

function setup() {
  let f = { query: '', tag: '', show: 'all', sort: 'neo' };
  try { f = { ...f, ...JSON.parse(store.get('extbrowse') || '{}') }; } catch {}
  let S = null, disabled = null, started = false; // S: GET /studio/extindex; disabled: Forge's disabled_extensions (null: Forge not asked yet / off)

  const fill = () => {
    $('#exQuery').value = f.query; $('#exSort').value = f.sort;
    $$('#exShow button').forEach(b => b.classList.toggle('on', b.dataset.v === f.show));
    if (S) { const sel = $('#exTag'), had = sel.options.length > 1; if (!had) sel.insertAdjacentHTML('beforeend', Object.entries(S.tags).filter(([t]) => t !== 'installed').map(([t, d]) => `<option value="${esc(t)}" title="${esc(d)}">${esc(t === 'forge-neo' ? 'Made for Forge Neo' : t)}</option>`).join('')); sel.value = f.tag; }
  };
  const PAGE = 40; let limit = PAGE; // cards on show; Show more adds a page
  const changed = () => { store.set('extbrowse', JSON.stringify(f)); limit = PAGE; draw(); };
  let typing; $('#exQuery').oninput = e => { clearTimeout(typing); typing = setTimeout(() => { f.query = e.target.value.trim(); changed(); }, 200); };
  $('#exTag').onchange = e => { f.tag = e.target.value; changed(); };
  $('#exSort').onchange = e => { f.sort = e.target.value; changed(); };
  $('#exShow').onclick = e => { const b = e.target.closest('button'); if (!b) return; f.show = b.dataset.v; fill(); changed(); };

  async function load() {
    $('#exStatus').textContent = 'Loading the list…';
    const [idx, opts] = await Promise.allSettled([api('/studio/extindex'), api('/sdapi/v1/options')]);
    if (idx.status === 'rejected') { S = null; $('#exGrid').innerHTML = `<div class="empty">${icon('search')}<b>The list did not load</b><span>${esc(idx.reason.message)}</span></div>`; $('#exStatus').textContent = ''; return; }
    S = idx.value; disabled = opts.status === 'fulfilled' && Array.isArray(opts.value.disabled_extensions) ? opts.value.disabled_extensions : null;
    fill(); draw();
  }
  // the version for Forge Neo of an extension that isn't marked for it: another one of the list with the same folder name
  const isNeo = x => x.tags.includes('forge-neo'), twin = x => !isNeo(x) && S.items.find(i => isNeo(i) && i.folder.toLowerCase() === x.folder.toLowerCase());
  const isOff = x => !!disabled && disabled.some(d => d.toLowerCase() === x.present.toLowerCase());
  function draw() {
    if (!S) return;
    const list = filterExts(S.items, f), n = S.items.filter(x => x.present).length;
    $('#exStatus').textContent = `${list.length} of ${S.items.length} extensions · ${n} installed${S.others.length ? ` · also in the folder, not in the list: ${S.others.join(', ')}` : ''}${disabled ? '' : ' · switches need Forge running'}`;
    if (!list.length) { $('#exGrid').innerHTML = `<div class="exgrid"><div class="empty">${icon('search')}<b>Nothing matches</b><span>Try fewer words, or Any kind.</span></div></div>`; return; }
    let left = limit; // the first `limit` cards across the sections, then a Show more button
    $('#exGrid').innerHTML = groupExts(list, f).map(([title, l]) => { const part = l.slice(0, Math.max(0, left)); left -= l.length; return !part.length ? '' :
      (title ? `<h3 class="exsec">${title}<span class="hint">${l.length}</span></h3>` : '') + `<div class="exgrid">${part.map(card).join('')}</div>`; }).join('') +
      (left < 0 ? `<div class="exmore"><button class="ghost" id="exMore">Show ${Math.min(PAGE, -left)} more · ${-left} left</button></div>` : '');
    function card(x) {
      const i = S.items.indexOf(x), busy = S.busy === x.url, off = isOff(x);
      const state = x.present
        ? (disabled ? `<label title="${off ? 'Off: Forge skips it. Switch on, then restart Forge' : 'On. Switch off to make Forge skip it after a restart (the folder stays)'}"><span class="state">${off ? 'Off' : 'On'}</span><input type="checkbox" class="switch" data-toggle="${i}"${off ? '' : ' checked'}></label>` : `<span class="tag">Installed</span>`)
        : `<button class="primary sm" data-install="${i}"${S.busy ? ' disabled' : ''}>${busy ? 'Installing…' : 'Install'}</button>`;
      const note = off ? '' : x.wait ? 'Restart Forge to load it.' : x.why ? `Forge had a problem loading it. ${esc(x.why)}${twin(x) ? ` Install the version for Forge Neo instead: ${esc(twin(x).name)}` : ''}` : x.other ? `Its folder holds another version now: ${esc(x.other)}` : '';
      return `<article class="excard${x.present ? ' in' : ''}">` +
        `<div class="exhead"><b>${esc(x.name)}</b><a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer" title="Open on GitHub" aria-label="Open ${esc(x.name)} on GitHub">${icon('link')}</a></div>` +
        `<div class="exdesc" title="${esc(x.description)}">${esc(x.description)}</div>` +
        `<div class="extags">${x.tags.map(t => `<span class="tag${t === 'forge-neo' ? ' neo' : ''}" title="${esc(S.tags[t] || '')}">${esc(t === 'forge-neo' ? 'Forge Neo' : t)}</span>`).join('')}</div>` + (note ? `<p class="note">${note}</p>` : '') +
        `<div class="exfoot"><span title="GitHub stars">★ ${x.stars}</span>${x.updated ? `<span title="Last change">${esc(x.updated)}</span>` : ''}${state}</div></article>`;
    }
  }
  $('#exGrid').onclick = async e => {
    if (e.target.closest('#exMore')) { limit += PAGE; draw(); return; }
    const b = e.target.closest('[data-install]'); if (!b) return;
    const x = S.items[+b.dataset.install];
    if (!await ask(`${x.name}: ${x.description || 'no description'}.\n\nIt is downloaded from ${x.url} into\n${S.dir}\\${x.folder}\n\n` +
      (isNeo(x) ? '' : `The list does not mark it as made for Forge Neo, so Forge may not be able to load it.${twin(x) ? ` There is a version that is: ${twin(x).name}.` : ''}\n\n`) +
      (x.other ? `That folder holds another version now (${x.other}). It moves to the folder extensions-old, beside extensions. Delete it whenever you like.\n\n` : '') + `Forge must restart afterward to load it. On that start Forge also installs the Python packages it needs, which can take a few minutes.`, { title: `Install ${x.name}?`, ok: 'Install' })) return;
    S.busy = x.url; draw();
    try { await api('/studio/extindex', { method: 'POST', body: { url: x.url, again: !!x.other } }); toast(`${x.name} is installed. Restart Forge to load it.`); }
    catch (err) { toast(`Could not install ${x.name}: ${err.message}`, 'bad'); }
    loadExtState(); await load();
  };
  $('#exGrid').onchange = async e => {
    const t = e.target.closest('[data-toggle]'); if (!t) return;
    const x = S.items[+t.dataset.toggle], next = toggled(disabled, x.present, t.checked);
    try { await api('/sdapi/v1/options', { method: 'POST', body: { disabled_extensions: next } }); disabled = next; loadExtState(); toast(`${x.name} is ${t.checked ? 'on' : 'off'} after Forge restarts`); }
    catch (err) { toast(`Could not change that: ${err.message}`, 'bad'); }
    draw();
  };

  fill();
  window.ExtBrowse = { shown() { fill(); started = true; load(); }, reload() { if (started) load(); } }; // reload: Forge came back (extensions.js)
}
