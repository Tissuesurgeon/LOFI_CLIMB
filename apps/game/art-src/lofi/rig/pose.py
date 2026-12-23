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
KNUCKLE_H = SK["knuckle_h"]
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
    "run": 24,
    "jump_crouch": 3,
    "jump_pushoff": 3,
    "jump_air": 14,
    "jump_apex_high": 4,
    "jump_land": 4,
    "jump_land_hard": 6,
    "jump_recover": 5,
    "duck_in": 4,
    "duck": 12,
    "duck_out": 4,
    "hit": 15,
    "start": 9,
    "cheer": 12,
}
LOOPS = {"walk", "run", "duck"}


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
    # face: eyes (open, up, down, wide, blink) and mouth (calm, grit, puff,
    # gasp); head scale about the chin and how far it sinks into the shoulders
    "eyes": "open",
    "mouth": "calm",
    "hsx": 1.0,
    "hsy": 1.0,
    "hsink": 0.0,
    "hand": "hand",
    "droop": 12.0,
    # arms: shoulder shrug along the spine (+ lifts), foreshortening (1 = full
    # length; under 1 the elbows bow out sideways), and an IK blend (0 = FK
    # angles above, 1 = reach the hand targets hn / hf in the slope frame,
    # elbows back, the hand at the slope-frame angle wn / wf)
    "shn": 0.0,
    "shf": 0.0,
    "fs": 1.0,
    "ik": 0.0,
    "hn": (60.0, KNUCKLE_H),
    "hf": (50.0, KNUCKLE_H),
    "wn": 0.0,
    "wf": 0.0,
    # head and ruff offsets from the neck, in chest axes (x to the belly side)
    "hoff": (4.0, -8.0),
    "roff": (2.0, -3.0),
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
OVERSHOOT = {"sn", "sf", "head", "droop", "bend", "hsx", "hsy"}


def lerp_angle(a, b, t):
    d = (b - a + 180.0) % 360.0 - 180.0
    return a + d * t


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


# The run: a longer reach and less time on the snow, so both feet are off the
# ground for nearly half the cycle. It takes over from the walk at speed.
RUN_A = 38.0
RUN_STANCE = 0.28
RUN_LIFT = 46.0
RUN_DRIVE = 18.0


def run_stride_px():
    """Ground distance (frame px) of one full run cycle with planted feet."""
    return 2 * RUN_A / RUN_STANCE


def _contact_x(u, half=STRIDE_A):
    return STANCE_C + half - 2 * half * u


def _stance_ankle(u, half=STRIDE_A):
    """Ankle and foot angle while the foot is planted (u: 0..1 of stance)."""
    c = _contact_x(u, half)
    if u < 0.14:  # heel strike: toes come down about the heel
        a = 16.0 * (1 - u / 0.14) ** 2
        heel = (c + HEEL[0], 0.0)
        return sub(heel, rot(HEEL, a)), a
    if u > 0.66:  # heel lifts: the foot rolls onto the ball
        a = -42.0 * ((u - 0.66) / 0.34) ** 1.5
        toe = (c + TOE[0], 0.0)
        return sub(toe, rot(TOE, a)), a
    return (c, ANKLE_H), 0.0


