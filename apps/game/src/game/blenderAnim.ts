/**
 * Lofi runner animation v6 (apps/game/public/art/runner/blender/lofi-anim-{a,b,c}.webp).
 * Built by apps/game/art-src/lofi: a cut-out rig in the official Lofi style
 * (official head art, drawn fur parts, blue scarf), posed with two-bone IK
 * legs and FK arms and rendered in Blender. The lean is in the rig with the
 * soles on the slope line (the scene adds no tilt of its own). Frames are
 * grouped by state, so the scene picks frames from the real sim state.
 * Visual only: it never changes the sim. The single poses in poses.ts are
 * rendered from the same rig as the fallback.
 */
import { LAND_TICKS, RECOVER_TICKS, TAKEOFF_CROUCH_TICKS, TAKEOFF_PUSH_TICKS, WALK_KEYS, type PoseKey } from "./poses.js";

export const LOFI_ANIM = {
  frameW: 416,
  frameH: 320,
  /** The ground point under the hips as a fraction of the frame (rig ROOT_X, sole row). */
  originX: 0.4231,
  originY: 0.9812,
  /** Hit tumble frame rate. */
  fps: 24,
  /** Air and duck holds (scarf flutter) frame rate. */
  holdFps: 12,
  /** Walking height (sole to head top, cycle average) as a fraction of the frame height. */
  charHFrac: 0.6017,
  /** Atlases of at most 2048 px a side (4 columns, 6 rows) so phones can hold them. */
  cols: 4,
  sheets: [
    { key: "lofiAnimA", path: "art/runner/blender/lofi-anim-a.webp", first: 0, count: 24 },
    { key: "lofiAnimB", path: "art/runner/blender/lofi-anim-b.webp", first: 24, count: 24 },
    { key: "lofiAnimC", path: "art/runner/blender/lofi-anim-c.webp", first: 48, count: 23 },
  ],
  groups: {
    walk: { start: 0, count: 24, loop: true },
    jump_crouch: { start: 24, count: 3, loop: false },
    jump_pushoff: { start: 27, count: 3, loop: false },
    jump_rise: { start: 30, count: 6, loop: true },
    jump_apex: { start: 36, count: 4, loop: true },
    jump_apex_high: { start: 40, count: 4, loop: false },
    jump_fall: { start: 44, count: 4, loop: true },
    jump_land: { start: 48, count: 4, loop: false },
    jump_recover: { start: 52, count: 5, loop: false },
    duck: { start: 57, count: 6, loop: true },
    hit: { start: 63, count: 8, loop: false },
  },
} as const;

/** Sim ticks each frame of a play-once air group is shown (the last frame holds). */
const AIR_TICKS_PER_FRAME: Partial<Record<AnimGroup, number>> = {
  jump_apex_high: 2,
};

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
  pJump3: "jump_rise",
  pJump4: "jump_apex",
  pJump5: "jump_apex_high",
  pJump6: "jump_fall",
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
  /** Sim ticks since the current group began (apex-high plays through once on these). */
  ticksInGroup: number;
  /** Real milliseconds: drives the air and duck holds (scarf flutter) and the hit tumble. */
  nowMs: number;
  msSinceHit: number;
  reduceMotion: boolean;
}

function clampIdx(i: number, n: number): number {
  return Math.max(0, Math.min(n - 1, Math.floor(i)));
}

/** Group and frame inside it (0-based) for the current state. */
export function selectAnim(i: AnimInput): { group: AnimGroup; frame: number } {
  const group = poseGroup(i.key);
  const g = LOFI_ANIM.groups[group];
  if (i.reduceMotion) return { group, frame: group === "hit" ? g.count - 1 : 0 };
  const air = AIR_TICKS_PER_FRAME[group];
  if (air) return { group, frame: clampIdx(Math.max(0, i.ticksInGroup) / air, g.count) };
  const loopFrame = Math.floor((i.nowMs / 1000) * LOFI_ANIM.holdFps) % g.count;
  switch (group) {
    case "walk":
      return { group, frame: clampIdx((i.walkPhase / WALK_KEYS.length) * g.count, g.count) };
    case "jump_crouch":
      return { group, frame: clampIdx((i.ticksSinceTakeoff / TAKEOFF_CROUCH_TICKS) * g.count, g.count) };
    case "jump_pushoff":
      return {
        group,
        frame: clampIdx(((i.ticksSinceTakeoff - TAKEOFF_CROUCH_TICKS) / (TAKEOFF_PUSH_TICKS - TAKEOFF_CROUCH_TICKS)) * g.count, g.count),
      };
    case "jump_land":
      return { group, frame: clampIdx((i.ticksSinceLand / LAND_TICKS) * g.count, g.count) };
    case "jump_recover":
      return { group, frame: clampIdx(((i.ticksSinceLand - LAND_TICKS) / (RECOVER_TICKS - LAND_TICKS)) * g.count, g.count) };
    case "hit":
      return { group, frame: clampIdx((Math.max(0, i.msSinceHit) / 1000) * LOFI_ANIM.fps, g.count) };
    default:
      return { group, frame: loopFrame };
  }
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
