/** Everything that talks to Sui. Tests replace this module. */
import { env } from "./env";
import {
  DEPLOYED,
  loadDeployment,
  makeSuiClient,
  openRound,
  parseChainEvent,
  refund,
  relist,
  removeFalse,
  setFee,
  settle,
  TESTNET_URL,
  type ChainEvent,
  type Deployment,
  type RoundKind,
} from "@lofi/sdk";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import type { Transaction } from "@mysten/sui/transactions";

/** The published testnet ids. The env overrides exist for a local network. */
export function deployment(): Deployment {
  return loadDeployment({
    ...DEPLOYED,
    ...(env("PACKAGE_ID") ? { packageId: env("PACKAGE_ID"), originalId: env("ORIGINAL_ID") ?? "", checkpoint: "" } : {}),
    ...(env("GAME_ID") ? { gameId: env("GAME_ID") } : {}),
    ...(env("ARENA_ID") ? { arenaId: env("ARENA_ID") } : {}),
  });
}

/** False until the contract is published: the jobs then have nothing to do. */
export function hasContract(): boolean {
  return Boolean(env("PACKAGE_ID") || DEPLOYED.packageId);
}

export function nodeUrl(): string {
  return env("SUI_URL") || TESTNET_URL;
}

export interface EventPage {
  events: ChainEvent[];
  cursor: string | null;
  more: boolean;
}

/** The next page of our events after `cursor`, oldest first. */
export async function readEvents(cursor: string | null): Promise<EventPage> {
  const dep = deployment();
  const page = await makeSuiClient(nodeUrl()).listEvents({
    // By type, because after an upgrade the emitting package changes and the type does not.
    filter: { eventType: `${dep.originalId}::contest` },
    order: "ascending",
    limit: 50,
    ...(cursor ? { after: cursor } : dep.checkpoint ? { startCheckpoint: dep.checkpoint } : {}),
  });
  return {
    events: page.events.flatMap((e) => parseChainEvent(dep.originalId, e.eventType, e.json) ?? []),
    cursor: page.endCursor ?? cursor,
    more: page.hasNextPage,
  };
}

/** Our events in one finished transaction. */
export async function readTransaction(digest: string): Promise<ChainEvent[]> {
  const dep = deployment();
  const result = await makeSuiClient(nodeUrl()).waitForTransaction({ digest, timeout: 15_000, include: { events: true } });
  return (result.Transaction?.events ?? []).flatMap((e) => parseChainEvent(dep.originalId, e.eventType, e.json) ?? []);
}

export interface Rank {
  player: string;
  points: number;
}

/** The contract's own order for a round. */
export async function readRanks(round: string): Promise<Rank[]> {
  const { object } = await makeSuiClient(nodeUrl()).getObject({ objectId: round, include: { json: true } });
  const ranks = (object.json as { ranks?: { player?: string; points?: string }[] } | null)?.ranks;
  if (!Array.isArray(ranks)) throw new Error("the round object has no ranks");
  return ranks.map((rank) => ({ player: rank.player ?? "", points: Number(rank.points) }));
}

/** The entry fee of the next round to open, in MIST. */
export async function readFee(): Promise<bigint> {
  const { object } = await makeSuiClient(nodeUrl()).getObject({ objectId: deployment().arenaId, include: { json: true } });
  const fee = (object.json as { fee?: string } | null)?.fee;
  if (!fee) throw new Error("the arena object has no fee");
  return BigInt(fee);
}

export type RoundCall =
  | { kind: "remove"; round: string; player: string }
  | { kind: "relist"; round: string; player: string }
  | { kind: "settle"; round: string }
  | { kind: "refund"; round: string; player: string };

export type CheckerCall = RoundCall | { kind: "open"; type: RoundKind } | { kind: "fee"; mist: bigint };

export function hasCheckerKey(): boolean {
  return Boolean(env("CHECKER_KEY"));
}

function build(dep: Deployment, call: CheckerCall): Transaction {
  switch (call.kind) {
    case "open":
      return openRound(dep, call.type);
    case "fee":
      return setFee(dep, call.mist);
    case "remove":
      return removeFalse(dep, call.round, call.player);
    case "relist":
      return relist(dep, call.round, call.player);
    case "refund":
      return refund(dep, call.round, call.player);
    case "settle":
      return settle(dep, call.round);
  }
}

/**
 * Signs with the checker's own wallet. Anyone may make these calls, except
 * changing the fee of later rounds, which the contract keeps within limits.
 * Throws if the transaction fails.
 */
export async function send(call: CheckerCall): Promise<ChainEvent[]> {
  const dep = deployment();
  const signer = Ed25519Keypair.fromSecretKey(env("CHECKER_KEY") ?? "");
  const client = makeSuiClient(nodeUrl());
  const result = await client.signAndExecuteTransaction({
    signer,
    transaction: build(dep, call),
    include: { events: true },
  });
  if (result.FailedTransaction) throw new Error(result.FailedTransaction.status.error?.message ?? "the transaction failed");
  await client.waitForTransaction({ digest: result.Transaction.digest, timeout: 15_000 });
  return (result.Transaction.events ?? []).flatMap((e) => parseChainEvent(dep.originalId, e.eventType, e.json) ?? []);
}
