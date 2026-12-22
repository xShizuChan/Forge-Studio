// Forge Studio: Get what's missing (PNG Info). A picture that used a checkpoint, LoRA, VAE or text encoder you don't have lists it,
// and Find on CivitAI looks each file up by its fingerprint. Only on that click: the look-up sends the fingerprints out.
// A module loaded after app.js; uses its helpers ($, api, toast…). The helpers at the top touch no DOM (test.mjs).
import { parseInfo } from './pnginfo.js';
import { picResources, fixLoraNames } from './civitai.js';

// The JSON list or object written after a label in a settings line ("Hashes: {…}"): PNG Info's splitter would break it apart.
export function jsonAfter(text, label) {
  const s = String(text), at = s.lastIndexOf(label), m = at < 0 ? null : /^\s*[[{]/.exec(s.slice(at + label.length));
  if (!m) return null;
  const from = at + label.length + m[0].length - 1;
  for (let i = from, depth = 0, str = false; i < s.length; i++) {
    const c = s[i];
    if (str) { if (c === '\\') i++; else if (c === '"') str = false; }
    else if (c === '"') str = true;
    else if (c === '[' || c === '{') depth++;
    else if ((c === ']' || c === '}') && !--depth) { try { return JSON.parse(s.slice(from, i + 1)); } catch { return null; } }
  }
  return null;
}
// A picture's text as the meta picResources reads: CivitAI's resources, A1111's hashes, Forge's LoRA hashes and a VAE's.
export function infoMeta(text) {
  const p = parseInfo(text).params, meta = { Model: p.Model, 'Model hash': p['Model hash'] };
  const used = jsonAfter(text, 'Civitai resources:'); if (Array.isArray(used)) meta.civitaiResources = used;
  const h = jsonAfter(text, 'Hashes:'), hashes = h && !Array.isArray(h) ? { ...h } : {};
  for (const part of String(p['Lora hashes'] || '').split(',')) { const i = part.lastIndexOf(':'); if (i > 0) hashes['lora:' + part.slice(0, i).trim()] = part.slice(i + 1).trim(); }
  if (Object.keys(hashes).length) meta.hashes = hashes;
  const vae = p['VAE hash'] || hashes.vae; if (vae) meta.resources = [{ type: 'vae', name: p.VAE || '', hash: vae }];
  return meta;
}
const bare = s => String(s || '').split(/[\\/]/).pop().replace(/\.(safetensors|sft|gguf|ckpt|pt|pth|bin)$/i, '').trim().toLowerCase();
// What the picture used that isn't here: [{ kind: 'ckpt' | 'lora' | 'other', name, weight, versionId, hash, mod }] (mod: a VAE or text
// encoder). res: PNG Info's reading of the text; moduleNames / loraNames: Forge's lists. Entries with only a CivitAI id stay: the
// look-up says whether they are installed.
export function missingOf(text, res, moduleNames = [], loraNames = []) {
  const meta = infoMeta(text), p = parseInfo(text).params;
  const mods = Object.keys(p).filter(k => /^Module \d+$/.test(k)).map(k => p[k]);
  if (!mods.length && p.VAE) mods.push(p.VAE);
  const byId = re => !!meta.civitaiResources?.some(r => re.test(r?.type)); // listed by id already: its name would be a second row
  const named = [ // what has a name but maybe no fingerprint, so that it can at least be searched for
    ...(res?.checkpoint?.name && !byId(/^(checkpoint|model)$/i) ? [{ type: 'checkpoint', name: res.checkpoint.name }] : []),
    ...(byId(/^(lora|locon|dora|lycoris)$/i) ? [] : (res?.loras || []).map(l => ({ type: 'lora', name: l.name, weight: l.weight }))),
    ...mods.map(name => ({ type: 'vae', name })),
  ];
  const loras = new Set([...loraNames, ...(res?.loras || []).filter(l => l.installed !== false).map(l => l.name)].map(n => n.toLowerCase()));
  const modules = new Set(moduleNames.map(bare)), isMod = new Set([...mods, p.VAE].filter(Boolean).map(bare));
  return picResources({ ...meta, resources: [...(meta.resources || []), ...named] }).filter(r => r.kind === 'ckpt' ? !res?.checkpoint?.found
    : r.kind === 'lora' ? !loras.has(r.name.toLowerCase()) : !(r.name && modules.has(bare(r.name))))
    .map(r => ({ ...r, mod: r.kind === 'other' && isMod.has(bare(r.name)) }));
}

if (globalThis.document) setup();

function setup() {
  const KIND = { ckpt: 'checkpoint', lora: 'LoRA', other: 'other file' }, TYPES = { LORA: 'LoRA', LoCon: 'LoRA', TextualInversion: 'Embedding' };
  const SEARCH = { ckpt: 'Checkpoint', lora: 'LORA,LoCon,DoRA', other: '' };
  let cur = null; // { text, items, answers: Map(item → CivitAI's answer), busy, had }
  const key = r => [r.kind, r.name.toLowerCase(), r.versionId, r.hash].join('|');
  const answer = r => cur.answers.get(key(r));
  function draw(text, res) {
    if (cur?.text !== text) cur = { text, answers: new Map(), busy: false, had: false };
    cur.items = listed && forgeUp && res && !res.empty // without Forge's lists nothing can be called missing
      ? missingOf(text, res, lists.modules.map(m => m.model_name), lists.loras.flatMap(l => [l.name, l.alias].filter(Boolean))) : null;
    render();
  }
  function row(r, i) {
    const a = answer(r), btn = (act, label, cls = 'ghost sm') => `<button class="${cls}" data-miss="${act}" data-i="${i}">${label}</button>`;
    const search = r.name ? btn('search', `Search CivitAI for "${esc(r.name)}"`) : '', hint = t => `<span class="hint">${t}</span>`;
    let title = r.name || (r.versionId ? `Version ${r.versionId}` : r.hash), rest = '';
    if (!r.versionId && !r.hash) rest = hint('The picture names it but holds no fingerprint') + search;
    else if (a?.error) rest = hint(`CivitAI did not answer: ${esc(a.error)}`) + btn('retry', 'Try again');
    else if (a?.none) rest = hint(`Not found on CivitAI${r.versionId ? '' : ' by its fingerprint'}`) + search;
    else if (a?.installed) rest = `<span class="ok">You have it as ${esc(a.installedName || a.name)} ✓</span>`;
    else if (a) {
      title = a.name;
      const get = a.file && a.folder; // an older server says neither
      rest = (get ? hint([a.version, a.folder === 'VAE' ? 'VAE' : TYPES[a.type] || a.type, window.Civitai.fmtSize(a.file.sizeKB), `goes into Forge's ${a.folder} folder`].filter(Boolean).map(esc).join(' · ')) + btn('get', 'Download') : '') + btn('open', 'Open on CivitAI');
    }
    return `<li><b>${esc(title)}</b><span class="tag">${r.mod ? 'VAE / text encoder' : KIND[r.kind]}</span>${rest}</li>`;
  }
  function render() {
    const el = $('#piMissing'); if (!el) return;
    const items = cur?.items;
    if (items?.length) cur.had = true;
    el.hidden = !items || (!items.length && !cur.had);
    if (!items?.length) { el.innerHTML = el.hidden ? '' : '<p class="note">Everything this picture used is installed ✓</p>'; return; }
    const ask = items.some(r => (r.versionId || r.hash) && !answer(r));
    el.innerHTML = `<h3>Not installed</h3><ul class="cvused">${items.map(row).join('')}</ul>` +
      (ask ? `<div class="row"><button class="primary sm" data-miss="find"${cur.busy ? ' disabled' : ''}>${cur.busy ? 'Looking…' : 'Find on CivitAI'}</button></div>` +
        '<p class="hint">Sends the files\' fingerprints to CivitAI, not the picture or its prompt.</p>' : '');
  }
  async function find(items) {
    const my = cur, todo = items.filter(r => r.versionId || r.hash); if (!todo.length || my.busy) return;
    my.busy = true; render();
    try {
      for (let i = 0; i < todo.length; i += 20) { // the server takes 20 at a time
        const part = todo.slice(i, i + 20);
        const out = (await api('/studio/civitai/resources', { method: 'POST', body: { items: part.map(r => ({ versionId: r.versionId || undefined, hash: r.hash || undefined })) } })).items;
        part.forEach((r, n) => my.answers.set(key(r), out[n]));
      }
    } catch (e) {
      toast(e.status === 404 && !e.body?.error ? 'Restart Studio once to finish this update, then try again (Settings → About)' : e.message, 'bad'); // an older server has no such route
    } finally { my.busy = false; if (cur === my) render(); }
  }
  $('#piOut').addEventListener('click', e => {
    const b = e.target.closest('[data-miss]'); if (!b || !cur?.items) return;
    const act = b.dataset.miss, r = cur.items[+b.dataset.i];
    if (act === 'find') return find(cur.items.filter(x => !answer(x)));
    if (act === 'retry') return find([r]);
    if (act === 'search') return window.Civitai.search(r.name, SEARCH[r.kind]);
    const a = answer(r);
    if (act === 'get') window.Civitai.get(a, b); else window.Civitai.openId(a.modelId, a.versionId);
  });
  // Forge's lists were read again (a download finished, Refresh…): look at the picture again, and ask again about what was found
  // on CivitAI but still isn't here by name (its file may be called something else).
  document.addEventListener('models-changed', () => {
    window.PngInfo?.redraw();
    if ($('#piMissing') && cur?.items) find(cur.items.filter(r => { const a = answer(r); return a && !a.installed && !a.none && !a.error; }));
  });
  // LoRAs CivitAI knew as one of yours, for Use all settings
  const mine = text => cur?.text !== text || !cur.items ? [] : cur.items.filter(r => r.kind === 'lora' && answer(r)?.installedName);
  window.Missing = {
    draw,
    fix: (text, prompt) => fixLoraNames(prompt, mine(text).map(r => ({ ...answer(r), name: r.name || answer(r).name, weight: r.weight }))),
    owned: (text, name) => mine(text).some(r => r.name.toLowerCase() === name.toLowerCase()),
  };
}
