/// The replay verifier: a line-by-line port of packages/sim. For the same seed,
/// parameters and input log it must give the same ticks, points and counters as
/// the TypeScript sim. contracts/tests/vectors_tests.move pins that with the
/// golden vectors, and the parameter block below is generated from params.ts.
///
/// Every value is a u64 or a bool. Vertical speed is a magnitude plus a
/// `rising` flag, as in the TS state, so nothing goes negative. Only one
/// obstacle and one snowflake are live at a time.
module lofi_jump::sim;

#[error]
const EBadLog: vector<u8> = b"The input log is not valid";
#[error]
const EBadParams: vector<u8> = b"Those parameters are not valid";

/// Replaces a zero seed, which would keep xorshift at zero forever.
const ZERO_SEED: u64 = 0x9e3779b97f4a7c15;
const NO_CLEARANCE: u64 = 1_000_000_000;
const ARC_LIMIT: u64 = 1_000;
const MAX_VARINT_BYTES: u64 = 5;
const MODIFIER_COUNT: u64 = 6;
/// Keeps `power_until` far from overflow, so a replay never aborts on it.
const MAX_POWER_TICKS: u64 = 1_000_000;

const SPIKES: u8 = 0;
const BOULDER: u8 = 1;
const OWL_LOW: u8 = 2;
const OWL_MID: u8 = 3;
const OWL_HIGH: u8 = 4;
const CREVASSE: u8 = 5;

const JUMP_DOWN: u64 = 0;
const JUMP_UP: u64 = 1;
const DUCK_DOWN: u64 = 2;

// BEGIN GENERATED PARAMS: written by scripts/params-to-move.ts from packages/sim/src/params.ts. Do not edit by hand.
const PARAM_COUNT: u64 = 59;

/// The sim parameter table: every key of `PARAM_KEYS`, in that order, across three groups.
public struct Params has copy, drop, store {
    phys: ParamsPhys,
    course: ParamsCourse,
    score: ParamsScore,
}

public struct ParamsPhys has copy, drop, store {
    units_per_m: u64,
    lofi_w: u64,
    lofi_h: u64,
    lofi_duck_h: u64,
    v0: u64,
    v_max: u64,
    speed_step: u64,
    jump_v: u64,
    gravity: u64,
    gravity_hold: u64,
    hold_max: u64,
    gravity_fast: u64,
    gravity_fall: u64,
    min_jump_gap_ticks: u64,
    gap_ticks: u64,
    start_x: u64,
    margin_ticks: u64,
}

public struct ParamsCourse has copy, drop, store {
    spike_h_min: u64,
    spike_h_max: u64,
    spike_w_min: u64,
    spike_w_max: u64,
    boulder_s_min: u64,
    boulder_s_max: u64,
    boulder_step: u64,
    boulder_from_m: u64,
    owl_w: u64,
    owl_low_bottom: u64,
    owl_low_top: u64,
    owl_mid_bottom: u64,
    owl_mid_top: u64,
    owl_high_bottom: u64,
    owl_high_top: u64,
    owl_from_m: u64,
    owl_high_from_m: u64,
    crevasse_w_min: u64,
    crevasse_w_max: u64,
    crevasse_from_m: u64,
    weight_spikes: u64,
    weight_boulder: u64,
    weight_owl_low: u64,
    weight_owl_mid: u64,
    weight_owl_high: u64,
    weight_crevasse: u64,
    flake_chance_pct: u64,
    flake_y_min: u64,
    flake_y_max: u64,
    flake_size: u64,
    golden_one_in: u64,
}

public struct ParamsScore has copy, drop, store {
    points_spikes: u64,
    points_boulder: u64,
    points_owl: u64,
    points_crevasse: u64,
    points_near_miss: u64,
    combo_max: u64,
    points_flake: u64,
    points_golden: u64,
    near_miss_max: u64,
    power_ticks: u64,
    max_ticks: u64,
}

