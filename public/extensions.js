// Forge Studio: extension panels (ADetailer, ControlNet, Dynamic Prompts, Never OOM, Spectrum, LayerDiffuse), scripts
// (X/Y/Z plot, Prompt matrix, Prompts from a list), panels made for other extensions, and installing a missing one.
// Loaded after app.js and uses its helpers.
// Every control is an ordinary data-k field, so presets and the remembered form keep it. extPayload() turns the
// fields into Forge's alwayson_scripts / script_name + script_args. A panel that is switched off sends nothing,
// except Dynamic Prompts, which Forge runs by default and so is told to stop.

// ---------- which scripts this Forge has (GET /sdapi/v1/script-info; names are lower-case titles) ----------
let scriptInfo = null, xl = {}; // xl: Forge's lists, for X/Y/Z "All" buttons
let extState = null; // GET /studio/extensions: { dir, busy, runs, list: { id: { name, repo, folder, about, warn, keep, present, other, off, wait, why, again, old } } }
const SCRIPT = { ad: 'adetailer', cn: 'controlnet', dp: 'dynamic prompts', noo: 'never oom integrated', sp: 'spectrum integrated',
  ld: 'layerdiffuse', xyz: 'x/y/z plot', matrix: 'prompt matrix', file: 'prompts from file or textbox', soft: 'soft inpainting',
  dd: 'detail daemon', fc: 'forge couple' };
// The script's name in this Forge (Dynamic Prompts' carries its version), or null if it isn't installed.
// Forge lists txt2img and img2img scripts separately; Image → Image and Inpaint use the img2img ones.
function scriptName(id) {
  if (id === 'ld' && (extState?.list.layerdiffuse.old || extState?.list.layerdiffuse.wait)) return null; // Forge has the copy whose pictures all fail
  if (!scriptInfo) return id === 'dp' ? 'dynamic prompts v2.17.1' : SCRIPT[id]; // Forge not asked yet
  return scriptInfo.find(s => !!s.is_img2img === (mode !== 'txt2img') && s.name.startsWith(SCRIPT[id]))?.name ?? null;
}
// X/Y/Z axis names in Forge's order (the API wants the position). Replaced by the live list from script-info.
let XYZ_AXES = ['Nothing', 'Seed', 'Steps', 'Hires steps', 'Size', 'CFG Scale', 'Distilled CFG Scale', 'Shift', 'Rescale CFG', 'MaHiRo',
  'Prompt S/R', 'Prompt S/R (LoRA)', 'Prompt order', 'Sampler', 'Hires sampler', 'Schedule type', 'Checkpoint name', 'VAE', 'VAE ("state_dict" only)',
  'Text Encoder', 'Clip skip', 'Denoising', 'Initial noise multiplier', 'Extra noise', 'Hires upscaler', 'Styles', 'Face restore',
  'Negative Guidance minimum sigma', 'Token merging ratio', 'Token merging ratio high-res', 'Refiner checkpoint', 'Refiner switch at', 'RNG source'];
let XYZ_I2I = XYZ_AXES.filter(a => !a.startsWith('Hires')); // img2img's list has no hires axes, so positions differ

// ---------- small HTML builders ----------
const num = (k, label, attrs, title) => `<label${title ? ` title="${esc(title)}"` : ''}><span class="lbl">${label}</span><input type="number" data-k="${k}" ${attrs}></label>`;
const sw = (k, label, hint, on) => `<label class="switchrow"><span><b>${label}</b>${hint ? `<span class="hint">${hint}</span>` : ''}</span><input type="checkbox" class="switch" data-k="${k}"${on ? ' checked' : ''}></label>`;
const sel = (k, opts, label) => `<div><label class="lbl">${label}</label><select data-k="${k}">${opts.map(o => `<option>${esc(o)}</option>`).join('')}</select></div>`;
function tabs(box, names, body) { // a row of tab buttons over one panel each
  box.innerHTML = `<div class="seg tabs">${names.map((n, i) => `<button type="button" data-tab="${i}"${i ? '' : ' class="on"'}>${n}</button>`).join('')}</div>` +
    names.map((n, i) => `<div data-panel="${i}"${i ? ' hidden' : ''}>${body(i + 1)}</div>`).join('');
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-tab]'); if (!b) return;
    box.querySelectorAll('[data-tab]').forEach(x => x.classList.toggle('on', x === b));
    box.querySelectorAll('[data-panel]').forEach(p => p.hidden = p.dataset.panel !== b.dataset.tab);
  });
}

// ---------- ADetailer: tab 1 faces, tab 2 hands ----------
const AD_TABS = [['Face', 'face_yolov8n.pt'], ['Hands', 'hand_yolov8n.pt']];
tabs($('#adTabs'), AD_TABS.map(t => t[0]), n => `
  ${sw(`ad${n}On`, 'Use this tab', '', n === 1)}
  <label class="lbl">Detector</label><select data-k="ad${n}Model"><option>${AD_TABS[n - 1][1]}</option></select>
  <label class="lbl">Prompt</label><textarea data-k="ad${n}Prompt" rows="2" spellcheck="false" placeholder="Empty = main prompt"></textarea>
  <label class="lbl">Negative</label><textarea data-k="ad${n}Neg" rows="2" spellcheck="false" placeholder="Empty = main negative"></textarea>
  <div class="two">
    ${num(`ad${n}Denoise`, 'Denoise', 'value="0.4" min="0" max="1" step="0.05"', 'How much gets redrawn: 0.25–0.35 for photos, 0.3–0.4 for anime')}
    ${num(`ad${n}Conf`, 'Confidence', 'value="0.3" min="0" max="1" step="0.05"', 'How sure the detector must be. Lower finds more.')}
    ${num(`ad${n}Blur`, 'Mask blur', 'value="4" min="0" max="64" step="4"')}
    ${num(`ad${n}Pad`, 'Padding', 'value="32" min="0" max="256" step="4"', 'Extra pixels around the found area, for context')}
  </div>
  ${sw(`ad${n}UseSteps`, 'Own steps')}
  ${sw(`ad${n}UseCfg`, 'Own CFG', 'Krea 2 always gets CFG 1 here.')}
  <div class="two">
    ${num(`ad${n}Steps`, 'Steps', 'value="20" min="1" max="150"')}
    ${num(`ad${n}Cfg`, 'CFG', 'value="4" min="1" max="24" step="0.5"')}
  </div>`);
