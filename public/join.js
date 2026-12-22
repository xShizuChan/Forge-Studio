// Forge Studio: Join clips. Two or more gallery clips become one (server.mjs /studio/join), in the order set here, with a straight cut or a
// soft fade and a song under it if one is chosen. A clip made with Continue remembers the clip it continues (entry.after, app.js chainFrom),
// so an open clip offers "Join all parts". A module loaded after app.js (uses $, api, toast, store, D, isVid, stillUrl, selected, openLb…);
// the helpers at the top touch no DOM (test.mjs).

const FADE = 0.3; // seconds two clips overlap in a soft fade, as in server.mjs joinArgs
export const MOST = 20; // clips in one go, as the server allows
// The whole line of clips h belongs to: back to the first one, then forward while exactly one clip continues the last. [h]: no link.
export function chainOf(history, h) {
  const clips = history.filter(x => x.kind === 'video'), out = [h];
  for (let p; (p = out[0].after && clips.find(x => x.time === out[0].after)) && !out.includes(p);) out.unshift(p);
  for (let n; (n = clips.filter(x => x.after === out.at(-1).time)).length === 1 && !out.includes(n[0]);) out.push(n[0]);
  return out;
}
export const joinOrder = hs => hs.filter(h => h.kind === 'video').sort((a, b) => a.time < b.time ? -1 : a.time > b.time ? 1 : 0);
// About the result: { secs, fps, mixed: another size than the first, rates: different frame rates, linked: a clip continues the one before it,
// short: a clip under 1 second, so there is no fade }.
export function joinSum(clips, fade) {
  const link = clips.map((c, i) => i > 0 && !!c.after && c.after === clips[i - 1].time), len = clips.map((c, i) => (c.frames - (link[i] ? 1 : 0)) / c.fps), short = len.some(s => s < 1);
  return { secs: len.reduce((a, b) => a + b, 0) - (fade && !short ? FADE * (clips.length - 1) : 0), fps: Math.min(60, Math.max(...clips.map(c => c.fps))),
    mixed: clips.some(c => c.w !== clips[0].w || c.h !== clips[0].h), rates: clips.some(c => c.fps !== clips[0].fps), linked: link.some(Boolean), short };
}

if (globalThis.document) setup();