def foot_cycle(p, half=STRIDE_A, stance=STANCE, lift=LIFT, drive=0.0):
    """Ankle position and foot angle for one leg at cycle phase p (0..1)."""
    p %= 1.0
    if p < stance:
        return _stance_ankle(p / stance, half)
    u = (p - stance) / (1 - stance)
    (x0, y0), a0 = _stance_ankle(1.0, half)
    (x1, y1), a1 = _stance_ankle(0.0, half)
    s = smooth(u)
    x = lerp(x0, x1, s)
    y = lerp(y0, y1, u) + lift * math.sin(math.pi * u) ** 0.9
    x += drive * math.sin(math.pi * u ** 1.5) ** 2  # the knee drives ahead before the foot reaches down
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
    # The body keeps its own timing: it lingers in the heavy down pose and
    # snaps through the push (the feet stay on the linear phase so they stay
    # planted on the snow).
    pb = phi - 0.4 * math.sin(2 * w * (phi - 0.22)) / (2 * w)
    hip_y = 79.0 - 5.5 * math.cos(2 * w * (pb - 0.22))  # deep down pose, then the push to the peak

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
        lean=14.0 + 2.4 * math.sin(2 * w * (pb - 0.24)),
        bend=9.0 + 4.0 * math.sin(w * phi),  # hunched; the chest counter-rotates over the hips
        sq=1.0 - 0.05 * math.cos(2 * w * (pb - 0.22)),  # heavy squash on the down, stretch in the air
        hip=(1.2 * math.sin(2 * w * phi), hip_y),
        an=an,
        af=af,
        fn=fn,
        ff=ff,
        sn=arm(phi),
        sf=arm(phi + 0.5),
        shn=2.6 * _arm_swing(phi - 0.04) / 36,  # the shoulder rides up with the forward swing
        shf=2.6 * _arm_swing(phi + 0.46) / 36,
        # the head nods after the hips, sinks into the shoulders on the down
        # and squashes a little, stretches on the push; he huffs each push
        head=-3.0 - 6.0 * math.cos(2 * w * (pb - 0.36)) - 2.0 * math.sin(w * (phi - 0.08)),
        hsink=2.2 * math.cos(2 * w * (pb - 0.24)),
        hsy=1.0 - 0.03 * math.cos(2 * w * (pb - 0.26)),
        hsx=1.0 + 0.018 * math.cos(2 * w * (pb - 0.26)),
        eyes="up",
        mouth="puff" if (pb - 0.3) % 0.5 < 0.11 else "calm",
        droop=12.0,
        hand="fist",
    )


def run_pose(phi):
    """Run cycle pose, phi 0..1 over two steps. phi=0: near foot strikes, the
    same foot as walk_pose(0), so the game can switch gaits there."""
    w = math.tau
    an, fn = foot_cycle(phi, RUN_A, RUN_STANCE, RUN_LIFT, RUN_DRIVE)
    af, ff = foot_cycle(phi + 0.5, RUN_A, RUN_STANCE, RUN_LIFT, RUN_DRIVE)
    # lowest as the foot loads mid-stance, highest mid-flight
    bob = math.cos(2 * w * (phi - RUN_STANCE / 2))

    def arm(ph):
        s = -52 * math.cos(w * (ph - 0.03)) + 6
        s_late = -52 * math.cos(w * (ph - 0.09)) + 6
        return (s, 82 + 20 * max(0.0, s_late / 58), 6 + 0.25 * (s_late - s))

    return P(
        scaled=False,
        lean=25.0 + 2.6 * math.sin(2 * w * (phi - 0.16)),
        bend=9.0 + 5.0 * math.sin(w * phi),
        sq=1.0 - 0.06 * math.cos(2 * w * (phi - RUN_STANCE / 2 - 0.02)),
        hip=(3.0 + 1.5 * math.sin(2 * w * phi), 82.0 - 8.0 * bob),
        an=an,
        af=af,
        fn=fn,
        ff=ff,
        sn=arm(phi),
        sf=arm(phi + 0.5),
        shn=-3.4 * math.cos(w * (phi - 0.03)),
        shf=3.4 * math.cos(w * (phi - 0.03)),
        head=5.0 - 5.0 * math.cos(2 * w * (phi - 0.26)) - 2.0 * math.sin(w * (phi - 0.08)),
        hsink=2.6 * math.cos(2 * w * (phi - 0.17)),
        hsy=1.0 - 0.035 * math.cos(2 * w * (phi - 0.18)),
        hsx=1.0 + 0.02 * math.cos(2 * w * (phi - 0.18)),
        eyes="up",
        mouth="grit" if (phi % 0.5) < 0.2 else "puff",
        droop=2.0,  # the tail streams out flat
        hand="fist",
    )


