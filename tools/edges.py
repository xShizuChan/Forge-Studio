# Forge Studio: a cleaner cutout (smartselect.py's "remove"). The background remover's model says roughly where the character is; on a
# plain background the colors say it exactly: how much of each pixel at the edge is character, small gaps the model missed (between the
# legs, under an arm), loose strands of hair. The background's color is taken out of the edge pixels, so no rim is left around the hair.
# Where the background is not plain, or the character has its color (a white shirt on white), the model's outline stays as it is.
# Run it by itself (Forge's Python: tools\edges.py) for a check on a drawn figure.
import numpy as np, cv2

MOST = 6e6  # pixels worked on; a bigger picture is done smaller and its outline enlarged (memory: about 150 bytes a pixel)
KER = np.ones((3, 3), np.uint8)


def ramp(x, a, b): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def disk(r): return cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
def u8(b): return b.astype(np.uint8)
def grow(b, r): return cv2.dilate(u8(b), disk(r)).astype(bool)


def spread(img, ok):
    """img where ok, spread smoothly into the rest (a pyramid: every level fills in what the finer one has no color for)"""
    a, k, up = img * ok[..., None], ok.astype(np.float32), []
    while min(k.shape) > 3:
        up.append((a, k)); a, k = cv2.pyrDown(a).reshape(-1, (k.shape[1] + 1) // 2, a.shape[2]), cv2.pyrDown(k)
        a = a / np.maximum(k, .25)[..., None]; k = np.minimum(k * 4, 1)
    out = a / np.maximum(k, 1e-3)[..., None]
    for a, k in reversed(up): out = a + cv2.pyrUp(out, dstsize=k.shape[::-1]).reshape(a.shape) * (1 - k)[..., None]
    return out


def flood(seed, limit, n):
    """seed grown into limit, at most n pixels far"""
    out = seed
    for i in range(n):
        nxt = np.minimum(cv2.dilate(out, KER), limit)
        if i % 8 == 7 and np.abs(nxt - out).max() < .02: break
        out = nxt
    return out


def pinholes(solid, least):
    """see-through spots smaller than least that do not reach the picture's edge, as a list of (box, spot)"""
    n, lab, st, _ = cv2.connectedComponentsWithStats(u8(~solid), connectivity=4); h, w = solid.shape; out = []
    for i in range(1, n):
        x, y, bw, bh, area = st[i]
        if area < least and x and y and x + bw < w and y + bh < h: s = np.s_[y:y + bh, x:x + bw]; out.append((s, lab[s] == i))
    return out


def refine(C, M, least):
    """C: the picture (0 to 1, a margin around the character), M: the model's outline (0 to 1), changed in place -> its colors and its outline"""
    h, w = M.shape; long = max(h, w); px = lambda f, low: max(low, round(long * f)); R = px(.03, 8); holes = pinholes(M > .5, least)
    known = M < .04
    for s, spot in holes: known[s][spot] = False
    known = cv2.erode(u8(known), disk(px(.002, 2))).astype(bool); odd = ok = known
    if known.sum() >= R * R:
        # the background's color everywhere, thin strands left out
        med = cv2.medianBlur((np.clip(spread(C, known), 0, 1) * 255 + .5).astype(np.uint8), px(.006, 4) * 2 + 1).astype(np.float32) / 255
        odd = known & (np.abs(C - med).max(2) > .035); ok = known & ~grow(odd, 1)
    if known.sum() < R * R or not ok.any(): return C, M
    soft = cv2.GaussianBlur(np.where(ok[..., None], C, med), (0, 0), 1.2)

    # How well it can be told from a little farther away: that is how much it can be trusted under the edge
    ring = ok & ~cv2.erode(u8(known), disk(px(.012, 6))).astype(bool); edgy = known & ~cv2.erode(u8(known), disk(px(.02, 8))).astype(bool)
    miss = np.abs(C - spread(soft, ok & ~ring)).max(2); box = lambda x: cv2.blur(x.astype(np.float32), (4 * R + 1, 4 * R + 1))
    noise = np.sqrt(np.maximum(cv2.GaussianBlur(spread((miss * miss)[..., None], ring)[..., 0], (0, 0), R), 0)) if ring.any() else np.ones_like(M)
    crowd = spread((box(odd & edgy) / np.maximum(box(edgy), 1e-3))[..., None], edgy)[..., 0]
    plain = (1 - ramp(crowd, .15, .35)) * (1 - ramp(noise, .015, .04)); tol = np.clip(2.5 * noise, .014, .05)
    B = spread(soft, ok); D = np.abs(C - B).max(2)
    for s, spot in holes:
        if np.median(D[s][spot]) > .06 and np.median(plain[s][spot]) > .5: M[s][spot] = 1  # not the background's color: the model overlooked a bit of the character
    solid = M > .5; deep = cv2.distanceTransform(u8(solid), cv2.DIST_L2, 5); far = cv2.distanceTransform(u8(~solid), cv2.DIST_L2, 5)

    # Parts in the background's own color (or its shade) that the model calls character: a gap it missed, or a white shirt on white?
    lum = (C * B).sum(2) / np.maximum((B * B).sum(2), 1e-3); shade = np.abs(C - B * lum[..., None]).max(2)
    dim = u8(((D < tol) | ((lum > .88) & (lum < 1.04) & (shade < .012))) & solid); gap = np.zeros((h, w), bool); halo = px(.009, 6)
    n, lab, st, _ = cv2.connectedComponentsWithStats(cv2.morphologyEx(dim, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8)), connectivity=4)
    found = []
    for i in np.unique(lab[(deep > halo) & (lab > 0)]):
        x, y, bw, bh, area = st[i]
        if area >= px(.003, 3) ** 2: s = np.s_[max(0, y - 5):y + bh + 5, max(0, x - 5):x + bw + 5]; found.append((s, lab[s] == i, area, M[s][lab[s] == i].mean()))
    rare = sum(area for _, _, area, sure in found if sure >= .8) < solid.sum() * .02  # a face in front of a wall in the color of skin is no gap
    for s, spot, _, sure in found:
        rim = grow(spot, 4) & ~grow(spot, 3); c = B[s][spot].mean(0); sharp = (D[s][rim] > .1).mean() if rim.any() else 0
        gap[s][spot] |= sure < .8 or (rare and sharp > .7 and np.median(D[s][spot]) < .045 and c.max() - c.min() > .05 and c.max() > .4)
    if gap.any(): core = cv2.erode(u8(gap), KER).astype(bool); B = spread(np.where(core[..., None], C, soft), ok | core); D = np.abs(C - B).max(2)
    # Character in the background's color close by: no telling from color, so the model keeps the word there
    inner = (M > .9) & (deep > 3) & ~grow(gap, 3); plain = plain * (1 - ramp(box((D < np.maximum(tol, .05)) & inner) / np.maximum(box(inner), 1e-3), .04, .2))

    # How much of each pixel is character: on the line from the background's color to the character's, taken from around and from a little further in
    sure = cv2.erode(u8((M > .9) & (D > .1)), disk(px(.0015, 1))).astype(bool); F = spread(C, sure) if sure.any() else C
    def on(f):  # -> on the far side of the background, how much, how badly the pixel fits on that line
        d = f - B; p = ((C - B) * d).sum(2) / np.maximum((d * d).sum(2), 1e-4); a = np.clip(p, 0, 1); return p < 0, a, np.abs(C - B - a[..., None] * d).max(2) / (D + .06)
    over, a, bad = on(F); near, off = np.minimum(D / .1, 1), np.full_like(a, .25)
    sm = cv2.GaussianBlur(M, (0, 0), px(.004, 2)); gx, gy = cv2.Sobel(sm, cv2.CV_32F, 1, 0), cv2.Sobel(sm, cv2.CV_32F, 0, 1)
    g = np.maximum(np.hypot(gx, gy), 1e-5) * 1216 / long; gx /= g; gy /= g; yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    for k in (1.5, 3, 5):
        f = cv2.remap(C, xx + gx * k, yy + gy * k, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE); _, ak, bk = on(f)
        fine = (np.abs(f - B).max(2) > D * .9) & (bk < off); near = np.where(fine, ak, near); off = np.where(fine, bk, off)
    a = a + (near - a) * ramp(bad, .12, .3)
    need = np.where(C > B, (C - B) / np.maximum(1 - B, .02), (B - C) / np.maximum(B, .02)).max(2)  # less than this can't give that color
    over &= (D < .065) & grow(D > .3, px(.002, 2))  # resizing leaves a line next to a strong edge that is brighter than the background
    a = np.where((D < tol) | over, 0, np.clip(np.maximum(a, need), 0, 1))
    n, lab = cv2.connectedComponents(cv2.dilate(u8(odd), KER))
    if n > 1: runs = np.zeros(n, bool); runs[np.unique(lab[(far > R) & (lab > 0)])] = True; a = np.where(~solid & runs[lab], 0, a)  # a line that runs on into the background is no hair

    # Background is only what hangs together with the background (a pale spot inside the character stays); a loose strand hangs on the character
    seed = ((known & ~odd) | gap | (~solid & (D < tol))).astype(np.float32); al = 1 - flood(seed, np.maximum(1 - a, seed), 2 * R)
    # Where it runs deeper into the character than the model is ever off, there was no edge to see: the model keeps the word around there
    by = grow(gap, 4); leak = solid & (al < .6) & (deep > halo * 1.3); n, lab = cv2.connectedComponents(u8(leak | by))
    if n > 1: ends = np.zeros(n, bool); ends[np.unique(lab[by])] = True; ends[0] = False; leak &= ~ends[lab]  # the narrow end of a gap
    if leak.any(): plain = plain * (1 - np.clip(cv2.blur(cv2.dilate(leak.astype(np.float32), disk(halo * 3)), (2 * halo + 1, 2 * halo + 1)), 0, 1))
    loose = flood(np.where(solid, al, 0).astype(np.float32), al, 2 * R) * (1 - ramp(far, R * .5, R))
    al = np.where(solid, al, np.where(M > .04, loose, loose * (1 - ramp(crowd, .05, .12))))
    al = M + (al - M) * plain; al = np.clip((al - .03) / .9, 0, 1)
    # Its color without the background's, as far as that is known
    q = al[..., None]; un = np.clip((C - (1 - q) * B) / np.maximum(q, .05), 0, 1)
    return np.where(q >= 1, C, C + (F + (un - F) * ramp(q, .05, .4) - C) * plain[..., None]), al


