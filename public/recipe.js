// Forge Studio: recipes, the "Then" boxes under Generate. After each new picture, the selected steps run on it in turn (each on the
// picture the step before it made): Fix face, Fix hands, Upscale, Remove background. The boxes are ordinary data-k fields, so
// presets and the remembered form keep them; app.js runs the steps (recipeAfter) and asks this module which are on.
export const STEPS = [['recFace', 'face', 'Fix face'], ['recHands', 'hands', 'Fix hands'], ['recUp', 'up', 'Upscale'], ['recCut', 'cut', 'Remove background']];
export const recipeSteps = f => STEPS.filter(([k]) => f?.[k]).map(([, s]) => s);
export const recipeLabel = f => STEPS.filter(([k]) => f?.[k]).map(([, , l]) => l).join(' → ');

if (globalThis.document) window.Recipe = { steps: recipeSteps, label: recipeLabel };
