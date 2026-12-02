import { existsSync, readFileSync } from "node:fs";

function load(path: string) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match?.[1] && match[2] && !process.env[match[1]]) process.env[match[1]] = match[2];
  }
}

load(".env.local");

async function main() {
  const server = process.env.SERVER_URL;
  const app = process.env.APP_URL;
  if (!server || !app) {
    console.log("smoke-deployed skipped: set SERVER_URL and APP_URL after wrangler login");
    return;
  }
  const health = await fetch(`${server}/health`);
  if (!health.ok) throw new Error("health failed");
  const page = await fetch(app);
  if (!page.ok) throw new Error("frontend failed");
  const preview = await fetch(`${server}/s/ref/test`);
  console.log("preview", preview.status);
  console.log("package", process.env.PACKAGE_ID ?? "see deployments/testnet.json");
}

void main();
