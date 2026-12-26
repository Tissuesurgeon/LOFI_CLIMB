/**
 * Practice runs: a random seed, local best score, and an input log for ghosts.
 * Nothing here talks to a wallet or the server.
 */
import {
  ACTION,
  applyModifier,
  createSim,
  DEFAULT_PARAMS,
  LogRecorder,
  MODIFIERS,
  OBJECTIVES,
  objectiveProgress,
  pointsOf,
  resultOf,
  stepSim,
  toHex,
  weekFromSeed,
  weekOf,
  weekStartMs,
  type Action,
  type Params,
  type RunResult,
  type Sim,
} from "@lofi/sim";
import { diffEvents, powerLeft, probeOf, type RunEvent } from "./runEvents.js";

/** v2: the jump rules changed, so older scores and input logs no longer replay the same. */
export const PRACTICE_BEST_KEY = "lofi-jump.practiceBest.v2";
export const PRACTICE_GHOST_KEY = "lofi-jump.practiceGhost.v2";
export const RUNS_KEY = "lofi-jump.practiceRuns.v2";

/** Which run rules a recording was made under. 3 added the golden ice star, 4 lowered the jump and raised the starting speed; older ones replay differently. */
export const RULES = 4;

export interface PracticeGhost {
  seed: string;
  modifier: number;
  logHex: string;
  points: number;
  name: string;
  /** `RULES` when it was recorded. Missing before version 3. */
  rules?: number;
}

export type BoardKind = "practice" | "daily";

/** One of your own runs on the weekly board. Runs saved by older versions lack the metres and the time. */
export interface BoardRow {
  place: number;
  name: string;
  points: number;
  kind: BoardKind;
  distanceM?: number;
  at?: number;
  /** The run that just finished. */
  latest?: boolean;
}

/** One finished practice run stored on this device. */
export interface PracticeRunRecord {
  points: number;
  week: number;
  name: string;
  distanceM?: number;
  kind?: BoardKind;
  /** When it ended, in ms since 1970. */
  at?: number;
}

export interface PracticeSnapshot {
  tick: number;
  x: number;
  y: number;
  airborne: boolean;
  rising: boolean;
  ducking: boolean;
  alive: boolean;
  points: number;
  distanceM: number;
  counters: RunResult["counters"];
  nearStreak: number;
  minClear: number;
  /** Ticks of the ice star's power still to run, and how many it gives. */
  powerLeft: number;
  powerTicks: number;
  week: number;
  modifierId: number;
  modifierName: string;
  objectiveLabel: string;
  /** The sim stat the objective counts, such as "owls" or "distanceM". */
  objectiveStat: string;
  objectiveProgress: number;
  objectiveTarget: number;
}

export interface PracticeRun {
  readonly seed: bigint;
  readonly modifier: number;
  readonly params: Params;
  readonly sim: Sim;
  readonly recorder: LogRecorder;
  readonly week: number;
  readonly startedAt: number;
  /** The week's objective on a ranked run. Otherwise the seed decides it. */
  readonly objective?: number;
  best: number;
  jumpCount: number;
}

function randomSeed(): bigint {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  let value = 0n;
  for (const byte of bytes) value = (value << 8n) | BigInt(byte);
  return value === 0n ? 1n : value;
}

/**
 * This week's practice modifier and objective, the same for everyone all week.
 * The seed decides both (`weekFromSeed`), so practice courses are drawn to match.
 */
export function practiceWeek(week: number): { modifier: number; objective: number } {
  const w = Math.max(0, Math.floor(week));
  return { modifier: w % MODIFIERS.length, objective: (w * 5 + 1) % OBJECTIVES.length };
}

/** A random course whose modifier and objective are this week's. About 36 draws on average. */
export function weekPracticeSeed(week: number, draw: () => bigint = randomSeed): bigint {
  const want = practiceWeek(week);
  for (let i = 0; i < 10_000; i += 1) {
    const seed = draw();
    const got = weekFromSeed(seed);
    if (seed !== 0n && got.modifier === want.modifier && got.objective === want.objective) return seed;
  }
  return draw();
}

/**
 * The playable table plus the week's modifier. Practice and ranked runs use
 * the same table, which is what the Move verifier replays.
 */
export function practiceParams(modifier: number): Params {
  return applyModifier(DEFAULT_PARAMS, modifier);
}

