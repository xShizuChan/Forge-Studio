// Forge Studio: what is in the picture (page side). The gallery search gets the WD14 tags picindex.mjs keeps, Find similar ranks the
// gallery against the open picture, the duplicate finder lists exact copies and look-alikes for review, and the LoRA dataset dialog
// copies the selected pictures with a caption each. The math is in picmath.js. A module loaded after app.js; uses its helpers and
// globals ($, api, toast, ask, persist, store, D, incog, forgeUp, busy, lists, picTags, gSimilar, lbItems, lbIndex, stillUrl, isVid,
// dims, deletePictures, selected, show…).
import { promptAsTags, similarTo, dhash, nearGroups, keeper } from './picmath.js';
import { looksIn, splitParts } from './cards.js';

if (globalThis.document) setup();

function setup() {
  const fmt = n => Number(n || 0).toLocaleString('en-US'), onView = id => $('#' + id).classList.contains('on');
  const FIRST = 'The first time, Forge downloads the tagger’s model (a few hundred MB). That can take a few minutes.';

  // ---------- Search inside pictures: the tags, and the Settings card ----------
  let st = null, pulledAt = 0; // st: GET /studio/pics/tags without its tags
  async function pull(force = false, fresh = false) {
    if (!force && Date.now() - pulledAt < 30e3) return;
    pulledAt = Date.now();
    let r; try { r = await api('/studio/pics/tags' + (fresh ? '?fresh=1' : '')); } catch { return; }
    const had = picTags.size; st = r;
    picTags.clear(); for (const [f, t] of Object.entries(r.tags || {})) picTags.set(f, t);
    if (r.done) store.set('taggerUsed', '1');
    $('#gSearch').placeholder = picTags.size ? 'Search prompts, presets and what is in the picture…' : 'Search prompts and presets…';
    if (picTags.size !== had && $('#gSearch').value && onView('gallery')) renderGallery(); // only a search can change what shows
    drawCard();
  }
  function drawCard() {
    const s = st, sw = $('#sAutoTag');
    sw.checked = D.settings.autoTag === true; sw.disabled = incog;
    $('#sAutoTagState').textContent = incog ? 'Off while incognito: no picture is looked at' : !s ? ''
      : s.state === 'no-tagger' ? 'Needs the WD14 Tagger extension' : s.state === 'forge-off' ? 'Waiting for Forge'
      : s.state === 'off' ? (s.done ? `Off. Looked at ${fmt(s.done)} of ${fmt(s.total)} pictures so far.` : '')
      : s.done >= s.total ? 'Every picture has been looked at' : `Looked at ${fmt(s.done)} of ${fmt(s.total)} pictures`;
    $('#sTagInstall').hidden = s?.tagger !== false;
  }
  $('#sAutoTag').onchange = async e => {
    D.settings.autoTag = e.target.checked;
    try { if (await persist('settings')) pull(true); } catch (err) { toast('Could not save: ' + err.message, 'bad'); }
    if (e.target.checked && !store.get('taggerUsed')) toast(FIRST);
  };
  // while pictures are being looked at: the Settings line every 10 s, the gallery's tags every 30 s (only on screen)
  setInterval(() => {
    if (document.hidden || st?.state !== 'working') return;
    if (onView('settings') || (onView('gallery') && Date.now() - pulledAt >= 30e3)) pull(true);
  }, 10e3);

  // ---------- Find similar (the lightbox): WD14 tags plus the picture's own prompt tags, so it also works without the tagger ----------
  const tagsOf = h => [...(picTags.get(h.file)?.split(', ') || []), ...promptAsTags(h.prompt)];
  $('#lbSimilar').onclick = async () => {
    const h = lbItems[lbIndex], b = $('#lbSimilar'); if (!h) return;
    if (!picTags.has(h.file) && !h.incog && !incog && forgeUp && !busy && lists.taggers?.length) { // look at it first (never an incognito one)
      b.disabled = true; b.textContent = 'Looking…';
      if (!store.get('taggerUsed')) toast(FIRST);
      try { const r = await api('/studio/pics/tag', { method: 'POST', body: { file: h.file, time: h.time } }); if (r.tags) picTags.set(h.file, r.tags); store.set('taggerUsed', '1'); } catch {}
      finally { b.disabled = false; b.textContent = 'Find similar'; }
    }
    const mine = tagsOf(h), found = mine.length ? similarTo(mine, D.history.filter(x => x !== h).map(x => ({ file: x.file, tags: tagsOf(x) }))) : [];
    if (!found.length) return toast('Nothing in the gallery looks like this one');
    gSimilar = { name: h.file.split(/[\\/]/).pop(), rank: new Map([[h.file, -1], ...found.map((x, i) => [x.file, i])]) }; // the picture itself first
    gF = { ...window.GalFilter.BLANK }; gAlbum = ''; $('#gSearch').value = ''; setGFilter('all');
    $('#gFilters').hidden = false; $('#gFilterBtn').setAttribute('aria-expanded', true);
    $('#lightbox').close(); show('gallery');
  };

  // ---------- Find duplicates: exact copies from the server, look-alikes by a 9 × 8 fingerprint worked out here ----------
  let dup = null; // { exact: [[h]], near: [[h]], sel: Set(h), shown, stop, cells: [h] (what is drawn) }
  async function grayOf(url) { // 72 gray values: the picture at 36 × 32, then each 4 × 4 block averaged (a straight 9 × 8 draw skips pixels)
    const img = new Image(); img.src = url; await new Promise((ok, bad) => { img.onload = ok; img.onerror = () => bad(new Error('Could not read a picture')); }); // not decode(): it can stand still in a hidden tab
    const c = document.createElement('canvas'); c.width = 36; c.height = 32;
    const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, 36, 32);
    const d = x.getImageData(0, 0, 36, 32).data, g = new Array(72).fill(0);
    for (let y = 0; y < 32; y++) for (let i = 0; i < 36; i++) { const p = (y * 36 + i) * 4; g[(y >> 2) * 9 + (i >> 2)] += d[p] * .299 + d[p + 1] * .587 + d[p + 2] * .114; }
    return g;
  }
  // Two pictures that are steps of one picture, or of another shape, are never look-alikes.
  const ratio = h => { const [w, hh] = dims(h); return w / hh; }, derived = h => !!(h.fixed || h.upscaled || h.cutout || h.source);
  function apart(a, b) {
    if (Math.abs(ratio(a) / ratio(b) - 1) > .02) return true;
    if (a.source === b.file || b.source === a.file) return true; // an upscale or cutout of the other
    const seed = a.seed != null && String(a.seed) === String(b.seed);
    return seed && (!!a.draft || !!b.draft || (a.prompt === b.prompt && (derived(a) || derived(b)))); // a draft and its finished picture; a fixed face or hands
  }
  async function findDupes() {
    const d = dup = { exact: [], near: [], sel: new Set(), shown: 100, stop: false, cells: [] };
    $('#dupList').innerHTML = ''; $('#dupProg').textContent = 'Looking for exact copies…'; $('#dupStop').hidden = true; drawFoot();
    if (!$('#dupDlg').open) $('#dupDlg').showModal();
    let ex; try { ex = await api('/studio/pics/exact', { method: 'POST', body: {} }); } catch (e) { if (dup === d) $('#dupProg').textContent = e.message; return; }
    if (dup !== d) return;
    const byKey = new Map(D.history.map(h => [h.file + '\n' + h.time, h]));
    d.exact = ex.groups.map(g => g.map(x => byKey.get(x.file + '\n' + x.time)).filter(Boolean)).filter(g => g.length > 1);
    for (const g of d.exact) { const k = keeper(g); for (const h of g) if (h !== k) d.sel.add(h); } // exact copies: all but the keeper start selected
    let known = {}; try { known = await api('/studio/pics/hashes'); } catch {}
    const stills = D.history.filter(h => !isVid(h) && !h.incog), todo = stills.filter(h => !known[h.file]);
    let batch = [];
    const send = async () => { const rows = batch; batch = []; if (rows.length) try { await api('/studio/pics/hashes', { method: 'POST', body: { rows } }); } catch {} };
    $('#dupStop').hidden = !todo.length;
    for (let i = 0; i < todo.length && !d.stop && dup === d; i++) {
      $('#dupProg').textContent = `Looking at pictures: ${fmt(i)} of ${fmt(todo.length)}…`;
      const h = todo[i];
      try { known[h.file] = dhash(await grayOf(stillUrl(h))); batch.push({ file: h.file, time: h.time, dh: known[h.file] }); } catch {} // a picture that won't load is left out
      if (batch.length >= 50) await send();
    }
    await send();
    if (dup !== d) return;
    $('#dupStop').hidden = true;
    const copies = new Set(d.exact.flatMap(g => { const k = keeper(g); return g.filter(h => h !== k); })); // an exact group counts once (its keeper)
    d.near = nearGroups(stills.filter(h => known[h.file] && !copies.has(h)).map(h => ({ h, dh: known[h.file] })), 6, (a, b) => apart(a.h, b.h)).map(g => g.map(r => r.h));
    $('#dupProg').textContent = (d.exact.length || d.near.length ? `${plural(d.exact.length, 'group')} of exact copies, ${plural(d.near.length, 'group')} of look-alikes.` : 'No duplicates found.')
      + (d.stop ? ' Stopped early: only the pictures looked at so far are compared.' : '');
    draw();
  }
  function cell(h, keep, i) {
    const [w, hh] = dims(h), on = dup.sel.has(h);
    return `<figure class="dupcell${on ? ' sel' : ''}" data-i="${i}"><button type="button" class="duppic" aria-pressed="${on}" title="Click to select it for deletion, or to keep it"><img loading="lazy" src="${stillUrl(h)}" alt=""></button>` +
      `<figcaption>${keep ? '<span class="badge">Keep</span> ' : ''}${h.fav ? '★ ' : ''}${esc([h.w ? `${w}×${hh}` : '', new Date(h.time).toLocaleDateString(), h.saved === false ? 'Unsaved' : 'Saved', isVid(h) ? 'Clip' : ''].filter(Boolean).join(' · '))}</figcaption></figure>`;
  }
  function draw() {
    const d = dup, cells = d.cells = [], all = [...d.exact.map(g => ['exact', g]), ...d.near.map(g => ['near', g])], shown = all.slice(0, d.shown);
    const group = g => { const k = keeper(g); return `<div class="dupgroup">${g.map(h => cell(h, h === k, cells.push(h) - 1)).join('')}</div>`; };
    const part = (kind, title, n) => { const gs = shown.filter(([t]) => t === kind); return gs.length ? `<h3>${title} (${n})</h3>` + gs.map(([, g]) => group(g)).join('') : ''; };
    $('#dupList').innerHTML = part('exact', 'Exact copies', d.exact.length) + part('near', 'Look-alikes', d.near.length)
      + (all.length > d.shown ? `<div class="row"><button class="ghost sm" type="button" id="dupMore">Show more (${all.length - d.shown} more groups)</button></div>` : '');
    drawFoot();
  }
  const chosen = () => dup ? [...new Set(dup.cells)].filter(h => dup.sel.has(h)) : []; // only what is drawn
  const drawFoot = () => { const n = chosen().length; $('#dupDel').textContent = `Delete the selected (${n})…`; $('#dupDel').disabled = !n; };
  $('#dupList').onclick = e => {
    if (e.target.closest('#dupMore')) { dup.shown += 100; return draw(); }
    const f = e.target.closest('[data-i]'); if (!f || !dup) return;
    const h = dup.cells[+f.dataset.i], on = !dup.sel.has(h);
    if (on) dup.sel.add(h); else dup.sel.delete(h);
    for (const c of $$('#dupList [data-i]')) if (dup.cells[+c.dataset.i] === h) { c.classList.toggle('sel', on); c.firstElementChild.setAttribute('aria-pressed', on); } // a keeper can show twice
    drawFoot();
  };
  $('#dupStop').onclick = () => { if (dup) dup.stop = true; };
  $('#dupDlg').addEventListener('close', () => { dup = null; });
  $('#dupDel').onclick = async () => { // the gallery's own Delete: same question, Recycle Bin for saved pictures
    const d = dup, gone = d && await deletePictures(chosen()); if (!gone || dup !== d) return;
    const g = new Set(gone), left = list => list.map(x => x.filter(h => !g.has(h.file))).filter(x => x.length > 1);
    d.exact = left(d.exact); d.near = left(d.near); for (const h of [...d.sel]) if (g.has(h.file)) d.sel.delete(h);
    draw(); renderGallery();
  };
  $('#gDupes').onclick = () => { $('#gDupes').closest('[popover]')?.hidePopover(); findDupes(); };

  // ---------- LoRA dataset (picindex.mjs makes it; batch 6's Train tab reuses POST /studio/pics/dataset) ----------
  let dsFiles = [], dsParent = '', dsTyped = false, dsTimer = 0;
  const safe = s => s.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/[. ]+$/, '').trim();
  let dsNext = null, dsThen = null; // what to do with the finished folder (onepic.js goes on to the Train tab): of the window that is open, and of the export that runs
  let dsWas = null; // the user's own “Leave out these tags” while another window's stand there
  let dsLooks = null; // or: those tags are the character's looks, and the LoRA lists them with its trigger word (onepic.js)
  async function openDataset(hs, { drop, looks = false, then = null } = {}) { // drop: tags for “Leave out these tags”
    const stills = hs.filter(h => !isVid(h));
    if (!stills.length) return toast('Select pictures first: clips can’t go into a dataset', 'bad');
    dsFiles = stills.map(h => ({ file: h.file, time: h.time }));
    const s = D.settings, base = String(s.saveFolder || '').replace(/\\[^\\]*\[.*$/, '').replace(/\\$/, ''); // the save folder up to its first [token]
    // next to the save folder, not inside it: the save folder's scan would take the copies in as gallery pictures
    dsParent = s.datasetFolder ? s.datasetFolder.replace(/\\[^\\]+$/, '') : base ? (base.includes('\\') ? base.replace(/\\[^\\]+$/, '') : base) + '\\LoRA datasets' : '';
    dsNext = then; dsLooks = looks ? splitParts(drop) : null; if (drop !== undefined) { dsWas ??= $('#dsDrop').value; $('#dsDrop').value = drop; } else if (dsWas !== null) { $('#dsDrop').value = dsWas; dsWas = null; }
    dsTyped = false; $('#dsTrigger').value = ''; $('#dsFolder').value = dsParent ? dsParent + '\\dataset' : '';
    const can = (forgeUp && lists.taggers?.length > 0) || stills.every(h => picTags.has(h.file));
    $('#dsTagger').checked = can; $('#dsTagger').disabled = !can; $('#dsInstall').hidden = can || !forgeUp || lists.taggers?.length > 0;
    $('#dsTitle').textContent = `LoRA dataset: ${plural(stills.length, 'picture')}`; noteTagger();
    let r = { busy: false }; try { r = await api('/studio/pics/dataset'); } catch {}
    $('#dsDlg').showModal();
    if (r.busy) running(r); else idle();
  }
  const noteTagger = () => { $('#dsNoTagger').hidden = $('#dsTagger').checked; };
  $('#dsTagger').onchange = noteTagger;
  $('#dsFolder').oninput = () => { dsTyped = true; };
  $('#dsTrigger').oninput = () => { if (!dsTyped && dsParent) $('#dsFolder').value = dsParent + '\\' + (safe($('#dsTrigger').value) || 'dataset'); };
  function idle() { clearTimeout(dsTimer); $('#dsRun').hidden = true; $('#dsGo').disabled = false; $('#dsCancel').textContent = 'Cancel'; }
  function running(r) {
    $('#dsRun').hidden = false; $('#dsGo').disabled = true; $('#dsCancel').textContent = 'Stop';
    $('#dsBar').max = r.total || 1; $('#dsBar').value = r.done; $('#dsCount').textContent = `${r.done} of ${r.total}`;
    clearTimeout(dsTimer);
    if (r.busy) { dsTimer = setTimeout(async () => { let n; try { n = await api('/studio/pics/dataset'); } catch { n = r; } running(n); }, 700); return; }
    const then = dsThen; dsThen = null; idle(); if (then || !dsNext) $('#dsDlg').close(); // else: that was another dataset, and this window's pictures still wait for Start
    if (then && !r.error && !r.stopped) then(r);
    if (r.error) toast(`The dataset stopped: ${r.error}. What was copied (${plural(r.images, 'picture')}) stays in ${r.folder}`, 'bad');
    else toast(`${r.stopped ? 'Stopped' : 'Dataset ready'}: ${plural(r.images, 'picture')} in ${r.folder}` + (r.skipped ? ` (${r.skipped} skipped: clips, or pictures no longer there)` : ''));
  }
  $('#dsGo').onclick = async () => {
    const folder = $('#dsFolder').value.trim(); if (!folder) return toast('Type a folder first', 'bad');
    const drop = splitParts($('#dsDrop').value), body = { files: dsFiles, folder, trigger: $('#dsTrigger').value.trim(), tagger: $('#dsTagger').checked,
      drop, max: Math.min(100, Math.max(5, Math.round(+$('#dsMax').value) || 40)), looks: dsLooks ? looksIn(drop, dsLooks) : [] };
    if (body.tagger && !store.get('taggerUsed') && dsFiles.some(x => !picTags.has(x.file))) toast(FIRST);
    let r; try { r = await api('/studio/pics/dataset', { method: 'POST', body }); } catch (e) { return toast(e.message, 'bad'); }
    if (!incog) D.settings.datasetFolder = r.folder; // the server keeps it (not while incognito)
    const next = dsNext; dsThen = next && (x => next(x, body.trigger));
    running(r);
  };
  $('#dsCancel').onclick = async () => {
    if ($('#dsCancel').textContent !== 'Stop') return $('#dsDlg').close();
    try { await api('/studio/pics/dataset', { method: 'POST', body: { op: 'stop' } }); } catch (e) { toast(e.message, 'bad'); }
  };
  $('#dsDlg').addEventListener('close', () => { if ($('#dsCancel').textContent === 'Stop') toast('The dataset goes on being made: open LoRA dataset… again to see it'); });
  $('#selDataset').onclick = () => openDataset(selected());

  (window.COMMANDS ||= []).push(
    { name: 'Find similar pictures', hint: 'The open picture, else the one in Create', keys: 'similar alike look-alikes like this', run: () => {
      const lb = $('#lightbox').open && lbItems[lbIndex], h = lb || shown;
      if (!h || h.kind === 'video') return toast('Open a picture first (in the gallery or Create), then run Find similar again');
      if (!lb) openLb(h); $('#lbSimilar').click(); } },
    { name: 'Find duplicates', hint: 'Gallery', keys: 'duplicates copies look-alikes same picture twice', run: () => { show('gallery'); findDupes(); } },
    { name: 'LoRA dataset', hint: 'Gallery › Select', keys: 'training captions export kohya onetrainer', run: () => {
      show('gallery'); const hs = gSelMode ? selected() : [];
      if (hs.length) openDataset(hs); else { if (!gSelMode) setSelMode(true); toast('Select the pictures, then press LoRA dataset…'); } } },
  );
  window.Pics = { pull, settings: () => { drawCard(); pull(true, true); }, findDupes, openDataset };
}
