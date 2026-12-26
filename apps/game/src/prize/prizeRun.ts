/**
 * A run of a paid round, started on chain: which course it plays, and what is
 * kept on this device until the score is saved. No wallet or network code in here.
 */
import { MODIFIERS, paramsFromVector, type Params } from "@lofi/sim";

/** Not `v1`: that one held runs of an older contract. */
export const PRIZE_RUN_KEY = "lofi-jump.contestRun.v1";
/** The contract refuses a save later than this after the start (`MAX_RUN_MS` in contest.move). */
export const SAVE_WITHIN_MS = 10 * 60_000;
/** No new run with less than this left: a run and two approvals would not fit. */
export const LAST_START_MS = 3 * 60_000;

export interface FinishedRun {
  points: number;
  ticks: number;
  distanceM: number;
  nearMisses: number;
  snowflakes: number;
  obstacles: number;
  logHex: string;
}

export interface PrizeRun {
  round: string;
  title: string;
  attemptId: string;
  player: string;
  seed: string;
  modifier: number;
  /** The round's own frozen rules, in `PARAM_KEYS` order. */
  params: number[];
  startedMs: number;
  /** When the round ends. */
  endMs: number;
  /** First place when the run started, or null on an empty board. */
  toBeat: number | null;
  run?: FinishedRun;
}

/** The last moment the contract will take this run. */
export function saveBy(r: Pick<PrizeRun, "startedMs" | "endMs">): number {
  return Math.min(r.startedMs + SAVE_WITHIN_MS, r.endMs);
}

export function rulesOf(r: Pick<PrizeRun, "params">): Params {
  return paramsFromVector(r.params);
}

const isText = (v: unknown): v is string => typeof v === "string" && v !== "";
const isCount = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;

/** A finished run that can still be saved, or null. */
export function parsePending(raw: string | null, now: number): PrizeRun | null {
  if (!raw) return null;
  try {
    const r = JSON.parse(raw) as PrizeRun;
    const texts = [r.round, r.title, r.attemptId, r.player, r.seed].every(isText);
    const counts = [r.modifier, r.startedMs, r.endMs].every(isCount) && MODIFIERS[r.modifier] !== undefined;
    const run = r.run;
    if (!texts || !counts || !run || !/^\d{1,20}$/.test(r.seed) || !Array.isArray(r.params)) return null;
    if (![run.points, run.ticks, run.distanceM, run.nearMisses, run.snowflakes, run.obstacles].every(isCount)) return null;
    if (typeof run.logHex !== "string" || !/^([0-9a-f]{2})*$/.test(run.logHex)) return null;
    return now < saveBy(r) ? r : null;
  } catch {
    return null;
  }
}

export type RoundState = "open" | "paid" | "refunding" | "refunded";
export type Phase = "open" | "checking" | "paid" | "refunded";

export function phaseOf(r: { state: RoundState; endMs: number }, now: number): Phase {
  if (r.state === "paid") return "paid";
  if (r.state !== "open") return "refunded";
  return now < r.endMs ? "open" : "checking";
}

/** What the player can do in an open round. */
export type Entry = "join" | "play" | "join-closed" | "barred" | "no-runs" | "ends-soon";

export function entryOf(
  r: { runs: number; joinUntilMs: number; endMs: number; mine: { runsUsed: number; barred: boolean } | null },
  now: number,
): Entry {
  if (!r.mine) return now < r.joinUntilMs ? "join" : "join-closed";
  if (r.mine.barred) return "barred";
  if (r.mine.runsUsed >= r.runs) return "no-runs";
  return r.endMs - now < LAST_START_MS ? "ends-soon" : "play";
}

export type SendProblem = "rejected" | "funds" | "over" | "closed" | "joined" | "runs" | "barred" | "late" | "paused" | "failed";

/** Turns a wallet or contract error into something the screen can explain. */
export function sendProblem(error: unknown): SendProblem {
  const text = error instanceof Error ? error.message : String(error);
  // The contract's own reasons first: some of them contain words a wallet uses too.
  if (/EJoinClosed|Entry to this round has closed/i.test(text)) return "closed";
  if (/EAlreadyJoined|in the round already/i.test(text)) return "joined";
  if (/ENotOpen|round is over/i.test(text)) return "over";
  if (/ENoRunsLeft|no runs left/i.test(text)) return "runs";
  if (/EBarred|false score/i.test(text)) return "barred";
  if (/ETooLate|within 10 minutes/i.test(text)) return "late";
  if (/EPaused|are paused/i.test(text)) return "paused";
  if (/reject|denied|cancell?ed by|closed/i.test(text)) return "rejected";
  if (/insufficient|no valid gas|gas (coin|balance|budget)|not enough|balance/i.test(text)) return "funds";
  return "failed";
}
