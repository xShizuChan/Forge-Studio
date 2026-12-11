// Forge Studio: Danbooru browser (server side). Proxies Danbooru's public JSON API (posts by tags, tag autocomplete) and its
// picture files, so the page never talks to danbooru.donmai.us itself (no cross-origin trouble, no referer). Node stdlib only,
// nothing is stored. Without an account Danbooru allows two search tags at once: the rating filter counts as one, so with two
// tags of the user's the rating is filtered here instead (that page can come out thinner).
import https from 'node:https';

const SITE = 'https://danbooru.donmai.us/';
const SAFE = new Set(['g', 's']); // general and sensitive: what SFW shows (like CivitAI's PG / PG-13)
const TAG_LIMIT = 2;

// ---------- pure helpers (test.mjs) ----------
export function allowedUrl(u) {
  try {
    const x = new URL(u);
    if (x.protocol !== 'https:' || x.username || x.password || (x.port && x.port !== '443')) return false;
    const h = x.hostname.toLowerCase();
    return h === 'donmai.us' || h.endsWith('.donmai.us');
  } catch { return false; }
}
// The search Danbooru gets: the user's words (space separated, at most TAG_LIMIT; a word with ~ or - or order: counts too),
// the sort, and the rating when there is room for it. { tags, filter }: filter = ratings to keep here when the rating didn't fit.
export function searchFor(query, sort = '', sfw = true) {
  const words = String(query || '').trim().toLowerCase().split(/\s+/).filter(Boolean).filter(w => !/^rating:/.test(w)).slice(0, TAG_LIMIT);
  const tags = [...words];
  if (sort && !words.some(w => w.startsWith('order:'))) tags.push(sort); // order:… is free: it is not a tag to Danbooru
  const room = words.length < TAG_LIMIT;
  if (sfw && room) tags.push('rating:g,s');
  return { tags: tags.join(' '), filter: sfw && !room ? [...SAFE] : null, dropped: words.length < String(query || '').trim().split(/\s+/).filter(Boolean).length };
}
// A post as the page shows it; null for one with no picture (banned, or gold only)
export function slimPost(p) {
  if (!p?.preview_file_url || !p.id) return null;
  const split = s => String(s || '').split(' ').filter(Boolean);
  return { id: p.id, w: p.image_width, h: p.image_height, ext: p.file_ext, rating: p.rating, score: p.score, fav: p.fav_count, source: p.source || '',
    preview: p.preview_file_url, sample: p.large_file_url || p.file_url, file: p.file_url || p.large_file_url, video: /^(mp4|webm|zip)$/.test(p.file_ext),
    tags: { artist: split(p.tag_string_artist), copyright: split(p.tag_string_copyright), character: split(p.tag_string_character), general: split(p.tag_string_general), meta: split(p.tag_string_meta) } };
}

// A wiki page's DText as plain words for a tip: the opening paragraph only (it stops at the first heading or list after it), links and
// square tags turned into their words, cut at a word end so it is max characters at most (with a … when cut). Empty → ''.
export function wikiSummary(body, max = 280) {
  const keep = [];
  for (const raw of String(body ?? '').replace(/\r/g, '').split('\n')) {
    const line = raw.trim();
    if (!line) { if (keep.length) keep.push(''); continue; }
    if (/^h[1-6]\.\s/.test(line)) { if (keep.some(Boolean)) break; continue; } // a heading ends the paragraph; one before any text is just dropped
    const item = /^\*+\s+(.*)$/.exec(line);
    if (item && keep.some(Boolean)) break;
    keep.push(item ? item[1] : line);
  }
  let t = keep.join(' ')
    .replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, '$2').replace(/\[\[([^\]]*)\]\]/g, (_, a) => a.replace(/#.*$/, '').replace(/_/g, ' '))
    .replace(/"([^"]+)":(?:\[[^\]]*\]|\S+)/g, '$1').replace(/\{\{([^}]*)\}\}/g, (_, a) => a.replace(/_/g, ' '))
    .replace(/\[\/?[a-z]+(?:=[^\]]*)?\]/gi, '').replace(/\s+/g, ' ').trim();
  if (t.length > max) {
    const cut = t.slice(0, max - 1), sp = cut.lastIndexOf(' ');
    t = (sp > 0 ? cut.slice(0, sp) : cut).replace(/[\s,;:.\-]+$/, '') + '…';
  }
  return t;
}