def rough(rgba, mask):
    """only the model's outline"""
    out = rgba.copy(); out[..., 3] = (rgba[..., 3].astype(np.uint16) * mask + 127) // 255; out[out[..., 3] == 0] = 0; return out


def cutout(rgba, mask):
    """the picture (height, width, 4) and the model's outline (height, width), both 0 to 255 -> the picture without its background"""
    H, W = mask.shape; out = rgba.copy(); own = rgba[..., 3]; least = max(16, H * W * .001)
    if (own < 250).sum() >= least: return rough(rgba, mask)  # see-through already: it keeps its own edges
    out[..., 3] = mask; ys, xs = np.nonzero(mask > 10)
    if len(ys):
        m = 3 * max(8, round(max(H, W) * .03)); cut = np.s_[max(0, ys.min() - m):ys.max() + m + 1, max(0, xs.min() - m):xs.max() + m + 1]
        C, M = rgba[cut][..., :3], mask[cut]; h, w = M.shape; k = min(1, (MOST / (h * w)) ** .5)
        if k < 1: size = (max(1, round(w * k)), max(1, round(h * k))); C, M = cv2.resize(C, size, interpolation=cv2.INTER_AREA), cv2.resize(M, size, interpolation=cv2.INTER_AREA)
        col, al = refine(C.astype(np.float32) / 255, M.astype(np.float32) / 255, least * k * k)
        if k < 1:
            col, al = cv2.resize(col.astype(np.float32), (w, h), interpolation=cv2.INTER_LINEAR), np.clip(cv2.resize(al.astype(np.float32), (w, h), interpolation=cv2.INTER_CUBIC), 0, 1)
            big = rgba[cut][..., :3].astype(np.float32) / 255; col = col + (big - col) * ramp(al, .9, 1)[..., None]
        out[cut] = np.dstack([np.clip(col, 0, 1), al]) * 255 + .5
    n, lab, st, _ = cv2.connectedComponentsWithStats(u8(out[..., 3] > 20), connectivity=8)  # specks that hang on nothing go
    small = st[:, 4] < least; small[0] = False
    if small.any() and not small[1:].all(): out[..., 3][small[lab]] = 0
    out[..., 3] = np.minimum(out[..., 3], own); out[out[..., 3] == 0] = 0; return out  # programs that ignore the see-through part would show the old background


