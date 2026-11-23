import { verifyPersonalMessageSignature } from "@mysten/sui/verify";

const ADDRESS = /^0x[0-9a-fA-F]{64}$/;

export function isSuiAddress(value: string): boolean {
  return ADDRESS.test(value);
}

export function linkMessage(input: {
  host: string;
  tgId: string;
  address: string;
  nonce: string;
  issuedAt: string;
  expiresAt: string;
}): string {
  return [
    "Lofi's Climb wants you to link this Sui account to your Telegram player.",
    "",
    `Domain: ${input.host}`,
    `Telegram ID: ${input.tgId}`,
    `Address: ${input.address}`,
    "Network: sui:testnet",
    `Nonce: ${input.nonce}`,
    `Issued at: ${input.issuedAt}`,
    `Expires at: ${input.expiresAt}`,
  ].join("\n");
}

/**
 * Ed25519 signatures are checked locally. A zkLogin signature (Slush social login)
 * cannot be checked that way, so it is sent to the testnet node.
 * VERIFY: this fallback has not been exercised with a real Slush zkLogin account.
 */
export async function verifyLinkSignature(message: string, signature: string, address: string): Promise<void> {
  try {
    await verifyPersonalMessageSignature(message, signature, { offline: true, address });
  } catch (error) {
    const text = error instanceof Error ? error.message : "";
    if (!text.includes("zkLogin")) throw error;
    const { makeSuiClient } = await import("@lofi/sdk");
    const client = makeSuiClient("testnet");
    await verifyPersonalMessageSignature(message, signature, { client, address });
  }
}

export function randomToken(bytes: number): string {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  let binary = "";
  for (const byte of buffer) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export function randomCode(length = 8): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const buffer = new Uint8Array(length);
  crypto.getRandomValues(buffer);
  return [...buffer].map((byte) => alphabet[byte % alphabet.length]).join("");
}

export async function hitRateLimit(db: D1Database, bucket: string, limit: number, windowMs: number): Promise<boolean> {
  const now = Date.now();
  const windowStart = now - (now % windowMs);
  const row = await db
    .prepare("SELECT count FROM rate_limits WHERE bucket = ? AND window_start = ?")
    .bind(bucket, windowStart)
    .first<{ count: number }>();
  if ((row?.count ?? 0) >= limit) return false;
  await db
    .prepare(
      `INSERT INTO rate_limits (bucket, window_start, count) VALUES (?, ?, 1)
       ON CONFLICT(bucket, window_start) DO UPDATE SET count = count + 1`,
    )
    .bind(bucket, windowStart)
    .run();
  return true;
}
