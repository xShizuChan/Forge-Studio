// Error messages in plain words. explainError(e) → { title, advice: [..], raw, offline? }; app.js's fail() shows it as a red
// toast that opens the details (raw = what Forge or Studio said, word for word). Messages Studio wrote itself pass through.
const all = (...res) => t => res.every(r => r.test(t));
const OOM = ['Make the picture smaller, or set Batch size to 1.', 'Turn Hires fix off, or lower its scale.', 'Switch on both Never OOM options.', 'Close games and other programs that use the graphics card.'];
// [test(text, status), title, advice, extra fields]. First match wins: the specific ones before the general "model not found".
const RULES = [
  [all(/out of memory|OutOfMemoryError|Allocation on device/i), 'Your graphics card ran out of memory', OOM],
  [(t, st) => st === 502 || /Can't reach Forge|ECONNREFUSED|ECONNRESET|socket hang up/i.test(t), 'Forge isn’t answering',
    ['It is still starting, or it was closed. Studio carries on by itself when it is back.'], { offline: true }],
  [all(/Failed to fetch|NetworkError/i), 'No connection to Studio', ['The page connects again by itself. If it doesn’t, start Forge Studio again (the desktop shortcut).'], { offline: true, studio: true }],
  [all(/Forge 404/), 'This Forge runs without its API', ['Start it with --api (Studio’s launchers do).']],
  [all(/KeyError/, /anima_do_reference/), 'Your Forge is too old for this', ['Changing a picture in words needs a Forge from August 2026 or newer: open Settings → About & updates, press Check now, update Forge, then try again.']],
  [all(/controlnet/i, /not found|missing|unrecognized|no model/i), 'ControlNet has no model that fits', ['Pick a model in the ControlNet unit made for this checkpoint’s type, or switch the unit off.']],
  [all(/sampler|scheduler/i, /not found|bad/i), 'Forge doesn’t know that sampler', ['Pick another one in Sampling.']],
  [all(/upscaler/i, /not found|could not find/i), 'Forge doesn’t know that upscaler', ['Pick another one in Hires fix.']],
  [all(/checkpoint|\.safetensors|model/i, /not found|No such file|Could not find/i), 'Forge can’t find that model', ['Press Refresh in Model, or pick another checkpoint.']],
  // a dead entry left in Forge's loaded-model list after a checkpoint switch: real_model() is None (not callable) or .model is None
  // Forge's loader: a part the model needs was not given (backend/loader.py asserts "You do not have … state dict!")
  [all(/You do not have model state dict/), 'Forge could not read this checkpoint', ['The file may be cut off or not a whole model: download it again, or pick another checkpoint.']],
  [all(/You do not have VAE state dict/), 'This model needs a VAE', ['Open VAE / Text encoder (under Checkpoint), select this model’s VAE, then make the picture again.']],
  [all(/You do not have [\w. ]+ state dict/), 'This model needs its text encoder', ['Open VAE / Text encoder (under Checkpoint), select this model’s text encoder, then make the picture again.']],
  [all(/'NoneType' object (is not callable|has no attribute '(model|real_model)')/), 'Forge got stuck switching models', ['Press Restart in the top bar, then make the picture again.'], { restart: true }],
  [all(/NansException|NaNs/), 'The picture came out empty', ['Try another VAE or a lower CFG.', 'If pictures keep coming out black or as rainbow noise, press Restart in the top bar.']],
  [all(/Unexpected end of JSON|Unexpected token/i), 'Forge sent half an answer', ['It may have restarted in the middle: try again.']],
];
// The readable part of Forge's JSON answer (often cut off by the server): errors, message or detail, else the start.
function readable(t) {
  const at = t.indexOf('{');
  let s; try { const j = JSON.parse(t.slice(at)); s = [j.errors, j.message, j.detail, j.error].find(v => typeof v === 'string' && v.trim()); } catch {}
  if (!s) { const m = /"(?:errors|message|detail)"\s*:\s*"((?:[^"\\]|\\.)+)/.exec(t); if (m) try { s = JSON.parse(`"${m[1]}"`); } catch { s = m[1]; } }
  return (s || t).trim().slice(0, 160);
}
export function explainError(raw) {
  const msg = String(raw?.message ?? raw ?? ''), status = raw?.status;
  // a call passed through to Forge: its own JSON answer is in e.body (api() in app.js). Studio's own { error } is just msg again.
  const { error, ...rest } = raw?.body && typeof raw.body === 'object' ? raw.body : {};
  const body = error !== undefined && error !== msg || Object.values(rest).some(Boolean) ? JSON.stringify(raw.body) : '';
  const text = body ? `${msg}\n${body}` : msg;
  for (const [test, title, advice, extra] of RULES) if (test(text, status)) return { title, advice, raw: text, ...extra };
  if (!/^Forge \d{3}\b/.test(msg) && !body) return { title: msg.slice(0, 160) || 'Something went wrong', advice: [], raw: text }; // Studio's own words
  return { title: 'Forge reported a problem', advice: [readable(text)], raw: text };
}
if (globalThis.window) window.explainError = explainError;