def cheer_pose(phi):
    """One bounding stride with the near fist thrown up: in, hold, out."""
    q = run_pose(phi)
    k = smooth(phi / 0.34) * (1 - smooth((phi - 0.62) / 0.38))
    pump = math.sin(math.tau * 2 * (phi - 0.18))
    q["sn"] = (lerp(q["sn"][0], 158 + 9 * pump, k), lerp(q["sn"][1], 22 - 16 * pump, k), lerp(q["sn"][2], 0.0, k))
    q["lean"] = lerp(q["lean"], 12.0, k)
    q["bend"] = lerp(q["bend"], 0.0, k)
    q["sq"] *= 1 + 0.04 * k
    q["hip"] = (q["hip"][0], q["hip"][1] + 5 * k * max(0.0, -math.cos(2 * math.tau * (phi - RUN_STANCE / 2))))
    q["head"] = lerp(q["head"], 14.0 + 4 * pump, k)
    q["shn"] = lerp(q["shn"], 6.0, k)
    q["mouth"] = "gasp" if k > 0.5 else q["mouth"]
    return q


# Knuckle-run duck: on all fours like a gorilla, low enough for the duck
# hitbox (lofiDuckH / lofiH). Lateral sequence: near foot, near fist, far
# foot, far fist a quarter cycle apart. One duck cycle covers half a walk
# cycle of ground (the game plays it twice per walk cycle), so every planted
# foot and fist moves back at the walk's ground speed.
DUCK_STANCE = 0.62


def duck_stride_px():
    return stride_px() / 2


DUCK_A = duck_stride_px() * DUCK_STANCE / 2


def _quad_limb(p, centre):
    """(x, u, planted) along the snow for one limb of the knuckle-run."""
    p %= 1.0
    if p < DUCK_STANCE:
        u = p / DUCK_STANCE
        return centre + DUCK_A - 2 * DUCK_A * u, u, True
    u = (p - DUCK_STANCE) / (1 - DUCK_STANCE)
    return lerp(centre - DUCK_A, centre + DUCK_A, smooth(u)), u, False


def _duck_foot(p, centre):
    x, u, planted = _quad_limb(p, centre)
    if planted:
        if u > 0.72:  # heel lifts: roll about the ball of the foot
            a = -30.0 * ((u - 0.72) / 0.28) ** 1.5
            return sub((x + TOE[0], 0.0), rot(TOE, a)), a
        return (x, ANKLE_H), 0.0
    a = lerp(-30.0, 0.0, smooth(u * 1.3)) + 12 * math.sin(math.pi * u)
    return (x, ANKLE_H + 13.0 * math.sin(math.pi * u) ** 0.9), a


def _duck_fist(p, centre):
    x, u, planted = _quad_limb(p, centre)
    if planted:  # knuckles roll forward as the arm sweeps back over them
        return (x, KNUCKLE_H), lerp(10.0, -20.0, u)
    return (x, KNUCKLE_H + 14.0 * math.sin(math.pi * u) ** 0.9), lerp(-20.0, 10.0, smooth(u)) + 18 * math.sin(math.pi * u)


def duck_pose(u):
    """Knuckle-run pose at duck-cycle phase u (0..1). Hips and the torso are
    laid out in the slope frame and converted to the world-upright axes P()
    poses use."""
    w = math.tau
    an, fn = _duck_foot(u, -4.0)
    af, ff = _duck_foot(u + 0.5, -12.0)
    hn, wn = _duck_fist(u + 0.25, 84.0)
    hf, wf = _duck_fist(u + 0.75, 74.0)
    hip_s = (0.0, 48.0 + 2.2 * math.cos(2 * w * (u - 0.08)))
    return dict(
        BASE,
        lean=64.0 + 2.6 * math.sin(2 * w * (u - 0.2)),  # the chest rocks over each pair of steps
        bend=3.0 + 3.0 * math.sin(w * u),
        sq=1.0 - 0.025 * math.cos(2 * w * (u - 0.08)),
        hip=rot(hip_s, SLOPE),
        an=an,
        af=af,
        fn=fn,
        ff=ff,
        sn=(60.0, 30.0, 0.0),
        sf=(50.0, 30.0, 0.0),
        ik=1.0,
        fs=0.8,
        hn=hn,
        hf=hf,
        wn=wn,
        wf=wf,
        shn=1.8 * math.sin(w * (u + 0.25)),
        shf=1.8 * math.sin(w * (u + 0.75)),
        hoff=(24.0, 10.0),
        roff=(12.0, 1.0),
        head=30.0 - 4.0 * math.sin(2 * w * (u - 0.3)),  # gaze up the trail, counter-nods to each step
        hsy=1.0 - 0.02 * math.cos(2 * w * (u - 0.12)),
        eyes="up",
        mouth="grit",
        hand="knuckle",
        droop=22.0,  # the tail streams back low along the hump
    )


