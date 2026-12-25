/**
 * A try at a prize challenge: which course it plays, and what is kept on this
 * device until the score is saved. No wallet or network code in here.
 */
import { MODIFIERS, paramsFromVector, type Params } from "@lofi/sim";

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
  run?: FinishedRun;
}

/** The last moment the contract will take this try. */
export function saveBy(t: Pick<PrizeTry, "startedMs" | "endMs">): number {
  return Math.min(t.startedMs + SAVE_WITHIN_MS, t.endMs);
}

export function rulesOf(t: Pick<PrizeTry, "params">): Params {
  return paramsFromVector(t.params);
}

const isText = (v: unknown): v is string => typeof v === "string" && v !== "";
const isCount = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;

/** A finished try that can still be saved, or null. */
export function parsePending(raw: string | null, now: number): PrizeTry | null {
  if (!raw) return null;
  try {
    const t = JSON.parse(raw) as PrizeTry;
    const texts = [t.challenge, t.title, t.tryId, t.player, t.seed].every(isText);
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
