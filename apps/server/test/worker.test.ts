import { exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { applySchema } from "./schema.js";
import { signedInitData, telegramHeaders } from "./telegramFixture.js";

describe("worker", () => {
  beforeAll(applySchema);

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
    const staleResponse = await exports.default.fetch("https://game.test/api/me", { headers: telegramHeaders(stale) });
    expect(staleResponse.status).toBe(401);

    const forged = await exports.default.fetch("https://game.test/api/me", {
      headers: telegramHeaders(`auth_date=${now}&user=${encodeURIComponent('{"id":1}')}&hash=00`),
    });
    expect(forged.status).toBe(401);

    const fresh = await signedInitData(now);
    const ok = await exports.default.fetch("https://game.test/api/me", { headers: telegramHeaders(fresh) });
    expect(ok.status, await ok.clone().text()).toBe(200);
    await expect(ok.json()).resolves.toEqual({
      tgId: "42",
      displayName: "Lofi",
      linkedAddress: null,
      profileId: null,
      startParam: null,
    });

    const replay = await exports.default.fetch("https://game.test/api/me", { headers: telegramHeaders(fresh) });
    expect(replay.status).toBe(401);
  });
});
