import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { signSession } from "../src/auth/session.js";
import { applySchema } from "./schema.js";

const OWNER = `0x${"aa".repeat(32)}`;
const FRIEND = `0x${"bb".repeat(32)}`;

describe("share links", () => {
  beforeAll(async () => {
    await applySchema();
    await env.DB.prepare("INSERT INTO users (address, created_at, referral_code, display_name) VALUES (?, 1, 'ownerref', ?), (?, 1, 'friendref', NULL)")
      .bind(OWNER, "<script>", FRIEND)
      .run();
    await env.DB.prepare("INSERT INTO runs (run_id, address, path_json, banked, ledge, digest, created_at) VALUES ('r1', ?, '[]', 10, 3, 'owned-digest', 1)")
      .bind(OWNER)
      .run();
  });

  it("refuses another player's digest, accepts a referral once, and escapes preview text", async () => {
    const friend = await signSession("test-session-secret", { address: FRIEND, exp: Date.now() + 60_000 });
    const owner = await signSession("test-session-secret", { address: OWNER, exp: Date.now() + 60_000 });
    const stolen = await exports.default.fetch("https://game.test/api/share/ghost", {
      method: "POST",
      headers: { Authorization: `Bearer ${friend}`, "content-type": "application/json" },
      body: JSON.stringify({ digest: "owned-digest" }),
    });
    expect(stolen.status).toBe(403);

    const shared = await exports.default.fetch("https://game.test/api/share/ghost", {
      method: "POST",
      headers: { Authorization: `Bearer ${owner}`, "content-type": "application/json" },
      body: JSON.stringify({ digest: "owned-digest" }),
    });
    expect(shared.status).toBe(200);
    const card = (await shared.json()) as { code: string };
    expect(card.code).toMatch(/^[A-Za-z0-9]{8}$/);

    const self = await exports.default.fetch("https://game.test/api/referral/accept", {
      method: "POST",
      headers: { Authorization: `Bearer ${owner}`, "content-type": "application/json" },
      body: JSON.stringify({ code: "ownerref" }),
    });
    expect(self.status).toBe(400);
    const accepted = await exports.default.fetch("https://game.test/api/referral/accept", {
      method: "POST",
      headers: { Authorization: `Bearer ${friend}`, "content-type": "application/json" },
      body: JSON.stringify({ code: "ownerref" }),
    });
    expect(accepted.status).toBe(200);
    const twice = await exports.default.fetch("https://game.test/api/referral/accept", {
      method: "POST",
      headers: { Authorization: `Bearer ${friend}`, "content-type": "application/json" },
      body: JSON.stringify({ code: "ownerref" }),
    });
    expect(twice.status).toBe(409);

    const html = await exports.default.fetch(`https://game.test/s/ghost/${card.code}`);
    const text = await html.text();
    expect(text).toContain("og:title");
    expect(text).toContain("&lt;script&gt;");
    expect(text).not.toContain("<script>");
  });
});
