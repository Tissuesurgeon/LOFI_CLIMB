import type { ChainEvent } from "@lofi/sdk";
import { applyModifier, DEFAULT_PARAMS, paramsToVector, simulate } from "@lofi/sim";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import rateLimiter from "@convex-dev/rate-limiter/test";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import * as chain from "../convex/chain";
import { claimIsTrue, sameWinners } from "../convex/checker";
import { feeFor } from "../convex/price";
import schema from "../convex/schema";

vi.mock("../convex/chain", () => ({
  deployment: () => ({ packageId: "0xp", gameId: "0xg", arenaId: "0xe" }),
  nodeUrl: () => "http://127.0.0.1:1",
  readEvents: vi.fn(),
  readTransaction: vi.fn(),
  readRanks: vi.fn(),
  readFee: vi.fn(async () => 200_000_000n),
  hasCheckerKey: vi.fn(() => true),
  hasContract: vi.fn(() => true),
  send: vi.fn(),
}));

const modules = import.meta.glob("../convex/**/*.ts");
const C = "0xc1";
const NOW = 1_800_000_000_000;
const END = NOW + 3_600_000;
const CHECKED = END + 3_600_000;
const params = paramsToVector({ ...applyModifier(DEFAULT_PARAMS, 0), maxTicks: 7_200 }).map(Number);

const opened: ChainEvent = {
  kind: "opened",
  round: C,
  type: "daily",
  index: 100,
  feeMist: "1000",
  modifier: 0,
  params,
  runs: 3,
  joinUntilMs: END - 900_000,
  endMs: END,
  checkUntilMs: CHECKED,
};
/** Never in the way of the daily round: it ends much later. */
const weekly: ChainEvent = { ...opened, round: "0xw1", type: "weekly", index: 9, runs: 10, endMs: END * 2, checkUntilMs: END * 2 };
/** `count` players who paid: 0xa, 0xb, … */
const joined = (count: number, round = C): ChainEvent[] =>
  Array.from({ length: count }, (_, i) => ({ kind: "joined", round, player: `0x${"abcdefghijkl"[i]}`, players: i + 1 }));

/** A golden run: 540 points in 1,641 ticks. */
const MID = {
  seed: "4354685564936845354",
  logHex: "e00361980361980261f40161e80261980361b40361a00261fa0133880361d2032f8c0261be022fa40261",
  points: 540,
  ticks: 1641,
};
const SHORT = { seed: "11400714819323198485", logHex: "", points: 14, ticks: 124 };

let clock = 0;
const save = (player: string, claim: typeof MID): ChainEvent => ({
  kind: "saved",
  round: C,
  attemptId: "0xt",
  player,
  savedMs: NOW + (clock += 1),
  rank: 1,
  ...claim,
});
const removed = (player: string): ChainEvent => ({
  kind: "removed",
  round: C,
  player,
  replayedPoints: 0,
  checkUntilMs: CHECKED + 60_000,
});

function setup() {
  const t = convexTest(schema, modules);
  rateLimiter.register(t);
  return t;
}
type T = ReturnType<typeof setup>;

/** Applies events and runs the checker they schedule. */
async function apply(t: T, ...events: ChainEvent[]) {
  await t.mutation(internal.indexer.apply, { events });
  await t.finishAllScheduledFunctions(vi.runAllTimers);
}

