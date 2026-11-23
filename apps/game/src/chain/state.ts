import { estimateRunCost } from "@lofi/sdk";

export interface ClimbState {
  profileId: string | null;
  activeRunId: string | null;
  bestLedge: number;
  runsLeft: number;
  streak: number;
  season: number;
  balanceMist: bigint;
  paused: boolean;
}

export const emptyState = (): ClimbState => ({
  profileId: null,
  activeRunId: null,
  bestLedge: 0,
  runsLeft: 3,
  streak: 0,
  season: 1,
  balanceMist: 0n,
  paused: false,
});

export function minimumBalanceMist(): bigint {
  return estimateRunCost(8).mist * 20n;
}

export function needsTestnetSui(balanceMist: bigint): boolean {
  return balanceMist < minimumBalanceMist();
}
