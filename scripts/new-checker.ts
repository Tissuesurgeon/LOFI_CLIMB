/**
 * Makes a wallet for the score checker and stores its key as a Convex secret.
 * Only the address is printed. The wallet has no special rights: it pays the
 * gas for calls that anyone may make.
 *
 *   pnpm exec tsx scripts/new-checker.ts          development deployment
 *   pnpm exec tsx scripts/new-checker.ts --prod   live deployment
 */
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";

const target = process.argv.includes("--prod") ? ["--prod"] : [];
const cwd = resolve(__dirname, "../apps/server");
const convex = (args: string[], input?: string) => spawnSync("npx", ["convex", "env", ...args, ...target], { cwd, input, encoding: "utf8" });

const names = convex(["list"]);
if (names.status !== 0) {
  console.error(names.stderr);
  process.exit(1);
}
if (/^CHECKER_KEY\b/m.test(names.stdout) && !process.argv.includes("--replace")) {
  console.error("This deployment has a checker already. Its coins would be lost with its key. Add --replace to go ahead.");
  process.exit(1);
}
const key = new Ed25519Keypair();
// Through stdin, so the key never shows in the process list.
const set = convex(["set", "CHECKER_KEY"], key.getSecretKey());
if (set.status !== 0) {
  console.error("Convex did not take the key.");
  process.exit(1);
}
console.log(`Checker wallet: ${key.toSuiAddress()}`);
console.log("Send it 2 testnet SUI. Checking one 2 minute run can cost about 1.2.");
