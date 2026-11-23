import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { applySchema } from "./schema.js";
import { signedInitData, telegramHeaders } from "./telegramFixture.js";

describe("referrals", () => {
  beforeAll(async () => {
    await applySchema();
    await env.DB.prepare("INSERT INTO referrals (code, telegram_id, created_at) VALUES ('ada', '7', 1)").run();
    await env.DB.prepare("INSERT INTO users (telegram_id, created_at) VALUES ('42', 1), ('7', 1)").run();
  });

  it("accepts a referral once and never from the owner", async () => {
    const self = await exports.default.fetch("https://game.test/api/referral/accept", {
      method: "POST",
      headers: { ...telegramHeaders(await signedInitData(Math.floor(Date.now() / 1000), 7)), "content-type": "application/json" },
      body: JSON.stringify({ code: "ada" }),
    });
    expect(self.status).toBe(400);
    const headers = () => telegramHeaders(signedInitData(Math.floor(Date.now() / 1000), 42));
    const firstInit = await signedInitData(Math.floor(Date.now() / 1000), 42);
    const first = await exports.default.fetch("https://game.test/api/referral/accept", {
      method: "POST",
      headers: { ...telegramHeaders(firstInit), "content-type": "application/json" },
      body: JSON.stringify({ code: "ada" }),
    });
    expect(first.status, await first.clone().text()).toBe(200);
    const second = await exports.default.fetch("https://game.test/api/referral/accept", {
      method: "POST",
      headers: { ...telegramHeaders(await signedInitData(Math.floor(Date.now() / 1000), 42)), "content-type": "application/json" },
      body: JSON.stringify({ code: "ada" }),
    });
    expect(second.status).toBe(409);
    void headers;
  });
});