public(package) fun params_from_vector(v: &vector<u64>): Params {
    assert!(v.length() == PARAM_COUNT, EBadParams);
    Params {
        phys: ParamsPhys {
            units_per_m: v[0],
            lofi_w: v[1],
            lofi_h: v[2],
            lofi_duck_h: v[3],
            v0: v[4],
            v_max: v[5],
            speed_step: v[6],
            jump_v: v[7],
            gravity: v[8],
            gravity_hold: v[9],
            hold_max: v[10],
            gravity_fast: v[11],
            gravity_fall: v[12],
            min_jump_gap_ticks: v[13],
            gap_ticks: v[14],
            start_x: v[15],
            margin_ticks: v[16],
        },
        course: ParamsCourse {
            spike_h_min: v[17],
            spike_h_max: v[18],
            spike_w_min: v[19],
            spike_w_max: v[20],
            boulder_s_min: v[21],
            boulder_s_max: v[22],
            boulder_step: v[23],
            boulder_from_m: v[24],
            owl_w: v[25],
            owl_low_bottom: v[26],
            owl_low_top: v[27],
            owl_mid_bottom: v[28],
            owl_mid_top: v[29],
            owl_high_bottom: v[30],
            owl_high_top: v[31],
            owl_from_m: v[32],
            owl_high_from_m: v[33],
            crevasse_w_min: v[34],
            crevasse_w_max: v[35],
            crevasse_from_m: v[36],
            weight_spikes: v[37],
            weight_boulder: v[38],
            weight_owl_low: v[39],
            weight_owl_mid: v[40],
            weight_owl_high: v[41],
            weight_crevasse: v[42],
            flake_chance_pct: v[43],
            flake_y_min: v[44],
            flake_y_max: v[45],
            flake_size: v[46],
            golden_one_in: v[47],
        },
        score: ParamsScore {
            points_spikes: v[48],
            points_boulder: v[49],
            points_owl: v[50],
            points_crevasse: v[51],
            points_near_miss: v[52],
            combo_max: v[53],
            points_flake: v[54],
            points_golden: v[55],
            near_miss_max: v[56],
            power_ticks: v[57],
            max_ticks: v[58],
        },
    }
}

public(package) fun default_params(): vector<u64> {
    vector[
        100, 120, 320, 180, 12, 22, 2000, 29, 2, 1,
        8, 8, 3, 3, 72, 1600, 5, 80, 80, 80,
        80, 100, 145, 15, 100, 90, 40, 180, 200, 330,
        340, 470, 140, 280, 80, 80, 100000, 5, 4, 1,
        3, 2, 0, 50, 60, 260, 40, 12, 10, 20,
        15, 20, 50, 4, 5, 50, 12, 900, 24000,
    ]
}

/// Flattened (param index, value) overrides for each weekly modifier, by id.
public(package) fun modifier_pairs(): vector<vector<u64>> {
    vector[
        vector[43, 100, 47, 24], // 0: Blizzard Week
        vector[32, 60, 33, 150, 39, 2, 40, 5, 41, 3], // 1: Owl Migration
        vector[7, 24, 8, 1, 9, 1, 11, 4, 12, 2], // 2: Low Gravity
        vector[24, 40, 37, 3, 38, 6], // 3: Snowball Week
        vector[4, 15, 5, 26], // 4: Speed Week
        vector[56, 16], // 5: Night Shift
    ]
}

/// The stat each objective reads (0 to 7 are the counters, 8 points, 9 distance), by objective id.
public(package) fun objective_stats(): vector<u64> {
    vector[2, 1, 6, 8, 5, 9]
}

public(package) fun objective_targets(): vector<u64> {
    vector[5, 10, 40, 3000, 3, 1500]
}
// END GENERATED PARAMS

/// What a replay proves.
public struct Outcome has copy, drop {
    ticks: u64,
    points: u64,
    distance_m: u64,
    alive: bool,
    /// spikes, boulders, owls, crevasses, near misses, best near-miss streak, snowflakes, golden
    counters: vector<u64>,
}

