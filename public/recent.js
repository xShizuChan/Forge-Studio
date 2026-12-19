// Recent prompts: the prompt and negative as typed ({a|b} slots included), newest first, at most 20. The page keeps two
// lists: the stored one (browser storage "recent") and, in incognito, one in page memory. They are only merged for showing,
// so an incognito prompt can never reach storage with a later normal one.
export const MAX = 20;
const same = (a, b) => a.prompt === b.prompt && (a.negative || '') === (b.negative || '');
// The same prompt and negative again moves that entry to the top.
export const addRecent = (list, e) => [e, ...list.filter(x => !same(x, e))].slice(0, MAX);
export const mergeRecent = (stored, mem) => [...stored, ...mem].sort((a, b) => b.at - a.at).filter((e, i, all) => all.findIndex(x => same(x, e)) === i).slice(0, MAX);
// The × on one entry: that prompt and negative go from the list.
export const removeRecent = (list, e) => list.filter(x => !same(x, e));
if (typeof window !== 'undefined') window.Recent = { addRecent, mergeRecent, removeRecent };