const isKrea = f => f.arch === 'krea' || /krea/i.test(f.checkpoint);
function adTab(f, n) {
  const g = k => f[`ad${n}${k}`], on = g('On');
  return {
    ad_model: on ? g('Model') : 'None', ad_tab_enable: on, ad_prompt: g('Prompt'), ad_negative_prompt: g('Neg'),
    ad_confidence: +g('Conf') || 0, ad_denoising_strength: +g('Denoise') || 0, ad_mask_blur: Math.round(+g('Blur') || 0), ad_inpaint_only_masked_padding: Math.round(+g('Pad') || 0),
    ad_use_steps: g('UseSteps'), ad_steps: Math.max(1, Math.round(+g('Steps') || 20)),
    ad_use_cfg_scale: g('UseCfg'), ad_cfg_scale: isKrea(f) ? 1 : Math.max(1, +g('Cfg') || 1), // Krea 2 burns at any CFG above 1
  };
}

// ---------- ControlNet: 3 units; images live here only (too big for presets) ----------
const CN = 3, cnImg = {};
let cnTypes = null, cnAll = { module: ['None'], model: ['None'] };
tabs($('#cnUnits'), [...Array(CN)].map((_, i) => `Unit ${i + 1}`), n => `
  ${sw(`cn${n}On`, 'Use this unit', '', n === 1)}
  <div class="cnimgs" data-n="${n}">
    <label class="drop" title="Choose or drop an image"><input type="file" accept="image/*" hidden><img class="cnsrc" alt="Control image" hidden><span>${icon('spark')}Choose or drop an image</span></label>
    <img class="cnmap" alt="What the preprocessor sees" hidden>
  </div>
  <div class="row small"><button class="ghost cnPreview" data-n="${n}" type="button">Preview preprocessor</button><button class="ghost danger cnClear" data-n="${n}" type="button">Remove image</button></div>
  <div class="two">
    ${sel(`cn${n}Type`, ['All'], 'Type')}
    ${sel(`cn${n}Module`, ['None'], 'Preprocessor')}
  </div>
  <label class="lbl">Model</label><select data-k="cn${n}Model"><option>None</option></select>
  <div class="two">
    ${num(`cn${n}Weight`, 'Weight', 'value="1" min="0" max="2" step="0.05"')}
    ${sel(`cn${n}Mode`, ['Balanced', 'My prompt is more important', 'ControlNet is more important'], 'Control mode')}
    ${num(`cn${n}Start`, 'Start', 'value="0" min="0" max="1" step="0.05"', 'When it starts guiding (0 = first step)')}
    ${num(`cn${n}End`, 'End', 'value="1" min="0" max="1" step="0.05"', 'When it stops guiding (1 = last step)')}
  </div>
  ${sel(`cn${n}Resize`, ['Crop and Resize', 'Just Resize', 'Resize and Fill'], 'Fit the image')}
  ${sw(`cn${n}Pixel`, 'Pixel perfect', 'Lets the preprocessor work at the picture\'s own size.')}
  <p class="hint">Images aren't stored in presets. In Image → Image and Inpaint, a unit without an image uses the start image.</p>`);
