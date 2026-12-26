/**
 * The weekly ranked board. A saved run shows at once and is then replayed; a
 * false one leaves this board right away and gives the place back to the
 * player's best remaining run.
 */
import { fromHex, objectiveById, objectiveProgress, simulate } from "@lofi/sim";
import { RANKED_LIMITS, type RankedEvent } from "@lofi/sdk";
import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { internalMutation, internalQuery, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { nameOf } from "./model";

const LIST = RANKED_LIMITS.boardSize;
const BATCH = 10;
/** The contract keeps the player's place only while the week runs, and an honest entry cannot be removed. */
const MAX_FAILURES = 5;

const weekRow = (ctx: QueryCtx, week: number) =>
  ctx.db
    .query("weeks")
    .withIndex("by_week", (q) => q.eq("week", week))
    .unique();

const placeOf = (ctx: QueryCtx, week: number, player: string) =>
  ctx.db
    .query("places")
    .withIndex("by_player", (q) => q.eq("week", week).eq("player", player))
    .unique();

/** Puts the player's best run that is not bad on the board, or takes them off it. */
async function place(ctx: MutationCtx, week: number, player: string): Promise<void> {
  let top = await ctx.db
    .query("ranked")
    .withIndex("by_player_score", (q) => q.eq("week", week).eq("player", player).eq("bad", false))
    .order("desc")
    .first();
  const now = await placeOf(ctx, week, player);
  // An equal score keeps the earlier run, as on chain.
  if (top && now && now.ranked !== top._id && now.score === top.score) {
    const held = await ctx.db.get(now.ranked);
    if (held && !held.bad) top = held;
  }
  if (now && now.ranked !== top?._id) {
    // The run that loses the board place no longer needs a replay.
    const old = await ctx.db.get(now.ranked);
    if (old?.unchecked) await ctx.db.patch(old._id, { unchecked: false });
  }
  if (!top) {
    if (now) await ctx.db.delete(now._id);
    return;
  }
  const row = {
    ranked: top._id,
    score: top.score,
    points: top.points,
    objectiveMet: top.objectiveMet,
    savedMs: top._creationTime,
    verdict: top.verdict === "true" ? ("true" as const) : undefined,
  };
  if (now) await ctx.db.patch(now._id, row);
  else await ctx.db.insert("places", { week, player, ...row });
  if (top.verdict === undefined && !top.unchecked) await ctx.db.patch(top._id, { unchecked: true });
}

/** Applies one ranked event. Seeing it twice changes nothing. */
export async function applyRanked(ctx: MutationCtx, e: RankedEvent): Promise<void> {
  if (e.kind === "week") {
    if (!(await weekRow(ctx, e.week))) await ctx.db.insert("weeks", { week: e.week, modifier: e.modifier, objective: e.objective });
    return;
  }
  if (e.kind === "rankedSaved") {
    if (!e.credited) return;
    const seen = await ctx.db
      .query("ranked")
      .withIndex("by_run", (q) => q.eq("run", e.run))
      .unique();
    if (seen) return;
    const { run, week, player, seed, points, ticks, objectiveMet, score, logHex } = e;
    await ctx.db.insert("ranked", {
      run,
      week,
      player,
      seed,
      points,
      ticks,
      objectiveMet,
      score,
      logHex,
      bad: false,
      unchecked: false,
      removeAtMs: 0,
      removeFailures: 0,
      replayTicks: 0,
    });
    await place(ctx, week, player);
  }
}

/** Whether `game::challenge` would leave this run alone, and how many ticks its replay takes. */
export function checkRun(
  run: { seed: string; logHex: string; points: number; ticks: number; objectiveMet: boolean },
  week: { modifier: number; objective: number },
): { isTrue: boolean; replayTicks: number } {
  try {
    const result = simulate(BigInt(run.seed), week.modifier, fromHex(run.logHex));
    const met = objectiveProgress(result, week.objective) >= objectiveById(week.objective).target;
    const isTrue = result.points === run.points && result.ticks === run.ticks && (met || !run.objectiveMet);
    return { isTrue, replayTicks: result.ticks };
  } catch {
    return { isTrue: false, replayTicks: 0 };
  }
}

export const unchecked = internalQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("ranked")
      .withIndex("by_unchecked", (q) => q.eq("unchecked", true))
      .take(BATCH);
    const out: { run: Doc<"ranked">; week: Doc<"weeks"> }[] = [];
    for (const run of rows) {
      const week = await weekRow(ctx, run.week);
      if (week) out.push({ run, week });
    }
    return { claims: out, more: rows.length === BATCH && out.length > 0 };
  },
});

export const mark = internalMutation({
  args: { id: v.id("ranked"), isTrue: v.boolean(), replayTicks: v.number() },
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    if (!row || row.verdict !== undefined) return;
    await ctx.db.patch(args.id, {
      verdict: args.isTrue ? "true" : "false",
      bad: !args.isTrue,
      unchecked: false,
      replayTicks: args.replayTicks,
      removeAtMs: args.isTrue ? 0 : Date.now(),
    });
    await place(ctx, row.week, row.player);
  },
});

/** False runs that may still be on the contract's board this week. */
export const toRemove = internalQuery({
  args: { now: v.number() },
  handler: async (ctx, args) => {
    const rows = await ctx.db
      .query("ranked")
      .withIndex("by_remove", (q) => q.gt("removeAtMs", 0).lte("removeAtMs", args.now))
      .take(BATCH);
    return rows.map((row) => ({ id: row._id, week: row.week, player: row.player, replayTicks: row.replayTicks }));
  },
});

/** Done with a false run on chain, or try again later. */
export const removal = internalMutation({
  args: { id: v.id("ranked"), result: v.union(v.literal("done"), v.literal("failed"), v.literal("wait")) },
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    if (!row || row.removeAtMs === 0) return;
    const failures = row.removeFailures + (args.result === "failed" ? 1 : 0);
    if (args.result === "done" || failures >= MAX_FAILURES) {
      await ctx.db.patch(args.id, { removeAtMs: 0, removeFailures: failures });
      return;
    }
    const minutes = args.result === "wait" ? 60 : 2 ** failures;
    await ctx.db.patch(args.id, { removeFailures: failures, removeAtMs: Date.now() + minutes * 60_000 });
  },
});

/** The board of `week`. The game passes the week, because a query cannot watch the clock. */
export const board = query({
  args: { week: v.number(), player: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const rules = await weekRow(ctx, args.week);
    // A few extra rows, so a tie at the edge is cut in the right order.
    const found = await ctx.db
      .query("places")
      .withIndex("by_score", (q) => q.eq("week", args.week))
      .order("desc")
      .take(LIST + 20);
    const rows = found.sort((a, b) => b.score - a.score || a.savedMs - b.savedMs).slice(0, LIST);
    const mine = args.player ? await placeOf(ctx, args.week, args.player) : null;
    return {
      rules: rules ? { modifier: rules.modifier, objective: rules.objective } : null,
      rows: await Promise.all(
        rows.map(async (row) => ({
          player: row.player,
          name: await nameOf(ctx, row.player),
          score: row.score,
          objectiveMet: row.objectiveMet,
          checked: row.verdict === "true",
        })),
      ),
      mine: mine ? { score: mine.score } : null,
    };
  },
});
