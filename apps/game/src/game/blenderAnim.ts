/**
 * Lofi runner animation v8 (apps/game/public/art/runner/blender/lofi-anim-{a..f}.webp).
 * Built by apps/game/art-src/lofi: a cut-out rig in the official Lofi style
 * (official head art, drawn fur parts, blue scarf), posed with two-bone IK
 * legs and FK arms and rendered in Blender. The duck is a gorilla
 * knuckle-run on all fours that steps with the ground, with a drop into it
 * and a push back up. He walks, breaks into a run at speed (gait.ts), and in
 * the air his pose follows his real vertical speed. The lean is in the rig with the
 * soles on the slope line (the scene adds no tilt of its own). Frames are
 * grouped by state, so the scene picks frames from the real sim state.
 * Visual only: it never changes the sim. The single poses in poses.ts are
 * rendered from the same rig as the fallback.
 */
import { CRASH } from "./feel.js";
import { LAND_TICKS, RECOVER_TICKS, TAKEOFF_CROUCH_TICKS, TAKEOFF_PUSH_TICKS, WALK_KEYS, type Gait, type PoseKey } from "./poses.js";

export const LOFI_ANIM = {
  frameW: 416,
  frameH: 320,
  /** The ground point under the hips as a fraction of the frame (rig ROOT_X, sole row). */
  originX: 0.4231,
  originY: 0.9812,
  /** Walking height (sole to head top, cycle average) as a fraction of the frame height. */
  charHFrac: 0.5936,
  /** Atlases of at most 2048 px a side (4 columns, 6 rows) so phones can hold them. */
  cols: 4,
  sheets: [
    { key: "lofiAnimA", path: "art/runner/blender/lofi-anim-a.webp", first: 0, count: 24 },
    { key: "lofiAnimB", path: "art/runner/blender/lofi-anim-b.webp", first: 24, count: 24 },
    { key: "lofiAnimC", path: "art/runner/blender/lofi-anim-c.webp", first: 48, count: 24 },
    { key: "lofiAnimD", path: "art/runner/blender/lofi-anim-d.webp", first: 72, count: 24 },
    { key: "lofiAnimE", path: "art/runner/blender/lofi-anim-e.webp", first: 96, count: 24 },
    { key: "lofiAnimF", path: "art/runner/blender/lofi-anim-f.webp", first: 120, count: 23 },
  ],
  groups: {
    walk: { start: 0, count: 24, loop: true },
    run: { start: 24, count: 24, loop: true },
    jump_crouch: { start: 48, count: 3, loop: false },
    jump_pushoff: { start: 51, count: 3, loop: false },
    jump_air: { start: 54, count: 14, loop: false },
    jump_apex_high: { start: 68, count: 4, loop: false },
    jump_land: { start: 72, count: 4, loop: false },
    jump_land_hard: { start: 76, count: 6, loop: false },
    jump_recover: { start: 82, count: 5, loop: false },
    duck_in: { start: 87, count: 4, loop: false },
    duck: { start: 91, count: 12, loop: true },
    duck_out: { start: 103, count: 4, loop: false },
    hit: { start: 107, count: 15, loop: false },
    start: { start: 122, count: 9, loop: false },
    cheer: { start: 131, count: 12, loop: false },
  },
} as const;

/** Sim ticks the drop onto the fists and the push back up take. */
export const DUCK_IN_TICKS = 5;
export const DUCK_OUT_TICKS = 5;

/** Sim ticks each frame of a play-once air group is shown (the last frame holds). */
const AIR_TICKS_PER_FRAME: Partial<Record<AnimGroup, number>> = {
  jump_apex_high: 2,
};

/** The first falling frame of jump_air with both arms up. */
const ARMS_UP_FRAME = 10;

export type AnimGroup = keyof typeof LOFI_ANIM.groups;

/** Painted canvases have the figure filling this much of their height (417 of 440 px). */
export const PAINTED_CHAR_FRAC = 417 / 440;

/** Display height of one atlas frame so the standing figure matches the painted one. */
export function animDisplayH(paintedDisplayH: number): number {
  return (paintedDisplayH * PAINTED_CHAR_FRAC) / LOFI_ANIM.charHFrac;
}

