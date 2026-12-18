// Forge Studio: what is in a picture, as plain math. Tags from the WD14 Tagger and from a prompt, how alike two tag lists are,
// a small look-alike fingerprint (difference hash), duplicate groups and which picture of a group to keep, captions for a LoRA
// dataset. Pure functions, used by the server (picindex.mjs) and the page (pics.js); tested in test.mjs.

// A tag as trainers and the search write it: long_hair → long hair, but not ^_^ or :d (short or letterless tags are faces).
const plainTag = t => t.length <= 3 || !/[a-z]/i.test(t) ? t : t.replace(/_/g, ' ');
const fold = t => String(t).toLowerCase().replace(/_/g, ' ').replace(/\s+/g, ' ').trim();

// The tagger's answer ({ tag: { name: score } }) as tag names, surest first, at most max, none below min.
export function tagList(caption, max = 40, min = 0.35) {
  return Object.entries(caption?.tag || {}).filter(([, v]) => v >= min).sort((a, b) => b[1] - a[1]).slice(0, max).map(([t]) => plainTag(t));
}

// A dataset caption: "trigger, tag, tag…". No tag twice, the trigger not again as a tag, the dropped ones left out (long_hair and
// "(long hair:1.2)" count as long hair), at most max tags after the trigger.
export function captionOf(tags, { trigger = '', drop = [], max = 40 } = {}) {
  const key = t => fold(t).replace(/:\s*-?[\d.]+\s*(?=[)\]]|$)/g, '').replace(/[()[\]{}\\]/g, '').trim();
  const t0 = String(trigger).trim(), seen = new Set([key(t0), ...drop.map(key)].filter(Boolean)), out = [];
  for (const t of tags) {
    const k = key(t); if (!k || seen.has(k)) continue;
    seen.add(k); out.push(String(t).trim());
    if (out.length >= max) break;
  }
  return [t0, ...out].filter(Boolean).join(', ');
}

// A prompt's own comma parts as plain tags: <lora:…> out, (smile:1.2) → smile, weight brackets out (an escaped \( \) is part of
// the tag and stays), BREAK out, no tag twice.
export function promptAsTags(prompt) {
  const out = [], seen = new Set();
  for (let p of String(prompt || '').replace(/<[^>]*>/g, ',').split(/[,|\n]/)) {
    p = p.replace(/\\\(/g, '\u0001').replace(/\\\)/g, '\u0002').replace(/:\s*-?[\d.]+\s*(?=[)\]]|$)/g, '').replace(/[()[\]{}]/g, '')
      .replace(/\u0001/g, '(').replace(/\u0002/g, ')').replace(/\s+/g, ' ').trim();
    if (!p || p === 'BREAK') continue;
    p = plainTag(p);
    if (!seen.has(fold(p))) { seen.add(fold(p)); out.push(p); }
  }
  return out;
}

// How alike two tag lists are: shared tags / all tags (0 to 1), case and underscores aside.
export function jaccard(a, b) {
  const A = new Set([...a].map(fold)), B = new Set([...b].map(fold));
  if (!A.size && !B.size) return 0;
  let n = 0; for (const t of A) if (B.has(t)) n++;
  return n / (A.size + B.size - n);
}
// rows: [{ file, tags }]. The n most alike to tags, best first (equal scores keep their order), none below min.
export function similarTo(tags, rows, n = 200, min = 0.25) {
  return rows.map((r, i) => ({ file: r.file, score: jaccard(tags, r.tags), i })).filter(r => r.score >= min)
    .sort((a, b) => b.score - a.score || a.i - b.i).slice(0, n).map(({ file, score }) => ({ file, score }));
}

// Style DNA (PNG Info): which checkpoints and LoRAs made the gallery pictures most like these tags. rows: [{ tags, model, loras }].
// The top most alike at or above min are kept; each checkpoint and LoRA gets their likeness added up. has(kind, name): still
// installed ('ckpt' / 'lora'); the others are left out before the lists are cut to 3 checkpoints and 5 LoRAs.
// → { used (pictures kept), checkpoints: [{ name, n (pictures), share (0 to 1 of all likeness) }], loras: [same] }, best first.
export function styleDna(tags, rows, { top = 30, min = 0.12, has = () => true } = {}) {
  const kept = rows.map((r, i) => ({ r, s: jaccard(tags, r.tags || []), i })).filter(x => x.s >= min).sort((a, b) => b.s - a.s || a.i - b.i).slice(0, top);
  const sum = kept.reduce((t, x) => t + x.s, 0);
  const tally = (kind, names, max) => {
    const m = new Map();
    for (const x of kept) for (const name of names(x.r)) {
      const k = String(name || '').trim().toLowerCase(); if (!k) continue;
      const e = m.get(k) || m.set(k, { name: String(name).trim(), n: 0, score: 0, seen: -1 }).get(k);
      if (e.seen !== x.i) { e.seen = x.i; e.n++; e.score += x.s; } // a name twice in one picture counts once
    }
    return [...m.values()].filter(e => has(kind, e.name)).sort((a, b) => b.score - a.score || b.n - a.n).slice(0, max).map(({ name, n, score }) => ({ name, n, share: sum ? score / sum : 0 }));
  };
  return { used: kept.length, checkpoints: tally('ckpt', r => [r.model], 3), loras: tally('lora', r => r.loras || [], 5) };
}
// Tags that say how a picture is made, not what it shows.
export const STYLE_TAGS = ['monochrome', 'greyscale', 'sketch', 'lineart', 'watercolor', 'oil painting', 'traditional media', 'pixel art', 'chibi', 'realistic',
  'photorealistic', '3d', 'flat color', 'cel shading', 'anime coloring', 'pastel colors', 'limited palette', 'high contrast', 'vibrant colors', 'muted color',
  'soft lighting', 'dramatic lighting', 'backlighting', 'rim lighting', 'cinematic lighting', 'depth of field', 'bokeh', 'film grain', 'chromatic aberration',
  'bloom', 'lens flare', 'glowing', 'dark', 'night', 'sunset', 'golden hour', 'retro artstyle', 'painterly', 'thick outlines', 'neon lights'];