const cnUnit = el => el.closest('[data-n]').dataset.n;
let refSync = () => {}; // the Reference image section follows the last unit (below)
function cnSetImage(n, url) {
  cnImg[n] = url; const box = $(`.cnimgs[data-n="${n}"]`), img = box.querySelector('.cnsrc');
  img.hidden = !url; if (url) img.src = url; else img.removeAttribute('src');
  box.querySelector('.cnmap').hidden = true; box.querySelector('.drop').classList.toggle('has', !!url); syncUI();
  if (+n === CN) refSync();
}
function cnRead(n, file) {
  if (!file?.type.startsWith('image/')) return toast('That is not an image', 'bad');
  const r = new FileReader(); r.onload = () => cnSetImage(n, r.result); r.readAsDataURL(file);
}
$('#cnUnits').addEventListener('change', e => {
  if (e.target.type === 'file') return cnRead(cnUnit(e.target), e.target.files[0]);
  const m = e.target.dataset.k?.match(/^cn(\d)Type$/); if (m) cnFilter(m[1], true);
});
$('#cnUnits').addEventListener('dragover', e => { if (e.target.closest('.drop')) e.preventDefault(); });
$('#cnUnits').addEventListener('drop', e => { const d = e.target.closest('.drop'); if (!d) return; e.preventDefault(); cnRead(cnUnit(d), e.dataTransfer.files[0]); });
$('#cnUnits').addEventListener('click', async e => {
  const b = e.target.closest('.cnClear, .cnPreview'); if (!b) return;
  const n = b.dataset.n;
  if (b.classList.contains('cnClear')) return cnSetImage(n, null);
  const mod = readForm()[`cn${n}Module`];
  if (!cnImg[n]) return toast('Choose an image first');
  if (!mod || mod === 'None') return toast('Pick a preprocessor first');
  b.disabled = true;
  try { await cnPreview(n); } catch (err) { fail(err, 'Preview failed'); }
  b.disabled = false;
});
// What the unit's preprocessor sees in its image (shown under the image; poses.js shows it too).
async function cnPreview(n) {
  const r = await api('/controlnet/detect', { method: 'POST', body: { controlnet_module: readForm()[`cn${n}Module`], controlnet_input_images: [cnImg[n]], controlnet_processor_res: 512 } });
  const map = $(`.cnimgs[data-n="${n}"] .cnmap`); map.src = 'data:image/png;base64,' + r.images[0]; map.hidden = false;
  return map.src;
}
// Type (Canny, Depth, OpenPose…) narrows the preprocessor and model lists, like Forge's own radio buttons.
function cnFilter(n, pickDefaults) {
  const t = cnTypes?.[$(`[data-k="cn${n}Type"]`).value], m = $(`[data-k="cn${n}Module"]`), mo = $(`[data-k="cn${n}Model"]`);
  fill(m, (t?.module_list || cnAll.module).map(x => [x]), pickDefaults ? t?.default_option : undefined);
  fill(mo, (t?.model_list || cnAll.model).map(x => [x]), pickDefaults ? t?.default_model : undefined);
}
// ---------- Reference image (data-sec="reference"): IP-Adapter on the last unit, in plain words ----------
{
  const REF = CN, k = s => `cn${REF}${s}`, drop = $('#refDrop');
  const what = () => store.get('refWhat', 'style');
  refSync = () => {
    const on = !!cnImg[REF], f = readForm(); $('#refImg').hidden = !on; if (on) $('#refImg').src = cnImg[REF]; else $('#refImg').removeAttribute('src');
    drop.classList.toggle('has', on); $('#refClear').hidden = !on;
    $$('#refWhat button').forEach(b => b.classList.toggle('on', b.dataset.v === what()));
    $('#refNote').textContent = !on ? '' : !f[k('Model')] || f[k('Model')] === 'None' ? 'No IP-Adapter model was found in this Forge. Put one in models\\ControlNet, press Refresh in the Model section, then choose the picture again.'
      : `On, through ControlNet unit ${REF}: ${f[k('Module')]} · ${f[k('Model')]}. That unit's own fields can fine-tune it.`;
  };
  function refApply() { // the unit's fields follow the plain choices; its image is already set
    const t = $(`[data-k="${k('Type')}"]`), type = [...t.options].map(o => o.value).find(v => /ip.?adapter/i.test(v));
    if (type) { t.value = type; cnFilter(REF, true); }
    const pickIn = (s, re) => { const el = $(`[data-k="${k(s)}"]`), o = [...el.options].find(o => re.test(o.value) && o.value !== 'None'); if (o) el.value = o.value; return !!o; };
    if (what() === 'face') { if (pickIn('Model', /face/i)) pickIn('Module', /face/i); else toast('No face IP-Adapter model in this Forge: using the style one'); }
    else if (!pickIn('Model', /ip.?adapter(?!.*face)/i)) pickIn('Model', /ip.?adapter/i);
    writeForm({ cn: true, [k('On')]: true, [k('Weight')]: +$('#refWeight').value || 0.8, [k('Mode')]: 'Balanced', [k('Start')]: 0, [k('End')]: what() === 'style' ? 0.8 : 1 });
    refSync();
  }
  const readRef = file => { if (!file?.type.startsWith('image/')) return toast('That is not an image', 'bad'); const r = new FileReader(); r.onload = () => { cnSetImage(REF, r.result); refApply(); }; r.readAsDataURL(file); };
  $('#refFile').onchange = e => readRef(e.target.files[0]);
  drop.addEventListener('dragover', e => e.preventDefault());
  drop.addEventListener('drop', e => { e.preventDefault(); readRef(e.dataTransfer.files[0]); });
  $('#refClear').onclick = () => { cnSetImage(REF, null); writeForm({ [k('On')]: false }); refSync(); };
  $('#refWhat').onclick = e => { const b = e.target.closest('button'); if (!b) return; store.set('refWhat', b.dataset.v); if (cnImg[REF]) refApply(); else refSync(); };
  $('#refWeight').oninput = e => { $('#refWeightOut').textContent = e.target.value; if (cnImg[REF]) writeForm({ [k('Weight')]: +e.target.value }); };
  refSync();
}
function cnUnitArgs(f, n) {
  const g = k => f[`cn${n}${k}`], own = cnImg[n] || null; // no image of its own: Image → Image / Inpaint use the start image (and mask)
  if (!g('On') || !(own || mode !== 'txt2img') || !g('Model') || g('Model') === 'None') return { enabled: false }; // a dict without "enabled" counts as on
  return { enabled: true, image: own, module: g('Module') || 'None', model: g('Model'), weight: g('Weight'), guidance_start: g('Start'), guidance_end: g('End'),
    control_mode: g('Mode'), resize_mode: g('Resize'), pixel_perfect: g('Pixel'), save_detected_map: false }; // map not wanted among the results
}

// ---------- X/Y/Z plot axes ----------
$('#xyzAxes').innerHTML = ['X', 'Y', 'Z'].map(c => `
  <span class="lbl">${c} axis</span>
  <div class="row tight axis"><select data-k="xyz${c}Type" aria-label="${c} axis setting"><option>Nothing</option></select>
    <button class="mini xyzAll" data-c="${c}" type="button" title="Fill in every choice for this setting" hidden>All</button></div>
  <input data-k="xyz${c}Vals" spellcheck="false" placeholder="values, separated by commas" aria-label="${c} axis values">`).join('');
