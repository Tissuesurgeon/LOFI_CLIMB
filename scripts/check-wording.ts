/**
 * Wording lint for gameplay copy.
 *
 * Scans apps/game/src/i18n/en.json. proof.en.json is exempt (prompt 1).
 * wallet.en.json is scanned by the stricter pass added in a later prompt.
 *
 * Banned words come from .cursor/rules/lofi-climb.mdc. Match is
 * case-insensitive and whole-word.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const BANNED = [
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

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const enPath = resolve(root, "apps/game/src/i18n/en.json");

function collectStrings(value: unknown, out: string[]): void {
  if (typeof value === "string") {
    out.push(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectStrings(item, out);
    return;
  }
  if (value !== null && typeof value === "object") {
    for (const item of Object.values(value)) collectStrings(item, out);
  }
}

const data: unknown = JSON.parse(readFileSync(enPath, "utf8"));
const strings: string[] = [];
collectStrings(data, strings);

const pattern = new RegExp(`\\b(?:${BANNED.join("|")})\\b`, "i");
const hits = strings.filter((value) => pattern.test(value));

if (hits.length > 0) {
  console.error(`Banned wording in ${enPath}:`);
  for (const hit of hits) console.error(` - ${hit}`);
  process.exit(1);
}

console.log("wording ok");