const view = async (t: T) => (await t.query(api.rounds.get, { id: C }))!;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(chain.send).mockImplementation(async (call) => {
    if (call.kind === "remove") return [removed(call.player)];
    if (call.kind === "settle") return [{ kind: "settled", round: C, players: [], amounts: [], treasury: "0", refunding: false }];
    if (call.kind === "refund") return [{ kind: "refunded", round: C, player: call.player }];
    return [];
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("reading events", () => {
  it("gives the same board when every event is read twice", async () => {
    const t = setup();
    const events: ChainEvent[] = [
      opened,
      { kind: "started", round: C, attemptId: "0xt", player: "0xa", seed: "1", number: 1 },
      save("0xa", SHORT),
      save("0xb", MID),
    ];
    await apply(t, ...events);
    const once = await view(t);
    await apply(t, ...events);
    expect(await view(t)).toEqual(once);
    expect(once.rows.map((row) => [row.player, row.points, row.verdict])).toEqual([
      ["0xb", 540, "true"],
      ["0xa", 14, "true"],
    ]);
    expect((await t.query(api.rounds.get, { id: C, player: "0xa" }))!.mine).toEqual({ runsUsed: 1, barred: false, refunded: false, points: 14 });
  });

  it("keeps the best run and puts the earlier of two equal scores first", async () => {
    const t = setup();
    await apply(t, opened, save("0xa", MID), save("0xb", MID), save("0xa", SHORT));
    expect((await view(t)).rows.map((row) => row.player)).toEqual(["0xa", "0xb"]);
  });

  it("keeps one log per player, their best run's, outside the board rows", async () => {
    const t = setup();
    await apply(t, opened, save("0xa", SHORT), save("0xa", MID), save("0xa", SHORT));
    const { entries, logs } = await t.run(async (ctx) => ({
      entries: await ctx.db.query("entries").collect(),
      logs: await ctx.db.query("logs").collect(),
    }));
    expect(logs.map((log) => [log.entry, log.logHex])).toEqual([[entries[0]!._id, MID.logHex]]);
    expect(JSON.stringify(entries)).not.toContain(MID.logHex);
    expect(entries[0]!.verdict).toBe("true");
  });

  it("does not bring a removed score back when an old save is read again", async () => {
    const t = setup();
    const claim = save("0xa", { ...MID, points: 543 });
    await apply(t, opened, claim, removed("0xa"), claim);
    expect((await view(t)).rows).toEqual([]);
  });

  it("continues from the saved cursor, page by page", async () => {
    const t = setup();
    const read = vi.mocked(chain.readEvents);
    read.mockResolvedValueOnce({ events: [opened], cursor: "c1", more: true });
    read.mockResolvedValueOnce({ events: [save("0xa", SHORT)], cursor: "c2", more: false });
    read.mockResolvedValue({ events: [], cursor: "c2", more: false });
    await t.action(internal.indexer.pull, {});
    await t.action(internal.indexer.pull, {});
    expect(read.mock.calls.map(([cursor]) => cursor)).toEqual([null, "c1", "c2"]);
    expect((await view(t)).rows).toHaveLength(1);
  });

  it("carries on after the network fails", async () => {
    const t = setup();
    vi.mocked(chain.readEvents).mockRejectedValueOnce(new Error("down")).mockResolvedValueOnce({ events: [opened], cursor: "c1", more: false });
    await t.action(internal.indexer.pull, {});
    await t.action(internal.indexer.pull, {});
    expect(await view(t)).not.toBeNull();
  });

  it("does nothing before a contract is published", async () => {
    const t = setup();
    vi.mocked(chain.hasContract).mockReturnValue(false);
    await t.action(internal.indexer.pull, {});
    await t.action(internal.checker.run, {});
    expect(await t.action(api.indexer.refresh, { digest: "FYS35353eTNt1upBeEtUgzAD1ChfGmMVua7UyXVY1Jcg" })).toBe(false);
    expect(await t.query(api.rounds.config, {})).toBeNull();
    expect(chain.readEvents).not.toHaveBeenCalled();
    expect(chain.readTransaction).not.toHaveBeenCalled();
    vi.mocked(chain.hasContract).mockReturnValue(true);
  });

  it("refresh takes only a real digest, and not too often", async () => {
    const t = setup();
    vi.mocked(chain.readTransaction).mockResolvedValue([opened]);
    expect(await t.action(api.indexer.refresh, { digest: "nope" })).toBe(false);
    const digest = "FYS35353eTNt1upBeEtUgzAD1ChfGmMVua7UyXVY1Jcg";
    const results = [];
    for (let i = 0; i < 4; i += 1) results.push(await t.action(api.indexer.refresh, { digest }));
    expect(results).toEqual([true, true, true, false]);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
  });
});

describe("checking", () => {
  it("agrees with the simulation and refuses any other claim", () => {
    expect(claimIsTrue(MID, params)).toBe(true);
    expect(claimIsTrue(SHORT, params)).toBe(true);
    expect(claimIsTrue({ ...MID, points: 543 }, params)).toBe(false);
    expect(claimIsTrue({ ...MID, ticks: 1_000 }, params)).toBe(false);
    expect(claimIsTrue({ ...MID, seed: "7" }, params)).toBe(false);
    expect(claimIsTrue({ ...MID, logHex: "8080" }, params)).toBe(false);
    expect(simulate(BigInt(MID.seed), 0, []).points).not.toBe(MID.points);
  });

  it("removes false scores in or above the paid places, and leaves lower ones", async () => {
    const t = setup();
    await apply(
      t,
      opened,
      weekly,
      ...joined(4),
      save("0xcheat1", { ...MID, points: 9_000 }),
      save("0xhonest1", MID),
      save("0xcheat2", { ...MID, points: 300 }),
      save("0xhonest2", SHORT),
      save("0xcheat3", { ...SHORT, points: 5 }),
    );
    expect(vi.mocked(chain.send).mock.calls.map(([call]) => call)).toEqual([
      { kind: "remove", round: C, player: "0xcheat1" },
      { kind: "remove", round: C, player: "0xcheat2" },
    ]);
    const seen = await view(t);
    expect(seen.rows.map((row) => row.player)).toEqual(["0xhonest1", "0xhonest2", "0xcheat3"]);
    expect(seen.checkUntilMs).toBe(CHECKED + 60_000);
  });

  it("marks scores but sends nothing without a key", async () => {
    const t = setup();
    vi.mocked(chain.hasCheckerKey).mockReturnValue(false);
    await apply(t, opened, weekly, ...joined(2), save("0xa", { ...MID, points: 9_000 }));
    expect(chain.send).not.toHaveBeenCalled();
    expect((await view(t)).rows[0]!.verdict).toBe("false");
    vi.mocked(chain.hasCheckerKey).mockReturnValue(true);
  });

  it("waits longer after each failed send", async () => {
    const t = setup();
    vi.mocked(chain.send).mockRejectedValue(new Error("no gas"));
    await apply(t, opened, weekly, ...joined(2), save("0xa", { ...MID, points: 9_000 }));
    expect(chain.send).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + 30_000);
    await t.action(internal.checker.run, {});
    expect(chain.send).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + 60_000);
    await t.action(internal.checker.run, {});
    expect(chain.send).toHaveBeenCalledTimes(2);
  });

  it("never runs twice at once", async () => {
    const t = setup();
    expect(await t.mutation(internal.jobs.take, { name: "checker", ms: 1_000 })).not.toBeNull();
    expect(await t.mutation(internal.jobs.take, { name: "checker", ms: 1_000 })).toBeNull();
    vi.setSystemTime(Date.now() + 1_001);
    expect(await t.mutation(internal.jobs.take, { name: "checker", ms: 1_000 })).not.toBeNull();
  });
});

