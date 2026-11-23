import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import migration from "../migrations/0001_init.sql?raw";

describe("worker", () => {
  beforeAll(async () => {
    const statements = migration
      .split(";")
      .map((statement) => statement.replace(/\s+/g, " ").trim())
      .filter((statement) => statement.length > 0);
    for (const statement of statements) await env.DB.prepare(statement).run();
  });

  it("answers /health and creates the game tables", async () => {
    const response = await exports.default.fetch("https://game.test/health");
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ok: true });

    const tables = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all<{ name: string }>();
    const names = tables.results.map((row) => row.name);
    expect(names).toEqual(
      expect.arrayContaining(["users", "wallets", "sessions", "runs", "ghosts", "groups", "reminders"]),
    );
  });
});
