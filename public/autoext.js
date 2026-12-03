// Panels for extensions Studio has no panel of its own for ("Other extensions" in the settings panel), made from
// Forge's /sdapi/v1/script-info. Pure functions; extensions.js builds the fields and sends what they say.
// Also: which detail tools (ADetailer, Hires fix, Detail Daemon) work with which model type (COMPAT, at the end).

// Always-on scripts that are part of Forge's own form (or need pictures the form can't give): never shown.
export const SKIP = ['extra options', 'sampler', 'seed', 'refiner', 'imagestitch integrated', 'agent scheduler'];
export const slugOf = name => String(name).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'x';
// Field key of argument i (the section's own switch is ext_<slug>).
export const argKey = (slug, i) => `ext_${slug}_${i}`;

// One entry per always-on script with arguments whose name starts with none of known (Studio's own panels) nor SKIP.
// t2i / i2i: the script as Forge lists it for Text → Image and for Image → Image (either may be missing).
export function autoScripts(info, known) {
  const out = new Map(), skip = [...known, ...SKIP];
  for (const s of Array.isArray(info) ? info : []) {
    if (!s?.is_alwayson || typeof s.name !== 'string' || !s.args?.length || skip.some(k => s.name.startsWith(k))) continue;
    const e = out.get(s.name) || { name: s.name, slug: slugOf(s.name), t2i: null, i2i: null };
    e[s.is_img2img ? 'i2i' : 't2i'] = s; out.set(s.name, e);
  }
  const seen = new Set(); // two names that make the same slug: the second gets a number
  return [...out.values()].map(e => { let s = e.slug, n = 2; while (seen.has(s)) s = `${e.slug}_${n++}`; seen.add(s); return { ...e, slug: s }; });
}
// How an argument is shown: 'switch', 'select', 'slider' (a number with both limits), 'number', 'text', or null when the
// form can't show it (a picture, a list, an empty value): then Forge's default is sent.
export function argKind(a) {
  const v = a?.value;
  if (typeof v === 'boolean') return 'switch';
  if (Array.isArray(a.choices) && a.choices.length && ['string', 'number'].includes(typeof v)) return 'select';
  if (typeof v === 'number') return Number.isFinite(a.minimum) && Number.isFinite(a.maximum) ? 'slider' : 'number';
  if (typeof v === 'string') return 'text';
  return null;
}
// The first argument is the script's own on/off when it is a switch named like one: the section's switch stands for it.
export const isEnable = (s, a, i) => i === 0 && typeof a?.value === 'boolean' && (/enable|active|integrated/i.test(a.label || '') || String(a.label || '').toLowerCase() === s.name);

// The args Forge gets for script s, in its order: each field's value (f: readForm()), else Forge's default.
export function autoArgs(s, f, slug) {
  return s.args.map((a, i) => {
    if (isEnable(s, a, i)) return true;
    const kind = argKind(a), v = f[argKey(slug, i)];
    if (!kind || v === undefined) return a.value;
    if (kind === 'switch') return !!v;
    if (kind === 'select') return a.choices.find(c => String(c) === String(v)) ?? (String(v) === String(a.value) ? a.value : String(v));
    if (kind === 'slider' || kind === 'number') return v === '' || !Number.isFinite(+v) ? a.value : +v;
    return String(v);
  });
}

// Which detail tools work with which model type (Forge's type keys), from tests on a real PC and GitHub issues.
// ok: works · some: usually works, some people get bad pictures · bad: breaks. A type or tool not listed: not tested.
const FINE = { adetailer: 'ok', hires: 'ok', daemon: 'ok' }, FLUXY = { adetailer: 'bad', hires: 'bad', daemon: 'ok' };
export const COMPAT = { sd: FINE, xl: FINE, anima: { ...FINE, adetailer: 'some' }, flux: FLUXY, krea: FLUXY, klein: FLUXY,
  qwen: { adetailer: 'bad', daemon: 'ok' }, zit: { daemon: 'ok' }, lumina: { daemon: 'ok' } };
export const compat = (fam, tool) => COMPAT[fam]?.[tool] || '';
// The "Works with" line of a tool; label(type key) gives its name.
export function worksWith(tool, label) {
  const by = s => Object.keys(COMPAT).filter(a => COMPAT[a][tool] === s).map(label).join(', ');
  const [ok, some, bad] = ['ok', 'some', 'bad'].map(by);
  if (!some && !bad && ok.split(', ').length === Object.keys(COMPAT).length) return 'Works with: every model type.';
  return `Works with: ${ok}${some ? `, and usually ${some}` : ''}.${bad ? ` Not with ${bad}.` : ''}`;
}

if (typeof window !== 'undefined') window.AutoExt = { SKIP, slugOf, argKey, autoScripts, argKind, isEnable, autoArgs, compat, worksWith };
