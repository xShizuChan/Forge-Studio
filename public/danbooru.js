// Forge Studio: Danbooru browser. Search Danbooru's pictures by tag (through server.mjs → danbooru.mjs, which also streams the
// pictures), open one big with its tags, and send the tags, the picture, or both to Text → Image, Image → Image, Inpaint or
// Video. SFW shows general and sensitive pictures; NSFW shows all, blurred until clicked (the same blur setting as CivitAI).
// A module loaded after app.js; uses its helpers ($, $$, api, esc, icon, store, toast, show, setMode, writeForm, persist).

// Danbooru tags as a prompt: spaces for underscores (short tags like ^_^ stay), brackets escaped.
import { appendTags } from './zoom.js';

export const tagsToText = tags => tags.map(t => (t.length <= 3 || !/[a-z]/i.test(t) ? t : t.replace(/_/g, ' ')).replace(/[()]/g, '\\$&')).join(', ');
export const niceTags = tags => tags.map(t => t.replace(/_/g, ' ')).join(', '); // for titles: no prompt escaping
export const RATING = { g: 'General', s: 'Sensitive', q: 'Questionable', e: 'Explicit' };
export const isMature = p => p.rating === 'q' || p.rating === 'e';
export const proxied = u => '/studio/danbooru/image?u=' + encodeURIComponent(u);

if (globalThis.document) setup();