describe("paying", () => {
  const kinds = () => vi.mocked(chain.send).mock.calls.map(([call]) => call.kind).filter((kind) => kind !== "open");
  const check = (t: T) => t.action(internal.checker.run, {});

  it("pays the best half once, only after checking ends", async () => {
    const t = setup();
    await apply(t, opened, weekly, ...joined(4), save("0xa", MID), save("0xb", SHORT));
    vi.mocked(chain.readRanks).mockResolvedValue([{ player: "0xa", points: 540 }, { player: "0xb", points: 14 }]);
    vi.setSystemTime(CHECKED - 1);
    await check(t);
    expect(kinds()).toEqual([]);
    vi.setSystemTime(CHECKED);
    await check(t);
    await check(t);
    expect(kinds()).toEqual(["settle"]);
    expect((await view(t)).state).toBe("paid");
  });

  it("closes a round nobody joined", async () => {
    const t = setup();
    await apply(t, opened);
    vi.mocked(chain.readRanks).mockResolvedValue([]);
    vi.setSystemTime(CHECKED);
    await check(t);
    expect(kinds()).toEqual(["settle"]);
  });

  it("sends every fee back when nobody scored, then stops", async () => {
    const t = setup();
    await apply(t, opened, ...joined(3));
    vi.mocked(chain.readRanks).mockResolvedValue([]);
    vi.mocked(chain.send).mockImplementation(async (call) => {
      if (call.kind === "settle") return [{ kind: "settled", round: C, players: [], amounts: [], treasury: "0", refunding: true }];
      if (call.kind === "refund") return [{ kind: "refunded", round: C, player: call.player }];
      return [];
    });
    vi.setSystemTime(CHECKED);
    await check(t);
    await check(t);
    expect(kinds()).toEqual(["settle", "refund", "refund", "refund"]);
    expect((await view(t)).state).toBe("refunded");
    // Reading the old events again must not start the refunds over.
    await apply(t, { kind: "settled", round: C, players: [], amounts: [], treasury: "0", refunding: true });
    expect(kinds()).toHaveLength(4);
  });

  it("settles a lone player's round without checking the score, which wins nothing", async () => {
    const t = setup();
    await apply(t, opened, ...joined(1), save("0xa", { ...MID, points: 9_000 }));
    expect(kinds()).toEqual([]);
    vi.mocked(chain.readRanks).mockResolvedValue([{ player: "0xa", points: 9_000 }]);
    vi.setSystemTime(CHECKED);
    await check(t);
    expect(kinds()).toEqual(["settle"]);
  });

  it("puts a pushed-off score back first", async () => {
    const t = setup();
    await apply(t, opened, ...joined(2), save("0xa", MID));
    vi.mocked(chain.readRanks).mockResolvedValueOnce([]).mockResolvedValueOnce([{ player: "0xa", points: 540 }]);
    vi.setSystemTime(CHECKED);
    await check(t);
    expect(kinds()).toEqual(["relist", "settle"]);
  });

  it("holds back when the chain has a score this copy has not read", async () => {
    const t = setup();
    await apply(t, opened, ...joined(2), save("0xa", MID));
    vi.mocked(chain.readRanks).mockResolvedValue([{ player: "0xnew", points: 9_000 }, { player: "0xa", points: 540 }]);
    vi.setSystemTime(CHECKED);
    await check(t);
    expect(kinds()).toEqual([]);
  });

  it("takes the contract's order between equal scores", () => {
    const a = { player: "0xa", points: 10 };
    const b = { player: "0xb", points: 10 };
    expect(sameWinners([a], [b, a], 1)).toBe(true);
    expect(sameWinners([a], [{ player: "0xc", points: 11 }, a], 1)).toBe(false);
    expect(sameWinners([], [], 2)).toBe(true);
    expect(sameWinners([], [a], 2)).toBe(false);
  });
});

