/**
 * Wording lint. All UI copy lives in en.json. proof.* holds the proof screen.
 * Banned words are the gambling and finance list. Wallet words are allowed.
 * Any string that says SUI must include the phrase "testnet SUI".
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const BANNED = ["bet", "wager", "gamble", "jackpot", "airdrop", "earn", "invest", "profit", "buy", "sell", "trade", "price", "mainnet", "nft"];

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

const failures: string[] = [];

function check(label: string, values: string[]) {
  const found = hits(values, BANNED);
  if (found.length > 0) failures.push(`${label}: ${found.join(" | ")}`);
  for (const value of values) {
    if (/\bSUI\b/.test(value) && !value.includes("testnet SUI")) failures.push(`${label} says SUI without "testnet SUI": ${value}`);
  }
}

const enValues: string[] = [];
stringsIn(JSON.parse(readFileSync(resolve(root, "apps/game/src/i18n/en.json"), "utf8")), enValues);
check("en.json", enValues);

function walk(dir: string) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (name.endsWith(".tsx")) {
      const literals = readFileSync(path, "utf8").match(/["'`][^"'`\n]{0,200}["'`]/g) ?? [];
      check(path, literals);
    }
  }
}

walk(resolve(root, "apps/game/src"));

if (failures.length > 0) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log("wording ok");
