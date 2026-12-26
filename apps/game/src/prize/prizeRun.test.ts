import { applyModifier, DEFAULT_PARAMS, fromHex, paramsToVector, simulate } from "@lofi/sim";
import { describe, expect, it } from "vitest";
import { finishPractice, runEnded, startPrize, tickPractice } from "../game/practice.js";
import { entryOf, parsePending, phaseOf, rulesOf, saveBy, sendProblem, type PrizeRun } from "./prizeRun.js";

const NOW = 1_800_000_000_000;
const rules = { ...applyModifier(DEFAULT_PARAMS, 4), maxTicks: 7_200 };
const live: PrizeRun = {
  round: "0xc",
  title: "Daily challenge",
  attemptId: "0xt",
  player: "0xa",
  seed: "18446744073709551615",
  modifier: 4,
  params: paramsToVector(rules).map(Number),
  startedMs: NOW,
  endMs: NOW + 3_600_000,
  toBeat: null,
};
const run = { points: 14, ticks: 165, distanceM: 14, nearMisses: 0, snowflakes: 0, obstacles: 0, logHex: "" };

describe("runs of a round", () => {
  it("plays the round's rules on the contract's seed, so the contract gets the same score", () => {
    const game = startPrize(BigInt(live.seed), live.modifier, rulesOf(live));
    while (!runEnded(game)) tickPractice(game, []);
    const done = finishPractice(game);
    const replay = simulate(BigInt(live.seed), 0, fromHex(done.logHex), { params: rules, maxTicks: done.result.ticks + 1 });
    expect(replay.points).toBe(done.result.points);
    expect(replay.ticks).toBe(done.result.ticks);
  });

  it("ends a run that is still going at the cap", () => {
    const game = startPrize(5n, 0, { ...rules, maxTicks: 30 });
    for (let i = 0; i < 30; i += 1) {
      expect(runEnded(game)).toBe(false);
      tickPractice(game, []);
    }
    expect(game.sim.state.alive).toBe(true);
    expect(runEnded(game)).toBe(true);
  });

  it("must be saved within ten minutes and before the end", () => {
    expect(saveBy(live)).toBe(NOW + 600_000);
    expect(saveBy({ ...live, endMs: NOW + 1_000 })).toBe(NOW + 1_000);
  });

  it("keeps a finished run for later, and drops a late or damaged one", () => {
    const raw = JSON.stringify({ ...live, run });
    expect(parsePending(raw, NOW + 599_999)?.run?.points).toBe(14);
    expect(parsePending(raw, NOW + 600_000)).toBeNull();
    expect(parsePending(JSON.stringify(live), NOW)).toBeNull();
    expect(parsePending(JSON.stringify({ ...live, run: { ...run, logHex: "zz" } }), NOW)).toBeNull();
    for (const bad of [null, "", "{", "null", "[]", "3"]) expect(parsePending(bad, NOW)).toBeNull();
  });
});

describe("round state", () => {
  it("is open, then being checked, then paid or refunded", () => {
    expect(phaseOf({ state: "open", endMs: NOW + 1 }, NOW)).toBe("open");
    expect(phaseOf({ state: "open", endMs: NOW }, NOW)).toBe("checking");
    expect(phaseOf({ state: "paid", endMs: NOW }, NOW)).toBe("paid");
    expect(phaseOf({ state: "refunding", endMs: NOW }, NOW)).toBe("refunded");
  });

  it("offers entry once, then the runs that were paid for", () => {
    const round = { runs: 3, joinUntilMs: NOW + 1, endMs: NOW + 900_001 };
    const mine = (runsUsed: number, barred = false) => ({ ...round, mine: { runsUsed, barred } });
    expect(entryOf({ ...round, mine: null }, NOW)).toBe("join");
    expect(entryOf({ ...round, mine: null }, NOW + 1)).toBe("join-closed");
    // Paid players may go on after entry closes, until a run no longer fits.
    expect(entryOf(mine(0), NOW + 1)).toBe("play");
    expect(entryOf(mine(2), NOW)).toBe("play");
    expect(entryOf(mine(3), NOW)).toBe("no-runs");
    expect(entryOf(mine(1, true), NOW)).toBe("barred");
    expect(entryOf(mine(1), round.endMs - 179_999)).toBe("ends-soon");
  });
});

describe("send errors", () => {
  it("names the ones a player can act on", () => {
    expect(sendProblem(new Error("User rejected the request"))).toBe("rejected");
    expect(sendProblem(new Error("Insufficient gas"))).toBe("funds");
    expect(sendProblem(new Error("abort: 'No runs left'"))).toBe("runs");
    expect(sendProblem(new Error("abort: 'This round is over'"))).toBe("over");
    expect(sendProblem(new Error("abort: 'Entry to this round has closed'"))).toBe("closed");
    expect(sendProblem(new Error("abort: 'This player is in the round already'"))).toBe("joined");
    expect(sendProblem(new Error("A run must be saved within 10 minutes of starting"))).toBe("late");
    expect(sendProblem("boom")).toBe("failed");
  });
});