describe("rounds", () => {
  const opens = () => vi.mocked(chain.send).mock.calls.flatMap(([call]) => (call.kind === "open" ? [call.type] : []));

  it("opens the missing rounds, and the next day's once this one ends", async () => {
    const t = setup();
    await t.action(internal.checker.run, {});
    expect(opens()).toEqual(["daily", "weekly"]);
    await apply(t, opened, weekly);
    expect(opens()).toHaveLength(2);
    vi.setSystemTime(END);
    await t.action(internal.checker.run, {});
    expect(opens()).toEqual(["daily", "weekly", "daily"]);
    // Not again within the minute, even when it did not work.
    await t.action(internal.checker.run, {});
    expect(opens()).toHaveLength(3);
  });

  it("shows the newest round of each kind, and earlier ones that had players", async () => {
    const t = setup();
    const day = (index: number) => ({ ...opened, round: `0xd${index}`, index });
    await apply(t, day(97), ...joined(2, "0xd97"), day(98), day(99), weekly);
    const now = await t.query(api.rounds.now, { player: "0xa" });
    expect([now.daily?.id, now.weekly?.id, now.daily?.mine]).toEqual(["0xd99", "0xw1", null]);
    const past = await t.query(api.rounds.past, { kind: "daily", player: "0xa" });
    expect(past.map((r) => [r.id, r.players, r.mine?.runsUsed])).toEqual([["0xd97", 2, 0]]);
    expect((await t.query(api.rounds.latest, { kind: "weekly" }))?.runs).toBe(10);
  });

  it("clears the old contract's rounds on a reset", async () => {
    const t = setup();
    await apply(t, opened, ...joined(2), save("0xa", MID));
    expect(await t.mutation(internal.jobs.reset, {})).toBe("done");
    expect(await t.query(api.rounds.get, { id: C })).toBeNull();
    expect(await t.run((ctx) => ctx.db.query("logs").collect())).toEqual([]);
  });
});

