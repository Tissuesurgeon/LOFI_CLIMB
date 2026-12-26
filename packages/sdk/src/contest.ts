/** Daily and weekly paid rounds: limits, transactions and events of `lofi_jump::contest`. */
import { Transaction } from "@mysten/sui/transactions";
import { hexOf, list, num, str, type Json } from "./eventJson.js";
import type { Deployment } from "./ids.js";

/** In the order the contract numbers them. */
export const ROUND_KINDS = ["daily", "weekly"] as const;
export type RoundKind = (typeof ROUND_KINDS)[number];

/** The limits `contest.move` enforces. */
export const CONTEST_LIMITS = {
  minFeeMist: 50_000_000n,
  maxFeeMist: 50_000_000_000n,
  treasuryPercent: 10,
  maxWinners: 5,
  /** From start to save. */
  maxRunMs: 10 * 60_000,
  joinCloseMs: 15 * 60_000,
  boardSize: 50,
} as const;

/** How many players win: half of those who paid, at least one and at most five. */
export function winners(players: number): number {
  return Math.min(CONTEST_LIMITS.maxWinners, Math.max(1, Math.floor(players / 2)));
}

/** Percent of the prize for each place, by number of paid places. */
export const SPLITS: Record<number, readonly number[]> = {
  1: [100],
  2: [60, 40],
  3: [50, 30, 20],
  4: [38, 26, 20, 16],
  5: [35, 22, 18, 13, 12],
};

export interface Payout {
  treasury: bigint;
  /** For each place, best first. The places add up to the rest of the fees. */
  places: bigint[];
}

/**
 * What `settle` would pay with this many players, or null when the fees go back
 * instead. `scored` lowers the number of places when too few players have a score.
 */
export function payout(feeMist: bigint, players: number, scored: number = players): Payout | null {
  if (players < 2 || scored < 1) return null;
  const pot = feeMist * BigInt(players);
  const treasury = (pot * BigInt(CONTEST_LIMITS.treasuryPercent)) / 100n;
  const prize = pot - treasury;
  const places = SPLITS[Math.min(winners(players), scored)]!.map((share) => (prize * BigInt(share)) / 100n);
  places[0]! += prize - places.reduce((a, b) => a + b, 0n);
  return { treasury, places };
}

const target = (dep: Deployment, fn: string) => `${dep.packageId}::contest::${fn}` as const;

export function openRound(dep: Deployment, kind: RoundKind): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: target(dep, "open_round"),
    arguments: [tx.object(dep.arenaId), tx.object(dep.gameId), tx.pure.u8(ROUND_KINDS.indexOf(kind)), tx.object.clock()],
  });
  return tx;
}

function addStart(tx: Transaction, dep: Deployment, round: string): Transaction {
  tx.moveCall({ target: target(dep, "start_run"), arguments: [tx.object(round), tx.object.random(), tx.object.clock()] });
  return tx;
}

/** Pays the entry fee and starts the first run, so the wallet asks once. */
export function joinRound(dep: Deployment, round: string, feeMist: bigint): Transaction {
  const tx = new Transaction();
  const [coin] = tx.splitCoins(tx.gas, [feeMist]);
  tx.moveCall({ target: target(dep, "join"), arguments: [tx.object(round), tx.object(dep.gameId), coin!, tx.object.clock()] });
  return addStart(tx, dep, round);
}

/** Starts another run of a round already paid for. */
export function startRun(dep: Deployment, round: string): Transaction {
  return addStart(new Transaction(), dep, round);
}

export interface RunClaim {
  round: string;
  attemptId: string;
  log: Uint8Array;
  points: number;
  ticks: number;
}

export function submitRun(dep: Deployment, claim: RunClaim): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: target(dep, "submit_run"),
    arguments: [
      tx.object(claim.round),
      tx.object(claim.attemptId),
      tx.pure.vector("u8", claim.log),
      tx.pure.u64(claim.points),
      tx.pure.u64(claim.ticks),
      tx.object.clock(),
    ],
  });
  return tx;
}

export function removeFalse(dep: Deployment, round: string, player: string): Transaction {
  const tx = new Transaction();
  tx.moveCall({ target: target(dep, "remove_false"), arguments: [tx.object(round), tx.pure.address(player), tx.object.clock()] });
  return tx;
}