export function startPractice(best: number, seed = weekPracticeSeed(weekOf(Date.now()))): PracticeRun {
  const week = weekOf(Date.now());
  const { modifier } = weekFromSeed(seed);
  const params = practiceParams(modifier);
  return {
    seed,
    modifier,
    params,
    sim: createSim(seed, params),
    recorder: new LogRecorder(),
    week,
    startedAt: Date.now(),
    best,
    jumpCount: 0,
  };
}

/** A try at a prize challenge: the contract's seed and the challenge's own rules. */
export function startPrize(seed: bigint, modifier: number, params: Params, objective?: number): PracticeRun {
  return {
    ...(objective === undefined ? {} : { objective }),
    seed,
    modifier,
    params,
    sim: createSim(seed, params),
    recorder: new LogRecorder(),
    week: weekOf(Date.now()),
    startedAt: Date.now(),
    best: 0,
    jumpCount: 0,
  };
}

/** Over by a crash, or by reaching the longest run the rules allow. */
export function runEnded(run: PracticeRun): boolean {
  return !run.sim.state.alive || run.sim.state.tick >= run.params.maxTicks;
}

/** Step one tick and report what happened (jumps, clears, near misses, ...). */
export function tickPractice(run: PracticeRun, actions: readonly Action[]): RunEvent[] {
  for (const action of actions) {
    run.recorder.record(run.sim.state.tick, action);
    if (action === ACTION.JUMP_DOWN) run.jumpCount += 1;
  }
  const before = probeOf(run.sim.state);
  stepSim(run.sim, actions);
  return diffEvents(before, run.sim.state, run.params);
}

export function snapshotOf(run: PracticeRun): PracticeSnapshot {
  const result = resultOf(run.sim);
  const objective = run.objective ?? weekFromSeed(run.seed).objective;
  const obj = OBJECTIVES[objective]!;
  const progress = objectiveProgress(result, objective);
  const label = objectiveText(obj.stat, obj.target);
  return {
    tick: result.ticks,
    x: run.sim.state.x,
    y: run.sim.state.y,
    airborne: run.sim.state.airborne,
    rising: run.sim.state.rising,
    ducking: run.sim.state.ducking,
    alive: result.alive,
    points: result.points,
    distanceM: result.distanceM,
    counters: result.counters,
    nearStreak: run.sim.state.nearStreak,
    minClear: run.sim.state.minClear,
    powerLeft: powerLeft(run.sim.state),
    powerTicks: run.params.powerTicks,
    week: run.week,
    modifierId: run.modifier,
    modifierName: MODIFIERS[run.modifier]!.name,
    objectiveLabel: label,
    objectiveStat: obj.stat,
    objectiveProgress: progress,
    objectiveTarget: obj.target,
  };
}


export function objectiveText(stat: string, target: number): string {
  if (stat === "owls") return `${target} owls dodged`;
  if (stat === "boulders") return `${target} big snowballs cleared`;
  if (stat === "snowflakes") return `${target} snowflakes`;
  if (stat === "points") return `${target} points`;
  if (stat === "bestNearStreak") return "near-miss streak";
  if (stat === "distanceM") return `${target} m`;
  return `${target} ${stat}`;
}

/** Spikes and boulders are drawn as rolling snowballs in practice. */
export function snowballClears(counters: RunResult["counters"]): number {
  return counters.spikes + counters.boulders + counters.crevasses;
}

export function finishPractice(run: PracticeRun): {
  result: RunResult;
  logHex: string;
  ghost: PracticeGhost;
} {
  const result = resultOf(run.sim);
  const logHex = toHex(run.recorder.toBytes());
  return {
    result,
    logHex,
    ghost: {
      seed: run.seed.toString(),
      modifier: run.modifier,
      logHex,
      points: result.points,
      name: "You",
      rules: RULES,
    },
  };
}

export function formatAltitude(meters: number): string {
  const n = Math.max(0, Math.floor(meters));
  return `${n.toString().replace(/(\d)(?=(\d{3})+$)/g, "$1,")} m`;
}

/**
 * The ISO calendar week (1-53) players know, for a sim week number. Sim weeks
 * start Monday 00:00 UTC, the same day ISO weeks start.
 */