function setup() {
  let clips = [], song = null, going = false;
  const KINDS = ['mp3', 'wav', 'm4a', 'aac', 'flac', 'ogg'], secsOf = h => +((h.frames - 1) / h.fps).toFixed(2); // a clip's length as the gallery shows it
  const go = $('#joinGo'), fade = $('#joinFade');

  async function join(hs, { soft = false, tune = null } = {}) {
    if (going) return null;
    going = true; draw();
    try {
      let id;
      if (tune) { // sent right before the join: Studio keeps only the last few uploads. slice(): no type, the name's ending says what it is
        const r = await fetch(`/studio/comfy/upload?kind=audio&ext=${encodeURIComponent(tune.name.split('.').pop().toLowerCase())}`, { method: 'POST', body: tune.slice() }), j = await r.json().catch(() => ({}));
        if (!r.ok) throw Object.assign(new Error(j.error || `${r.status} ${r.statusText}`), { status: r.status, body: j });
        id = j.id;
      }
      const en = await api('/studio/join', { method: 'POST', body: { files: hs.map(h => ({ file: h.file, time: h.time })), fade: soft, priv: incog, ...(id && { song: id }) } });
      D.history.unshift(en); showResult(en);
      if (en.error) toast(en.error, 'bad'); else toast(`Joined ${hs.length} clips into one (${secsOf(en)} s). It is in the gallery.`, 'good');
      return en;
    } catch (e) {
      if (e.status === 404 && !e.body?.error) toast('Restart Studio once to finish this update, then try again (Settings → About)', 'bad'); // an older server has no such route
      else toast('Join clips: ' + e.message, 'bad');
      return null;
    } finally { going = false; draw(); }
  }

  // ---------- the dialog ----------
  function draw() {
    const n = clips.length, s = n ? joinSum(clips, fade.checked) : null;
    $('#joinList').innerHTML = clips.map((h, i) => `<li><img src="${esc(stillUrl(h))}" alt="" title="${esc(h.prompt)}"><span><b>Clip ${i + 1}</b> · ${[h.w && `${h.w} × ${h.h}`, `${secsOf(h)} s`, `${h.fps} fps`, h.sound && 'sound'].filter(Boolean).join(' · ')}</span>` +
      `<button class="mini" type="button" data-i="${i}" data-by="-1" aria-label="Move up" title="Move up"${i ? '' : ' disabled'}>↑</button><button class="mini" type="button" data-i="${i}" data-by="1" aria-label="Move down" title="Move down"${i < n - 1 ? '' : ' disabled'}>↓</button>` +
      `<button class="mini" type="button" data-i="${i}" data-by="0" aria-label="Take out" title="Take out">✕</button></li>`).join('');
    $('#joinNote').textContent = !s ? '' : [n > MOST && `${MOST} clips at most at a time: take some out.`, n > 1 && `About ${+(s.secs - 1 / s.fps).toFixed(1)} s in all.`,
      s.mixed && `Clips of another size are fitted into the first clip's ${clips[0].w} × ${clips[0].h} with black bars.`, s.rates && `All of them play at ${s.fps} frames per second.`,
      s.linked && 'Where a clip continues the one before, its repeated first frame is skipped.', fade.checked && s.short && 'A clip is shorter than 1 second, so there is no fade.'].filter(Boolean).join('\n');
    $('#joinSongName').textContent = song?.name || ''; $('#joinSongClear').hidden = !song;
    go.disabled = going || n < 2 || n > MOST; go.textContent = going ? 'Joining…' : `Join ${n} clips`;
    if ($('#lightbox').open) window.Join.lb(lbItems[lbIndex]);
  }
  function open(hs) { clips = joinOrder(hs); song = null; fade.checked = store.get('joinFade') === '1'; draw(); $('#joinDlg').showModal(); }
  $('#joinList').onclick = e => {
    const b = e.target.closest('[data-by]'); if (!b || going) return;
    const i = +b.dataset.i, by = +b.dataset.by, [h] = clips.splice(i, 1); if (by) clips.splice(i + by, 0, h);
    draw();
    const at = $$(`#joinList [data-i="${by ? i + by : Math.min(i, clips.length - 1)}"]`); (at.find(x => +x.dataset.by === by && !x.disabled) || at.find(x => !x.disabled) || $('#joinSongPick')).focus(); // the keyboard stays with the clip
  };
  fade.onchange = () => { store.set('joinFade', fade.checked ? '1' : '0'); draw(); };
  $('#joinSongPick').onclick = () => $('#joinSong').click();
  $('#joinSong').onchange = e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    if (!KINDS.includes(f.name.split('.').pop().toLowerCase())) return toast('Choose a sound file: MP3, WAV, M4A, AAC, FLAC or OGG', 'bad');
    song = f; draw();
  };
  $('#joinSongClear').onclick = () => { song = null; draw(); $('#joinSongPick').focus(); };
  go.onclick = async () => {
    if (!await join(clips, { soft: fade.checked, tune: song })) return; // failed: the dialog stays as it was
    $('#joinDlg').close(); if (gSelMode) { gSel.clear(); gAnchor = null; drawImages(); }
  };

  // ---------- the ways in: Select mode, an open clip, Ctrl+K ----------
  const picked = () => selected().filter(isVid);
  $('#selJoin').onclick = () => open(picked());
  function choose(h) { // Select mode with only the clips on show, h already selected
    if ($('#lightbox').open) $('#lightbox').close();
    gAlbum = ''; $('#gSearch').value = ''; gF = { ...window.GalFilter.BLANK }; gSimilar = null; setGFilter('video');
    show('gallery'); setSelMode(true); if (h) { gSel.add(h); gAnchor = h; markSel(); }
    toast(h ? 'Select the other clips, then press Join clips…' : 'Select two or more clips, then press Join clips…');
  }
  $('#lbJoin').onclick = () => choose(lbItems[lbIndex]);
  $('#lbJoinChain').onclick = async () => { // always a straight cut: each part goes on exactly where the one before ends
    const en = await join(chainOf(D.history, lbItems[lbIndex])); if (en && $('#lightbox').open) openLb(en);
  };
  window.Join = {
    lb(h) { // app.js drawLb: the buttons under Export, for a clip
      const n = isVid(h) ? chainOf(D.history, h).length : 0, b = $('#lbJoinChain');
      b.hidden = n < 2; b.disabled = going; b.textContent = going ? 'Joining…' : `Join all ${n} parts`;
    },
  };
  (window.COMMANDS ||= []).push({ name: 'Join clips', hint: 'Two or more clips into one, with a song if you like', keys: 'join clips combine merge video song music continue parts',
    run: () => D.history.filter(isVid).length < 2 ? toast('Make at least two clips first') : gSelMode && picked().length > 1 && $('#gallery').classList.contains('on') ? open(picked()) : choose($('#lightbox').open && isVid(lbItems[lbIndex]) ? lbItems[lbIndex] : null) });
}
