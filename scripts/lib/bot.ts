/**
 * Auto-player for golden vectors, fuzzing and demo seeding. Never used by the game.
 *
 * For each obstacle it tries plans (do nothing, duck, or jump with a given hold)
 * starting as late as possible, keeps the first one that clears the obstacle and
 * still leaves the next one passable, and records the inputs as a log.
 */
import {
  ACTION,
  cloneState,
  createSim,
  KIND,
  pointsOf,
  stepSim,
  type Action,
  type InputEvent,
  type Params,
  type Sim,
} from "../../packages/sim/src/index.js";

type Plan = { kind: "none" } | { kind: "duck"; start: number } | { kind: "jump"; start: number; hold: number };

/** Ticks to hold jump (0 is a tap). Longer holds first: they clear the most. */
const HOLDS = [24, 10, 6, 3, 0];
/** How far before the first overlapping tick a plan may start. */
const WINDOW = 32;
const PLAN_LIMIT = 900;

export interface BotGoal {
  /** Stop playing once the run has this many points (then Lofi runs into the next obstacle). */
  points: number;
  /** Stop after clearing this many obstacles. */
  obstacles?: number;
  maxTicks?: number;
  /**
   * "avoid" clears obstacles with room to spare, so points come mostly from
   * distance and runs are as long as a human's for the same score (the honest
   * case for gas). "seek" takes frame-perfect near misses to build combos.
   */
  nearMisses?: "avoid" | "seek";
}

function fork(sim: Sim): Sim {
  return { params: sim.params, course: sim.course, state: cloneState(sim.state) };
}

/** Absolute tick of the first step in which Lofi would reach obstacle `target` with no input. */
function overlapTick(sim: Sim, target: number): number {
  const probe = fork(sim);
  const p = probe.params;
  const o = probe.course.entry(target).obstacle;
  const reach = o.kind === KIND.CREVASSE ? p.lofiW >> 1 : p.lofiW;
  for (let n = 0; n < 100_000; n += 1) {
    const tick = probe.state.tick;
    stepSim(probe);
    const s = probe.state;
    const reached = o.kind === KIND.CREVASSE ? s.x + reach >= o.x : s.x + reach > o.x;
    if (reached || !s.alive || s.entry > target) return tick;
  }
  return probe.state.tick;
}

/** Inputs the plan presses on this tick. */
function actionsAt(plan: Plan, sim: Sim, target: number): Action[] {
  const s = sim.state;
  if (plan.kind === "jump") {
    const out: Action[] = [];
    if (s.tick === plan.start) out.push(ACTION.JUMP_DOWN);
    if (s.tick === plan.start + plan.hold) out.push(ACTION.JUMP_UP);
    return out;
  }
  if (plan.kind === "duck") {
    if (s.tick === plan.start) return [ACTION.DUCK_DOWN];
    if (s.duckHeld && s.entry > target) return [ACTION.DUCK_UP];
  }
  return [];
}

/** Play `plan` until obstacle `target` is behind Lofi and he is back on the trail with nothing held. */
function execute(sim: Sim, plan: Plan, target: number, events: InputEvent[] | null): boolean {
  for (let n = 0; n < PLAN_LIMIT; n += 1) {
    const actions = actionsAt(plan, sim, target);
    if (events) for (const action of actions) events.push({ tick: sim.state.tick, action });
    stepSim(sim, actions);
    const s = sim.state;
    if (!s.alive) return false;
    const released = plan.kind !== "jump" || s.tick > plan.start + plan.hold;
    if (s.entry > target && !s.airborne && !s.duckHeld && !s.jumpHeld && released) return true;
  }
  return false;
}

function* candidates(sim: Sim, target: number): Generator<Plan> {
  yield { kind: "none" };
  const last = overlapTick(sim, target);
  const first = Math.max(sim.state.tick, last - WINDOW);
  const isOwl = sim.course.entry(target).obstacle.kind === KIND.OWL_MID;
  for (let start = last; start >= first; start -= 1) {
    if (isOwl) yield { kind: "duck", start };
    for (const hold of HOLDS) yield { kind: "jump", start, hold };
  }
}

function survives(sim: Sim, plan: Plan, target: number): Sim | null {
  const trial = fork(sim);
  return execute(trial, plan, target, null) ? trial : null;
}

function passable(sim: Sim, target: number): boolean {
  for (const plan of candidates(sim, target)) if (survives(sim, plan, target)) return true;
  return false;
}

/** Choose a plan for obstacle `target` in the wanted style, looking one obstacle further ahead. */
function choose(sim: Sim, target: number, style: "avoid" | "seek"): Plan | null {
  const before = sim.state.counters.nearMisses;
  let offStyle: Plan | null = null;
  let blind: Plan | null = null;
  for (const plan of candidates(sim, target)) {
    const after = survives(sim, plan, target);
    if (!after) continue;
    blind ??= plan;
    if (!passable(after, target + 1)) continue;
    const near = after.state.counters.nearMisses > before;
    if (near === (style === "seek")) return plan;
    offStyle ??= plan;
  }
  return offStyle ?? blind;
}

/** Play a run toward `goal` and return the input log (then Lofi stops playing and goes down). */
export function playRun(seed: bigint, params: Params, goal: BotGoal): InputEvent[] {
  const sim = createSim(seed, params);
  const events: InputEvent[] = [];
  const maxTicks = Math.min(goal.maxTicks ?? params.maxTicks, params.maxTicks);
  let cleared = 0;
  while (sim.state.alive && sim.state.tick < maxTicks) {
    if (pointsOf(sim.state, params) >= goal.points) break;
    if (goal.obstacles !== undefined && cleared >= goal.obstacles) break;
    const target = sim.state.entry;
    const plan = choose(sim, target, goal.nearMisses ?? "avoid");
    if (!plan) break;
    if (!execute(sim, plan, target, events)) break;
    cleared += 1;
  }
  return events.filter((e) => e.tick < maxTicks);
}
