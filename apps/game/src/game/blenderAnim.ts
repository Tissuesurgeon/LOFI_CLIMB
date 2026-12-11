/**
 * Blender-rigged Lofi animation v4 (apps/game/public/art/runner/blender/lofi-anim-{a,b}.webp).
 * Two atlases of 283x282 frames rendered on the 22 degree slope, grouped by state
 * so the scene can pick frames from the real sim state. Visual only: it never
 * changes the sim. The painted poses in poses.ts stay as the fallback.
 */
import { LAND_TICKS, RECOVER_TICKS, TAKEOFF_CROUCH_TICKS, TAKEOFF_PUSH_TICKS, WALK_KEYS, type PoseKey } from "./poses.js";

export const LOFI_ANIM = {
  frameW: 265,
  frameH: 292,
  /** Feet (on the slope line) as a fraction of the frame. */
  originX: 0.5497,
  originY: 0.919,
  fps: 24,
  /** Standing height (feet to head top) as a fraction of the frame height. */
  charHFrac: 0.7819,
  /** Two atlases of at most 2048 px a side (7 columns each) so phones can hold them. */
  cols: 7,
  sheets: [
    { key: "lofiAnimA", path: "art/runner/blender/lofi-anim-a.webp", first: 0, count: 48 },
    { key: "lofiAnimB", path: "art/runner/blender/lofi-anim-b.webp", first: 48, count: 48 },
  ],
  groups: {
    walk: { start: 0, count: 20, loop: true },
    jump_crouch: { start: 20, count: 3, loop: false },
    jump_pushoff: { start: 23, count: 3, loop: false },
    jump_rise: { start: 26, count: 10, loop: true },
    jump_apex: { start: 36, count: 10, loop: true },
    jump_apex_high: { start: 46, count: 10, loop: true },
    jump_fall: { start: 56, count: 10, loop: true },
    jump_land: { start: 66, count: 4, loop: false },
    jump_recover: { start: 70, count: 6, loop: false },
    duck: { start: 76, count: 10, loop: true },
    hit: { start: 86, count: 10, loop: false },
  },
} as const;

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
  /** Real milliseconds: drives the looping air/duck holds (and the scarf) and the hit tumble. */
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
  const loopFrame = Math.floor((i.nowMs / 1000) * LOFI_ANIM.fps) % g.count;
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
