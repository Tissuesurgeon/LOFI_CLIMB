"""
Draw Lofi's cut-out parts in the official lofitheyeti.com style, to match the
official head: white shaggy fur in clumps of sharp combed tufts, neutral-grey
shading, black outlines at the head's line weight, and steel-blue hands and
feet. Proportions follow the official banner: the head is about a quarter of
his height, with broad shoulders, long ape arms and thick legs. Each arm and
leg is one image that skin.py bends; a chest ruff under the chin and fringed
cuffs cover the neck, wrists and ankles.

  python -I parts.py

Writes rig/build/parts/*.png and rig/build/parts.json (size and pivot of each
part, plus the skeleton lengths). Units are atlas-frame px; parts are drawn
SS times larger so the render can filter them down cleanly.
"""
import json
import math
import os
import random

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "build", "parts")
SS = 4  # texture px per frame px

# Palette: whites and greys sampled from the official head, skin from the
# banner's hands and feet.
FUR = (250, 250, 250)
FUR_SHADE = (214, 214, 218)
FUR_DEEP = (186, 189, 192)
SKIN = (104, 152, 206)
SKIN_SHADE = (70, 110, 170)
INK = (10, 10, 12)
CAPE = (44, 72, 160)
CAPE_LIGHT = (72, 104, 196)
CAPE_SHADE = (30, 50, 124)

# Head: the official cut-out, HEAD_W frame px wide. Its pivot is the base of
# the chin fur (source px of head-256.png).
HEAD_SRC = os.path.join(HERE, "src", "head-256.png")
HEAD_W = 74
HEAD_PIVOT_SRC = (150, 232)
EYES_SRC = [((138, 93), (110, 167, 80, 107)), ((203, 91), (172, 234, 78, 105))]
# The head's outline is about 3.5 source px; every drawn part uses the same
# weight at this scale so head and body read as one drawing.
LINE = round(3.5 * HEAD_W / 256 * 1.15, 2)

# Skeleton lengths (frame px), passed to pose.py through parts.json.
TORSO_LEN = 86
THIGH = 44
SHIN = 42
ANKLE_H = 11.0  # ankle above the sole
UPPER_ARM = 44
FOREARM = 42
SHOULDER_DROP = 17  # shoulder joint below the neck
KNUCKLE_H = 17.0  # wrist above the snow when walking on the knuckles
SCARF_SEGS = 4
SCARF_SEG_LEN = 21


def rng_for(name):
    return random.Random(sum(ord(c) * (i + 1) for i, c in enumerate(name)))


class Canvas:
    """Texture canvas in frame px with the pivot at a given frame-px point."""

    def __init__(self, w, h, pivot):
        self.w, self.h, self.pivot = int(w), int(h), pivot
        self.img = Image.new("RGBA", (self.w * SS, self.h * SS), (0, 0, 0, 0))

    def px(self, pts):
        """Part coords (frame px, origin at pivot, y up) -> texture px."""
        px, py = self.pivot
        return [((px + x) * SS, (py - y) * SS) for x, y in pts]

    def mask(self, pts):
        m = Image.new("L", self.img.size, 0)
        ImageDraw.Draw(m).polygon(self.px(pts), fill=255)
        return m

    def fill(self, m, colour):
        layer = Image.new("RGBA", self.img.size, colour + (255,))
        self.img.paste(layer, (0, 0), m)

    def outline(self, pts, width=LINE):
        d = ImageDraw.Draw(self.img)
        p = self.px(pts)
        d.line(p + p[:2], fill=INK + (255,), width=max(1, round(width * SS)), joint="curve")

    def stroke(self, pts, width=LINE, colour=INK, taper=True):
        """Open stroke; tapered strokes thin out towards the end like a pen hair."""
        d = ImageDraw.Draw(self.img)
        p = self.px(pts)
        n = len(p)
        for i in range(n - 1):
            w = width * (1 - 0.65 * i / max(1, n - 1)) if taper else width
            d.line([p[i], p[i + 1]], fill=colour + (255,), width=max(1, round(w * SS)))
            r = w * SS / 2
            d.ellipse((p[i][0] - r, p[i][1] - r, p[i][0] + r, p[i][1] + r), fill=colour + (255,))

    def save(self, name, meta):
        im = self.img.filter(ImageFilter.GaussianBlur(0.3))
        im.save(os.path.join(OUT, f"{name}.png"))
        meta[name] = {"w": self.w, "h": self.h, "pivot": [round(self.pivot[0], 2), round(self.pivot[1], 2)]}


# ---------------------------------------------------------------- geometry


def blob(cx, cy, rx, ry, n=40, a0=0.0, a1=math.tau):
    return [(cx + rx * math.cos(a0 + (a1 - a0) * i / n), cy + ry * math.sin(a0 + (a1 - a0) * i / n)) for i in range(n + 1)]


