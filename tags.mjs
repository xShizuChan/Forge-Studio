// Danbooru tag suggestions (GET /studio/tags): the tag list of Forge's tag-autocomplete extension, read once and kept.
// A line is tag,category,count,"alias,alias" (sorted by count). Names stay in one array, the raw lines in another; a line
// is parsed only when it is a hit. Read only: nothing here writes, and nothing from a request becomes a path.
import fs from 'node:fs';

// The fields of one CSV line: "…" may hold commas, and "" inside it is one quote (20 tag names have quotes).
function csv(line) {
  const out = [];
  for (let i = 0; i <= line.length;) {
    if (line[i] !== '"') { const j = line.indexOf(',', i), e = j < 0 ? line.length : j; out.push(line.slice(i, e)); i = e + 1; continue; }
    let v = ''; i++;
    for (;;) {
      const j = line.indexOf('"', i);
      if (j < 0) { v += line.slice(i); i = line.length; break; }
      v += line.slice(i, j);
      if (line[j + 1] === '"') { v += '"'; i = j + 2; } else { i = j + 1; break; }
    }
    out.push(v); i++; // past the comma after the closing quote
  }
  return out;
}
// { t: name, c: category, n: post count, a: [aliases] }
export function parseTagLine(line) {
  const [t = '', c, n, a = ''] = csv(line);
  return { t, c: +c || 0, n: +n || 0, a: a ? a.split(',') : [] };
}
export function indexTags(text) {
  const lines = text.toLowerCase().split(/\r?\n/).filter(Boolean); // Danbooru tags are lower case: no case work per search
  const names = lines.map(l => l.charCodeAt(0) === 34 ? csv(l)[0] : l.slice(0, l.indexOf(',')));
  return { names, lines };
}
// null when the file is missing or unreadable
export const loadTags = file => fs.promises.readFile(file, 'utf8').then(indexTags, () => null);
// Names starting with q (the file is sorted by count), then names containing it, then aliases starting with it.
export function searchTags({ names, lines }, q, limit = 12) {
  const out = [], seen = new Set();
  const add = (i, alias) => { const p = parseTagLine(lines[i]); seen.add(i); out.push({ t: p.t, c: p.c, n: p.n, ...(alias && { alias }) }); return out.length >= limit; };
  for (let i = 0; i < names.length; i++) if (names[i].startsWith(q) && add(i)) return out;
  for (let i = 0; i < names.length; i++) if (!seen.has(i) && names[i].includes(q) && add(i)) return out;
  for (let i = 0; i < lines.length; i++) {
    if (seen.has(i) || !lines[i].includes(q)) continue; // cheap test first, then parse
    const al = parseTagLine(lines[i]).a.find(x => x.startsWith(q));
    if (al && add(i, al)) return out;
  }
  return out;
}
// The request's q as the list spells tags: lower case, underscores for spaces; '' when it is not 2-40 characters.
export const tagQuery = q => { q = String(q ?? '').trim().toLowerCase().replace(/\s+/g, '_'); return q.length >= 2 && q.length <= 40 ? q : ''; };
