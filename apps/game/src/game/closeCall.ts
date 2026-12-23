/**
 * The run-over line that says how close the run came to something: your
 * best, today's daily best, this week's challenge or the next sky. Of the
 * goals in reach it picks the nearest, counted as a share of the goal, so
 * "8 m short of dusk" beats "300 pts short of your best".
 */
import { PHASE_M, PHASES, type PhaseName } from "./atmosphere.js";

export type CloseKind = "best" | "daily" | "challenge" | "sky";

export interface CloseCall {
  kind: CloseKind;
  text: string;
  /** Gap as a share of the goal, 0 = level with it. */
  ratio: number;
}

export interface CloseInput {
  points: number;
  distanceM: number;
  /** All-time best before this run counted. */
  best: number;
  newBest: boolean;
  /** Today's daily best and whether this run set it, after a daily climb. */
  daily?: { best: number; improved: boolean } | null;
  objective?: { stat: string; progress: number; target: number } | null;
}

/** A goal further off than this share of itself is not "close". */
export const CLOSE_MAX_RATIO = 0.35;
/** Within this share, the line opens with "So close!". */
export const SO_CLOSE_RATIO = 0.08;

const SKY_NAME: Record<PhaseName, string> = {
  day: "sunrise",
  dusk: "dusk",
  night: "nightfall",
  blizzard: "the blizzard",
};

function n(value: number): string {
  return Math.max(0, Math.round(value)).toLocaleString("en-US");
}

function plural(count: number, one: string, many: string): string {
  return count === 1 ? one : many;
}

/** "2 more owls", "1 more snowflake", "84 more m" ... for what is left of the challenge. */
function challengeGap(stat: string, gap: number): string {
  switch (stat) {
    case "owls":
      return `${n(gap)} ${plural(gap, "owl", "owls")}`;
    case "boulders":
      return `${n(gap)} big ${plural(gap, "snowball", "snowballs")}`;
    case "snowflakes":
      return `${n(gap)} ${plural(gap, "snowflake", "snowflakes")}`;
    case "points":
      return `${n(gap)} pts`;
    case "distanceM":
      return `${n(gap)} m`;
    case "bestNearStreak":
      return `${n(gap)} more ${plural(gap, "near miss", "near misses")} in a row`;
    default:
      return `${n(gap)}`;
  }
}

export function closeCalls(input: CloseInput): CloseCall[] {
  const out: CloseCall[] = [];
  if (!input.newBest && input.best > 0 && input.points <= input.best) {
    const gap = input.best - input.points;
    out.push({
      kind: "best",
      ratio: gap / input.best,
      text: gap === 0 ? "Level with your best" : `${n(gap)} pts short of your best`,
    });
  }
  const d = input.daily;
  if (d && !d.improved && d.best > 0 && input.points <= d.best) {
    const gap = d.best - input.points;
    out.push({
      kind: "daily",
      ratio: gap / d.best,
      text: gap === 0 ? "Level with today's best" : `${n(gap)} pts short of today's best`,
    });
  }
  const o = input.objective;
  if (o && o.target > 0 && o.progress < o.target) {
    const gap = o.target - o.progress;
    out.push({
      kind: "challenge",
      ratio: gap / o.target,
      text: `${challengeGap(o.stat, gap)} from this week's challenge`,
    });
  }
  const dist = Math.max(0, Math.floor(input.distanceM));
  const nextIndex = Math.floor(dist / PHASE_M) + 1;
  const toSky = nextIndex * PHASE_M - dist;
  const sky = PHASES[nextIndex % PHASES.length]!.name;
  out.push({ kind: "sky", ratio: toSky / PHASE_M, text: `${n(toSky)} m short of ${SKY_NAME[sky]}` });
  return out;
}

/** The one line to show, or null when nothing was within reach. Ties go to the earlier kind. */
export function closestCall(input: CloseInput): CloseCall | null {
  let pick: CloseCall | null = null;
  for (const call of closeCalls(input)) {
    if (call.ratio > CLOSE_MAX_RATIO) continue;
    if (!pick || call.ratio < pick.ratio) pick = call;
  }
  if (!pick) return null;
  return pick.ratio <= SO_CLOSE_RATIO ? { ...pick, text: `So close! ${pick.text}` } : pick;
}