def resample(pts, step):
    out = []
    closed = pts + [pts[0]]
    for (x0, y0), (x1, y1) in zip(closed, closed[1:]):
        d = math.hypot(x1 - x0, y1 - y0)
        k = max(1, int(d / step))
        for j in range(k):
            t = j / k
            out.append((x0 + (x1 - x0) * t, y0 + (y1 - y0) * t))
    return out


def signed_area(pts):
    return 0.5 * sum(x0 * y1 - x1 * y0 for (x0, y0), (x1, y1) in zip(pts, pts[1:] + pts[:1]))


class Path:
    """Closed outline with arc-length lookup and outward normals."""

    def __init__(self, pts, step=0.6):
        self.p = resample(pts, step)
        self.ccw = signed_area(self.p) > 0
        self.s = [0.0]
        for (x0, y0), (x1, y1) in zip(self.p, self.p[1:] + self.p[:1]):
            self.s.append(self.s[-1] + math.hypot(x1 - x0, y1 - y0))
        self.length = self.s[-1]

    def at(self, s):
        s %= self.length
        lo, hi = 0, len(self.p)
        while hi - lo > 1:
            mid = (lo + hi) // 2
            if self.s[mid] <= s:
                lo = mid
            else:
                hi = mid
        i = lo
        a, b = self.p[i], self.p[(i + 1) % len(self.p)]
        seg = self.s[i + 1] - self.s[i] or 1
        t = (s - self.s[i]) / seg
        x, y = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
        tx, ty = (b[0] - a[0]) / seg, (b[1] - a[1]) / seg
        nx, ny = (ty, -tx) if self.ccw else (-ty, tx)
        return (x, y), (tx, ty), (nx, ny)


def tufted(pts, rng, gap=(5.0, 11.0), spikes=(2, 4), length=(2.4, 4.6), width=2.6, comb=0.9, keep=None, hairs=None):
    """The official fur edge: a smooth outline broken by clumps of 2-4 sharp
    tufts combed down (part -y). keep(x, y) -> True keeps a stretch smooth
    (where the part tucks under its parent). hairs collects (base, dir) for
    short ink hairs drawn into the fur at some clumps."""
    path = Path(pts)
    out = []
    s = rng.uniform(0, gap[1])
    cursor = 0.0
    clumps = []
    while s < path.length - 2:
        k = rng.randint(*spikes)
        span = k * width
        if s + span < path.length:
            mid, _, _ = path.at(s + span / 2)
            if not (keep and keep(*mid)):
                clumps.append((s, k))
        s += span + rng.uniform(*gap)
    for start, k in clumps:
        while cursor < start:
            out.append(path.at(cursor)[0])
            cursor += 0.6
        for j in range(k):
            a = start + j * width
            (x0, y0), t, n = path.at(a)
            (xm, ym), _, _ = path.at(a + width * 0.55)
            down_t = -t[1]  # tangent component of part-down (0, -1)
            dx, dy = n[0] + comb * down_t * t[0], n[1] + comb * down_t * t[1]
            dl = math.hypot(dx, dy) or 1
            ln = rng.uniform(*length) * (0.75 if j in (0, k - 1) else 1.0)
            out.append((x0, y0))
            out.append((xm + dx / dl * ln, ym + dy / dl * ln))
        cursor = start + k * width
        if hairs is not None and rng.random() < 0.45:
            (bx, by), t, n = path.at(start + k * width * rng.uniform(0.3, 0.7))
            hairs.append(((bx, by), (-n[0] - 0.6 * t[0] * (1 if t[1] < 0 else -1), -n[1] - 0.5)))
    while cursor < path.length:
        out.append(path.at(cursor)[0])
        cursor += 0.6
    return out


def shift_mask(m, dx, dy):
    return ImageChops.offset(m, round(dx * SS), round(-dy * SS))


def paint_fur(c, pts, rng, light=(4.0, 2.5), hairs=(), deep=True, outline=True):
    """White fill, neutral-grey shading on the side away from the light (upper
    right) with the tufted edge carried into it, ink hairs, then the outline."""
    m = c.mask(pts)
    c.fill(m, FUR)
    c.fill(ImageChops.subtract(m, shift_mask(m, light[0], light[1])), FUR_SHADE)
    if deep:
        c.fill(ImageChops.subtract(m, shift_mask(m, light[0] * 0.35, light[1] * 0.35)), FUR_DEEP)
    for (bx, by), (dx, dy) in hairs:
        dl = math.hypot(dx, dy) or 1
        ln = rng.uniform(2.6, 4.4)
        c.stroke([(bx, by), (bx + dx / dl * ln * 0.55, by + dy / dl * ln * 0.55 - 0.3), (bx + dx / dl * ln, by + dy / dl * ln - 0.9)], width=LINE * 0.85)
    if outline:
        c.outline(pts)