/// Replay state, in three groups: Sui allows at most 32 fields per struct.
public struct State has drop {
    body: Body,
    score: Score,
    world: World,
}

/// Lofi's motion and input.
public struct Body has drop {
    tick: u64,
    x: u64,
    y: u64,
    rising: bool,
    vmag: u64,
    hold_ticks: u64,
    airborne: bool,
    ducking: bool,
    jump_held: bool,
    duck_held: bool,
    jump_pressed: bool,
    last_press_tick: u64,
    has_pressed: bool,
    alive: bool,
}

/// Points and run counters.
public struct Score has drop {
    bonus: u64,
    near_streak: u64,
    min_clear: u64,
    /// Lofi smashes snowballs on ticks before this one: the golden ice star's power.
    power_until: u64,
    /// The live obstacle has been smashed: it can no longer hurt him or count as a near miss.
    smashed: bool,
    spikes: u64,
    boulders: u64,
    owls: u64,
    crevasses: u64,
    near_misses: u64,
    best_near_streak: u64,
    snowflakes: u64,
    golden: u64,
}

/// The RNG, the live obstacle and the snowflakes.
public struct World has drop {
    rng: u64,
    next_x: u64,
    arc: vector<u64>,
    o_kind: u8,
    o_x: u64,
    o_w: u64,
    o_bottom: u64,
    o_top: u64,
    /// The snowflake in the gap after the current obstacle; it goes live when the obstacle is cleared.
    gap_flake: bool,
    gap_flake_x: u64,
    gap_flake_y: u64,
    gap_flake_golden: bool,
    /// The live snowflake, between the previous obstacle and the current one.
    flake: bool,
    flake_x: u64,
    flake_y: u64,
    flake_golden: bool,
}

// === Replay ===

/// Replays `log` on the course of `seed`, stopping at the first collision or
/// after `max_ticks` (and never after `p.score.max_ticks`). Aborts on a malformed log.
public(package) fun replay(p: &Params, seed: u64, log: &vector<u8>, max_ticks: u64): Outcome {
    let mut s = new_state(p, seed);
    let limit = if (max_ticks < p.score.max_ticks) max_ticks else p.score.max_ticks;
    let len = log.length();
    let mut cursor = 0;
    let mut has_event = false;
    let mut event_tick = 0;
    let mut action = 0;
    if (cursor < len) {
        let (value, next) = read_varint(log, cursor, len);
        cursor = next;
        event_tick = value >> 2;
        action = value & 3;
        has_event = true;
    };
    while (s.body.alive && s.body.tick < limit) {
        while (has_event && event_tick <= s.body.tick) {
            apply_action(&mut s, action, p);
            if (cursor < len) {
                let (value, next) = read_varint(log, cursor, len);
                cursor = next;
                event_tick = event_tick + (value >> 2);
                action = value & 3;
            } else {
                has_event = false;
            };
        };
        step(&mut s, p);
    };
    // The TS decoder rejects a malformed log anywhere, so the unread tail is checked too.
    while (cursor < len) {
        let (_, next) = read_varint(log, cursor, len);
        cursor = next;
    };
    outcome(&s, p)
}

/// True when `replay` can read the whole log: every varint ends inside it and
/// is at most 5 bytes. Checked before a log is stored, so a challenge's replay
/// never aborts on it.
public(package) fun log_ok(log: &vector<u8>): bool {
    let len = log.length();
    let mut i = 0;
    let mut run = 0;
    while (i < len) {
        if (log[i] < 0x80) run = 0
        else {
            run = run + 1;
            if (run >= MAX_VARINT_BYTES) return false;
        };
        i = i + 1;
    };
    run == 0
}

