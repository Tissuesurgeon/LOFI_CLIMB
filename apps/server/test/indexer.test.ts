import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { chain, remindDue, type LoadedTx } from "../src/indexer.js";
import { applySchema } from "./schema.js";
import { signedInitData, telegramHeaders } from "./telegramFixture.js";

const ADDRESS = `0x${"ab".repeat(32)}`;
const OTHER = `0x${"cd".repeat(32)}`;

function finished(sender: string): LoadedTx {
  return {
    sender,
    events: [
      {
        type: "0xpkg::events::Climbed",
        parsedJson: { run: "0x1", ledge: 2, altitude: 22, avalanche: false, saved: false, golden: true },
      },
      {
        type: "0xpkg::events::RunEnded",
        parsedJson: { profile: "0x1", ledge: 2, banked: 22, avalanche: false, near_best: true },
      },
    ],
  };
}

describe("indexer", () => {
  beforeAll(async () => {
    await applySchema();
    await env.DB.prepare(
      "INSERT INTO users (telegram_id, first_name, created_at, address, linked_at) VALUES ('42', 'Lofi', 1, ?, 1)",
    )
      .bind(ADDRESS)
      .run();
  });

  it("stores a chain run for the global and group boards and rejects someone else's digest", async () => {
    chain.load = async () => finished(OTHER);
    const foreign = await exports.default.fetch("https://game.test/api/run/report", {
      method: "POST",
      headers: { ...telegramHeaders(await signedInitData(Math.floor(Date.now() / 1000), 42, "grp_camp")), "content-type": "application/json" },
      body: JSON.stringify({ digest: "foreign" }),
    });
    expect(foreign.status).toBe(403);

    chain.load = async () => finished(ADDRESS);
    const saved = await exports.default.fetch("https://game.test/api/run/report", {
      method: "POST",
      headers: { ...telegramHeaders(await signedInitData(Math.floor(Date.now() / 1000), 42, "grp_camp")), "content-type": "application/json" },
      body: JSON.stringify({ digest: "own", ghostCode: "ada" }),
    });
    expect(saved.status, await saved.clone().text()).toBe(200);

    const board = await exports.default.fetch("https://game.test/api/leaderboard?scope=group", {
      headers: telegramHeaders(await signedInitData(Math.floor(Date.now() / 1000), 42, "grp_camp")),
    });
    const body = await board.json<{ rows: { best: number }[] }>();
    expect(body.rows[0]?.best).toBe(22);
    const global = await env.DB.prepare("SELECT best FROM scores WHERE scope = 'global'").first<{ best: number }>();
    expect(global?.best).toBe(22);
    const ghost = await exports.default.fetch("https://game.test/api/ghost/ada");
    await expect(ghost.json()).resolves.toMatchObject({ ledge: 2 });
  });

  it("reminds once a day, skips a player who already climbed, throttles, and stops after a 403", async () => {
    const now = Date.UTC(2026, 10, 23, 15, 0, 0);
    const day = Math.floor(now / 86_400_000);
    await env.DB.prepare(
      "INSERT INTO users (telegram_id, created_at, allows_write, remind_hour, last_played_day) VALUES ('played', 1, 1, 15, ?)",
    )
      .bind(day)
      .run();
    await env.DB.prepare(
      "INSERT INTO users (telegram_id, created_at, allows_write, remind_hour) VALUES ('ready', 1, 1, 15), ('blocked', 1, 1, 15)",
    ).run();
    const sent: string[] = [];
    const first = await remindDue(env.DB, now, async (tgId) => {
      sent.push(tgId);
      if (tgId === "blocked") throw Object.assign(new Error("blocked"), { status: 403 });
    });
    expect(first).toBe(1);
    expect(sent).toContain("ready");
    expect(sent).not.toContain("played");
    const again = await remindDue(env.DB, now, async (tgId) => {
      sent.push(tgId);
    });
    expect(again).toBe(0);
    const blocked = await env.DB.prepare("SELECT allows_write FROM users WHERE telegram_id = 'blocked'").first<{ allows_write: number }>();
    expect(blocked?.allows_write).toBe(0);

    for (let i = 0; i < 3; i += 1) {
      await env.DB.prepare(
        "INSERT INTO users (telegram_id, created_at, allows_write, remind_hour) VALUES (?, 1, 1, 15)",
      )
        .bind(`extra-${i}`)
        .run();
    }
    expect(await remindDue(env.DB, now, async () => {}, 2)).toBe(2);
  });
});
