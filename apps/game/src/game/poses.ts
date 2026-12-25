/**
 * Picks which painted Lofi pose to show. Visual only: it reads the sim state
 * and never changes it. Each pose is a separate 469x440 webp whose feet sit on
 * the bottom row, so every pose shares one origin and one display size.
 */

export const POSE_FILES = {
  pWalk0: "01-contact",
  pWalk1: "02-down",
  pWalk2: "03-passing",
  pWalk3: "04-up",
  pWalk4: "05-contact2",
  pWalk5: "06-down2",
  pWalk6: "07-passing2",
  pWalk7: "08-up2",
  pScramble: "09-scramble",
  pPullup: "10-pullup",
  pJump1: "jump-01-crouch",
  pJump2: "jump-02-pushoff",
  pJump3: "jump-03-rising",
  pJump4: "jump-04-apex",
  pJump5: "jump-05-apex-high",
  pJump6: "jump-06-falling",
  pJump7: "jump-07-land",
  pJump8: "jump-08-recover",
  pDuck: "14-duck",
  pHit: "15-hit",
  pIdle: "16-idle",
} as const;

export type PoseKey = keyof typeof POSE_FILES;

export const WALK_KEYS: readonly PoseKey[] = [
  "pWalk0",
  "pWalk1",
  "pWalk2",
  "pWalk3",
  "pWalk4",
  "pWalk5",
  "pWalk6",
  "pWalk7",
];

export function posePath(key: PoseKey): string {
  return `art/runner/poses/lofi-p-${POSE_FILES[key]}.webp`;
}

/** Ticks of the run start shown as pull-up, then scramble, before the walk. */
export const START_PULLUP_TICKS = 14;
export const START_SCRAMBLE_TICKS = 32;
/** Ticks after takeoff shown as crouch, then push-off. */
export const TAKEOFF_CROUCH_TICKS = 2;
export const TAKEOFF_PUSH_TICKS = 5;
/** Vertical speed (sim units per tick) under which the jump reads as apex. */
export const APEX_VMAG = 7;
/** Ticks after touchdown shown as land (squash), then recover. */
export const LAND_TICKS = 5;
export const RECOVER_TICKS = 11;

/** When the landing squash and the recovery end: longer for a hard landing, shorter at speed. */
export function landingTicks(hard: boolean, speed: number): { land: number; recover: number } {
  const quick = speed >= 16;
  if (hard) return quick ? { land: 6, recover: 10 } : { land: 8, recover: 13 };
  return quick ? { land: 3, recover: 7 } : { land: LAND_TICKS, recover: RECOVER_TICKS };
}

export type Gait = "walk" | "run";

/**
 * World units walked per cycle frame (8 per two-step cycle). At the starting
 * speed (9) this is the rig's planted stride (strideFrac in lofi-anim.json:
 * 0.94 of the 303-unit standing height per cycle), so the feet grip the snow.
 * It grows with speed so the cadence tops out near 3 cycles a second instead
 * of blurring; the feet slip a little at top speed.
 */
export function walkUnitsPerFrame(speed: number, gait: Gait = "walk"): number {
  const v = Math.max(0, speed);
  // The run's planted stride (runStrideFrac) is 54 units a frame, reached near speed 17.
  if (gait === "run") return 39.6 + v * 0.85;
  return 22.2 + v * 1.5;
}

/**
 * Continuous walk-cycle position in frames (0..8). Advancing by distance, not
 * time, keeps the feet in step with the scrolling snow at any speed.
 */
export function walkPhase(distance: number, speed: number): number {
  const f = Math.abs(distance) / walkUnitsPerFrame(speed);
  return f % WALK_KEYS.length;
}

/**
 * Move a walk phase on by the distance walked since the last frame. The
 * scene keeps the phase between frames: recomputing it from the total
 * distance with a speed-dependent stride would jump around the cycle every
 * time the speed changes, which scrambles the legs on long runs.
 */
export function advanceWalkPhase(phase: number, dx: number, speed: number, gait: Gait = "walk"): number {
  const step = Math.abs(dx) / walkUnitsPerFrame(speed, gait);
  // A big jump (new run, teleport) restarts the stride instead of spinning the cycle.
  if (!Number.isFinite(step) || step > WALK_KEYS.length) return 0;
  return (phase + step) % WALK_KEYS.length;
}

/** Body bob in sprite pixels per unit of display height: down on the down frames, up on the push-off. */
export function walkBob(phase: number): number {
  return Math.sin((phase / 4) * Math.PI * 2);
}

export interface PoseInput {
  alive: boolean;
  ducking: boolean;
  airborne: boolean;
  rising: boolean;
  vmag: number;
  holdTicks: number;
  holdMax: number;
  ticksSinceTakeoff: number;
  ticksSinceLand: number;
  ticksSinceStart: number;
  /** When the landing poses end (landingTicks); the soft walking landing if left out. */
  landTicks?: number;
  recoverTicks?: number;
  walkPhase: number;
  reduceMotion: boolean;
}

/** A jump held long enough to show the high apex. */
export function isHighJump(holdTicks: number, holdMax: number): boolean {
  return holdTicks >= Math.ceil(holdMax * 0.7);
}

export function selectPose(i: PoseInput): PoseKey {
  if (!i.alive) return "pHit";
  if (i.ducking) return "pDuck";
  if (i.airborne) {
    if (i.reduceMotion) return "pJump3";
    if (i.ticksSinceTakeoff >= 0 && i.ticksSinceTakeoff < TAKEOFF_CROUCH_TICKS) return "pJump1";
    if (i.ticksSinceTakeoff >= 0 && i.ticksSinceTakeoff < TAKEOFF_PUSH_TICKS) return "pJump2";
    if (i.rising && i.vmag > APEX_VMAG) return "pJump3";
    if (i.vmag <= APEX_VMAG) return isHighJump(i.holdTicks, i.holdMax) ? "pJump5" : "pJump4";
    return "pJump6";
  }
  if (!i.reduceMotion) {
    if (i.ticksSinceLand >= 0 && i.ticksSinceLand < (i.landTicks ?? LAND_TICKS)) return "pJump7";
    if (i.ticksSinceLand >= 0 && i.ticksSinceLand < (i.recoverTicks ?? RECOVER_TICKS)) return "pJump8";
    if (i.ticksSinceStart >= 0 && i.ticksSinceStart < START_PULLUP_TICKS) return "pPullup";
    if (i.ticksSinceStart >= 0 && i.ticksSinceStart < START_SCRAMBLE_TICKS) return "pScramble";
  } else {
    return "pWalk0";
  }
  const idx = Math.floor(i.walkPhase) % WALK_KEYS.length;
  return WALK_KEYS[idx] ?? "pWalk0";
}
