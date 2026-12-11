// Forge Studio: recipes, the "Then" boxes under Generate. After each new picture, the selected steps run on it in turn (each on the
// picture the step before it made): Fix face, Fix hands, Upscale, Remove background. The boxes are ordinary data-k fields, so
// presets and the remembered form keep them; app.js runs the steps (recipeAfter) and asks this module which are on.
export const STEPS = [['recFace', 'face', 'Fix face'], ['recHands', 'hands', 'Fix hands'], ['recUp', 'up', 'Upscale'], ['recCut', 'cut', 'Remove background']];
export const recipeSteps = f => STEPS.filter(([k]) => f?.[k]).map(([, s]) => s);
export const recipeLabel = f => STEPS.filter(([k]) => f?.[k]).map(([, , l]) => l).join(' → ');


// The saved queue (app.js qSync, server.mjs /studio/queue): what of a waiting job goes to Studio's queue folder. Its onDone follow-up
// is a closure and can't be written: a job that needs one is marked pageOnly (weight tests, sheets, upscales, cutouts, fixes), and
// Manga's panels are known by their kind. → the job without onDone, or null when it stays in this page only.
// ponytail: upscale, cutout and fix jobs are not kept; turn their follow-ups into named steps if that is missed
// An Image → Image job's thumb is its start image (the same string): kept once, and put back on the way in (jobFromDisk).
export const jobForDisk = j => {
  if (!j || j.pageOnly || j.kind === 'manga') return null;
  const { onDone, ...rest } = j; if (rest.thumb && rest.thumb === startOf(rest)) delete rest.thumb;
  return rest;
};
const startOf = j => { const s = j?.body?.payload?.init_images?.[0]; return typeof s === 'string' && s.startsWith('data:image/') ? s : ''; };
export const jobFromDisk = j => j && !j.thumb && startOf(j) ? { ...j, thumb: startOf(j) } : j;
// "Start at": ms from now until the clock next shows hh:mm (today if it is still to come, else tomorrow). null: not a time.
export function dueAt(hhmm, now = new Date()) {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm || ''); if (!m) return null;
  const t = new Date(now); t.setHours(+m[1], +m[2], 0, 0);
  if (t <= now) t.setDate(t.getDate() + 1);
  return t - now;
}

if (globalThis.document) window.Recipe = { steps: recipeSteps, label: recipeLabel, jobForDisk, jobFromDisk, dueAt };