/// One unsigned LEB128 varint of at most 5 bytes, starting at `start`. Returns the value and the next index.
fun read_varint(log: &vector<u8>, start: u64, len: u64): (u64, u64) {
    let mut value = 0;
    let mut shift: u8 = 0;
    let mut i = start;
    loop {
        assert!(i < len, EBadLog);
        assert!(i - start < MAX_VARINT_BYTES, EBadLog);
        let byte = (log[i] as u64);
        i = i + 1;
        value = value | ((byte & 0x7f) << shift);
        if (byte < 0x80) break;
        shift = shift + 7;
    };
    (value, i)
}

fun new_state(p: &Params, seed: u64): State {
    let mut s = State {
        body: Body {
            tick: 0,
            x: 0,
            y: 0,
            rising: false,
            vmag: 0,
            hold_ticks: 0,
            airborne: false,
            ducking: false,
            jump_held: false,
            duck_held: false,
            jump_pressed: false,
            last_press_tick: 0,
            has_pressed: false,
            alive: true,
        },
        score: Score {
            bonus: 0,
            near_streak: 0,
            min_clear: NO_CLEARANCE,
            power_until: 0,
            smashed: false,
            spikes: 0,
            boulders: 0,
            owls: 0,
            crevasses: 0,
            near_misses: 0,
            best_near_streak: 0,
            snowflakes: 0,
            golden: 0,
        },
        world: World {
            rng: if (seed == 0) ZERO_SEED else seed,
            next_x: p.phys.start_x,
            arc: jump_arc(p),
            o_kind: SPIKES,
            o_x: 0,
            o_w: 0,
            o_bottom: 0,
            o_top: 0,
            gap_flake: false,
            gap_flake_x: 0,
            gap_flake_y: 0,
            gap_flake_golden: false,
            flake: false,
            flake_x: 0,
            flake_y: 0,
            flake_golden: false,
        },
    };
    generate(&mut s, p);
    s
}

fun outcome(s: &State, p: &Params): Outcome {
    let distance_m = s.body.x / p.phys.units_per_m;
    Outcome {
        ticks: s.body.tick,
        points: distance_m + s.score.bonus,
        distance_m,
        alive: s.body.alive,
        counters: vector[
            s.score.spikes,
            s.score.boulders,
            s.score.owls,
            s.score.crevasses,
            s.score.near_misses,
            s.score.best_near_streak,
            s.score.snowflakes,
            s.score.golden,
        ],
    }
}

// === Inputs and physics (step.ts) ===

/// Inputs that change nothing (a second press, a release of a key not held) are ignored, as in TS.
fun apply_action(s: &mut State, action: u64, p: &Params) {
    if (action == JUMP_DOWN) {
        let allowed = !s.body.has_pressed || s.body.tick - s.body.last_press_tick >= p.phys.min_jump_gap_ticks;
        if (s.body.jump_held || !allowed) return;
        s.body.jump_held = true;
        s.body.jump_pressed = true;
        s.body.last_press_tick = s.body.tick;
        s.body.has_pressed = true;
    } else if (action == JUMP_UP) {
        s.body.jump_held = false;
    } else if (action == DUCK_DOWN) {
        s.body.duck_held = true;
    } else {
        s.body.duck_held = false;
    }
}

fun step(s: &mut State, p: &Params) {
    let v = speed_at(s.body.x, p);
    if (!s.body.airborne && s.body.jump_pressed) {
        s.body.airborne = true;
        s.body.rising = true;
        s.body.vmag = p.phys.jump_v;
        s.body.hold_ticks = 0;
    };
    s.body.jump_pressed = false;

    s.body.x = s.body.x + v;
    if (s.body.airborne) {
        if (s.body.rising) s.body.y = s.body.y + s.body.vmag
        else if (s.body.vmag >= s.body.y) {
            s.body.y = 0;
            s.body.airborne = false;
            s.body.rising = false;
            s.body.vmag = 0;
            s.body.hold_ticks = 0;
        } else s.body.y = s.body.y - s.body.vmag;
    };
    if (s.body.airborne) {
        let mut g = if (s.body.rising) p.phys.gravity else p.phys.gravity_fall;
        if (s.body.duck_held) g = p.phys.gravity_fast
        else if (s.body.rising && s.body.jump_held && s.body.hold_ticks < p.phys.hold_max) {
            g = p.phys.gravity_hold;
            s.body.hold_ticks = s.body.hold_ticks + 1;
        };
        if (!s.body.rising) s.body.vmag = s.body.vmag + g
        else if (s.body.vmag > g) s.body.vmag = s.body.vmag - g
        else {
            s.body.rising = false;
            s.body.vmag = g - s.body.vmag;
        };
    };
    s.body.ducking = !s.body.airborne && s.body.duck_held;

    collide(s, p);
    s.body.tick = s.body.tick + 1;
}