function setup() {
  let f = { query: '', sort: '', nsfw: false };
  try { f = { ...f, ...JSON.parse(store.get('danbooru') || '{}') }; } catch {}
  let items = [], page = 1, more = false, loading = false, seq = 0, started = false, open = null;
  // The loaded pictures, the page and the open one are kept for this browser tab (sessionStorage), so a reload comes back to the same place.
  const SNAP = 'dbSnap', key = () => JSON.stringify([f.query, f.sort, f.nsfw]);
  const snap = () => { try { sessionStorage.setItem(SNAP, JSON.stringify({ key: key(), items, page, more, open: open?.id ?? null })); } catch {} };
  const revealed = new Set();
  const blurOn = () => D.settings.civitaiBlur !== false; // Settings: the same switch as CivitAI's mature previews
  const hidden = p => isMature(p) && blurOn() && !revealed.has(p.id);
  const GROUPS = [['character', 'Character'], ['copyright', 'From'], ['general', 'Tags'], ['artist', 'Artist'], ['meta', 'Meta']];
  const DEFAULT_ON = new Set(['character', 'copyright', 'general']); // what goes to the prompt unless deselected

  // ---------- filters ----------
  const fill = () => {
    $('#dbQuery').value = f.query; $('#dbSort').value = f.sort;
    $$('#dbNsfw button').forEach(b => b.classList.toggle('on', (b.dataset.v === 'nsfw') === f.nsfw));
    $('#dbBlurRow').hidden = !f.nsfw; $('#dbBlur').checked = blurOn();
  };
  const changed = () => { store.set('danbooru', JSON.stringify(f)); load(true); };
  let typing; $('#dbQuery').oninput = e => { clearTimeout(typing); suggest(e.target); typing = setTimeout(() => { f.query = e.target.value.trim(); changed(); }, 600); };
  $('#dbQuery').onkeydown = e => { if (e.key === 'Enter') { clearTimeout(typing); $('#dbTagPop').hidePopover?.(); f.query = e.target.value.trim(); changed(); } };
  $('#dbSort').onchange = e => { f.sort = e.target.value; changed(); };
  $('#dbNsfw').onclick = e => { const b = e.target.closest('button'); if (!b) return; f.nsfw = b.dataset.v === 'nsfw'; fill(); changed(); };
  $('#dbBlur').onchange = async e => {
    D.settings.civitaiBlur = e.target.checked; if (e.target.checked) revealed.clear(); fill(); if (items.length) draw(); if ($('#dbDlg').open) drawPost();
    try { await persist('settings'); } catch (err) { toast('Could not save that: ' + err.message, 'bad'); }
  };
  // tag suggestions under the search box (Danbooru's autocomplete), for the word being typed
  let sugSeq = 0;
  async function suggest(box) {
    const words = box.value.split(/\s+/), word = words.at(-1), my = ++sugSeq, pop = $('#dbTagPop');
    if (!word || word.length < 2 || word.includes(':')) return pop.hidePopover?.();
    let list = []; try { list = await api('/studio/danbooru/tags?q=' + encodeURIComponent(word)); } catch { return; }
    if (my !== sugSeq || document.activeElement !== box) return;
    if (!list.length) return pop.hidePopover?.();
    pop.innerHTML = list.map(t => `<button type="button" data-t="${esc(t.t)}"><span class="tname">${esc(t.t)}</span><span class="hint">${t.n >= 1e3 ? Math.round(t.n / 1e3) + 'k' : t.n}</span></button>`).join('');
    if (!pop.matches(':popover-open')) pop.showPopover(); placePop(pop, box);
  }
  $('#dbTagPop').addEventListener('mousedown', e => e.preventDefault());
  $('#dbTagPop').onclick = e => {
    const b = e.target.closest('[data-t]'); if (!b) return;
    const box = $('#dbQuery'), words = box.value.split(/\s+/); words[words.length - 1] = b.dataset.t; box.value = words.join(' ') + ' ';
    $('#dbTagPop').hidePopover(); clearTimeout(typing); f.query = box.value.trim(); changed(); box.focus();
  };
  $('#dbQuery').addEventListener('blur', () => setTimeout(() => $('#dbTagPop').hidePopover?.(), 150));

  // ---------- the grid ----------
  async function load(reset) {
    if (loading && !reset) return;
    const my = ++seq; loading = true;
    if (reset) { items = []; page = 1; $('#dbGrid').innerHTML = skeleton(); } else page++;
    $('#dbMore').hidden = true; $('#dbStatus').textContent = reset ? '' : 'Loading…';
    try {
      const r = await api('/studio/danbooru/posts?' + new URLSearchParams({ tags: f.query, sort: f.sort, nsfw: f.nsfw ? '1' : '0', page }));
      if (my !== seq) return;
      const seen = new Set(items.map(p => p.id)); items.push(...r.items.filter(p => !seen.has(p.id))); more = r.more;
      draw(); snap();
      $('#dbStatus').textContent = r.dropped ? 'Without an account Danbooru searches two tags at once: only the first two were used.' : r.filtered && !r.items.length && r.more ? 'This page had only mature pictures. Load more for the next.' : '';
    } catch (e) {
      if (my !== seq) return;
      if (reset) $('#dbGrid').innerHTML = `<div class="empty">${icon('search')}<b>Danbooru didn't answer</b><span>${esc(e.message)}</span></div>`;
      $('#dbStatus').textContent = reset ? '' : 'Could not load more: ' + e.message;
    } finally { if (my === seq) { loading = false; $('#dbMore').hidden = !more || !items.length; } }
  }
  const skeleton = () => Array(12).fill('<div class="cvcard skel"><div class="cvthumb"></div><div class="cvbody"><i></i><i></i></div></div>').join('');
  const sendBtn = (i, cls = 'mini') => `<button class="${cls}" data-send-db="${i}" title="Send the tags, the picture, or both to Create">Send ${icon('down')}</button>`;
  function draw() {
    if (!items.length) { $('#dbGrid').innerHTML = `<div class="empty">${icon('search')}<b>Nothing found</b><span>Try other tags. Danbooru writes them with underscores: long_hair, blue_eyes.</span></div>`; return; }
    $('#dbGrid').innerHTML = items.map((p, i) => `<article class="cvcard dbcard" data-i="${i}">` +
      `<button class="cvthumb" data-open="${i}" aria-label="Post ${p.id}"><img class="${hidden(p) ? 'blur' : ''}" loading="lazy" src="${esc(proxied(p.preview))}" alt="">${hidden(p) ? '<span class="cvmature">Mature · click to show</span>' : ''}` +
      `<span class="cvbadges"><span class="tag">${esc(RATING[p.rating] || p.rating)}</span>${p.video ? '<span class="tag">Video</span>' : ''}</span></button>` +
      `<div class="cvbody"><b title="${esc(niceTags(p.tags.character.concat(p.tags.copyright)))}">${esc(niceTags(p.tags.character.slice(0, 2)) || niceTags(p.tags.copyright.slice(0, 1)) || 'Post ' + p.id)}</b>` +
      `<span class="row between"><span class="hint">${p.w} × ${p.h} · ${icon('heart')}${p.fav || 0}</span>${sendBtn(i)}</span></div></article>`).join('');
  }
  $('#dbGrid').addEventListener('error', e => { if (e.target.tagName === 'IMG') e.target.replaceWith(Object.assign(document.createElement('span'), { className: 'cvnone', textContent: 'No preview' })); }, true);
  $('#dbGrid').onclick = e => {
    const s = e.target.closest('[data-send-db]'); if (s) return sendMenu(items[+s.dataset.sendDb], s);
    const b = e.target.closest('[data-open]'); if (!b) return;
    const p = items[+b.dataset.open];
    if (hidden(p)) { revealed.add(p.id); return draw(); }
    openPost(p);
  };
  $('#dbMore').onclick = () => load(false);
  new IntersectionObserver(es => { if (es[0].isIntersecting && more && !loading && items.length && $('#danbooru').classList.contains('on')) load(false); }, { rootMargin: '400px' }).observe($('#dbMore'));

  // ---------- one post: the picture big, its tags as chips you can deselect before sending ----------
  let picked = new Set();
  function openPost(p) {
    open = p; picked = new Set(); // all off: you pick what goes to the prompt
    $('#dbdName').textContent = niceTags(p.tags.character.slice(0, 3)) || `Post ${p.id}`;
    $('#dbdBy').textContent = [p.tags.copyright.length && niceTags(p.tags.copyright.slice(0, 2)), p.tags.artist.length && 'by ' + niceTags(p.tags.artist), `${p.w} × ${p.h}`, RATING[p.rating]].filter(Boolean).join(' · ');
    $('#dbdLink').href = `https://danbooru.donmai.us/posts/${p.id}`;
    drawPost(); $('#dbDlg').showModal(); $('#dbdBody').scrollTop = 0; snap();
  }
  $('#dbDlg').addEventListener('close', () => { open = null; snap(); });
  function drawPost() {
    const p = open, body = $('#dbdBody');
    body.innerHTML = `<div class="cvstage dbstage">${p.video ? `<video class="${hidden(p) ? 'blur' : ''}" controls loop muted playsinline src="${esc(proxied(p.sample))}"></video>` : `<img class="${hidden(p) ? 'blur' : ''}" src="${esc(proxied(p.sample))}" alt="">`}${hidden(p) ? '<span class="cvmature">Mature · click to show</span>' : ''}<button class="lbnav prev" data-step="-1" aria-label="Previous picture" title="Previous picture (←)">${icon('left')}</button><button class="lbnav next" data-step="1" aria-label="Next picture" title="Next picture (→)">${icon('right')}</button></div>` +
      `<div class="row dbactions">${sendBtn(items.indexOf(p), 'primary sm')}<button class="ghost sm" id="dbdSendTags" title="Adds the selected tags to the end of your prompt (Text → Image)">${icon('right')}Send selected tags to prompt</button><span class="hint">${picked.size} tags selected</span></div>` +
      GROUPS.filter(([g]) => p.tags[g].length).map(([g, name]) => `<div class="fieldhead"><span>${name}</span><button class="mini" data-all="${g}">All</button><button class="mini" data-none="${g}">None</button></div>` +
        `<div class="chips dbtags">${p.tags[g].map(t => `<button class="chip${picked.has(t) ? ' on' : ''}" data-tag="${esc(t)}" aria-pressed="${picked.has(t)}">${esc(t.replace(/_/g, ' '))}</button>`).join('')}</div>`).join('') +
      (p.source ? `<p class="hint dbsource">Source: ${/^https?:/.test(p.source) ? `<a href="${esc(p.source)}" target="_blank" rel="noopener noreferrer nofollow">${esc(p.source.replace(/^https?:\/\//, '').slice(0, 60))}</a>` : esc(p.source.slice(0, 60))}</p>` : '');
    window.Zoom?.attach(body.querySelector('.dbstage'));
  }
  $('#dbdBody').addEventListener('click', e => {
    const t = e.target, p = open;
    if (t.closest('.dbstage') && hidden(p) && !t.closest('button')) { revealed.add(p.id); return drawPost(); }
    const step = t.closest('[data-step]'); if (step) { const i = items.indexOf(p) + +step.dataset.step; if (items[i]) openPost(items[i]); return; }
    const tag = t.closest('[data-tag]'); if (tag) { picked.has(tag.dataset.tag) ? picked.delete(tag.dataset.tag) : picked.add(tag.dataset.tag); return drawPost(); }
    const all = t.closest('[data-all]'), none = t.closest('[data-none]');
    if (all || none) { for (const x of p.tags[(all || none).dataset[all ? 'all' : 'none']]) all ? picked.add(x) : picked.delete(x); return drawPost(); }
    if (t.closest('#dbdSendTags')) return sendTo(p, 'tags', true);
    const s = t.closest('[data-send-db]'); if (s) sendMenu(p, s);
  });
  const tagsPicked = () => open ? GROUPS.flatMap(([g]) => open.tags[g]).filter(t => picked.has(t)) : [];
  // tags for a post: the selected ones when it is the open post, else the default groups
  const tagsOf = p => p === open ? tagsPicked() : GROUPS.filter(([g]) => DEFAULT_ON.has(g)).flatMap(([g]) => p.tags[g]);

  // ---------- what a tag means: hover (or keyboard focus) on a tag chip in an open post, after a short wait ----------
  // Answers stay in this page's memory (Studio keeps nothing); an error or "slow down" shows nothing. ponytail: no long-press for touch
  const wikis = new Map(), pop = $('#dbWikiPop');
  async function wiki(tag) { // → { none } or { text, other, example }, or null when Danbooru did not answer
    if (wikis.has(tag)) return wikis.get(tag);
    try { const r = await api('/studio/danbooru/wiki?tag=' + encodeURIComponent(tag)); wikis.set(tag, r); return r; } catch { return null; }
  }
  let wt = 0, wel = null;
  const hideWiki = () => { clearTimeout(wt); wel = null; try { pop.hidePopover(); } catch {} };
  function seeWiki(el) {
    if (!el) return hideWiki();
    if (el === wel) return;
    hideWiki(); wel = el;
    wt = setTimeout(async () => {
      const tag = el.dataset.tag, r = await wiki(tag);
      if (wel !== el || !r || !el.isConnected) return;
      pop.innerHTML = `<b>${esc(tag.replace(/_/g, ' '))}</b>` + (r.none ? '<p class="hint">Danbooru has no explanation for this tag.</p>' : `<p>${esc(r.text)}</p>${r.example ? `<img alt="" src="${esc(proxied(r.example))}">` : ''}`);
      pop.showPopover(); placePop(pop, el);
    }, 450);
  }
  const body = $('#dbdBody');
  body.addEventListener('pointerover', e => { if (e.pointerType !== 'touch') seeWiki(e.target.closest('[data-tag]')); });
  body.addEventListener('pointerout', e => { if (!e.relatedTarget?.closest?.('[data-tag]')) hideWiki(); });
  body.addEventListener('focusin', e => seeWiki(e.target.closest?.('[data-tag]')));
  body.addEventListener('focusout', hideWiki); body.addEventListener('scroll', hideWiki);
  addEventListener('keydown', e => { if (e.key === 'Escape') hideWiki(); }, true);
  $('#dbDlg').addEventListener('close', hideWiki);

  // ---------- Send to…: one menu for the cards and the open post ----------
  function sendMenu(p, btn) {
    const m = $('#dbSendPop'); m.pic = p; ($('#dbDlg').open ? $('#dbDlg') : document.body).append(m); // inside the open drawer, else it can't be clicked
    m.innerHTML = `<h3>Send to Create</h3>` +
      `<button data-go="tags"><b>Tags → prompt</b><span class="hint">Text → Image: the tags become the prompt</span></button>` +
      ['img2img', 'inpaint', 'video'].map(mode => `<button data-go="${mode}" data-with="1"><b>${MODES[mode]}: picture + tags</b><span class="hint">The picture as the start image, the tags as the prompt</span></button>` +
        `<button data-go="${mode}"><b>${MODES[mode]}: picture only</b><span class="hint">Your prompt stays as it is</span></button>`).join('');
    m.showPopover(); placePop(m, btn);
  }
  $('#dbSendPop').onclick = e => {
    const b = e.target.closest('[data-go]'); if (!b) return;
    $('#dbSendPop').hidePopover(); sendTo($('#dbSendPop').pic, b.dataset.go, b.dataset.go === 'tags' || !!b.dataset.with);
  };
  async function sendTo(p, mode, withTags) { // mode 'tags' (prompt only, Text → Image), or img2img / inpaint / video with the picture
    const tags = tagsOf(p);
    if (withTags && !tags.length) return toast('Select some tags first', 'bad');
    if ($('#dbDlg').open) $('#dbDlg').close();
    let added = 0, from;
    if (withTags) { const was = readForm().prompt, r = appendTags(was, tagsToText(tags).split(', ')); added = r.added; from = (b => b ? b.length + 2 : 0)(was.replace(/[\s,]+$/, '')); window.Undo?.mark('Tags from a Danbooru post'); writeForm({ prompt: r.text }); } // added to your prompt, not instead of it
    show('create');
    if (mode === 'tags') { setMode('txt2img'); return added ? landed('#prompt', `${added} tags added to the prompt`, { from }) : toast('Those tags are already in the prompt'); }
    if (p.video) return toast('That post is a video: only its tags can be sent', 'bad');
    setMode(mode); if (mode === 'video') window.Video.wantImage();
    await window.Inpaint.setImage(proxied(p.file || p.sample));
    $('#initCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
    landed('#initCard', `Start image set: ${MODES[mode]}${withTags ? `, ${added} tags added to the prompt` : ''}`);
  }
  addEventListener('keydown', e => { if ($('#dbDlg').open && open && /^Arrow(Left|Right)$/.test(e.key) && !e.target.closest?.('input, select, textarea')) { const i = items.indexOf(open) + (e.key === 'ArrowLeft' ? -1 : 1); if (items[i]) openPost(items[i]); } });

  fill();
  window.Danbooru = { wiki, shown() {
    fill(); if (started) return; started = true;
    let s = null; try { s = JSON.parse(sessionStorage.getItem(SNAP)); } catch {}
    if (s?.key === key() && Array.isArray(s.items) && s.items.length) { // back where you were
      items = s.items; page = s.page; more = !!s.more; draw(); $('#dbMore').hidden = !more;
      const p = s.open && items.find(x => x.id === s.open); if (p) openPost(p);
    } else load(true);
  } };
}