def outline_where(c, pts, inked):
    """Ink only the stretches of an outline where inked(x, y) holds, so an
    overlay part melts into the fur under it."""
    run = []
    for p in pts + pts[:1]:
        if inked(*p):
            run.append(p)
        elif run:
            if len(run) > 1:
                c.stroke(run, width=LINE, taper=False)
            run = []
    if len(run) > 1:
        c.stroke(run, width=LINE, taper=False)


def tint(img, k=0.9):
    """Darker, slightly cooler copy for the far-side limbs, so they sit
    clearly behind the body."""
    a = np.array(img).astype(np.float32)
    a[..., :3] *= np.array([k * 0.97, k * 0.99, k * 1.04])
    return Image.fromarray(a.clip(0, 255).astype(np.uint8))


# ---------------------------------------------------------------- parts


def limb_outline(l1, l2, w0, wj, w1, bulge1, bulge2, back2=False):
    """Whole limb from the top joint (0,0) through the middle joint
    (0,-l1) down to (0,-l1-l2), drawn straight: tapered, a muscle bulge on
    the front (+x) of the upper segment, and on the lower one at the front
    (forearm) or the back (calf, back2=True). Round ends."""
    L = l1 + l2
    n = 70
    right, left = [], []
    for i in range(n + 1):
        d = L * i / n
        if d <= l1:
            t = d / l1
            r = w0 / 2 + (wj - w0) / 2 * t
            bf, bb = bulge1 * math.sin(math.pi * t), 0.3 * bulge1 * math.sin(math.pi * t)
        else:
            t = (d - l1) / l2
            r = wj / 2 + (w1 - wj) / 2 * t
            m = bulge2 * math.sin(math.pi * min(1.0, t * 1.25))
            bf, bb = (0.3 * m, m) if back2 else (m, 0.3 * m)
        right.append((r + bf, -d))
        left.append((-(r + bb), -d))
    r1, r0 = w1 / 2, w0 / 2
    bottom = [(r1 * math.cos(a), -L + r1 * 0.9 * math.sin(a)) for a in [-(math.pi * j / 12) for j in range(1, 12)]]
    top = [(r0 * math.cos(a), r0 * 0.8 * math.sin(a)) for a in [math.pi - math.pi * j / 12 for j in range(1, 12)]]
    return right + bottom + left[::-1] + top


def limb(name, l1, l2, w0, wj, w1, meta, bulge1=2.5, bulge2=2.0, back2=False, cuff=True, far=False, ink_back=False):
    """One continuous fur limb for the skinned mesh (skin.py). The top cap is
    drawn without ink: it is weighted to the body bone and melts into the
    torso fur, so the limb grows out of the body."""
    pad = 10
    L = l1 + l2
    w = max(w0, wj, w1) + max(bulge1, bulge2) * 2 + pad * 2
    h = L + w0 / 2 + w1 / 2 + pad * 2
    c = Canvas(w, h, (w / 2, w0 / 2 + pad))
    rng = rng_for(name)
    hairs = []
    pts = tufted(limb_outline(l1, l2, w0, wj, w1, bulge1, bulge2, back2), rng, keep=lambda x, y: y > -w0 * 0.3, hairs=hairs)
    paint_fur(c, pts, rng, hairs=hairs, outline=False)
    if ink_back:  # the back edge stays inked up into the body: the arm lies over it
        outline_where(c, pts, lambda x, y: y < -w0 * 0.22 or (x < -w0 * 0.2 and y < w0 * 0.05))
    else:
        outline_where(c, pts, lambda x, y: y < -w0 * 0.22)
    if cuff:
        # spiky fringe hanging over the hand or foot
        r = w1 / 2 + 2.5
        fringe = [(-r, -L + 7)]
        k = 6
        for i in range(k):
            x0 = -r + 2 * r * i / k
            x1 = -r + 2 * r * (i + 1) / k
            fringe.append((x0, -L + 1.0))
            fringe.append(((x0 + x1) / 2 + 0.8, -L - rng.uniform(2.8, 4.8)))
        fringe += [(r, -L + 1.0), (r, -L + 7)]
        m = c.mask(fringe)
        c.fill(m, FUR)
        c.fill(ImageChops.subtract(m, shift_mask(m, 2.5, 1.2)), FUR_SHADE)
        c.stroke(fringe[1:-1], width=LINE, taper=False)
    # feather the top so it melts into the body's own shading
    a = np.array(c.img).astype(np.float32)
    rows = (np.arange(a.shape[0]) / SS - c.pivot[1]) * -1.0  # part y of each texture row
    k = np.clip((w0 * 0.42 - rows) / (w0 * 0.55), 0, 1)
    a[..., 3] *= (k * k * (3 - 2 * k))[:, None]
    c.img = Image.fromarray(a.clip(0, 255).astype(np.uint8))
    if far:
        c.img = tint(c.img, 0.8)
    c.save(name, meta)
    meta[name]["skin"] = {"type": "limb", "l1": l1, "l2": l2, "w0": w0, "zone": 0.75 * wj}


