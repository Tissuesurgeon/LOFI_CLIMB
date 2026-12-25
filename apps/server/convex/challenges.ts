import { v } from "convex/values";
import { query, internalMutation, type QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { deployment, hasContract, nodeUrl } from "./chain";
import { board, challengeByObject, playerRow } from "./model";

const LIST = 50;

async function nameOf(ctx: QueryCtx, address: string): Promise<string | null> {
  const user = await ctx.db
    .query("users")
    .withIndex("by_address", (q) => q.eq("address", address))
    .unique();
  return user?.name ?? null;
}

async function summary(ctx: QueryCtx, c: Doc<"challenges">) {
  return {
    id: c.objectId,
    creator: c.creator,
    creatorName: await nameOf(ctx, c.creator),
    title: c.title,
    prizeMist: c.prizeMist,
    split: c.split,
    modifier: c.modifier,
    tries: c.tries,
    endMs: c.endMs,
    checkUntilMs: c.checkUntilMs,
    state: c.state,
  };
}

/** Which contract to play on, or null before one is published. The game asks, so the ids live in one place. */
export const config = query({
  args: {},
  handler: async () => {
    if (!hasContract()) return null;
    const { packageId, gameId } = deployment();
    return { packageId, gameId, url: nodeUrl() };
  },
});

export const list = query({
  args: { tab: v.union(v.literal("open"), v.literal("paid")) },
  handler: async (ctx, args) => {
    const rows = await ctx.db
      .query("challenges")
      .withIndex("by_state_end", (q) => q.eq("state", args.tab))
      // Open ones: ending soonest first. Paid ones: newest first.
      .order(args.tab === "open" ? "asc" : "desc")
      .filter((q) => q.neq(q.field("hidden"), true))
      .take(LIST);
    return Promise.all(rows.map((row) => summary(ctx, row)));
  },
});

export const get = query({
  args: { id: v.string(), player: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const c = await challengeByObject(ctx, args.id);
    if (!c) return null;
    const rows = await board(ctx, c.objectId, LIST);
    const mine = args.player ? await playerRow(ctx, c.objectId, args.player) : null;
    return {
      ...(await summary(ctx, c)),
      title: c.hidden ? "" : c.title,
      params: c.params,
      paid: c.paid ?? null,
      returnedMist: c.returnedMist ?? null,
      rows: await Promise.all(
        rows.map(async (row) => ({
          player: row.player,
          name: await nameOf(ctx, row.player),
          points: row.points,
          savedMs: row.best!.savedMs,
          verdict: row.verdict ?? null,
        })),
      ),
      mine: mine ? { triesUsed: mine.triesUsed, barred: mine.barred } : null,
    };
  },
});

/** For the project owner: `npx convex run challenges:hide '{"id":"0x…","hidden":true}'`. */
export const hide = internalMutation({
  args: { id: v.string(), hidden: v.boolean() },
  handler: async (ctx, args) => {
    const c = await challengeByObject(ctx, args.id);
    if (!c) throw new Error("no such challenge");
    await ctx.db.patch(c._id, { hidden: args.hidden });
  },
});
