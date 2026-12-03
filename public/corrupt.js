// Broken-picture check. Forge Neo can damage its loaded model in memory (mostly int8 Flux / Krea); from then on every picture
// comes out all black, as rainbow block noise, or as a normal picture with rainbow "glitter" speckles, until Forge restarts.
// The page passes each new picture's RGBA pixels; shrink() averages them down to SIZE px on the long side (the browser's own
// scaling differs between browsers and blurs the glitter away).
// Thresholds come from 46 good pictures (rain, neon, lightning, holographic cosplay, flat cartoon) and 10 broken ones; they sit
// well above every good one, because a false alarm is worse than a miss.
export const SIZE = 192;
export function shrink(px, W, H) {
  const k = Math.min(1, SIZE / Math.max(W, H)), w = Math.max(1, Math.floor(W * k + .5)), h = Math.max(1, Math.floor(H * k + .5));
  const sum = new Float64Array(w * h * 3), cnt = new Uint32Array(w * h), out = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let y = 0; y < H; y++) {
    const row = Math.floor(y * h / H) * w;
    for (let x = 0; x < W; x++) { const o = row + Math.floor(x * w / W), i = (y * W + x) * 4; cnt[o]++; sum[o * 3] += px[i]; sum[o * 3 + 1] += px[i + 1]; sum[o * 3 + 2] += px[i + 2]; }
  }
  for (let o = 0; o < w * h; o++) for (let c = 0; c < 3; c++) out[o * 4 + c] = sum[o * 3 + c] / cnt[o];
  return { px: out, w, h };
}
export function pictureStats(px, w, h) {
  const n = w * h, Y = new Float32Array(n), cb = new Float32Array(n), cr = new Float32Array(n);
  let sum = 0, sq = 0;
  for (let i = 0; i < n; i++) {
    const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2], y = .299 * r + .587 * g + .114 * b;
    Y[i] = y; cb[i] = b - y; cr[i] = r - y; sum += y; sq += y * y;
  }
  const mean = sum / n, std = Math.sqrt(Math.max(0, sq / n - mean * mean));
  // edges: how much brightness and how much colour change from one pixel to the next (right and down)
  let dY = 0, dC = 0, m = 0;
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++, m++) {
    const i = y * w + x, r = i + 1, d = i + w;
    dY += Math.abs(Y[r] - Y[i]) + Math.abs(Y[d] - Y[i]);
    dC += Math.hypot(cb[r] - cb[i], cr[r] - cr[i]) + Math.hypot(cb[d] - cb[i], cr[d] - cr[i]);
  }
  // glitter: 8×8 squares of a mostly greyish area (median colourfulness < 25) that still hold 5+ of 12 hues
  let blocks = 0, glit = 0;
  for (let by = 0; by + 8 <= h; by += 8) for (let bx = 0; bx + 8 <= w; bx += 8, blocks++) {
    const hues = new Array(12).fill(0), ch = [];
    for (let y = by; y < by + 8; y++) for (let x = bx; x < bx + 8; x++) {
      const i = y * w + x, c = Math.hypot(cb[i], cr[i]); ch.push(c);
      if (c > 20) hues[Math.floor((Math.atan2(cr[i], cb[i]) + Math.PI) / (2 * Math.PI) * 12) % 12]++;
    }
    ch.sort((a, b) => a - b);
    if (hues.filter(k => k >= 2).length >= 5 && (ch[31] + ch[32]) / 2 < 25) glit++;
  }
  return { mean, std, dY: dY / (m || 1), dC: dC / (m || 1), glitter: glit / (blocks || 1) };
}
// '' for a normal picture, else 'black', 'rainbow' or 'glitter'. px, w, h: the shrunk picture.
export function brokenLook(px, w, h) {
  const s = pictureStats(px, w, h);
  return s.mean < 8 && s.std < 6 ? 'black' : s.dC > 40 && s.dC > 1.3 * s.dY ? 'rainbow' : s.glitter >= .12 ? 'glitter' : '';
}
if (typeof window !== 'undefined') window.Corrupt = { shrink, brokenLook };
