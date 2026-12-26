/**
 * A run started on chain (a try at a prize challenge, or a weekly ranked run): which course it plays, and what is kept on this
 * device until the score is saved. No wallet or network code in here.
 */
import {
  applyModifier,
  DEFAULT_PARAMS,
  fromHex,
  MODIFIERS,
  objectiveById,
  objectiveProgress,
  OBJECTIVES,
  paramsFromVector,
  paramsToVector,
  simulate,
  weekStartMs,
  type Params,
} from "@lofi/sim";

export const PRIZE_TRY_KEY = "lofi-jump.prizeTry.v1";
/** The contract refuses a save later than this after the start (`MAX_TRY_MS` in prize.move). */
export const SAVE_WITHIN_MS = 10 * 60_000;

export interface FinishedRun {
  points: number;
  ticks: number;
  distanceM: number;
  nearMisses: number;
  snowflakes: number;
  obstacles: number;
  logHex: string;
}

export interface PrizeTry {
  challenge: string;
  title: string;
  tryId: string;
  player: string;
  seed: string;
  modifier: number;
  /** The challenge's own frozen rules, in `PARAM_KEYS` order. */
  params: number[];
  startedMs: number;
  /** When the challenge ends. */
  endMs: number;
  /** First place when the try started, or null on an empty board. */
  toBeat: number | null;
  /** Set for a weekly ranked run. `challenge` is then empty, and `endMs` is the end of its week. */
  ranked?: { week: number; /** Null if it could not be read: the run then claims no bonus. */ objective: number | null };
  run?: FinishedRun;
}

/** The last moment the contract will take this try. */
export function saveBy(t: Pick<PrizeTry, "startedMs" | "endMs" | "ranked">): number {
  // A ranked run has no 10 minute limit. After its week it would not count.
  if (t.ranked) return t.endMs;
  return Math.min(t.startedMs + SAVE_WITHIN_MS, t.endMs);
}

export function rulesOf(t: Pick<PrizeTry, "params">): Params {
  return paramsFromVector(t.params);
}

/** The try for a ranked run the contract has just started. */
export function rankedTry(
  started: { run: string; player: string; week: number; seed: string; modifier: number },
  objective: number | null,
  title: string,
  toBeat: number | null,
  now: number,
): PrizeTry {
  return {
    challenge: "",
    title,
    tryId: started.run,
    player: started.player,
    seed: started.seed,
    modifier: started.modifier,
    params: paramsToVector(applyModifier(DEFAULT_PARAMS, started.modifier)).map(Number),
    startedMs: now,
    endMs: weekStartMs(started.week + 1),
    toBeat,
    ranked: { week: started.week, objective },
  };
}

/** Whether a finished ranked run met its week's objective, worked out the way the contract would. */
export function metObjective(t: PrizeTry): boolean {
  const objective = t.ranked?.objective ?? null;
  if (objective === null || !t.run) return false;
  const result = simulate(BigInt(t.seed), t.modifier, fromHex(t.run.logHex), { params: rulesOf(t) });
  return objectiveProgress(result, objective) >= objectiveById(objective).target;
}

const isText = (v: unknown): v is string => typeof v === "string" && v !== "";
const isCount = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;

/** A finished try that can still be saved, or null. */
export function parsePending(raw: string | null, now: number): PrizeTry | null {
  if (!raw) return null;
  try {
    const t = JSON.parse(raw) as PrizeTry;
    const r = t.ranked;
    if (r !== undefined && (!r || !isCount(r.week) || (r.objective !== null && OBJECTIVES[r.objective] === undefined))) return null;
    const texts = [...(r ? [] : [t.challenge]), t.title, t.tryId, t.player, t.seed].every(isText);
    const counts = [t.modifier, t.startedMs, t.endMs].every(isCount) && MODIFIERS[t.modifier] !== undefined;
    const run = t.run;
    if (!texts || !counts || !run || !/^\d{1,20}$/.test(t.seed) || !Array.isArray(t.params)) return null;
    if (![run.points, run.ticks, run.distanceM, run.nearMisses, run.snowflakes, run.obstacles].every(isCount)) return null;
    if (typeof run.logHex !== "string" || !/^([0-9a-f]{2})*$/.test(run.logHex)) return null;
    return now < saveBy(t) ? t : null;
  } catch {
    return null;
  }
}

export type Phase = "open" | "checking" | "paid" | "cancelled";

export function phaseOf(c: { state: "open" | "paid" | "cancelled"; endMs: number }, now: number): Phase {
  if (c.state !== "open") return c.state;
  return now < c.endMs ? "open" : "checking";
}

export type SendProblem = "rejected" | "funds" | "over" | "tries" | "barred" | "late" | "own" | "failed";

/** Turns a wallet or contract error into something the screen can explain. */
export function sendProblem(error: unknown): SendProblem {
  const text = error instanceof Error ? error.message : String(error);
  if (/reject|denied|cancell?ed by|closed/i.test(text)) return "rejected";
  if (/insufficient|no valid gas|gas (coin|balance|budget)|not enough|balance/i.test(text)) return "funds";
  if (/ENotOpen|challenge is over/i.test(text)) return "over";
  if (/ENoTriesLeft|no tries left/i.test(text)) return "tries";
  if (/EBarred|false score/i.test(text)) return "barred";
  if (/ETooLate|within 10 minutes/i.test(text)) return "late";
  if (/EOwnChallenge|creator cannot/i.test(text)) return "own";
  return "failed";
}