def torso(meta):
    """Ape torso in profile, as three masses: a big chest and shoulder mass
    with a hump on the back, a narrower waist, and a round belly and seat.
    Pivot at the hips, neck at (0, TORSO_LEN)."""
    L = TORSO_LEN
    c = Canvas(116, L + 36, (56, L + 15))
    rng = rng_for("torso")
    pts = [
        (12, -7), (-6, -8), (-22, -6), (-33, 2), (-39, 15), (-38, 30),  # seat
        (-34, 42),  # waist (back)
        (-38, 55), (-43, 68), (-40, L - 4), (-28, L + 5), (-10, L + 8), (4, L + 7),  # shoulder hump to neck
        (17, L + 2), (30, L - 9), (38, 66), (38, 57), (33, 51),  # chest and the pec's underside
        (30, 46),  # waist (front)
        (35, 38), (38, 27), (36, 15), (30, 5), (22, -2),  # belly to crotch
    ]
    pts = resample(pts + [pts[0]], 2.5)
    sm = []
    n = len(pts)
    for i in range(n):
        sm.append(tuple(sum(pts[(i + j) % n][k] for j in (-2, -1, 0, 1, 2)) / 5 for k in (0, 1)))
    hairs = []
    pts = tufted(sm, rng, gap=(4.0, 9.0), length=(3.0, 5.4), hairs=hairs)
    m = c.mask(pts)
    paint_fur(c, pts, rng, light=(6.0, 3.5), hairs=hairs, outline=False)

    def soft(shape_pts, colour, blur, alpha):
        """Soft modelling inside the body only."""
        sh = ImageChops.multiply(c.mask(shape_pts), m).filter(ImageFilter.GaussianBlur(blur * SS))
        sh = sh.point(lambda v: int(v * alpha))
        c.fill(sh, colour)

    # the chest mass: a shadow under the pec and down the belly's front
    soft(blob(22, 40, 16, 7, 30), FUR_SHADE, 2.2, 0.85)
    soft(blob(18, 14, 15, 9, 30), FUR_SHADE, 2.6, 0.55)
    # shoulder mass and the hump: rim shade on the back, light on the top
    soft(blob(-30, 60, 10, 22, 30), FUR_SHADE, 2.4, 0.75)
    soft(blob(-30, 34, 6, 9, 20), FUR_DEEP, 2.0, 0.55)  # waist crease at the back
    c.outline(pts)
    # tufted ink line under the pec: chest over belly, as in the banner
    c.stroke([(36.5, 53), (31, 49.5), (25, 48.5), (19, 49.5), (15, 52)], width=LINE * 0.95)
    for x, y in [(30, 49.2), (23, 48.6)]:
        c.stroke([(x, y), (x - 1.0, y - 3.2)], width=LINE * 0.8)
    # fur partings on the chest, belly and back
    for x, y, l in [(24, 66, 6), (20, 30, 6), (26, 20, 5), (-20, 48, 7), (-12, 24, 6), (-26, 74, 6)]:
        c.stroke([(x, y), (x + 2.0, y - l * 0.6), (x + 3.4, y - l)], width=LINE * 0.8, colour=FUR_DEEP)
    c.save("torso", meta)
    meta["torso"]["skin"] = {"type": "torso", "len": L, "zone": 0.45 * L}


def chest_ruff(meta):
    """Ruff hanging from the chin over the top of the torso: joins the head's
    mane to the body. Pivot at the neck (top centre)."""
    c = Canvas(72, 40, (36, 8))
    rng = rng_for("ruff")
    pts = [(-27, 3), (-12, 6), (8, 6), (25, 2), (28, -6), (22, -16), (8, -22), (-8, -21), (-22, -14), (-29, -4)]
    pts = resample(pts + [pts[0]], 2.5)
    hairs = []
    pts = tufted(pts, rng, gap=(1.5, 4.0), spikes=(3, 4), length=(3.5, 6.5), width=2.8, comb=1.1, keep=lambda x, y: y > 1.0, hairs=hairs)
    paint_fur(c, pts, rng, light=(3.0, 3.0), hairs=hairs, outline=False)
    outline_where(c, pts, lambda x, y: y < -2.0)
    c.save("ruff", meta)


