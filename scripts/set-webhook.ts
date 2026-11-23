import { existsSync, readFileSync } from "node:fs";

function loadEnv(path: string) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match?.[1] && match[2] && !process.env[match[1]]) process.env[match[1]] = match[2];
  }
}

async function main() {
  loadEnv("apps/server/.dev.vars");
  const token = process.env.BOT_TOKEN;
  const secret = process.env.BOT_WEBHOOK_SECRET;
  const server = process.env.SERVER_URL;
  if (!token || !secret || !server) {
    console.log("set-webhook skipped: set BOT_TOKEN, BOT_WEBHOOK_SECRET and SERVER_URL");
    return;
  }
  const response = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      url: `${server}/bot`,
      secret_token: secret,
      allowed_updates: ["message", "inline_query", "my_chat_member"],
      drop_pending_updates: true,
    }),
  });
  console.log(await response.json());
  const info = await fetch(`https://api.telegram.org/bot${token}/getWebhookInfo`);
  console.log(await info.json());
}

main();
