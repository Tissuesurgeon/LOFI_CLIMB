/**
 * Plays whole paid rounds on a local Sui network, through the real contract, the
 * real Convex functions and the real checker.
 *
 *   sui start --force-regenesis --with-faucet      (one terminal)
 *   pnpm --filter @lofi/server exec convex dev     (another)
 *   pnpm exec tsx scripts/contest-e2e.ts
 *
 * It publishes a COPY of the contract with 4 minute "days" and 5 minute "weeks",
 * so it finishes in under 10 minutes. Nothing here touches testnet.
 */
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { requestSuiFromFaucetV2 } from "@mysten/sui/faucet";
import { Transaction } from "@mysten/sui/transactions";
import { joinRound, makeSuiClient, parseChainEvent, payout, submitRun, type ChainEvent, type Deployment } from "../packages/sdk/src/index.js";
import { encodeLog, paramsFromVector, simulate } from "../packages/sim/src/index.js";
import { playRun } from "./lib/bot.js";

/** The contract's waiting times, shortened in the copy. */
const SHORT = {
  DAY_MS: 240_000,
  WEEK_MS: 300_000,
  WEEK_SHIFT_MS: 0,
  JOIN_CLOSE_MS: 30_000,
  DAILY_CHECK_MS: 20_000,
  WEEKLY_CHECK_MS: 10_000,
  RECHECK_MS: 5_000,
};
const FEE = 200_000_000n;

const URL = "http://127.0.0.1:9000";
const FAUCET = "http://127.0.0.1:9123";
const client = makeSuiClient(URL);
const root = resolve(__dirname, "..");
const server = join(root, "apps/server");
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

function check(name: string, ok: boolean, detail: unknown = "") {
  console.log(ok ? "pass" : "FAIL", name, detail);
  if (!ok) process.exitCode = 1;
}

