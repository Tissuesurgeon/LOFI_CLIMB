"""
Skinned meshes for Lofi's bending parts (legs, arms, torso), in the way
Spine, Godot's 2D skeletons and Grease Pencil rigs bend art: each part's image
sits on a grid mesh, and every vertex follows a weighted blend of up to three
bones (linear blend skinning). Weights fade across each joint, so a knee or an
elbow bends like a sleeve instead of pivoting like a hinge. The top of each
limb is weighted to the body bone, so the limb grows out of the fur instead
of turning on a pin.

On top of the skin, drag(): a simple form of velocity skinning (Rohmer et al.
2021) that pushes each vertex against its frame-to-frame motion, more at the
fur's edge than along the bone, so the fur trails fast moves.

Coordinates: part-local frame px, y up, origin at the part's pivot (the top
joint for limbs, the hips for the torso), as in parts.py.
"""
import numpy as np

GRID = {"limb": (6, 30), "torso": (10, 14)}


def smoothstep(x):
    x = np.clip(x, 0.0, 1.0)
    return x * x * (3 - 2 * x)


def grid(meta):
    """Rest vertices (N, 2), UVs (N, 2) and quads for a part's image."""
    nx, ny = GRID[meta["skin"]["type"]]
    w, h = meta["w"], meta["h"]
    px, py = meta["pivot"]
    xs = np.linspace(-px, w - px, nx + 1)
    ys = np.linspace(py, py - h, ny + 1)  # top row first
    X, Y = np.meshgrid(xs, ys)
    verts = np.stack([X.ravel(), Y.ravel()], 1)
    U, V = np.meshgrid(np.linspace(0, 1, nx + 1), np.linspace(1, 0, ny + 1))
    uvs = np.stack([U.ravel(), V.ravel()], 1)
    quads = []
    for j in range(ny):
        for i in range(nx):
            a = j * (nx + 1) + i
            quads.append((a, a + nx + 1, a + nx + 2, a + 1))  # CCW seen from +z (y up)
    return verts, uvs, quads


def weights(meta, verts):
    """(N, 3) bone weights for a limb (body, upper, lower) or (N, 2) for
    the torso (belly, chest)."""
    sk = meta["skin"]
    d = -verts[:, 1]  # distance down the limb from the top joint
    if sk["type"] == "limb":
        w0, l1, zj = sk["w0"], sk["l1"], sk["zone"]
        root = 1 - smoothstep((d + 0.35 * w0) / (0.9 * w0))
        low = smoothstep((d - (l1 - zj / 2)) / zj)
        up = np.clip(1 - root - low, 0, 1)
        W = np.stack([root, up, low], 1)
    else:
        half = sk["len"] / 2
        z = sk["zone"]
        chest = smoothstep((verts[:, 1] - (half - z / 2)) / z)
        W = np.stack([1 - chest, chest], 1)
    return W / W.sum(1, keepdims=True)


def rot(v, deg):
    a = np.radians(deg)
    c, s = np.cos(a), np.sin(a)
    return np.stack([v[:, 0] * c - v[:, 1] * s, v[:, 0] * s + v[:, 1] * c], 1)


def deform(rest, W, bones, scale=(1.0, 1.0)):
    """Linear blend skinning. bones: [(world_pos, world_angle, rest_joint)];
    scale squashes the rest shape (torso) before it is posed."""
    v = rest * np.asarray(scale)
    out = np.zeros_like(v)
    for k, (pos, ang, joint) in enumerate(bones):
        out += W[:, k : k + 1] * (np.asarray(pos) + rot(v - np.asarray(joint), ang))
    return out


DRAG_MAX = 7.0  # frame px


def drag(cur, prev, rest, meta, k=0.45):
    """Velocity skinning, simplified: offset each vertex against its motion
    since the last frame, scaled by how far out from the bone axis it lies
    (the fur edge trails, the core does not)."""
    half = max(1.0, meta["skin"]["w0"] / 2 if meta["skin"]["type"] == "limb" else meta["w"] / 2)
    edge = np.clip(np.abs(rest[:, 0]) / half, 0, 1) ** 1.5
    off = k * edge[:, None] * (cur - prev)
    # a fast swing (a thrown fist) would tear the fur edge, so the trail is capped
    size = np.linalg.norm(off, axis=1, keepdims=True)
    return cur - off * np.minimum(1.0, DRAG_MAX / np.maximum(size, 1e-6))