const POSE_GROUP: Partial<Record<PoseKey, AnimGroup>> = {
  pJump1: "jump_crouch",
  pJump2: "jump_pushoff",
  pJump3: "jump_air",
  pJump4: "jump_air",
  pJump5: "jump_apex_high",
  pJump6: "jump_air",
  pJump7: "jump_land",
  pJump8: "jump_recover",
  pDuck: "duck",
  pHit: "hit",
};

/** The rigged group for a pose picked by selectPose (walk, idle and start poses use the walk cycle). */
export function poseGroup(key: PoseKey): AnimGroup {
  return POSE_GROUP[key] ?? "walk";
}

export interface AnimInput {
  key: PoseKey;
  /** walkPhase() from poses.ts, 0..8 over one two-step cycle. */
  walkPhase: number;
  ticksSinceTakeoff: number;
  ticksSinceLand: number;
  /** Sim ticks since the duck began and since it ended (the drop in and push out). */
  ticksSinceDuck?: number;
  ticksSinceUnduck?: number;
  /** Sim ticks since the current group began (apex-high plays through once on these). */
  ticksInGroup: number;
  /** Vertical speed in sim units per tick, up positive: picks the airborne pose. */
  vy?: number;
  /** Held long enough for the high apex, which ends with his arms up. */
  highJump?: boolean;
  /** Walk or run, and the one-stride start and cheer (gait.ts). */
  gait?: Gait;
  starting?: boolean;
  cheering?: boolean;
  /** A heavy landing, and when the landing poses end (landingTicks). */
  hardLanding?: boolean;
  landTicks?: number;
  recoverTicks?: number;
  /** Real milliseconds since the crash: drives the tumble. */
  msSinceHit: number;
  reduceMotion: boolean;
}

function clampIdx(i: number, n: number): number {
  return Math.max(0, Math.min(n - 1, Math.floor(i)));
}

/** Vertical speeds that show the first (push) and last (hard drop) airborne frames. */
const RISE_VY = 31;
const DROP_VY = 52;

/** 0 pushing off, 0.5 hanging at the top, 1 dropping hard. */
export function airShare(vy: number): number {
  return vy >= 0 ? 0.5 * (1 - Math.min(1, vy / RISE_VY)) : 0.5 + 0.5 * Math.min(1, -vy / DROP_VY);
}

/** The tumble, on the same clock as crashAt: thrown, onto his back, a bounce, then flat and breathing. */
export function hitFrame(ms: number): number {
  const t = ms - CRASH.hold;
  if (t < 0) return 0;
  if (t < CRASH.air) return 1 + Math.floor((t / CRASH.air) * 6);
  const b = t - CRASH.air;
  if (b < CRASH.bounce) return 7 + Math.floor((b / CRASH.bounce) * 3);
  const r = b - CRASH.bounce;
  if (r < 120) return 10 + Math.floor(r / 60);
  return [12, 13, 14, 11][Math.floor((r - 120) / 350) % 4]!;
}

