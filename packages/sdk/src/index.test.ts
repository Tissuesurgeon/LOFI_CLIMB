import { describe, expect, it } from "vitest";
import {
  challengeProblem,
  createChallenge,
  formatTestnetSui,
  loadDeployment,
  parseChainEvent,
  parsePrizeEvent,
  parseRankedEvent,
  parseTestnetSui,
  PRIZE_LIMITS,
  shares,
  SPLITS,
  startRanked,
  startTry,
  submitRun,
  type NewChallenge,
} from "./index.js";

const PKG = `0x${"a".repeat(64)}`;
const OBJ = `0x${"b".repeat(64)}`;
const dep = loadDeployment({ packageId: PKG, gameId: OBJ });
const NOW = 1_800_000_000_000;
const good: NewChallenge = {
  title: "Snow race",
  prizeMist: 500_000_000n,
  split: [60, 30, 10],
  modifier: 0,
  tries: 3,
  endMs: NOW + 3_600_000,
  checkMs: 3_600_000,
};

describe("deployment", () => {
  it("needs real ids", () => {
    expect(() => loadDeployment({ packageId: PKG })).toThrow("gameId");
    expect(() => loadDeployment(null)).toThrow();
  });
});

describe("amounts", () => {
  it("reads and writes testnet SUI", () => {
    expect(parseTestnetSui("0.5")).toBe(500_000_000n);
    expect(parseTestnetSui("0,5")).toBe(500_000_000n);
    expect(parseTestnetSui(".25")).toBe(250_000_000n);
    expect(parseTestnetSui("12")).toBe(12_000_000_000n);
    for (const bad of ["", ".", "-1", "1e3", "abc", "1.0000000001"]) expect(parseTestnetSui(bad)).toBeNull();
    expect(formatTestnetSui(1_500_000_000n)).toBe("1.5");
    expect(formatTestnetSui(1_234_000_000_000n)).toBe("1,234");
    expect(formatTestnetSui(10_000_000n)).toBe("0.01");
    expect(formatTestnetSui(0n)).toBe("0");
  });
});

describe("challenge limits", () => {
  it("catches what the contract would refuse", () => {
    const check = (patch: Partial<NewChallenge>) => challengeProblem({ ...good, ...patch }, NOW);
    expect(check({})).toBeNull();
    expect(check({ title: " " })).toBe("title");
    expect(check({ title: "é".repeat(31) })).toBe("title");
    expect(check({ prizeMist: PRIZE_LIMITS.minPrizeMist - 1n })).toBe("prize");
    expect(check({ split: [30, 70] })).toBe("split");
    expect(check({ split: [60, 30] })).toBe("split");
    expect(check({ tries: 21 })).toBe("tries");
    expect(check({ endMs: NOW + 1_000 })).toBe("time");
    expect(check({ checkMs: 1_000 })).toBe("time");
  });

  it("offers a valid split for each number of places, and shares out exactly the prize", () => {
    for (const [places, split] of Object.entries(SPLITS)) {
      expect(split).toHaveLength(Number(places));
      expect(challengeProblem({ ...good, split }, NOW)).toBeNull();
      expect(shares(1_000_000_007n, split).reduce((a, b) => a + b, 0n)).toBe(1_000_000_007n);
    }
    // The figures prize_tests.move expects.
    expect(shares(1_000_000_007n, [60, 30, 10])).toEqual([600_000_005n, 300_000_002n, 100_000_000n]);
  });
});

describe("transactions", () => {
  it("puts nothing after the random draw", () => {
    const commands = startTry(dep, OBJ).getData().commands;
    expect(commands.map((c) => c.$kind)).toEqual(["MoveCall"]);
  });

  it("puts nothing after a ranked run's draw either, and saves with one call", () => {
    expect(startRanked(dep).getData().commands.map((c) => c.$kind)).toEqual(["MoveCall"]);
    const save = submitRun(dep, { run: `0x${"c".repeat(64)}`, log: new Uint8Array([1]), points: 5, ticks: 6, objectiveMet: true }).getData();
    expect(save.commands).toHaveLength(1);
    expect(save.commands[0]!.MoveCall).toMatchObject({ package: PKG, module: "game", function: "submit_run" });
    expect(save.inputs).toHaveLength(7);
  });

  it("locks the prize from the creator's own coin", () => {
    expect(createChallenge(dep, good).getData().commands.map((c) => c.$kind)).toEqual(["SplitCoins", "MoveCall"]);
  });
});

describe("events", () => {
  it("reads a save whether the log comes as base64 or numbers", () => {
    const json = { challenge: OBJ, try_id: OBJ, player: OBJ, seed: "18446744073709551615", points: "542", ticks: "1911" };
    const a = parsePrizeEvent(PKG, `${PKG}::prize::TrySubmitted`, { ...json, log: "hAVh" });
    const b = parsePrizeEvent(PKG, `${PKG}::prize::TrySubmitted`, { ...json, log: [0x84, 0x05, 0x61] });
    expect(a).toEqual(b);
    expect(a).toMatchObject({ kind: "submitted", points: 542, ticks: 1911, seed: "18446744073709551615", logHex: "840561" });
  });

  it("ignores other packages and other events", () => {
    expect(parsePrizeEvent(PKG, `${OBJ}::prize::TrySubmitted`, {})).toBeNull();
    expect(parsePrizeEvent(PKG, `${PKG}::game::RunStarted`, {})).toBeNull();
  });

  it("reads the ranked events, and sorts out which contract part sent one", () => {
    const saved = parseRankedEvent(PKG, `${PKG}::game::RunSubmitted`, {
      run: OBJ, player: OBJ, week: "2974", seed: "7", modifier: "2", points: "542", ticks: "1911",
      objective_met: true, score: "1042", credited: true, rank: "1", log: "hAVh",
    });
    expect(saved).toEqual({
      kind: "rankedSaved", run: OBJ, player: OBJ, week: 2974, seed: "7", points: 542, ticks: 1911,
      objectiveMet: true, score: 1042, credited: true, rank: 1, logHex: "840561",
    });
    const week = { week: "2974", seed: "7", modifier: "2", objective: "4" };
    expect(parseChainEvent(PKG, `${PKG}::game::WeekStarted`, week)).toEqual({ kind: "week", week: 2974, modifier: 2, objective: 4 });
    expect(parseChainEvent(PKG, `${PKG}::prize::ChallengeCancelled`, { challenge: OBJ })?.kind).toBe("cancelled");
    expect(parseChainEvent(PKG, `${OBJ}::game::WeekStarted`, week)).toBeNull();
  });
});
