import { applyModifier, DEFAULT_PARAMS, fromHex, paramsToVector, simulate } from "@lofi/sim";
import { describe, expect, it } from "vitest";
import { finishPractice, runEnded, startPrize, tickPractice } from "../game/practice.js";
import { parsePending, phaseOf, rulesOf, saveBy, sendProblem, type PrizeTry } from "./prizeRun.js";

const NOW = 1_800_000_000_000;
const rules = { ...applyModifier(DEFAULT_PARAMS, 4), maxTicks: 7_200 };
const live: PrizeTry = {
  challenge: "0xc",
  title: "Snow race",
  tryId: "0xt",
  player: "0xa",
  seed: "18446744073709551615",
  modifier: 4,
  params: paramsToVector(rules).map(Number),
  startedMs: NOW,
  endMs: NOW + 3_600_000,
  toBeat: null,
};
const run = { points: 14, ticks: 165, distanceM: 14, nearMisses: 0, snowflakes: 0, obstacles: 0, logHex: "" };

describe("prize tries", () => {
  it("plays the challenge's rules on the contract's seed, so the contract gets the same score", () => {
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

  it("keeps a finished try for later, and drops a late or damaged one", () => {
    const raw = JSON.stringify({ ...live, run });
    expect(parsePending(raw, NOW + 599_999)?.run?.points).toBe(14);
    expect(parsePending(raw, NOW + 600_000)).toBeNull();
    expect(parsePending(JSON.stringify(live), NOW)).toBeNull();
    expect(parsePending(JSON.stringify({ ...live, run: { ...run, logHex: "zz" } }), NOW)).toBeNull();
    for (const bad of [null, "", "{", "null", "[]", "3"]) expect(parsePending(bad, NOW)).toBeNull();
  });
});

describe("challenge state", () => {
  it("is open, then being checked, then paid", () => {
    expect(phaseOf({ state: "open", endMs: NOW + 1 }, NOW)).toBe("open");
    expect(phaseOf({ state: "open", endMs: NOW }, NOW)).toBe("checking");
    expect(phaseOf({ state: "paid", endMs: NOW }, NOW)).toBe("paid");
  });
});

describe("send errors", () => {
  it("names the ones a player can act on", () => {
    expect(sendProblem(new Error("User rejected the request"))).toBe("rejected");
    expect(sendProblem(new Error("Insufficient gas"))).toBe("funds");
    expect(sendProblem(new Error("abort: 'No tries left'"))).toBe("tries");
    expect(sendProblem(new Error("abort: 'This challenge is over'"))).toBe("over");
    expect(sendProblem(new Error("A try must be saved within 10 minutes of starting"))).toBe("late");
    expect(sendProblem("boom")).toBe("failed");
  });
});