/** Group and frame inside it (0-based) for the current state. */
export function selectAnim(i: AnimInput): { group: AnimGroup; frame: number } {
  let group = poseGroup(i.key);
  if (i.reduceMotion) return { group, frame: group === "hit" ? LOFI_ANIM.groups.hit.count - 1 : 0 };
  if (group === "duck" && (i.ticksSinceDuck ?? 999) < DUCK_IN_TICKS) group = "duck_in";
  else if (group === "walk" && (i.ticksSinceUnduck ?? 999) < DUCK_OUT_TICKS) group = "duck_out";
  else if (group === "walk") group = i.starting ? "start" : i.cheering ? "cheer" : (i.gait ?? "walk");
  else if (group === "jump_land" && i.hardLanding) group = "jump_land_hard";
  const g = LOFI_ANIM.groups[group];
  const air = AIR_TICKS_PER_FRAME[group];
  if (air) return { group, frame: clampIdx(Math.max(0, i.ticksInGroup) / air, g.count) };
  const landTicks = i.landTicks ?? LAND_TICKS;
  const recoverTicks = i.recoverTicks ?? RECOVER_TICKS;
  switch (group) {
    case "walk":
    case "run":
    case "start":
    case "cheer":
      return { group, frame: clampIdx((i.walkPhase / WALK_KEYS.length) * g.count, g.count) };
    case "duck":
      // One knuckle-run cycle covers half a walk cycle of ground, so it plays twice per walk cycle.
      return { group, frame: clampIdx((((i.walkPhase / WALK_KEYS.length) * 2) % 1) * g.count, g.count) };
    case "duck_in":
      return { group, frame: clampIdx(((i.ticksSinceDuck ?? 999) / DUCK_IN_TICKS) * g.count, g.count) };
    case "duck_out":
      return { group, frame: clampIdx(((i.ticksSinceUnduck ?? 999) / DUCK_OUT_TICKS) * g.count, g.count) };
    case "jump_crouch":
      return { group, frame: clampIdx((i.ticksSinceTakeoff / TAKEOFF_CROUCH_TICKS) * g.count, g.count) };
    case "jump_pushoff":
      return {
        group,
        frame: clampIdx(((i.ticksSinceTakeoff - TAKEOFF_CROUCH_TICKS) / (TAKEOFF_PUSH_TICKS - TAKEOFF_CROUCH_TICKS)) * g.count, g.count),
      };
    case "jump_air": {
      const frame = clampIdx(Math.round(airShare(i.vy ?? 0) * (g.count - 1)), g.count);
      // After the high apex his arms are up already: do not drop and raise them again.
      return { group, frame: i.highJump && (i.vy ?? 0) < 0 ? Math.max(ARMS_UP_FRAME, frame) : frame };
    }
    case "jump_land":
    case "jump_land_hard":
      return { group, frame: clampIdx((i.ticksSinceLand / landTicks) * g.count, g.count) };
    case "jump_recover":
      return { group, frame: clampIdx(((i.ticksSinceLand - landTicks) / (recoverTicks - landTicks)) * g.count, g.count) };
    case "hit":
      return { group, frame: clampIdx(hitFrame(i.msSinceHit), g.count) };
    default:
      return { group, frame: 0 };
  }
}

/** One blink lasts this long; at most one starts in each BLINK_SLOT_MS. */
export const BLINK_MS = 130;
const BLINK_SLOT_MS = 3600;

function hash01(n: number): number {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Whether Lofi's eyes are shut at this time: a blink every few seconds at an
 * uneven beat, sometimes a double blink. Pure, so it can be tested.
 */
export function blinkAt(nowMs: number): boolean {
  if (!(nowMs >= 0)) return false;
  const slot = Math.floor(nowMs / BLINK_SLOT_MS);
  const t = nowMs - slot * BLINK_SLOT_MS;
  const r = hash01(slot);
  if (r < 0.15) return false; // some slots pass without a blink
  const start = 400 + r * (BLINK_SLOT_MS - 1200);
  if (t >= start && t < start + BLINK_MS) return true;
  const twice = hash01(slot + 7919) < 0.25;
  return twice && t >= start + BLINK_MS * 2 && t < start + BLINK_MS * 3;
}

/** Atlas frame index for a group frame. */
export function atlasFrame(group: AnimGroup, frame: number): number {
  const g = LOFI_ANIM.groups[group];
  return g.start + clampIdx(frame, g.count);
}

/** Which atlas texture and frame inside it show a group frame. */
export function atlasRef(group: AnimGroup, frame: number): { key: string; frame: number } {
  const i = atlasFrame(group, frame);
  for (const s of LOFI_ANIM.sheets) {
    if (i >= s.first && i < s.first + s.count) return { key: s.key, frame: i - s.first };
  }
  const last = LOFI_ANIM.sheets[LOFI_ANIM.sheets.length - 1]!;
  return { key: last.key, frame: last.count - 1 };
}

export function isAnimKey(key: string): boolean {
  return LOFI_ANIM.sheets.some((s) => s.key === key);
}
