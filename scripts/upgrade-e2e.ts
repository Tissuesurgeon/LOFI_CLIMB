/**
 * Upgrades the contract in the middle of a paid round, on a local Sui network,
 * and checks that the round still saves, pays, and is read by the server's query.
 *
 *   sui start --force-regenesis --with-faucet      (one terminal)
 *   pnpm exec tsx scripts/upgrade-e2e.ts
 *
 * It uses copies of the contract with a 75 second "day". Nothing here touches testnet.
 */
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { requestSuiFromFaucetV2 } from "@mysten/sui/faucet";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { Transaction } from "@mysten/sui/transactions";
import { joinRound, makeSuiClient, openRound, parseChainEvent, payout, settle, submitRun, type ChainEvent, type Deployment } from "../packages/sdk/src/index.js";
import { encodeLog, paramsFromVector, simulate } from "../packages/sim/src/index.js";
import { playRun } from "./lib/bot.js";

const DAY = 75_000;
const COMMON = { DAY_MS: DAY, JOIN_CLOSE_MS: 25_000, DAILY_CHECK_MS: 2_000 };
const FEE = 200_000_000n;
const client = makeSuiClient("http://127.0.0.1:9000");
const root = resolve(__dirname, "..");
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

function check(name: string, ok: boolean, detail: unknown = "") {
  console.log(ok ? "pass" : "FAIL", name, detail);
  if (!ok) process.exitCode = 1;
}

function build(constants: Record<string, number>) {
  const copy = mkdtempSync(join(tmpdir(), "lofi-upgrade-"));
  cpSync(join(root, "contracts/sources"), join(copy, "sources"), { recursive: true });
  cpSync(join(root, "contracts/Move.toml"), join(copy, "Move.toml"));
  const file = join(copy, "sources/contest.move");
  let source = readFileSync(file, "utf8");
  for (const [name, value] of Object.entries(constants)) {
    const line = new RegExp(`const ${name}: u64 = [^;]+;`);
    if (!line.test(source)) throw new Error(`no constant ${name}`);
    source = source.replace(line, `const ${name}: u64 = ${value};`);
  }
  writeFileSync(file, source);
  const out = execFileSync("sui", ["move", "build", "--dump-bytecode-as-base64", "--path", copy, "-e", "testnet"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  return JSON.parse(out.slice(out.indexOf("{"))) as { modules: string[]; dependencies: string[]; digest: number[] };
}

async function wallet() {
  const key = new Ed25519Keypair();
  await requestSuiFromFaucetV2({ host: "http://127.0.0.1:9123", recipient: key.toSuiAddress() });
  return key;
}

async function send(signer: Ed25519Keypair, transaction: Transaction) {
  const result = await client.signAndExecuteTransaction({ signer, transaction, include: { events: true, effects: true, objectTypes: true } });
  if (result.FailedTransaction) throw new Error(JSON.stringify(result.FailedTransaction.status.error));
  await client.waitForTransaction({ digest: result.Transaction.digest });
  return result.Transaction;
}

let dep: Deployment;
const events = (tx: { events: { eventType: string; json: unknown }[] }): ChainEvent[] => tx.events.flatMap((e) => parseChainEvent(dep.originalId, e.eventType, e.json as never) ?? []);

async function main() {
  const [maker, ann, bob] = (await Promise.all([wallet(), wallet(), wallet()])) as [Ed25519Keypair, Ed25519Keypair, Ed25519Keypair];
  const [first, second] = [build({ ...COMMON, DAILY_RUNS: 3, WEEKLY_RUNS: 10 }), build(COMMON)];

  const publish = new Transaction();
  publish.transferObjects([publish.publish(first)], maker.toSuiAddress());
  const made = Object.entries((await send(maker, publish)).objectTypes);
  const idOf = (suffix: string) => made.find(([, type]) => type.endsWith(suffix))![0];
  const original = made.find(([, type]) => type.endsWith("::game::Game"))![1].split("::")[0]!;
  dep = { packageId: original, originalId: original, gameId: idOf("::game::Game"), arenaId: idOf("::contest::Arena") };

  // Enough of the "day" must be left to join in.
  const left = DAY - (Date.now() % DAY);
  if (left < 55_000) await wait(left + 1_000);
  const opened = events(await send(maker, openRound(dep, "daily"))).find((e) => e.kind === "opened")!;
  check("a round opened by the first version gives 3 runs", opened.runs === 3, opened.runs);
  const joins = await Promise.all([ann, bob].map(async (who) => events(await send(who, joinRound(dep, opened.round, FEE))).find((e) => e.kind === "started")!));
  const startedAt = Date.now();

  const upgrade = new Transaction();
  const cap = upgrade.object(idOf("::package::UpgradeCap"));
  const ticket = upgrade.moveCall({ target: "0x2::package::authorize_upgrade", arguments: [cap, upgrade.pure.u8(0), upgrade.pure.vector("u8", second.digest)] });
  const receipt = upgrade.upgrade({ ...second, package: original, ticket });
  upgrade.moveCall({ target: "0x2::package::commit_upgrade", arguments: [cap, receipt] });
  const done = await send(maker, upgrade);
  const next = (done.effects as { changedObjects: { objectId: string; outputState: string }[] }).changedObjects.find((o) => o.outputState === "PackageWrite")!.objectId;
  dep = { ...dep, packageId: next };
  check("the upgrade made a second package id", next !== original);

  const { object } = await client.getObject({ objectId: opened.round, include: { json: true } });
  const params = paramsFromVector((object.json as { params: { values?: string[] } | string[] } & Record<string, unknown>).params as never);
  const saves = await Promise.all(
    [ann, bob].map(async (who, i) => {
      const seed = BigInt(joins[i]!.seed);
      const log = encodeLog(playRun(seed, params, { points: 1e9, obstacles: 1 + i }));
      const run = simulate(seed, 0, log, { params });
      await wait(Math.max(0, (run.ticks * 1000) / 60 - (Date.now() - startedAt)));
      return events(await send(who, submitRun(dep, { round: opened.round, attemptId: joins[i]!.attemptId, log, points: run.points, ticks: run.ticks })));
    }),
  );
  check("runs started before the upgrade save after it", saves.every((s) => s.some((e) => e.kind === "saved")));
  const week = events(await send(maker, openRound(dep, "weekly"))).find((e) => e.kind === "opened")!;
  check("a new weekly round gives 30 runs", week.runs === 30, week.runs);

  await wait(Math.max(0, opened.endMs + 5_000 - Date.now()));
  const paid = events(await send(maker, settle(dep, opened.round)));
  const settled = paid.find((e) => e.kind === "settled");
  check("the older round is settled by the new version", Boolean(settled), JSON.stringify(settled));
  const want = payout(FEE, 2)!;
  check("with the exact treasury share", JSON.stringify(paid).includes(String(want.treasury)), String(want.treasury));
  const day = events(await send(maker, openRound(dep, "daily"))).find((e) => e.kind === "opened")!;
  check("the next daily round gives 10 runs", day.runs === 10, day.runs);

  await wait(3_000);
  // The same filter as `readEvents` in apps/server/convex/chain.ts.
  const page = await client.listEvents({ filter: { eventType: `${dep.originalId}::contest` }, order: "ascending", limit: 50 });
  const names = page.events.map((e) => e.eventType.split("::").pop());
  check("the server's query sees every event", names.filter((name) => name === "RoundOpened").length === 3 && names.filter((name) => name === "RunSaved").length === 2, names.join(" "));
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
