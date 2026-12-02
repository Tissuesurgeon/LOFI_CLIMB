import { env, exports } from "cloudflare:workers";
import { beforeAll, describe, expect, it } from "vitest";
import { signSession } from "../src/auth/session.js";
import { chain, type LoadedTx } from "../src/indexer.js";
import { backfill } from "../src/routes/report.js";
import { applySchema } from "./schema.js";

const ADDRESS = `0x${"ab".repeat(32)}`;
const OTHER = `0x${"cd".repeat(32)}`;

function tx(sender: string, packageId: string, banked = 40): LoadedTx {
  return {
    sender,
    packageId,
    events: [
      { type: `${packageId}::events::Climbed`, parsedJson: { ledge: 2, altitude: banked, golden: true, saved: false, avalanche: false, run: "0x1" } },
      { type: `${packageId}::events::RunEnded`, parsedJson: { profile: "0x1", ledge: 2, banked, avalanche: false, near_best: false } },
    ],
  };
}

async function sessionFor(address: string) {
  await env.DB.prepare("INSERT INTO users (address, created_at, referral_code, display_name) VALUES (?, 1, ?, ?)").bind(address, address.slice(2, 10), address === ADDRESS ? "Ada" : null).run();
  return signSession("test-session-secret", { address, exp: Date.now() + 60_000 });
}

describe("run reports", () => {
  beforeAll(applySchema);

  it("rejects another sender and a foreign package, then records global and crew scores once", async () => {
    const session = await sessionFor(ADDRESS);
    await sessionFor(OTHER);
    await env.DB.prepare("INSERT INTO crews (code, name, owner_address, created_at) VALUES ('CREW01', 'Ice', ?, 1)").bind(ADDRESS).run();
    await env.DB.prepare("INSERT INTO crew_members (code, address, joined_at) VALUES ('CREW01', ?, 1)").bind(ADDRESS).run();
    const headers = { Authorization: `Bearer ${session}`, "content-type": "application/json" };
    chain.load = async () => tx(OTHER, env.PACKAGE_ID);
    const foreignSender = await exports.default.fetch("https://game.test/api/run/report", {
      method: "POST",
      headers,
      body: JSON.stringify({ digest: "digest-other" }),
    });
    expect(foreignSender.status).toBe(403);

    chain.load = async () => tx(ADDRESS, `0x${"11".repeat(32)}`);
    const foreignPackage = await exports.default.fetch("https://game.test/api/run/report", {
      method: "POST",
      headers,
      body: JSON.stringify({ digest: "digest-pkg" }),
    });
    expect(foreignPackage.status).toBe(400);

    chain.load = async () => tx(ADDRESS, env.PACKAGE_ID, 80);
    const first = await exports.default.fetch("https://game.test/api/run/report", {
      method: "POST",
      headers,
      body: JSON.stringify({ digest: "digest-ok", crewCode: "CREW01" }),
    });
    expect(first.status, await first.clone().text()).toBe(200);
    const second = await exports.default.fetch("https://game.test/api/run/report", {
      method: "POST",
      headers,
      body: JSON.stringify({ digest: "digest-ok", crewCode: "CREW01" }),
    });
    const again = (await second.json()) as { duplicate: boolean };
    expect(again.duplicate).toBe(true);
    const scores = await env.DB.prepare("SELECT crew_code, best_altitude FROM scores WHERE address = ? ORDER BY crew_code").bind(ADDRESS).all<{ crew_code: string; best_altitude: number }>();
    expect(scores.results).toEqual([
      { crew_code: "", best_altitude: 80 },
      { crew_code: "CREW01", best_altitude: 80 },
    ]);

    chain.poll = async () => [{ digest: "digest-backfill", tx: tx(OTHER, env.PACKAGE_ID, 12) }];
    await backfill(env);
    const backfilled = await env.DB.prepare("SELECT best_altitude FROM scores WHERE address = ? AND crew_code = ''").bind(OTHER).first<{ best_altitude: number }>();
    expect(backfilled?.best_altitude).toBe(12);

    chain.leaderboard = async () => [{ address: ADDRESS, altitude: 80, ledge: 2 }];
    const board = await exports.default.fetch("https://game.test/api/leaderboard?scope=global", { headers });
    const body = (await board.json()) as { rows: { name: string }[] };
    expect(body.rows[0]?.name).toBe("Ada");
    const unnamed = await env.DB.prepare("SELECT address FROM users WHERE display_name IS NULL").bind().first<{ address: string }>();
    expect(unnamed?.address.slice(0, 6)).toBe("0xcdcd");
    const crewBoard = await exports.default.fetch("https://game.test/api/leaderboard?scope=crew&crew=CREW01", { headers });
    const crewBody = (await crewBoard.json()) as { rows: { name: string; altitude: number }[] };
    expect(crewBody.rows[0]).toMatchObject({ name: "Ada", altitude: 80 });
  });
});