// ---------- requests ----------
function get(u, hops = 0) {
  return new Promise((ok, bad) => {
    if (!allowedUrl(u)) return bad(new Error('Not a Danbooru address'));
    const req = https.get(u, { headers: { 'user-agent': 'ForgeStudio/1.0', accept: '*/*' } }, res => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        res.resume();
        if (hops >= 5) return bad(new Error('Too many redirects'));
        let next; try { next = new URL(res.headers.location, u).href; } catch { return bad(new Error('Danbooru sent a bad redirect')); }
        return get(next, hops + 1).then(ok, bad);
      }
      ok(res);
    });
    req.on('error', bad);
    req.setTimeout(30000, () => req.destroy(new Error('Danbooru did not answer in time')));
  });
}
async function getJson(u) {
  const res = await get(u), chunks = [];
  for await (const c of res) chunks.push(c);
  const text = Buffer.concat(chunks).toString('utf8');
  if (res.statusCode === 429) throw Object.assign(new Error('Danbooru asks to slow down: wait a moment'), { code: 429 });
  if (res.statusCode >= 400) { let why = ''; try { why = JSON.parse(text).message; } catch {} throw Object.assign(new Error(why || `Danbooru answered ${res.statusCode}`), { code: 502, status: res.statusCode }); }
  return JSON.parse(text);
}
const cache = new Map(); // url → { at, value }, a few minutes
async function cached(u, ttl = 3e5) {
  const c = cache.get(u); if (c && Date.now() - c.at < ttl) return c.value;
  const value = await getJson(u); cache.set(u, { at: Date.now(), value });
  if (cache.size > 200) cache.delete(cache.keys().next().value);
  return value;
}

// ---------- routes under /studio/danbooru/ (server.mjs). JSON back, or true when the answer was streamed ----------
export async function route(url, req, res) {
  const p = url.pathname.slice('/studio/danbooru/'.length), q = url.searchParams;
  if (p === 'posts') {
    const page = Math.max(1, Math.min(1000, +q.get('page') || 1)), s = searchFor(q.get('tags'), q.get('sort') || '', q.get('nsfw') !== '1');
    const r = await cached(`${SITE}posts.json?${new URLSearchParams({ tags: s.tags, limit: '40', page: String(page) })}`);
    const items = (Array.isArray(r) ? r : []).map(slimPost).filter(Boolean).filter(x => !s.filter || s.filter.includes(x.rating));
    return { items, more: Array.isArray(r) && r.length >= 40, dropped: s.dropped, filtered: !!s.filter };
  }
  if (p === 'tags') { // autocomplete while typing a search
    const word = String(q.get('q') || '').trim().toLowerCase().slice(0, 80); if (word.length < 2) return [];
    const r = await cached(`${SITE}autocomplete.json?${new URLSearchParams({ 'search[query]': word, 'search[type]': 'tag_query', limit: '10' })}`, 36e5);
    return (Array.isArray(r) ? r : []).map(t => ({ t: t.value, n: t.post_count || 0, cat: t.category })).filter(t => t.t);
  }
  if (p === 'related') { // tags that often go with one tag (suggest.js)
    const tag = String(q.get('tag') || '').trim().toLowerCase().slice(0, 100); if (!tag) return [];
    const r = await cached(`${SITE}related_tag.json?${new URLSearchParams({ query: tag, limit: '30' })}`, 36e5);
    return (r?.related_tags || []).map(x => ({ t: x.tag?.name, cat: x.tag?.category, n: x.tag?.post_count || 0, f: x.frequency || 0 })).filter(x => x.t && x.t !== tag);
  }
  if (p === 'wiki') { // what a tag means (hover in a post, or the suggestion list when its switch is on): the wiki page's opening, one general picture
    const tag = String(q.get('tag') || '').trim().toLowerCase();
    if (!/^\S{1,100}$/.test(tag)) throw Object.assign(new Error('Not a tag'), { code: 400 });
    let page; try { page = await cached(`${SITE}wiki_pages/${encodeURIComponent(tag)}.json`, 864e5); } catch (e) { if (e.status === 404) return { none: true }; throw e; }
    const text = wikiSummary(page?.body); if (!text) return { none: true };
    let example = ''; try { const r = await cached(`${SITE}posts.json?${new URLSearchParams({ tags: `${tag} rating:g`, limit: '1' })}`, 864e5); example = slimPost(r?.[0])?.preview || ''; } catch {} // no picture is fine
    return { tag, text, other: (Array.isArray(page.other_names) ? page.other_names : []).slice(0, 5), example };
  }
  if (p === 'image') { // a picture file, streamed through (only Danbooru's hosts)
    const u = q.get('u') || '';
    if (!allowedUrl(u)) { res.writeHead(404, { 'content-type': 'application/json' }); res.end('{"error":"not found"}'); return true; }
    const up = await get(u);
    if (up.statusCode >= 400) { up.resume(); res.writeHead(up.statusCode === 404 ? 404 : 502, { 'content-type': 'application/json' }); res.end('{"error":"Danbooru has no such file"}'); return true; }
    res.writeHead(200, { 'content-type': up.headers['content-type'] || 'application/octet-stream', 'cache-control': 'max-age=3600', ...(up.headers['content-length'] && { 'content-length': up.headers['content-length'] }) });
    up.pipe(res); up.on('error', () => res.destroy()); res.on('close', () => up.destroy());
    return true;
  }
  return null;
}
