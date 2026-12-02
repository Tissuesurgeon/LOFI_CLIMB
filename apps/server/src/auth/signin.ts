import { verifyPersonalMessageSignature } from "@mysten/sui/verify";

const ADDRESS = /^0x[0-9a-fA-F]{64}$/;

export function isSuiAddress(value: string): boolean {
  return ADDRESS.test(value);
}

export function signInMessage(input: { host: string; address: string; nonce: string; issuedAt: string; expiresAt: string }): string {
  return [
    "Lofi's Climb wants you to sign in with your Sui account.",
    "",
    `Domain: ${input.host}`,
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
export async function verifySignIn(message: string, signature: string, address: string): Promise<void> {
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

export function randomToken(bytes = 16): string {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  let binary = "";
  for (const byte of buffer) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

export function randomCode(length: number, alphabet: string): string {
  const buffer = new Uint8Array(length);
  crypto.getRandomValues(buffer);
  return [...buffer].map((byte) => alphabet[byte % alphabet.length] ?? "a").join("");
}
