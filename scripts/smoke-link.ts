import { existsSync, readFileSync } from "node:fs";

function loadEnv(path: string) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!match) continue;
    const [, key, value] = match;
    if (key && value && !process.env[key]) process.env[key] = value;
  }
}

function skip(reason: string): never {
  console.log(`smoke-link skipped: ${reason}`);
  console.log("Put BOT_TOKEN in apps/server/.dev.vars and TEST_PLAYER_SECRET_KEY in .env.local.");
  console.log("Fund that throwaway key at https://faucet.sui.io (testnet SUI has no value), then run wrangler dev.");
  process.exit(0);
}

async function telegramHeaders(botToken: string, authDate: number): Promise<Record<string, string>> {
  const user = JSON.stringify({ id: 9001, username: "smoke", first_name: "Smoke" });
  const pairs = [`auth_date=${authDate}`, `query_id=smoke-${authDate}`, `user=${user}`].sort();
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode("WebAppData"),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const secretKey = await crypto.subtle.sign("HMAC", cryptoKey, new TextEncoder().encode(botToken));
  const macKey = await crypto.subtle.importKey("raw", secretKey, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", macKey, new TextEncoder().encode(pairs.join("\n"))));
  const hash = [...mac].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return {
    "content-type": "application/json",
    "X-Telegram-Init-Data": `${pairs.join("&")}&hash=${hash}`,
  };
}

function digestOf(result: unknown): string {
  if (result && typeof result === "object" && "digest" in result && typeof result.digest === "string") return result.digest;
  return "";
}

async function main() {
  loadEnv(".env.local");
  loadEnv("apps/server/.dev.vars");
  const botToken = process.env.BOT_TOKEN;
  const secret = process.env.TEST_PLAYER_SECRET_KEY;
  if (!botToken || !secret) skip("BOT_TOKEN or TEST_PLAYER_SECRET_KEY is unset");
  const server = process.env.SERVER_URL ?? "http://127.0.0.1:8787";
  const health = await fetch(`${server}/health`).catch(() => null);
  if (!health?.ok) skip(`${server} is not answering. Start it with pnpm --filter server dev`);

  const authDate = Math.floor(Date.now() / 1000);
  const { Ed25519Keypair } = await import("@mysten/sui/keypairs/ed25519");
  const key = Ed25519Keypair.fromSecretKey(secret);
  const address = key.getPublicKey().toSuiAddress();
  const nonceRes = await fetch(`${server}/api/link/nonce`, {
    method: "POST",
    headers: await telegramHeaders(botToken, authDate),
    body: JSON.stringify({ address }),
  });
  if (!nonceRes.ok) throw new Error(await nonceRes.text());
  const { nonce, message } = await nonceRes.json<{ nonce: string; message: string }>();
  const signed = await key.signPersonalMessage(new TextEncoder().encode(message));
  const verifyRes = await fetch(`${server}/api/link/verify`, {
    method: "POST",
    headers: await telegramHeaders(botToken, authDate + 1),
    body: JSON.stringify({ nonce, signature: signed.signature, confirmReplace: true }),
  });
  if (!verifyRes.ok) throw new Error(await verifyRes.text());
  console.log("linked", address);

  const { createProfile, getProfile, loadDeployment, makeSuiClient, startAndClimb } = await import("@lofi/sdk");
  const deployment = loadDeployment(JSON.parse(readFileSync("deployments/testnet.json", "utf8")));
  const client = makeSuiClient("testnet");
  const created = await client.signAndExecuteTransaction({
    signer: key,
    transaction: createProfile(deployment),
    include: { effects: true },
  });
  const profile = await getProfile(client, address, deployment.packageId);
  if (!profile) throw new Error("create_profile did not leave a badge for this address");
  const climbed = await client.signAndExecuteTransaction({
    signer: key,
    transaction: startAndClimb(deployment, profile.objectId, address),
    include: { effects: true, events: true },
  });
  for (const [name, result] of [["create_profile", created], ["start_run+climb", climbed]] as const) {
    const digest = digestOf(result);
    console.log(name, digest);
    console.log(`https://suiscan.xyz/testnet/tx/${digest}`);
  }
  console.log(`https://suiscan.xyz/testnet/account/${address}`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
