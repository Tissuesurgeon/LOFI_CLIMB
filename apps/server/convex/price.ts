/**
 * Keeps the entry fee near 2 US dollars. Off unless the `PRICE_MODE` setting is
 * "usd": on testnet the fee stays at the small test price the contract starts with.
 */
import { CONTEST_LIMITS } from "@lofi/sdk";
import { internalAction } from "./_generated/server";
import { hasCheckerKey, hasContract, readFee, send } from "./chain";
import { env } from "./env";

const ENTRY_USD = 2;
/** Two sources further apart than this are not trusted. */
const MAX_APART = 0.05;
/** Smaller moves are not worth a transaction. */
const MIN_MOVE = 0.01;
const STEP_MIST = 10_000_000n;

export const followsDollar = () => env("PRICE_MODE") === "usd";

const SOURCES = [
  { url: "https://api.coinbase.com/v2/prices/SUI-USD/spot", read: (json: any) => Number(json?.data?.amount) },
  { url: "https://api.kraken.com/0/public/Ticker?pair=SUIUSD", read: (json: any) => Number(json?.result?.SUIUSD?.c?.[0]) },
];

/** The fee in MIST, to the nearest 0.01 SUI, or null when the two prices cannot be trusted. */
export function feeFor(prices: readonly number[]): bigint | null {
  if (prices.length < 2 || !prices.every((price) => Number.isFinite(price) && price > 0)) return null;
  const [low, high] = [Math.min(...prices), Math.max(...prices)];
  if (high / low - 1 > MAX_APART) return null;
  const mist = BigInt(Math.round((ENTRY_USD / ((low + high) / 2)) * 100)) * STEP_MIST;
  if (mist < CONTEST_LIMITS.minFeeMist || mist > CONTEST_LIMITS.maxFeeMist) return null;
  return mist;
}

async function read(source: (typeof SOURCES)[number]): Promise<number> {
  try {
    const response = await fetch(source.url);
    return response.ok ? source.read(await response.json()) : NaN;
  } catch {
    return NaN;
  }
}

/** Sets the fee of the rounds opened from now on. Without a price to trust, the last fee stays. */
export const update = internalAction({
  args: {},
  handler: async (): Promise<string> => {
    if (!followsDollar() || !hasContract() || !hasCheckerKey()) return "off";
    const mist = feeFor(await Promise.all(SOURCES.map(read)));
    if (mist === null) {
      console.error("no SUI price to trust, so the entry fee stays as it is");
      return "no price";
    }
    const now = await readFee();
    const move = Math.abs(Number(mist - now)) / Number(now);
    if (move < MIN_MOVE) return "unchanged";
    await send({ kind: "fee", mist });
    return "changed";
  },
});
