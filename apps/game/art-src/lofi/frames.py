"""
Frame plan for the Lofi runner atlas: which painted key, or which FILM
in-between of two keys, makes each atlas frame. Shared by interp.py (makes the
frames) and build_atlas.py (renders them in Blender).

A frame is ("key", name) or ("mix", from_name, to_name, t).
"""

# Painted keys live in ~/lofi-poses-src (800x800 RGBA, feet on row ~773).
WALK = ["01-contact", "02-down", "03-passing", "04-up", "05-contact2", "06-down2", "07-passing2", "08-up2"]

# Crop of the 800x800 painted canvas fed to FILM (multiples of 64 for the net).
CROP = (40, 136, 744, 776)  # x0, y0, x1, y1 -> 704 x 640
# Atlas frames are the crop at half size.
SCALE = 0.5
# Extra transparent canvas (source px) left of the crop: the lean shear moves the
# head and scarf tails back (left) of the feet.
MARGIN_L = 128
# Lean shear (degrees): the body leans back from the slope normal this much while
# the soles stay on the ground line. In screen space, on the 22 degree slope,
# Lofi then leans 10 degrees forward of upright, like the painted poses did.
LEAN_DEG = 12
# Sole row of the painted keys (source px).
SOLE = 772


# FILM is clean only between keys whose silhouette barely changes. Where an
# arm swings out from behind the body it doubles or drops the limb, so those
# steps hold the painted key (the Blender wind pass still moves the scarf) and
# the change lands on the cut, as in the painted walk.
WALK_TS = {
    "01-contact": (1 / 3, 2 / 3),
    "04-up": (1 / 3, 2 / 3),
}


def walk_frames():
    out = []
    for i, k in enumerate(WALK):
        nxt = WALK[(i + 1) % len(WALK)]
        out.append(("key", k))
        ts = WALK_TS.get(k)
        out.extend([("mix", k, nxt, t) for t in ts] if ts else [("key", k)] * 2)
    return out


def ramp(a: str, b: str, ts):
    return [("key", a) if t == 0 else ("key", b) if t == 1 else ("mix", a, b, t) for t in ts]


GROUPS = {
    # 24 frames, 3 per painted key: FILM in-betweens where clean, else the key held.
    "walk": walk_frames(),
    # Jump keys swap the scarf and arms from side to side, which FILM cannot
    # follow (it doubles limbs), so the jump uses the painted keys. The Blender
    # wind pass keeps repeated keys alive, and the scene adds squash and lean.
    "jump_crouch": [("key", "jump-01-crouch")] * 3,
    "jump_pushoff": [("key", "jump-02-pushoff")] * 3,
    # Air holds loop the scarf flutter on time; apex-high plays once (see blenderAnim.ts).
    "jump_rise": [("key", "jump-03-rising")] * 6,
    "jump_apex": [("key", "jump-04-apex")] * 4,
    "jump_apex_high": [("key", "jump-04-apex")] + [("key", "jump-05-apex-high")] * 3,
    "jump_fall": [("key", "jump-06-falling")] * 4,
    "jump_land": [("key", "jump-07-land")] * 4,
    # Recover blends back into the walk; FILM is clean here.
    "jump_recover": [("key", "jump-08-recover")] * 2 + ramp("jump-08-recover", "01-contact", [0.25, 0.5, 0.75]),
    "duck": [("key", "14-duck")] * 6,
    "hit": [("key", "15-hit")] * 8,
}

# Groups that loop (walk on distance, holds on time); the rest play once.
LOOPS = {"walk", "duck", "jump_rise", "jump_apex", "jump_fall"}


def all_frames():
    """Every frame in atlas order with its group."""
    out = []
    for g, frames in GROUPS.items():
        for f in frames:
            out.append((g, f))
    return out


def frame_id(f) -> str:
    if f[0] == "key":
        return f[1]
    return f"{f[1]}__{f[2]}__{f[3]:.3f}"