export function calendarWeek(simWeek: number): number {
  const monday = new Date(weekStartMs(simWeek));
  const thursday = new Date(monday.getTime() + 3 * 86_400_000);
  const jan1 = Date.UTC(thursday.getUTCFullYear(), 0, 1);
  return Math.floor((thursday.getTime() - jan1) / (7 * 86_400_000)) + 1;
}

export function formatPoints(points: number): string {
  return points.toString().padStart(5, "0").replace(/(\d)(?=(\d{3})+$)/g, "$1,");
}

/** A score for reading rather than counting up: "4,820", without the leading zeros. */
export function formatScore(points: number): string {
  return Math.max(0, Math.floor(points)).toLocaleString("en-US");
}

function wholeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function parseRuns(raw: string | null): PracticeRunRecord[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const runs: PracticeRunRecord[] = [];
    for (const row of parsed) {
      if (!row || typeof row !== "object") continue;
      const record = row as Record<string, unknown>;
      const points = Number(record.points);
      const week = Number(record.week);
      const name = typeof record.name === "string" ? record.name : "";
      if (!Number.isSafeInteger(points) || points < 0 || !Number.isSafeInteger(week) || week < 0 || name.length === 0) {
        continue;
      }
      runs.push({
        points,
        week,
        name,
        ...(wholeNumber(record.distanceM) ? { distanceM: record.distanceM } : {}),
        ...(record.kind === "daily" || record.kind === "practice" ? { kind: record.kind } : {}),
        ...(wholeNumber(record.at) ? { at: record.at } : {}),
      });
    }
    return runs;
  } catch {
    return [];
  }
}

/** How many runs each week keeps, and how many weeks are kept. */
export const RUNS_PER_WEEK = 10;
export const WEEKS_KEPT = 4;

/** Add a run. Each week keeps its own best, so a strong old week never pushes out this week's runs. */
export function rememberRun(runs: readonly PracticeRunRecord[], next: PracticeRunRecord): PracticeRunRecord[] {
  const all = [...runs, next].sort((a, b) => b.points - a.points || a.week - b.week);
  const weeks = [...new Set(all.map((run) => run.week))].sort((a, b) => b - a).slice(0, WEEKS_KEPT);
  const kept = new Map(weeks.map((week) => [week, 0]));
  return all.filter((run) => {
    const count = kept.get(run.week);
    if (count === undefined || count >= RUNS_PER_WEEK) return false;
    kept.set(run.week, count + 1);
    return true;
  });
}

/** This week's runs on this device, best first. `latestAt` marks the run that just finished. */
export function weekBoard(runs: readonly PracticeRunRecord[], week: number, latestAt?: number): BoardRow[] {
  return runs
    .filter((run) => run.week === week)
    .sort((a, b) => b.points - a.points)
    .slice(0, RUNS_PER_WEEK)
    .map((run, index) => ({
      place: index + 1,
      name: run.name,
      points: run.points,
      // Older saves only say so in the name.
      kind: run.kind ?? (run.name.startsWith("Daily #") ? "daily" : "practice"),
      ...(run.distanceM === undefined ? {} : { distanceM: run.distanceM }),
      ...(run.at === undefined ? {} : { at: run.at }),
      ...(run.at !== undefined && run.at === latestAt ? { latest: true as const } : {}),
    }));
}

/**
 * The best and the last ghost are real scores from this device. Turn them into
 * the first board when no run list has been saved yet.
 */
export function seedStoredRuns(best: number, ghost: PracticeGhost | null, week: number): PracticeRunRecord[] {
  let runs: PracticeRunRecord[] = [];
  const bestPoints = Number.isSafeInteger(best) && best > 0 ? best : 0;
  if (ghost && Number.isSafeInteger(ghost.points) && ghost.points > 0) {
    const known = MODIFIERS[ghost.modifier];
    const name = known ? known.name : "Practice";
    runs = rememberRun(runs, { points: ghost.points, week, name });
  }
  if (bestPoints > (ghost?.points ?? 0)) {
    runs = rememberRun(runs, { points: bestPoints, week, name: "Practice" });
  }
  return runs;
}

/** Place of `points` among real runs this week. Ties share the higher place. */
export function liveRank(runs: readonly PracticeRunRecord[], week: number, points: number): number {
  const higher = runs.filter((run) => run.week === week && run.points > points).length;
  return higher + 1;
}

export function pointsLive(run: PracticeRun): number {
  return pointsOf(run.sim.state, run.params);
}