IDLE = P(lean=3.0, hip=(0.0, 81.5), an=(7.0, 9.5), af=(-7.0, 9.5), sn=(4.0, 12.0, 4.0), sf=(-4.0, 12.0, 4.0), head=0.0, droop=28.0)
CROUCH = P(
    lean=26.0, bend=14.0, sq=0.93, hip=(3.0, 60.0), an=(10.0, 9.5), af=(-10.0, 9.5), sn=(-48.0, 26.0, 10.0), sf=(-58.0, 22.0, 10.0),
    head=-9.0, hsink=3.0, hsy=0.95, hsx=1.03, eyes="up", mouth="grit", droop=20.0,
)
PUSHOFF = P(
    lean=16.0, bend=4.0, sq=1.06, hip=(5.0, 86.0), an=(16.0, 18.0), af=(-2.0, 26.0), fn=-45.0, ff=-30.0,
    sn=(100.0, 26.0, 10.0), sf=(125.0, 34.0, 10.0), head=14.0, hsink=-2.0, hsy=1.05, hsx=0.97, eyes="up", mouth="puff", droop=30.0, hand="fist",
)
RISE = P(
    air=True, lean=8.0, bend=4.0, sq=1.05, hip=(2.0, 88.0), an=(16.0, 34.0), af=(-14.0, 22.0), fn=12.0, ff=-24.0,
    sn=(118.0, 26.0, 10.0), sf=(150.0, 20.0, 10.0), head=8.0, hsy=1.03, eyes="up", mouth="puff", droop=40.0, hand="fist",
)
APEX = P(
    air=True, lean=12.0, bend=10.0, hip=(0.0, 86.0), an=(16.0, 42.0), af=(-6.0, 36.0), fn=8.0, ff=-10.0,
    sn=(95.0, 40.0, 8.0), sf=(70.0, 46.0, 8.0), head=0.0, eyes="up", droop=8.0,
)
APEX_HIGH = P(
    air=True, lean=4.0, bend=2.0, sq=1.04, hip=(0.0, 88.0), an=(14.0, 36.0), af=(-20.0, 24.0), fn=10.0, ff=-28.0,
    sn=(128.0, 30.0, 4.0), sf=(165.0, 12.0, 4.0), head=10.0, hsy=1.04, eyes="up", mouth="gasp", droop=0.0,
)
FALL = P(
    air=True, lean=4.0, sq=1.02, hip=(0.0, 86.0), an=(14.0, 22.0), af=(-12.0, 30.0), fn=14.0, ff=-14.0,
    sn=(118.0, 56.0, 14.0), sf=(132.0, 48.0, 14.0), head=-10.0, eyes="down", droop=-14.0,
)
LAND = P(
    lean=28.0, bend=14.0, sq=0.91, hip=(4.0, 57.0), an=(13.0, 9.5), af=(-11.0, 9.5), sn=(36.0, 40.0, 10.0), sf=(22.0, 40.0, 10.0),
    head=-14.0, hsink=3.5, hsy=0.92, hsx=1.06, eyes="down", mouth="grit", droop=34.0,
)
FALL_FAST = P(  # dropping hard: knees up, arms high, braced for the snow
    air=True, lean=10.0, bend=8.0, sq=1.04, hip=(0.0, 86.0), an=(20.0, 26.0), af=(0.0, 20.0), fn=16.0, ff=4.0,
    sn=(146.0, 40.0, 14.0), sf=(162.0, 30.0, 14.0), head=-16.0, hsy=1.03, eyes="down", mouth="grit", droop=-34.0, hand="fist",
)
LAND_HARD = dict(  # a three-point landing: near fist in the snow
    P(
        lean=40.0, bend=20.0, sq=0.84, hip=(2.0, 45.0), an=(20.0, 9.5), af=(-24.0, 14.0), ff=-28.0, sn=(36.0, 30.0, 0.0), sf=(-62.0, 30.0, 10.0),
        head=2.0, hsink=5.0, hsy=0.86, hsx=1.1, eyes="down", mouth="grit", droop=48.0, hand="fist",
    ),
    hn=(56.0, KNUCKLE_H),
    ik=1.0,
)


