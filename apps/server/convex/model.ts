/** Shared database helpers. */
import type { PrizeEvent } from "@lofi/sdk";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";

export function challengeByObject(ctx: QueryCtx, objectId: string) {
  return ctx.db
    .query("challenges")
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

export function playerRow(ctx: QueryCtx, challenge: string, player: string) {
  return ctx.db
    .query("players")
    .withIndex("by_challenge_player", (q) => q.eq("challenge", challenge).eq("player", player))
    .unique();
}

/** The input log of a player's best claim. */
export function logRow(ctx: QueryCtx, player: Id<"players">) {
  return ctx.db
    .query("logs")
    .withIndex("by_player", (q) => q.eq("player", player))
    .unique();
}

/** Players still in the running, best first; a tie keeps the earlier save ahead, as on chain. */
export async function board(ctx: QueryCtx, challenge: string, limit: number): Promise<Doc<"players">[]> {
  // Barred players have -1 points, so any number of them cannot crowd this out.
  // A few extra rows, so a tie at the edge is cut in the right order.
  const rows = await ctx.db
    .query("players")
    .withIndex("by_challenge_points", (q) => q.eq("challenge", challenge).gte("points", 0))
    .order("desc")
    .take(limit + 50);
  return rows
    .filter((row) => !row.barred && row.best)
    .sort((a, b) => b.points - a.points || a.best!.savedMs - b.best!.savedMs)
    .slice(0, limit);
}

async function ensurePlayer(ctx: MutationCtx, challenge: string, player: string): Promise<Doc<"players">> {
  const found = await playerRow(ctx, challenge, player);
  if (found) return found;
  const id = await ctx.db.insert("players", { challenge, player, triesUsed: 0, barred: false, points: -1, unchecked: false });
  return (await ctx.db.get(id))!;
}

/**
 * Applies one chain event. Seeing an event twice, or a player's newest event
 * before the regular read gets to it, changes nothing.
 */
export async function applyEvent(ctx: MutationCtx, e: PrizeEvent): Promise<void> {
  const challenge = await challengeByObject(ctx, e.challenge);
  if (e.kind === "created") {
    if (challenge) return;
    await ctx.db.insert("challenges", {
      objectId: e.challenge,
      creator: e.creator,
      title: e.title,
      prizeMist: e.prizeMist,
      split: e.split,
      modifier: e.modifier,
      params: e.params,
      tries: e.tries,
      endMs: e.endMs,
      checkUntilMs: e.checkUntilMs,
      state: "open",
    });
    return;
  }
  // The regular read brings the creation and then this event, in order.
  if (!challenge) return;
  switch (e.kind) {
    case "started": {
      const row = await ensurePlayer(ctx, e.challenge, e.player);
      if (e.number > row.triesUsed) await ctx.db.patch(row._id, { triesUsed: e.number });
      return;
    }
    case "submitted": {
      const row = await ensurePlayer(ctx, e.challenge, e.player);
      if (row.barred || e.points <= row.points) return;
      await ctx.db.patch(row._id, {
        points: e.points,
        best: { points: e.points, ticks: e.ticks, seed: e.seed, savedMs: e.savedMs },
        verdict: undefined,
        unchecked: true,
      });
      const log = await logRow(ctx, row._id);
      if (log) await ctx.db.patch(log._id, { logHex: e.logHex });
      else await ctx.db.insert("logs", { player: row._id, logHex: e.logHex });
      return;
    }
    case "removed": {
      const row = await ensurePlayer(ctx, e.challenge, e.player);
      if (!row.barred) await ctx.db.patch(row._id, { barred: true, points: -1, unchecked: false, verdict: "false" });
      if (e.checkUntilMs > challenge.checkUntilMs) await ctx.db.patch(challenge._id, { checkUntilMs: e.checkUntilMs });
      return;
    }
    case "settled":
      await ctx.db.patch(challenge._id, {
        state: "paid",
        paid: e.players.map((player, i) => ({ player, mist: e.amounts[i] ?? "0" })),
        returnedMist: e.returned,
      });
      return;
    case "cancelled":
      await ctx.db.patch(challenge._id, { state: "cancelled" });
      return;
    case "relisted":
      return;
  }
}
