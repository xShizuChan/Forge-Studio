// A LoRA's trigger words from CivitAI: the creator's own list, or when that is empty, what the description says. For downloads, a
// model's page in the CivitAI tab, and "Find trigger words…" in Browse LoRAs (all in civitai.mjs). No files, no requests here: test.mjs.

// ---------- the words in a description ----------
// About one LoRA in four has an empty list on CivitAI, and many of those name the words only in the text. Careful on purpose: it reads lines
// like "Trigger word: xyz" or 触发词：xyz and what stands under such a heading, and stops where a sentence begins. Tried on 2700 pages (Dec 2026):
// where the creator filled in the list too, nine readings in ten agree with it.
const ENT = { nbsp: ' ', lt: '<', gt: '>', quot: '"', apos: "'", amp: '&', ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', ndash: '–', mdash: '—', hellip: '…' };
// CivitAI's HTML as lines of text, `code` kept as such. Single spaces and short lines also keep the patterns below quick on any text.
const linesOf = html => String(html || '').slice(0, 60000).replace(/<(?:br|hr|\/?(?:p|li|h\d|div|tr|td|pre|ul|ol|blockquote))\b[^<>]*>/gi, '\n').replace(/<\/?code\b[^<>]*>/gi, '`').replace(/<[^<>]+>/g, '')
  .replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (m, d, x, n) => { const c = d ? +d : x ? parseInt(x, 16) : 0; return c ? (c < 0x110000 ? String.fromCodePoint(c) : '') : ENT[n?.toLowerCase()] ?? m; })
  .replace(/[\u200b-\u200f\ufeff]/g, '').split('\n').map(l => l.replace(/\s+/g, ' ').trim().slice(0, 3000)).filter(Boolean);
