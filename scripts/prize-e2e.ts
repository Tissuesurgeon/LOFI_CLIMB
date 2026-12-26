/**
 * Plays ranked runs and whole prize challenges on a local Sui network, through the real
 * contract, the real Convex functions and the real checker.
 *
 *   sui start --force-regenesis --with-faucet      (one terminal)
 *   pnpm --filter @lofi/server exec convex dev     (another)
 *   pnpm exec tsx scripts/prize-e2e.ts             (--ranked or --prizes for one part only)
 *
 * It publishes a COPY of the contract with short waiting times, so it finishes
 * in a few minutes. Nothing here touches testnet.
 */
import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { requestSuiFromFaucetV2 } from "@mysten/sui/faucet";
import { Transaction } from "@mysten/sui/transactions";
import {
  cancelChallenge,
  createChallenge,
  makeSuiClient,
  parseChainEvent,
  shares,
  SPLITS,
  startRanked,
  startTry,
  submitRun,
  submitTry,
  type ChainEvent,
  type Deployment,
} from "../packages/sdk/src/index.js";
import { applyModifier, DEFAULT_PARAMS, encodeLog, objectiveById, objectiveProgress, paramsFromVector, simulate, weekOf } from "../packages/sim/src/index.js";
import { playRun } from "./lib/bot.js";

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
  return tx.events.flatMap((e) => parseChainEvent(dep.packageId, e.eventType, e.json) ?? []);
}

