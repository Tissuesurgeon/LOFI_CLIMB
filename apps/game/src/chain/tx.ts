import { climbedEvents, type ChainEvent } from "@lofi/sdk";
import type { Transaction } from "@mysten/sui/transactions";

export type SendOutcome =
  | { kind: "ok"; digest: string; events: ChainEvent[] }
  | { kind: "rejected" }
  | { kind: "needs-testnet-sui" }
  | { kind: "failed"; message: string };

export function classifySendError(error: unknown): Exclude<SendOutcome, { kind: "ok" }> {
  const message = error instanceof Error ? error.message : "The step did not land";
  if (/reject|denied/i.test(message)) return { kind: "rejected" };
  if (/insufficient gas/i.test(message)) return { kind: "needs-testnet-sui" };
  return { kind: "failed", message };
}

export interface SignedTx {
  bytes: string;
  signature: string;
}

export interface ClimbClient {
  executeTransaction(input: {
    transaction: string;
    signatures: string[];
    include: { events: boolean; effects: boolean };
  }): Promise<{ digest?: string; events?: ChainEvent[] } | { FailedTransaction?: { status?: { error?: string } } }>;
}

/**
 * The player signs, then we execute with events included.
 * dApp Kit's signAndExecuteTransaction result has effects and no events.
 * VERIFY: SignedTransaction field names (bytes, signature) against the wallet result.
 */
export async function sendClimb(
  transaction: Transaction,
  sign: (transaction: Transaction) => Promise<SignedTx>,
  client: ClimbClient,
): Promise<SendOutcome> {
  let signed: SignedTx;
  try {
    signed = await sign(transaction);
  } catch (error) {
    return classifySendError(error);
  }
  try {
    const result = await client.executeTransaction({
      transaction: signed.bytes,
      signatures: [signed.signature],
      include: { events: true, effects: true },
    });
    if ("FailedTransaction" in result && result.FailedTransaction) {
      return classifySendError(new Error(result.FailedTransaction.status?.error ?? "failed"));
    }
    const events = "events" in result && result.events ? result.events : [];
    return { kind: "ok", digest: "digest" in result && result.digest ? result.digest : "", events };
  } catch (error) {
    return classifySendError(error);
  }
}

export function climbedFrom(outcome: SendOutcome) {
  return outcome.kind === "ok" ? climbedEvents(outcome.events) : [];
}
