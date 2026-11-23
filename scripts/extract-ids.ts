/**
 * Reads the publish digest out of deployments/publish.testnet.json, then asks
 * the testnet gRPC node which objects that transaction created.
 * The CLI's JSON shape is not the source of the ids. Only the digest is.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { SuiGrpcClient } from "@mysten/sui/grpc";

const PUBLISH_PATH = "deployments/publish.testnet.json";
const OUT_PATH = "deployments/testnet.json";

const WANTED = {
  gameConfigId: "::config::GameConfig",
  leaderboardId: "::leaderboard::Leaderboard",
  registryId: "::profile::Registry",
  badgeArtId: "::badge::BadgeArt",
  adminCapId: "::config::AdminCap",
  publisherId: "::package::Publisher",
  upgradeCapId: "::package::UpgradeCap",
} as const;

function publishDigest(raw: string): string {
  const start = raw.indexOf("{");
  if (start < 0) throw new Error(`${PUBLISH_PATH} has no JSON object`);
  const data = JSON.parse(raw.slice(start)) as unknown;
  const found = findDigest(data);
  if (!found) throw new Error(`${PUBLISH_PATH} has no transaction digest`);
  return found;
}

function findDigest(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findDigest(item);
      if (found) return found;
    }
    return null;
  }
  const record = value as Record<string, unknown>;
  for (const key of ["digest", "transactionDigest"]) {
    const candidate = record[key];
    if (typeof candidate === "string" && candidate.length >= 32) return candidate;
  }
  for (const child of Object.values(record)) {
    const found = findDigest(child);
    if (found) return found;
  }
  return null;
}

function idFor(objectTypes: Record<string, string>, suffix: string): string {
  const hits = Object.entries(objectTypes).filter(([, type]) => type.includes(suffix));
  if (hits.length !== 1) {
    throw new Error(`expected one object ending in ${suffix}, found ${hits.length}`);
  }
  return hits[0][0];
}

function packageIdFromType(objectTypes: Record<string, string>): string {
  const configType = Object.values(objectTypes).find((type) => type.includes("::config::GameConfig"));
  if (!configType) throw new Error("publish created no GameConfig");
  const packageId = configType.split("::")[0];
  if (!packageId) throw new Error(`could not read the package id from ${configType}`);
  return packageId;
}

async function main(): Promise<void> {
  const digest = publishDigest(readFileSync(PUBLISH_PATH, "utf8"));
  // VERIFY: SuiGrpcClient is the client @mysten/sui 3 documents for testnet reads.
  const client = new SuiGrpcClient({
    network: "testnet",
    baseUrl: "https://fullnode.testnet.sui.io:443",
  });
  const result = await client.getTransaction({
    digest,
    include: { effects: true, objectTypes: true },
  });
  const tx = result.Transaction;
  if (!tx || !tx.status.success || !tx.objectTypes) {
    const error = result.FailedTransaction?.status.error ?? "missing object types";
    throw new Error(`publish transaction ${digest} was not readable: ${JSON.stringify(error)}`);
  }

  const ids = {
    network: "testnet" as const,
    packageId: packageIdFromType(tx.objectTypes),
    gameConfigId: idFor(tx.objectTypes, WANTED.gameConfigId),
    leaderboardId: idFor(tx.objectTypes, WANTED.leaderboardId),
    registryId: idFor(tx.objectTypes, WANTED.registryId),
    badgeArtId: idFor(tx.objectTypes, WANTED.badgeArtId),
    adminCapId: idFor(tx.objectTypes, WANTED.adminCapId),
    publisherId: idFor(tx.objectTypes, WANTED.publisherId),
    upgradeCapId: idFor(tx.objectTypes, WANTED.upgradeCapId),
    publishedAt: new Date().toISOString(),
  };

  const missing = Object.entries(ids).filter(([, value]) => value === "");
  if (missing.length > 0) {
    throw new Error(`missing ids: ${missing.map(([key]) => key).join(", ")}`);
  }

  writeFileSync(OUT_PATH, `${JSON.stringify(ids, null, 2)}\n`);
  console.log(`Wrote ${OUT_PATH} from ${digest}`);
}

main();