def foot(name, meta, far=False):
    """Big steel-blue ape foot, pivot at the ankle, toes forward (+x), sole
    at y=-ANKLE_H: a round heel, a long sole with a darker band and three
    distinct toes with creases (the leg's cuff hangs over the ankle)."""
    c = Canvas(60, 36, (18, 14))
    sole = -ANKLE_H
    pts = []
    pts += blob(-2.0, sole + 7.0, 7.5, 7.0, 12, math.pi * 0.55, math.pi * 1.5)  # round heel
    pts += [(10, sole)]
    toes = [(18.5, 4.2), (25.2, 3.9), (30.6, 3.3)]
    for tx, tr in toes:
        pts += blob(tx, sole + tr, tr, tr, 10, -math.pi * 0.5, math.pi * 0.25)
    pts += blob(27.0, sole + 8.0, 5.6, 4.4, 8, math.pi * 0.15, math.pi * 0.6)  # top of the toes
    pts += [(18, sole + 13.6), (8, sole + 16.4), (0, sole + 17.0), (-6, sole + 14.5)]
    m = c.mask(pts)
    c.fill(m, SKIN)
    c.fill(ImageChops.subtract(m, shift_mask(m, 1.6, 2.6)), SKIN_SHADE)
    band = ImageChops.multiply(m, c.mask([(-12, sole - 2), (36, sole - 2), (36, sole + 2.6), (-12, sole + 2.6)]))
    c.fill(band, SKIN_SHADE)
    c.outline(pts)
    for tx, _ in toes[:2]:  # toe splits and knuckle creases
        c.stroke([(tx + 3.0, sole + 0.4), (tx + 2.4, sole + 6.0)], width=LINE * 0.9)
    for tx, ty in [(19.0, 8.8), (25.4, 7.6)]:
        c.stroke([(tx - 1.6, sole + ty), (tx + 1.6, sole + ty + 0.6)], width=LINE * 0.7)
    if far:
        c.img = tint(c.img, 0.8)
    c.save(name, meta)


def hand(name, meta, far=False, shape="hand"):
    """Big steel-blue ape hand from the wrist (pivot), thumb forward (+x).
    shape: hand (relaxed curl), fist (the jog), knuckle (fist turned to walk
    on the knuckles, the flat of the fingers at y=-KNUCKLE_H)."""
    c = Canvas(44, 46, (19, 7))
    rng = rng_for(name)
    if shape == "knuckle":
        b = -KNUCKLE_H
        pts = [(-8.5, 2.0), (7.5, 2.0), (10.0, -3.5)]
        pts += blob(12.6, -7.5, 3.4, 4.2, 10, math.pi * 0.7, -math.pi * 0.5)  # thumb along the side
        pts += [(13.2, b + 6.5)]
        pts += blob(10.0, b + 3.4, 3.4, 3.4, 8, 0.0, -math.pi * 0.5)
        pts += [(-6.0, b)]
        pts += blob(-6.0, b + 4.2, 4.6, 4.2, 8, -math.pi * 0.5, -math.pi)
        pts += [(-10.4, -8.0)]
        crease = [[(2.0 + dx, b + 0.4), (1.2 + dx, b + 5.0)] for dx in (-4.5, 0.0, 4.5)]
        knuck = [[(-6.0, b + 8.6), (8.5, b + 8.6)]]
    else:
        pts = [(-8.5, 2.0), (7.5, 2.0), (10.5, -3.5)]
        pts += blob(14.0, -9.5, 3.8, 5.4, 12, math.pi * 0.7, -math.pi * 0.55)  # thumb
        pts += [(11.4, -14.0)]
        if shape == "fist":
            pts += blob(1.8, -17.0, 10.8, 9.0, 22, 0.0, -math.pi)
            crease = [[(-3.5, -14.5), (5.5, -19.5)], [(-6.5, -17.5), (1.0, -23.0)]]
            knuck = [[(-8.0, -9.5), (9.0, -9.5)]]
        else:
            for fx, fl, fr in [(8.0, 23.0, 2.9), (3.0, 25.6, 3.0), (-2.2, 25.0, 3.0), (-7.0, 21.4, 2.8)]:
                pts += blob(fx, -fl + fr, fr, 3.3, 8, 0.0, -math.pi)
            crease = [[(fx, -14.5), (fx - 0.3, -20.5)] for fx in (5.5, 0.4, -4.6)]
            knuck = [[(-8.0, -9.5), (9.0, -9.5)]]
        pts += [(-10.2, -10.0)]
    m = c.mask(pts)
    c.fill(m, SKIN)
    c.fill(ImageChops.subtract(m, shift_mask(m, 2.2, 2.2)), SKIN_SHADE)
    c.outline(pts)
    for line in crease:
        c.stroke(line, width=LINE * 0.9)
    for line in knuck:
        c.stroke(line, width=LINE * 0.6, colour=SKIN_SHADE, taper=False)
    if far:
        c.img = tint(c.img, 0.8)
    c.save(name, meta)