def _down(hip, **kw):
    """A pose laid out in the slope frame (feet and hips on the snow line)."""
    return dict(BASE, hip=rot(hip, SLOPE), **kw)


# The crash: snapped back, thrown off his feet, onto his back with the legs
# flung up, then flat in the snow, head downhill.
HIT0 = P(
    air=True, lean=-18.0, bend=-6.0, hip=(-4.0, 80.0), an=(18.0, 26.0), af=(4.0, 14.0), fn=24.0, ff=10.0,
    sn=(70.0, 50.0, 20.0), sf=(150.0, 30.0, 10.0), head=24.0, hsy=1.06, hsx=0.96, eyes="wide", mouth="gasp", droop=-20.0,
)
HIT1 = _down(
    (24.0, 62.0), lean=-70.0, bend=-10.0, sq=1.03, an=(92.0, 74.0), af=(78.0, 50.0), fn=50.0, ff=36.0,
    sn=(95.0, 60.0, 30.0), sf=(150.0, 20.0, 10.0), head=20.0, hsy=0.97, hsx=1.03, eyes="wide", mouth="gasp", droop=-46.0,
)
HIT2 = _down(
    (42.0, 36.0), lean=-106.0, bend=14.0, sq=0.9, an=(86.0, 92.0), af=(108.0, 70.0), fn=80.0, ff=64.0,
    sn=(120.0, 40.0, 20.0), sf=(150.0, 20.0, 10.0), head=16.0, hsy=0.92, hsx=1.05, eyes="wide", mouth="grit", droop=10.0,
)
HIT3 = _down(
    (42.0, 32.0), lean=-110.0, bend=-4.0, sq=0.98, an=(112.0, 13.0), af=(98.0, 14.0), fn=62.0, ff=50.0,
    sn=(-14.0, 30.0, 10.0), sf=(140.0, 14.0, 0.0), head=24.0, eyes="blink", mouth="puff", droop=16.0,
)
SIT = P(lean=-4.0, hip=(0.0, 26.0), an=(30.0, 9.5), af=(22.0, 9.5), fn=8.0, ff=6.0, sn=(30.0, 60.0, 10.0), sf=(18.0, 70.0, 10.0), head=-2.0, droop=40.0)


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
    if group == "run":
        return [(run_pose(t), t) for t in ts]
    if group == "jump_air":
        # One frame per vertical speed, from the push (first) through the hang
        # to a hard drop (last): the game picks the frame from the sim's speed.
        keys = [(0.0, mix(PUSHOFF, RISE, 0.6)), (0.22, RISE), (0.5, APEX), (0.76, FALL), (1.0, FALL_FAST)]
        out = []
        for i in range(n):
            u = i / (n - 1)
            k = next(k for k in range(len(keys) - 1) if u <= keys[k + 1][0])
            (u0, a), (u1, b) = keys[k], keys[k + 1]
            out.append((mix(a, b, smooth((u - u0) / (u1 - u0))), i / n))
        return out
    if group == "jump_apex_high":  # plays once: tuck, then arms thrown up
        return [(mix(APEX, APEX_HIGH, (i + 0.5) / (n - 0.5), True), i / n) for i in range(n)]
    if group == "jump_land":
        return [(mix(FALL, LAND, smooth((i + 1) / n), True), i / n) for i in range(n)]
    if group == "jump_land_hard":  # down onto one fist, then up to the soft landing's end
        down = [mix(FALL_FAST, LAND_HARD, k) for k in (0.55, 0.9, 1.0)]
        up = [mix(LAND_HARD, LAND, k) for k in (0.15, 0.5, 0.85)]
        return [(p, i / n) for i, p in enumerate(down + up)]
    if group == "jump_recover":  # out of the squash into walk frame 0
        return [(mix(LAND, walk_pose(0.0), smooth((i + 1) / (n + 1)), True), i / n) for i in range(n)]
    if group == "duck_in":  # drop from the jog onto the fists, with a little overshoot
        return [(mix(walk_pose(0.0), duck_pose(0.0), smooth((i + 1) / n), True), i / n) for i in range(n)]
    if group == "duck":  # the knuckle-run, one gait cycle
        return [(duck_pose(t), t) for t in ts]
    if group == "duck_out":  # push up off the fists into walk frame 0
        return [(mix(duck_pose(0.0), walk_pose(0.0), smooth((i + 1) / (n + 1)), True), i / n) for i in range(n)]
    if group == "hit":
        keys = [HIT0, mix(HIT0, HIT1, 0.35), mix(HIT0, HIT1, 0.7), HIT1, mix(HIT1, HIT2, 0.3), mix(HIT1, HIT2, 0.65), HIT2]
        keys += [mix(HIT2, HIT3, k) for k in (0.2, 0.45, 0.7, 0.9)] + [HIT3]
        # settled in the snow, breathing (these three hold and loop)
        keys += [dict(HIT3, sq=HIT3["sq"] + d) for d in (0.015, 0.03, 0.015)]
        return [(p, i / n) for i, p in enumerate(keys)]
    if group == "start":
        # the first stride: up out of a crouch, digging in with a deep lean
        # that eases into the walk; the feet follow the walk cycle's ground
        dig = dict(lean=34.0, bend=16.0, sq=0.95, head=-2.0, mouth="grit", droop=26.0)
        out = []
        for i in range(n):
            p = walk_pose(i / n)
            k = 1 - smooth(i / (n - 1))
            q = {key: (lerp(p[key], v, k) if isinstance(v, float) else v) for key, v in dig.items()}
            p = dict(p, **q, hip=(p["hip"][0] + 6 * k, p["hip"][1] - 9 * k))
            out.append((mix(CROUCH, p, smooth((i + 1) / 3)) if i < 2 else p, i / n))
        return out
    if group == "cheer":
        return [(cheer_pose(t), t) for t in ts]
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
    place("ruff", add(neck, rot(pose["roff"], chest_ang)), -slope - pose["lean"] * 0.55, 58)
    # the head sits down into the shoulders (hunched, like the banner), in
    # layers: tufts and chin fur under the base, ear and face overlays on top
    hx, hy = pose["hoff"]
    hp = add(neck, rot((hx, hy - pose["hsink"]), chest_ang))
    hang = -slope - pose["lean"] * 0.3 + pose["head"]
    hsx, hsy = pose["hsx"], pose["hsy"]
    place("head", hp, hang, 62, hsx, hsy)
    draw[-1]["head"] = True
    hpx, hpy = PARTS["head"]["pivot"]
    for piece, layer in (("head_tufts", 61.6), ("head_chin", 61.4), ("head_ear", 62.4)):
        px, py = PARTS[piece]["pivot"]
        at = add(hp, rot(((px - hpx) * hsx, -(py - hpy) * hsy), hang))
        place(piece, at, hang, layer, hsx, hsy)
        draw[-1]["flop"] = piece
    if pose["eyes"] != "open":
        place(f"eyes_{pose['eyes']}", hp, hang, 62.6, hsx, hsy)
    if pose["mouth"] != "calm":
        place(f"mouth_{pose['mouth']}", hp, hang, 62.7, hsx, hsy)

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
    fs = pose["fs"]
    up, fo = UPPER * fs, FORE * fs
    for side, layer, dx in (("f", 10, -4.0), ("n", 70, 7.0)):
        s, e, w = pose["s" + side]
        sh_pos = add(neck, rot((dx, -SHOULDER_DROP + pose["sh" + side]), chest_ang))
        a1 = chest_ang + s + 6.0
        a2 = a1 + e
        hang = a2 + w
        ik = pose["ik"]
        if ik > 0:  # reach for the hand target, elbow back
            b1, _, kb = two_bone(sh_pos, add(root, pose["h" + side]), up, fo, bend=1)
            b2 = down_angle(sub(add(root, pose["h" + side]), kb))
            a1, a2 = lerp_angle(a1, b1, ik), lerp_angle(a2, b2, ik)
            hang = lerp_angle(hang, pose["w" + side], ik)
        elbow = add(sh_pos, rot((0, -up), a1))
        wrist = add(elbow, rot((0, -fo), a2))
        mesh(f"arm_{side}", layer, [(sh_pos, chest_ang, (0.0, 0.0)), (sh_pos, a1, (0.0, 0.0)), (elbow, a2, (0.0, -up))], (1.0, fs))
        place(f"{pose['hand']}_{side}", wrist, hang, layer + 2)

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


