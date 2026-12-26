/** Everything that talks to Sui. Tests replace this module. */
import { env } from "./env";
import {
  challengeEntry,
  DEPLOYED,
  loadDeployment,
  makeSuiClient,
  parseChainEvent,
  relist,
  removeFalse,
  settle,
  TESTNET_URL,
  type ChainEvent,
  type Deployment,
} from "@lofi/sdk";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import type { Transaction } from "@mysten/sui/transactions";

/** The published testnet ids. The env overrides exist for a local network. */
export function deployment(): Deployment {
  return loadDeployment({
    ...DEPLOYED,
    ...(env("PACKAGE_ID") ? { packageId: env("PACKAGE_ID"), checkpoint: "" } : {}),
    ...(env("GAME_ID") ? { gameId: env("GAME_ID") } : {}),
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

/** The next page of one contract part's events after `cursor`, oldest first. */
export async function readEvents(cursor: string | null, module: "prize" | "game" = "prize"): Promise<EventPage> {
  const dep = deployment();
  const page = await makeSuiClient(nodeUrl()).listEvents({
    filter: { emitModule: `${dep.packageId}::${module}` },
    order: "ascending",
    limit: 50,
    ...(cursor ? { after: cursor } : dep.checkpoint ? { startCheckpoint: dep.checkpoint } : {}),
  });
  return {
    events: page.events.flatMap((e) => parseChainEvent(dep.packageId, e.eventType, e.json) ?? []),
    cursor: page.endCursor ?? cursor,
    more: page.hasNextPage,
  };
}

/** Our events in one finished transaction. */
export async function readTransaction(digest: string): Promise<ChainEvent[]> {
  const dep = deployment();
  const result = await makeSuiClient(nodeUrl()).waitForTransaction({ digest, timeout: 15_000, include: { events: true } });
  return (result.Transaction?.events ?? []).flatMap((e) => parseChainEvent(dep.packageId, e.eventType, e.json) ?? []);
}

export interface Rank {
  player: string;
  points: number;
}

/** The contract's own order for a challenge. */
export async function readRanks(challenge: string): Promise<Rank[]> {
  const { object } = await makeSuiClient(nodeUrl()).getObject({ objectId: challenge, include: { json: true } });
  const ranks = (object.json as { ranks?: { player?: string; points?: string }[] } | null)?.ranks;
  if (!Array.isArray(ranks)) throw new Error("the challenge object has no ranks");
  return ranks.map((rank) => ({ player: rank.player ?? "", points: Number(rank.points) }));
}

export type CheckerCall =
  | { kind: "remove"; challenge: string; player: string }
  | { kind: "relist"; challenge: string; player: string }
  | { kind: "settle"; challenge: string };

/** Takes a false ranked run off the contract's weekly board. */
export interface RankedCall {
  kind: "ranked";
  player: string;
}

export function hasCheckerKey(): boolean {
  return Boolean(env("CHECKER_KEY"));
}

/** What the checker's wallet holds, in MIST. */
export async function checkerBalance(): Promise<bigint> {
  const owner = Ed25519Keypair.fromSecretKey(env("CHECKER_KEY") ?? "").toSuiAddress();
  return BigInt((await makeSuiClient(nodeUrl()).getBalance({ owner })).balance.balance);
}

function build(dep: Deployment, call: CheckerCall | RankedCall): Transaction {
  if (call.kind === "ranked") return challengeEntry(dep, call.player);
  if (call.kind === "remove") return removeFalse(dep, call.challenge, call.player);
  if (call.kind === "relist") return relist(dep, call.challenge, call.player);
  return settle(dep, call.challenge);
}

/**
 * Signs with the checker's own wallet, which only pays gas: anyone may make
 * these calls. Throws if the transaction fails.
 */
export async function send(call: CheckerCall | RankedCall): Promise<ChainEvent[]> {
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
  return (result.Transaction.events ?? []).flatMap((e) => parseChainEvent(dep.packageId, e.eventType, e.json) ?? []);
}