function convex(...args: string[]): string {
  return execFileSync("npx", ["convex", ...args], { cwd: server, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

async function wallet(): Promise<Ed25519Keypair> {
  const key = new Ed25519Keypair();
  await requestSuiFromFaucetV2({ host: FAUCET, recipient: key.toSuiAddress() });
  return key;
}

async function balance(key: Ed25519Keypair): Promise<bigint> {
  return BigInt((await client.getBalance({ owner: key.toSuiAddress() })).balance.balance);
}

let dep: Deployment;

async function run(signer: Ed25519Keypair, transaction: Transaction, label: string): Promise<ChainEvent[]> {
  const result = await client.signAndExecuteTransaction({ signer, transaction, include: { events: true, effects: true } });
  const tx = result.Transaction ?? result.FailedTransaction;
  await client.waitForTransaction({ digest: tx.digest });
  const gas = tx.effects.gasUsed;
  const net = Number(gas.computationCost) + Number(gas.storageCost) - Number(gas.storageRebate);
  console.log(`     ${label}: computation ${Number(gas.computationCost) / 1e9}, storage ${Number(gas.storageCost) / 1e9}, net ${net / 1e9} SUI`);
  if (result.FailedTransaction) throw new Error(`${label}: ${JSON.stringify(result.FailedTransaction.status.error)}`);
  return tx.events.flatMap((e) => parseChainEvent(dep.originalId, e.eventType, e.json) ?? []);
}

async function publish(signer: Ed25519Keypair): Promise<Deployment> {
  const copy = mkdtempSync(join(tmpdir(), "lofi-prize-"));
  cpSync(join(root, "contracts/sources"), join(copy, "sources"), { recursive: true });
  cpSync(join(root, "contracts/Move.toml"), join(copy, "Move.toml"));
  const file = join(copy, "sources/contest.move");
  let source = readFileSync(file, "utf8");
  for (const [name, value] of Object.entries(SHORT)) {
    const next = source.replace(new RegExp(`const ${name}: u64 = [^;]+;`), `const ${name}: u64 = ${value};`);
    if (next === source) throw new Error(`could not shorten ${name}`);
    source = next;
  }
  writeFileSync(file, source);
  const out = execFileSync("sui", ["move", "build", "--dump-bytecode-as-base64", "--path", copy, "-e", "testnet"], { encoding: "utf8" });
  const { modules, dependencies } = JSON.parse(out.slice(out.indexOf("{"))) as { modules: string[]; dependencies: string[] };
  const tx = new Transaction();
  tx.transferObjects([tx.publish({ modules, dependencies })], signer.toSuiAddress());
  const result = await client.signAndExecuteTransaction({ signer, transaction: tx, include: { effects: true, objectTypes: true } });
  if (result.FailedTransaction) throw new Error("publish failed");
  await client.waitForTransaction({ digest: result.Transaction.digest });
  const types = Object.entries(result.Transaction.objectTypes);
  const game = types.find(([, type]) => type.endsWith("::game::Game"))!;
  const cap = types.find(([, type]) => type.endsWith("::game::AdminCap"))!;
  const arena = types.find(([, type]) => type.endsWith("::contest::Arena"))!;
  const packageId = game[1].split("::")[0]!;
  return { packageId, originalId: packageId, gameId: game[0], arenaId: arena[0], adminCapId: cap[0] };
}

interface View {
  id: string;
  state: string;
  endMs: number;
  joinUntilMs: number;
  params: number[];
  players: number;
  rows: { player: string; points: number; verdict: string | null }[];
  paid: { player: string; mist: string }[] | null;
  treasuryMist: string | null;
  mine: { barred: boolean; refunded: boolean } | null;
}

function ask(fn: string, args: object): View | null {
  const out = convex("run", fn, JSON.stringify(args)).trim();
  return out && out !== "null" ? (JSON.parse(out) as View) : null;
}

/** Waits for a round the server opened, with at least `roomMs` left to join. */
async function openRound(kind: "daily" | "weekly", roomMs: number): Promise<View> {
  for (const stop = Date.now() + 420_000; Date.now() < stop; await wait(3_000)) {
    const round = ask("rounds:latest", { kind });
    if (round && round.joinUntilMs - Date.now() > roomMs) return round;
  }
  throw new Error(`the server did not open a ${kind} round`);
}

async function until(id: string, ready: (v: View) => boolean, stop: number, player?: string): Promise<View> {
  for (;;) {
    const now = ask("rounds:get", { id, player })!;
    if (ready(now) || Date.now() > stop) return now;
    await wait(3_000);
  }
}

/** Joins and starts in one transaction, waits as long as the run takes, and saves it, adding `lie` points. */
async function play(who: Ed25519Keypair, r: View, obstacles: number, lie = 0) {
  const started = (await run(who, joinRound(dep, r.id, FEE), "join and start")).find((e) => e.kind === "started")!;
  const at = Date.now();
  const params = paramsFromVector(r.params);
  const log = encodeLog(playRun(BigInt(started.seed), params, { points: 1e9, obstacles }));
  const result = simulate(BigInt(started.seed), 0, log, { params });
  await wait(Math.max(0, (result.ticks * 1000) / 60 - 1_000 - (Date.now() - at)));
  const claim = { round: r.id, attemptId: started.attemptId, log, points: result.points + lie, ticks: result.ticks };
  await run(who, submitRun(dep, claim), `save ${result.ticks} ticks`);
  return claim.points;
}

/** Ten players, one of them cheating: the best five honest ones and the treasury are paid. */
async function fullRound(players: Ed25519Keypair[], treasury: Ed25519Keypair) {
  const r = await openRound("daily", 120_000);
  const cheat = players[9]!;
  const points = await Promise.all(players.map((who, i) => play(who, r, 1 + (i % 5), who === cheat ? 50_000 : 0)));
  const honest = players.slice(0, 9).map((who, i) => ({ who: who.toSuiAddress(), points: points[i]! }));
  honest.sort((a, b) => b.points - a.points);
  const caught = await until(r.id, (v) => v.mine?.barred === true, r.endMs, cheat.toSuiAddress());
  check("the false score was removed on chain", caught.mine?.barred === true);
  const before = await balance(treasury);
  const done = await until(r.id, (v) => v.state === "paid", r.endMs + 200_000);
  check("ten players paid in, and the round was settled", done.players === 10 && done.state === "paid", done.state);
  const want = payout(FEE, 10)!;
  check("the treasury got exactly 10%", want.treasury === 200_000_000n && (await balance(treasury)) - before === want.treasury);
  check("the five places got their exact shares", JSON.stringify(done.paid?.map((p) => p.mist)) === JSON.stringify(want.places.map(String)), JSON.stringify(done.paid?.map((p) => p.mist)));
  // Players with equal scores may stand in either order here, so compare the scores.
  const scoreOf = (player: string) => honest.find((h) => h.who === player)?.points;
  check("they went to the five best honest scores", JSON.stringify(done.paid?.map((p) => scoreOf(p.player))) === JSON.stringify(honest.slice(0, 5).map((h) => h.points)), honest.map((h) => h.points).join(" "));
  await potIsEmpty(r.id);
}

async function loneRound(who: Ed25519Keypair, treasury: string) {
  const r = await openRound("weekly", 60_000);
  await play(who, r, 1);
  const before = await balance(who);
  const done = await until(r.id, (v) => v.state === "refunded", r.endMs + 200_000, who.toSuiAddress());
  check("a lone player's round was refunded", done.state === "refunded" && done.mine?.refunded === true, done.state);
  check("the whole fee came back", (await balance(who)) - before === FEE);
  check("and the treasury got nothing from it", done.treasuryMist === "0", treasury);
  await potIsEmpty(r.id);
}

async function potIsEmpty(id: string) {
  const { object } = await client.getObject({ objectId: id, include: { json: true } });
  const pot = (object.json as { pot?: unknown }).pot;
  check("nothing is left in the round", /^"?0"?$|"value":"0"/.test(JSON.stringify(pot)), JSON.stringify(pot));
}

async function main() {
  const [maker, treasury, checker, lone, ...players] = await Promise.all(Array.from({ length: 14 }, wallet));
  const checkerBefore = await balance(checker!);
  dep = await publish(maker!);
  console.log("published", dep.packageId);
  const tx = new Transaction();
  tx.moveCall({ target: `${dep.packageId}::contest::set_treasury`, arguments: [tx.object(dep.adminCapId!), tx.object(dep.arenaId), tx.pure.address(treasury!.toSuiAddress())] });
  await run(maker!, tx, "set the treasury");
  for (const [name, value] of Object.entries({
    PACKAGE_ID: dep.packageId,
    GAME_ID: dep.gameId,
    ARENA_ID: dep.arenaId,
    SUI_URL: URL,
    CHECKER_KEY: checker!.getSecretKey(),
  })) convex("env", "set", name, value);
  // A cursor only fits the query that made it, and each publish is a new query.
  convex("run", "jobs:reset", "{}");
  await Promise.all([fullRound(players, treasury!), loneRound(lone!, treasury!.toSuiAddress())]);
  console.log("checker spent", Number(checkerBefore - (await balance(checker!))) / 1e9, "SUI");
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
