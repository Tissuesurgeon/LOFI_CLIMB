import { Hono } from "hono";
import type { Authed } from "../auth/guard.js";
import { requireSession } from "../auth/guard.js";
import { chain, ingestRun, shortAddress, type BoardRow } from "../indexer.js";

export const reportRoutes = new Hono<Authed>();

const cache = new Map<string, { at: number; body: unknown }>();

reportRoutes.post("/run/report", requireSession, async (c) => {
  const address = c.get("address");
  const body = await c.req.json<{ digest?: string; crewCode?: string; ghostCode?: string }>().catch(
    (): { digest?: string; crewCode?: string; ghostCode?: string } => ({}),
  );
  const loaded = await chain.load(body.digest ?? "");
  if (!loaded) return c.json({ error: "transaction not found" }, 404);
  try {
    const saved = await ingestRun(c.env.DB, {
      digest: body.digest ?? "",
      address,
      packageId: c.env.PACKAGE_ID,
      tx: loaded,
      crewCode: body.crewCode ?? null,
    });
    if (body.ghostCode && !saved.duplicate) {
      await c.env.DB.prepare("INSERT INTO share_codes (code, kind, ref, created_at) VALUES (?, 'ghost', ?, ?) ON CONFLICT(code) DO NOTHING")
        .bind(body.ghostCode, body.digest ?? "", Date.now())
        .run();
    }
    return c.json(saved);
  } catch (error) {
    const status = error instanceof Error && "status" in error ? Number(error.status) : 500;
    return c.json({ error: "report refused" }, status === 403 || status === 400 ? status : 500);
  }
});

reportRoutes.get("/leaderboard", requireSession, async (c) => {
  const scope = c.req.query("scope") ?? "global";
  if (scope === "friends") return c.json({ error: "not ready" }, 501);
  const crew = c.req.query("crew") ?? "";
  const key = `${scope}:${crew}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 15_000) return c.json(hit.body);
  const rows = scope === "crew" ? await crewRows(c.env.DB, crew) : await globalRows(c.env.DB);
  const named = await withNames(c.env.DB, rows);
  const body = { rows: named };
  cache.set(key, { at: Date.now(), body });
  return c.json(body);
});

async function globalRows(db: D1Database): Promise<BoardRow[]> {
  const onChain = await chain.leaderboard();
  if (onChain.length > 0) return onChain;
  const stored = await db
    .prepare("SELECT address, best_altitude, best_ledge FROM scores WHERE season = 1 AND crew_code = '' ORDER BY best_altitude DESC LIMIT 10")
    .all<{ address: string; best_altitude: number; best_ledge: number }>();
  return stored.results.map((row) => ({ address: row.address, altitude: row.best_altitude, ledge: row.best_ledge }));
}

async function crewRows(db: D1Database, crew: string): Promise<BoardRow[]> {
  const stored = await db
    .prepare("SELECT address, best_altitude, best_ledge FROM scores WHERE season = 1 AND crew_code = ? ORDER BY best_altitude DESC LIMIT 10")
    .bind(crew)
    .all<{ address: string; best_altitude: number; best_ledge: number }>();
  return stored.results.map((row) => ({ address: row.address, altitude: row.best_altitude, ledge: row.best_ledge }));
}

async function withNames(db: D1Database, rows: BoardRow[]) {
  const named = [];
  for (const row of rows) {
    const user = await db.prepare("SELECT display_name FROM users WHERE address = ?").bind(row.address).first<{ display_name: string | null }>();
    named.push({ ...row, name: user?.display_name || shortAddress(row.address) });
  }
  return named;
}

export async function backfill(env: Env) {
  const found = await chain.poll(env.PACKAGE_ID);
  for (const item of found) {
    const user = await env.DB.prepare("SELECT address FROM users WHERE lower(address) = lower(?)").bind(item.tx.sender).first<{ address: string }>();
    if (!user) continue;
    try {
      await ingestRun(env.DB, { digest: item.digest, address: user.address, packageId: env.PACKAGE_ID, tx: item.tx });
    } catch {
      // A digest that is not a finished run is skipped.
    }
  }
}
