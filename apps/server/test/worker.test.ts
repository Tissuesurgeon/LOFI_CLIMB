import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import migration from "../migrations/0001_init.sql?raw";
import { signInitData } from "../src/telegram.js";

const BOT = "123456:test-bot-token";

async function signedInitData(authDate: number, userId = 42): Promise<string> {
  const user = JSON.stringify({ id: userId, username: "lofi", first_name: "Lofi" });
  const pairs = [`auth_date=${authDate}`, `user=${user}`].sort();
  const hash = await signInitData(BOT, pairs.join("\n"));
  return `${pairs.join("&")}&hash=${hash}`;
}

describe("worker", () => {
  beforeAll(async () => {
    const statements = migration
      .split(";")
      .map((statement) => statement.replace(/\s+/g, " ").trim())
      .filter((statement) => statement.length > 0);
    for (const statement of statements) await env.DB.prepare(statement).run();
  });

  it("answers /health without a session", async () => {
    const response = await exports.default.fetch("https://game.test/health");
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ok: true });
  });

  it("rejects a missing, stale, forged, or replayed initData", async () => {
    const missing = await exports.default.fetch("https://game.test/api/me");
    expect(missing.status).toBe(401);

    const now = Math.floor(Date.now() / 1000);
    const stale = await signedInitData(now - 3601);
    const staleResponse = await exports.default.fetch("https://game.test/api/me", {
      headers: { "X-Telegram-Init-Data": stale },
    });
    expect(staleResponse.status).toBe(401);

    const forged = await exports.default.fetch("https://game.test/api/me", {
      headers: { "X-Telegram-Init-Data": `auth_date=${now}&user=${encodeURIComponent('{"id":1}')}&hash=00` },
    });
    expect(forged.status).toBe(401);

    const fresh = await signedInitData(now);
    const ok = await exports.default.fetch("https://game.test/api/me", { headers: { "X-Telegram-Init-Data": fresh } });
    expect(ok.status, await ok.clone().text()).toBe(200);
    await expect(ok.json()).resolves.toEqual({ telegramId: "42" });

    const replay = await exports.default.fetch("https://game.test/api/me", { headers: { "X-Telegram-Init-Data": fresh } });
    expect(replay.status).toBe(401);

    const tables = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all<{ name: string }>();
    const names = tables.results.map((row) => row.name);
    expect(names).toEqual(expect.arrayContaining(["users", "wallets", "runs", "ghosts", "seen_init_hashes"]));
  });
});