const re = s => new RegExp(s, 'iu');
const LABEL = String.raw`(?:(?:tr?igg?er|activation|activator)s?(?:[ _-]?(?:key ?)?(?:words?|tags?|phrases?|tokens?|prompts?))?(?:\(s\))?|key ?words? to activate(?: (?:the|this) (?:lora|style|character))?|触发(?:关键)?词|觸發詞|トリガー(?:ワード)?|트리거(?: ?워드)?)`;
const LINE = re(String.raw`${LABEL}\s*(?:\([^)]{0,99}\)\s*)?(?:([:：=→为為是]|\b(?:is|are)\b\s*[:：]?)|\s([-–—]))\s*(.*)$`); // the label, what follows it
const FAR = re(String.raw`${LABEL}[^.:：,\x60"“]{0,50}\b(?:is|are)\s*(?=[\x60"“])()()(.*)$`); // "The trigger word you need is “xyz”"
const CJK = re(String.raw`(?:触发(?:关键)?词|觸發詞)()()\s*([@\w][^\u3000-\u9fff，。]*)`);
const HEADING = re(String.raw`^[^\p{L}]*(?:[\p{L}'’&/]+\s+){0,2}${LABEL}(?:\s*[/&|]?\s*${LABEL})?\s*(?:\([^)]{0,99}\))?[^\p{L}\x60"“]*$`), isHead = l => l.length < 120 && HEADING.test(l); // the label alone: the words are below it
const NONE = re(String.raw`\b(?:no|without|not|don['’]?t|doesn['’]?t|isn['’]?t|aren['’]?t|never|none|removed?)\b[^.!?。]{0,40}(?:${LABEL}|\bkey ?words?\b)|(?:无|無|不|没有)[^，。]{0,6}(?:触发|觸發)|トリガー[^。]{0,8}(?:不要|なし)|${LABEL}[^.!?。]{0,20}(?:\bnone\b|\bnot? (?:\w+ )?(?:needed|required|necessary|longer)|无|無|不需要|n/a)`);
const NO = /^\W*(?:none|no|not|n\/a|nothing|无|無|なし|없음)(?![\p{L}\p{N}_])/iu;
const PROSE = /(?:^|\s)(?:the|this|that|these|it|you|your|to|for|with|in|on|and|or|but|if|when|use|used|using|not|no|is|are|was|be|can|will|should|must|may|at|from|same|below|above|depends?|optional|required|needed|see|check|just|only|all|any|none|added?|include[ds]?|weight|strength|version)(?:\s|$)|[的了请請不需]|使用|建议|推荐|可以|版本|[\u3040-\u9fff]{13}/i;
const SETTING = /weight|strength|steps?\b|cfg|sampler|scheduler|negative|resolution|base|model|size|version|clip|权重|强度|采样|步数|负面|反向|^\W*v(?:er)?\.? ?\d/i, NUMBERS = /\b(?:weight|strength|steps?|cfg|sampler|clip)\b\D{0,16}\d/i;
const MARK = /[\s*:：,，、/|+&]*(?:(?:and|or|和)[\s,，、/|+&]*)?(?:`([^`]+)`|“([^”]+)”|"([^"]+)"|「([^」]+)」)/iy;
function pick(s) { // the words in what follows the label; none when it reads like a sentence
  s = s.trim(); const marks = []; // what is quoted or in code at the start counts as it is
  MARK.lastIndex = 0; for (let m; m = MARK.exec(s);) marks.push(m);
  const raw = marks.length ? marks.map(m => m[1] || m[2] || m[3] || m[4]).join(',') // else without a note in brackets, "mika (some game)" stays whole
    : s.replace(/\s*(?<!\\)\(([^()]*)\)/g, (m, x) => PROSE.test(x) || x.split(/\s+/).length > 4 || /\d\.\d|^ex\b|^v\.?\d/i.test(x) ? '' : m).split(/\s[|+–—-]\s|(?<=[^\s.])[.!?](?=\s|$)|[。！；;|]/)[0];
  const out = [];
  for (let w of raw.split(/[,，、\n]/)) {
    w = w.replace(/^[\s"'“”‘’`*:：-]+|(?<![\s"'“”‘’`*:：.])[\s"'“”‘’`*:：.]+$/g, ''); if (!w.includes('(')) w = w.replace(/(?<!\\)\)$/, '');
    if (!/[\p{L}\p{N}]/u.test(w) || /^<lora:|https?:|^\d+[.,]\d/i.test(w)) continue;
    if (w.length > 90 || !marks.length && (PROSE.test(w) || w.split(/\s+/).length > 6)) break; // a sentence from here on
    out.push(w);
  }
  return out;
}
function under(lines, i) { // below a heading: the first line, then one line per "Outfit: words"
  const out = []; let open = true;
  for (const l of lines.slice(i, i + 16)) {
    const nm = /^([^:：`“",，]{1,70})[:：]\s*(.*)$/u.exec(l); if (NONE.test(l) || isHead(l) || (nm ? SETTING.test(nm[1]) : !open || NUMBERS.test(l))) break;
    if (nm && !nm[2]) { open = true; continue; } // "Outfit:" alone: its words are on the next line
    const v = nm ? nm[2] : l, w = pick(v); if (!w.length || out.length && nm && w.length < 3 && !/^[`“"]/.test(v)) break;
    out.push(...w); open = false;
  }
  return out;
}
function read(html) {
  const lines = linesOf(html), found = new Map(), add = w => { const k = w.toLowerCase(); if (!found.has(k)) found.set(k, w); }; let none = false;
  lines.forEach((l, i) => {
    if (NONE.test(l)) { none = true; return; }
    const m = LINE.exec(l) || FAR.exec(l) || CJK.exec(l), v = m?.[3].trim();
    // nothing usable after the label, or a dash and a title ("Trigger Words — Appearance & Official Outfits"): a heading
    if (m ? !/[\p{L}\p{N}]/u.test(v) || isHead(v) || m[2] && !/^[`“"]/.test(v) && /^[^,，(]*\s\S+\s[^,，(]*\S/.test(v) : isHead(l)) under(lines, i + 1).forEach(add);
    else if (m) NO.test(v) ? none = true : pick(v).forEach(add);
  });
  return { words: [...found.values()].slice(0, 60), none };
}
// Each text is HTML, or what this function made of one before; the version's own comes first, and the first one that names words counts.
// → { words, none: the creator says it needs none }
export function saidWords(...texts) {
  let none = false;
  for (const t of texts) { const r = t?.words ? t : read(t); if (r.words.length) return { words: r.words, none: false }; none ||= r.none; }
  return { words: [], none };
}

// ---------- a version's trigger words ----------
// The creator's list, one word or tag each. A <lora:…> in it names the creator's file, not the user's: left out.
export const listed = v => [...new Set((v?.trainedWords || []).flatMap(w => String(w).split(',')).map(w => w.trim()).filter(w => w && !/^<lora:/i.test(w)))];
// v: a version as CivitAI sends it, about: its model's description. from: 'list', 'text' (the description) or '' (no words found)
export function wordsOf(v, about = '') {
  const words = listed(v); if (words.length) return { words, from: 'list', none: false };
  const said = saidWords(v?.description, about); return { ...said, from: said.words.length ? 'text' : '' };
}

// ---------- LoRAs that are here already ----------
// files: [{ file, size, mtime, side, sha }] (server.mjs civitaiModels). cache.files keeps each file's fingerprint, like the update check's, so a
// file is read once. versionsOf(fingerprints) and modelsOf(ids) ask CivitAI, 100 at a time; a file it doesn't know is missing in the
// answer. → [{ f, sha, v: its version or null, words, from, none }], in the files' order
const parts = (list, n = 100) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));
export async function findWords({ files, cache, hash, versionsOf, modelsOf, save = () => {}, progress = () => {}, stopped = () => false }) {
  cache.files ||= {}; const shas = new Map(), vers = new Map(), about = new Map();
  for (const [i, f] of files.entries()) {
    progress(i); if (stopped()) return [];
    const k = f.file.toLowerCase(), was = cache.files[k], c = was?.size === f.size && was.mtime === f.mtime ? was : cache.files[k] = { size: f.size, mtime: f.mtime };
    if (!c.sha) try { c.sha = String(f.side?.sha256 || f.sha || await hash(f.file)).toUpperCase(); save(); } catch { continue; } // can't be read now
    shas.set(f, c.sha);
  }
  progress(files.length);
  for (const part of parts([...new Set(shas.values())])) for (const v of stopped() ? [] : await versionsOf(part)) for (const x of v?.files || []) {
    const s = String(x?.hashes?.SHA256 || '').toUpperCase(), was = vers.get(s); if (s && (!was || !listed(was).length && listed(v).length)) vers.set(s, v); // one file on two pages: the one with a list
  }
  const mine = files.map(f => vers.get(shas.get(f)) || null), ask = mine.filter(v => v && !wordsOf(v).words.length).map(v => v.modelId);
  for (const part of parts([...new Set(ask)])) for (const m of stopped() ? [] : await modelsOf(part)) if (m) about.set(m.id, m.description);
  if (stopped()) return [];
  return files.map((f, i) => ({ f, sha: shas.get(f) || '', v: mine[i], ...wordsOf(mine[i], about.get(mine[i]?.modelId)) }));
}
