import { Transaction } from "@mysten/sui/transactions";
import type { Deployment } from "./ids.js";

function target(dep: Deployment, module: string, fn: string): `${string}::${string}::${string}` {
  return `${dep.packageId}::${module}::${fn}`;
}

export function createProfile(dep: Deployment): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: target(dep, "profile", "create_profile"),
    arguments: [tx.object(dep.registryId), tx.object(dep.badgeArtId), tx.object.clock()],
  });
  return tx;
}

/** One approval: open a run, take the first step, and return the run to the player. */
export function startAndClimb(dep: Deployment, profileId: string, sender: string): Transaction {
  const tx = new Transaction();
  tx.setSender(sender);
  const run = tx.moveCall({
    target: target(dep, "run", "start_run"),
    arguments: [tx.object(dep.gameConfigId), tx.object(profileId), tx.object.clock()],
  });
  tx.moveCall({
    target: target(dep, "run", "climb"),
    arguments: [tx.object(dep.gameConfigId), run, tx.object.random()],
  });
  tx.transferObjects([run], sender);
  return tx;
}

export function climb(dep: Deployment, runId: string): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: target(dep, "run", "climb"),
    arguments: [tx.object(dep.gameConfigId), tx.object(runId), tx.object.random()],
  });
  return tx;
}

export function cashOut(dep: Deployment, runId: string, profileId: string): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: target(dep, "run", "cash_out"),
    arguments: [
      tx.object(dep.gameConfigId),
      tx.object(runId),
      tx.object(profileId),
      tx.object(dep.leaderboardId),
      tx.object.clock(),
    ],
  });
  return tx;
}

export function claimMission(dep: Deployment, profileId: string, idx: number): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: target(dep, "run", "claim_mission"),
    arguments: [tx.object(dep.gameConfigId), tx.object(profileId), tx.pure.u64(idx), tx.object.clock()],
  });
  return tx;
}

export function claimBadge(dep: Deployment, profileId: string): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: target(dep, "profile", "claim_badge_upgrade"),
    arguments: [tx.object(dep.badgeArtId), tx.object(profileId)],
  });
  return tx;
}

export function rollSeason(dep: Deployment): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: target(dep, "leaderboard", "roll_season"),
    arguments: [tx.object(dep.gameConfigId), tx.object(dep.leaderboardId), tx.object.clock()],
  });
  return tx;
}