fun speed_at(x: u64, p: &Params): u64 {
    let v = p.phys.v0 + x / p.phys.speed_step;
    if (v < p.phys.v_max) v else p.phys.v_max
}

// === Collisions and points (collide.ts) ===

fun collide(s: &mut State, p: &Params) {
    let left = s.body.x;
    let right = s.body.x + p.phys.lofi_w;
    let bottom = s.body.y;
    let top = s.body.y + (if (s.body.ducking) p.phys.lofi_duck_h else p.phys.lofi_h);

    if (s.world.o_kind == CREVASSE) {
        let centre = s.body.x + p.phys.lofi_w / 2;
        if (s.world.o_x <= centre && centre < s.world.o_x + s.world.o_w) {
            if (!s.body.airborne) {
                s.body.alive = false;
                return
            };
            if (bottom < s.score.min_clear) s.score.min_clear = bottom;
        };
    } else if (s.world.o_x < right && left < s.world.o_x + s.world.o_w) {
        if (bottom < s.world.o_top && s.world.o_bottom < top) {
            let snowball = s.world.o_kind == SPIKES || s.world.o_kind == BOULDER;
            // Once smashed it stays smashed, even if the power runs out on top of it.
            if (!s.score.smashed && !(snowball && s.body.tick < s.score.power_until)) {
                s.body.alive = false;
                return
            };
            s.score.smashed = true;
        } else {
            let clearance = if (bottom >= s.world.o_top) bottom - s.world.o_top else s.world.o_bottom - top;
            if (clearance < s.score.min_clear) s.score.min_clear = clearance;
        };
    };

    if (s.world.o_x + s.world.o_w <= left) {
        resolve(s, p);
        s.world.flake = s.world.gap_flake;
        s.world.flake_x = s.world.gap_flake_x;
        s.world.flake_y = s.world.gap_flake_y;
        s.world.flake_golden = s.world.gap_flake_golden;
        generate(s, p);
    };
    collect_flake(s, p, left, right, bottom, top);
}

fun resolve(s: &mut State, p: &Params) {
    let kind = s.world.o_kind;
    if (kind == SPIKES) {
        s.score.bonus = s.score.bonus + p.score.points_spikes;
        s.score.spikes = s.score.spikes + 1;
    } else if (kind == BOULDER) {
        s.score.bonus = s.score.bonus + p.score.points_boulder;
        s.score.boulders = s.score.boulders + 1;
    } else if (kind == CREVASSE) {
        s.score.bonus = s.score.bonus + p.score.points_crevasse;
        s.score.crevasses = s.score.crevasses + 1;
    } else {
        s.score.bonus = s.score.bonus + p.score.points_owl;
        s.score.owls = s.score.owls + 1;
    };
    if (s.score.smashed) {
        s.score.smashed = false;
    } else if (s.score.min_clear <= p.score.near_miss_max) {
        s.score.near_streak = s.score.near_streak + 1;
        let combo = if (s.score.near_streak < p.score.combo_max) s.score.near_streak else p.score.combo_max;
        s.score.bonus = s.score.bonus + p.score.points_near_miss * combo;
        s.score.near_misses = s.score.near_misses + 1;
        if (s.score.near_streak > s.score.best_near_streak) s.score.best_near_streak = s.score.near_streak;
    } else {
        s.score.near_streak = 0;
    };
    s.score.min_clear = NO_CLEARANCE;
}

