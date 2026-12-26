/**
 * Opens each day's and week's round, and replays every saved run with the same
 * simulation the contract uses. A false score in a winning place is removed on
 * chain. When checking ends, prizes are paid, or fees refunded. Anyone can make
 * the same calls, so a round never depends on this server.
 */
import { ROUND_KINDS, winners } from "@lofi/sdk";
import { fromHex, paramsFromVector, simulate } from "@lofi/sim";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { ActionCtx } from "./_generated/server";
import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { hasCheckerKey, hasContract, readRanks, send, type Rank, type RoundCall } from "./chain";
import { board, logRow, owed, roundByObject } from "./model";

const JOB = "checker";
const BATCH = 20;
const MAX_SENDS = 20;
export interface Claim {
  points: number;
  ticks: number;
  seed: string;
  logHex: string;
}

/** The same test as `contest::remove_false`: one tick past the claim shows a run that did not end there. */
export function claimIsTrue(claim: Claim, params: readonly number[]): boolean {
  const table = paramsFromVector(params);
  try {
    const result = simulate(BigInt(claim.seed), 0, fromHex(claim.logHex), { params: table, maxTicks: claim.ticks + 1 });
    return result.points === claim.points && result.ticks === claim.ticks;
  } catch {
    return false;
  }
}

export const unchecked = internalQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("entries")
      .withIndex("by_unchecked", (q) => q.eq("unchecked", true))
      .take(BATCH);
    const out = [];
    for (const row of rows) {
      const round = await roundByObject(ctx, row.round);
      const log = await logRow(ctx, row._id);
      if (round && row.best && log) {
        out.push({ id: row._id, best: { ...row.best, logHex: log.logHex }, params: round.params });
      }
    }
    return out;
  },
});

export const mark = internalMutation({
  args: { id: v.id("entries"), points: v.number(), isTrue: v.boolean() },
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    // A better run may have been saved while this one was replayed.
    if (!row || row.points !== args.points) return;
    await ctx.db.patch(args.id, { verdict: args.isTrue ? "true" : "false", unchecked: false });
  },
});

/** The kinds whose newest round is over, or that never had one. */
export const toOpen = internalQuery({
  args: { now: v.number() },
  handler: async (ctx, args) => {
    const newest = await Promise.all(
      ROUND_KINDS.map((kind) =>
        ctx.db
          .query("rounds")
          .withIndex("by_kind_index", (q) => q.eq("kind", kind))
          .order("desc")
          .first(),
      ),
    );
    return ROUND_KINDS.filter((_, i) => (newest[i]?.endMs ?? 0) <= args.now);
  },
});

/** What the chain needs next: false scores in winning places, and rounds ready to pay. */
export const due = internalQuery({
  args: { now: v.number() },
  handler: async (ctx, args) => {
    const open = await ctx.db
      .query("rounds")
      .withIndex("by_state_end", (q) => q.eq("state", "open"))
      .take(50);
    const out: { round: string; places: number; remove: string[]; pay: Rank[] | null }[] = [];
    for (const r of open) {
      if ((r.retryAtMs ?? 0) > args.now) continue;
      const places = winners(r.players);
      // Everything above the last true winning place, so removals do not go one at a time.
      // A lone player is refunded, whatever the score, so there is nothing to remove.
      const rows = r.players < 2 ? [] : await board(ctx, r.objectId, 50);
      const remove: string[] = [];
      const top: Rank[] = [];
      let waiting = false;
      for (const row of rows) {
        if (top.length === places) break;
        if (row.verdict === "false") remove.push(row.player);
        else {
          if (row.verdict === undefined) waiting = true;
          top.push({ player: row.player, points: row.points });
        }
      }
      const pay = args.now >= r.checkUntilMs && remove.length === 0 && !waiting ? top : null;
      if (remove.length > 0 || pay) out.push({ round: r.objectId, places: r.players < 2 ? 0 : places, remove, pay });
    }
    return out;
  },
});

/** Fees still to be sent back. */
export const refunds = internalQuery({
  args: { now: v.number() },
  handler: async (ctx, args) => {
    const rounds = await ctx.db
      .query("rounds")
      .withIndex("by_state_end", (q) => q.eq("state", "refunding"))
      .take(10);
    const out: { round: string; player: string }[] = [];
    for (const r of rounds) {
      if ((r.retryAtMs ?? 0) > args.now) continue;
      for (const row of await owed(ctx, r.objectId, MAX_SENDS)) out.push({ round: r.objectId, player: row.player });
    }
    return out.slice(0, MAX_SENDS);
  },
});

