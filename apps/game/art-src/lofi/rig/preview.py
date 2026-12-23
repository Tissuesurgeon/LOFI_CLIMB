"""
Quick PIL/numpy preview of the rig (no Blender): composites the rigid parts
and rasterises the skinned meshes for each atlas frame, then writes a contact
sheet. Also computes the contact shadows (contact_shadow), which pack.py
applies to the Blender renders.

  python -I preview.py OUT.png [group ...]
"""
import math
import os
import sys
from multiprocessing import Pool

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pose  # noqa: E402
import skin  # noqa: E402

PARTS_DIR = os.path.join(pose.HERE, "build", "parts")
K = 2  # preview supersampling
_cache = {}
_tex = {}
_grid = {}


def part_img(name):
    if name not in _cache:
        im = Image.open(os.path.join(PARTS_DIR, f"{name}.png")).convert("RGBA")
        meta = pose.PARTS[name]
        _cache[name] = im.resize((round(meta["w"] * K), round(meta["h"] * K)), Image.LANCZOS)
    return _cache[name]


def texture(name):
    """Premultiplied float texture for mesh sampling."""
    if name not in _tex:
        a = np.asarray(part_img(name)).astype(np.float32) / 255.0
        a[..., :3] *= a[..., 3:4]
        _tex[name] = a
    return _tex[name]


def grid_of(name):
    if name not in _grid:
        _, uvs, quads = skin.grid(pose.PARTS[name])
        tris = []
        for a, b, c, d in quads:
            tris += [(a, b, c), (a, c, d)]
        _grid[name] = (uvs, np.array(tris))
    return _grid[name]


def raster_mesh(buf, name, verts, h, tex=None):
    """Draw a skinned mesh into buf (premultiplied RGBA float, preview px)."""
    tex = texture(name) if tex is None else tex
    th, tw = tex.shape[:2]
    uvs, tris = grid_of(name)
    P = np.stack([verts[:, 0] * K, (h - verts[:, 1]) * K], 1)
    H, W = buf.shape[:2]
    for t in tris:
        p = P[t]
        x0, y0 = np.floor(p.min(0)).astype(int)
        x1, y1 = np.ceil(p.max(0)).astype(int)
        x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, W - 1), min(y1, H - 1)
        if x1 < x0 or y1 < y0:
            continue
        ys, xs = np.mgrid[y0 : y1 + 1, x0 : x1 + 1]
        px, py = xs + 0.5, ys + 0.5
        (ax, ay), (bx, by), (cx, cy) = p
        den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(den) < 1e-9:
            continue
        l1 = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) / den
        l2 = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / den
        l3 = 1 - l1 - l2
        inside = (l1 >= -1e-4) & (l2 >= -1e-4) & (l3 >= -1e-4)
        if not inside.any():
            continue
        uv = l1[..., None] * uvs[t[0]] + l2[..., None] * uvs[t[1]] + l3[..., None] * uvs[t[2]]
        u = np.clip((uv[..., 0] * tw).astype(int), 0, tw - 1)
        v = np.clip(((1 - uv[..., 1]) * th).astype(int), 0, th - 1)
        src = tex[v, u]
        src = src * inside[..., None]
        dst = buf[y0 : y1 + 1, x0 : x1 + 1]
        dst[:] = src + dst * (1 - src[..., 3:4])


def draw_item(buf, d, h):
    """Composite one draw-list item over buf (premultiplied, preview px)."""
    if d["kind"] == "mesh":
        raster_mesh(buf, d["part"], d["verts"], h)
        return
    im = part_img(d["part"])
    px, py = pose.PARTS[d["part"]]["pivot"]
    sx, sy = d["sx"], d["sy"]
    if sx != 1.0 or sy != 1.0:  # scale in the part's own axes, about its pivot
        im = im.resize((max(1, round(im.width * sx)), max(1, round(im.height * sy))), Image.LANCZOS)
        px, py = px * sx, py * sy
    ang = d["ang"]
    big = im.rotate(ang, resample=Image.BICUBIC, expand=True)
    cx, cy = im.width / 2, im.height / 2
    vx, vy = px * K - cx, py * K - cy
    a = math.radians(ang)
    # image coords are y down: a CCW (on screen) turn is (vx cos + vy sin, -vx sin + vy cos)
    rx = vx * math.cos(a) + vy * math.sin(a)
    ry = -vx * math.sin(a) + vy * math.cos(a)
    ox = round(d["x"] * K - (big.width / 2 + rx))
    oy = round((h - d["y"]) * K - (big.height / 2 + ry))
    src = np.asarray(big).astype(np.float32) / 255.0
    src[..., :3] *= src[..., 3:4]
    x0, y0 = max(0, ox), max(0, oy)
    x1, y1 = min(buf.shape[1], ox + big.width), min(buf.shape[0], oy + big.height)
    if x1 <= x0 or y1 <= y0:
        return
    s = src[y0 - oy : y1 - oy, x0 - ox : x1 - ox]
    dst = buf[y0:y1, x0:x1]
    dst[:] = s + dst * (1 - s[..., 3:4])


