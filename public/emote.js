// Forge Studio: sticker and emote sizes. Pure helpers for the Cutout tab's "Emote or sticker" block (cutout.js draws with them).

// [name, the sizes it needs (px, square), the biggest file the service takes (bytes)]
export const EMOTES = [['Discord emote', [128], 256e3], ['Discord sticker', [320], 512e3], ['Twitch emote', [112, 56, 28], 1e6], ['Twitch badge', [72, 36, 18], 25e3]];

// The rectangle { x, y, w, h } of the pixels whose alpha is above min, in an RGBA array of w × h; null when there are none, or when
// no pixel is see-through at all (an opaque picture has no cut-out part: its whole box would make a letterboxed emote).
export function alphaBox(data, w, h, min = 8) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1, clear = false;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = data[(y * w + x) * 4 + 3]; if (a <= min) clear = true; else { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
  return x1 < 0 || !clear ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

// Where a part of bw × bh goes in a size × size square with pad percent free on every side: the shape is kept, it is centered (a
// wide subject has free space above and below). Whole numbers; the odd pixel goes to the right and the bottom.
export function fitBox(bw, bh, size, pad) {
  const inner = size * (1 - 2 * Math.min(40, Math.max(0, pad)) / 100), k = inner / Math.max(bw, bh);
  const w = Math.max(1, Math.round(bw * k)), h = Math.max(1, Math.round(bh * k));
  return { x: (size - w) >> 1, y: (size - h) >> 1, w, h };
}

// After background removal: drop specks (solid bits smaller than min pixels, cut off from the rest) and fill pinholes (see-through
// bits smaller than min that do not reach the edge). a: alpha bytes, w by h, changed in place (solid = 128 and up). Returns the filled pixels.
export function tidyAlpha(a, w, h, min = Math.max(16, w * h * 0.001)) {
  const seen = new Uint8Array(w * h), filled = [], stack = [], comp = [];
  for (let s = 0; s < w * h; s++) {
    if (seen[s]) continue;
    const solid = a[s] >= 128; let edge = false; comp.length = 0; stack.push(s); seen[s] = 1;
    while (stack.length) {
      const i = stack.pop(), x = i % w, y = (i - x) / w; comp.push(i);
      if (!x || !y || x === w - 1 || y === h - 1) edge = true;
      const near = (j, ok) => { if (ok && !seen[j] && (a[j] >= 128) === solid) { seen[j] = 1; stack.push(j); } };
      near(i - 1, x > 0); near(i + 1, x < w - 1); near(i - w, y > 0); near(i + w, y < h - 1);
    }
    if (comp.length >= min) continue;
    if (solid) for (const i of comp) a[i] = 0;
    else if (!edge) for (const i of comp) { a[i] = 255; filled.push(i); }
  }
  return filled;
}