# Head layers. The official head is cut into a base and pieces that move on
# their own (source px of head-256.png): the hair tufts above the crown, the
# ear, and the fur under the jaw. Each piece's pivot is where it grows from.
TUFT_CURVE = [(0, 78), (58, 72), (92, 54), (130, 49), (170, 46), (210, 48), (236, 54), (256, 60)]
TUFT_PIVOT = (160, 52)
EAR_POLY = [(26, 76), (52, 66), (74, 70), (76, 104), (72, 136), (44, 140), (24, 120)]
EAR_PIVOT = (72, 104)
EAR_CUT_X = 70  # the base keeps the ear's root, inside the head fur
CHIN_CURVE = [(0, 226), (44, 220), (70, 204), (90, 198), (150, 204), (205, 196), (226, 180), (256, 170)]
CHIN_PIVOT = (150, 200)
SEAM = 5  # base keeps this many source px past each cut, under the piece
# The parting between the lips, for the mouth overlays.
LIP_LINE = [(98, 141), (130, 147), (165, 144), (200, 147), (236, 146)]


def _curve_y(curve, x):
    for (x0, y0), (x1, y1) in zip(curve, curve[1:]):
        if x0 <= x <= x1:
            return y0 + (y1 - y0) * (x - x0) / (x1 - x0)
    return curve[-1][1]


def _region(size, s, above=None, below=None, poly=None, shift=0.0):
    """L mask (texture px) of the source region above / below a curve or
    inside a polygon; shift moves the curve (source px, + is down)."""
    m = Image.new("L", size, 0)
    d = ImageDraw.Draw(m)
    W = size[0] / s
    if above is not None:
        pts = [(x * s, (_curve_y(above, x) + shift) * s) for x in np.linspace(0, W, 80)]
        d.polygon([(0, 0)] + pts + [(size[0], 0)], fill=255)
    if below is not None:
        pts = [(x * s, (_curve_y(below, x) + shift) * s) for x in np.linspace(0, W, 80)]
        d.polygon([(0, size[1])] + pts + [(size[0], size[1])], fill=255)
    if poly is not None:
        d.polygon([(x * s, y * s) for x, y in poly], fill=255)
    return m.filter(ImageFilter.GaussianBlur(0.6 * s))


def _cut(img, mask):
    out = img.copy()
    out.putalpha(ImageChops.multiply(img.getchannel("A"), mask))
    return out


