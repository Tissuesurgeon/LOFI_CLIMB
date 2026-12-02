import { env, exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

describe("server scaffold", () => {
  it("returns health", async () => {
    const res = await exports.default.fetch("https://game.test/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it("omits CORS headers for a disallowed origin", async () => {
    const res = await exports.default.fetch("https://game.test/health", { headers: { Origin: "https://evil.example" } });
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
    expect(env.ALLOWED_ORIGINS).toContain("localhost");
  });

  it("allows the configured origin", async () => {
    const res = await exports.default.fetch("https://game.test/health", { headers: { Origin: "http://localhost:5173" } });
    expect(res.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
  });
});
