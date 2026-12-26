/**
 * Replays every saved run with the same simulation the contract uses. A false
 * score in a paid place is removed on chain, and prizes are paid when checking
 * ends. The wallet has no special rights: anyone can make the same calls.
 */
import { fromHex, paramsFromVector, simulate, weekOf } from "@lofi/sim";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { ActionCtx } from "./_generated/server";
import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { checkerBalance, hasCheckerKey, hasContract, readRanks, send, type CheckerCall, type Rank } from "./chain";
import { board, challengeByObject, logRow } from "./model";
import { checkRun } from "./ranked";

const JOB = "checker";
const BATCH = 20;
const MAX_SENDS = 20;
/** Gas of an on-chain replay: about 170 units a tick at 1,000 MIST a unit (contracts/GAS.md), rounded up. */
const MIST_PER_TICK = 200_000n;
/** Always left for paying prizes and checking their scores, which come first. */
const PRIZE_RESERVE = 1_500_000_000n;

export interface Claim {
  points: number;
  ticks: number;
  seed: string;
  logHex: string;
}

/** The same test as `prize::remove_false`: one tick past the claim shows a run that did not end there. */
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
      .query("players")
      .withIndex("by_unchecked", (q) => q.eq("unchecked", true))
      .take(BATCH);
    const out = [];
    for (const row of rows) {
      const challenge = await challengeByObject(ctx, row.challenge);
      const log = await logRow(ctx, row._id);
      if (challenge && row.best && log) {
        out.push({ id: row._id, best: { ...row.best, logHex: log.logHex }, params: challenge.params });
      }
    }
    return out;
  },
});

export const mark = internalMutation({
  args: { id: v.id("players"), points: v.number(), isTrue: v.boolean() },
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.id);
    // A better run may have been saved while this one was replayed.
    if (!row || row.points !== args.points) return;
    await ctx.db.patch(args.id, { verdict: args.isTrue ? "true" : "false", unchecked: false });
  },
});

/** What the chain needs next: false scores in paid places, and challenges ready to pay. */
export const due = internalQuery({
  args: { now: v.number() },
  handler: async (ctx, args) => {
    const open = await ctx.db
      .query("challenges")
      .withIndex("by_state_end", (q) => q.eq("state", "open"))
      .take(200);
    const out: { challenge: string; places: number; remove: string[]; pay: Rank[] | null }[] = [];
    for (const c of open) {
      if ((c.retryAtMs ?? 0) > args.now) continue;
      // Everything above the last true paid place, so removals do not go one at a time.
      const rows = await board(ctx, c.objectId, 50);
      const remove: string[] = [];
      const top: Rank[] = [];
      let waiting = false;
      for (const row of rows) {
        if (top.length === c.split.length) break;
        if (row.verdict === "false") remove.push(row.player);
        else {
          if (row.verdict === undefined) waiting = true;
          top.push({ player: row.player, points: row.points });
        }
      }
      const pay = args.now >= c.checkUntilMs && remove.length === 0 && !waiting ? top : null;
      if (remove.length > 0 || pay) out.push({ challenge: c.objectId, places: c.split.length, remove, pay });
    }
    return out;
  },
});

/** Waits longer after each failure in a row: 1, 2, 4 … up to 60 minutes. */
export const failed = internalMutation({
  args: { challenge: v.string(), ok: v.boolean() },
  handler: async (ctx, args) => {
    const c = await challengeByObject(ctx, args.challenge);
    if (!c) return;
    if (args.ok) {
      if (c.failures) await ctx.db.patch(c._id, { failures: undefined, retryAtMs: undefined });
      return;
    }
    const failures = (c.failures ?? 0) + 1;
    await ctx.db.patch(c._id, { failures, retryAtMs: Date.now() + Math.min(60, 2 ** (failures - 1)) * 60_000 });
  },
});

async function act(ctx: ActionCtx, call: CheckerCall): Promise<boolean> {
  try {
    const events = await send(call);
    await ctx.runMutation(internal.indexer.apply, { events });
    await ctx.runMutation(internal.checker.failed, { challenge: call.challenge, ok: true });
    return true;
  } catch (error) {
    console.error(`checker could not ${call.kind} on ${call.challenge}:`, error instanceof Error ? error.message : error);
    await ctx.runMutation(internal.checker.failed, { challenge: call.challenge, ok: false });
    return false;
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
 * Pays a challenge. False scores may have pushed a true one off the contract's
 * board, so the missing ones are put back first.
 */
async function pay(ctx: ActionCtx, challenge: string, top: Rank[], places: number) {
  let chain = await readRanks(challenge);
  const missing = top.filter((rank) => !chain.some((listed) => listed.player === rank.player));
  for (const { player } of missing) {
    if (!(await act(ctx, { kind: "relist", challenge, player }))) return;
  }
  if (missing.length > 0) chain = await readRanks(challenge);
  if (!sameWinners(top, chain, places)) {
    // Something the server has not read yet. Wait for it rather than pay.
    console.error("the chain and this copy disagree on", challenge);
    await ctx.runMutation(internal.checker.failed, { challenge, ok: false });
    return;
  }
  await act(ctx, { kind: "settle", challenge });
}

/**
 * Takes false ranked runs off the contract's board too. They have already left
 * ours, so this waits whenever the wallet is needed for prizes.
 */
async function removeRanked(ctx: ActionCtx) {
  const rows = await ctx.runQuery(internal.ranked.toRemove, { now: Date.now() });
  for (const { id, week, player, replayTicks } of rows) {
    // The contract clears its board when the next week starts.
    let result: "done" | "failed" | "wait" = "done";
    if (week === weekOf(Date.now())) {
      if ((await checkerBalance()) < PRIZE_RESERVE + BigInt(replayTicks) * MIST_PER_TICK) result = "wait";
      else {
        try {
          await send({ kind: "ranked", player });
        } catch (error) {
          result = "failed";
          console.error(`checker could not remove the ranked run of ${player}:`, error instanceof Error ? error.message : error);
        }
      }
    }
    await ctx.runMutation(internal.ranked.removal, { id, result });
  }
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
      const ranked = await ctx.runQuery(internal.ranked.unchecked, {});
      more = claims.length === BATCH || ranked.more;
      for (const { run: saved, week } of ranked.claims) {
        const checked = checkRun(saved, week);
        await ctx.runMutation(internal.ranked.mark, { id: saved._id, ...checked });
        // An older run of the player may now be on the board, waiting for its own replay.
        if (!checked.isTrue) more = true;
      }
      const jobs = await ctx.runQuery(internal.checker.due, { now: Date.now() });
      if (jobs.length > 0 && !hasCheckerKey()) note = "CHECKER_KEY is not set, so nothing is sent";
      else {
        let left = MAX_SENDS;
        for (const next of jobs) {
          for (const player of next.remove) {
            if (left <= 0) break;
            left -= 1;
            if (!(await act(ctx, { kind: "remove", challenge: next.challenge, player }))) break;
          }
          if (next.pay && left > 0) {
            left -= 1;
            await pay(ctx, next.challenge, next.pay, next.places);
          }
        }
        more ||= left <= 0;
      }
      if (hasCheckerKey()) await removeRanked(ctx);
    } catch (error) {
      note = error instanceof Error ? error.message : "the checker stopped";
      console.error("checker:", note);
    }
    await ctx.runMutation(internal.jobs.release, { name: JOB, note });
    if (more) await ctx.scheduler.runAfter(0, internal.checker.run, {});
  },
});
