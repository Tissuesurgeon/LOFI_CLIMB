import { describe, expect, it } from "vitest";
import {
  CONTEST_LIMITS,
  formatTestnetSui,
  joinRound,
  loadDeployment,
  parseChainEvent,
  payout,
  SPLITS,
  startRun,
  submitRun,
  winners,
} from "./index.js";

const PKG = `0x${"a".repeat(64)}`;
const OBJ = `0x${"b".repeat(64)}`;
const dep = loadDeployment({ packageId: PKG, gameId: OBJ, arenaId: `0x${"d".repeat(64)}` });

describe("deployment", () => {
  it("needs real ids", () => {
    expect(() => loadDeployment({ packageId: PKG })).toThrow("gameId");
    expect(() => loadDeployment({ packageId: PKG, gameId: OBJ })).toThrow("arenaId");
    expect(() => loadDeployment(null)).toThrow();
  });
});

describe("amounts", () => {
  it("writes testnet SUI", () => {
    expect(formatTestnetSui(1_500_000_000n)).toBe("1.5");
    expect(formatTestnetSui(1_234_000_000_000n)).toBe("1,234");
    expect(formatTestnetSui(10_000_000n)).toBe("0.01");
    expect(formatTestnetSui(0n)).toBe("0");
  });
});

describe("payout", () => {
  it("pays the best half, one to five players", () => {
    expect([1, 2, 3, 4, 6, 9, 10, 11, 500].map(winners)).toEqual([1, 1, 1, 2, 3, 4, 5, 5, 5]);
  });

  it("splits 10 entries of 2 the way the rules say", () => {
    // In cents of the entry's currency: 20.00 in, 2.00 to the treasury.
    expect(payout(200n, 10)).toEqual({ treasury: 200n, places: [630n, 396n, 324n, 234n, 216n] });
  });

  it("gives every winner more than they paid, and pays out exactly the pot", () => {
    const fee = 200_000_007n;
    for (let players = 2; players <= 60; players += 1) {
      const { treasury, places } = payout(fee, players)!;
      expect(places).toHaveLength(winners(players));
      expect(places.reduce((a, b) => a + b, treasury)).toBe(fee * BigInt(players));
      for (const place of places) expect(place > fee).toBe(true);
    }
  });

  it("refunds a lone player and a round without scores, and drops places nobody filled", () => {
    expect(payout(200n, 1)).toBeNull();
    expect(payout(200n, 5, 0)).toBeNull();
    expect(payout(200n, 10, 2)!.places).toEqual([1080n, 720n]);
  });

  it("has whole splits", () => {
    for (const [places, split] of Object.entries(SPLITS)) {
      expect(split).toHaveLength(Number(places));
      expect(split.reduce((a, b) => a + b, 0)).toBe(100);
    }
  });
});

describe("transactions", () => {
  const calls = (tx: ReturnType<typeof startRun>) => tx.getData().commands.map((c) => c.MoveCall?.function ?? c.$kind);

  it("pays exactly the fee and puts nothing after the random draw", () => {
    expect(calls(joinRound(dep, OBJ, CONTEST_LIMITS.minFeeMist))).toEqual(["SplitCoins", "join", "start_run"]);
    expect(calls(startRun(dep, OBJ))).toEqual(["start_run"]);
  });

  it("saves with one call", () => {
    const save = submitRun(dep, { round: OBJ, attemptId: `0x${"c".repeat(64)}`, log: new Uint8Array([1]), points: 5, ticks: 6 }).getData();
    expect(save.commands).toHaveLength(1);
    expect(save.commands[0]!.MoveCall).toMatchObject({ package: PKG, module: "contest", function: "submit_run" });
    expect(save.inputs).toHaveLength(6);
  });
});

describe("events", () => {
  it("reads a save whether the log comes as base64 or numbers", () => {
    const json = { round: OBJ, attempt_id: OBJ, player: OBJ, seed: "18446744073709551615", points: "542", ticks: "1911" };
    const a = parseChainEvent(PKG, `${PKG}::contest::RunSaved`, { ...json, log: "hAVh" });
    const b = parseChainEvent(PKG, `${PKG}::contest::RunSaved`, { ...json, log: [0x84, 0x05, 0x61] });
    expect(a).toEqual(b);
    expect(a).toMatchObject({ kind: "saved", points: 542, ticks: 1911, seed: "18446744073709551615", logHex: "840561" });
  });

  it("names the kind of round, whether the number comes as text or not", () => {
    for (const kind of [1, "1"]) expect(parseChainEvent(PKG, `${PKG}::contest::RoundOpened`, { round: OBJ, kind, fee: "7" })).toMatchObject({ type: "weekly", feeMist: "7" });
    expect(parseChainEvent(PKG, `${PKG}::contest::RoundOpened`, { round: OBJ, kind: 9 })).toBeNull();
  });

  it("ignores other packages and other events", () => {
    expect(parseChainEvent(PKG, `${OBJ}::contest::RunSaved`, {})).toBeNull();
    expect(parseChainEvent(PKG, `${PKG}::game::RunStarted`, {})).toBeNull();
    expect(parseChainEvent(PKG, `${PKG}::contest::FeeChanged`, { fee: "1" })).toBeNull();
  });
});
