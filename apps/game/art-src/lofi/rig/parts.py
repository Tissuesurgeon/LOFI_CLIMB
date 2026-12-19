"""
Draw Lofi's cut-out parts in the official lofitheyeti.com style, to match the
official head: white shaggy fur in clumps of sharp combed tufts, neutral-grey
shading, black outlines at the head's line weight, and steel-blue hands and
feet. Proportions follow the official banner: the head is about a quarter of
his height, with broad shoulders, long ape arms and thick legs. Fur caps over
the shoulder and hip, a chest ruff under the chin and fringed cuffs hide every
joint.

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
    """Darker copy for the far-side limbs (keeps the neutral greys neutral)."""
    a = np.array(img).astype(np.float32)
    a[..., :3] *= k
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


def limb(name, l1, l2, w0, wj, w1, meta, bulge1=2.5, bulge2=2.0, back2=False, cuff=True, far=False):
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
    if far:
        c.img = tint(c.img)
    c.save(name, meta)
    meta[name]["skin"] = {"type": "limb", "l1": l1, "l2": l2, "w0": w0, "zone": 0.75 * wj}


def torso(meta):
    """Ape torso in profile: broad shoulder hump, deep chest, belly, seat.
    Pivot at the hips, neck at (0, TORSO_LEN)."""
    L = TORSO_LEN
    c = Canvas(112, L + 34, (54, L + 14))
    rng = rng_for("torso")
    pts = [
        (-22, -6), (-33, 2), (-39, 16), (-41, 34), (-40, 54),  # seat and back
        (-39, 70), (-31, L - 2), (-16, L + 6), (4, L + 6),  # hunched shoulder hump to neck
        (18, L + 1), (31, L - 12), (39, 60), (41, 44),  # chest
        (38, 28), (33, 14), (26, 2), (12, -6),  # belly to crotch
    ]
    pts = resample(pts + [pts[0]], 3.0)
    # smooth the polygon a little so it reads as one fur mass
    sm = []
    n = len(pts)
    for i in range(n):
        sm.append(tuple(sum(pts[(i + j) % n][k] for j in (-2, -1, 0, 1, 2)) / 5 for k in (0, 1)))
    hairs = []
    pts = tufted(sm, rng, gap=(4.0, 9.0), length=(3.0, 5.4), hairs=hairs)
    paint_fur(c, pts, rng, light=(6.0, 3.5), hairs=hairs)
    # fur partings on the chest and belly, as in the banner
    for x, y, l in [(22, 52, 7), (28, 38, 6), (18, 24, 6), (-18, 40, 7), (-8, 22, 6)]:
        c.stroke([(x, y), (x + 2.0, y - l * 0.6), (x + 3.4, y - l)], width=LINE * 0.8, colour=FUR_DEEP)
    c.save("torso", meta)
    meta["torso"]["skin"] = {"type": "torso", "len": L, "zone": 0.55 * L}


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
    """Big steel-blue foot, pivot at the ankle, toes forward (+x), sole at
    y=-ANKLE_H: a flat sole, a round heel and three toe pads."""
    k = 1.22
    c = Canvas(54, 32, (16, 12))
    sole = -ANKLE_H
    raw = []
    raw += blob(-1.5, -4.0, 6.0, 5.5, 10, math.pi * 0.55, math.pi * 1.0)
    raw += blob(-1.0, -9.5 + 3.2, 4.5, 3.2, 6, math.pi * 1.0, math.pi * 1.5)
    raw += [(8, -9.5)]
    for tx, tr in [(15.0, 3.6), (20.6, 3.4), (25.4, 3.0)]:
        raw += blob(tx, -9.5 + tr, tr, tr, 10, -math.pi * 0.5, math.pi * 0.1)
    raw += blob(23.0, -9.5 + 6.6, 5.0, 4.2, 8, math.pi * 0.1, math.pi * 0.6)
    raw += [(17, 1.2), (9, 4.8), (2, 6.2), (-4, 4.8)]
    pts = [(x * k, sole + (y + 9.5) * k) for x, y in raw]
    m = c.mask(pts)
    c.fill(m, SKIN)
    c.fill(ImageChops.subtract(m, shift_mask(m, 1.8, 3.0)), SKIN_SHADE)
    c.outline(pts)
    for tx in (18.0, 23.2):  # toe splits
        c.stroke([(tx * k, sole + 0.5), (tx * k - 0.5, sole + 4.6)], width=LINE * 0.9)
    if far:
        c.img = tint(c.img, 0.82)
    c.save(name, meta)


def hand(name, meta, far=False, fist=False):
    """Big steel-blue hand hanging from the wrist (pivot), thumb forward,
    fingers curled like the banner's."""
    c = Canvas(40, 42, (17, 6))
    pts = [(-7.5, 2.0), (7.0, 2.0), (9.5, -4.0)]
    pts += blob(13.0, -9.0, 3.6, 5.0, 12, math.pi * 0.7, -math.pi * 0.55)  # thumb
    pts += [(10.5, -13.5)]
    if fist:
        pts += blob(1.5, -16.5, 10.0, 8.5, 20, 0.0, -math.pi)
    else:
        for fx, fl in [(7.6, 23.0), (2.8, 25.0), (-2.2, 24.2), (-6.8, 20.5)]:
            pts += blob(fx, -fl + 2.6, 2.6, 3.0, 8, 0.0, -math.pi)
    pts += [(-9.4, -10.0)]
    m = c.mask(pts)
    c.fill(m, SKIN)
    c.fill(ImageChops.subtract(m, shift_mask(m, 2.0, 2.0)), SKIN_SHADE)
    c.outline(pts)
    if fist:
        c.stroke([(-3.0, -14.5), (4.5, -19.0)], width=LINE * 0.9)
    else:
        for fx in (5.2, 0.3, -4.5):
            c.stroke([(fx, -14.0), (fx, -20.0)], width=LINE * 0.9)
    if far:
        c.img = tint(c.img, 0.82)
    c.save(name, meta)


