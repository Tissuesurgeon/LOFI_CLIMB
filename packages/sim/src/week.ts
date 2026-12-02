import { idiv } from "./int.js";
import { MODIFIERS, OBJECTIVES } from "./params.js";

export const DAY_MS = 86_400_000;
export const WEEK_MS = 604_800_000;
export const WEEKS_PER_SEASON = 4;

/** Weeks start on Monday 00:00 UTC (1970-01-01 was a Thursday). Same formula as `config::week_of`. */
export function weekOf(ms: number): number {
  return idiv(ms + 3 * DAY_MS, WEEK_MS);
}

export function weekStartMs(week: number): number {
  return week * WEEK_MS - 3 * DAY_MS;
}

export function msUntilNextWeek(ms: number): number {
  return weekStartMs(weekOf(ms) + 1) - ms;
}

export function seasonOf(week: number): number {
  return idiv(week, WEEKS_PER_SEASON);
}

/**
 * The week's modifier and objective come from its seed: modifier = seed mod 6,
 * objective = (seed >> 16) mod 6. `run::start_ranked` derives them the same way.
 */
export function weekFromSeed(seed: bigint): { modifier: number; objective: number } {
  const s = BigInt.asUintN(64, seed);
  return {
    modifier: Number(s % BigInt(MODIFIERS.length)),
    objective: Number((s >> 16n) % BigInt(OBJECTIVES.length)),
  };
}
