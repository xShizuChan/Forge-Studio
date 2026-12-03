// Gallery filters (Gallery → Filters): which pictures a set of choices lets through. Pure functions, no DOM (test.mjs); app.js uses them as window.GalFilter.
// A choice set f is { model, lora, mode, shape, date }: '' means any. model is modelOf(h); lora is a lower-case tag name.
import { findLoras } from './prompttools.js';

export const BLANK = { model: '', lora: '', mode: '', shape: '', date: '' };
export const DAYS = { today: 1, week: 7, month: 30 }; // date choices: this many calendar days, today included
export const active = f => Object.values(f).filter(Boolean).length;
export const modelOf = h => String(h.model || '').replace(/\s*\[[0-9a-f]{6,12}\]$/i, '').trim(); // the checkpoint as chosen, without Forge's [hash]
export const loraNames = h => { const seen = new Set(); return findLoras(h.prompt || '').map(t => t.name.trim()).filter(n => n && !seen.has(n.toLowerCase()) && seen.add(n.toLowerCase())); }; // one per name (any case), as first typed
export const shapeOf = size => { if (!size) return ''; const r = size[0] / size[1]; return r > 1.05 ? 'landscape' : r < 0.95 ? 'portrait' : 'square'; }; // size: [w, h] or null when unknown
export const since = (key, now = new Date()) => DAYS[key] ? new Date(now.getFullYear(), now.getMonth(), now.getDate() - DAYS[key] + 1).getTime() : 0; // local midnight that many days back

// size: the picture's [w, h] or null. now: for tests.
export function match(h, f, size, now = new Date()) {
  return (!f.model || modelOf(h) === f.model) && (!f.mode || (h.mode || 'txt2img') === f.mode) && (!f.shape || shapeOf(size) === f.shape)
    && (!f.lora || loraNames(h).some(n => n.toLowerCase() === f.lora)) && (!f.date || Date.parse(h.time) >= since(f.date, now));
}
// How many pictures each choice has: { model, lora, mode, shape }, each a Map of value → { label, n }.
export function tally(history, sizeOf) {
  const t = { model: new Map(), lora: new Map(), mode: new Map(), shape: new Map() };
  const add = (m, v, label = v) => { if (v) m.set(v, { label: m.get(v)?.label ?? label, n: (m.get(v)?.n || 0) + 1 }); };
  for (const h of history) {
    add(t.model, modelOf(h)); add(t.mode, h.mode || 'txt2img'); add(t.shape, shapeOf(sizeOf(h)));
    for (const n of loraNames(h)) add(t.lora, n.toLowerCase(), n);
  }
  return t;
}
if (typeof window !== 'undefined') window.GalFilter = { BLANK, active, match, tally };
