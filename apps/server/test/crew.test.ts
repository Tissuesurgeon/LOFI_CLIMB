import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { signSession } from "../src/auth/session.js";
import { chain, type LoadedTx } from "../src/indexer.js";
import { applySchema } from "./schema.js";

const OWNER = `0x${"11".repeat(32)}`;
const FRIEND = `0x${"22".repeat(32)}`;
const OUTSIDER = `0x${"33".repeat(32)}`;

describe("crews", () => {
  beforeAll(async () => {
    await applySchema();
    for (const address of [OWNER, FRIEND, OUTSIDER]) {
      await env.DB.prepare("INSERT INTO users (address, created_at, referral_code, display_name) VALUES (?, 1, ?, ?)").bind(address, address.slice(2, 10), address === OWNER ? "Ada" : address === FRIEND ? "Bea" : "Cam").run();
    }
  });

  it("creates, joins, orders the board, ignores a non-member, and leaves", async () => {
    const owner = await signSession("test-session-secret", { address: OWNER, exp: Date.now() + 60_000 });
    const friend = await signSession("test-session-secret", { address: FRIEND, exp: Date.now() + 60_000 });
    const outsider = await signSession("test-session-secret", { address: OUTSIDER, exp: Date.now() + 60_000 });
    const created = await exports.default.fetch("https://game.test/api/crew", {
      method: "POST",
      headers: { Authorization: `Bearer ${owner}`, "content-type": "application/json" },
      body: JSON.stringify({ name: "Ice Camp" }),
    });
    expect(created.status, await created.clone().text()).toBe(200);
    const crew = (await created.json()) as { code: string };
    expect(crew.code).toMatch(/^[A-Z2-9]{6}$/);

    const joined = await exports.default.fetch("https://game.test/api/crew/join", {
      method: "POST",
      headers: { Authorization: `Bearer ${friend}`, "content-type": "application/json" },
      body: JSON.stringify({ code: crew.code }),
    });
    expect(joined.status).toBe(200);
    const again = await exports.default.fetch("https://game.test/api/crew/join", {
      method: "POST",
      headers: { Authorization: `Bearer ${friend}`, "content-type": "application/json" },
      body: JSON.stringify({ code: crew.code }),
    });
    expect(again.status).toBe(200);

    const finished = (sender: string, banked: number): LoadedTx => ({
      sender,
      packageId: env.PACKAGE_ID,
      events: [
        { type: `${env.PACKAGE_ID}::events::RunEnded`, parsedJson: { profile: "0x1", ledge: 2, banked, avalanche: false, near_best: false } },
      ],
    });
    chain.load = async (digest: string) => finished(digest.endsWith("out") ? OUTSIDER : FRIEND, digest.endsWith("out") ? 999 : 50);
    await exports.default.fetch("https://game.test/api/run/report", {
      method: "POST",
      headers: { Authorization: `Bearer ${outsider}`, "content-type": "application/json" },
      body: JSON.stringify({ digest: "crew-out", crewCode: crew.code }),
    });
    await exports.default.fetch("https://game.test/api/run/report", {
      method: "POST",
      headers: { Authorization: `Bearer ${friend}`, "content-type": "application/json" },
      body: JSON.stringify({ digest: "crew-in", crewCode: crew.code }),
    });
    const board = await exports.default.fetch(`https://game.test/api/leaderboard?scope=crew&crew=${crew.code}`, {
      headers: { Authorization: `Bearer ${owner}` },
    });
    const rows = ((await board.json()) as { rows: { name: string; altitude: number }[] }).rows;
    expect(rows.map((row) => row.name)).toEqual(["Bea"]);
    expect(rows[0]?.altitude).toBe(50);

    const detail = await exports.default.fetch(`https://game.test/api/crew/${crew.code}`, { headers: { Authorization: `Bearer ${friend}` } });
    expect(await detail.json()).toMatchObject({ name: "Ice Camp", members: 2, rank: 1 });

    for (let i = 0; i < 5; i += 1) {
      const extra = await exports.default.fetch("https://game.test/api/crew", {
        method: "POST",
        headers: { Authorization: `Bearer ${owner}`, "content-type": "application/json" },
        body: JSON.stringify({ name: `Camp ${i}` }),
      });
      expect(extra.status).toBe(i < 4 ? 200 : 429);
    }

    const left = await exports.default.fetch("https://game.test/api/crew/leave", {
      method: "POST",
      headers: { Authorization: `Bearer ${friend}`, "content-type": "application/json" },
      body: JSON.stringify({ code: crew.code }),
    });
    expect(left.status).toBe(200);
    const after = await env.DB.prepare("SELECT count(*) AS n FROM crew_members WHERE code = ? AND address = ?").bind(crew.code, FRIEND).first<{ n: number }>();
    expect(after?.n).toBe(0);
  });
});
