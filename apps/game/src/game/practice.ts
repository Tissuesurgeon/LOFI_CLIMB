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
import { diffEvents, probeOf, type RunEvent } from "./runEvents.js";

export const PRACTICE_BEST_KEY = "lofi-jump.practiceBest";
export const PRACTICE_GHOST_KEY = "lofi-jump.practiceGhost";
export const RUNS_KEY = "lofi-jump.practiceRuns";

export interface PracticeGhost {
  seed: string;
  modifier: number;
  logHex: string;
  points: number;
  name: string;
}

export interface BoardRow {
  name: string;
  points: number;
  you?: boolean;
}

/** One finished practice run stored on this device. */
export interface PracticeRunRecord {
  points: number;
  week: number;
  name: string;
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
  week: number;
  modifierId: number;
  modifierName: string;
  objectiveLabel: string;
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
 * Practice feel. The canonical table starts at 22 units/tick so a full jump
 * can clear the wide obstacles in the rules. On screen that is already a
 * sprint. Practice starts at a jog (9 units/tick, 5.4 m/s) and gains 1
 * unit/tick every 20 m, up to 22. A 100 m climb is already up to 14; the
 * cap arrives around 260 m. The big snowballs wait until that faster pace,
 * so the slow opening only asks you to clear the small ones.
 * This does not change `@lofi/sim`.
 */
export function practiceParams(modifier: number): Params {
  const tuned = applyModifier(DEFAULT_PARAMS, modifier);
  const speedWeek = modifier === 4;
  const snowballWeek = modifier === 3;
  // Practice shows only rolling snowballs and owls. The sim still uses the
  // spike / boulder slots; spikes are the small snowballs, boulders the large
  // ones. Crevasses stay off. Owls arrive after the player has learned to jump.
  return {
    ...tuned,
    startX: 1_600,
    v0: speedWeek ? 13 : 9,
    vMax: speedWeek ? 26 : 22,
    speedStep: 2_000,
    gapTicks: 72,
    // Floatier jump (practice only): a full hold hangs ~0.67 s and peaks near
    // 360 units, a tap peaks near 210. Letting go early restores normal
    // gravity, which cuts the rise short.
    jumpV: 28,
    gravity: 2,
    gravityHold: 1,
    holdMax: 14,
    gravityFast: 8,
    // Snowball sizes are drawn 1:1 with their hitbox: small = 80 (spike slot),
    // medium 100-115 and large 130+ (boulder slot).
    spikeHMin: 80,
    spikeHMax: 80,
    spikeWMin: 80,
    spikeWMax: 80,
    boulderFromM: 100,
    boulderSMin: 100,
    boulderSMax: 145,
    boulderStep: 15,
    owlFromM: 140,
    owlHighFromM: 280,
    owlW: 90,
    crevasseFromM: 100_000,
    crevasseWMin: 80,
    crevasseWMax: 80,
    weightSpikes: snowballWeek ? 3 : 5,
    weightBoulder: snowballWeek ? 6 : 4,
    weightOwlLow: 1,
    weightOwlMid: 3,
    weightOwlHigh: 2,
    weightCrevasse: 0,
    pointsSpikes: 10,
    pointsBoulder: 20,
    pointsOwl: 15,
  };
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
  const { objective } = weekFromSeed(run.seed);
  const obj = OBJECTIVES[objective]!;
  let progress = objectiveProgress(result, objective);
  let label = objectiveText(obj.stat, obj.target);
  if (obj.stat === "crevasses") {
    // Crevasses are not used in practice; the weekly objective counts snowballs.
    progress = result.counters.spikes + result.counters.boulders + result.counters.crevasses;
    label = `${obj.target} snowballs cleared`;
  }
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
    week: run.week,
    modifierId: run.modifier,
    modifierName: displayModifierName(run.modifier, MODIFIERS[run.modifier]!.name),
    objectiveLabel: label,
    objectiveProgress: progress,
    objectiveTarget: obj.target,
  };
}

function displayModifierName(id: number, name: string): string {
  if (id === 3) return "Snowball Week";
  return name;
}

function objectiveText(stat: string, target: number): string {
  if (stat === "owls") return `${target} owls dodged`;
  if (stat === "crevasses") return `${target} snowballs cleared`;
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
      runs.push({ points, week, name });
    }
    return runs;
  } catch {
    return [];
  }
}

/** Keep the highest practice runs. Older mock boards are not accepted here. */
export function rememberRun(runs: readonly PracticeRunRecord[], next: PracticeRunRecord): PracticeRunRecord[] {
  return [...runs, next].sort((a, b) => b.points - a.points || a.week - b.week).slice(0, 20);
}

/** This week's real runs, best first. The top score is yours. */
export function weekBoard(runs: readonly PracticeRunRecord[], week: number): BoardRow[] {
  return runs
    .filter((run) => run.week === week)
    .sort((a, b) => b.points - a.points)
    .slice(0, 8)
    .map((run, index) => ({
      name: run.name,
      points: run.points,
      ...(index === 0 ? { you: true as const } : {}),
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
    const name = known ? displayModifierName(ghost.modifier, known.name) : "Practice";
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
