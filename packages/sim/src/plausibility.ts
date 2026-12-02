import { idiv } from "./int.js";
import type { Params } from "./params.js";
import type { State } from "./state.js";

/**
 * A jump press less than `minJumpGapTicks` after the previous accepted press is
 * ignored. Both the TS sim and `sim.move` drop it, so a log full of presses
 * replays the same everywhere and cannot jitter the jump.
 */
export function jumpPressAllowed(s: State, p: Params): boolean {
  return !s.hasPressed || s.tick - s.lastPressTick >= p.minJumpGapTicks;
}

/**
 * Real-time check from `run::submit_run`: a run of `ticks` ticks needs at
 * least `ticks / 60` seconds between `start_ranked` and `submit_run`, with 2 s
 * of slack for clock granularity. Written without subtraction underflow.
 */
export function realTimeOk(startedMs: number, nowMs: number, ticks: number): boolean {
  return nowMs - startedMs + 2_000 >= idiv(ticks * 1_000, 60);
}
