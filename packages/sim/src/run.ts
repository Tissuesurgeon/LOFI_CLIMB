import { Course } from "./course.js";
import { idiv } from "./int.js";
import { decodeLog, type Action, type InputEvent } from "./log.js";
import { applyModifier, DEFAULT_PARAMS, OBJECTIVES, objectiveById, type Params, type Stat } from "./params.js";
import { createState, type Counters, type State } from "./state.js";
import { applyAction, step } from "./step.js";

export interface RunResult {
  ticks: number;
  points: number;
  distanceM: number;
  alive: boolean;
  counters: Counters;
}

/** A live run: the course, its parameters and the current state. The game steps it; replays use `simulate`. */
export interface Sim {
  readonly params: Params;
  readonly course: Course;
  readonly state: State;
}

export function createSim(seed: bigint, params: Params): Sim {
  return { params, course: new Course(seed, params), state: createState() };
}

/** Apply this tick's inputs, then advance one tick. */
export function stepSim(sim: Sim, actions: readonly Action[] = []): void {
  for (const action of actions) applyAction(sim.state, action, sim.params);
  step(sim.state, sim.course, sim.params);
}

export function pointsOf(s: State, p: Params): number {
  return idiv(s.x, p.unitsPerM) + s.bonus;
}

export function resultOf(sim: Sim): RunResult {
  const s = sim.state;
  return {
    ticks: s.tick,
    points: pointsOf(s, sim.params),
    distanceM: idiv(s.x, sim.params.unitsPerM),
    alive: s.alive,
    counters: { ...s.counters },
  };
}

export interface SimulateOptions {
  /** Effective parameters; defaults to the default table with `modifier` applied. */
  params?: Params;
  /** Stop after this many ticks (defaults to `params.maxTicks`). */
  maxTicks?: number;
  onTick?: (state: Readonly<State>) => void;
}

/** Replay a whole run. Pure: the same seed, parameters and log always give the same result. */
export function simulate(
  seed: bigint,
  modifier: number,
  log: Uint8Array | readonly InputEvent[],
  options: SimulateOptions = {},
): RunResult {
  const params = options.params ?? applyModifier(DEFAULT_PARAMS, modifier);
  const maxTicks = Math.min(options.maxTicks ?? params.maxTicks, params.maxTicks);
  const events = log instanceof Uint8Array ? decodeLog(log) : log;
  const sim = createSim(seed, params);
  const actions: Action[] = [];
  let i = 0;
  while (sim.state.alive && sim.state.tick < maxTicks) {
    actions.length = 0;
    while (i < events.length && events[i]!.tick <= sim.state.tick) {
      actions.push(events[i]!.action);
      i += 1;
    }
    stepSim(sim, actions);
    options.onTick?.(sim.state);
  }
  return resultOf(sim);
}

export function statOf(result: RunResult, stat: Stat): number {
  const c = result.counters;
  switch (stat) {
    case "spikes":
      return c.spikes;
    case "boulders":
      return c.boulders;
    case "owls":
      return c.owls;
    case "crevasses":
      return c.crevasses;
    case "nearMisses":
      return c.nearMisses;
    case "bestNearStreak":
      return c.bestNearStreak;
    case "snowflakes":
      return c.snowflakes;
    case "golden":
      return c.golden;
    case "points":
      return result.points;
    case "distanceM":
      return result.distanceM;
  }
}

/** Progress a single run makes toward the week's objective. */
export function objectiveProgress(result: RunResult, objectiveId: number): number {
  return statOf(result, objectiveById(objectiveId).stat);
}

export const OBJECTIVE_COUNT = OBJECTIVES.length;