async function publish(signer: Ed25519Keypair): Promise<Deployment> {
  const copy = mkdtempSync(join(tmpdir(), "lofi-prize-"));
  cpSync(join(root, "contracts/sources"), join(copy, "sources"), { recursive: true });
  cpSync(join(root, "contracts/Move.toml"), join(copy, "Move.toml"));
  const file = join(copy, "sources/prize.move");
  let source = readFileSync(file, "utf8");
  for (const [name, value] of Object.entries({ MIN_OPEN_MS: 10_000, MIN_CHECK_MS: 5_000, RECHECK_MS: 5_000 })) {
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
  return { packageId: game[1].split("::")[0]!, gameId: game[0] };
}

async function create(maker: Ed25519Keypair, openMs: number, places: number, tries = 2): Promise<{ id: string; endMs: number; params: number[] }> {
  const events = await run(
    maker,
    createChallenge(dep, {
      title: "Local race",
      prizeMist: 1_000_000_007n,
      split: SPLITS[places]!,
      modifier: 2,
      tries,
      endMs: Date.now() + openMs,
      checkMs: 5_000,
    }),
    "create",
  );
  const e = events.find((event) => event.kind === "created")!;
  return { id: e.challenge, endMs: e.endMs, params: e.params };
}

/** Starts a try, waits as long as the run takes, and saves it, adding `lie` points. */
async function play(who: Ed25519Keypair, c: { id: string; params: number[] }, obstacles: number, lie = 0) {
  const started = (await run(who, startTry(dep, c.id), "start")).find((e) => e.kind === "started")!;
  const at = Date.now();
  const params = paramsFromVector(c.params);
  const log = encodeLog(playRun(BigInt(started.seed), params, { points: 1e9, obstacles }));
  const result = simulate(BigInt(started.seed), 0, log, { params });
  await wait(Math.max(0, (result.ticks * 1000) / 60 - 1_000 - (Date.now() - at)));
  const claim = { challenge: c.id, tryId: started.tryId, log, points: result.points + lie, ticks: result.ticks };
  await run(who, submitTry(dep, claim), `save ${result.ticks} ticks`);
  return claim.points;
}

interface View {
  state: string;
  rows: { player: string; points: number; verdict: string | null }[];
  paid: { player: string; mist: string }[] | null;
  returnedMist: string | null;
  mine: { triesUsed: number; barred: boolean } | null;
}

/** Null until the server has read the challenge from the chain. */
function view(id: string, player?: string): View | null {
  const out = convex("run", "challenges:get", JSON.stringify({ id, player })).trim();
  return out && out !== "null" ? (JSON.parse(out) as View) : null;
}

async function until(id: string, ready: (v: View) => boolean, ms: number, player?: string): Promise<View> {
  const stop = Date.now() + ms;
  for (;;) {
    const now = view(id, player);
    if (now && (ready(now) || Date.now() > stop)) return now;
    if (Date.now() > stop) throw new Error("the server never read the challenge");
    await wait(2_000);
  }
}

interface RankedBoard {
  rules: { modifier: number; objective: number } | null;
  rows: { player: string; score: number; checked: boolean }[];
}

/** Starts a ranked run, plays it in real time and saves it, adding `lie` points. */
async function playRanked(who: Ed25519Keypair, obstacles: number, objective: () => number, lie = 0) {
  const started = (await run(who, startRanked(dep), "start ranked")).find((e) => e.kind === "rankedStarted")!;
  const at = Date.now();
  const params = applyModifier(DEFAULT_PARAMS, started.modifier);
  const log = encodeLog(playRun(BigInt(started.seed), params, { points: 1e9, obstacles }));
  const result = simulate(BigInt(started.seed), started.modifier, log);
  await wait(Math.max(0, (result.ticks * 1000) / 60 - 1_000 - (Date.now() - at)));
  const objectiveMet = objectiveProgress(result, objective()) >= objectiveById(objective()).target;
  const claim = { run: started.run, log, points: result.points + lie, ticks: result.ticks, objectiveMet };
  const saved = (await run(who, submitRun(dep, claim), `save ranked ${result.ticks} ticks`)).find((e) => e.kind === "rankedSaved")!;
  return saved.score;
}

async function rankedPart(alice: Ed25519Keypair, bob: Ed25519Keypair, cheat: Ed25519Keypair) {
  const week = weekOf(Date.now());
  const chainGame = async () => {
    const { object } = await client.getObject({ objectId: dep.gameId, include: { json: true } });
    return object.json as { objective: string; ranks: { player: string; score: string }[] };
  };
  const board = () => JSON.parse(convex("run", "ranked:board", JSON.stringify({ week }))) as RankedBoard;
  // The first start draws the week, so the others wait for it.
  const first = await playRanked(alice, 2, () => 3);
  const objective = Number((await chainGame()).objective);
  const [again, second] = await Promise.all([
    playRanked(alice, 7, () => objective),
    playRanked(bob, 4, () => objective),
    playRanked(cheat, 3, () => objective, 5_000),
  ]);
  const best = Math.max(first, again);
  const want = [[alice.toSuiAddress(), best], [bob.toSuiAddress(), second]].sort((a, b) => Number(b[1]) - Number(a[1]));
  const same = (rows: readonly (readonly [string, number])[]) => JSON.stringify(rows) === JSON.stringify(want);
  const ours = (b: RankedBoard) => b.rows.map((r) => [r.player, r.score] as const);
  const onChain = async () => (await chainGame()).ranks.map((r) => [r.player, Number(r.score)] as const);
  check("the cheat is on the contract's board at first", (await onChain()).some(([player]) => player === cheat.toSuiAddress()));
  let seen = board();
  let ranks = await onChain();
  for (const stop = Date.now() + 150_000; Date.now() < stop; ) {
    seen = board();
    ranks = await onChain();
    if (same(ours(seen)) && seen.rows.every((r) => r.checked) && same(ranks)) break;
    await wait(3_000);
  }
  check("Convex read the week's rules", seen.rules?.objective === objective, JSON.stringify(seen.rules));
  check("our board has the honest runs, replayed, and not the false one", same(ours(seen)) && seen.rows.every((r) => r.checked), JSON.stringify(ours(seen)));
  check("the checker took the false run off the contract's board", same(ranks), JSON.stringify(ranks));
}

async function main() {
  const [maker, alice, bob, cheat, checker] = await Promise.all([wallet(), wallet(), wallet(), wallet(), wallet()]);
  const checkerBefore = await balance(checker);
  dep = await publish(maker);
  console.log("published", dep.packageId);
  convex("env", "set", "PACKAGE_ID", dep.packageId);
  convex("env", "set", "GAME_ID", dep.gameId);
  convex("env", "set", "SUI_URL", URL);
  convex("env", "set", "CHECKER_KEY", checker.getSecretKey());
  // A cursor only fits the query that made it, and each publish is a new query.
  convex("run", "jobs:reset", "{}");

  if (!process.argv.includes("--prizes")) await rankedPart(alice, bob, cheat);
  if (process.argv.includes("--ranked")) return;

  const cancelled = await create(maker, 60_000, 1);
  const before = await balance(maker);
  await run(maker, cancelChallenge(dep, cancelled.id), "cancel");
  check("cancel returns the prize", (await balance(maker)) - before > 990_000_000n);

  const [race, long] = [await create(maker, 60_000, 3), await create(maker, 160_000, 1)];
  // The longest run there can be, with one point too many: the dearest check.
  const dear = play(cheat, long, 1_000, 1);

  const paidBefore = await Promise.all([alice, bob, cheat].map(balance));
  const [a, b] = await Promise.all([play(alice, race, 8), play(bob, race, 3)]);
  check("two honest scores", a > b, `${a} and ${b}`);
  await play(bob, race, 2);
  await wait(500);

  const paid = await until(race.id, (v) => v.state === "paid", 200_000);
  const [first, second] = shares(1_000_000_007n, SPLITS[3]!);
  check("Convex saw both scores and found them true", paid.rows.length === 2 && paid.rows.every((r) => r.verdict === "true"));
  check("the checker paid the race", paid.state === "paid", JSON.stringify(paid.paid));
  check(
    "each winner got their share on chain",
    paid.paid?.[0]?.player === alice.toSuiAddress() && paid.paid[0].mist === String(first) && paid.paid[1]?.mist === String(second),
  );
  const gained = (await balance(alice)) - paidBefore[0]!;
  check("the money is in the wallet", gained > first! - 50_000_000n && gained <= first!, gained);

  await dear;
  // An empty board proves nothing: the save may not have been read yet. Barred does.
  // If the prize falls due before the save is read, the checker holds off for a minute first.
  const caught = await until(long.id, (v) => v.mine?.barred === true, 220_000, cheat.toSuiAddress());
  check("the checker removed the false score and barred its player", caught.mine?.barred === true && caught.rows.length === 0);
  const makerBefore = await balance(maker);
  const returned = await until(long.id, (v) => v.state === "paid", 150_000);
  check("with nobody honest left, the prize went back", returned.state === "paid" && returned.paid?.length === 0);
  check("the whole prize is back in the creator's wallet", (await balance(maker)) - makerBefore === 1_000_000_007n);
  console.log("checker spent", Number(checkerBefore - (await balance(checker))) / 1e9, "SUI for one 2 minute replay and two payouts");
}

void main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
