import { existsSync, readFileSync } from "node:fs";

function load(path: string) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match?.[1] && match[2] && !process.env[match[1]]) process.env[match[1]] = match[2];
  }
}

load(".env.local");
if (!process.env.TEST_PLAYER_SECRET_KEY) {
  console.log("testnet-e2e skipped: set TEST_PLAYER_SECRET_KEY, fund the key at https://faucet.sui.io");
  process.exit(0);
}
console.log("testnet-e2e: the test key is present. Run scripts/smoke-signin.ts for the sign-in check.");
