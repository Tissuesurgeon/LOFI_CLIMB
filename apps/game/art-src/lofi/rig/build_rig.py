"""
Render Lofi's rig in Blender (5.2, headless). The legs, arms and torso are
skinned meshes (skin.py): each frame writes their deformed vertices. The head,
hands, feet, ruff and scarf are image planes parented to an empty, their
joint. pose.py poses everything for every atlas frame (two-bone IK legs, FK
arms, a bending spine, a scarf chain with travelling wind), and Cycles
renders each frame flat with a transparent background.

  blender -b --factory-startup --python build_rig.py -- --out build/render
  blender -b --factory-startup --python build_rig.py -- --named build/named

--out writes the atlas frames as 000.png ...; --named writes the single poses
for the painted-pose fallback and the podium (sit.png).
"""
import argparse
import math
import os
import sys

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import pose  # noqa: E402
import skin  # noqa: E402

U = 100.0  # frame px per Blender unit


def args():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="")
    ap.add_argument("--named", default="")
    ap.add_argument("--samples", type=int, default=24)
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--part", default="0/1", help="i/n: render every n-th frame from i, to split the work over processes")
    return ap.parse_args(argv)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.use_denoising = False
    sc.cycles.transparent_max_bounces = 64
    sc.cycles.max_bounces = 0
    sc.render.film_transparent = True
    sc.render.filter_size = 1.2
    sc.view_settings.view_transform = "Standard"
    sc.view_settings.look = "None"
    sc.render.resolution_x = pose.FRAME_W
    sc.render.resolution_y = pose.FRAME_H
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    sc.render.image_settings.color_depth = "8"
    cam_data = bpy.data.cameras.new("cam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = pose.FRAME_W / U
    cam = bpy.data.objects.new("cam", cam_data)
    # frame px (0..W, 0..H) map to Blender (x/U, y/U); the camera looks down -Z
    cam.location = (pose.FRAME_W / 2 / U, pose.FRAME_H / 2 / U, 50)
    sc.collection.objects.link(cam)
    sc.camera = cam
    return sc


def material(name, path):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(path)
    tex.interpolation = "Cubic"
    tex.extension = "CLIP"
    emit = nt.nodes.new("ShaderNodeEmission")
    clear = nt.nodes.new("ShaderNodeBsdfTransparent")
    mixs = nt.nodes.new("ShaderNodeMixShader")
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(tex.outputs["Color"], emit.inputs["Color"])
    nt.links.new(tex.outputs["Alpha"], mixs.inputs["Fac"])
    nt.links.new(clear.outputs[0], mixs.inputs[1])
    nt.links.new(emit.outputs[0], mixs.inputs[2])
    nt.links.new(mixs.outputs[0], out.inputs["Surface"])
    return mat


def make_part(name):
    """A joint empty with the part's image plane parented so that the
    part's pivot sits on the joint."""
    meta = pose.PARTS[name]
    w, h = meta["w"] / U, meta["h"] / U
    px, py = meta["pivot"]
    # plane corners relative to the pivot (image y down -> Blender y up)
    x0, x1 = -px / U, (meta["w"] - px) / U
    y0, y1 = -(meta["h"] - py) / U, py / U
    me = bpy.data.meshes.new(name)
    me.from_pydata([(x0, y0, 0), (x1, y0, 0), (x1, y1, 0), (x0, y1, 0)], [], [(0, 1, 2, 3)])
    uv = me.uv_layers.new(name="uv")
    for loop, (u, v) in zip(me.loops, [(0, 0), (1, 0), (1, 1), (0, 1)]):
        uv.data[loop.index].uv = (u, v)
    me.materials.append(material(name, os.path.join(HERE, "build", "parts", f"{name}.png")))
    joint = bpy.data.objects.new(f"joint_{name}", None)
    plane = bpy.data.objects.new(name, me)
    plane.parent = joint
    bpy.context.scene.collection.objects.link(joint)
    bpy.context.scene.collection.objects.link(plane)
    assert abs(w - (x1 - x0)) < 1e-6 and abs(h - (y1 - y0)) < 1e-6
    return joint, plane


def make_mesh_part(name):
    """A skinned part: its image on the skin.py grid, vertices rewritten per frame."""
    meta = pose.PARTS[name]
    rest, uvs, quads = skin.grid(meta)
    me = bpy.data.meshes.new(name)
    me.from_pydata([(x / U, y / U, 0.0) for x, y in rest], [], quads)
    uv = me.uv_layers.new(name="uv")
    for poly in me.polygons:
        for li in poly.loop_indices:
            uv.data[li].uv = tuple(uvs[me.loops[li].vertex_index])
    me.materials.append(material(name, os.path.join(HERE, "build", "parts", f"{name}.png")))
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return None, ob


def pose_scene(parts, draw_list):
    shown = set()
    for d in draw_list:
        name = d["part"]
        joint, ob = parts[name]
        if d["kind"] == "mesh":
            v = d["verts"] / U
            co = np.column_stack([v, np.full(len(v), d["layer"] * 0.01)]).astype(np.float32)
            ob.data.vertices.foreach_set("co", co.ravel())
            ob.data.update()
        else:
            joint.location = (d["x"] / U, d["y"] / U, d["layer"] * 0.01)
            joint.rotation_euler = (0, 0, math.radians(d["ang"]))
            joint.scale = (d["sx"], d["sy"], 1.0)  # squash and stretch in the part's own axes
        ob.hide_render = False
        shown.add(name)
    for name, (joint, ob) in parts.items():
        if name not in shown:
            ob.hide_render = True


def main():
    a = args()
    sc = reset_scene()
    sc.cycles.samples = a.samples
    parts = {name: (make_mesh_part(name) if "skin" in meta else make_part(name)) for name, meta in pose.PARTS.items()}
    jobs = []
    if a.out:
        os.makedirs(a.out, exist_ok=True)
        for k, (g, i, dl) in enumerate(pose.frames()):
            jobs.append((os.path.join(a.out, f"{k:03d}.png"), dl))
    if a.named:
        os.makedirs(a.named, exist_ok=True)
        for name, dl in pose.named_poses().items():
            jobs.append((os.path.join(a.named, f"{name}.png"), dl))
        jobs.append((os.path.join(a.named, "sit.png"), pose.sit_pose()))
    if a.limit:
        jobs = jobs[: a.limit]
    part, parts_n = (int(v) for v in a.part.split("/"))
    jobs = jobs[part::parts_n]
    if parts_n > 1:
        sc.render.threads_mode = "FIXED"
        sc.render.threads = max(1, (os.cpu_count() or 2) // parts_n)
    for path, dl in jobs:
        pose_scene(parts, dl)
        sc.render.filepath = path
        bpy.ops.render.render(write_still=True)
    print(f"rendered {len(jobs)} frames")


if __name__ == "__main__":
    main()