# Contact shadows. White fur on white fur only separates with a shadow, as in
# the official art: each near limb casts a soft copy of its silhouette down
# and back (light from the upper right) onto whatever lies under it (torso,
# head, far limbs), never onto the sky. The limb's top, which melts into the
# body, casts nothing.
SHADOW_PARTS = {"arm_n": 0.42, "leg_n": 0.36}
SHADOW_OFFSET = (-2.6, -2.2)  # frame px
SHADOW_BLUR = 1.6
SHADOW_TONE = np.array([0.70, 0.73, 0.79], np.float32)  # multiplies the colour under it
_shadow_tex = {}


def shadow_texture(name):
    if name not in _shadow_tex:
        tex = texture(name).copy()
        meta = pose.PARTS[name]
        th = tex.shape[0]
        py = meta["pivot"][1] / meta["h"] * th  # pivot row (texture px)
        fade_px = meta["skin"]["w0"] * 0.9 / meta["h"] * th
        rows = np.arange(th, dtype=np.float32)
        k = np.clip((rows - py) / fade_px, 0, 1)
        a = tex[..., 3] * (k * k * (3 - 2 * k))[:, None]
        tex = np.zeros_like(tex)
        tex[..., 3] = a
        _shadow_tex[name] = tex
    return _shadow_tex[name]


def _alpha(items, h, w):
    buf = np.zeros((h * K, w * K, 4), np.float32)
    for d in items:
        draw_item(buf, d, h)
    return buf[..., 3]


def contact_shadow(draw_list, w=pose.FRAME_W, h=pose.FRAME_H):
    """(h, w) shadow strength 0..1 for a draw list, frame px."""
    items = sorted(draw_list, key=lambda d: d["layer"])
    total = np.zeros((h * K, w * K), np.float32)
    for d in items:
        if d["kind"] != "mesh" or d["part"] not in SHADOW_PARTS:
            continue
        L = d["layer"]
        buf = np.zeros((h * K, w * K, 4), np.float32)
        verts = d["verts"] + np.array(SHADOW_OFFSET)
        raster_mesh(buf, d["part"], verts, h, tex=shadow_texture(d["part"]))
        cast = Image.fromarray((buf[..., 3] * 255).clip(0, 255).astype(np.uint8))
        cast = np.asarray(cast.filter(ImageFilter.GaussianBlur(SHADOW_BLUR * K))).astype(np.float32) / 255.0
        under = _alpha([e for e in items if e["layer"] < L], h, w)
        over = _alpha([e for e in items if e["layer"] >= L], h, w)
        f = SHADOW_PARTS[d["part"]] * cast * under * (1 - over)
        total = 1 - (1 - total) * (1 - f)
    return np.asarray(Image.fromarray(total).resize((w, h), Image.BILINEAR))


def apply_shadow(im, draw_list):
    """Darken an RGBA frame (PIL) by the contact shadows of its draw list."""
    f = contact_shadow(draw_list, im.width, im.height)[..., None]
    a = np.asarray(im).astype(np.float32)
    a[..., :3] *= 1 - f * (1 - SHADOW_TONE)
    return Image.fromarray(a.clip(0, 255).astype(np.uint8), "RGBA")


def render(draw_list, w=pose.FRAME_W, h=pose.FRAME_H, shadows=True):
    buf = np.zeros((h * K, w * K, 4), np.float32)
    for d in sorted(draw_list, key=lambda d: d["layer"]):
        draw_item(buf, d, h)
    a = buf[..., 3:4]
    rgb = np.where(a > 0, buf[..., :3] / np.maximum(a, 1e-6), 0)
    out = np.concatenate([rgb, a], 2)
    im = Image.fromarray((out * 255).clip(0, 255).astype(np.uint8), "RGBA")
    im = im.resize((w, h), Image.LANCZOS)
    return apply_shadow(im, draw_list) if shadows else im


def sheet(frames, cols=8, bg=(170, 205, 235, 255)):
    w, h = pose.FRAME_W, pose.FRAME_H
    rows = (len(frames) + cols - 1) // cols
    s = Image.new("RGBA", (cols * w, rows * h), bg)
    d = ImageDraw.Draw(s)
    for i, (label, im) in enumerate(frames):
        x, y = (i % cols) * w, (i // cols) * h
        d.line([(x, y + h - pose.GROUND_Y), (x + w, y + h - pose.GROUND_Y)], fill=(90, 110, 140, 255))
        s.alpha_composite(im, (x, y))
        d.text((x + 4, y + 4), label, fill=(0, 0, 0, 255))
    return s


def main():
    out = sys.argv[1]
    groups = set(sys.argv[2:])
    todo = [(g, i, dl) for g, i, dl in pose.frames() if not groups or g in groups]
    with Pool(max(1, (os.cpu_count() or 2) - 2)) as pool:
        ims = pool.map(render, [dl for _, _, dl in todo])
    frames = [(f"{g}:{i}", im) for (g, i, _), im in zip(todo, ims)]
    sheet(frames).save(out)
    print(out, len(frames))


if __name__ == "__main__":
    main()
