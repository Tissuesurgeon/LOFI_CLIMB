/**
 * Reads the publish digest from deployments/publish.testnet.json, asks the
 * testnet node what that transaction created, and writes the public ids to
 * deployments/testnet.json and packages/sdk/src/deployed.ts.
 *
 * With --upgrade only the package id changes: the shared objects, the first
 * package id and the starting checkpoint stay.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { SuiGrpcClient } from "@mysten/sui/grpc";

const PUBLISH_PATH = "deployments/publish.testnet.json";
const IDS_PATH = "deployments/testnet.json";
const URL = "https://fullnode.testnet.sui.io:443";

function publishDigest(raw: string): string {
  const found = /"(?:digest|transactionDigest)"\s*:\s*"([1-9A-HJ-NP-Za-km-z]{43,44})"/.exec(raw)?.[1];
  if (!found) throw new Error(`${PUBLISH_PATH} has no transaction digest`);
  return found;
}

function publishedIds(types: Record<string, string>, checkpoint: bigint | undefined): Record<string, string> {
  const idOf = (suffix: string): [id: string, type: string] => {
    const hits = Object.entries(types).filter(([, type]) => type.endsWith(suffix));
    if (hits.length !== 1) throw new Error(`expected one ${suffix}, found ${hits.length}`);
    return hits[0]!;
  };
  const [gameId, gameType] = idOf("::game::Game");
  if (checkpoint === undefined) throw new Error("the publish has no checkpoint yet, try again in a moment");
  return {
    network: "testnet",
    packageId: gameType.split("::")[0]!,
    originalId: gameType.split("::")[0]!,
    gameId,
    arenaId: idOf("::contest::Arena")[0],
    adminCapId: idOf("::game::AdminCap")[0],
    upgradeCapId: idOf("::package::UpgradeCap")[0],
    checkpoint: checkpoint.toString(),
    publishedAt: new Date().toISOString(),
  };
}

function upgradedIds(changed: { objectId: string; outputState: string }[]): Record<string, string> {
  const packages = changed.filter((o) => o.outputState === "PackageWrite");
  if (packages.length !== 1) throw new Error(`expected one new package, found ${packages.length}`);
  const old = JSON.parse(readFileSync(IDS_PATH, "utf8")) as Record<string, string>;
  const { packageId, originalId = packageId!, ...rest } = old;
  return { ...rest, network: old.network!, packageId: packages[0]!.objectId, originalId, publishedAt: new Date().toISOString() };
}

async function main(): Promise<void> {
  const digest = publishDigest(readFileSync(PUBLISH_PATH, "utf8"));
  const client = new SuiGrpcClient({ network: "testnet", baseUrl: URL });
  await client.waitForTransaction({ digest });
  const [result, raw] = await Promise.all([
    client.getTransaction({ digest, include: { effects: true, objectTypes: true } }),
    client.ledgerService.getTransaction({ digest, readMask: { paths: ["checkpoint"] } }).response,
  ]);
  const tx = result.Transaction;
  if (!tx) throw new Error(`publish ${digest} failed: ${JSON.stringify(result.FailedTransaction?.status.error)}`);

  const ids = process.argv.includes("--upgrade") ? upgradedIds(tx.effects.changedObjects) : publishedIds(tx.objectTypes, raw.transaction?.checkpoint);
  writeFileSync(IDS_PATH, `${JSON.stringify(ids, null, 2)}\n`);
  writeFileSync(
    "packages/sdk/src/deployed.ts",
    `/** Written by scripts/extract-ids.ts after a publish. Do not edit by hand. */\nexport const DEPLOYED: Readonly<Record<string, string>> = ${JSON.stringify(ids, null, 2).replace(/^  "(\w+)":/gm, "  $1:").replace(/"\n}$/, '",\n}')};\n`,
  );
  console.log(`Wrote the ids of ${ids.packageId}`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
