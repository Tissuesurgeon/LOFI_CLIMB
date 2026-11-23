/**
 * Wording lint.
 *
 * en.json bans the gameplay list. wallet.en.json and proof.en.json ban the
 * everywhere list and must say "testnet SUI" whenever SUI appears.
 * String literals in game tsx are scanned too, except the wallet and proof screens.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const GAMEPLAY = [
  "token",
  "coin",
  "crypto",
  "nft",
  "wallet",
  "airdrop",
  "earn",
  "blockchain",
  "web3",
  "sui",
  "mint",
  "trade",
  "price",
  "buy",
];

const EVERYWHERE = ["airdrop", "earn", "invest", "profit", "bet", "wager", "gamble", "jackpot", "mainnet", "price", "buy", "trade", "nft"];

const SKIP_TSX = new Set(["OnChainProof.tsx", "ConnectWallet.tsx", "GetTestnetSui.tsx"]);

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function stringsIn(value: unknown, out: string[]) {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) for (const item of value) stringsIn(item, out);
  else if (value && typeof value === "object") for (const item of Object.values(value)) stringsIn(item, out);
}

function hits(values: string[], words: string[]): string[] {
  const pattern = new RegExp(`\\b(?:${words.join("|")})\\b`, "i");
  return values.filter((value) => pattern.test(value));
}

function readJson(path: string): string[] {
  const values: string[] = [];
  stringsIn(JSON.parse(readFileSync(path, "utf8")), values);
  return values;
}

const failures: string[] = [];

function check(label: string, values: string[], words: string[]) {
  const found = hits(values, words);
  if (found.length > 0) failures.push(`${label}: ${found.join(" | ")}`);
}

function requirePhrase(label: string, values: string[]) {
  for (const value of values) {
    if (/\bSUI\b/.test(value) && !value.includes("testnet SUI")) failures.push(`${label} says SUI without "testnet SUI": ${value}`);
  }
}

const en = readJson(resolve(root, "apps/game/src/i18n/en.json"));
const wallet = readJson(resolve(root, "apps/game/src/i18n/wallet.en.json"));
const proof = readJson(resolve(root, "apps/game/src/i18n/proof.en.json"));
check("en.json", en, GAMEPLAY);
check("wallet.en.json", wallet, EVERYWHERE);
check("proof.en.json", proof, EVERYWHERE);
requirePhrase("wallet.en.json", wallet);
requirePhrase("proof.en.json", proof);

function walk(dir: string) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (name.endsWith(".tsx") && !SKIP_TSX.has(name)) {
      const literals = readFileSync(path, "utf8").match(/["'`][^"'`\n]{0,200}["'`]/g) ?? [];
      check(path, literals, GAMEPLAY);
    }
  }
}

walk(resolve(root, "apps/game/src"));

if (failures.length > 0) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("wording ok");