def head(meta, variant="calm"):
    src = Image.open(HEAD_SRC).convert("RGBA")
    k = HEAD_W / src.width
    w, h = HEAD_W, round(src.height * k)
    pivot = (HEAD_PIVOT_SRC[0] * k, HEAD_PIVOT_SRC[1] * k)
    big = src.resize((w * SS, h * SS), Image.LANCZOS)
    s = w * SS / src.width
    d = ImageDraw.Draw(big)
    if variant == "hit":
        for _, (x0, x1, y0, y1) in EYES_SRC:
            # eyes popped wide open, pupils shrunk to dots
            rx, ry = (x1 - x0) / 2 * s * 0.92, (y1 - y0) / 2 * s * 1.25
            cx, cy = (x0 + x1) / 2 * s, (y0 + y1) / 2 * s - ry * 0.12
            d.ellipse((cx - rx, cy - ry, cx + rx, cy + ry), fill=(255, 255, 255, 255), outline=INK + (255,), width=round(LINE * SS))
            pr = 4.5 * s
            d.ellipse((cx - pr, cy - pr * 1.1, cx + pr, cy + pr * 1.1), fill=INK + (255,))
    elif variant == "blink":
        for _, (x0, x1, y0, y1) in EYES_SRC:
            # heavy lids shut, the sleepy official look
            cx, cy = (x0 + x1) / 2 * s, (y0 + y1) / 2 * s
            rx, ry = (x1 - x0) / 2 * s * 1.04, (y1 - y0) / 2 * s * 1.15
            d.ellipse((cx - rx, cy - ry, cx + rx, cy + ry), fill=SKIN + (255,))
            d.line([(cx - rx * 0.95, cy + ry * 0.2), (cx, cy + ry * 0.55), (cx + rx * 0.95, cy + ry * 0.2)], fill=INK + (255,), width=round(LINE * SS), joint="curve")
    name = "head" if variant == "calm" else f"head_{variant}"
    big.save(os.path.join(OUT, f"{name}.png"))
    meta[name] = {"w": w, "h": h, "pivot": [round(pivot[0], 2), round(pivot[1], 2)]}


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
    for v in ("calm", "hit", "blink"):
        head(meta, v)
    for side, far in (("n", False), ("f", True)):
        limb(f"leg_{side}", THIGH, SHIN, 40, 30, 26, meta, bulge1=3.0, bulge2=2.6, back2=True, far=far)
        limb(f"arm_{side}", UPPER_ARM, FOREARM, 29, 24, 22, meta, bulge1=2.5, bulge2=2.2, far=far)
        foot(f"foot_{side}", meta, far=far)
        hand(f"hand_{side}", meta, far=far)
        hand(f"fist_{side}", meta, far=far, fist=True)
    scarf(meta)
    skel = {
        "torso": TORSO_LEN,
        "thigh": THIGH,
        "shin": SHIN,
        "ankle_h": ANKLE_H,
        "upper_arm": UPPER_ARM,
        "forearm": FOREARM,
        "shoulder_drop": SHOULDER_DROP,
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