/** Waits longer after each failure in a row: 1, 2, 4 … up to 60 minutes. */
export const failed = internalMutation({
  args: { round: v.string(), ok: v.boolean() },
  handler: async (ctx, args) => {
    const r = await roundByObject(ctx, args.round);
    if (!r) return;
    if (args.ok) {
      if (r.failures) await ctx.db.patch(r._id, { failures: undefined, retryAtMs: undefined });
      return;
    }
    const failures = (r.failures ?? 0) + 1;
    await ctx.db.patch(r._id, { failures, retryAtMs: Date.now() + Math.min(60, 2 ** (failures - 1)) * 60_000 });
  },
});

async function act(ctx: ActionCtx, call: RoundCall): Promise<boolean> {
  try {
    const events = await send(call);
    await ctx.runMutation(internal.indexer.apply, { events });
    await ctx.runMutation(internal.checker.failed, { round: call.round, ok: true });
    return true;
  } catch (error) {
    console.error(`checker could not ${call.kind} on ${call.round}:`, error instanceof Error ? error.message : error);
    await ctx.runMutation(internal.checker.failed, { round: call.round, ok: false });
    return false;
  }
}

/** Opens the current rounds. Tried at most once a minute: the last minutes of a day or week are too late to open one. */
async function openRounds(ctx: ActionCtx) {
  const kinds = await ctx.runQuery(internal.checker.toOpen, { now: Date.now() });
  if (kinds.length === 0) return;
  if (!(await ctx.runMutation(internal.jobs.take, { name: "open rounds", ms: 50_000 }))) return;
  for (const type of kinds) {
    try {
      await ctx.runMutation(internal.indexer.apply, { events: await send({ kind: "open", type }) });
    } catch (error) {
      console.error(`could not open the ${type} round:`, error instanceof Error ? error.message : error);
    }
  }
}

/**
 * True when the contract would pay the players this copy has checked. Between
 * equal scores the contract's order counts, so only the scores must line up.
 */
export function sameWinners(top: readonly Rank[], chain: readonly Rank[], places: number): boolean {
  const first = chain.slice(0, places);
  return first.length === top.length && first.every((rank, i) => rank.points === top[i]!.points);
}

/**
 * Pays a round. False scores may have pushed a true one off the contract's
 * board, so the missing ones are put back first.
 */
async function pay(ctx: ActionCtx, round: string, top: Rank[], places: number) {
  let chain = await readRanks(round);
  const missing = top.filter((rank) => !chain.some((listed) => listed.player === rank.player));
  for (const { player } of missing) {
    if (!(await act(ctx, { kind: "relist", round, player }))) return;
  }
  if (missing.length > 0) chain = await readRanks(round);
  if (!sameWinners(top, chain, places)) {
    // Something the server has not read yet. Wait for it rather than pay.
    console.error("the chain and this copy disagree on", round);
    await ctx.runMutation(internal.checker.failed, { round, ok: false });
    return;
  }
  await act(ctx, { kind: "settle", round });
}

export const run = internalAction({
  args: {},
  handler: async (ctx) => {
    if (!hasContract()) return;
    if (!(await ctx.runMutation(internal.jobs.take, { name: JOB, ms: 300_000 }))) return;
    let note: string | undefined;
    let more = false;
    try {
      const claims = await ctx.runQuery(internal.checker.unchecked, {});
      for (const claim of claims) {
        const isTrue = claimIsTrue(claim.best, claim.params);
        await ctx.runMutation(internal.checker.mark, { id: claim.id, points: claim.best.points, isTrue });
      }
      more = claims.length === BATCH;
      if (!hasCheckerKey()) note = "CHECKER_KEY is not set, so nothing is sent";
      else {
        await openRounds(ctx);
        let left = MAX_SENDS;
        for (const next of await ctx.runQuery(internal.checker.due, { now: Date.now() })) {
          for (const player of next.remove) {
            if (left <= 0) break;
            left -= 1;
            if (!(await act(ctx, { kind: "remove", round: next.round, player }))) break;
          }
          if (next.pay && left > 0) {
            left -= 1;
            await pay(ctx, next.round, next.pay, next.places);
          }
        }
        for (const { round, player } of await ctx.runQuery(internal.checker.refunds, { now: Date.now() })) {
          if (left <= 0) break;
          left -= 1;
          if (!(await act(ctx, { kind: "refund", round, player }))) break;
        }
        more ||= left <= 0;
      }
    } catch (error) {
      note = error instanceof Error ? error.message : "the checker stopped";
      console.error("checker:", note);
    }
    await ctx.runMutation(internal.jobs.release, { name: JOB, note });
    if (more) await ctx.scheduler.runAfter(0, internal.checker.run, {});
  },
});
