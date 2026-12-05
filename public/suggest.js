// Forge Studio: suggested tags (Settings → Prompt, off unless switched on). Reads the last tags typed into the prompt, asks
// Danbooru which tags usually go with them (its related-tags list, through server.mjs → danbooru.mjs), and shows them as
// chips under the prompt. A click adds one. Nothing is sent anywhere until the switch is on.
// A module loaded after app.js; uses its helpers ($, esc, store, api).
import { tagKey } from './prompttools.js';
import { tagsToText } from './danbooru.js';

const ASK = 3, SHOW = 12, SKIP_CATS = new Set([1, 5]); // the last 3 tags are asked about; artist and meta tags are never suggested
// The prompt's tags in order (LoRAs, weights and brackets left out), as Danbooru writes them
// one prompt tag as Danbooru writes it: weight and weight brackets gone, escaped brackets plain, underscores
const danTag = t => { let s = t.toLowerCase().replace(/:\s*-?[\d.]+\s*(?=[)\]]|$)/g, '').replace(/[[\]{}]/g, '').trim(); while (s.startsWith('(') && s.endsWith(')')) s = s.slice(1, -1).trim(); return s.replace(/\\([()])/g, '$1').replace(/\s+/g, '_'); };
export const lastTags = (text, n = ASK) => { const seen = new Map(); for (const raw of text.replace(/<[^>]*>/g, ',').split(/[,|\n]/)) { const k = tagKey(raw); if (k) seen.set(k, danTag(raw)); } return [...seen.values()].slice(-n); };
// Merge the related lists: a tag scores the sum of how often it goes with each asked tag; what the prompt has is left out
export function rankRelated(lists, have, show = SHOW) {
  const score = new Map(), cat = new Map();
  for (const list of lists) for (const r of list || []) {
    if (SKIP_CATS.has(r.cat) || have.has(tagKey(r.t))) continue;
    score.set(r.t, (score.get(r.t) || 0) + (r.f || 0)); cat.set(r.t, r.cat);
  }
  return [...score].sort((a, b) => b[1] - a[1]).slice(0, show).map(([t]) => ({ t, cat: cat.get(t) }));
}

if (globalThis.document) setup();

function setup() {
  const box = $('#suggestBox'), ta = $('#prompt'), on = () => store.get('suggest', '0') === '1';
  const cache = new Map(); // tag → related list (this page)
  let seq = 0, timer;
  const related = async t => { if (!cache.has(t)) cache.set(t, api('/studio/danbooru/related?tag=' + encodeURIComponent(t)).catch(() => [])); return cache.get(t); };
  async function refresh() {
    if (!on()) { box.hidden = true; return; }
    const my = ++seq, asked = lastTags(ta.value);
    if (!asked.length) { box.hidden = true; return; }
    const lists = await Promise.all(asked.map(related));
    if (my !== seq) return;
    const have = new Set(ta.value.replace(/<[^>]*>/g, ',').split(/[,|\n]/).map(tagKey).filter(Boolean));
    const out = rankRelated(lists, have);
    box.hidden = !out.length;
    if (out.length) box.innerHTML = `<span class="hint">Often with ${esc(asked.map(t => t.replace(/_/g, ' ')).join(', '))}:</span><span class="chips">${out.map(x => `<button type="button" class="chip${x.cat === 4 ? ' who' : x.cat === 3 ? ' from' : ''}" data-t="${esc(x.t)}" title="Add to the prompt">${esc(x.t.replace(/_/g, ' '))}</button>`).join('')}</span>`;
  }
  ta.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(refresh, 700); });
  box.onclick = e => {
    const b = e.target.closest('[data-t]'); if (!b) return;
    const v = ta.value, end = v.replace(/[,\s]*$/, '');
    ta.value = (end ? end + ', ' : '') + tagsToText([b.dataset.t]);
    ta.dispatchEvent(new Event('input', { bubbles: true })); // the app remembers and redraws its chips from this
  };
  const sw = $('#sSuggest');
  if (sw) { sw.checked = on(); sw.onchange = e => { store.set('suggest', e.target.checked ? '1' : '0'); refresh(); }; }
  if (on()) setTimeout(refresh, 1500);
}
