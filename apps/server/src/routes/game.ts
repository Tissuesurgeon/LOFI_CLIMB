import { Hono } from "hono";
import { requirePlayer, requireTelegram, type Player } from "../auth/player.js";
import { chain, ingestRun } from "../indexer.js";

export const gameRoutes = new Hono<{ Bindings: Env; Variables: { player: Player } }>();

gameRoutes.post("/run/report", requirePlayer, async (c) => {
  const player = c.get("player");
  const linked = await c.env.DB.prepare("SELECT address FROM users WHERE telegram_id = ?")
    .bind(player.tgId)
    .first<{ address: string | null }>();
  if (!linked?.address) return c.json({ error: "link an account first" }, 401);
  const body = await c.req.json<{ digest?: string; ghostCode?: string }>();
  const loaded = await chain.load(body.digest ?? "");
  if (!loaded) return c.json({ error: "transaction not found" }, 404);
  const groupScope = player.startParam?.startsWith("grp_") ? player.startParam : null;
  try {
    const saved = await ingestRun(c.env.DB, {
      digest: body.digest ?? "",
      address: linked.address,
      tx: loaded,
      groupScope,
      ghostCode: body.ghostCode ?? null,
    });
    return c.json(saved);
  } catch (error) {
    const status = error instanceof Error && "status" in error ? Number(error.status) : 500;
    const message = error instanceof Error ? error.message : "report failed";
    return c.json({ error: message }, status === 403 || status === 400 ? status : 500);
  }
});

gameRoutes.get("/leaderboard", requirePlayer, async (c) => {
  const scope = c.req.query("scope") ?? "global";
  if (scope === "friends") return c.json({ error: "not ready" }, 501);
  const player = c.get("player");
  const key = scope === "group" ? player.startParam : "global";
  if (scope === "group" && !key?.startsWith("grp_")) return c.json({ rows: [] });
  const rows = await c.env.DB.prepare(
    "SELECT address, best, ledge FROM scores WHERE scope = ? ORDER BY best DESC LIMIT 10",
  )
    .bind(key)
    .all();
  return c.json({ rows: rows.results });
});

gameRoutes.get("/ghost/:code", async (c) => {
  const row = await c.env.DB.prepare("SELECT code, ledge, steps_json FROM ghosts WHERE code = ?")
    .bind(c.req.param("code"))
    .first<{ code: string; ledge: number; steps_json: string }>();
  if (!row) return c.json({ error: "no ghost" }, 404);
  return c.json({ code: row.code, ledge: row.ledge, steps: JSON.parse(row.steps_json) });
});

gameRoutes.post("/reminders/optin", requireTelegram, async (c) => {
  const player = c.get("player");
  if (!player.user?.allows_write_to_pm) return c.json({ error: "write access is off" }, 403);
  const body = await c.req.json<{ hour?: number }>();
  const hour = body.hour ?? -1;
  if (hour < 0 || hour > 23) return c.json({ error: "hour must be 0 to 23" }, 400);
  await c.env.DB.prepare("UPDATE users SET allows_write = 1, remind_hour = ? WHERE telegram_id = ?")
    .bind(hour, player.tgId)
    .run();
  return c.json({ hour });
});
