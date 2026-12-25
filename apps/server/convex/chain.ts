/** Everything that talks to Sui. Tests replace this module. */
import { env } from "./env";
import {
  DEPLOYED,
  loadDeployment,
  makeSuiClient,
  parsePrizeEvent,
  relist,
  removeFalse,
  settle,
  TESTNET_URL,
  type Deployment,
  type PrizeEvent,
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
  events: PrizeEvent[];
  cursor: string | null;
  more: boolean;
}

/** The next page of our events after `cursor`, oldest first. */
export async function readEvents(cursor: string | null): Promise<EventPage> {
  const dep = deployment();
  const page = await makeSuiClient(nodeUrl()).listEvents({
    filter: { emitModule: `${dep.packageId}::prize` },
    order: "ascending",
    limit: 50,
    ...(cursor ? { after: cursor } : dep.checkpoint ? { startCheckpoint: dep.checkpoint } : {}),
  });
  return {
    events: page.events.flatMap((e) => parsePrizeEvent(dep.packageId, e.eventType, e.json) ?? []),
    cursor: page.endCursor ?? cursor,
    more: page.hasNextPage,
  };
}

/** Our events in one finished transaction. */
export async function readTransaction(digest: string): Promise<PrizeEvent[]> {
  const dep = deployment();
  const result = await makeSuiClient(nodeUrl()).waitForTransaction({ digest, timeout: 15_000, include: { events: true } });
  return (result.Transaction?.events ?? []).flatMap((e) => parsePrizeEvent(dep.packageId, e.eventType, e.json) ?? []);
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

export function hasCheckerKey(): boolean {
  return Boolean(env("CHECKER_KEY"));
}

function build(dep: Deployment, call: CheckerCall): Transaction {
  if (call.kind === "remove") return removeFalse(dep, call.challenge, call.player);
  if (call.kind === "relist") return relist(dep, call.challenge, call.player);
  return settle(dep, call.challenge);
}

/**
 * Signs with the checker's own wallet, which only pays gas: anyone may make
 * these calls. Throws if the transaction fails.
 */
export async function send(call: CheckerCall): Promise<PrizeEvent[]> {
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
  return (result.Transaction.events ?? []).flatMap((e) => parsePrizeEvent(dep.packageId, e.eventType, e.json) ?? []);
}
