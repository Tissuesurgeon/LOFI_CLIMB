/**
 * Lofi's stride: the start, the walk, the run and the cheer. Every one of
 * them begins and ends on the same foot strike (phase 0), so they only change
 * over there and the legs never jump. Visual only.
 */
import { advanceWalkPhase, type Gait } from "./poses.js";

/** Speeds (units per tick) where the walk becomes a run, and the run a walk again. */
export const RUN_FROM = 13.5;
export const WALK_FROM = 12.5;
/** A cheer that could not start within this many ticks is dropped. */
export const CHEER_WAIT_TICKS = 100;

export interface Stride {
  /** 0..8 over one two-step cycle. */
  phase: number;
  gait: Gait;
  /** The first stride of a run, out of the crouch. */
  starting: boolean;
  cheering: boolean;
  /** Tick a cheer was asked for, or -1. */
  cheerAsked: number;
}

export function newStride(): Stride {
  return { phase: 0, gait: "walk", starting: true, cheering: false, cheerAsked: -1 };
}

export interface StrideInput {
  dx: number;
  speed: number;
  tick: number;
  airborne: boolean;
  ducking: boolean;
  /** A transition drawn to meet phase 0 is playing (landing, dropping into the duck, getting up). */
  hold: boolean;
}

export function nextGait(gait: Gait, speed: number): Gait {
  if (gait === "walk") return speed >= RUN_FROM ? "run" : "walk";
  return speed < WALK_FROM ? "walk" : "run";
}

export function stepStride(s: Stride, i: StrideInput): Stride {
  const out = { ...s };
  const grounded = !i.airborne && !i.ducking && !i.hold;
  if (!grounded) {
    out.starting = false;
    out.cheering = false;
  }
  if (i.hold || i.airborne) {
    out.phase = 0;
  } else {
    // The knuckle-run steps with the walk's stride, the cheer with the run's.
    const gait: Gait = i.ducking ? "walk" : s.cheering ? "run" : s.gait;
    out.phase = advanceWalkPhase(s.phase, i.dx, i.speed, gait);
  }
  const strike = out.phase < s.phase || out.phase === 0;
  if (strike) {
    out.gait = nextGait(s.gait, i.speed);
    if (s.phase > 0) {
      out.starting = false;
      out.cheering = false;
    }
    if (grounded && !out.starting && s.cheerAsked >= 0) {
      out.cheering = true;
      out.cheerAsked = -1;
    }
  }
  if (out.cheerAsked >= 0 && i.tick - out.cheerAsked > CHEER_WAIT_TICKS) out.cheerAsked = -1;
  return out;
}
