// Forge Studio: sharing and the user's own watermark. Settings → Saving & privacy → Post to Discord and My watermark, the lightbox's
// Post to Discord dialog, and the Export… dialog (a folder, and the watermark box). The server does the work (server.mjs: the webhook,
// the posting, ffmpeg's overlay); this page keeps the webhook out of sight (it only learns "a webhook is saved") and draws the stamp once.
// A module loaded after app.js; uses its helpers ($, $$, api, toast, ask, dlgResult, persist, openSetting, stillUrl, imgUrl, isVid, D…).
import { markBox, stampSpec } from './mark.js';

function setup() {
  // ---------- Settings → Post to Discord ----------
  const discState = () => { $('#sDiscState').textContent = D.settings.discordSet ? 'A webhook is saved ✓' : 'No webhook saved.'; $('#sDiscClear').disabled = !D.settings.discordSet; };
  async function setHook(url) { // like the CivitAI key: the address goes to the server and is never shown again
    try { const r = await api('/studio/discord/webhook', { method: 'POST', body: { url } }); D.settings.discordSet = r.discordSet; $('#sDiscUrl').value = ''; discState(); toast(url ? 'Discord webhook saved ✓' : 'Discord webhook removed'); }
    catch (e) { toast(e.message, 'bad'); }
  }
  $('#sDiscSave').onclick = () => { const u = $('#sDiscUrl').value.trim(); if (!u) return toast('Paste your webhook address first'); setHook(u); };
  $('#sDiscClear').onclick = async () => { if (await ask('Remove the saved Discord webhook?', { danger: true, ok: 'Remove' })) setHook(''); };

  // ---------- the lightbox's Post to Discord ----------
  const promptHint = () => { $('#shPromptHint').textContent = $('#shPrompt').checked ? 'The prompt is written under the picture, and the file keeps its settings.' : 'The prompt and settings stored inside the file are taken out before it is sent.'; };
  $('#shPrompt').onchange = promptHint;
  $('#lbShare').onclick = async () => {
    const h = lbItems[lbIndex], set = !!D.settings.discordSet;
    $('#shSetup').hidden = set; $('#shMain').hidden = !set; $('#shGo').hidden = !set; $('#shSetupGo').hidden = set;
    if (set) {
      $('#shThumb').src = stillUrl(h); $('#shPrompt').checked = false; $('#shNote').value = ''; promptHint(); $('#shIncog').hidden = !h.incog;
      $('#shMarkRow').hidden = !markReady(); $('#shMark').checked = !!D.settings.watermark?.on?.export;
    }
    const v = await dlgResult($('#shareDlg'));
    if (v === 'settings') { $('#lightbox').close(); return openSetting('[data-sec="s-discord"]'); }
    if (v !== 'post') return;
    toast('Posting to Discord…');
    try {
      const r = await api('/studio/discord/send', { method: 'POST', body: { file: h.file, time: h.time, prompt: $('#shPrompt').checked, note: $('#shNote').value, ...(markReady() && { mark: $('#shMark').checked }) } });
      toast('Posted to Discord ✓'); if (r.unmarked) toast('Posted without the watermark (only PNG, JPEG and WebP pictures and clips can be marked)');
    } catch (e) { toast(e.message, 'bad'); }
  };

  // ---------- Export… (the gallery's Select): the folder, and the watermark box when one is saved ----------
  async function exportAsk(msg, folder) { // → { folder, mark? } or null
    const ready = markReady();
    $('#expMsg').textContent = msg; $('#expFolder').value = folder; $('#expMarkRow').hidden = $('#expMarkHint').hidden = !ready; $('#expMark').checked = !!D.settings.watermark?.on?.export;
    const answer = dlgResult($('#expDlg')); $('#expFolder').focus(); $('#expFolder').select();
    if (await answer !== 'copy') return null;
    return { folder: $('#expFolder').value.trim(), ...(ready && { mark: $('#expMark').checked }) };
  }

  // ---------- Settings → My watermark ----------
  // ws: the settings as edited here. The stamp itself (a transparent PNG) is drawn when Save watermark is pressed and kept by the server.
  // Size, margin, place and the switch only change where it goes, so they are saved at once; the rest (text, font, color, opacity, the
  // picture) is part of the stamp and waits for Save watermark.
  let ws = stampSpec(null), logo = null, stampImg = null, baseImg = null, baseOf = '', token = 0;
  const saved = () => !!D.settings.watermark?.sw;
  const loadImg = src => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('load')); i.src = src; });
  const markReady = () => !!(saved() && D.ffmpeg !== false);
  async function buildStamp() { // the stamp alone on a transparent canvas, opacity drawn in
    const o = ws.opacity / 100, mk = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
    if (ws.kind === 'text') {
      if (!ws.text.trim()) throw new Error('Type the text first');
      const wt = ws.bold ? 'bold ' : '', face = `"${ws.font.replace(/["\\]/g, '')}", "Segoe UI", sans-serif`, m = mk(1, 1).getContext('2d');
      m.font = `${wt}100px ${face}`; const t = m.measureText(ws.text), r = (t.actualBoundingBoxAscent + t.actualBoundingBoxDescent) / 100 || 1;
      let fs = 256 / (r + .2); m.font = `${wt}${fs}px ${face}`; // the stamp is about 256 px high; the page makes it smaller or bigger as needed
      let w = m.measureText(ws.text).width + .2 * fs; if (w > 4096) { fs *= 4096 / w; w = 4096; }
      const c = mk(Math.ceil(w), Math.ceil(r * fs + .2 * fs)), g = c.getContext('2d');
      g.font = `${wt}${fs}px ${face}`; g.globalAlpha = o; g.fillStyle = ws.color; g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = fs * .05;
      g.fillText(ws.text, .1 * fs, .1 * fs + t.actualBoundingBoxAscent / 100 * fs);
      return c;
    }
    if (!logo) throw new Error('Choose a PNG first');
    const k = Math.min(1, 1024 / Math.max(logo.naturalWidth, logo.naturalHeight)), w = Math.round(logo.naturalWidth * k), h = Math.round(logo.naturalHeight * k);
    if (w < 16 || h < 16) throw new Error('That picture is too small: 16 pixels at least on each side');
    const c = mk(w, h), g = c.getContext('2d'); g.globalAlpha = o; g.drawImage(logo, 0, 0, w, h);
    return c;
  }
  async function paint() { // the preview: the newest gallery picture (a plain color when there is none) with the stamp where it will go
    const tok = ++token, cv = $('#sMarkPrev'), pic = D.history.find(h => !isVid(h) && !h.incog), want = pic ? pic.file + pic.time : '';
    if (want !== baseOf) { baseOf = want; baseImg = null; if (pic) baseImg = await loadImg(stillUrl(pic)).catch(() => null); }
    if (tok !== token) return;
    const W = baseImg?.naturalWidth || 1200, H = baseImg?.naturalHeight || 750;
    cv.width = 480; cv.height = Math.min(600, Math.max(120, Math.round(480 * H / W)));
    const g = cv.getContext('2d'); g.fillStyle = '#8a7f90'; g.fillRect(0, 0, cv.width, cv.height); if (baseImg) g.drawImage(baseImg, 0, 0, cv.width, cv.height);
    let st = null;
    try { st = ws.kind === 'text' ? await buildStamp() : logo ? await buildStamp() : stampImg; } catch {}
    if (tok !== token || !st) return;
    const sw = st.width || st.naturalWidth, sh = st.height || st.naturalHeight, b = markBox(cv.width, cv.height, sw, sh, ws);
    g.drawImage(st, b.x, b.y, b.tw, b.th);
  }
  function sync() { // what follows ws: the numbers beside the sliders, the place picker, the preview
    $('#sMarkSizeOut').textContent = ws.size + ' %'; $('#sMarkOpacityOut').textContent = ws.opacity + ' %'; $('#sMarkMarginOut').textContent = ws.margin + ' %';
    $$('#sMarkAt button').forEach(b => b.classList.toggle('on', b.dataset.at === ws.at));
    $$('#sMarkKind button').forEach(b => b.classList.toggle('on', b.dataset.v === ws.kind)); $('#sMarkText').hidden = ws.kind !== 'text'; $('#sMarkPic').hidden = ws.kind !== 'image';
    paint();
  }
  async function draw() { // Settings opened or the data came again: the saved settings, the saved stamp
    ws = stampSpec(D.settings.watermark);
    $('#sMarkTxt').value = ws.text; $('#sMarkFont').value = ws.font; $('#sMarkBold').checked = ws.bold; $('#sMarkColor').value = ws.color;
    for (const k of ['Size', 'Opacity', 'Margin']) $('#sMark' + k).value = ws[k.toLowerCase()];
    $('#sMarkExport').checked = ws.on.export;
    const noFf = D.ffmpeg === false, off = incog;
    $('#sMarkNoFf').hidden = !noFf; $('#sMarkSave').disabled = noFf || off; $('#sMarkRemove').disabled = off || !saved(); $('#sMarkExport').disabled = off || !saved();
    $('#sMarkState').textContent = off ? 'Your watermark can’t be changed while incognito: it would be kept.' : saved() ? `A watermark is saved ✓ (${D.settings.watermark.sw} × ${D.settings.watermark.sh} pixels)` : 'No watermark saved.';
    $('#sMarkFileName').textContent = logo ? 'Picture chosen' : saved() && ws.kind === 'image' ? 'The saved picture stays until you choose another' : '';
    discState();
    stampImg = saved() ? await loadImg('/studio/watermark/stamp?v=' + Date.now()).catch(() => null) : null; // the saved stamp, for the preview when no new picture was chosen
    sync();
  }
  async function saveLayout() { // size, margin, place and the switch, on the saved stamp
    if (!saved() || incog) return;
    D.settings = { ...D.settings, watermark: stampSpec({ ...D.settings.watermark, size: ws.size, margin: ws.margin, at: ws.at, on: ws.on }) };
    try { await persist('settings'); } catch (e) { toast('Could not save: ' + e.message, 'bad'); }
  }
  $('#sMarkKind').onclick = e => { const b = e.target.closest('[data-v]'); if (b) { ws.kind = b.dataset.v; sync(); } };
  $('#sMarkTxt').oninput = e => { ws.text = e.target.value; paint(); };
  $('#sMarkFont').oninput = e => { ws.font = e.target.value.trim() || 'Segoe UI'; paint(); };
  $('#sMarkBold').onchange = e => { ws.bold = e.target.checked; paint(); };
  $('#sMarkColor').oninput = e => { ws.color = e.target.value; paint(); };
  $('#sMarkChoose').onclick = () => $('#sMarkFile').click();
  $('#sMarkFile').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    try { logo = await loadImg(URL.createObjectURL(f)); $('#sMarkFileName').textContent = f.name; sync(); } catch { toast('That is not a picture Studio can read: pick a PNG', 'bad'); }
  };
  for (const [id, key] of [['Size', 'size'], ['Opacity', 'opacity'], ['Margin', 'margin']]) {
    $('#sMark' + id).oninput = e => { ws[key] = +e.target.value; sync(); };
    if (key !== 'opacity') $('#sMark' + id).onchange = saveLayout;
  }
  $('#sMarkAt').onclick = e => { const b = e.target.closest('[data-at]'); if (b) { ws.at = b.dataset.at; sync(); saveLayout(); } };
  $('#sMarkExport').onchange = e => { ws.on = { export: e.target.checked }; saveLayout(); };
  $('#sMarkSave').onclick = async () => {
    if (incog) return toast('Your watermark can’t be changed while incognito', 'bad');
    try {
      const c = await buildStamp(), r = await api('/studio/watermark', { method: 'POST', body: { png: c.toDataURL('image/png') } });
      D.settings = { ...D.settings, watermark: stampSpec({ ...ws, sw: r.w, sh: r.h }) }; await persist('settings');
      toast('Watermark saved ✓'); draw();
    } catch (e) { toast(e.message, 'bad'); }
  };
  $('#sMarkRemove').onclick = async () => {
    if (!await ask('Remove your watermark? Exports and posts go back to no mark.', { danger: true, ok: 'Remove' })) return;
    try {
      await api('/studio/watermark', { method: 'POST', body: { png: '' } });
      const { watermark, ...rest } = D.settings; D.settings = rest; await persist('settings'); logo = null; toast('Watermark removed'); draw();
    } catch (e) { toast(e.message, 'bad'); }
  };

  // Ctrl+K (cmdk.js): the picture on show in Create, else the newest in the gallery, in the lightbox; the buttons there ask first
  const forPic = id => () => {
    const h = shown || galleryItems()[0]; if (!h) return toast('Make or pick a picture first');
    openLb(h); const b = $(id); if (b.hidden || b.disabled) toast('A clip can’t be used for that: pick a picture'); else b.click();
  };
  (window.COMMANDS ||= []).push(
    { name: 'Set a picture as wallpaper…', hint: 'Windows desktop', keys: 'background desktop', run: forPic('#lbWall') },
    { name: 'Post a picture to Discord…', hint: 'Opens the dialog first', keys: 'share webhook', run: forPic('#lbShare') },
    { name: 'Export pictures with my watermark…', hint: 'Gallery → Select → Export…', keys: 'copy share stamp',
      run: () => { show('gallery'); setSelMode(true); toast('Select the pictures, then press Export… and keep “Add my watermark” selected'); } });

  window.Share = { draw, markReady, exportAsk };
}
if (globalThis.document) setup();