const XYZ_LISTS = { 'Sampler': () => xl.samplers.map(s => s.name), 'Hires sampler': () => xl.samplers.map(s => s.name), 'Schedule type': () => xl.scheds.map(s => s.label),
  'Checkpoint name': () => xl.ckpts.map(c => c[0]), 'Refiner checkpoint': () => xl.ckpts.map(c => c[0]), 'Hires upscaler': () => xl.ups.map(u => u.name) };
const xyzAllButtons = () => ['X', 'Y', 'Z'].forEach(c => { $(`.xyzAll[data-c="${c}"]`).hidden = !(xl.samplers && XYZ_LISTS[$(`[data-k="xyz${c}Type"]`).value]); });
$('#xyzAxes').addEventListener('change', xyzAllButtons);
$('#xyzAxes').addEventListener('click', e => {
  const b = e.target.closest('.xyzAll'); if (!b) return;
  const list = XYZ_LISTS[$(`[data-k="xyz${b.dataset.c}Type"]`).value]?.(); if (!list) return;
  writeForm({ [`xyz${b.dataset.c}Vals`]: list.map(v => v.includes(',') ? `"${v}"` : v).join(', ') });
});
function xyzArgs(f) {
  const axes = mode === 'txt2img' ? XYZ_AXES : XYZ_I2I;
  const axis = c => {
    const t = f[`xyz${c}Type`], v = f[`xyz${c}Vals`].trim(), i = axes.indexOf(t);
    if (t !== 'Nothing' && i < 0) throw new Error(`X/Y/Z plot: “${t}” only works in Text → Image`);
    if (t !== 'Nothing' && !v) throw new Error(`X/Y/Z plot: give the ${c} axis some values`);
    return [Math.max(0, i), v, []];
  };
  if (f.xyzXType === 'Nothing') throw new Error('X/Y/Z plot: pick a setting for the X axis');
  // exactly 19 args (Forge splices them in by count); csv_mode on, so values are plain text
  return [...axis('X'), ...axis('Y'), ...axis('Z'), f.xyzLegend, false, false, f.xyzNoFixed, false, false, false, 0, Math.round(+f.xyzMargin || 0), true];
}

// ---------- Detail Daemon: one daemon (Forge's first tab), optionally the same again for the hires pass ----------
const ddDaemon = (f, hires) => [true, hires, f.ddMode, f.ddStart, f.ddEnd, f.ddBias, f.ddAmount, f.ddExp, f.ddStartOff, f.ddEndOff, f.ddFade, f.ddSmooth];

// ---------- Forge Couple: one prompt line per region. Works with SD 1.5, SDXL / Illustrious / NoobAI and Anima only ----------
const coupleOk = f => ['sd', 'xl', 'anima'].includes(f.arch) || (!f.arch && !isKrea(f));
const coupleSep = f => { const s = f.fcSep.replace(/\\n/g, '\n').replace(/\\t/g, ' '); return s.trim() ? s : '\n'; }; // Forge's own rule
// Advanced regions: one line per region, "x from, x to, y from, y to, weight", parts of the picture from 0 to 1.
function coupleMap(text) {
  return text.split('\n').map(l => l.trim()).filter(Boolean).map((l, i) => {
    const v = l.split(/[\s,]+/).map(Number);
    if (v.length !== 5 || v.some(x => !Number.isFinite(x))) throw new Error(`Forge Couple region ${i + 1}: write five numbers, like 0 0.5 0 1 1`);
    const [x1, x2, y1, y2, w] = v;
    if (![x1, x2, y1, y2].every(x => x >= 0 && x <= 1) || x2 <= x1 || y2 <= y1) throw new Error(`Forge Couple region ${i + 1}: from/to must be between 0 and 1, and “to” bigger than “from”`);
    return [x1, x2, y1, y2, Math.min(5, Math.max(0, w))];
  });
}
function coupleArgs(f) {
  const lines = f.prompt.split(coupleSep(f)).length, adv = f.fcMode === 'Advanced', map = adv ? coupleMap(f.fcMap) : [[0, 0.5, 0, 1, 1], [0.5, 1, 0, 1, 1]];
  const need = adv ? map.length : 2 + (f.fcBg !== 'None'), what = coupleSep(f) === '\n' ? 'line' : 'part';
  if (adv ? lines !== need : lines < need) throw new Error(`Forge Couple: the prompt has ${plural(lines, what)}, it needs ${adv ? '' : 'at least '}${need}${adv ? ' (one per region)' : ''}`);
  return [true, f.fcHires, f.fcMode, f.fcSep, f.fcDir, adv ? 'None' : f.fcBg, f.fcBgW, map, 'off', false, true]; // 'off': {…} belongs to Dynamic Prompts here
}

