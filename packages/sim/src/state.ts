import type { Flake } from "./course.js";

export interface Counters {
  spikes: number;
  boulders: number;
  owls: number;
  crevasses: number;
  nearMisses: number;
  bestNearStreak: number;
  snowflakes: number;
  golden: number;
}

/** Counter order shared with Move (`sim::counters`) and the golden vectors. */
export const COUNTER_KEYS = [
  "spikes",
  "boulders",
  "owls",
  "crevasses",
  "nearMisses",
  "bestNearStreak",
  "snowflakes",
  "golden",
] as const satisfies readonly (keyof Counters)[];

/** Larger than any clearance; means "no overlapping tick yet". */
export const NO_CLEARANCE = 1_000_000_000;

/**
 * Every field is a non-negative integer or a boolean, so `sim.move` holds the
 * same state in u64 and bool. Vertical speed is `vmag` with a direction flag.
 */
export interface State {
  tick: number;
  x: number;
  y: number;
  rising: boolean;
  vmag: number;
  holdTicks: number;
  airborne: boolean;
  ducking: boolean;
  jumpHeld: boolean;
  duckHeld: boolean;
  jumpPressed: boolean;
  lastPressTick: number;
  hasPressed: boolean;
  alive: boolean;
  bonus: number;
  nearStreak: number;
  minClear: number;
  /** Lofi smashes snowballs on ticks before this one: the golden ice star's power. */
  powerUntil: number;
  /** The obstacle he is at has been smashed: it can no longer hurt him or count as a near miss. */
  smashed: boolean;
  /** Index of the course entry whose obstacle comes next. */
  entry: number;
  /** The uncollected snowflake between the previous obstacle and the next one. */
  flake: Flake | null;
  counters: Counters;
}

export function createState(): State {
  return {
    tick: 0,
    x: 0,
    y: 0,
    rising: false,
    vmag: 0,
    holdTicks: 0,
    airborne: false,
    ducking: false,
    jumpHeld: false,
    duckHeld: false,
    jumpPressed: false,
    lastPressTick: 0,
    hasPressed: false,
    alive: true,
    bonus: 0,
    nearStreak: 0,
    minClear: NO_CLEARANCE,
    powerUntil: 0,
    smashed: false,
    entry: 0,
    flake: null,
    counters: { spikes: 0, boulders: 0, owls: 0, crevasses: 0, nearMisses: 0, bestNearStreak: 0, snowflakes: 0, golden: 0 },
  };
}

export function cloneState(s: State): State {
  return { ...s, flake: s.flake ? { ...s.flake } : null, counters: { ...s.counters } };
}

export function countersToVector(c: Counters): number[] {
  return COUNTER_KEYS.map((key) => c[key]);
}