if __name__ == "__main__":  # a dark figure in front of a wall: two legs with a narrow gap, a strand of hair, a button; the model's outline is blurred, without gap or strand
    H, W, S = 600, 400, 4; big = np.zeros((H * S, W * S), np.uint8); P = lambda *p: [int(v * S) for v in p]; full = np.full((H, W), 255, np.uint8)
    skin = (.74, .67, .69); cv2.ellipse(big, P(200, 150), P(80, 90), 0, 0, 360, 255, -1); cv2.rectangle(big, P(140, 200), P(260, 560), 255, -1); body = big.copy()
    cv2.rectangle(big, P(197, 440), P(204, 556), 0, -1); cv2.line(big, P(262, 100), P(274, 88), 255, 5); small = lambda b: cv2.resize(b, (W, H), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    A = small(big); model = cv2.GaussianBlur(small(body), (0, 0), 3); mask = (model * 255).astype(np.uint8); figure = np.full((H, W, 3), (.12, .1, .14), np.float32); pink = (.86, .76, .78); white = (.97, .97, .97)
    def on(wall): return ((figure * A[..., None] + wall * (1 - A[..., None])) * 255 + .5).astype(np.uint8)
    pic = on(np.zeros((H, W, 3), np.float32) + pink - np.linspace(0, .06, H, dtype=np.float32)[:, None, None]); got = cutout(np.dstack([pic, full]), mask); al = got[..., 3] / 255
    assert al[500, 200] < .05, "the gap between the legs is cut out"
    assert al[91, 271] > .6 > .3 > model[91, 271], "the strand of hair stays"
    edge = grow((A > .02) & (A < .98), 6); assert np.abs(al - A)[edge].mean() < .02 < .15 < np.abs(model - A)[edge].mean(), "the edge fits better than the model's"
    assert got[..., :3][(al > .3) & (al < .95) & (A > .1)].max(1).mean() < 90, "no pink rim"
    assert not got[al == 0].any(), "nothing of the wall is left in the file"
    cv2.ellipse(figure, (200, 300), (14, 9), 0, 0, 360, skin, -1); assert cutout(np.dstack([on(np.array(pink, np.float32)), full]), mask)[300, 200, 3] == 255, "a shadow on skin, a shade of the wall, stays"
    cv2.circle(figure, (200, 300), 9, white, -1); shirt = cutout(np.dstack([on(np.array(white, np.float32)), full]), mask)[..., 3]; assert shirt[300, 200] == 255, "a white button on white stays"
    see = np.dstack([pic, full]); see[:, :150, 3] = 0; assert (cutout(see, mask)[..., 3] == np.where(see[..., 3] > 0, mask, 0)).all(), "a see-through picture keeps its own edges"
    busy = on(cv2.resize(np.random.default_rng(1).random((H // 10, W // 10, 3), np.float32), (W, H), interpolation=cv2.INTER_NEAREST))
    b = cutout(np.dstack([busy, full]), mask); assert np.abs(b[..., :3].astype(int) - busy)[b[..., 3] > 0].mean() < 2, "a busy background: the picture's own colors"
    b = b[..., 3] / 255; assert np.abs(b - np.clip((model - .03) / .9, 0, 1)).mean() < .01, "a busy background: the model's outline"
    MOST = 9e4; al = cutout(np.dstack([pic, full]), mask)[..., 3] / 255; assert al[500, 200] < .3 and al[250, 160] == 1, "a big picture, done smaller"
    for empty in (0, 255): assert (cutout(np.dstack([pic, full]), np.full((H, W), empty, np.uint8))[..., 3] == empty).all(), "nothing found, or all of it"
    print("ok")
