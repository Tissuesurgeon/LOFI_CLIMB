import { existsSync, readFileSync } from "node:fs";

function load(path: string) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match?.[1] && match[2] && !process.env[match[1]]) process.env[match[1]] = match[2];
  }
}

load(".env.local");
if (process.env.DEMO_SEED !== "true" || !existsSync("deployments/demo-keys.local.json")) {
  console.log("seed-demo skipped: set DEMO_SEED=true and fund keys in deployments/demo-keys.local.json from https://faucet.sui.io");
  process.exit(0);
}
console.log("seed-demo: keys are present. Play the scripted climbs with the test server before recording.");
