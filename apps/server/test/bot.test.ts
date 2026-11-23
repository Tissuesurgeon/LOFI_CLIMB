import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { reserveSend, telegram } from "../src/bot/api.js";
import { planUpdate } from "../src/bot/webhook.js";
import { applySchema } from "./schema.js";

const bot = { APP_URL: "http://localhost:5173", BOT_USERNAME: "lofi_climb_bot", MINI_APP_SHORT_NAME: "play" };

describe("bot", () => {
  beforeAll(applySchema);

  it("rejects a webhook without the secret and accepts one with it", async () => {
    const missing = await exports.default.fetch("https://game.test/bot", { method: "POST", body: "{}" });
    expect(missing.status).toBe(403);
    const ok = await exports.default.fetch("https://game.test/bot", {
      method: "POST",
      headers: { "X-Telegram-Bot-Api-Secret-Token": "test-webhook-secret", "content-type": "application/json" },
      body: JSON.stringify({ update_id: 1 }),
    });
    expect(ok.status).toBe(200);
  });

  it("builds start, group, top and ghost buttons", async () => {
    for (const payload of ["ref_ada", "ghost_ada", "grp_ada"]) {
      const [reply] = await planUpdate(env.DB, bot, {
        message: { text: `/start ${payload}`, chat: { id: 7, type: "private" }, from: { id: 7 } },
      });
      const markup = reply?.body.reply_markup as { inline_keyboard: { url?: string; web_app?: { url: string } }[][] };
      expect(markup.inline_keyboard[0]?.[0]?.web_app?.url).toBe(bot.APP_URL);
      expect(markup.inline_keyboard[1]?.[0]?.url).toBe(
        `https://t.me/lofi_climb_bot/play?startapp=${payload}`,
      );
    }

    const [play] = await planUpdate(env.DB, bot, {
      message: { text: "/play", chat: { id: 9, type: "group", title: "Camp" }, from: { id: 7 } },
    });
    const playUrl = ((play?.body.reply_markup as { inline_keyboard: { url: string }[][] }).inline_keyboard[0]?.[0]?.url) ?? "";
    expect(playUrl).toMatch(/startapp=grp_/);

    await env.DB.prepare("INSERT INTO scores (season, scope, address, best, ledge, updated_at) VALUES (1, ?, ?, 120, 8, 1)")
      .bind(playUrl.split("startapp=")[1], "0xabc123")
      .run();
    const [top] = await planUpdate(env.DB, bot, {
      message: { text: "/top", chat: { id: 9, type: "group" }, from: { id: 7 } },
    });
    expect(top?.body.text).toContain("1. 0xabc1… 120 m");

    const [inline] = await planUpdate(env.DB, bot, { inline_query: { id: "q1", query: "ghost_ada", from: { id: 7 } } });
    const result = (inline?.body.results as { reply_markup: { inline_keyboard: { url: string }[][] } }[])[0];
    expect(result?.reply_markup.inline_keyboard[0]?.[0]?.url).toContain("startapp=ghost_ada");
    expect(inline?.body.is_personal).toBe(true);
  });

  it("delays a second message in the same second and retries a 429", async () => {
    const now = 1_700_000_000_000;
    expect(await reserveSend(env.DB, "7", false, now)).toBe(0);
    expect(await reserveSend(env.DB, "7", false, now)).toBeGreaterThan(0);

    const waits: number[] = [];
    let calls = 0;
    const fetchImpl = (async () => {
      calls += 1;
      if (calls === 1) {
        return new Response(JSON.stringify({ parameters: { retry_after: 2 } }), { status: 429 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as typeof fetch;
    await telegram("token", "sendMessage", { chat_id: 1 }, fetchImpl, async (ms) => {
      waits.push(ms);
    });
    expect(waits).toEqual([2000]);
    expect(calls).toBe(2);
  });
});