# Fur on the head springs against the head's motion: (rest angle, per px/frame
# of vertical motion, per deg/frame of head turn). Positive turns CCW (the
# tufts and ear tip swing back and down).
FLOP = {"head_tufts": (3.0, 0.5, -0.8), "head_ear": (2.0, 0.9, -0.6), "head_chin": (0.0, 0.35, -0.8)}
FLOP_MAX = 18.0


def _head_of(dl):
    return next(d for d in dl if d.get("head"))


def add_flop(seq, loop):
    """Swing the head's fur pieces against the head's velocity and turn, a
    frame late (lag) so they spring back after a takeoff or landing."""
    n = len(seq)

    def vel(i):
        if not loop and i <= 0:
            return 0.0, 0.0
        a, b = _head_of(seq[i % n]), _head_of(seq[(i - 1) % n])
        return a["y"] - b["y"], a["ang"] - b["ang"]

    out = []
    for i, dl in enumerate(seq):
        v0, w0 = vel(i)
        v1, w1 = vel(i - 1) if (loop or i > 0) else (0.0, 0.0)
        vy, wa = 0.45 * v0 + 0.55 * v1, 0.45 * w0 + 0.55 * w1
        new = []
        for d in dl:
            if "flop" in d:
                rest, kv, kw = FLOP[d["flop"]]
                f = max(-FLOP_MAX, min(FLOP_MAX, rest + kv * vy + kw * wa))
                d = dict(d, ang=d["ang"] + f)
            new.append(d)
        out.append(new)
    return out


WIND = {"walk": 3, "run": 3, "duck": 1}


def frames():
    """[(group, index, draw list)] for every atlas frame, in atlas order."""
    out = []
    for g in COUNTS:
        seq = group_frames(g)
        dls = []
        for i, (pose, t) in enumerate(seq):
            tt = t if g in LOOPS else i / 12.0  # play-once groups: wind keeps moving
            dls.append(solve(pose, tt, WIND.get(g, 1)))
        for i, dl in enumerate(add_flop(add_drag(dls, g in LOOPS), g in LOOPS)):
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
            "14-duck": duck_pose(0.1),
            "15-hit": mix(HIT0, HIT1, 0.5),
            "16-idle": IDLE,
        }
    )
    return {k: solve(v, 0.3, 1) for k, v in out.items()}


def sit_pose():
    return solve(SIT, 0.3, 1, slope=0.0)
