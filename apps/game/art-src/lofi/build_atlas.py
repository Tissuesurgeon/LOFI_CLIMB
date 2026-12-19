"""
Blender stage of the Lofi runner atlas. Run with Blender 5.2:

  blender -b --factory-startup --python build_atlas.py -- --frames build/frames --out build/render

Each atlas frame (from interp.py) goes on a dense grid mesh. The red scarf
gets its own vertex group, weighted from the scarf pixels and ramped from the
knot out to the tails, and the tails are bent by a travelling wind wave whose
phase moves on every frame, so the scarf flutters smoothly through the loops.
The mesh is rendered flat (emission, Standard view) so the painted colours
come out unchanged.
"""
import argparse
import math
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from frames import CROP, GROUPS, LEAN_DEG, LOOPS, MARGIN_L, SCALE, SOLE, frame_id  # noqa: E402

W = CROP[2] - CROP[0]
H = CROP[3] - CROP[1]
CELL = 4  # px per grid cell
# Wind in source px: tail tip swing, wavelength along the tail, ramp length from the knot.
AMP = 9.0
WAVELEN = 150.0
RAMP = 110.0


def args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--frames", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--samples", type=int, default=16)
    ap.add_argument("--limit", type=int, default=0, help="render only the first N frames (for checks)")
    return ap.parse_args(argv)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = 1
    sc.cycles.use_denoising = False
    sc.render.film_transparent = True
    sc.render.filter_size = 0.8
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.look = "None"
    sc.render.resolution_x = round((W + MARGIN_L) * SCALE)
    sc.render.resolution_y = round(H * SCALE)
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    sc.render.image_settings.color_depth = "8"
    cam_data = bpy.data.cameras.new("cam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = (W + MARGIN_L) / 100.0  # 1 unit = 100 px; width fits exactly
    cam = bpy.data.objects.new("cam", cam_data)
    cam.location = (-MARGIN_L / 200.0, 0, 10)
    sc.collection.objects.link(cam)
    sc.camera = cam
    return sc


def make_plane():
    """Grid in the XY plane, 1 unit = 100 source px, origin at the crop centre."""
    nx, ny = W // CELL + 1, H // CELL + 1
    xs = np.linspace(-W / 200, W / 200, nx)
    ys = np.linspace(H / 200, -H / 200, ny)  # row 0 at the top
    verts = [(x, y, 0.0) for y in ys for x in xs]
    faces = []
    for j in range(ny - 1):
        for i in range(nx - 1):
            a = j * nx + i
            faces.append((a, a + nx, a + nx + 1, a + 1))
    me = bpy.data.meshes.new("lofi")
    me.from_pydata(verts, [], faces)
    uv = me.uv_layers.new(name="uv")
    loops_v = np.empty(len(me.loops), dtype=np.int32)
    me.loops.foreach_get("vertex_index", loops_v)
    u = (loops_v % nx) / (nx - 1)
    v = 1.0 - (loops_v // nx) / (ny - 1)
    uv.data.foreach_set("uv", np.stack([u, v], 1).ravel())
    ob = bpy.data.objects.new("lofi", me)
    bpy.context.scene.collection.objects.link(ob)
    return ob, nx, ny


def make_material():
    mat = bpy.data.materials.new("lofi")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.interpolation = "Cubic"
    tex.extension = "CLIP"
    emit = nt.nodes.new("ShaderNodeEmission")
    clear = nt.nodes.new("ShaderNodeBsdfTransparent")
    mix = nt.nodes.new("ShaderNodeMixShader")
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(tex.outputs["Color"], emit.inputs["Color"])
    nt.links.new(tex.outputs["Alpha"], mix.inputs["Fac"])
    nt.links.new(clear.outputs[0], mix.inputs[1])
    nt.links.new(emit.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs["Surface"])
    return mat, tex


def clean_mix(img: bpy.types.Image) -> None:
    """FILM leaves faint ghosts where a limb swings far: keep solid paint, drop the haze."""
    w, h = img.size
    px = np.asarray(img.pixels[:], dtype=np.float32).reshape(h, w, 4)
    a = np.clip((px[..., 3] - 0.3) / 0.4, 0, 1)
    a = a * a * (3 - 2 * a)
    # Keep only paint joined to the body: grow from the torso through solid pixels,
    # so a doubled hand or stray outline floating free of Lofi is dropped.
    solid = a > 0.5
    keep = np.zeros_like(solid)
    # Torso centre in the crop (rows count from the bottom in Blender pixel order).
    cy, cx = int(h * 0.45), int(w * 0.5)
    keep[cy - 40 : cy + 40, cx - 60 : cx + 60] = solid[cy - 40 : cy + 40, cx - 60 : cx + 60]
    while True:
        g = keep.copy()
        g[1:] |= keep[:-1]
        g[:-1] |= keep[1:]
        g[:, 1:] |= keep[:, :-1]
        g[:, :-1] |= keep[:, 1:]
        g &= solid
        if (g == keep).all():
            break
        keep = g
    # Let the soft edge around the kept paint stay.
    edge = keep.copy()
    for _ in range(2):
        e = edge.copy()
        e[1:] |= edge[:-1]
        e[:-1] |= edge[1:]
        e[:, 1:] |= edge[:, :-1]
        e[:, :-1] |= edge[:, 1:]
        edge = e
    px[..., 3] = np.where(edge, a, 0)
    img.pixels.foreach_set(px.ravel())
    img.update()


def scarf_weights(img: bpy.types.Image, nx: int, ny: int) -> tuple[np.ndarray, float]:
    """0..1 per grid vertex: scarf tail pixels, fading in from the knot."""
    px = np.asarray(img.pixels[:], dtype=np.float32).reshape(img.size[1], img.size[0], 4)[::-1]  # top row first
    r, g, b, a = px[..., 0], px[..., 1], px[..., 2], px[..., 3]
    red = (a > 0.5) & (r > 0.32) & (g < 0.22) & (b < 0.22) & (r > 1.8 * g)
    if red.sum() < 50:
        return np.zeros(nx * ny, dtype=np.float32), 0.0
    # Grow the mask so the black outline and fringe of the tails move with them.
    grown = red.copy()
    for _ in range(6):
        g2 = grown.copy()
        g2[1:] |= grown[:-1]
        g2[:-1] |= grown[1:]
        g2[:, 1:] |= grown[:, :-1]
        g2[:, :-1] |= grown[:, 1:]
        grown = g2
    # The knot: the scarf's right side sits on the neck; tails stream to the left.
    cols = np.where(red.any(axis=0))[0]
    x_left, x_right = cols.min(), cols.max()
    knot = x_right - 0.45 * (x_right - x_left)
    xs = np.arange(W)
    ramp = np.clip((knot - xs) / RAMP, 0, 1)
    ramp = ramp * ramp * (3 - 2 * ramp)
    field = grown * ramp[None, :]
    # Sample at grid vertices.
    vx = np.clip((np.arange(nx) * CELL), 0, W - 1)
    vy = np.clip((np.arange(ny) * CELL), 0, H - 1)
    return field[np.ix_(vy, vx)].astype(np.float32).ravel(), knot


def wind(base: np.ndarray, weights: np.ndarray, knot: float, phase: float) -> np.ndarray:
    """Bend the tails: a wave travelling out along the tail, bigger at the tip."""
    co = base.copy()
    x_px = base[:, 0] * 100 + W / 2
    dist = np.clip(knot - x_px, 0, None)
    tip = np.clip(dist / (RAMP * 2.2), 0, 1)
    wave = np.sin(2 * math.pi * (dist / WAVELEN - phase))
    flap = AMP * (0.35 + 0.65 * tip) * wave
    co[:, 1] += weights * flap / 100.0
    # Tails pull a touch toward the knot as they lift, so they do not stretch.
    co[:, 0] += weights * np.abs(flap) * 0.15 / 100.0
    return co


def lean(co: np.ndarray) -> np.ndarray:
    """Shear the body back from the soles so the feet stay on the slope line."""
    sole_y = (H / 2 - (SOLE - CROP[1])) / 100.0
    out = co.copy()
    out[:, 0] -= math.tan(math.radians(LEAN_DEG)) * (co[:, 1] - sole_y)
    return out


def main():
    a = args()
    os.makedirs(a.out, exist_ok=True)
    sc = reset_scene()
    sc.cycles.samples = a.samples
    ob, nx, ny = make_plane()
    mat, tex = make_material()
    ob.data.materials.append(mat)
    base = np.empty(len(ob.data.vertices) * 3, dtype=np.float32)
    ob.data.vertices.foreach_get("co", base)
    base = base.reshape(-1, 3)
    images = {}
    n = 0
    for group, frames in GROUPS.items():
        count = len(frames)
        for j, f in enumerate(frames):
            fid = frame_id(f)
            if fid not in images:
                images[fid] = bpy.data.images.load(os.path.join(a.frames, f"{fid}.png"))
                images[fid].alpha_mode = "STRAIGHT"
                if f[0] == "mix":
                    clean_mix(images[fid])
            img = images[fid]
            tex.image = img
            weights, knot = scarf_weights(img, nx, ny)
            # Walk loops twice per cycle of keys (one flap per step); others once per group.
            cycles = 4 if group == "walk" else (1 if group in LOOPS else 0.6)
            phase = cycles * j / count if group in LOOPS else cycles * j / max(1, count - 1)
            co = lean(wind(base, weights, knot, phase))
            ob.data.vertices.foreach_set("co", co.ravel())
            ob.data.update()
            sc.render.filepath = os.path.join(a.out, f"{n:03d}.png")
            bpy.ops.render.render(write_still=True)
            print(f"rendered {n:03d} {group}[{j}] {fid}", flush=True)
            n += 1
            if a.limit and n >= a.limit:
                print("frames", n)
                return
    print("frames", n)


main()
