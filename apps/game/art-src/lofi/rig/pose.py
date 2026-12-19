"""
Lofi's skeleton, poses and animation groups. Pure Python (Blender's Python
imports it too). Works in atlas-frame px, y up, angles in degrees, CCW
positive. Limbs hang straight down at angle 0, so a positive thigh or
shoulder angle swings it forward (+x, the way Lofi runs).

frames() returns, for every atlas frame in order, its group and a draw list
of (part, x, y, angle, layer, sx, sy): the pivot of each part in frame px
(origin at the bottom-left of the frame), its world angle and its scale.

The motion avoids the stiff cut-out look: the spine bends in two pieces, the
torso squashes and stretches with each step and landing, the arms, hands and
head trail the body (overlap), and jump poses ease in with a small overshoot.
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import skin  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))

FRAME_W, FRAME_H = 416, 320
# The ground point under the hips: the origin the game sets on the sprite.
ROOT_X, GROUND_Y = 176, 6

with open(os.path.join(HERE, "build", "parts.json")) as _f:
    _J = json.load(_f)
SK = _J["skeleton"]
PARTS = _J["parts"]
TORSO, THIGH, SHIN, ANKLE_H = SK["torso"], SK["thigh"], SK["shin"], SK["ankle_h"]
UPPER, FORE = SK["upper_arm"], SK["forearm"]
SHOULDER_DROP = SK["shoulder_drop"]
SEGS, SEG_LEN = SK["scarf_segs"], SK["scarf_seg_len"]
# Rest grid and bone weights of each skinned part (skin.py).
MESHES = {}
for _name, _meta in PARTS.items():
    if "skin" in _meta:
        _rest, _uvs, _quads = skin.grid(_meta)
        MESHES[_name] = (_rest, skin.weights(_meta, _rest))
# The game draws Lofi inside the slope container, tilted SLOPE degrees uphill
# (ground rising to the right). Frames are drawn in that slope frame: the
# ground is the flat bottom line, and the body is turned SLOPE degrees forward
# so he stands world-upright on the incline (see solve()).
SLOPE = 22.0
TOE = (22.0, -ANKLE_H)  # ball of the foot from the ankle, flat foot
HEEL = (-2.4, -ANKLE_H)
# The key poses below were laid out for legs 74 px long with the ankle 9.5 px
# up; K scales their heights and reaches to the current skeleton.
K = (THIGH + SHIN + ANKLE_H) / (74 + 9.5)

# Group frame counts: must match LOFI_ANIM.groups in src/game/blenderAnim.ts.
COUNTS = {
    "walk": 24,
    "jump_crouch": 3,
    "jump_pushoff": 3,
    "jump_rise": 6,
    "jump_apex": 4,
    "jump_apex_high": 4,
    "jump_fall": 4,
    "jump_land": 4,
    "jump_recover": 5,
    "duck": 6,
    "hit": 8,
}
LOOPS = {"walk", "duck", "jump_rise", "jump_apex", "jump_fall"}


# ----------------------------------------------------------------- maths


def rot(v, deg):
    a = math.radians(deg)
    c, s = math.cos(a), math.sin(a)
    return (v[0] * c - v[1] * s, v[0] * s + v[1] * c)


def add(a, b):
    return (a[0] + b[0], a[1] + b[1])


def sub(a, b):
    return (a[0] - b[0], a[1] - b[1])


def lerp(a, b, t):
    return a + (b - a) * t


def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def back(t, s=1.5):
    """Ease out with a small overshoot past the target before settling."""
    t = max(0.0, min(1.0, t)) - 1
    return 1 + (s + 1) * t ** 3 + s * t ** 2


def down_angle(v):
    """World angle of a limb hanging along vector v (0 = straight down)."""
    return math.degrees(math.atan2(v[0], -v[1]))


def two_bone(hip, target, l1, l2, bend=-1):
    """Angles (world) of thigh and shin reaching target. bend=-1 puts the
    knee forward (+x) of the hip-ankle line, like a real knee."""
    d = sub(target, hip)
    dist = math.hypot(*d)
    dist = max(abs(l1 - l2) + 1e-3, min(l1 + l2 - 1e-3, dist))
    base = down_angle(d)
    cos_a = (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist)
    a = math.degrees(math.acos(max(-1.0, min(1.0, cos_a))))
    thigh = base - bend * a
    knee = add(hip, rot((0, -l1), thigh))
    shin = down_angle(sub(target, knee)) if math.hypot(*sub(target, knee)) > 1e-6 else thigh
    return thigh, shin, knee


# ----------------------------------------------------------------- poses

# A pose:
# - lean: deg forward of world upright; bend: extra forward bend of the chest
#   over the belly;
# - sq: torso height scale (squash < 1 < stretch);
# - hip: (x, y) from the ground point in world-upright axes;
# - an / af and fn / ff: each foot's ankle target and foot angle in the slope
#   frame (deg, CCW: positive lifts the toes). air=True poses give their feet in
#   world-upright axes and are converted;
# - sn / sf: each arm's shoulder, elbow and wrist angles (local; positive swings
#   forward);
# - head tilt, face, hand shape, and scarf droop (deg; positive hangs the tail
#   lower).

BASE = {
    "lean": 12.0,
    "bend": 8.0,
    "sq": 1.0,
    "hip": (0.0, 79.0),
    "an": (8.0, ANKLE_H),
    "af": (-8.0, ANKLE_H),
    "fn": 0.0,
    "ff": 0.0,
    "sn": (8.0, 24.0, 6.0),
    "sf": (-8.0, 24.0, 6.0),
    "head": 0.0,
    "face": "head",
    "hand": "hand",
    "droop": 12.0,
}


def P(air=False, scaled=True, **kw):
    """A key pose. scaled=True maps heights and reaches laid out for the old
    74 px legs onto the current skeleton (see K)."""
    p = dict(BASE)
    p.update(kw)
    if scaled:
        hx, hy = p["hip"]
        p["hip"] = (hx * K, hy * K)
        for f in ("an", "af"):
            x, y = p[f]
            p[f] = (x * K, ANKLE_H + (y - 9.5) * K)
    if air:  # world-upright feet -> slope frame
        p["an"], p["af"] = rot(p["an"], -SLOPE), rot(p["af"], -SLOPE)
        p["fn"], p["ff"] = p["fn"] - SLOPE, p["ff"] - SLOPE
    return p


# Keys that ease in with overshoot (they swing, so a little follow-through
# reads as weight); the rest blend smoothly.
OVERSHOOT = {"sn", "sf", "head", "droop", "bend"}


def mix(a, b, t, overshoot=False):
    out = {}
    for k, va in a.items():
        vb = b[k]
        tk = back(t) if overshoot and k in OVERSHOOT else t
        if isinstance(va, tuple):
            out[k] = tuple(lerp(x, y, tk) for x, y in zip(va, vb))
        elif isinstance(va, (int, float)):
            out[k] = lerp(va, vb, tk)
        else:
            out[k] = va if t < 0.5 else vb
    return out


# Stride: half the distance a planted foot travels back during its stance.
STRIDE_A = 34.0
# Centre of the planted stretch, forward of the ground point (slope frame):
# uphill, the feet land ahead so the upright hips stay in reach.
STANCE_C = 12.0
# Fraction of the cycle each foot is on the ground: under half, so there is a
# short flight between steps (a jog up the hill, not a stroll).
STANCE = 0.38
LIFT = 28.0


def stride_px():
    """Ground distance (frame px) of one full walk cycle with planted feet."""
    return 2 * STRIDE_A / STANCE


def _contact_x(u):
    return STANCE_C + STRIDE_A - 2 * STRIDE_A * u


def _stance_ankle(u):
    """Ankle and foot angle while the foot is planted (u: 0..1 of stance)."""
    c = _contact_x(u)
    if u < 0.14:  # heel strike: toes come down about the heel
        a = 16.0 * (1 - u / 0.14) ** 2
        heel = (c + HEEL[0], 0.0)
        return sub(heel, rot(HEEL, a)), a
    if u > 0.66:  # heel lifts: the foot rolls onto the ball
        a = -42.0 * ((u - 0.66) / 0.34) ** 1.5
        toe = (c + TOE[0], 0.0)
        return sub(toe, rot(TOE, a)), a
    return (c, ANKLE_H), 0.0


def foot_cycle(p):
    """Ankle position and foot angle for one leg at cycle phase p (0..1)."""
    p %= 1.0
    if p < STANCE:
        return _stance_ankle(p / STANCE)
    u = (p - STANCE) / (1 - STANCE)
    (x0, y0), a0 = _stance_ankle(1.0)
    (x1, y1), a1 = _stance_ankle(0.0)
    s = smooth(u)
    x = lerp(x0, x1, s)
    y = lerp(y0, y1, u) + LIFT * math.sin(math.pi * u) ** 0.9
    a = lerp(a0, a1, smooth(u * 1.2))
    if 0.2 < u < 0.8:  # toes pull up through the swing
        a += 10 * math.sin(math.pi * (u - 0.2) / 0.6)
    return (x, y), a


def _arm_swing(phi):
    """Near shoulder angle over the cycle: back while the near foot is forward."""
    return -36 * math.cos(2 * math.pi * phi) + 8


def walk_pose(phi):
    """Walk cycle pose, phi 0..1 over two steps. phi=0: near foot strikes."""
    w = 2 * math.pi
    an, fn = foot_cycle(phi)
    af, ff = foot_cycle(phi + 0.5)
    hip_y = 79.0 - 5.5 * math.cos(2 * w * (phi - 0.22))  # deep down pose, then the push to the peak

    def arm(ph):
        # overlap: the elbow and hand follow the shoulder a little late, so
        # the hands flop instead of swinging locked to the upper arm
        s = _arm_swing(ph - 0.04)
        s_late = _arm_swing(ph - 0.10)
        e = 50 + 24 * max(0.0, s_late / 44)
        wr = 8 - 0.45 * (_arm_swing(ph) - _arm_swing(ph - 0.14))
        return (s, e, wr)

    return P(
        scaled=False,
        lean=14.0 + 1.8 * math.sin(2 * w * (phi - 0.24)),
        bend=9.0 + 3.0 * math.sin(w * phi),  # hunched; the chest counter-rotates over the hips
        sq=1.0 - 0.05 * math.cos(2 * w * (phi - 0.22)),  # heavy squash on the down, stretch in the air
        hip=(1.2 * math.sin(2 * w * phi), hip_y),
        an=an,
        af=af,
        fn=fn,
        ff=ff,
        sn=arm(phi),
        sf=arm(phi + 0.5),
        head=-3.0 - 2.5 * math.cos(2 * w * (phi - 0.28)),  # bob lags the hips
        droop=12.0,
        hand="fist",
    )


IDLE = P(lean=3.0, hip=(0.0, 81.5), an=(7.0, 9.5), af=(-7.0, 9.5), sn=(4.0, 12.0, 4.0), sf=(-4.0, 12.0, 4.0), head=0.0, droop=28.0)
CROUCH = P(lean=26.0, bend=14.0, sq=0.93, hip=(3.0, 60.0), an=(10.0, 9.5), af=(-10.0, 9.5), sn=(-48.0, 26.0, 10.0), sf=(-58.0, 22.0, 10.0), head=0.0, droop=20.0)
PUSHOFF = P(
    lean=16.0, bend=4.0, sq=1.06, hip=(5.0, 86.0), an=(16.0, 18.0), af=(-2.0, 26.0), fn=-45.0, ff=-30.0,
    sn=(100.0, 26.0, 10.0), sf=(125.0, 34.0, 10.0), head=-6.0, droop=30.0, hand="fist",
)
RISE = P(
    air=True, lean=8.0, bend=4.0, sq=1.05, hip=(2.0, 88.0), an=(16.0, 34.0), af=(-14.0, 22.0), fn=12.0, ff=-24.0,
    sn=(118.0, 26.0, 10.0), sf=(150.0, 20.0, 10.0), head=-6.0, droop=40.0, hand="fist",
)
APEX = P(
    air=True, lean=12.0, bend=10.0, hip=(0.0, 86.0), an=(16.0, 42.0), af=(-6.0, 36.0), fn=8.0, ff=-10.0,
    sn=(95.0, 40.0, 8.0), sf=(70.0, 46.0, 8.0), head=-6.0, droop=8.0,
)
APEX_HIGH = P(
    air=True, lean=4.0, bend=2.0, sq=1.04, hip=(0.0, 88.0), an=(14.0, 36.0), af=(-20.0, 24.0), fn=10.0, ff=-28.0,
    sn=(128.0, 30.0, 4.0), sf=(165.0, 12.0, 4.0), head=-8.0, droop=0.0,
)
FALL = P(
    air=True, lean=4.0, sq=1.02, hip=(0.0, 86.0), an=(14.0, 22.0), af=(-12.0, 30.0), fn=14.0, ff=-14.0,
    sn=(118.0, 56.0, 14.0), sf=(132.0, 48.0, 14.0), head=-2.0, droop=-14.0,
)
LAND = P(lean=28.0, bend=14.0, sq=0.91, hip=(4.0, 57.0), an=(13.0, 9.5), af=(-11.0, 9.5), sn=(36.0, 40.0, 10.0), sf=(22.0, 40.0, 10.0), head=2.0, droop=34.0)
DUCK = P(lean=46.0, bend=12.0, sq=0.95, hip=(4.0, 44.0), an=(22.0, 9.5), af=(-14.0, 9.5), sn=(58.0, 34.0, 10.0), sf=(40.0, 34.0, 10.0), head=12.0, droop=4.0)
HIT0 = P(
    air=True, lean=-18.0, bend=-6.0, hip=(-4.0, 80.0), an=(18.0, 26.0), af=(4.0, 14.0), fn=24.0, ff=10.0,
    sn=(70.0, 50.0, 20.0), sf=(150.0, 30.0, 10.0), head=18.0, face="head_hit", droop=-20.0,
)
HIT1 = P(
    air=True, lean=-44.0, bend=-10.0, hip=(-12.0, 66.0), an=(30.0, 42.0), af=(14.0, 30.0), fn=30.0, ff=20.0,
    sn=(95.0, 70.0, 30.0), sf=(175.0, 20.0, 10.0), head=26.0, face="head_hit", droop=-36.0,
)
SIT = P(lean=-4.0, hip=(0.0, 26.0), an=(30.0, 9.5), af=(22.0, 9.5), fn=8.0, ff=6.0, sn=(30.0, 60.0, 10.0), sf=(18.0, 70.0, 10.0), head=-2.0, face="head", droop=40.0)


def breathe(p, t, depth=1.0):
    """Loop-safe breathing for held poses: the chest rises, the shoulders lift."""
    q = dict(p)
    b = math.sin(math.tau * t)
    q["sq"] = p["sq"] + 0.015 * depth * b
    q["sn"] = (p["sn"][0] + 2.5 * depth * b,) + tuple(p["sn"][1:])
    q["sf"] = (p["sf"][0] + 2.5 * depth * b,) + tuple(p["sf"][1:])
    return q


def group_frames(group):
    """List of (pose, t) for each frame; t is a loop-safe time 0..1."""
    n = COUNTS[group]
    ts = [i / n for i in range(n)]
    if group == "walk":
        return [(walk_pose(t), t) for t in ts]
    if group == "jump_crouch":
        return [(mix(walk_pose(0.0), CROUCH, smooth((i + 1) / n), True), i / n) for i in range(n)]
    if group == "jump_pushoff":
        return [(mix(CROUCH, PUSHOFF, smooth((i + 1) / n), True), i / n) for i in range(n)]
    if group == "jump_rise":  # loops on time: settle into RISE with a little float
        return [(breathe(mix(RISE, PUSHOFF, 0.08 * (1 + math.cos(math.tau * t)) / 2), t), t) for t in ts]
    if group == "jump_apex":
        return [(breathe(mix(APEX, RISE, 0.1 * (1 + math.cos(math.tau * t)) / 2), t), t) for t in ts]
    if group == "jump_apex_high":  # plays once: tuck, then arms thrown up
        return [(mix(APEX, APEX_HIGH, (i + 0.5) / (n - 0.5), True), i / n) for i in range(n)]
    if group == "jump_fall":  # arms wave as he drops
        out = []
        for t in ts:
            p = dict(FALL)
            wv = math.sin(math.tau * t)
            wl = math.sin(math.tau * t - 0.9)  # forearms trail the upper arms
            p["sn"] = (FALL["sn"][0] + 10 * wv, FALL["sn"][1] + 12 * wl, FALL["sn"][2] + 8 * wl)
            p["sf"] = (FALL["sf"][0] - 10 * wv, FALL["sf"][1] - 10 * wl, FALL["sf"][2] - 8 * wl)
            out.append((breathe(p, t, 0.5), t))
        return out
    if group == "jump_land":
        return [(mix(FALL, LAND, smooth((i + 1) / n), True), i / n) for i in range(n)]
    if group == "jump_recover":  # out of the squash into walk frame 0
        return [(mix(LAND, walk_pose(0.0), smooth((i + 1) / (n + 1)), True), i / n) for i in range(n)]
    if group == "duck":  # breathing and a small bob, loop-safe
        out = []
        for t in ts:
            p = breathe(DUCK, t)
            p["hip"] = (DUCK["hip"][0], DUCK["hip"][1] + 1.2 * math.sin(math.tau * t))
            p["lean"] = DUCK["lean"] - 1.5 * math.sin(math.tau * t)
            out.append((p, t))
        return out
    if group == "hit":
        return [(mix(HIT0, HIT1, i / (n - 1), True), i / n) for i in range(n)]
    raise KeyError(group)


# ----------------------------------------------------------------- skeleton


def solve(pose, t, wind_cycles=1, motion=0.0, slope=SLOPE):
    """Draw list for a pose, frame px y up, in the slope frame (slope=0 for a
    flat-ground pose such as the podium). Rigid parts are
    {"kind": "rigid", part, x, y, ang, layer, sx, sy}; bending parts are
    {"kind": "mesh", part, layer, verts} with their skinned vertices."""
    root = (ROOT_X, GROUND_Y)
    hip = add(root, rot(pose["hip"], -slope))
    belly_ang = -pose["lean"] - slope
    chest_ang = belly_ang - pose["bend"]
    sq = pose["sq"]
    sx = 1.0 + (1.0 - sq) * 0.7  # wider as it gets shorter
    draw = []

    def place(part, at, ang, layer, psx=1.0, psy=1.0):
        draw.append({"kind": "rigid", "part": part, "x": at[0], "y": at[1], "ang": ang, "layer": layer, "sx": psx, "sy": psy})

    def mesh(part, layer, bones, scale=(1.0, 1.0)):
        rest, W = MESHES[part]
        draw.append({"kind": "mesh", "part": part, "layer": layer, "verts": skin.deform(rest, W, bones, scale)})

    # torso: one skinned mass bending at the waist, squashing about the hips
    half = TORSO * sq * 0.5
    mid = add(hip, rot((0, half), belly_ang))
    neck = add(mid, rot((0, half), chest_ang))
    mesh("torso", 50, [(hip, belly_ang, (0.0, 0.0)), (mid, chest_ang, (0.0, half))], (sx, sq))
    place("ruff", add(neck, rot((2, -3), chest_ang)), -slope - pose["lean"] * 0.55, 58)
    # the head sits down into the shoulders (hunched, like the banner)
    place(pose["face"], add(neck, rot((4, -8), chest_ang)), -slope - pose["lean"] * 0.3 + pose["head"], 62)

    # legs: two-bone IK to the ankle targets; the far leg a touch behind.
    # The leg mesh's top follows the belly, so it grows out of the hip fur.
    for side, layer, dx in (("f", 20, -5.0), ("n", 54, 5.0)):
        hj = add(hip, rot((dx, 4.0), belly_ang))
        tgt = add(root, pose["a" + side])
        th, sh, knee = two_bone(hj, tgt, THIGH, SHIN)
        ankle = add(knee, rot((0, -SHIN), sh))
        mesh(f"leg_{side}", layer, [(hj, belly_ang, (0.0, 0.0)), (hj, th, (0.0, 0.0)), (knee, sh, (0.0, -THIGH))])
        place(f"foot_{side}", ankle, pose["f" + side], layer + 2)

    # arms: FK from the shoulder, local to the chest, held a little away from
    # the body so they read against the torso
    for side, layer, dx in (("f", 10, -4.0), ("n", 70, 7.0)):
        s, e, w = pose["s" + side]
        sh_pos = add(neck, rot((dx, -SHOULDER_DROP), chest_ang))
        a1 = chest_ang + s + 6.0
        elbow = add(sh_pos, rot((0, -UPPER), a1))
        a2 = a1 + e
        wrist = add(elbow, rot((0, -FORE), a2))
        mesh(f"arm_{side}", layer, [(sh_pos, chest_ang, (0.0, 0.0)), (sh_pos, a1, (0.0, 0.0)), (elbow, a2, (0.0, -UPPER))])
        place(f"{pose['hand']}_{side}", wrist, a2 + w, layer + 2)

    # scarf: wrap at the neck, tail trailing back (-x) in the wind. Each
    # piece hangs from the end of the last; the wave travels down the tail.
    upright = -slope - pose["lean"]
    place("scarf_knot", add(neck, rot((0, -4), chest_ang)), upright * 0.5 - slope * 0.5, 60)
    at = add(neck, rot((-12, -4), chest_ang))
    ang = 0.0
    for i in range(SEGS):
        wave = math.sin(math.tau * (wind_cycles * t - 0.22 * i))
        flutter = math.sin(math.tau * (2 * wind_cycles * t - 0.3 * i) + 1.3)
        a = 6 - slope + pose["droop"] * (0.5 + 0.35 * i) + motion * (i + 1) + (8 + 7 * i) * wave + (2 + 2 * i) * flutter
        ang = a if i == 0 else lerp(ang, a, 0.8)
        place(f"scarf{i}", at, ang, 5 - i)
        at = add(at, rot((-SEG_LEN, 0), ang))
    return draw


def add_drag(seq, loop):
    """Velocity skinning across a group: each mesh trails its motion from the
    previous frame (wrapping round for loops, so the cycle stays seamless)."""
    out = []
    n = len(seq)
    for i, dl in enumerate(seq):
        j = (i - 1) % n if loop else max(0, i - 1)
        prev = {d["part"]: d for d in seq[j] if d["kind"] == "mesh"}
        new = []
        for d in dl:
            if d["kind"] == "mesh" and j != i:
                rest = MESHES[d["part"]][0]
                d = dict(d, verts=skin.drag(d["verts"], prev[d["part"]]["verts"], rest, PARTS[d["part"]]))
            new.append(d)
        out.append(new)
    return out


WIND = {"walk": 3, "duck": 1, "jump_rise": 1, "jump_apex": 1, "jump_fall": 1}


def frames():
    """[(group, index, draw list)] for every atlas frame, in atlas order."""
    out = []
    for g in COUNTS:
        seq = group_frames(g)
        dls = []
        for i, (pose, t) in enumerate(seq):
            tt = t if g in LOOPS else i / 12.0  # play-once groups: wind keeps moving
            dls.append(solve(pose, tt, WIND.get(g, 1)))
        for i, dl in enumerate(add_drag(dls, g in LOOPS)):
            out.append((g, i, dl))
    return out


# Named single poses for the painted-pose fallback (poses.ts) and the podium.
def named_poses():
    walk = {f"0{k + 1}-{n}": walk_pose(k / 8) for k, n in enumerate(["contact", "down", "passing", "up", "contact2", "down2", "passing2", "up2"])}
    out = dict(walk)
    out.update(
        {
            "09-scramble": mix(walk_pose(0.25), CROUCH, 0.35),
            "10-pullup": mix(LAND, CROUCH, 0.5),
            "jump-01-crouch": CROUCH,
            "jump-02-pushoff": PUSHOFF,
            "jump-03-rising": RISE,
            "jump-04-apex": APEX,
            "jump-05-apex-high": APEX_HIGH,
            "jump-06-falling": FALL,
            "jump-07-land": LAND,
            "jump-08-recover": mix(LAND, walk_pose(0.0), 0.6),
            "14-duck": DUCK,
            "15-hit": mix(HIT0, HIT1, 0.5),
            "16-idle": IDLE,
        }
    )
    return {k: solve(v, 0.3, 1) for k, v in out.items()}


def sit_pose():
    return solve(SIT, 0.3, 1, slope=0.0)