fun collect_flake(s: &mut State, p: &Params, left: u64, right: u64, bottom: u64, top: u64) {
    if (!s.world.flake) return;
    let half = p.course.flake_size / 2;
    let fx = s.world.flake_x;
    let fy = s.world.flake_y;
    if (fx < right + half && left < fx + half && fy < top + half && bottom < fy + half) {
        s.score.bonus = s.score.bonus + (if (s.world.flake_golden) p.score.points_golden else p.score.points_flake);
        s.score.snowflakes = s.score.snowflakes + 1;
        if (s.world.flake_golden) {
            s.score.golden = s.score.golden + 1;
            // Power for the next `power_ticks` ticks. A second star starts the time again.
            s.score.power_until = s.body.tick + 1 + p.score.power_ticks;
        };
        s.world.flake = false;
    } else if (fx + half <= left) {
        s.world.flake = false;
    }
}

// === RNG and course (rng.ts, course.ts) ===

/// xorshift64 (13, 7, 17). Move's `<<` on u64 drops the high bits, like the masked BigInt in TS.
fun next_u64(s: &mut State): u64 {
    let mut x = s.world.rng;
    x = x ^ (x << 13);
    x = x ^ (x >> 7);
    x = x ^ (x << 17);
    s.world.rng = x;
    x
}

/// An integer in [lo, hi) by modulo, the same formula as TS.
fun next_range(s: &mut State, lo: u64, hi: u64): u64 {
    lo + next_u64(s) % (hi - lo)
}

/// Heights of a jump held as long as holding helps, one per airborne tick.
fun jump_arc(p: &Params): vector<u64> {
    let mut arc = vector[];
    let mut y = 0;
    let mut rising = true;
    let mut vmag = p.phys.jump_v;
    let mut hold = 0;
    while (arc.length() < ARC_LIMIT) {
        if (rising) y = y + vmag
        else if (vmag >= y) break
        else y = y - vmag;
        arc.push_back(y);
        let mut g = if (rising) p.phys.gravity else p.phys.gravity_fall;
        if (rising && hold < p.phys.hold_max) {
            g = p.phys.gravity_hold;
            hold = hold + 1;
        };
        if (rising) {
            if (vmag > g) vmag = vmag - g
            else {
                rising = false;
                vmag = g - vmag;
            }
        } else vmag = vmag + g;
    };
    arc
}

fun ticks_above(arc: &vector<u64>, top: u64): u64 {
    let mut n = 0;
    let mut i = 0;
    let len = arc.length();
    while (i < len) {
        if (arc[i] >= top) n = n + 1;
        i = i + 1;
    };
    n
}

/// The widest obstacle of height `top` that a full jump clears at speed `v` with `margin_ticks` to spare.
fun clear_width(arc: &vector<u64>, top: u64, v: u64, p: &Params): u64 {
    let n = ticks_above(arc, top);
    if (n <= p.phys.margin_ticks) return 0;
    let span = (n - p.phys.margin_ticks) * v;
    if (span > p.phys.lofi_w) span - p.phys.lofi_w else 0
}

fun pick_kind(s: &mut State, xm: u64, p: &Params): u8 {
    let w0 = p.course.weight_spikes;
    let w1 = if (xm >= p.course.boulder_from_m) p.course.weight_boulder else 0;
    let w2 = if (xm >= p.course.owl_from_m) p.course.weight_owl_low else 0;
    let w3 = if (xm >= p.course.owl_from_m) p.course.weight_owl_mid else 0;
    let w4 = if (xm >= p.course.owl_high_from_m) p.course.weight_owl_high else 0;
    let w5 = if (xm >= p.course.crevasse_from_m) p.course.weight_crevasse else 0;
    let mut r = next_range(s, 0, w0 + w1 + w2 + w3 + w4 + w5);
    if (r < w0) return SPIKES;
    r = r - w0;
    if (r < w1) return BOULDER;
    r = r - w1;
    if (r < w2) return OWL_LOW;
    r = r - w2;
    if (r < w3) return OWL_MID;
    r = r - w3;
    if (r < w4) return OWL_HIGH;
    r = r - w4;
    if (r < w5) return CREVASSE;
    SPIKES
}

