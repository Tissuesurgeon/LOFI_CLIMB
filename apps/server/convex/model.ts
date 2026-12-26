/** Shared database helpers. */
import type { ChainEvent } from "@lofi/sdk";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";

export function roundByObject(ctx: QueryCtx, objectId: string) {
  return ctx.db
    .query("rounds")
    .withIndex("by_object", (q) => q.eq("objectId", objectId))
    .unique();
}

/** The name a player picked, or null. */
export async function nameOf(ctx: QueryCtx, address: string): Promise<string | null> {
  const user = await ctx.db
    .query("users")
    .withIndex("by_address", (q) => q.eq("address", address))
    .unique();
  return user?.name ?? null;
}

export function entryRow(ctx: QueryCtx, round: string, player: string) {
  return ctx.db
    .query("entries")
    .withIndex("by_round_player", (q) => q.eq("round", round).eq("player", player))
    .unique();
}

/** The input log of a player's best claim. */
export function logRow(ctx: QueryCtx, entry: Id<"entries">) {
  return ctx.db
    .query("logs")
    .withIndex("by_entry", (q) => q.eq("entry", entry))
    .unique();
}

/** Players still in the running, best first; a tie keeps the earlier save ahead, as on chain. */
export async function board(ctx: QueryCtx, round: string, limit: number): Promise<Doc<"entries">[]> {
  // Barred players have -1 points, so any number of them cannot crowd this out.
  // A few extra rows, so a tie at the edge is cut in the right order.
  const rows = await ctx.db
    .query("entries")
    .withIndex("by_round_points", (q) => q.eq("round", round).gte("points", 0))
    .order("desc")
    .take(limit + 50);
  return rows
    .filter((row) => !row.barred && row.best)
    .sort((a, b) => b.points - a.points || a.best!.savedMs - b.best!.savedMs)
    .slice(0, limit);
}

/** Players of a refunded round who have not been sent their fee yet. */
export function owed(ctx: QueryCtx, round: string, limit: number) {
  return ctx.db
    .query("entries")
    .withIndex("by_round_refunded", (q) => q.eq("round", round).eq("refunded", false))
    .take(limit);
}

async function ensureEntry(ctx: MutationCtx, round: string, player: string): Promise<Doc<"entries">> {
  const found = await entryRow(ctx, round, player);
  if (found) return found;
  const id = await ctx.db.insert("entries", {
    round,
    player,
    runsUsed: 0,
    barred: false,
    refunded: false,
    points: -1,
    unchecked: false,
  });
  return (await ctx.db.get(id))!;
}

/**
 * Applies one chain event. Seeing an event twice, or a player's newest event
 * before the regular read gets to it, changes nothing.
 */
export async function applyEvent(ctx: MutationCtx, e: ChainEvent): Promise<void> {
  const round = await roundByObject(ctx, e.round);
  if (e.kind === "opened") {
    if (round) return;
    const { kind: _, type, round: objectId, ...rest } = e;
    await ctx.db.insert("rounds", { objectId, kind: type, players: 0, state: "open", ...rest });
    return;
  }
  // The regular read brings the opening and then this event, in order.
  if (!round) return;
  switch (e.kind) {
    case "joined":
      await ensureEntry(ctx, e.round, e.player);
      if (e.players > round.players) await ctx.db.patch(round._id, { players: e.players });
      return;
    case "started": {
      const row = await ensureEntry(ctx, e.round, e.player);
      if (e.number > row.runsUsed) await ctx.db.patch(row._id, { runsUsed: e.number });
      return;
    }
    case "saved": {
      const row = await ensureEntry(ctx, e.round, e.player);
      if (row.barred || e.points <= row.points) return;
      await ctx.db.patch(row._id, {
        points: e.points,
        best: { points: e.points, ticks: e.ticks, seed: e.seed, savedMs: e.savedMs },
        verdict: undefined,
        unchecked: true,
      });
      const log = await logRow(ctx, row._id);
      if (log) await ctx.db.patch(log._id, { logHex: e.logHex });
      else await ctx.db.insert("logs", { entry: row._id, logHex: e.logHex });
      return;
    }
    case "removed": {
      const row = await ensureEntry(ctx, e.round, e.player);
      if (!row.barred) await ctx.db.patch(row._id, { barred: true, points: -1, unchecked: false, verdict: "false" });
      if (e.checkUntilMs > round.checkUntilMs) await ctx.db.patch(round._id, { checkUntilMs: e.checkUntilMs });
      return;
    }
    case "settled":
      if (round.state !== "open") return;
      await ctx.db.patch(round._id, {
        state: e.refunding ? "refunding" : "paid",
        paid: e.players.map((player, i) => ({ player, mist: e.amounts[i] ?? "0" })),
        treasuryMist: e.treasury,
      });
      return;
    case "refunded": {
      const row = await ensureEntry(ctx, e.round, e.player);
      if (!row.refunded) await ctx.db.patch(row._id, { refunded: true });
      if (round.state === "refunding" && (await owed(ctx, e.round, 1)).length === 0) {
        await ctx.db.patch(round._id, { state: "refunded" });
      }
      return;
    }
    case "relisted":
      return;
  }
}
