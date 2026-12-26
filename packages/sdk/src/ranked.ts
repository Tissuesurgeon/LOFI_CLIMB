/** Weekly ranked runs: transactions and events of `lofi_jump::game`. */
import { Transaction } from "@mysten/sui/transactions";
import { hexOf, num, str, type Json } from "./eventJson.js";
import type { Deployment } from "./ids.js";
import { parsePrizeEvent, type PrizeEvent } from "./prize.js";

/** The limits `game.move` enforces. */
export const RANKED_LIMITS = {
  boardSize: 50,
  /** Points added to the score when the run meets the week's objective. */
  objectiveBonus: 500,
} as const;

const target = (dep: Deployment, fn: string) => `${dep.packageId}::game::${fn}` as const;

export function startRanked(dep: Deployment): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: target(dep, "start_ranked"),
    arguments: [tx.object(dep.gameId), tx.object.random(), tx.object.clock()],
  });
  return tx;
}

export interface RunClaim {
  run: string;
  log: Uint8Array;
  points: number;
  ticks: number;
  objectiveMet: boolean;
}

export function submitRun(dep: Deployment, claim: RunClaim): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: target(dep, "submit_run"),
    arguments: [
      tx.object(dep.gameId),
      tx.object(claim.run),
      tx.pure.vector("u8", claim.log),
      tx.pure.u64(claim.points),
      tx.pure.u64(claim.ticks),
      tx.pure.bool(claim.objectiveMet),
      tx.object.clock(),
    ],
  });
  return tx;
}

/** Replays `player`'s entry on chain and removes it if the claim is false. Aborts on an honest one. */
export function challengeEntry(dep: Deployment, player: string): Transaction {
  const tx = new Transaction();
  tx.moveCall({ target: target(dep, "challenge"), arguments: [tx.object(dep.gameId), tx.pure.address(player)] });
  return tx;
}

// === Events ===

export type RankedEvent =
  | { kind: "week"; week: number; modifier: number; objective: number }
  | { kind: "rankedStarted"; run: string; player: string; week: number; seed: string; modifier: number }
  | {
      kind: "rankedSaved";
      run: string;
      player: string;
      week: number;
      seed: string;
      points: number;
      ticks: number;
      objectiveMet: boolean;
      /** `points`, plus the bonus if the objective was claimed. */
      score: number;
      /** False when the run's week was already over: recorded, not ranked. */
      credited: boolean;
      /** Place of the player's best entry, 0 if off the board. */
      rank: number;
      logHex: string;
    }
  | { kind: "rankedRemoved"; player: string; week: number };

/** Reads one of our ranked events, or null for any other event. */
export function parseRankedEvent(packageId: string, eventType: string, json: Json | null | undefined): RankedEvent | null {
  const prefix = `${packageId}::game::`;
  if (!json || !eventType.startsWith(prefix)) return null;
  const player = str(json.player);
  const week = num(json.week);
  switch (eventType.slice(prefix.length)) {
    case "WeekStarted":
      return { kind: "week", week, modifier: num(json.modifier), objective: num(json.objective) };
    case "RunStarted":
      return { kind: "rankedStarted", run: str(json.run), player, week, seed: str(json.seed), modifier: num(json.modifier) };
    case "RunSubmitted":
      return {
        kind: "rankedSaved",
        run: str(json.run),
        player,
        week,
        seed: str(json.seed),
        points: num(json.points),
        ticks: num(json.ticks),
        objectiveMet: json.objective_met === true,
        score: num(json.score),
        credited: json.credited === true,
        rank: num(json.rank),
        logHex: hexOf(json.log),
      };
    case "EntryRemoved":
      return { kind: "rankedRemoved", player, week };
    default:
      return null;
  }
}

export type ChainEvent = PrizeEvent | RankedEvent;

/** Reads any event of ours, or null. */
export function parseChainEvent(packageId: string, eventType: string, json: Json | null | undefined): ChainEvent | null {
  return parsePrizeEvent(packageId, eventType, json) ?? parseRankedEvent(packageId, eventType, json);
}
