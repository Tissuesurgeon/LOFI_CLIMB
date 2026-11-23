import { Hono } from "hono";
import { botWebhook } from "./bot/webhook.js";
import { requirePlayer, type Player } from "./auth/player.js";
import { linkRoutes } from "./routes/link.js";
import { shareRoutes } from "./routes/share.js";

const app = new Hono<{ Bindings: Env; Variables: { player: Player } }>();

app.get("/health", (c) => c.json({ ok: true }));

app.post("/bot", botWebhook);
app.route("/api/link", linkRoutes);
app.route("/api/share", shareRoutes);

app.get("/api/me", requirePlayer, async (c) => {
  const player = c.get("player");
  const row = await c.env.DB.prepare(
    "SELECT first_name, username, address, profile_id FROM users WHERE telegram_id = ?",
  )
    .bind(player.tgId)
    .first<{ first_name: string | null; username: string | null; address: string | null; profile_id: string | null }>();
  return c.json({
    tgId: player.tgId,
    displayName: row?.first_name ?? row?.username ?? player.displayName,
    linkedAddress: row?.address ?? null,
    profileId: row?.profile_id ?? null,
    startParam: player.startParam,
  });
});

export default app;