// ---------- the request ----------
function extPayload(f, body) {
  const as = {}, put = (id, args) => { const k = scriptName(id); if (k) as[k] = { args }; };
  if (f.ad) put('ad', [true, !!f.adSkip, ...AD_TABS.map((_, i) => adTab(f, i + 1))]); // adSkip ("Skip img2img"): Fix face / hands only, never a form field
  if (f.cn) { const units = [...Array(CN)].map((_, i) => cnUnitArgs(f, i + 1)); if (units.some(u => u.enabled)) put('cn', units); }
  if (!f.dp) put('dp', [false]); // on by default in Forge: say so to turn it off
  else if (f.dpComb) put('dp', [true, true, 1, false, false, false, 1.1, 1.5, 100, 0.7, false, false, true, false, false, Math.round(+f.dpMax || 0)]);
  if (f.nooUnet || f.nooVae) put('noo', [f.nooUnet, f.nooVae]);
  if (f.spectrum) put('sp', [true, f.spW, 6, 0.5, Math.round(f.spWindow), 0, Math.round(f.spWarmup), f.spStop]);
  if (mode === 'inpaint' && f.ipSoft) put('soft', [true, 1, 0.5, 4, 0, 0.5, 2]); // Forge's defaults
  if (f.dd) put('dd', [true, ...ddDaemon(f, false), ...(f.ddHires && mode === 'txt2img' && f.hr ? ddDaemon(f, true) : [])]);
  if (f.fc && coupleOk(f)) put('fc', coupleArgs(f));
  if (f.ld) put('ld', [true, f.ldMethod, f.ldWeight, f.ldStop, null, null, null, 'Crop and Resize', false, '', '', '']); // the three texts must be "", not null
  if (mode !== 'video') for (const e of autoList) { const s = autoFor(e); if (s && f[`ext_${e.slug}`]) as[s.name] = { args: AutoExt.autoArgs(s, f, e.slug) }; }
  if (Object.keys(as).length) body.alwayson_scripts = as;
  const sc = f.script, args = sc === 'xyz' ? xyzArgs(f) : sc === 'matrix' ? [f.pmStart, f.pmSeeds, 'positive', 'comma', 0]
    : sc === 'file' ? (f.pfText.trim() ? [f.pfIterate, false, f.pfPos, f.pfText] : (() => { throw new Error('Prompts from a list: write at least one line'); })()) : null;
  if (args) {
    if (!scriptName(sc)) throw new Error(`This Forge has no “${SCRIPT[sc]}” script`);
    Object.assign(body, { script_name: scriptName(sc), script_args: args });
  }
}

// ---------- lists from Forge (called by loadLists in app.js; any of them may be missing) ----------
async function extLists(f, base) {
  xl = base;
  const get = p => api(p).catch(() => null);
  const [info, ad, models, modules, types, tg] = await Promise.all(['/sdapi/v1/script-info', '/adetailer/v1/ad_model', '/controlnet/model_list', '/controlnet/module_list', '/controlnet/control_types', '/tagger/v1/interrogators'].map(get));
  if (Array.isArray(info)) scriptInfo = info;
  lists.taggers = tg?.models || null; // WD14 Tagger: PNG Info's "Describe this picture" (pnginfo.js)
  buildAuto(); extModeChanged(); loadExtState(); window.ExtBrowse?.reload();
  const axes = i2i => scriptInfo?.find(s => s.name.startsWith(SCRIPT.xyz) && !!s.is_img2img === i2i)?.args?.[0]?.choices;
  if (axes(false)?.length) XYZ_AXES = axes(false);
  if (axes(true)?.length) XYZ_I2I = axes(true);
  for (const c of ['X', 'Y', 'Z']) fill($(`[data-k="xyz${c}Type"]`), XYZ_AXES.map(a => [a]), f[`xyz${c}Type`]);
  xyzAllButtons();
  if (ad?.ad_model) AD_TABS.forEach((_, i) => fill($(`[data-k="ad${i + 1}Model"]`), ad.ad_model.map(m => [m]), f[`ad${i + 1}Model`]));
  if (models && modules) {
    cnAll = { module: modules.module_list, model: models.model_list }; cnTypes = types?.control_types || null;
    for (let n = 1; n <= CN; n++) {
      fill($(`[data-k="cn${n}Type"]`), ['All', ...Object.keys(cnTypes || {}).filter(t => t !== 'All')].map(t => [t]), f[`cn${n}Type`]);
      cnFilter(n); for (const k of ['Module', 'Model']) if (f[`cn${n}${k}`]) $(`[data-k="cn${n}${k}"]`).value = f[`cn${n}${k}`];
    }
  }
}

// Which panels this Forge has, for the current mode (called by setMode in app.js too).
const PANELS = { adetailer: 'ad', controlnet: 'cn', dynprompts: 'dp', neveroom: 'noo', spectrum: 'sp', layerdiffuse: 'ld', scriptBox: 'xyz', detaildaemon: 'dd', couple: 'fc' };
const BUILT_IN = ['controlnet', 'neveroom', 'spectrum', 'scriptBox']; // part of Forge Neo itself: a newer Forge brings them
function extModeChanged() {
  for (const [sec, id] of Object.entries(PANELS)) $(`[data-sec="${sec}"], #${sec}`).classList.toggle('missing', !scriptName(id));
  $('[data-k="ipSoft"]').closest('.switchrow').classList.toggle('missing', !scriptName('soft'));
  for (const el of $$('#extOther > .sec')) el.classList.toggle('offmode', !autoFor(autoList.find(e => e.slug === el.dataset.slug)));
  drawMissing();
}