export function relist(dep: Deployment, round: string, player: string): Transaction {
  const tx = new Transaction();
  tx.moveCall({ target: target(dep, "relist"), arguments: [tx.object(round), tx.pure.address(player)] });
  return tx;
}

export function settle(dep: Deployment, round: string): Transaction {
  const tx = new Transaction();
  tx.moveCall({ target: target(dep, "settle"), arguments: [tx.object(round), tx.object.clock()] });
  return tx;
}

export function refund(dep: Deployment, round: string, player: string): Transaction {
  const tx = new Transaction();
  tx.moveCall({ target: target(dep, "refund"), arguments: [tx.object(round), tx.pure.address(player)] });
  return tx;
}

/** Only the price setter's wallet can send this. Rounds already open keep their fee. */
export function setFee(dep: Deployment, feeMist: bigint): Transaction {
  const tx = new Transaction();
  tx.moveCall({ target: target(dep, "set_fee"), arguments: [tx.object(dep.arenaId), tx.pure.u64(feeMist)] });
  return tx;
}

// === Events ===

export type ChainEvent =
  | {
      kind: "opened";
      round: string;
      type: RoundKind;
      index: number;
      feeMist: string;
      modifier: number;
      params: number[];
      runs: number;
      joinUntilMs: number;
      endMs: number;
      checkUntilMs: number;
    }
  | { kind: "joined"; round: string; player: string; players: number }
  | { kind: "started"; round: string; attemptId: string; player: string; seed: string; number: number }
  | {
      kind: "saved";
      round: string;
      attemptId: string;
      player: string;
      seed: string;
      points: number;
      ticks: number;
      savedMs: number;
      /** Place of the player's best entry, 0 if off the board. */
      rank: number;
      logHex: string;
    }
  | { kind: "removed"; round: string; player: string; replayedPoints: number; checkUntilMs: number }
  | { kind: "relisted"; round: string; player: string }
  | { kind: "settled"; round: string; players: string[]; amounts: string[]; treasury: string; refunding: boolean }
  | { kind: "refunded"; round: string; player: string };

/** Reads one of our events, or null for any other event. The package must be ours. */
export function parseChainEvent(originalId: string, eventType: string, json: Json | null | undefined): ChainEvent | null {
  const prefix = `${originalId}::contest::`;
  if (!json || !eventType.startsWith(prefix)) return null;
  const round = str(json.round);
  const player = str(json.player);
  switch (eventType.slice(prefix.length)) {
    case "RoundOpened": {
      const type = ROUND_KINDS[num(json.kind)];
      if (!type) return null;
      return {
        kind: "opened",
        round,
        type,
        index: num(json.index),
        feeMist: str(json.fee),
        modifier: num(json.modifier),
        params: list(json.params).map(num),
        runs: num(json.runs),
        joinUntilMs: num(json.join_until_ms),
        endMs: num(json.end_ms),
        checkUntilMs: num(json.check_until_ms),
      };
    }
    case "Joined":
      return { kind: "joined", round, player, players: num(json.players) };
    case "RunStarted":
      return { kind: "started", round, attemptId: str(json.attempt_id), player, seed: str(json.seed), number: num(json.number) };
    case "RunSaved":
      return {
        kind: "saved",
        round,
        attemptId: str(json.attempt_id),
        player,
        seed: str(json.seed),
        points: num(json.points),
        ticks: num(json.ticks),
        savedMs: num(json.saved_ms),
        rank: num(json.rank),
        logHex: hexOf(json.log),
      };
    case "FalseRemoved":
      return { kind: "removed", round, player, replayedPoints: num(json.replayed_points), checkUntilMs: num(json.check_until_ms) };
    case "Relisted":
      return { kind: "relisted", round, player };
    case "RoundSettled":
      return {
        kind: "settled",
        round,
        players: list(json.players).map(str),
        amounts: list(json.amounts).map(str),
        treasury: str(json.treasury),
        refunding: json.refunding === true,
      };
    case "Refunded":
      return { kind: "refunded", round, player };
    default:
      return null;
  }
}
