"""
World art for the runner, built from the painted originals next door:
owl flap, snowballs, trail, sky, clouds and mountains.

  python -I build.py [owl|balls|trail|sky ...]     (no name: everything)

Reads ../../public/art/runner/*.png|webp and writes WebP files to
../../public/art/runner/world/.
"""
import math
import os
import sys
from multiprocessing import Pool

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.normpath(os.path.join(HERE, "..", "..", "public", "art", "runner"))
OUT = os.path.join(SRC, "world")
NAVY = (13, 33, 66)
RNG = np.random.default_rng(7)


def load(name):
    return Image.open(os.path.join(SRC, name)).convert("RGBA")


def save(im, name, quality=88):
    path = os.path.join(OUT, name)
    im.save(path, "WEBP", quality=quality, method=5, alpha_quality=95)
    print(name, im.size, os.path.getsize(path) // 1024, "KB")


def arr(im):
    return np.asarray(im).astype(np.float32)


def img(a):
    return Image.fromarray(a.clip(0, 255).astype(np.uint8), "RGBA")


def smooth(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


def fblur(a, r):
    """Gaussian-like blur of a 2D float array (three box passes; Pillow only blurs 8-bit)."""
    n = max(1, int(r * 0.94)) * 2 + 1
    for axis in (0, 1) * 3:
        pad = [(0, 0), (0, 0)]
        pad[axis] = (n // 2 + 1, n // 2)
        c = np.cumsum(np.pad(a.astype(np.float64), pad, mode="edge"), axis=axis)
        hi, lo = (slice(n, None), slice(None)), (slice(None, -n), slice(None))
        a = (c[hi] - c[lo]) / n if axis == 0 else (c[:, n:] - c[:, :-n]) / n
    return a.astype(np.float32)


# ------------------------------------------------------------------ owl

# One drawing, cut into body, near wing and far wing (source px of
# owl-flap-up.png). A flap seen from the side is the wing flipping about its
# shoulder line, so each frame scales the wings vertically from up to down.
NEAR = [(462, 452), (440, 428), (395, 335), (360, 280), (180, 135), (50, -5), (-5, -5), (-5, 540), (235, 566), (312, 572), (345, 548), (440, 500)]
FAR = [(722, 372), (790, 300), (960, 150), (995, 150), (995, 560), (760, 625), (632, 634), (640, 590), (664, 586), (700, 560), (730, 510), (744, 450), (738, 400)]
NEAR_AT, FAR_AT = (452, 482), (712, 470)
# (near wing height, far wing height, wing reach, body lift px)
FLAP = [(1.0, 1.0, 1.0, 0), (0.78, 0.84, 1.06, -8), (0.3, 0.42, 1.12, -20), (-0.34, -0.26, 1.12, -26), (-0.66, -0.6, 1.02, -20), (-0.5, -0.48, 0.9, -6), (0.28, 0.2, 0.86, 8), (0.72, 0.66, 0.92, 8)]
OWL_SCALE = 0.42
OWL_BODY = (515, 535)  # the middle of the head and chest: sits on the middle of the hit box


def poly_mask(size, pts):
    k = 3
    m = Image.new("L", (size[0] * k, size[1] * k), 0)
    ImageDraw.Draw(m).polygon([(x * k, y * k) for x, y in pts], fill=255)
    return m.resize(size, Image.LANCZOS)


def owl():
    src = load("owl-flap-up.png")
    alpha = src.getchannel("A")
    near_m, far_m = poly_mask(src.size, NEAR), poly_mask(src.size, FAR)
    near, far, body = src.copy(), src.copy(), src.copy()
    near.putalpha(ImageChops.multiply(alpha, near_m))
    far.putalpha(ImageChops.multiply(alpha, far_m))
    body.putalpha(ImageChops.multiply(alpha, ImageChops.invert(ImageChops.lighter(near_m, far_m))))
    # drop loose slivers of wing outline the cut left behind
    lab, _ = components(np.asarray(body.getchannel("A").resize((src.width // 3, src.height // 3))) > 40)
    keep = np.bincount(lab[lab > 0]).argmax() == lab
    keep = Image.fromarray((keep * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5)).resize(src.size)
    body.putalpha(ImageChops.multiply(body.getchannel("A"), keep))
    # the back the near wing used to cover: fur, with an ink edge
    patch = Image.new("RGBA", src.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(patch)
    back = [(500, 352), (462, 400), (436, 452), (392, 508), (330, 560), (284, 604), (330, 640), (440, 600), (520, 500)]
    d.polygon(back, fill=(243, 243, 245, 255))
    d.line(back[:6], fill=(14, 16, 26, 255), width=11, joint="curve")
    patch.alpha_composite(body)
    body = patch

    pad = 170
    W, H = src.width + 2 * pad, src.height + 2 * pad
    fw, fh = round(W * OWL_SCALE), round(H * OWL_SCALE)

    def wing(part, at, hy, reach, under):
        """The wing with its height scaled by hy and its span by reach about the shoulder."""
        hy = math.copysign(max(0.16, abs(hy)), hy)
        ax, ay = at
        # output (x, y) -> source
        coef = (1 / reach, 0, ax - (ax + pad) / reach, 0, 1 / hy, ay - (ay + pad) / hy)
        out = part.transform((W, H), Image.AFFINE, coef, Image.BICUBIC)
        a = arr(out)
        if under:  # the underside, in shade
            a[..., :3] *= np.array([0.86, 0.9, 0.97])
        return img(a)

    frames = []
    for hn, hf, reach, lift in FLAP:
        f = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        far_w = wing(far, FAR_AT, hf, reach, True)
        near_w = wing(near, NEAR_AT, hn, reach, hn < 0)
        f.alpha_composite(far_w)
        b = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        b.paste(body, (pad, pad))
        f.alpha_composite(b)
        f.alpha_composite(near_w)
        f = ImageChops.offset(f, 0, lift)
        frames.append(f.resize((fw, fh), Image.LANCZOS).transpose(Image.FLIP_LEFT_RIGHT))
    sheet = Image.new("RGBA", (fw * 4, fh * 2), (0, 0, 0, 0))
    for i, f in enumerate(frames):
        sheet.paste(f, ((i % 4) * fw, (i // 4) * fh))
    save(sheet, "owl-flap.webp")
    ox = 1 - (OWL_BODY[0] + pad) / W
    oy = (OWL_BODY[1] + pad) / H
    print(f"  owl frame {fw}x{fh} origin {ox:.4f},{oy:.4f} chest+head height {435 * OWL_SCALE / fh:.4f} of the frame")


# ------------------------------------------------------------- snowballs

BALL = 288


def balls():
    src = load("snowball.png").resize((BALL * 2, BALL * 2), Image.LANCZOS)
    n = BALL * 2
    a = arr(src)[..., :3]
    yy, xx = np.mgrid[0:n, 0:n]
    r = np.hypot(xx - n / 2 + 0.5, yy - n / 2 + 0.5) / (n / 2)
    # take the painted light out, so the surface can turn under a fixed one
    inside = (r < 0.93).astype(np.float32)
    w = fblur(inside, 46)
    flat = np.zeros_like(a)
    for c in range(3):
        lo = fblur(a[..., c] * inside, 46) / np.maximum(w, 1e-3)
        flat[..., c] = a[..., c] / np.maximum(lo, 1) * (232, 240, 250)[c]
    # push the painted rim out past the edge: repeat the inner colours there
    rim = r > 0.9
    s = np.where(rim, 0.9 / np.maximum(r, 1e-3) * 0.985, 1.0)
    sy = np.clip(((yy - n / 2) * s + n / 2).astype(int), 0, n - 1)
    sx = np.clip(((xx - n / 2) * s + n / 2).astype(int), 0, n - 1)
    flat = flat[sy, sx]
    disc = smooth((1.0 - r) * n / 2 / 1.5 + 0.5)

    def surface(base, extra=None):
        im = img(np.dstack([base, np.full((n, n), 255.0)]))
        if extra:
            extra(im)
        out = arr(im)
        out[..., 3] = disc * 255
        return img(out).resize((BALL, BALL), Image.LANCZOS)

    def ice(im):
        """Shards of blue trail ice caught in the snow."""
        d = ImageDraw.Draw(im)
        for cx, cy, size, turn in [(200, 170, 62, 0.3), (380, 260, 74, 2.0), (230, 400, 66, 4.1), (420, 440, 40, 1.1)]:
            pts = [(cx + size * k * math.cos(turn + t), cy + size * k * math.sin(turn + t)) for t, k in [(0, 1), (1.3, 0.55), (2.6, 0.9), (3.9, 0.5), (5.2, 0.7)]]
            d.polygon(pts, fill=(92, 160, 226, 255))
            d.polygon([pts[0], pts[1], (cx, cy)], fill=(176, 218, 250, 255))
            d.polygon([pts[2], pts[3], (cx, cy)], fill=(58, 118, 196, 255))
            d.line(pts + [pts[0]], fill=NAVY + (255,), width=6, joint="curve")

    def packed(im):
        """Rolled layers, with a pine sprig picked up on the way."""
        d = ImageDraw.Draw(im)
        pts = []
        for i in range(260):
            t = i / 259 * 2.55 * math.tau
            rad = 24 + 236 * i / 259
            pts.append((n / 2 + rad * math.cos(t), n / 2 + rad * math.sin(t)))
        d.line(pts, fill=(158, 186, 222, 255), width=13, joint="curve")
        d.line([(x - 3, y - 6) for x, y in pts], fill=(255, 255, 255, 255), width=7, joint="curve")
        x0, y0, x1, y1 = 330, 400, 450, 280
        for i in range(1, 9):
            u = i / 9
            x, y = x0 + (x1 - x0) * u, y0 + (y1 - y0) * u
            q = 44 * (1 - 0.6 * u)
            for ex, ey in ((x + q, y + q * 0.25), (x - q * 0.25, y - q)):
                d.line([(x, y), (ex, ey)], fill=NAVY + (255,), width=13)
                d.line([(x, y), (ex, ey)], fill=(48, 118, 92, 255), width=7)
        d.line([(x0, y0), (x1, y1)], fill=(92, 62, 42, 255), width=9)

    save(surface(flat), "ball-a.webp")
    save(surface(flat[:, ::-1], ice), "ball-b.webp")
    save(surface(np.rot90(flat, 1).copy(), packed), "ball-c.webp")

    # the fixed light: from the upper right, blue shade down the slope side,
    # and the ink edge
    dx, dy = (xx - n / 2) / (n / 2), (yy - n / 2) / (n / 2)
    lit = np.hypot(dx - 0.34, dy + 0.42)
    shade = smooth((lit - 0.62) / 0.95)
    glow = smooth((0.55 - lit) / 0.55)
    edge = smooth((r - 0.952) * n / 2 / 2.2)
    out = np.zeros((n, n, 4), np.float32)
    out[..., :3] = np.array([52, 104, 178])
    out[..., 3] = 168 * shade
    out[glow > 0] = np.dstack([np.full((n, n, 3), 255.0), 120 * glow])[glow > 0]
    for c in range(3):
        out[..., c] = out[..., c] * (1 - edge) + NAVY[c] * edge
    out[..., 3] = np.maximum(out[..., 3], 255 * edge) * disc
    save(img(out).resize((BALL, BALL), Image.LANCZOS), "ball-light.webp")

    # snow pushed up ahead of the ball (it rolls to the left)
    pw, ph, k = 260, 90, 3
    im = Image.new("RGBA", (pw * k, ph * k), (0, 0, 0, 0))
    lumps = [(28, 74, 17), (58, 62, 25), (96, 54, 31), (136, 62, 27), (172, 70, 21), (206, 77, 15), (234, 82, 9)]
    d = ImageDraw.Draw(im)
    for grow, col in ((3.2, (120, 164, 214, 255)), (0, (226, 238, 250, 255))):
        for x, y, q in lumps:
            d.ellipse([(x - q - grow) * k, (y - q - grow) * k, (x + q + grow) * k, (y + q + grow) * k], fill=col)
    for x, y, q in lumps:
        d.ellipse([(x - q * 0.62) * k, (y - q * 0.86) * k, (x + q * 0.86) * k, (y + q * 0.4) * k], fill=(255, 255, 255, 255))
    a = arr(im.resize((pw, ph), Image.LANCZOS))
    a[..., 3] *= smooth((ph - np.arange(ph)) / 16)[:, None]
    save(img(a), "ball-plow.webp")


# ----------------------------------------------------------------- trail


def trail():
    src = arr(load("trail.png"))
    h, w = src.shape[:2]
    R, G, B, A = (src[..., i] for i in range(4))
    # pink left over from the cut-out: red and blue both well above green
    pink = (np.minimum(R, B) - G > 6) | (A < 250)
    band = np.zeros_like(pink)
    band[:9] = band[-6:] = True
    bad = pink & band
    rgb = src[..., :3].copy()
    top = np.array([243, 249, 255], np.float32)
    rgb[:12][bad[:12]] = top
    # the first clean row of each column, carried up so the top edge is plain snow
    rgb[:7] = 0.35 * rgb[7:8] + 0.65 * top
    rgb[-7:] = rgb[-8:-7]
    # twice the size, crisper, with a wavy top edge of its own
    K = 2
    wide = np.concatenate([rgb[:, -40:], rgb, rgb[:, :40]], 1)
    big = Image.fromarray(wide.clip(0, 255).astype(np.uint8)).resize(((w + 80) * K, h * K), Image.LANCZOS)
    big = big.filter(ImageFilter.UnsharpMask(2.4, 90, 2))
    a = np.asarray(big).astype(np.float32)[:, 40 * K : (40 + w) * K]
    H, W = a.shape[:2]
    x = np.arange(W) / W * math.tau
    wave = 5 + 1.7 * np.sin(3 * x + 0.4) + 1.2 * np.sin(8 * x + 2.0) + 0.8 * np.sin(19 * x)
    y = np.arange(H)[:, None]

    def lay(col, cover):
        nonlocal a
        cover = np.clip(cover, 0, 1)[..., None]
        a = a * (1 - cover) + np.array(col, np.float32) * cover

    # drifts: long soft ridges, blue below the crest and white along it
    snow_rows = 62 * K
    for cx, cy, half, amp, k in [(0.07, 34, 210, 9, 0.5), (0.24, 72, 260, 11, 0.55), (0.41, 40, 170, 8, 0.45), (0.56, 84, 230, 10, 0.5), (0.72, 48, 280, 12, 0.55), (0.9, 78, 190, 9, 0.5)]:
        d = (np.arange(W) - cx * W + W / 2) % W - W / 2
        f = np.clip(1 - (d / half) ** 2, 0, 1)
        crest = cy - amp * f ** 1.5 + 3 * np.sin(d / 37)
        below = (y - crest) / 17
        lay((186, 212, 240), k * f * np.where(below > 0, np.exp(-below * 1.5), 0) * smooth((snow_rows - y) / 14))
        lay((255, 255, 255), 0.9 * f * np.exp(-(((y - crest + 2.5) / 2.2) ** 2)))
    # the lit lip of the trail, then a thin blue line so the edge reads
    lay((255, 255, 255), smooth(1 - np.abs(y - wave - 8) / 6) * 0.8)
    lay((128, 170, 220), smooth(1 - np.abs(y - wave - 1.4) / 2.4))
    alpha = smooth((y - wave) / 1.6 + 0.5) * 255
    out = np.dstack([a, np.broadcast_to(alpha, (H, W))])
    im = img(out)
    # glints on the ice
    d = ImageDraw.Draw(im)
    for _ in range(26):
        gx, gy, q = RNG.uniform(24, W - 24), RNG.uniform(86 * K, 190 * K), RNG.uniform(5, 13)
        for vx, vy in ((q, 0), (0, q)):
            t = q * 0.13
            d.polygon([(gx - vx, gy - vy), (gx - t, gy + t), (gx + vx, gy + vy), (gx + t, gy - t)], fill=(255, 255, 255, 235))
    # The scene repeats this image, and smoothing would bleed a solid last row
    # into the first one as a hairline above the snow.
    im.paste((0, 0, 0, 0), (0, H - 2, W, H))
    save(im, "trail.webp", 86)
    print(f"  trail surface row {float(wave.mean()):.1f} of {H}")


# --------------------------------------------------------- sky, mountains


def components(mask):
    """Label 4-connected blobs of a boolean mask (small helper, no scipy)."""
    lab = np.zeros(mask.shape, np.int32)
    n = 0
    H, W = mask.shape
    for sy, sx in zip(*np.nonzero(mask)):
        if lab[sy, sx]:
            continue
        n += 1
        lab[sy, sx] = n
        stack = [(sy, sx)]
        while stack:
            y, x = stack.pop()
            for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
                if 0 <= ny < H and 0 <= nx < W and mask[ny, nx] and not lab[ny, nx]:
                    lab[ny, nx] = n
                    stack.append((ny, nx))
    return lab, n


def skyline_cut(im, thresh, soft, gap=None):
    """Alpha for the mountains: what differs from the painted sky gradient and joins the bottom edge."""
    a = arr(im)[..., :3]
    H, W = a.shape[:2]
    sky = np.median(a[: H // 4], axis=1)
    rows = np.arange(H)
    fit = np.stack([np.polyval(np.polyfit(rows[: H // 4], sky[:, c], 1), np.minimum(rows, H * 0.62)) for c in range(3)], 1)
    if gap:  # columns of open sky that reach down to the horizon: the true sky there
        x0, x1, y1 = gap
        col = np.median(a[:, x0:x1], axis=1)
        col[y1:] = col[y1]
        fit = np.stack([fblur(np.repeat(col[:, c : c + 1], 3, 1), 6)[:, 0] for c in range(3)], 1)
    diff = np.abs(a - fit[:, None]).max(2)
    small = np.asarray(Image.fromarray(diff.astype(np.float32)).resize((W // 2, H // 2), Image.BILINEAR)) > thresh
    small[-2:] = True
    lab, _ = components(small)
    keep = lab == lab[-1, 0]
    # everything under the skyline is mountain, haze included
    keep = np.maximum.accumulate(keep, axis=0)
    m = Image.fromarray((keep * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC).filter(ImageFilter.GaussianBlur(soft))
    return np.asarray(m).astype(np.float32), diff


def mirror(im):
    out = Image.new(im.mode, (im.width * 2, im.height))
    out.paste(im, (0, 0))
    out.paste(im.transpose(Image.FLIP_LEFT_RIGHT), (im.width, 0))
    return out


def mountains(which):
    if which == "mid":
        im = load("mountains-mid.png")
        m, _ = skyline_cut(im, 30, 0.7)
        top = 200
    else:
        im = load("mountains-far.png")
        m, _ = skyline_cut(im, 11, 1.0, gap=(585, 625, 540))
        top = 250
    a = arr(im)
    if which == "far":  # painted snow dots: smooth them out of the rock
        soft = arr(im.filter(ImageFilter.MedianFilter(11)))
        lum, sl = a[..., :3].mean(2), soft[..., :3].mean(2)
        dot = np.asarray(Image.fromarray(((lum - sl > 14) * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5))) > 0
        small_white = dot & (sl < 236)
        a[small_white] = soft[small_white]
    a[..., 3] = m
    out = img(a).crop((0, top, im.width, im.height))
    save(mirror(out), f"{which}.webp", 84)


def cloud_and_sky():
    # clouds: puffs with a lit top and a flat blue base
    k = 3
    shapes = [
        [(60, 74, 26), (96, 54, 36), (140, 44, 42), (184, 60, 32), (218, 76, 22)],
        [(44, 78, 20), (78, 62, 30), (116, 66, 26), (150, 78, 18)],
        [(50, 80, 22), (88, 62, 30), (128, 46, 40), (170, 52, 36), (212, 64, 30), (250, 80, 20)],
    ]
    sheet = Image.new("RGBA", (300 * 3, 110), (0, 0, 0, 0))
    for i, lumps in enumerate(shapes):
        im = Image.new("L", (300 * k, 110 * k), 0)
        d = ImageDraw.Draw(im)
        for x, y, q in lumps:
            d.ellipse([(x - q) * k, (y - q) * k, (x + q) * k, (y + q) * k], fill=255)
        x0, x1 = lumps[0][0] - lumps[0][2], lumps[-1][0] + lumps[-1][2]
        d.rounded_rectangle([x0 * k, 78 * k, x1 * k, 96 * k], radius=9 * k, fill=255)
        d.rectangle([0, 96 * k, 300 * k, 110 * k], fill=0)
        m = np.asarray(im.filter(ImageFilter.GaussianBlur(1.6 * k)).resize((300, 110), Image.LANCZOS)).astype(np.float32)
        y = np.arange(110)[:, None] / 96
        g = smooth((y - 0.45) / 0.6)[..., None]
        col = np.array([255, 255, 255]) * (1 - g) + np.array([205, 226, 246]) * g
        sheet.paste(img(np.dstack([np.broadcast_to(col, (110, 300, 3)), m * 0.92])), (300 * i, 0))
    save(sheet, "clouds.webp")

    # skies: a tall gradient per time of day (the game stretches them)
    stops = {
        "day": [(0, (138, 200, 247)), (0.55, (178, 221, 251)), (1, (219, 240, 254))],
        "dusk": [(0, (74, 84, 158)), (0.32, (152, 108, 172)), (0.58, (242, 142, 128)), (0.78, (253, 190, 130)), (1, (255, 222, 168))],
        "night": [(0, (9, 17, 48)), (0.5, (22, 42, 92)), (1, (58, 92, 150))],
        "blizzard": [(0, (168, 188, 208)), (0.6, (200, 215, 229)), (1, (226, 235, 243))],
    }
    for name, st in stops.items():
        ys = np.linspace(0, 1, 512)
        col = np.stack([np.interp(ys, [s[0] for s in st], [s[1][c] for s in st]) for c in range(3)], 1)
        a = np.broadcast_to(col[:, None], (512, 16, 3))
        save(img(np.dstack([a, np.full((512, 16), 255.0)])), f"sky-{name}.webp", 96)

    # night: stars with a moon
    W, H = 1280, 460
    im = Image.new("RGBA", (W * 2, H * 2), (255, 255, 255, 0))
    d = ImageDraw.Draw(im)
    for _ in range(150):
        x, y = RNG.uniform(0, W * 2), RNG.uniform(0, H * 2) ** 1.0
        q = RNG.choice([1.6, 2.2, 3.2], p=[0.55, 0.33, 0.12])
        al = int(RNG.uniform(110, 255) * (1 - 0.65 * y / (H * 2)))
        d.ellipse([x - q, y - q, x + q, y + q], fill=(255, 252, 236, al))
        if q > 3:
            d.line([x - 9, y, x + 9, y], fill=(255, 252, 236, al // 2), width=2)
            d.line([x, y - 9, x, y + 9], fill=(255, 252, 236, al // 2), width=2)
    save(im.resize((W, H), Image.LANCZOS), "stars.webp", 90)
    n = 320
    yy, xx = np.mgrid[0:n, 0:n]
    r = np.hypot(xx - n / 2, yy - n / 2)
    R = 62
    a = np.zeros((n, n, 4), np.float32)
    a[..., :3] = (255, 246, 214)
    a[..., 3] = 92 * np.exp(-np.maximum(r - R, 0) / 34) * smooth((n / 2 - r) / 40)
    disc = smooth((R - r) / 1.6 + 0.5)
    body = np.broadcast_to(np.array([255, 248, 226], np.float32), (n, n, 3)).copy()
    for cx, cy, q in [(-20, -14, 13), (16, 10, 17), (-10, 26, 8), (26, -24, 7), (-34, 12, 6)]:
        c = smooth((q - np.hypot(xx - n / 2 - cx, yy - n / 2 - cy)) / 2.5 + 0.5)[..., None]
        body = body * (1 - 0.75 * c) + np.array([226, 214, 190]) * 0.75 * c
    for c in range(3):
        a[..., c] = a[..., c] * (1 - disc) + body[..., c] * disc
    a[..., 3] = np.maximum(a[..., 3], 255 * disc)
    save(img(a), "moon.webp", 90)


def star():
    """The golden ice star: a fat five-point star cut into ice facets, on a soft glow."""
    k, n = 4, 192
    N = n * k
    c = N / 2
    R, q = 62 * k, 33 * k
    pts = []
    for i in range(10):
        a = -math.pi / 2 + i * math.pi / 5
        r = R if i % 2 == 0 else q
        pts.append((c + math.cos(a) * r, c + math.sin(a) * r))
    # Rounded silhouette: a joined outline drawn over the polygon.
    def solid(width):
        m = Image.new("L", (N, N), 0)
        d = ImageDraw.Draw(m)
        d.polygon(pts, fill=255)
        d.line(pts + pts[:2], fill=255, width=int(width), joint="curve")
        for x, y in pts:
            d.ellipse([x - width / 2, y - width / 2, x + width / 2, y + width / 2], fill=255)
        return m
    yy, xx = np.mgrid[0:N, 0:N]
    glow = np.zeros((N, N, 4), np.float32)
    glow[..., :3] = (255, 214, 92)
    glow[..., 3] = 150 * smooth(1 - np.hypot(xx - c, yy - c) / (N / 2)) ** 1.3
    out = img(glow)
    out.paste(Image.new("RGBA", (N, N), NAVY + (255,)), (0, 0), solid(22 * k))
    face = Image.new("RGBA", (N, N), (255, 205, 66, 255))
    d = ImageDraw.Draw(face)
    # Light comes from the upper left, as on the snowballs.
    light = (-0.6, -0.8)
    lo, hi = np.array([226, 142, 22]), np.array([255, 238, 150])
    for i in range(10):
        a, b = pts[i], pts[(i + 1) % 10]
        mx, my = (a[0] + b[0]) / 2 - c, (a[1] + b[1]) / 2 - c
        # Each point has a bright and a shaded side, like cut ice.
        side = 0.2 if i % 2 == 0 else -0.2
        s = 0.5 + 0.42 * (mx * light[0] + my * light[1]) / math.hypot(mx, my) + side * (1 if mx < 0 else -1) * -0.5
        col = tuple(int(v) for v in lo + (hi - lo) * min(1, max(0, s)))
        # Reach past the edge so no gap shows under the outline.
        far = [(c + (x - c) * 1.2, c + (y - c) * 1.2) for x, y in (a, b)]
        d.polygon([(c, c), *far], fill=col + (255,))
    # The smaller, paler star in the middle is the thick ice at its heart.
    inner = [(c + (x - c) * 0.5, c + (y - c) * 0.5) for x, y in pts]
    d.polygon(inner, fill=(255, 246, 196, 255))
    d.ellipse([c - 31 * k, c - 30 * k, c - 21 * k, c - 24 * k], fill=(255, 255, 255, 235))
    d.ellipse([c - 5 * k, c - 46 * k, c + 1 * k, c - 30 * k], fill=(255, 255, 255, 235))
    out.paste(face, (0, 0), solid(9 * k))
    save(out.resize((n, n), Image.LANCZOS), "star.webp", 92)


JOBS = {"star": [(star, ())], "owl": [(owl, ())], "balls": [(balls, ())], "trail": [(trail, ())], "sky": [(cloud_and_sky, ()), (mountains, ("far",)), (mountains, ("mid",))]}


def run(job):
    job[0](*job[1])


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    todo = [j for name in (sys.argv[1:] or JOBS) for j in JOBS[name]]
    with Pool(min(6, len(todo))) as pool:
        pool.map(run, todo, chunksize=1)