// ---------- an extension this Forge lacks: install it (server.mjs → extinstall.mjs), or what else it needs ----------
const loadExtState = () => api('/studio/extensions').then(s => { extState = s; extModeChanged(); }).catch(() => {}); // also each time Forge goes, starts or comes back (app.js setForge)
const forgeOff = () => ['off', 'crashed', 'needs-setup'].includes(forgeInfo.state), forgeBoot = () => ['starting', 'stopping'].includes(forgeInfo.state) || !forgeOff() && !forgeUp; // forgeUp: the page has read what Forge loaded
// What stands between Forge and this extension: [words, its button]; no words: it is not installed. Only asked where Forge lacks it.
function extNeed(id) {
  const x = extState?.list[id]; if (!x) return ['', ''];
  const n = esc(x.name), btn = (cls, words, kind = 'primary') => `<button class="${kind} sm ${cls}" type="button" data-ext="${id}"${extState.busy ? ' disabled' : ''}>${words}</button>`;
  const own = forgeInfo.state === 'external' ? ' (close its own window and start it again)' : '', go = forgeOff() ? 'Start' : 'Restart'; // Studio can't restart a Forge it did not start
  const again = kind => btn('extInstall', x.other ? 'Install the right one' : 'Install again', kind), restart = kind => own ? '' : btn('extRestart', `${go} Forge`, kind);
  if (extState.runs && id !== 'rembg') return [`Forge is running from ${esc(extState.runs)}, but Studio is set to another folder, so an extension from here would not reach it. Open Settings and press <b>Use this folder</b>.`, btn('extFolder', 'Open Settings')];
  if (extState.busy === id) return [`${n} is being installed.`, btn('extInstall', 'Installing…')];
  if (!x.present) return ['', btn('extInstall', `Install ${n}`)];
  if (x.off) return [(x.off === 'all' ? esc(x.why) : `${n} is switched off in Forge.`) + (forgeOff() ? ' Start Forge first, then switch it on here.' : ''), // Forge keeps that setting itself
    forgeBoot() ? '' : forgeOff() ? restart() : btn('extOn', x.off === 'all' ? 'Switch them on' : 'Switch it on')];
  if (forgeBoot()) return [`${n} is installed.` + (forgeInfo.state === 'stopping' ? '' : x.wait ? ' Forge is starting: restart it once more when it is ready.' : ' Forge is starting and loads it now. The first time can take a few minutes.'), '']; // a restart now would cut its installer short
  if (x.wait) return [`${n} is installed. ${go} Forge${own} to load it.`, restart()];
  if (x.old) return [`This copy of ${n} doesn’t work in Forge Neo: every picture with it ends in an error. Installing it again repairs that.`, again()];
  if (/list index out of range/.test(x.why) && !lists.models?.length) return [`${n} is installed, but Forge could not load it yet: Forge has no checkpoint. Add one, then ${go.toLowerCase()} Forge${own}.`, restart()]; // ADetailer stops on that
  const what = x.other ? `Forge has another version of ${n} (${esc(x.other)}), not the one made for Forge Neo.` : `${n} is installed.`;
  if (x.why) return [`${what} ${esc(x.why)}${own && !x.other && !x.again ? ` Then restart Forge${own}.` : ''}`, x.other || x.again ? again() : restart()];
  return x.other ? [what, again() + restart('ghost')] : [`${n} is installed, but Forge has not loaded it. ${go} Forge${own}.`, restart() + again('ghost')];
}
// The note at the top of a missing panel, and every other place that offers an extension (.extneed; data-say: its words while it is not installed, data-done: once it works).
function drawMissing() {
  const put = (el, html) => { if (el.innerHTML !== html) el.innerHTML = html; };
  for (const sec of Object.keys(PANELS)) {
    const el = $(`[data-sec="${sec}"], #${sec}`); let box = el.querySelector(':scope > .extmiss');
    if (!el.classList.contains('missing')) { box?.remove(); continue; }
    if (!box) { box = Object.assign(document.createElement('div'), { className: 'extmiss' }); el.querySelector(':scope > summary').after(box); }
    const [say, btn] = extNeed(el.dataset.sec);
    put(box, BUILT_IN.includes(sec) ? '<span>Not installed in this Forge. Built into Forge; update Forge to get it.</span>' : `<span>${say || 'Not installed in this Forge, so nothing here is sent.'}</span>${btn}`);
  }
  for (const el of $$('.extneed')) {
    const id = el.dataset.ext, [say, btn] = extNeed(id), words = say || el.dataset.say;
    const works = id === 'rembg' ? !extState || !!extState.list.rembg.present : !!lists.taggers?.length;
    el.hidden = works && !el.dataset.done;
    put(el, works ? `<p class="note">${el.dataset.done || ''}</p>` : (words ? `<p class="note">${words}</p>` : '') + `<div class="row">${btn}</div>`);
  }
}
document.addEventListener('click', async e => {
  const b = e.target.closest('.extInstall, .extRestart, .extOn, .extFolder'), id = b?.dataset.ext, x = id && extState?.list[id]; if (!x) return;
  if (b.classList.contains('extFolder')) return openSetting('#sForgeDir');
  if (b.classList.contains('extRestart')) return forgeOff() ? forgeStart() : extRestart(x.name);
  if (b.classList.contains('extOn')) return extOn(x);
  const pack = id === 'rembg', again = !pack && !!x.present; // Rembg: a package for Forge's Python, not an extension
  if (!await ask(`${x.name} ${x.about}.\n\n` + (pack ? 'It is downloaded from pypi.org into Forge’s own Python, and works right away: Forge does not have to restart.'
    : `It is downloaded from github.com/${x.repo} into\n${extState.dir}\\${x.present || x.folder}\n\n` +
      (again ? `What is there now moves to the folder extensions-old, beside extensions${x.keep ? ` (your ${x.keep} are copied into the new one)` : ''}. Delete it whenever you like.\n\n` : '') +
      `Forge must restart afterward to load it. On that start Forge also installs the Python packages it needs, which can take a few minutes.${x.warn ? `\n\n${x.warn}` : ''}`),
    { title: `Install ${x.name}${again ? ' again' : ''}?`, ok: 'Install' })) return;
  extState.busy = id; drawMissing();
  try { await api('/studio/extensions', { method: 'POST', body: { id, again } }); }
  catch (err) { extState.busy = null; toast(`Could not install ${x.name}: ${err.message}`, 'bad'); return loadExtState(); }
  await loadExtState();
  toast(`${x.name} is installed${pack ? ': Remove background works now' : ''}`);
  if (!pack) extRestart(x.name);
});
async function extOn(x) { // Forge's own "Disable these extensions" setting, as the switch in the Extensions tab, or the one that skips them all
  try {
    const o = await api('/sdapi/v1/options');
    await api('/sdapi/v1/options', { method: 'POST', body: { disabled_extensions: (o.disabled_extensions || []).filter(n => n.toLowerCase() !== x.present.toLowerCase()), ...(x.off === 'all' && { disable_all_extensions: 'none' }) } });
  } catch (e) { return toast(`Could not switch on ${x.name}: ${e.message}`, 'bad'); }
  await loadExtState(); extRestart(x.name);
}
async function extRestart(name) {
  if (forgeBoot()) return toast(`Forge is starting. Restart it when it is ready, to load ${name}`);
  if (!forgeInfo.managed) return toast(['ready', 'external'].includes(forgeInfo.state) ? `Restart Forge to load ${name}: close Forge's own window and start it again` : `${name} loads when Forge starts`);
  if (!await ask(`Restart Forge now to load ${name}? Its first start with it can take a few minutes while it installs what it needs.`, { title: 'Restart Forge?', ok: 'Restart' })) return;
  if (await askFirst('Restart', f => forgeOp('restart', undefined, f))) toast('Restarting Forge…');
}

