import { CONTEST_LIMITS } from "@lofi/sdk";
import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { query, type QueryCtx } from "./_generated/server";
import { deployment, hasContract, nodeUrl } from "./chain";
import { board, entryRow, nameOf, roundByObject } from "./model";
import { followsDollar } from "./price";

const PAST = 10;
const kind = v.union(v.literal("daily"), v.literal("weekly"));

/** Which contract to play on, or null before one is published. The game asks, so the ids live in one place. */
export const config = query({
  args: {},
  handler: async () => {
    if (!hasContract()) return null;
    const { packageId, originalId, gameId, arenaId } = deployment();
    return { packageId, originalId, gameId, arenaId, url: nodeUrl(), testPrice: !followsDollar() };
  },
});

async function summary(ctx: QueryCtx, r: Doc<"rounds">, player: string | undefined) {
  const mine = player ? await entryRow(ctx, r.objectId, player) : null;
  return {
    id: r.objectId,
    kind: r.kind,
    index: r.index,
    feeMist: r.feeMist,
    modifier: r.modifier,
    runs: r.runs,
    joinUntilMs: r.joinUntilMs,
    endMs: r.endMs,
    checkUntilMs: r.checkUntilMs,
    players: r.players,
    state: r.state,
    mine: mine ? { runsUsed: mine.runsUsed, barred: mine.barred, refunded: mine.refunded, points: Math.max(0, mine.points) } : null,
  };
}

async function detail(ctx: QueryCtx, r: Doc<"rounds">, player: string | undefined) {
  const rows = await board(ctx, r.objectId, CONTEST_LIMITS.boardSize);
  return {
    ...(await summary(ctx, r, player)),
    params: r.params,
    paid: r.paid ?? null,
    treasuryMist: r.treasuryMist ?? null,
    rows: await Promise.all(
      rows.map(async (row) => ({
        player: row.player,
        name: await nameOf(ctx, row.player),
        points: row.points,
        verdict: row.verdict ?? null,
      })),
    ),
  };
}

const newest = (ctx: QueryCtx, of: Doc<"rounds">["kind"]) =>
  ctx.db
    .query("rounds")
    .withIndex("by_kind_index", (q) => q.eq("kind", of))
    .order("desc");

/** The newest round of each kind, or null before its first. */
export const now = query({
  args: { player: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const [daily, weekly] = await Promise.all([newest(ctx, "daily").first(), newest(ctx, "weekly").first()]);
    return {
      daily: daily ? await summary(ctx, daily, args.player) : null,
      weekly: weekly ? await summary(ctx, weekly, args.player) : null,
    };
  },
});

/** One round with its board. */
export const get = query({
  args: { id: v.string(), player: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const r = await roundByObject(ctx, args.id);
    return r ? detail(ctx, r, args.player) : null;
  },
});

/** The newest round of a kind with its board, for the leaderboard. */
export const latest = query({
  args: { kind, player: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const r = await newest(ctx, args.kind).first();
    return r ? detail(ctx, r, args.player) : null;
  },
});

/** Earlier rounds that someone joined, newest first. */
export const past = query({
  args: { kind, player: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const rows = await newest(ctx, args.kind).take(1 + 3 * PAST);
    const played = rows.slice(1).filter((r) => r.players > 0);
    return Promise.all(played.slice(0, PAST).map((r) => summary(ctx, r, args.player)));
  },
});
