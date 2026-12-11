// Forge Studio: the Learn tab. Lessons are plain text files in public/learn/ (server.mjs lists them): a title line, short steps,
// and "Try it" buttons that put a lesson's settings into Create so you can do it right away. Drop an MP3 with the name a lesson's
// audio: line gives next to it and a player appears. A video: line shows a video player: the MP4 next to the lesson if there is
// one, else the one published with Studio's releases on github.com (VIDEO_BASE), fetched only when you press play.
// Done lessons are checked off per browser (store 'learnDone').
// A module loaded after app.js; uses its helpers ($, esc, api, store, toast, show, setMode, writeForm).

export const VIDEO_BASE = 'https://github.com/xShizuChan/Forge-Studio/releases/download/learn-videos/';
// The lesson format → blocks. Lines: "# Title", "~ 3 min", "## Step", "- bullet", "audio: file.mp3", "video: file.mp4", "image: file.png",
// "[try: Label | {"steps":25}]" (a form patch; "view" and "mode" keys open a tab or a mode), "[go: Label | view]"; else paragraphs.
// **bold** inside text.
export function parseLesson(text) {
  const out = { title: '', minutes: '', audio: '', video: '', blocks: [] };
  let para = [];
  const flush = () => { if (para.length) out.blocks.push({ t: 'p', text: para.join(' ') }); para = []; };
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) { flush(); continue; }
    let m;
    if ((m = /^# (.+)/.exec(line)) && !out.title) { out.title = m[1]; continue; }
    if ((m = /^~\s*(.+)/.exec(line))) { out.minutes = m[1]; continue; }
    if ((m = /^audio:\s*(\S+)/.exec(line))) { out.audio = m[1]; continue; }
    if ((m = /^video:\s*(\S+)/.exec(line))) { out.video = m[1]; continue; }
    if ((m = /^## (.+)/.exec(line))) { flush(); out.blocks.push({ t: 'h', text: m[1] }); continue; }
    if ((m = /^image:\s*(\S+)(?:\s+(.*))?/.exec(line))) { flush(); out.blocks.push({ t: 'img', src: m[1], alt: m[2] || '' }); continue; }
    if ((m = /^- (.+)/.exec(line))) { flush(); const last = out.blocks.at(-1); if (last?.t === 'ul') last.items.push(m[1]); else out.blocks.push({ t: 'ul', items: [m[1]] }); continue; }
    if ((m = /^\[try:\s*([^|\]]+)\|\s*(\{.*\})\s*\]$/.exec(line))) { let patch = null; try { patch = JSON.parse(m[2]); } catch {} if (patch) { flush(); out.blocks.push({ t: 'try', label: m[1].trim(), patch }); continue; } } // a broken one shows as text, so the writer sees it
    if ((m = /^\[go:\s*([^|\]]+)\|\s*(\w+)\s*\]$/.exec(line))) { flush(); out.blocks.push({ t: 'go', label: m[1].trim(), view: m[2] }); continue; }
    para.push(line);
  }
  flush();
  return out;
}
// **bold** → <b>, the rest escaped
export const rich = (s, escape = x => x) => escape(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');

if (globalThis.document) setup();

function setup() {
  let list = [], cur = null, done = new Set();
  try { done = new Set(JSON.parse(store.get('learnDone') || '[]')); } catch {}
  const saveDone = () => store.set('learnDone', JSON.stringify([...done]));
  const cache = new Map();

  function drawList() {
    $('#learnList').innerHTML = list.map((l, i) => `<button class="learnitem${l.file === cur ? ' on' : ''}${done.has(l.file) ? ' done' : ''}" data-file="${esc(l.file)}"><span class="num">${i + 1}</span><span><b>${esc(l.title)}</b>${l.minutes ? `<span class="hint">${esc(l.minutes)}</span>` : ''}</span>${done.has(l.file) ? '<span class="tick" title="Done">✓</span>' : ''}</button>`).join('')
      || '<div class="empty"><b>No lessons found</b><span>Lessons are text files in Studio\'s public\\learn folder.</span></div>';
    $('#learnCount').textContent = list.length ? `${done.size} of ${list.length} done` : '';
    $('#learnBar').hidden = !list.length; $('#learnBar').style.setProperty('--p', list.length ? done.size / list.length : 0);
  }
  async function open(file) {
    cur = file; drawList(); store.set('learnLast', file);
    const box = $('#learnBody'); box.innerHTML = '<p class="hint">Loading…</p>';
    let text = cache.get(file);
    if (!text) { try { text = await (await fetch('learn/' + encodeURIComponent(file))).text(); cache.set(file, text); } catch { box.innerHTML = '<p class="note">That lesson could not be read.</p>'; return; } }
    if (cur !== file) return;
    const L = parseLesson(text), i = list.findIndex(l => l.file === file);
    const body = L.blocks.map(b => b.t === 'h' ? `<h3>${rich(b.text, esc)}</h3>` : b.t === 'p' ? `<p>${rich(b.text, esc)}</p>` : b.t === 'ul' ? `<ul>${b.items.map(x => `<li>${rich(x, esc)}</li>`).join('')}</ul>`
      : b.t === 'img' ? `<img class="learnimg" src="learn/${esc(b.src)}" alt="${esc(b.alt)}" loading="lazy">`
      : b.t === 'try' ? `<button class="primary sm" data-try='${esc(JSON.stringify(b.patch))}'>${esc(b.label)}</button>`
      : `<button class="ghost sm" data-go="${esc(b.view)}">${esc(b.label)}</button>`).join('');
    box.innerHTML = `<div class="learnhead"><span class="hint">Lesson ${i + 1} of ${list.length}${L.minutes ? ` · ${esc(L.minutes)}` : ''}</span><h2>${esc(L.title || list[i]?.title || file)}</h2>` +
      (L.video ? `<video controls preload="none" playsinline class="learnvideo" hidden><track kind="captions" srclang="en" label="English" src="learn/${esc(L.video.replace(/\.\w+$/, '.vtt'))}"></video><button class="mini learncc" hidden aria-pressed="false" title="Show the narration as text on the video">Captions</button>` : '') +
      (L.audio ? `<audio controls preload="none" src="learn/${esc(L.audio)}" class="learnaudio" hidden></audio><button class="mini learnlisten" hidden title="Hides the video and plays just the narration">Listen only</button>` : '') + `</div><div class="learntext">${body}</div>` +
      `<div class="row between learnfoot"><button class="ghost sm" data-step="-1"${i <= 0 ? ' disabled' : ''}>← Previous</button>` +
      `<label class="learndone"><input type="checkbox" id="learnDoneBox"${done.has(file) ? ' checked' : ''}> Done with this one</label>` +
      `<button class="ghost sm" data-step="1"${i >= list.length - 1 ? ' disabled' : ''}>Next →</button></div>`;
    box.scrollTop = 0;
    const au = box.querySelector('audio'), vd = box.querySelector('video'), listen = box.querySelector('.learnlisten'), cc = box.querySelector('.learncc'); let auOk = false;
    // captions: the .vtt next to the lesson (made from the narration); the choice is remembered (store 'learnCC'); the button shows only when the file is there
    const ccOn = () => { const on = store.get('learnCC') === '1', tr = vd?.textTracks[0]; if (tr) tr.mode = on ? 'showing' : 'hidden'; cc?.setAttribute('aria-pressed', on); cc?.classList.toggle('on', on); };
    if (cc) { vd.querySelector('track').onerror = () => { cc.hidden = true; }; cc.onclick = () => { store.set('learnCC', store.get('learnCC') === '1' ? '0' : '1'); ccOn(); }; ccOn(); }
    // the audio player shows only when the MP3 is really there, and not while the video (which carries the narration) is on show: then "Listen only" brings it up instead
    const sync = () => { const v = vd && !vd.hidden; if (au) au.hidden = !auOk || v; if (listen) listen.hidden = !auOk || !v; if (cc) cc.hidden = !v || vd.querySelector('track').readyState === 3; };
    if (au) fetch(au.getAttribute('src'), { method: 'HEAD' }).then(r => { auOk = r.ok; sync(); }).catch(() => {});
    if (listen) listen.onclick = () => { vd.pause(); vd.hidden = true; sync(); au.play(); };
    if (vd) { // the MP4 next to the lesson, else the released one (nothing is fetched until play)
      const local = 'learn/' + encodeURIComponent(L.video);
      fetch(local, { method: 'HEAD' }).then(r => { vd.src = r.ok ? local : VIDEO_BASE + encodeURIComponent(L.video); vd.hidden = false; sync(); }).catch(() => {});
      vd.onerror = () => { vd.hidden = true; vd.insertAdjacentHTML('afterend', '<p class="hint">The video could not be played. It comes from github.com when you press play, so it needs the internet.</p>'); sync(); };
    }
  }
  $('#learnList').onclick = e => { const b = e.target.closest('[data-file]'); if (b) open(b.dataset.file); };
  $('#learnBody').onclick = e => {
    const t = e.target.closest('[data-try], [data-go], [data-step]'); if (!t) return;
    if (t.dataset.step) { const i = list.findIndex(l => l.file === cur) + +t.dataset.step; if (list[i]) open(list[i].file); return; }
    if (t.dataset.go) return show(t.dataset.go);
    let patch; try { patch = JSON.parse(t.dataset.try); } catch { return; }
    const { view, mode: m, ...form } = patch;
    show(view || 'create'); if (m) setMode(m);
    if (Object.keys(form).length) { window.Undo?.mark('Settings from a lesson'); writeForm(form); toast(`Set: ${Object.entries(form).map(([k, v]) => `${k} ${v}`).join(', ')}`); }
  };
  $('#learnBody').onchange = e => { if (e.target.id !== 'learnDoneBox' || !cur) return; e.target.checked ? done.add(cur) : done.delete(cur); saveDone(); drawList(); };
  let started = false;
  window.Learn = { async shown() {
    if (started) return; started = true;
    try { list = await api('/studio/learn'); } catch (e) { $('#learnBody').innerHTML = `<p class="note">The lessons could not be listed: ${esc(e.message)}</p>`; return; }
    drawList();
    const last = store.get('learnLast'); open(list.find(l => l.file === last)?.file || list[0]?.file);
  } };
}
