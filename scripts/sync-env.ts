/**
 * Writes the public deployment ids into the game's local env file and prints
 * the Worker commands. No bot token or session secret is written here.
 */
import { readFileSync, writeFileSync } from "node:fs";

interface Deployment {
  packageId: string;
  gameConfigId: string;
  leaderboardId: string;
  registryId: string;
  badgeArtId: string;
}

const dep = JSON.parse(readFileSync("deployments/testnet.json", "utf8")) as Deployment;
const appUrl = process.env.APP_URL ?? "";
const apiUrl = process.env.VITE_API_URL ?? "";

const gameEnv = [
  `VITE_API_URL=${apiUrl}`,
  "VITE_NETWORK=testnet",
  `VITE_APP_URL=${appUrl}`,
  "VITE_FAUCET_URL=https://faucet.sui.io",
  "VITE_BURNER_WALLET=false",
  `VITE_PACKAGE_ID=${dep.packageId}`,
  `VITE_GAME_CONFIG_ID=${dep.gameConfigId}`,
  `VITE_LEADERBOARD_ID=${dep.leaderboardId}`,
  `VITE_REGISTRY_ID=${dep.registryId}`,
  `VITE_BADGE_ART_ID=${dep.badgeArtId}`,
  "",
].join("\n");

writeFileSync("apps/game/.env.local", gameEnv);
console.log("Wrote apps/game/.env.local (gitignored).");
console.log("");
console.log("Worker vars. These ids are public. Paste each value when prompted.");
console.log("BOT_TOKEN, BOT_WEBHOOK_SECRET and SESSION_SECRET stay out of this file.");
const vars: Record<string, string> = {
  PACKAGE_ID: dep.packageId,
  GAME_CONFIG_ID: dep.gameConfigId,
  LEADERBOARD_ID: dep.leaderboardId,
  REGISTRY_ID: dep.registryId,
  APP_URL: appUrl,
};
for (const [name, value] of Object.entries(vars)) {
  console.log(`printf %s '${value}' | pnpm --dir apps/server exec wrangler secret put ${name}`);
}
