// Cull (app.js): go through pictures one at a time and keep or reject each. Only marks in page memory: nothing is deleted
// or saved until the summary's Apply. Undo steps back through every decision, a changed mind included.
export function makeCull(n) {
  const mark = Array(n).fill(''), done = [];
  return {
    mark,
    decide(i, v) { done.push([i, mark[i]]); mark[i] = v; },
    undo() { const d = done.pop(); if (!d) return -1; mark[d[0]] = d[1]; return d[0]; }, // the picture to show again
    next(i) { for (let k = 1; k <= n; k++) { const j = (i + k) % n; if (!mark[j]) return j; } return -1; }, // undecided, after i, wrapping
    counts() { const keep = mark.filter(m => m === 'keep').length, reject = mark.filter(m => m === 'reject').length; return { keep, reject, left: n - keep - reject }; },
  };
}
if (typeof window !== 'undefined') window.Cull = { makeCull };