const styleKey = t => fold(t).replace(/ /g, ''); // back_lighting, Back lighting and backlighting are one
const STYLE = new Map(STYLE_TAGS.map(t => [styleKey(t), t]));
// The style tags among tags, each once, in their order, as STYLE_TAGS writes them; at most max.
export function styleWords(tags, max = 10) {
  const out = [];
  for (const t of tags) { const w = STYLE.get(styleKey(t)); if (w && !out.includes(w)) out.push(w); if (out.length >= max) break; }
  return out;
}

// Difference hash: w × h gray values (row by row) → one bit per neighbor pair (left darker than right), 64 bits as 16 hex characters.
export function dhash(gray, w = 9, h = 8) {
  let hex = '', nib = 0, bits = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w - 1; x++) {
    nib = nib << 1 | (gray[y * w + x] < gray[y * w + x + 1] ? 1 : 0);
    if (++bits === 4) { hex += nib.toString(16); nib = 0; bits = 0; }
  }
  return hex;
}
const pop = n => { n -= n >>> 1 & 0x55555555; n = (n & 0x33333333) + (n >>> 2 & 0x33333333); return ((n + (n >>> 4) & 0x0f0f0f0f) * 0x01010101) >>> 24; };
const HEX16 = /^[0-9a-f]{16}$/;
// Bits that differ between two hashes (64 when either is not a hash).
export function hamming(a, b) {
  if (!HEX16.test(a) || !HEX16.test(b)) return 64;
  return pop((parseInt(a.slice(0, 8), 16) ^ parseInt(b.slice(0, 8), 16)) >>> 0) + pop((parseInt(a.slice(8), 16) ^ parseInt(b.slice(8), 16)) >>> 0);
}

// rows: [{ dh, … }]. Groups (two or more rows) whose hashes differ by max bits at most, joined through each other (a~b and b~c is
// one group); skip(a, b) true keeps that pair apart. Groups in the order of their first row.
// ponytail: compares every pair, fine to about 10,000 pictures; bucket by hash prefix beyond that
export function nearGroups(rows, max = 6, skip = () => false) {
  const up = rows.map((_, i) => i), top = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  const halves = rows.map(r => HEX16.test(r.dh) ? [parseInt(r.dh.slice(0, 8), 16), parseInt(r.dh.slice(8), 16)] : null);
  for (let i = 0; i < rows.length; i++) {
    const a = halves[i]; if (!a) continue;
    for (let j = i + 1; j < rows.length; j++) {
      const b = halves[j]; if (!b) continue;
      if (pop((a[0] ^ b[0]) >>> 0) + pop((a[1] ^ b[1]) >>> 0) <= max && !skip(rows[i], rows[j])) up[top(j)] = top(i);
    }
  }
  const groups = new Map();
  rows.forEach((r, i) => { const t = top(i); if (!groups.has(t)) groups.set(t, []); groups.get(t).push(r); });
  return [...groups.values()].filter(g => g.length > 1);
}

// The picture of a group to keep: a favorite, then one in an album, then a saved one, then more pixels, then the older one.
export function keeper(group) {
  const px = h => (h.w || 0) * (h.h || 0);
  return [...group].sort((a, b) => !!b.fav - !!a.fav || !!b.albums?.length - !!a.albums?.length || (b.saved !== false) - (a.saved !== false)
    || px(b) - px(a) || String(a.time).localeCompare(String(b.time)))[0];
}

// The tagger model to use, out of what the extension lists (as PNG Info picks it): a v3 ViT model, else any WD one, else the first.
export const pickTagger = (all = []) => [/wd.*vit.*v3/i, /wd.*v3/i, /wd/i].map(re => all.find(m => re.test(m))).find(Boolean) || all[0] || '';
