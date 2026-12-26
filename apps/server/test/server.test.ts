import type { ChainEvent, PrizeEvent, RankedEvent } from "@lofi/sdk";
import { applyModifier, DEFAULT_PARAMS, paramsToVector, simulate, weekOf } from "@lofi/sim";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import rateLimiter from "@convex-dev/rate-limiter/test";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import * as chain from "../convex/chain";
import { claimIsTrue, sameWinners } from "../convex/checker";
import { checkRun } from "../convex/ranked";
import schema from "../convex/schema";

vi.mock("../convex/chain", () => ({
  deployment: () => ({ packageId: "0xp", gameId: "0xg" }),
  nodeUrl: () => "http://127.0.0.1:1",
  readEvents: vi.fn(),
  readTransaction: vi.fn(),
  readRanks: vi.fn(),
  checkerBalance: vi.fn(async () => 10_000_000_000n),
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

const created: PrizeEvent = {
  kind: "created",
  challenge: C,
  creator: "0xmaker",
  title: "Snow race",
  prizeMist: "1000",
  split: [70, 30],
  modifier: 0,
  params,
  tries: 3,
  endMs: END,
  checkUntilMs: CHECKED,
};

/** A golden run: 540 points in 1,641 ticks. */
const MID = {
  seed: "4354685564936845354",
  logHex: "e00361980361980261f40161e80261980361b40361a00261fa0133880361d2032f8c0261be022fa40261",
  points: 540,
  ticks: 1641,
};
const SHORT = { seed: "11400714819323198485", logHex: "", points: 14, ticks: 124 };

let clock = 0;
const save = (player: string, claim: typeof MID): PrizeEvent => ({
  kind: "submitted",
  challenge: C,
  tryId: "0xt",
  player,
  savedMs: NOW + (clock += 1),
  rank: 1,
  ...claim,
});
const removed = (player: string): PrizeEvent => ({
  kind: "removed",
  challenge: C,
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

const view = async (t: T) => (await t.query(api.challenges.get, { id: C }))!;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(chain.send).mockImplementation(async (call) => {
    if (call.kind === "remove") return [removed(call.player)];
    if (call.kind === "settle") return [{ kind: "settled", challenge: C, players: [], amounts: [], returned: "0" }];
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
    const events: PrizeEvent[] = [
      created,
      { kind: "started", challenge: C, tryId: "0xt", player: "0xa", seed: "1", number: 1 },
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
    expect((await t.query(api.challenges.get, { id: C, player: "0xa" }))!.mine).toEqual({ triesUsed: 1, barred: false });
  });

  it("keeps the best try and puts the earlier of two equal scores first", async () => {
    const t = setup();
    await apply(t, created, save("0xa", MID), save("0xb", MID), save("0xa", SHORT));
    expect((await view(t)).rows.map((row) => row.player)).toEqual(["0xa", "0xb"]);
  });

  it("keeps one log per player, their best run's, outside the board rows", async () => {
    const t = setup();
    await apply(t, created, save("0xa", SHORT), save("0xa", MID), save("0xa", SHORT));
    const { players, logs } = await t.run(async (ctx) => ({
      players: await ctx.db.query("players").collect(),
      logs: await ctx.db.query("logs").collect(),
    }));
    expect(logs.map((log) => [log.player, log.logHex])).toEqual([[players[0]!._id, MID.logHex]]);
    expect(JSON.stringify(players)).not.toContain(MID.logHex);
    expect(players[0]!.verdict).toBe("true");
  });

  it("does not bring a removed score back when an old save is read again", async () => {
    const t = setup();
    const claim = save("0xa", { ...MID, points: 543 });
    await apply(t, created, claim, removed("0xa"), claim);
    expect((await view(t)).rows).toEqual([]);
  });

  it("continues from the saved cursor, page by page", async () => {
    const t = setup();
    const read = vi.mocked(chain.readEvents);
    read.mockResolvedValueOnce({ events: [created], cursor: "c1", more: true });
    read.mockResolvedValueOnce({ events: [save("0xa", SHORT)], cursor: "c2", more: false });
    read.mockResolvedValue({ events: [], cursor: "c2", more: false });
    await t.action(internal.indexer.pull, {});
    await t.action(internal.indexer.pull, {});
    expect(read.mock.calls.map(([cursor]) => cursor)).toEqual([null, "c1", "c2"]);
    expect((await view(t)).rows).toHaveLength(1);
  });

  it("carries on after the network fails", async () => {
    const t = setup();
    vi.mocked(chain.readEvents).mockRejectedValueOnce(new Error("down")).mockResolvedValueOnce({ events: [created], cursor: "c1", more: false });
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
    expect(await t.query(api.challenges.config, {})).toBeNull();
    expect(chain.readEvents).not.toHaveBeenCalled();
    expect(chain.readTransaction).not.toHaveBeenCalled();
    vi.mocked(chain.hasContract).mockReturnValue(true);
  });

  it("refresh takes only a real digest, and not too often", async () => {
    const t = setup();
    vi.mocked(chain.readTransaction).mockResolvedValue([created]);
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
      created,
      save("0xcheat1", { ...MID, points: 9_000 }),
      save("0xhonest1", MID),
      save("0xcheat2", { ...MID, points: 300 }),
      save("0xhonest2", SHORT),
      save("0xcheat3", { ...SHORT, points: 5 }),
    );
    expect(vi.mocked(chain.send).mock.calls.map(([call]) => call)).toEqual([
      { kind: "remove", challenge: C, player: "0xcheat1" },
      { kind: "remove", challenge: C, player: "0xcheat2" },
    ]);
    const seen = await view(t);
    expect(seen.rows.map((row) => row.player)).toEqual(["0xhonest1", "0xhonest2", "0xcheat3"]);
    expect(seen.checkUntilMs).toBe(CHECKED + 60_000);
  });

  it("marks scores but sends nothing without a key", async () => {
    const t = setup();
    vi.mocked(chain.hasCheckerKey).mockReturnValue(false);
    await apply(t, created, save("0xa", { ...MID, points: 9_000 }));
    expect(chain.send).not.toHaveBeenCalled();
    expect((await view(t)).rows[0]!.verdict).toBe("false");
    vi.mocked(chain.hasCheckerKey).mockReturnValue(true);
  });

  it("waits longer after each failed send", async () => {
    const t = setup();
    vi.mocked(chain.send).mockRejectedValue(new Error("no gas"));
    await apply(t, created, save("0xa", { ...MID, points: 9_000 }));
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
  const kinds = () => vi.mocked(chain.send).mock.calls.map(([call]) => call.kind);

  it("pays once, only after checking ends", async () => {
    const t = setup();
    await apply(t, created, save("0xa", MID), save("0xb", SHORT));
    vi.mocked(chain.readRanks).mockResolvedValue([{ player: "0xa", points: 540 }, { player: "0xb", points: 14 }]);
    vi.setSystemTime(CHECKED - 1);
    await t.action(internal.checker.run, {});
    expect(kinds()).toEqual([]);
    vi.setSystemTime(CHECKED);
    await t.action(internal.checker.run, {});
    await t.action(internal.checker.run, {});
    expect(kinds()).toEqual(["settle"]);
    expect((await view(t)).state).toBe("paid");
  });

  it("returns the prize when nobody played", async () => {
    const t = setup();
    await apply(t, created);
    vi.mocked(chain.readRanks).mockResolvedValue([]);
    vi.setSystemTime(CHECKED);
    await t.action(internal.checker.run, {});
    expect(kinds()).toEqual(["settle"]);
  });

  it("puts a pushed-off score back first", async () => {
    const t = setup();
    await apply(t, created, save("0xa", MID));
    vi.mocked(chain.readRanks).mockResolvedValueOnce([]).mockResolvedValueOnce([{ player: "0xa", points: 540 }]);
    vi.setSystemTime(CHECKED);
    await t.action(internal.checker.run, {});
    expect(kinds()).toEqual(["relist", "settle"]);
  });

  it("holds back when the chain has a score this copy has not read", async () => {
    const t = setup();
    await apply(t, created, save("0xa", MID));
    vi.mocked(chain.readRanks).mockResolvedValue([{ player: "0xnew", points: 9_000 }, { player: "0xa", points: 540 }]);
    vi.setSystemTime(CHECKED);
    await t.action(internal.checker.run, {});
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

describe("ranked runs", () => {
  const WEEK = weekOf(NOW);
  /** No modifier, and "3 near misses in a row" as the objective. */
  const week: RankedEvent = { kind: "week", week: WEEK, modifier: 0, objective: 4 };
  let nextRun = 0;
  const ranked = (player: string, claim: typeof MID, more: Partial<Extract<RankedEvent, { kind: "rankedSaved" }>> = {}): RankedEvent => ({
    kind: "rankedSaved",
    run: `0xr${(nextRun += 1)}`,
    player,
    week: WEEK,
    objectiveMet: false,
    score: claim.points,
    credited: true,
    rank: 1,
    ...claim,
    ...more,
  });
  const boardOf = async (t: T, at = WEEK, player?: string) => t.query(api.ranked.board, { week: at, ...(player ? { player } : {}) });
  const listed = async (t: T) => (await boardOf(t)).rows.map((row) => [row.player, row.score, row.checked]);
  const removals = () => vi.mocked(chain.send).mock.calls.map(([call]) => call).filter((call) => call.kind === "ranked");

  it("has no rules until the week's first run", async () => {
    const t = setup();
    expect(await boardOf(t)).toEqual({ rules: null, rows: [], mine: null });
    await apply(t, week);
    expect((await boardOf(t)).rules).toEqual({ modifier: 0, objective: 4 });
  });

  it("shows each player's best run, replayed, and the same when events are read twice", async () => {
    const t = setup();
    const events = [week, ranked("0xa", SHORT), ranked("0xb", SHORT), ranked("0xa", MID), ranked("0xa", SHORT)];
    await apply(t, ...events);
    await apply(t, ...events);
    expect(await listed(t)).toEqual([["0xa", 540, true], ["0xb", 14, true]]);
    expect((await boardOf(t, WEEK, "0xb")).mine).toEqual({ score: 14 });
    expect(removals()).toEqual([]);
  });

  it("keeps the earlier of a player's two equal runs", async () => {
    const t = setup();
    const first = ranked("0xa", MID);
    await apply(t, week, first, ranked("0xb", MID), ranked("0xa", MID));
    expect(await listed(t)).toEqual([["0xa", 540, true], ["0xb", 540, true]]);
  });

  it("drops a false run at once, on chain too, and gives the place back to the player's true one", async () => {
    const t = setup();
    await apply(t, week, ranked("0xa", SHORT), ranked("0xa", { ...MID, points: 9_000 }), ranked("0xb", { ...MID, points: 8_000 }));
    expect(await listed(t)).toEqual([["0xa", 14, true]]);
    vi.setSystemTime(Date.now() + 1_000);
    await t.action(internal.checker.run, {});
    expect(removals()).toEqual([{ kind: "ranked", player: "0xa" }, { kind: "ranked", player: "0xb" }]);
  });

  it("does not bring a false run back when its event is read again", async () => {
    const t = setup();
    const claim = ranked("0xa", { ...MID, points: 9_000 });
    await apply(t, week, claim);
    await apply(t, claim);
    expect(await listed(t)).toEqual([]);
    expect(removals()).toHaveLength(1);
  });

  it("checks the objective claim, and lets a player leave the bonus out", () => {
    const run = { ...MID, objectiveMet: false };
    const result = simulate(BigInt(MID.seed), 0, []);
    expect(result.points).not.toBe(MID.points);
    // 5 owls is out of reach for this short run; 540 points is far from 3,000.
    for (const objective of [0, 3]) {
      expect(checkRun(run, { modifier: 0, objective }).isTrue).toBe(true);
      expect(checkRun({ ...run, objectiveMet: true }, { modifier: 0, objective }).isTrue).toBe(false);
    }
    expect(checkRun({ ...run, ticks: 100 }, { modifier: 0, objective: 0 }).isTrue).toBe(false);
    expect(checkRun({ ...run, logHex: "8080" }, { modifier: 0, objective: 0 }).isTrue).toBe(false);
  });

  it("saves the wallet for prizes: with little gas a false run only leaves our board, for now", async () => {
    const t = setup();
    vi.mocked(chain.checkerBalance).mockResolvedValue(1_500_000_000n);
    await apply(t, week, ranked("0xa", { ...MID, points: 9_000 }));
    expect(await listed(t)).toEqual([]);
    expect(removals()).toEqual([]);
    vi.mocked(chain.checkerBalance).mockResolvedValue(10_000_000_000n);
    vi.setSystemTime(Date.now() + 61 * 60_000);
    await t.action(internal.checker.run, {});
    expect(removals()).toHaveLength(1);
  });

  it("stops after a few failed removals, and sends none once the week is over", async () => {
    const t = setup();
    vi.mocked(chain.send).mockRejectedValue(new Error("the replay matches"));
    await apply(t, week, ranked("0xa", { ...MID, points: 9_000 }));
    for (let i = 0; i < 10; i += 1) {
      vi.setSystemTime(Date.now() + 40 * 60_000);
      await t.action(internal.checker.run, {});
    }
    expect(removals()).toHaveLength(5);
    await apply(t, ranked("0xb", { ...MID, points: 9_000 }, { week: WEEK - 1 }), { ...week, week: WEEK - 1 });
    await t.action(internal.checker.run, {});
    expect(removals()).toHaveLength(5);
  });

  it("starts an empty board each week and leaves out a run saved too late", async () => {
    const t = setup();
    await apply(t, week, ranked("0xa", MID), { ...week, week: WEEK + 1, modifier: 3 }, ranked("0xb", MID, { credited: false }));
    expect(await listed(t)).toEqual([["0xa", 540, true]]);
    expect(await boardOf(t, WEEK + 1)).toEqual({ rules: { modifier: 3, objective: 4 }, rows: [], mine: null });
  });

  it("clears the old contract's board on a reset", async () => {
    const t = setup();
    await apply(t, week, ranked("0xa", MID));
    expect(await t.mutation(internal.jobs.reset, {})).toBe("done");
    expect(await boardOf(t)).toEqual({ rules: null, rows: [], mine: null });
  });

  it("reads ranked events from their own saved place", async () => {
    const t = setup();
    const read = vi.mocked(chain.readEvents);
    read.mockResolvedValueOnce({ events: [week, ranked("0xa", SHORT)], cursor: "g1", more: false });
    read.mockResolvedValue({ events: [], cursor: null, more: false });
    await t.action(internal.indexer.pullRanked, {});
    await t.action(internal.indexer.pull, {});
    await t.action(internal.indexer.pullRanked, {});
    expect(read.mock.calls).toEqual([[null, "game"], [null, "prize"], ["g1", "game"]]);
    expect((await boardOf(t)).rows).toHaveLength(1);
  });
});

describe("lists", () => {
  it("hides a title the owner has hidden, but still shows the challenge by link", async () => {
    const t = setup();
    await apply(t, created);
    expect(await t.query(api.challenges.list, { tab: "open" })).toHaveLength(1);
    await t.mutation(internal.challenges.hide, { id: C, hidden: true });
    expect(await t.query(api.challenges.list, { tab: "open" })).toEqual([]);
    expect((await view(t)).title).toBe("");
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