def head(meta):
    """Head layers, all on one canvas (HEAD_W frame px wide):
    - head (base), head_tufts, head_ear, head_chin: the cut-out pieces, each
      with its own pivot;
    - eyes_up / eyes_down / eyes_wide / eyes_blink and mouth_grit /
      mouth_puff / mouth_gasp: overlays at the head's pivot, drawn over the
      base to change the face."""
    src = Image.open(HEAD_SRC).convert("RGBA")
    k = HEAD_W / src.width
    w, h = HEAD_W, round(src.height * k)
    big = src.resize((w * SS, h * SS), Image.LANCZOS)
    s = w * SS / src.width
    size = big.size

    def save(name, img, pivot_src):
        img.save(os.path.join(OUT, f"{name}.png"))
        meta[name] = {"w": w, "h": h, "pivot": [round(pivot_src[0] * k, 2), round(pivot_src[1] * k, 2)]}

    tuft = _region(size, s, above=TUFT_CURVE)
    chin = _region(size, s, below=CHIN_CURVE)
    ear = ImageChops.multiply(_region(size, s, poly=EAR_POLY), _region(size, s, poly=[(0, 0), (EAR_CUT_X + 8, 0), (EAR_CUT_X + 8, 256), (0, 256)]))
    keep = ImageChops.invert(_region(size, s, above=TUFT_CURVE, shift=-SEAM))
    keep = ImageChops.multiply(keep, ImageChops.invert(_region(size, s, below=CHIN_CURVE, shift=SEAM)))
    ear_out = ImageChops.multiply(_region(size, s, poly=EAR_POLY), _region(size, s, poly=[(0, 0), (EAR_CUT_X - SEAM, 0), (EAR_CUT_X - SEAM, 256), (0, 256)]))
    keep = ImageChops.multiply(keep, ImageChops.invert(ear_out))
    save("head", _cut(big, keep), HEAD_PIVOT_SRC)
    save("head_tufts", _cut(big, tuft), TUFT_PIVOT)
    save("head_ear", _cut(big, ear), EAR_PIVOT)
    save("head_chin", _cut(big, chin), CHIN_PIVOT)

    lw = round(LINE * SS)
    ink = INK + (255,)

    def overlay():
        return Image.new("RGBA", size, (0, 0, 0, 0))

    def eye_white(i):
        """Mask of the white of one eye: the near-white and pupil-black pixels
        inside its box (the lids around it are blue)."""
        (_, (x0, x1, y0, y1)) = EYES_SRC[i]
        a = np.asarray(big).astype(np.int16)
        m = np.zeros(a.shape[:2], bool)
        X0, X1, Y0, Y1 = int(x0 * s), int(x1 * s), int(y0 * s), int(y1 * s)
        sub = a[Y0:Y1, X0:X1, :3]
        white = (sub.min(2) > 200)
        dark = (sub.max(2) < 60)
        yy, xx = np.mgrid[Y0:Y1, X0:X1]
        cx, cy, rx, ry = (X0 + X1) / 2, (Y0 + Y1) / 2, (X1 - X0) / 2 - 2 * s, (Y1 - Y0) / 2 - 1 * s
        inside = ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2 < 1
        m[Y0:Y1, X0:X1] = (white | dark) & inside
        im = Image.fromarray((m * 255).astype(np.uint8))
        # close the pupil holes and stay off the ink rim
        im = im.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.MinFilter(9))
        return im

    def look(name, dx, dy):
        o = overlay()
        for i, ((px, py), _) in enumerate(EYES_SRC):
            m = eye_white(i)
            layer = Image.new("RGBA", size, (0, 0, 0, 0))
            d = ImageDraw.Draw(layer)
            d.rectangle((0, 0, size[0], size[1]), fill=(255, 255, 255, 255))
            cx, cy, r = (px + dx) * s, (py + dy) * s, 15.5 * s
            d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=ink)
            hr = 3.2 * s
            d.ellipse((cx - r * 0.25 - hr, cy - r * 0.35 - hr, cx - r * 0.25 + hr, cy - r * 0.35 + hr), fill=(255, 255, 255, 255))
            o.paste(layer, (0, 0), m)
        save(name, o, HEAD_PIVOT_SRC)

    look("eyes_up", 4, -6)
    look("eyes_down", 3, 7)

    o = overlay()
    d = ImageDraw.Draw(o)
    for _, (x0, x1, y0, y1) in EYES_SRC:  # popped wide, pupils shrunk to dots
        rx, ry = (x1 - x0) / 2 * s * 0.92, (y1 - y0) / 2 * s * 1.25
        cx, cy = (x0 + x1) / 2 * s, (y0 + y1) / 2 * s - ry * 0.12
        d.ellipse((cx - rx, cy - ry, cx + rx, cy + ry), fill=(255, 255, 255, 255), outline=ink, width=lw)
        pr = 4.5 * s
        d.ellipse((cx - pr, cy - pr * 1.1, cx + pr, cy + pr * 1.1), fill=ink)
    save("eyes_wide", o, HEAD_PIVOT_SRC)

    o = overlay()
    d = ImageDraw.Draw(o)
    for _, (x0, x1, y0, y1) in EYES_SRC:  # heavy lids shut, the sleepy official look
        cx, cy = (x0 + x1) / 2 * s, (y0 + y1) / 2 * s
        rx, ry = (x1 - x0) / 2 * s * 1.04, (y1 - y0) / 2 * s * 1.15
        d.ellipse((cx - rx, cy - ry, cx + rx, cy + ry), fill=SKIN + (255,))
        d.line([(cx - rx * 0.95, cy + ry * 0.2), (cx, cy + ry * 0.55), (cx + rx * 0.95, cy + ry * 0.2)], fill=ink, width=lw, joint="curve")
    save("eyes_blink", o, HEAD_PIVOT_SRC)

    lip = [(x * s, y * s) for x, y in LIP_LINE]

    # grit: the lips pulled apart on a row of teeth
    o = overlay()
    d = ImageDraw.Draw(o)
    top = [(x * s, (y - 8.0) * s) for x, y in LIP_LINE[:-1]] + [(232 * s, 139 * s)]
    bot = [(x * s, (y + 9.0) * s) for x, y in LIP_LINE[:-1]] + [(232 * s, 155 * s)]
    d.polygon(top + bot[::-1], fill=(250, 250, 248, 255), outline=ink, width=lw)
    for x in range(124, 228, 22):
        y = _curve_y(LIP_LINE, x)
        d.line([(x * s, (y - 7.0) * s), (x * s, (y + 8.0) * s)], fill=ink, width=lw)
    save("mouth_grit", o, HEAD_PIVOT_SRC)

    # puff: lips pressed and pushed out, cheeks blown round
    o = overlay()
    d = ImageDraw.Draw(o)
    cx, cy, r = 228 * s, 147 * s, 12.0 * s
    d.ellipse((cx - r, cy - r * 0.9, cx + r, cy + r * 0.9), fill=SKIN + (255,), outline=ink, width=lw)
    d.ellipse((cx - r * 0.4, cy - r * 0.32, cx + r * 0.4, cy + r * 0.32), fill=(62, 26, 40, 255), outline=ink, width=max(1, round(lw * 0.7)))
    save("mouth_puff", o, HEAD_PIVOT_SRC)

    # gasp: the mouth falls open in an O
    o = overlay()
    d = ImageDraw.Draw(o)
    cx, cy = 186 * s, 152 * s
    rx, ry = 24 * s, 15 * s
    d.ellipse((cx - rx - 4 * s, cy - ry - 4 * s, cx + rx + 4 * s, cy + ry + 4 * s), fill=SKIN + (255,), outline=ink, width=lw)
    d.ellipse((cx - rx, cy - ry, cx + rx, cy + ry), fill=(62, 26, 40, 255), outline=ink, width=lw)
    d.ellipse((cx - rx * 0.55, cy + ry * 0.2, cx + rx * 0.55, cy + ry * 0.95), fill=(214, 96, 112, 255))
    save("mouth_gasp", o, HEAD_PIVOT_SRC)

    # lids for the game's random blink (blenderAnim.ts): the blink overlay
    # alone, cropped tight round the eyes
    lids = Image.open(os.path.join(OUT, "eyes_blink.png"))
    bbox = lids.getbbox()
    lids.crop(bbox).save(os.path.join(HERE, "build", "lids.png"))
    meta["eyes_blink"]["crop"] = [round(v / SS, 2) for v in bbox]


