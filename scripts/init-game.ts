/**
 * Sets the three badge image URLs and rolls season 1.
 * The active `sui` CLI keystore signs, unless ADMIN_SECRET_KEY is set.
 * That variable is read at runtime and is never written to the repo.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { SuiGrpcClient } from "@mysten/sui/grpc";
import { Transaction } from "@mysten/sui/transactions";

interface Deployment {
  packageId: string;
  gameConfigId: string;
  leaderboardId: string;
  badgeArtId: string;
  adminCapId: string;
}

const dep = JSON.parse(readFileSync("deployments/testnet.json", "utf8")) as Deployment;
const appUrl = (process.env.APP_URL ?? "https://example.invalid").replace(/\/$/, "");
const urls = [0, 1, 2].map((tier) => `${appUrl}/badges/${tier}.png`);

if (!process.env.APP_URL) {
  console.log("APP_URL is unset. Badge URLs use https://example.invalid/badges/{0,1,2}.png");
}

async function main(): Promise<void> {
  const secret = process.env.ADMIN_SECRET_KEY;
  if (secret) await initWithKey(secret);
  else initWithCli();
  console.log(`Season 1 started. Badge art: ${urls.join(", ")}`);
}

main();

function initWithCli(): void {
  const vec = `[${urls.map((url) => JSON.stringify(url)).join(",")}]`;
  execFileSync(
    "sui",
    [
      "client",
      "ptb",
      "--make-move-vec",
      "<std::string::String>",
      vec,
      "--assign",
      "urls",
      "--move-call",
      `${dep.packageId}::profile::create_badge_display @0xd`,
      "--move-call",
      `${dep.packageId}::badge::set_badge_art @${dep.adminCapId} @${dep.badgeArtId} urls`,
      "--move-call",
      `${dep.packageId}::leaderboard::roll_season @${dep.gameConfigId} @${dep.leaderboardId} @0x6`,
      "--json",
    ],
    { stdio: "inherit" },
  );
}

async function initWithKey(secret: string): Promise<void> {
  const client = new SuiGrpcClient({
    network: "testnet",
    baseUrl: "https://fullnode.testnet.sui.io:443",
  });
  const tx = new Transaction();
  tx.moveCall({
    target: `${dep.packageId}::profile::create_badge_display`,
    arguments: [tx.object("0xd")],
  });
  tx.moveCall({
    target: `${dep.packageId}::badge::set_badge_art`,
    arguments: [tx.object(dep.adminCapId), tx.object(dep.badgeArtId), tx.pure.vector("string", urls)],
  });
  tx.moveCall({
    target: `${dep.packageId}::leaderboard::roll_season`,
    arguments: [tx.object(dep.gameConfigId), tx.object(dep.leaderboardId), tx.object("0x6")],
  });
  const result = await client.signAndExecuteTransaction({
    signer: Ed25519Keypair.fromSecretKey(secret),
    transaction: tx,
    include: { effects: true },
  });
  if (!result.Transaction?.status.success) {
    throw new Error(`init transaction failed: ${JSON.stringify(result.FailedTransaction?.status.error)}`);
  }
  console.log(result.Transaction.digest);
}
