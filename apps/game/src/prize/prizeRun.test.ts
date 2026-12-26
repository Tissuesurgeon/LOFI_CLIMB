import { applyModifier, DEFAULT_PARAMS, fromHex, paramsToVector, simulate, weekOf, weekStartMs } from "@lofi/sim";
import { describe, expect, it } from "vitest";
import { finishPractice, runEnded, snapshotOf, startPrize, tickPractice } from "../game/practice.js";
import { metObjective, parsePending, phaseOf, rankedTry, rulesOf, saveBy, sendProblem, type PrizeTry } from "./prizeRun.js";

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

describe("ranked runs", () => {
  const WEEK = weekOf(NOW);
  const start = { run: "0xr", player: "0xa", week: WEEK, seed: "4354685564936845354", modifier: 0 };
  // A golden run: 540 points in 1,641 ticks.
  const logHex = "e00361980361980261f40161e80261980361b40361a00261fa0133880361d2032f8c0261be022fa40261";
  const done = (objective: number) => ({ ...rankedTry(start, objective, "Ranked", null, NOW), run: { ...run, points: 540, ticks: 1641, logHex } });

  it("plays the week's rules and shows the week's objective, not the seed's", () => {
    const attempt = rankedTry(start, 5, "Ranked", null, NOW);
    expect(rulesOf(attempt)).toEqual(applyModifier(DEFAULT_PARAMS, 0));
    const game = startPrize(BigInt(attempt.seed), attempt.modifier, rulesOf(attempt), attempt.ranked!.objective);
    expect(snapshotOf(game)).toMatchObject({ objectiveStat: "distanceM", objectiveTarget: 1500 });
  });

  it("claims the bonus only when the replay meets the objective", () => {
    const replay = simulate(BigInt(start.seed), 0, fromHex(logHex));
    expect([replay.points, replay.ticks]).toEqual([540, 1641]);
    expect(metObjective(done(3))).toBe(false);
    expect(metObjective(done(4))).toBe(replay.counters.bestNearStreak >= 3);
    expect(metObjective({ ...live, run })).toBe(false);
    expect(metObjective({ ...done(4), ranked: { week: WEEK, objective: null } })).toBe(false);
  });

  it("can be saved until its week ends, also after a reload", () => {
    const end = weekStartMs(WEEK + 1);
    expect(saveBy(done(4))).toBe(end);
    const raw = JSON.stringify(done(4));
    expect(parsePending(raw, end - 1)?.ranked).toEqual({ week: WEEK, objective: 4 });
    expect(parsePending(raw, end)).toBeNull();
    expect(parsePending(JSON.stringify({ ...done(4), ranked: { week: WEEK, objective: 99 } }), NOW)).toBeNull();
    expect(parsePending(JSON.stringify({ ...done(4), ranked: undefined }), NOW)).toBeNull();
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
