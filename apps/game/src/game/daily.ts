/**
 * The daily climb: one course per UTC day, the same for every player.
 * The seed comes from the day number alone, so no server is needed for two
 * players to run the same course and compare scores.
 */
import { DAY_MS, Rng, weekOf, type RunResult } from "@lofi/sim";
import { atmosphereAt, PHASE_M, type PhaseName } from "./atmosphere.js";
import { weekPracticeSeed, type PracticeGhost } from "./practice.js";

/** v2: scores and ghosts from the older jump rules are not comparable. */
export const DAILY_KEY = "lofi-jump.daily.v2";

/** Daily #1 is Monday 14 December 2026 (UTC). */
export const DAILY_EPOCH_DAY = Math.floor(Date.UTC(2026, 11, 14) / DAY_MS);

/** Mixed into the day so the daily seeds do not line up with other seed streams. */
const DAILY_SALT = 0x6c6f_6669_6461_696cn; // "lofidail"

export function dayOf(ms: number): number {
  return Math.floor(ms / DAY_MS);
}

/** The number players see, as in "Daily #5". */
export function dailyNumber(day: number): number {
  return day - DAILY_EPOCH_DAY + 1;
}

/**
 * The day's seed. It is drawn to match the week's modifier and objective,
 * so the daily climb plays under this week's challenge like every other run.
 */
export function dailySeed(day: number): bigint {
  const rng = new Rng(BigInt.asUintN(64, BigInt(day) * 0x9e37_79b9_7f4a_7c15n) ^ DAILY_SALT);
  return weekPracticeSeed(weekOf(day * DAY_MS), () => rng.nextU64());
}

/** Today's best daily run on this device, and how many tries it took. */
export interface DailyRecord {
  day: number;
  tries: number;
  points: number;
  distanceM: number;
  counters: RunResult["counters"];
  /** The best try, for racing your own daily ghost. */
  ghost: PracticeGhost | null;
}

const COUNTER_NAMES = [
  "spikes",
  "boulders",
  "owls",
  "crevasses",
  "nearMisses",
  "bestNearStreak",
  "snowflakes",
  "golden",
] as const;

function emptyCounters(): RunResult["counters"] {
  return { spikes: 0, boulders: 0, owls: 0, crevasses: 0, nearMisses: 0, bestNearStreak: 0, snowflakes: 0, golden: 0 };
}

function count(value: unknown): number | null {
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
}

/** Read the stored record. A record from another day is of no use today, so it reads as none. */
export function parseDaily(raw: string | null, today: number): DailyRecord | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as Record<string, unknown>;
    if (!data || typeof data !== "object" || count(data.day) !== today) return null;
    const tries = count(data.tries);
    const points = count(data.points);
    const distanceM = count(data.distanceM);
    if (tries === null || tries < 1 || points === null || distanceM === null) return null;
    const counters = emptyCounters();
    const rawCounters = (data.counters ?? {}) as Record<string, unknown>;
    for (const key of COUNTER_NAMES) counters[key] = count(rawCounters[key]) ?? 0;
    const g = data.ghost as Record<string, unknown> | null | undefined;
    const ghost =
      g && typeof g.seed === "string" && typeof g.logHex === "string" && count(g.points) !== null
        ? {
            seed: g.seed,
            modifier: count(g.modifier) ?? 0,
            logHex: g.logHex,
            points: count(g.points)!,
            name: typeof g.name === "string" ? g.name : "You",
            ...(count(g.rules) !== null ? { rules: count(g.rules)! } : {}),
          }
        : null;
    return { day: today, tries, points, distanceM, counters, ghost };
  } catch {
    return null;
  }
}

/** Count one more try and keep the better of the two runs. */
export function recordDaily(
  prev: DailyRecord | null,
  day: number,
  result: RunResult,
  ghost: PracticeGhost,
): { record: DailyRecord; improved: boolean } {
  const base = prev && prev.day === day ? prev : null;
  const tries = (base?.tries ?? 0) + 1;
  const improved = !base || result.points > base.points;
  if (!improved) return { record: { ...base, tries }, improved };
  return {
    record: {
      day,
      tries,
      points: result.points,
      distanceM: result.distanceM,
      counters: { ...result.counters },
      ghost,
    },
    improved,
  };
}

/** One square of the share grid stands for this many metres. Four squares per sky. */
export const SQUARE_M = PHASE_M / 4;
export const MAX_SQUARES = 16;

const SQUARE: Record<PhaseName, string> = {
  day: "🟦",
  dusk: "🟧",
  night: "🟪",
  blizzard: "⬜",
};

/** The climb as squares coloured by sky, then a crash mark where Lofi fell. */
export function climbBar(distanceM: number): string {
  const d = Math.max(0, Math.floor(distanceM));
  const reached = Math.max(1, Math.ceil(d / SQUARE_M));
  const shown = Math.min(reached, MAX_SQUARES);
  let bar = "";
  for (let i = 0; i < shown; i += 1) bar += SQUARE[atmosphereAt(i * SQUARE_M + 1).name];
  return reached > MAX_SQUARES ? `${bar}🏔️` : `${bar}💥`;
}

function grouped(n: number): string {
  return Math.max(0, Math.floor(n))
    .toString()
    .replace(/(\d)(?=(\d{3})+$)/g, "$1,");
}

/**
 * The text players paste, like a Wordle grid: it shows how the climb went
 * without giving the course away.
 */
export function shareGrid(record: DailyRecord): string {
  const c = record.counters;
  const snowballs = c.spikes + c.boulders + c.crevasses;
  const tries = record.tries === 1 ? "1 try" : `${record.tries} tries`;
  const stats = [`❄️${c.snowflakes}`, `🦉${c.owls}`, `⛄${snowballs}`, `⚡${c.nearMisses}`].join(" ");
  return [
    `Lofi's Climb · Daily #${dailyNumber(record.day)}`,
    `${grouped(record.points)} pts · ${grouped(record.distanceM)} m · ${tries}`,
    climbBar(record.distanceM),
    stats,
  ].join("\n");
}
