import type { ChainEvent, PrizeEvent, RankedEvent } from "@lofi/sdk";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { action, internalAction, internalMutation, type ActionCtx } from "./_generated/server";
import { hasContract, readEvents, readTransaction } from "./chain";
import { limits } from "./limits";
import { applyEvent } from "./model";
import { applyRanked } from "./ranked";

/** Each contract part has its own saved place, because a cursor fits only the query that made it. */
const JOBS = { prize: "events", game: "ranked events" } as const;
const PAGES_PER_RUN = 20;
const DIGEST = /^[1-9A-HJ-NP-Za-km-z]{40,46}$/;

/** `events` come from `chain.ts`, which has already checked their shape. */
export const apply = internalMutation({
  args: { events: v.array(v.any()) },
  handler: async (ctx, args) => {
    for (const event of args.events as ChainEvent[]) {
      if (event.kind === "week" || event.kind.startsWith("ranked")) await applyRanked(ctx, event as RankedEvent);
      else await applyEvent(ctx, event as PrizeEvent);
    }
    if (args.events.length > 0) await ctx.scheduler.runAfter(0, internal.checker.run, {});
  },
});

/** Reads new events of one contract part from where the last run stopped. */
async function read(ctx: ActionCtx, module: keyof typeof JOBS): Promise<void> {
  if (!hasContract()) return;
  const name = JOBS[module];
  const held = await ctx.runMutation(internal.jobs.take, { name, ms: 120_000 });
  if (!held) return;
  let note: string | undefined;
  try {
    let cursor = held.cursor;
    for (let i = 0; i < PAGES_PER_RUN; i += 1) {
      const page = await readEvents(cursor, module);
      if (page.events.length > 0) await ctx.runMutation(internal.indexer.apply, { events: page.events });
      // Saved after the events: stopping in between only means reading them again.
      if (page.cursor && page.cursor !== cursor) {
        cursor = page.cursor;
        await ctx.runMutation(internal.jobs.saveCursor, { name, cursor });
      }
      if (!page.more) break;
    }
  } catch (error) {
    note = error instanceof Error ? error.message : "could not read events";
    console.error(`reading ${module} events failed:`, note);
  }
  await ctx.runMutation(internal.jobs.release, { name, note });
}

export const pull = internalAction({ args: {}, handler: (ctx) => read(ctx, "prize") });

export const pullRanked = internalAction({ args: {}, handler: (ctx) => read(ctx, "game") });

/** The game calls this after a player's transaction, so the board does not wait for the next read. */
export const refresh = action({
  args: { digest: v.string() },
  handler: async (ctx, args): Promise<boolean> => {
    if (!hasContract() || !DIGEST.test(args.digest)) return false;
    if (!(await limits.limit(ctx, "refreshOne", { key: args.digest })).ok) return false;
    if (!(await limits.limit(ctx, "refreshAll")).ok) return false;
    try {
      const events = await readTransaction(args.digest);
      if (events.length > 0) await ctx.runMutation(internal.indexer.apply, { events });
      return events.length > 0;
    } catch {
      // The minute read will bring it.
      return false;
    }
  },
});
