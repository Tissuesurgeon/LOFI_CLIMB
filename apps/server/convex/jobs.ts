import { v } from "convex/values";
import { internalMutation, type MutationCtx } from "./_generated/server";

async function job(ctx: MutationCtx, name: string) {
  const found = await ctx.db
    .query("jobs")
    .withIndex("by_name", (q) => q.eq("name", name))
    .unique();
  if (found) return found;
  const id = await ctx.db.insert("jobs", { name, leaseUntilMs: 0 });
  return (await ctx.db.get(id))!;
}

/**
 * Lets one run of a job through at a time. Returns its saved cursor, or null if
 * another run holds it. A run that dies loses its hold after `ms`.
 */
export const take = internalMutation({
  args: { name: v.string(), ms: v.number() },
  handler: async (ctx, args) => {
    const row = await job(ctx, args.name);
    const now = Date.now();
    if (row.leaseUntilMs > now) return null;
    await ctx.db.patch(row._id, { leaseUntilMs: now + args.ms });
    return { cursor: row.cursor ?? null };
  },
});

export const release = internalMutation({
  args: { name: v.string(), note: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const row = await job(ctx, args.name);
    await ctx.db.patch(row._id, { leaseUntilMs: 0, note: args.note });
  },
});

export const saveCursor = internalMutation({
  args: { name: v.string(), cursor: v.string() },
  handler: async (ctx, args) => {
    const row = await job(ctx, args.name);
    await ctx.db.patch(row._id, { cursor: args.cursor });
  },
});

/**
 * Forgets where reading stopped, so the next read starts again. Needed after
 * publishing a new package: `npx convex run jobs:reset`. The weekly board belongs
 * to the old package's contract, so it is cleared. Run it again if it says "more".
 */
export const reset = internalMutation({
  args: {},
  handler: async (ctx) => {
    for (const row of await ctx.db.query("jobs").collect()) await ctx.db.delete(row._id);
    let left = 0;
    for (const table of ["weeks", "places", "ranked"] as const) {
      const rows = await ctx.db.query(table).take(200);
      for (const row of rows) await ctx.db.delete(row._id);
      left = Math.max(left, rows.length);
    }
    return left === 200 ? "more" : "done";
  },
});
