import { Transaction } from "@mysten/sui/transactions";
import { describe, expect, it } from "vitest";
import fixture from "./odds.fixture.json" with { type: "json" };
import {
  BASE_RUNS,
  DAY_MS,
  GAS_PER_STEP_MIST,
  GOLD_ONE_IN,
  MAX_BONUS_RUNS,
  POINTS,
  RISK_BPS,
  VERSION,
  WEEK_MS,
  assertRandomSafe,
  bankedIfStop,
  cashOutAndClaim,
  claimMission,
  climb,
  climbedEvents,
  commandOrder,
  createProfile,
  estimateRunCost,
  expectedValue,
  formatTestnetSui,
  getActiveRun,
  getProfile,
  isNearMiss,
  loadDeployment,
  nearMissCopy,
  restartAndClimb,
  riskAt,
  rollSeason,
  runEndedEvents,
  startAndClimb,
  survivalTo,
} from "./index.js";

const hex = (byte: string) => `0x${byte.repeat(32)}`;
const dep = loadDeployment({
  network: "testnet",
  packageId: hex("f0"),
  gameConfigId: hex("c1"),
  leaderboardId: hex("1b"),
  registryId: hex("ae"),
  badgeArtId: hex("b4"),
});
const profileId = hex("11");
const runId = hex("22");
const sender = hex("ab");

describe("@lofi/sdk", () => {
  it("exports a version and the odds parsed from the Move source", () => {
    expect(VERSION).toBe("0.0.1");
    expect(RISK_BPS).toEqual(fixture.riskBps);
    expect(POINTS).toEqual(fixture.points);
    expect(GOLD_ONE_IN).toBe(fixture.goldOneIn);
    expect(BASE_RUNS).toBe(fixture.baseRuns);
    expect(MAX_BONUS_RUNS).toBe(fixture.maxBonusRuns);
    expect(DAY_MS).toBe(fixture.dayMs);
    expect(WEEK_MS).toBe(fixture.weekMs);
    expect(RISK_BPS).toHaveLength(15);
  });

  it("computes survival, a stop, and the value of one more ledge", () => {
    expect(survivalTo(0)).toBe(1);
    expect(survivalTo(1)).toBeCloseTo(0.99);
    expect(bankedIfStop(0)).toBe(0);
    expect(bankedIfStop(2)).toBe(22);
    expect(riskAt(9)).toBe(1900);
    expect(expectedValue(0)).toBeCloseTo(0.99 * 10 * 1.1);
  });

  it("spots a near miss without banned wording", () => {
    expect(isNearMiss(7, 8)).toBe(true);
    expect(isNearMiss(6, 8)).toBe(false);
    expect(isNearMiss(0, 0)).toBe(false);
    expect(nearMissCopy.body.toLowerCase()).not.toMatch(/\b(bet|wager|earn|token)\b/);
  });

  it("builds the allowed batches and rejects a second climb or a call after one", () => {
    const sender = "0xabc";
    expect(commandOrder(createProfile(dep))).toEqual(["profile::create_profile"]);
    expect(commandOrder(startAndClimb(dep, profileId, sender))).toEqual([
      "run::start_run",
      "run::climb",
      "TransferObjects",
    ]);
    expect(commandOrder(climb(dep, runId))).toEqual(["run::climb"]);
    expect(commandOrder(restartAndClimb(dep, profileId, sender, runId))).toEqual([
      "run::cash_out",
      "run::start_run",
      "run::climb",
      "TransferObjects",
    ]);
    expect(commandOrder(cashOutAndClaim(dep, runId, profileId, { missionIdxs: [0], badge: true }))).toEqual([
      "run::cash_out",
      "run::claim_mission",
      "profile::claim_badge_upgrade",
    ]);
    expect(commandOrder(claimMission(dep, profileId, 1))).toEqual(["run::claim_mission"]);
    expect(commandOrder(rollSeason(dep))).toEqual(["leaderboard::roll_season"]);

    expect(() => assertRandomSafe(startAndClimb(dep, profileId, sender))).not.toThrow();
    expect(() => assertRandomSafe(climb(dep, runId))).not.toThrow();
    expect(() => assertRandomSafe(restartAndClimb(dep, profileId, sender))).not.toThrow();

    const two = climb(dep, runId);
    two.moveCall({
      target: `${dep.packageId}::run::climb`,
      arguments: [two.object(dep.gameConfigId), two.object(runId), two.object.random()],
    });
    expect(() => assertRandomSafe(two)).toThrow(/only one climb/);

    const after = climb(dep, runId);
    after.moveCall({
      target: `${dep.packageId}::profile::claim_badge_upgrade`,
      arguments: [after.object(dep.badgeArtId), after.object(profileId)],
    });
    expect(() => assertRandomSafe(after)).toThrow(/TransferObjects or MergeCoins/);
  });

  it("estimates a run in testnet SUI", () => {
    expect(GAS_PER_STEP_MIST).toBe(2_988_163n);
    const eight = estimateRunCost(8);
    expect(eight.mist).toBe(4_622_260n + 7n * GAS_PER_STEP_MIST + 2_000_000n);
    expect(eight.testnetSui).toBe(formatTestnetSui(eight.mist));
    expect(eight.testnetSui.startsWith("0.027")).toBe(true);
  });

  it("parses chain events and ignores client-shaped numbers that are strings", () => {
    const events = [
      {
        type: "0xpkg::events::Climbed",
        parsedJson: { run: "0xrun", ledge: "3", altitude: "40", avalanche: false, saved: false, golden: true },
      },
      {
        type: "0xpkg::events::RunEnded",
        parsedJson: { profile: "0xp", ledge: 3, banked: 40, avalanche: false, near_best: true },
      },
    ];
    expect(climbedEvents(events)[0]).toMatchObject({ ledge: 3, altitude: 40, golden: true });
    expect(runEndedEvents(events)[0]).toMatchObject({ banked: 40, nearBest: true });
  });

  it("reads the owned badge and the live run", async () => {
    const client = {
      async listOwnedObjects(input: { type?: string }) {
        if (input.type?.endsWith("::Profile")) {
          return { objects: [{ objectId: "0xprofile", type: input.type, json: { tier: 0 } }] };
        }
        return {
          objects: [
            { objectId: "0xdead", type: input.type ?? "", json: { alive: false } },
            { objectId: "0xlive", type: input.type ?? "", json: { alive: true } },
          ],
        };
      },
      async getObject() {
        return { object: { objectId: "0xcfg", type: "config", json: {} } };
      },
    };
    await expect(getProfile(client, "0xplayer", "0xpkg")).resolves.toMatchObject({ objectId: "0xprofile" });
    await expect(getActiveRun(client, "0xplayer", "0xpkg")).resolves.toMatchObject({ objectId: "0xlive" });
  });

  it("does not set a gas owner", () => {
    expect(startAndClimb(dep, profileId, sender).getData().gasData.owner).toBeNull();
    expect(new Transaction().getData().gasData.owner).toBeNull();
  });
});