// ---------- Other extensions: a panel for each always-on script Studio has none for (autoext.js) ----------
// Each field is an ordinary data-k field (ext_<slug>_<argument number>, the switch ext_<slug>), so presets, the remembered
// form and undo keep them. Off by default; on, the script gets every argument in order, Forge's default where no field is.
let autoList = [], autoSig = '';
const autoFor = e => e && (mode === 'txt2img' ? e.t2i : e.i2i); // the script as this mode's list has it
const capital = s => s.charAt(0).toUpperCase() + s.slice(1);
function autoPanel(e) {
  const A = window.AutoExt, s = e.t2i || e.i2i, title = esc(capital(e.name)), key = i => A.argKey(e.slug, i); let odd = false;
  const rows = s.args.map((a, i) => {
    const kind = A.argKind(a), lab = esc(a.label || `Option ${i + 1}`), v = esc(a.value), k = key(i);
    if (A.isEnable(s, a, i)) return '';
    if (!kind) { odd = true; return ''; }
    if (kind === 'switch') return `<label class="switchrow"><span><b>${lab}</b></span><input type="checkbox" class="switch" data-k="${k}"${a.value ? ' checked' : ''}></label>`;
    if (kind === 'select') { const opts = a.choices.map(String); if (!opts.includes(String(a.value))) opts.unshift(String(a.value));
      return `<div><label class="lbl" for="${k}">${lab}</label><select id="${k}" data-k="${k}">${opts.map(o => `<option${o === String(a.value) ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select></div>`; }
    const step = Number.isFinite(a.step) && a.step > 0 ? a.step : 'any';
    if (kind === 'slider') return `<label class="slid"><span class="lbl">${lab}</span><span class="slrow"><input type="range" data-for="${k}" min="${a.minimum}" max="${a.maximum}" step="${step}" value="${v}" tabindex="-1" aria-label="${lab} slider"><input type="number" data-k="${k}" value="${v}" min="${a.minimum}" max="${a.maximum}" step="${step}"></span></label>`;
    if (kind === 'number') return `<label><span class="lbl">${lab}</span><input type="number" data-k="${k}" value="${v}" step="${step}"></label>`;
    return `<label><span class="lbl">${lab}</span><input data-k="${k}" value="${v}" spellcheck="false"></label>`;
  }).join('');
  return `<details class="sec" data-sec="ext-${e.slug}" data-slug="${e.slug}" data-title="${title}" data-shut>
    <summary><h2>${title}</h2><span class="sum"></span><input type="checkbox" class="switch" data-k="ext_${e.slug}" aria-label="${title} on or off"></summary>
    <div class="secbody"><p class="hint">Made from what this extension tells Forge. Off: nothing is sent.</p>${rows}${odd ? '<p class="hint">Some options are only in Forge\'s own page.</p>' : ''}</div></details>`;
}
// Builds the panels when the list of scripts changed (Forge restarted with another extension). Values on screen stay; on
// the first build the remembered form fills them in.
function buildAuto() {
  if (!window.AutoExt || !scriptInfo) return;
  const list = AutoExt.autoScripts(scriptInfo, Object.values(SCRIPT));
  const sig = JSON.stringify(list.map(e => [e.slug, ...[e.t2i, e.i2i].map(s => s?.args.map(a => [a.label, AutoExt.argKind(a)]))]));
  if (sig === autoSig) return; autoSig = sig;
  let keep = {}; try { keep = JSON.parse(store.get('form')) || {}; } catch {}
  Object.assign(keep, readForm());
  const box = $('#extOther'); box.querySelectorAll(':scope > .sec').forEach(el => el.remove());
  box.insertAdjacentHTML('beforeend', list.map(autoPanel).join('')); autoList = list;
  const now = readForm(), want = {};
  for (const k of Object.keys(now).filter(k => k.startsWith('ext_'))) { BASE[k] ??= now[k]; if (k in keep) want[k] = keep[k]; } // BASE: a preset from before stays off
  for (const e of list) SECTION_SUMMARY[`ext-${e.slug}`] = f => f[`ext_${e.slug}`] ? 'On' : 'Off';
  applyLayout(); drawLegend(); extModeChanged();
  if (Object.keys(want).length) writeForm(want); else syncUI();
}

// The current model's type: its checkpoint's (read from the file), else the type picked in Model.
const family = f => modelCat(lists.models.find(m => m.title.replace(/ \[[0-9a-f]+\]$/, '') === f.checkpoint)?.filename).arch || f.arch || (isKrea(f) ? 'krea' : '');
// What to say under ADetailer / Hires fix when it is on with a model type it breaks on (or not always works with). Never blocks.
const DETAIL_WARN = {
  ad: ['adetailer', f => f.ad, { bad: t => `This model type (${t}) doesn’t work with ADetailer: you’d get black images. Try Detail Daemon instead.`,
    some: t => `ADetailer usually works with ${t}, but some people get black or noisy faces. If that happens, try Detail Daemon instead.` }],
  hr: ['hires', f => f.hr, { bad: t => `Hires fix doesn’t work with this model type (${t}): it can break the model Forge has loaded, and every picture after that is rainbow noise. If that happens, press Restart in the top bar. To make it bigger safely: make the picture, send it to Image → Image, and set Scale to about 1.5 and Denoise to about 0.3. For more detail, try Detail Daemon.` }],
};
// Couple: say so when the model type can't use it, and draw the Advanced regions over the picture's shape (from syncUI).
function extSync(f) {
  const fam = family(f), A = window.AutoExt;
  if (A) for (const [id, [tool, on, say]] of Object.entries(DETAIL_WARN)) {
    const el = $(`#${id}Why`), msg = on(f) && say[A.compat(fam, tool)]?.(archLabel(fam));
    el.hidden = !msg; el.textContent = msg || '';
    if (!$(`#${id}Works`).textContent) $(`#${id}Works`).textContent = A.worksWith(tool, archLabel);
  }
  // The "Then" boxes Fix face / Fix hands are ADetailer too: say so under them when this model type can't use it (never blocks).
  const rec = [f.recFace && 'Fix face', f.recHands && 'Fix hands'].filter(Boolean), rc = A && rec.length ? A.compat(fam, 'adetailer') : '', what = rec.join(' and ');
  const rmsg = rc === 'bad' ? `${what} use${rec.length > 1 ? '' : 's'} ADetailer, which doesn’t work with this model type (${archLabel(fam)}): ${rec.length > 1 ? 'they are' : 'it is'} skipped after each picture. ${rec.length > 1 ? 'They work' : 'It works'} with SD 1.5 and SDXL / Illustrious / NoobAI checkpoints.`
    : rc === 'some' ? `${what} use${rec.length > 1 ? '' : 's'} ADetailer, which usually works with ${archLabel(fam)}, but some people get black or noisy faces.` : '';
  $('#recWhy').hidden = !rmsg; $('#recWhy').textContent = rmsg;
  if (A && !$('#ddWorks').textContent) $('#ddWorks').textContent = `${A.worksWith('daemon', archLabel)} The best detail option for Flux, Krea 2 and Klein.`;
  const ok = coupleOk(f); $('#fcWhy').hidden = ok; $('#fcWhy').textContent = ok ? '' : `Forge Couple works with SD 1.5, SDXL / Illustrious / NoobAI and Anima only, not ${archLabel(f.arch) || 'this model'}, so nothing is sent.`;
  const box = $('#fcPreview'); box.style.setProperty('--w', f.width || 1); box.style.setProperty('--h', f.height || 1);
  let map = []; try { map = coupleMap(f.fcMap); } catch {}
  box.innerHTML = map.map(([x1, x2, y1, y2], i) => `<i style="left:${x1 * 100}%;width:${(x2 - x1) * 100}%;top:${y1 * 100}%;height:${(y2 - y1) * 100}%"><b>${i + 1}</b></i>`).join('');
}

// ---------- one-line summaries for collapsed sections ----------
const off = (on, text) => on ? text : 'Off';
Object.assign(SECTION_SUMMARY, {
  adetailer: f => off(f.ad, AD_TABS.filter((_, i) => f[`ad${i + 1}On`]).map(t => t[0]).join(' + ') || 'no tab on'),
  controlnet: f => { const n = [...Array(CN)].filter((_, i) => f[`cn${i + 1}On`] && (cnImg[i + 1] || mode !== 'txt2img')).length; return off(f.cn, n ? plural(n, 'unit') : 'add an image'); },
  dynprompts: f => off(f.dp, f.dpComb ? 'Every combination' : 'On'),
  script: f => ({ xyz: `X/Y/Z: ${[f.xyzXType, f.xyzYType, f.xyzZType].filter(t => t !== 'Nothing').join(' × ') || 'pick an axis'}`,
    matrix: 'Prompt matrix', file: `Prompts from a list (${plural(f.pfText.split('\n').filter(l => l.trim()).length, 'line')})` })[f.script] || 'None',
  neveroom: f => [f.nooUnet && 'Offload', f.nooVae && 'Tiled VAE'].filter(Boolean).join(' · ') || 'Off',
  spectrum: f => off(f.spectrum, `warmup ${f.spWarmup}`),
  layerdiffuse: f => off(f.ld, 'Transparent'),
  detaildaemon: f => off(f.dd, `amount ${f.ddAmount} · ${f.ddStart}–${f.ddEnd}`),
  couple: f => !coupleOk(f) ? 'Not for this model' : off(f.fc, f.fcMode === 'Advanced' ? 'Advanced regions' : `${f.fcDir === 'Vertical' ? 'Top to bottom' : 'Left to right'}${f.fcBg !== 'None' ? ` · ${f.fcBg.toLowerCase()} for all` : ''}`),
});
