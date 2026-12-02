import { existsSync, readFileSync } from "node:fs";

function loadEnv(path: string) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match?.[1] && match[2] && !process.env[match[1]]) process.env[match[1]] = match[2];
  }
}

loadEnv(".env.local");
const server = process.env.SERVER_URL ?? "http://127.0.0.1:8787";

async function main() {
  if (!process.env.TEST_PLAYER_SECRET_KEY) {
    console.log("smoke-signin skipped: set TEST_PLAYER_SECRET_KEY in .env.local and fund it at https://faucet.sui.io");
    return;
  }
  let health: Response;
  try {
    health = await fetch(`${server}/health`);
  } catch {
    console.log("smoke-signin skipped: the local server is not running");
    return;
  }
  if (!health.ok) {
    console.log("smoke-signin skipped: the local server is not running");
    return;
  }
  const { Ed25519Keypair } = await import("@mysten/sui/keypairs/ed25519");
  // VERIFY: suiprivkey bech32 is the form from `sui keytool export`.
  const key = Ed25519Keypair.fromSecretKey(process.env.TEST_PLAYER_SECRET_KEY);
  const address = key.getPublicKey().toSuiAddress();
  const nonce = await fetch(`${server}/api/auth/nonce`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ address }),
  });
  const issued = (await nonce.json()) as { message: string; nonce: string };
  const { signature } = await key.signPersonalMessage(new TextEncoder().encode(issued.message));
  const verified = await fetch(`${server}/api/auth/verify`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ nonce: issued.nonce, signature }),
  });
  const body = (await verified.json()) as { address?: string };
  console.log("signed in", body.address);
}

void main();