def scarf(meta):
    """Blue cape-scarf: a wrap round the neck and SCARF_SEGS tail pieces, each
    hanging from the end of the one before and running towards -x."""
    c = Canvas(60, 26, (30, 13))
    pts = blob(0, 0, 22, 7.0, 36)
    m = c.mask(pts)
    c.fill(m, CAPE)
    c.fill(ImageChops.subtract(m, shift_mask(m, 0, -2.4)), CAPE_LIGHT)
    c.fill(ImageChops.subtract(m, shift_mask(m, 0, 2.4)), CAPE_SHADE)
    c.outline(pts)
    c.stroke([(-6, 5.5), (-3, -5.5)], width=LINE * 0.9, taper=False)
    c.save("scarf_knot", meta)
    for i in range(SCARF_SEGS):
        L = SCARF_SEG_LEN
        w0 = 18 - i * 1.4
        w1 = 18 - (i + 1) * 1.4
        c = Canvas(L + 16, 34, (L + 7, 17))
        rng = rng_for(f"scarf{i}")
        top = [(2.5, w0 / 2)] + [(-L * t, w0 / 2 + (w1 - w0) / 2 * t + math.sin(t * 3.0 + i) * 1.2) for t in (0.33, 0.66, 1.0)]
        if i == SCARF_SEGS - 1:
            end = [(-L - 7, w1 * 0.25), (-L - 1, 0.0), (-L - 6, -w1 * 0.3), (-L + 1, -w1 / 2)]  # ragged cut end
        else:
            end = blob(-L, 0, w1 / 2.4, w1 / 2, 10, math.pi * 0.5, math.pi * 1.5)
        bot = [(-L * t, -(w0 / 2 + (w1 - w0) / 2 * t) + math.sin(t * 3.0 + i + 1) * 1.0) for t in (1.0, 0.66, 0.33)] + [(2.5, -w0 / 2)]
        start = blob(2.5, 0, w0 / 2.4, w0 / 2, 10, -math.pi * 0.5, math.pi * 0.5)
        pts = top + end + bot + start
        m = c.mask(pts)
        c.fill(m, CAPE)
        c.fill(ImageChops.subtract(m, shift_mask(m, 0, -2.2)), CAPE_LIGHT)
        c.fill(ImageChops.subtract(m, shift_mask(m, 0, 2.6)), CAPE_SHADE)
        c.outline(pts)
        c.stroke([(-L * 0.2, rng.uniform(-2, 2)), (-L * 0.75, rng.uniform(-3, 3))], width=LINE * 0.8, colour=CAPE_SHADE, taper=False)
        c.save(f"scarf{i}", meta)


def main():
    os.makedirs(OUT, exist_ok=True)
    for f in os.listdir(OUT):
        os.remove(os.path.join(OUT, f))
    meta = {}
    torso(meta)
    chest_ruff(meta)
    head(meta)
    for side, far in (("n", False), ("f", True)):
        limb(f"leg_{side}", THIGH, SHIN, 40, 30, 26, meta, bulge1=3.0, bulge2=2.6, back2=True, far=far)
        limb(f"arm_{side}", UPPER_ARM, FOREARM, 29, 24, 22, meta, bulge1=2.5, bulge2=2.2, far=far, ink_back=not far)
        foot(f"foot_{side}", meta, far=far)
        for shape in ("hand", "fist", "knuckle"):
            hand(f"{shape}_{side}", meta, far=far, shape=shape)
    scarf(meta)
    skel = {
        "torso": TORSO_LEN,
        "thigh": THIGH,
        "shin": SHIN,
        "ankle_h": ANKLE_H,
        "upper_arm": UPPER_ARM,
        "forearm": FOREARM,
        "shoulder_drop": SHOULDER_DROP,
        "knuckle_h": KNUCKLE_H,
        "scarf_segs": SCARF_SEGS,
        "scarf_seg_len": SCARF_SEG_LEN,
        "line": LINE,
        "ss": SS,
    }
    with open(os.path.join(HERE, "build", "parts.json"), "w") as f:
        json.dump({"skeleton": skel, "parts": meta}, f, indent=1)
    print(f"{len(meta)} parts -> {OUT} (line {LINE})")


if __name__ == "__main__":
    main()
