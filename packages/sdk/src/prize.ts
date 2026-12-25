/** Prize challenges: limits, transactions and events of `lofi_jump::prize`. */
import { fromBase64 } from "@mysten/sui/utils";
import { Transaction } from "@mysten/sui/transactions";
import type { Deployment } from "./ids.js";

/** The limits `prize.move` enforces. */
export const PRIZE_LIMITS = {
  minPrizeMist: 10_000_000n,
  maxTitleBytes: 60,
  maxPlaces: 5,
  maxTries: 20,
  minOpenMs: 5 * 60_000,
  maxOpenMs: 30 * 86_400_000,
  minCheckMs: 10 * 60_000,
  maxCheckMs: 7 * 86_400_000,
  maxTicks: 7_200,
  /** From start to save. */
  maxTryMs: 10 * 60_000,
  boardSize: 50,
} as const;

/** Percent for each place, by number of paid places. */
export const SPLITS: Record<number, readonly number[]> = {
  1: [100],
  2: [70, 30],
  3: [60, 30, 10],
  4: [45, 30, 15, 10],
  5: [40, 25, 15, 12, 8],
};

export interface NewChallenge {
  title: string;
  prizeMist: bigint;
  split: readonly number[];
  modifier: number;
  tries: number;
  endMs: number;
  checkMs: number;
}

/** What `prize::create` would refuse, or null. Checked before the wallet opens. */
export function challengeProblem(c: NewChallenge, nowMs: number): "title" | "prize" | "split" | "tries" | "time" | null {
  const L = PRIZE_LIMITS;
  const bytes = new TextEncoder().encode(c.title).length;
  if (c.title.trim() === "" || bytes > L.maxTitleBytes) return "title";
  if (c.prizeMist < L.minPrizeMist) return "prize";
  const falling = c.split.every((share, i) => share > 0 && (i === 0 || share <= c.split[i - 1]!));
  if (c.split.length < 1 || c.split.length > L.maxPlaces || !falling || c.split.reduce((a, b) => a + b, 0) !== 100) return "split";
  if (!Number.isInteger(c.tries) || c.tries < 1 || c.tries > L.maxTries) return "tries";
  const open = c.endMs - nowMs;
  if (open < L.minOpenMs || open > L.maxOpenMs || c.checkMs < L.minCheckMs || c.checkMs > L.maxCheckMs) return "time";
  return null;
}

/** What each place gets, the way `settle` works it out: first place takes the rounding. */
export function shares(prizeMist: bigint, split: readonly number[]): bigint[] {
  const out = split.map((share) => (prizeMist * BigInt(share)) / 100n);
  const left = prizeMist - out.reduce((a, b) => a + b, 0n);
  if (out.length > 0) out[0]! += left;
  return out;
}

const target = (dep: Deployment, fn: string) => `${dep.packageId}::prize::${fn}` as const;

export function createChallenge(dep: Deployment, c: NewChallenge): Transaction {
  const tx = new Transaction();
  const [coin] = tx.splitCoins(tx.gas, [c.prizeMist]);
  tx.moveCall({
    target: target(dep, "create"),
    arguments: [
      tx.object(dep.gameId),
      coin!,
      tx.pure.string(c.title),
      tx.pure.vector("u64", [...c.split]),
      tx.pure.u64(c.modifier),
      tx.pure.u64(c.tries),
      tx.pure.u64(c.endMs),
      tx.pure.u64(c.checkMs),
      tx.object.clock(),
    ],
  });
  return tx;
}

export function cancelChallenge(dep: Deployment, challenge: string): Transaction {
  const tx = new Transaction();
  tx.moveCall({ target: target(dep, "cancel"), arguments: [tx.object(challenge)] });
  return tx;
}

export function startTry(dep: Deployment, challenge: string): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: target(dep, "start_try"),
    arguments: [tx.object(challenge), tx.object(dep.gameId), tx.object.random(), tx.object.clock()],
  });
  return tx;
}

export interface TryClaim {
  challenge: string;
  tryId: string;
  log: Uint8Array;
  points: number;
  ticks: number;
}

