// Forge Studio: after a model file is renamed (Settings → Models), the places that name it follow. Shared by server.mjs (presets,
// saved prompts, character cards, poses), the page (the form) and test.mjs. Pure functions, no DOM, no files.
// r: { kind: 'ckpt' | 'lora' | 'vae' | 'te', was, now } as server.mjs answers (models.mjs planRename).

// <lora:NAME…> tags whose name (spaces around it aside) is exactly was. Weight and any further :parts stay as typed.
export const renameLoras = (text, was, now) =>
  text.replace(/(<lora:)([^:>]+)(?=(?::[^>]*)?>)/gi, (m, head, name) => name.trim() === was ? head + name.replace(name.trim(), () => now) : m);
const same = (a, b) => a.replace(/\//g, '\\').toLowerCase() === b.replace(/\//g, '\\').toLowerCase();
const CKPT = ['checkpoint', 'hrCheckpoint', 'refinerCheckpoint'], MODS = ['modules', 'hrModules'];
// A renamed copy of v (any JSON value); key: the property v sits under. v itself is never changed.
export function renameIn(v, r, key) {
  if (typeof v === 'string') {
    if (r.kind === 'ckpt') return CKPT.includes(key) && same(v, r.was) ? r.now : v;
    if (r.kind === 'lora') return key === 'lora' && v.trim() === r.was ? r.now : renameLoras(v, r.was, r.now);
    return v;
  }
  if (Array.isArray(v)) return v.map(x => r.kind !== 'ckpt' && r.kind !== 'lora' && MODS.includes(key) && typeof x === 'string' && same(x, r.was) ? r.now : renameIn(x, r, key));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, renameIn(x, r, k)]));
  return v;
}
if (typeof window !== 'undefined') window.Rename = { renameIn };