describe("the 2 dollar price", () => {
  const answer = (coinbase: string, kraken: string) =>
    vi.stubGlobal("fetch", async (url: string) => {
      if (url.includes("coinbase")) return Response.json({ data: { amount: coinbase } });
      if (kraken === "down") throw new Error("down");
      return Response.json({ result: { SUIUSD: { c: [kraken] } } });
    });
  afterEach(() => vi.unstubAllEnvs());

  it("needs two prices that agree", () => {
    expect(feeFor([0.5, 0.5])).toBe(4_000_000_000n);
    expect(feeFor([0.572, 0.5718])).toBe(3_500_000_000n);
    expect(feeFor([0.5, 0.53])).toBeNull();
    expect(feeFor([0.5, NaN])).toBeNull();
    expect(feeFor([0.5])).toBeNull();
    expect(feeFor([0.0001, 0.0001])).toBeNull();
  });

  it("stays off until it is switched on, then sends the fee", async () => {
    const t = setup();
    answer("0.5", "0.5");
    expect(await t.action(internal.price.update, {})).toBe("off");
    expect((await t.query(api.rounds.config, {}))!.testPrice).toBe(true);
    vi.stubEnv("PRICE_MODE", "usd");
    expect(await t.action(internal.price.update, {})).toBe("changed");
    expect(chain.send).toHaveBeenLastCalledWith({ kind: "fee", mist: 4_000_000_000n });
    vi.mocked(chain.readFee).mockResolvedValueOnce(4_010_000_000n);
    expect(await t.action(internal.price.update, {})).toBe("unchanged");
    answer("0.5", "down");
    expect(await t.action(internal.price.update, {})).toBe("no price");
    expect(chain.send).toHaveBeenCalledTimes(1);
  });
});

describe("sign-in and names", () => {
  async function signIn(t: T, key = new Ed25519Keypair()) {
    const address = key.toSuiAddress();
    const { nonce, message } = await t.action(api.auth.begin, { address });
    const { signature } = await key.signPersonalMessage(new TextEncoder().encode(message));
    return { address, nonce, signature };
  }

  it("signs in once per code and saves a name", async () => {
    const t = setup();
    const { address, nonce, signature } = await signIn(t);
    const session = await t.action(api.auth.finish, { nonce, signature });
    expect(session).not.toBeNull();
    expect(await t.action(api.auth.finish, { nonce, signature })).toBeNull();
    expect(await t.mutation(api.auth.setName, { token: session!.token, name: " Snow  Fox " })).toBe("ok");
    expect(await t.query(api.auth.nameFor, { address })).toBe("Snow Fox");
  });

  it("refuses an expired code, another wallet's signature and a made-up token", async () => {
    const t = setup();
    const late = await signIn(t);
    vi.setSystemTime(Date.now() + 10 * 60_000);
    expect(await t.action(api.auth.finish, { nonce: late.nonce, signature: late.signature })).toBeNull();
    const a = await signIn(t);
    const b = await signIn(t);
    expect(await t.action(api.auth.finish, { nonce: a.nonce, signature: b.signature })).toBeNull();
    expect(await t.mutation(api.auth.setName, { token: "nope", name: "Fox" })).toBe("signed-out");
  });

  it("keeps names unique, whatever their case, and signs out after a week", async () => {
    const t = setup();
    const tokens: string[] = [];
    for (let i = 0; i < 2; i += 1) {
      const { nonce, signature } = await signIn(t);
      tokens.push((await t.action(api.auth.finish, { nonce, signature }))!.token);
    }
    expect(await t.mutation(api.auth.setName, { token: tokens[0]!, name: "Snow Fox" })).toBe("ok");
    expect(await t.mutation(api.auth.setName, { token: tokens[1]!, name: "snow fox" })).toBe("taken");
    expect(await t.mutation(api.auth.setName, { token: tokens[1]!, name: "admin" })).toBe("bad");
    vi.setSystemTime(Date.now() + 8 * 86_400_000);
    expect(await t.mutation(api.auth.setName, { token: tokens[0]!, name: "Ice Fox" })).toBe("signed-out");
    await t.mutation(internal.auth.tidy, {});
    expect(await t.run((ctx) => ctx.db.query("sessions").collect())).toEqual([]);
  });
});