/// The next obstacle, its gap and the gap's snowflake. Same draws in the same order as `Course.generate`.
fun generate(s: &mut State, p: &Params) {
    let x = s.world.next_x;
    let v = speed_at(x, p);
    let mut kind = pick_kind(s, x / p.phys.units_per_m, p);
    if (kind == OWL_LOW && clear_width(&s.world.arc, p.course.owl_low_top, v, p) < p.course.owl_w) kind = OWL_MID;

    let mut w = p.course.owl_w;
    let mut y_bottom = 0;
    let mut y_top = 0;
    if (kind == SPIKES) {
        y_top = next_range(s, p.course.spike_h_min, p.course.spike_h_max + 1);
        let raw = next_range(s, p.course.spike_w_min, p.course.spike_w_max + 1);
        let cap = clear_width(&s.world.arc, y_top, v, p);
        let capped = if (raw < cap) raw else cap;
        w = if (capped > p.course.spike_w_min) capped else p.course.spike_w_min;
    } else if (kind == BOULDER) {
        let mut size = next_range(s, p.course.boulder_s_min, p.course.boulder_s_max + 1);
        while (size > p.course.boulder_s_min && clear_width(&s.world.arc, size, v, p) < size) {
            size = if (size >= p.course.boulder_s_min + p.course.boulder_step) size - p.course.boulder_step else p.course.boulder_s_min;
        };
        w = size;
        y_top = size;
    } else if (kind == OWL_LOW) {
        y_bottom = p.course.owl_low_bottom;
        y_top = p.course.owl_low_top;
    } else if (kind == OWL_MID) {
        y_bottom = p.course.owl_mid_bottom;
        y_top = p.course.owl_mid_top;
    } else if (kind == OWL_HIGH) {
        y_bottom = p.course.owl_high_bottom;
        y_top = p.course.owl_high_top;
    } else {
        w = next_range(s, p.course.crevasse_w_min, p.course.crevasse_w_max + 1);
    };

    let min_gap = v * p.phys.gap_ticks;
    let gap = next_range(s, min_gap, 2 * min_gap);
    s.world.gap_flake = false;
    if (next_range(s, 0, 100) < p.course.flake_chance_pct) {
        s.world.gap_flake_y = next_range(s, p.course.flake_y_min, p.course.flake_y_max + 1);
        s.world.gap_flake_golden = next_range(s, 0, p.course.golden_one_in) == 0;
        s.world.gap_flake_x = x + w + gap / 2;
        s.world.gap_flake = true;
    };
    s.world.next_x = x + w + gap;
    s.world.o_kind = kind;
    s.world.o_x = x;
    s.world.o_w = w;
    s.world.o_bottom = y_bottom;
    s.world.o_top = y_top;
}

// === Parameters ===

/// Applies flattened (index, value) overrides to a copy of `base`.
public(package) fun apply_pairs(base: &vector<u64>, pairs: &vector<u64>): vector<u64> {
    let mut out = *base;
    let n = pairs.length();
    assert!(n % 2 == 0, EBadParams);
    let mut i = 0;
    while (i < n) {
        let index = pairs[i];
        assert!(index < out.length(), EBadParams);
        *out.borrow_mut(index) = pairs[i + 1];
        i = i + 2;
    };
    out
}

