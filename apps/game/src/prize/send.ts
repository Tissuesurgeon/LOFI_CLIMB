/** Signs with the player's wallet, waits for the result, and tells the server to read it. */
import { makeSuiClient, parseChainEvent, type ChainEvent, type Deployment } from "@lofi/sdk";
import type { Transaction } from "@mysten/sui/transactions";
import type { dAppKit as Kit } from "../chain/dappkit.js";

export interface PrizeConfig extends Deployment {
  /** The Sui node the server reads from. */
  url: string;
}

/** The contract's current week and objective, for when the server has not read them yet. */
export async function readWeek(config: PrizeConfig): Promise<{ week: number; objective: number }> {
  const { object } = await makeSuiClient(config.url).getObject({ objectId: config.gameId, include: { json: true } });
  const game = object.json as { week?: string; objective?: string } | null;
  return { week: Number(game?.week), objective: Number(game?.objective) };
}

export async function sendPrize(
  kit: typeof Kit,
  config: PrizeConfig,
  transaction: Transaction,
  refresh: (digest: string) => Promise<unknown>,
): Promise<ChainEvent[]> {
  const sent = await kit.signAndExecuteTransaction({ transaction });
  if (sent.FailedTransaction) throw new Error(sent.FailedTransaction.status.error?.message ?? "failed");
  const digest = sent.Transaction.digest;
  const done = await makeSuiClient(config.url).waitForTransaction({ digest, include: { events: true } });
  // The board follows live. If this fails, the server's own read brings it within a minute.
  await refresh(digest).catch(() => undefined);
  return (done.Transaction?.events ?? []).flatMap((e) => parseChainEvent(config.packageId, e.eventType, e.json) ?? []);
}
