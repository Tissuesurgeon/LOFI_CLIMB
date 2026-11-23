import { Transaction } from "@mysten/sui/transactions";
import { cashOut, claimBadge, claimMission, climb, startAndClimb } from "./tx.js";
import type { Deployment } from "./ids.js";

export function restartAndClimb(
  dep: Deployment,
  profileId: string,
  sender: string,
  finishedRunId?: string,
): Transaction {
  const tx = new Transaction();
  tx.setSender(sender);
  if (finishedRunId) {
    tx.moveCall({
      target: `${dep.packageId}::run::cash_out`,
      arguments: [
        tx.object(dep.gameConfigId),
        tx.object(finishedRunId),
        tx.object(profileId),
        tx.object(dep.leaderboardId),
        tx.object.clock(),
      ],
    });
  }
  const run = tx.moveCall({
    target: `${dep.packageId}::run::start_run`,
    arguments: [tx.object(dep.gameConfigId), tx.object(profileId), tx.object.clock()],
  });
  tx.moveCall({
    target: `${dep.packageId}::run::climb`,
    arguments: [tx.object(dep.gameConfigId), run, tx.object.random()],
  });
  tx.transferObjects([run], sender);
  return tx;
}

export function cashOutAndClaim(
  dep: Deployment,
  runId: string,
  profileId: string,
  options: { missionIdxs?: number[]; badge?: boolean } = {},
): Transaction {
  const tx = cashOut(dep, runId, profileId);
  for (const idx of options.missionIdxs ?? []) {
    tx.moveCall({
      target: `${dep.packageId}::run::claim_mission`,
      arguments: [tx.object(dep.gameConfigId), tx.object(profileId), tx.pure.u64(idx), tx.object.clock()],
    });
  }
  if (options.badge) {
    tx.moveCall({
      target: `${dep.packageId}::profile::claim_badge_upgrade`,
      arguments: [tx.object(dep.badgeArtId), tx.object(profileId)],
    });
  }
  return tx;
}

export { claimBadge, claimMission, climb, startAndClimb };