/// Rejects tables the sim cannot run: zero divisors, empty ranges, a jump that never lands.
public(package) fun validate(p: &Params) {
    assert!(p.phys.units_per_m > 0 && p.phys.speed_step > 0 && p.course.golden_one_in > 0, EBadParams);
    assert!(p.phys.v0 > 0 && p.phys.v_max >= p.phys.v0 && p.phys.gap_ticks > 0 && p.score.max_ticks > 0, EBadParams);
    assert!(p.phys.gravity > 0 && p.phys.gravity_hold > 0 && p.phys.gravity_fast > 0, EBadParams);
    assert!(p.phys.gravity_fall > 0 && p.phys.jump_v > 0, EBadParams);
    assert!(p.course.weight_spikes > 0 && p.course.boulder_step > 0 && p.course.flake_chance_pct <= 100, EBadParams);
    assert!(p.course.spike_h_max >= p.course.spike_h_min && p.course.spike_w_max >= p.course.spike_w_min, EBadParams);
    assert!(p.course.boulder_s_max >= p.course.boulder_s_min && p.course.crevasse_w_max >= p.course.crevasse_w_min, EBadParams);
    assert!(p.course.flake_y_max >= p.course.flake_y_min && p.phys.lofi_duck_h <= p.phys.lofi_h, EBadParams);
    assert!(p.course.owl_low_top >= p.course.owl_low_bottom && p.course.owl_mid_top >= p.course.owl_mid_bottom, EBadParams);
    assert!(p.course.owl_high_top >= p.course.owl_high_bottom, EBadParams);
    assert!(p.score.power_ticks <= MAX_POWER_TICKS, EBadParams);
    assert!(jump_arc(p).length() < ARC_LIMIT, EBadParams);
}

/// The same table with a run cap of at most `cap` ticks.
public(package) fun with_max_ticks(mut v: vector<u64>, cap: u64): vector<u64> {
    assert!(v.length() == PARAM_COUNT, EBadParams);
    // `max_ticks` is the last entry of the table.
    let last = PARAM_COUNT - 1;
    if (v[last] > cap) *v.borrow_mut(last) = cap;
    v
}

public(package) fun param_count(): u64 { PARAM_COUNT }

public(package) fun modifier_count(): u64 { MODIFIER_COUNT }

public(package) fun max_ticks(p: &Params): u64 { p.score.max_ticks }

// === Outcome ===

public(package) fun ticks(o: &Outcome): u64 { o.ticks }

public(package) fun points(o: &Outcome): u64 { o.points }

public(package) fun distance_m(o: &Outcome): u64 { o.distance_m }

public(package) fun alive(o: &Outcome): bool { o.alive }

public(package) fun counters(o: &Outcome): &vector<u64> { &o.counters }

/// A run statistic by `STATS` index: 0 to 7 are the counters, 8 points, 9 distance.
public(package) fun stat(o: &Outcome, index: u64): u64 {
    if (index < 8) o.counters[index]
    else if (index == 8) o.points
    else o.distance_m
}

// === Tests ===

#[test_only]
public fun week_params_for_testing(modifier: u8): Params {
    let base = default_params();
    let pairs = modifier_pairs();
    params_from_vector(&apply_pairs(&base, &pairs[modifier as u64]))
}

#[test_only]
public fun replay_for_testing(seed: u64, modifier: u8, log: vector<u8>): (u64, u64, u64, bool, vector<u64>) {
    let p = week_params_for_testing(modifier);
    let o = replay(&p, seed, &log, p.score.max_ticks);
    (o.ticks, o.points, o.distance_m, o.alive, o.counters)
}

#[test_only]
public fun rng_for_testing(seed: u64, draws: u64): vector<u64> {
    let p = week_params_for_testing(0);
    let mut s = new_state(&p, 1);
    s.world.rng = if (seed == 0) ZERO_SEED else seed;
    let mut out = vector[];
    let mut i = 0;
    while (i < draws) {
        out.push_back(next_u64(&mut s));
        i = i + 1;
    };
    out
}

#[test_only]
public fun arc_for_testing(modifier: u8): vector<u64> {
    jump_arc(&week_params_for_testing(modifier))
}