export function submitTry(dep: Deployment, claim: TryClaim): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: target(dep, "submit_try"),
    arguments: [
      tx.object(claim.challenge),
      tx.object(claim.tryId),
      tx.pure.vector("u8", claim.log),
      tx.pure.u64(claim.points),
      tx.pure.u64(claim.ticks),
      tx.object.clock(),
    ],
  });
  return tx;
}

export function removeFalse(dep: Deployment, challenge: string, player: string): Transaction {
  const tx = new Transaction();
  tx.moveCall({
    target: target(dep, "remove_false"),
    arguments: [tx.object(challenge), tx.pure.address(player), tx.object.clock()],
  });
  return tx;
}

export function relist(dep: Deployment, challenge: string, player: string): Transaction {
  const tx = new Transaction();
  tx.moveCall({ target: target(dep, "relist"), arguments: [tx.object(challenge), tx.pure.address(player)] });
  return tx;
}

export function settle(dep: Deployment, challenge: string): Transaction {
  const tx = new Transaction();
  tx.moveCall({ target: target(dep, "settle"), arguments: [tx.object(challenge), tx.object.clock()] });
  return tx;
}

// === Events ===

export type PrizeEvent =
  | {
      kind: "created";
      challenge: string;
      creator: string;
      title: string;
      prizeMist: string;
      split: number[];
      modifier: number;
      params: number[];
      tries: number;
      endMs: number;
      checkUntilMs: number;
    }
  | { kind: "started"; challenge: string; tryId: string; player: string; seed: string; number: number }
  | {
      kind: "submitted";
      challenge: string;
      tryId: string;
      player: string;
      seed: string;
      points: number;
      ticks: number;
      savedMs: number;
      /** Place of the player's best entry, 0 if off the board. */
      rank: number;
      logHex: string;
    }
  | { kind: "removed"; challenge: string; player: string; replayedPoints: number; checkUntilMs: number }
  | { kind: "relisted"; challenge: string; player: string }
  | { kind: "settled"; challenge: string; players: string[]; amounts: string[]; returned: string }
  | { kind: "cancelled"; challenge: string };

type Json = Record<string, unknown>;

const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const num = (v: unknown) => Number(str(v));
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** A `vector<u8>` comes as base64 text or as a list of numbers, depending on the node. */
function hexOf(v: unknown): string {
  const bytes = typeof v === "string" ? fromBase64(v) : Uint8Array.from(list(v).map(num));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Reads one of our events, or null for any other event. The package must be ours. */
export function parsePrizeEvent(packageId: string, eventType: string, json: Json | null | undefined): PrizeEvent | null {
  const prefix = `${packageId}::prize::`;
  if (!json || !eventType.startsWith(prefix)) return null;
  const challenge = str(json.challenge);
  const player = str(json.player);
  switch (eventType.slice(prefix.length)) {
    case "ChallengeCreated":
      return {
        kind: "created",
        challenge,
        creator: str(json.creator),
        title: str(json.title),
        prizeMist: str(json.prize),
        split: list(json.split).map(num),
        modifier: num(json.modifier),
        params: list(json.params).map(num),
        tries: num(json.tries),
        endMs: num(json.end_ms),
        checkUntilMs: num(json.check_until_ms),
      };
    case "TryStarted":
      return { kind: "started", challenge, tryId: str(json.try_id), player, seed: str(json.seed), number: num(json.number) };
    case "TrySubmitted":
      return {
        kind: "submitted",
        challenge,
        tryId: str(json.try_id),
        player,
        seed: str(json.seed),
        points: num(json.points),
        ticks: num(json.ticks),
        savedMs: num(json.saved_ms),
        rank: num(json.rank),
        logHex: hexOf(json.log),
      };
    case "FalseRemoved":
      return {
        kind: "removed",
        challenge,
        player,
        replayedPoints: num(json.replayed_points),
        checkUntilMs: num(json.check_until_ms),
      };
    case "Relisted":
      return { kind: "relisted", challenge, player };
    case "ChallengeSettled":
      return {
        kind: "settled",
        challenge,
        players: list(json.players).map(str),
        amounts: list(json.amounts).map(str),
        returned: str(json.returned),
      };
    case "ChallengeCancelled":
      return { kind: "cancelled", challenge };
    default:
      return null;
  }
}
