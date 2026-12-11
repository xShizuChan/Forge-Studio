// Forge Studio: the user's own watermark (Settings → Saving → My watermark). Pure helpers shared by the page (preview) and
// server.mjs (the copies it makes: exports, clip exports, Discord posts). Saved originals are never marked.

export const MARK_AT = ['tl', 'tc', 'tr', 'ml', 'mc', 'mr', 'bl', 'bc', 'br'];
const num = (v, lo, hi, d) => typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : d;
const txt = (v, n) => typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').slice(0, n) : '';

// The watermark's settings, cleaned: text ≤ 80 characters, font ≤ 60, color #rrggbb, size 2-20 (% of the picture's short side),
// opacity 10-100, position one of the nine, margin 0-10 (% of the short side). sw / sh: the stamp picture's size, when known.
export function stampSpec(raw) {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const side = v => typeof v === 'number' && Number.isInteger(v) && v >= 16 && v <= 4096 ? v : undefined;
  return {
    kind: r.kind === 'image' ? 'image' : 'text', text: txt(r.text, 80), font: txt(r.font, 60) || 'Segoe UI', bold: r.bold === true,
    color: typeof r.color === 'string' && /^#[0-9a-f]{6}$/i.test(r.color) ? r.color.toLowerCase() : '#ffffff',
    size: num(r.size, 2, 20, 6), opacity: num(r.opacity, 10, 100, 70), at: MARK_AT.includes(r.at) ? r.at : 'br', margin: num(r.margin, 0, 10, 2),
    on: { export: r.on?.export === true }, ...(side(r.sw) && side(r.sh) && { sw: r.sw, sh: r.sh }),
  };
}

// Where the stamp (sw × sh pixels) goes on a W × H picture: { tw, th, x, y } in whole pixels. Its height is size % of the short
// side (8 px at least), its width follows the stamp's shape; neither is ever more than 90 % of the picture.
export function markBox(W, H, sw, sh, spec) {
  const s = stampSpec(spec), short = Math.min(W, H);
  let th = Math.max(8, Math.round(short * s.size / 100)), tw = Math.round(th * sw / sh);
  if (tw > 0.9 * W) { tw = Math.floor(0.9 * W); th = Math.round(tw * sh / sw); }
  if (th > 0.9 * H) { th = Math.floor(0.9 * H); tw = Math.round(th * sw / sh); }
  tw = Math.max(1, tw); th = Math.max(1, th);
  const m = Math.round(short * s.margin / 100), [v, h] = s.at;
  const x = h === 'l' ? m : h === 'r' ? W - tw - m : Math.round((W - tw) / 2), y = v === 't' ? m : v === 'b' ? H - th - m : Math.round((H - th) / 2);
  return { tw, th, x: Math.max(0, Math.min(W - tw, x)), y: Math.max(0, Math.min(H - th, y)) };
}
