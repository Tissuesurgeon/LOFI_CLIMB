import { existsSync, readFileSync } from "node:fs";

function loadEnv(path: string) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (match?.[1] && match[2] && !process.env[match[1]]) process.env[match[1]] = match[2];
  }
}

async function main() {
  loadEnv(".env.local");
  const token = process.env.BOT_TOKEN;
  const url = process.env.APP_URL;
  if (!token || !url) {
    console.log("set-menu-button skipped: set BOT_TOKEN and APP_URL");
    return;
  }
  const response = await fetch(`https://api.telegram.org/bot${token}/setChatMenuButton`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ menu_button: { type: "web_app", text: "Play", web_app: { url } } }),
  });
  console.log(await response.json());
}

main();
