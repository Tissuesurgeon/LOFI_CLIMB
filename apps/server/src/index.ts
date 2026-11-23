import { Hono } from "hono";
import { botWebhook } from "./bot/webhook.js";
import { requirePlayer, type Player } from "./auth/player.js";
import { linkRoutes } from "./routes/link.js";
import { gameRoutes } from "./routes/game.js";
import { shareRoutes } from "./routes/share.js";
import { remindDue, chain } from "./indexer.js";

export const app = new Hono<{ Bindings: Env; Variables: { player: Player } }>();

app.get("/health", (c) => c.json({ ok: true }));

app.post("/bot", botWebhook);
app.route("/api/link", linkRoutes);
app.route("/api/share", shareRoutes);
app.route("/api", gameRoutes);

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

export default {
  fetch: app.fetch.bind(app),
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(
      (async () => {
        const found = await chain.poll(env.PACKAGE_ID);
        for (const item of found) {
          const linked = await env.DB.prepare("SELECT address FROM users WHERE lower(address) = lower(?)")
            .bind(item.tx.sender)
            .first<{ address: string }>();
          if (!linked) continue;
          await ingestSafe(env.DB, item.digest, linked.address, item.tx);
        }
        await remindDue(env.DB, Date.now(), async (tgId) => {
          const { telegram } = await import("./bot/api.js");
          await telegram(env.BOT_TOKEN, "sendMessage", {
            chat_id: Number(tgId),
            text: "Lofi is still at base camp. Today's runs are ready.",
            reply_markup: { inline_keyboard: [[{ text: "Play", web_app: { url: env.APP_URL } }]] },
          });
        });
      })(),
    );
  },
};

async function ingestSafe(db: D1Database, digest: string, address: string, tx: import("./indexer.js").LoadedTx) {
  const { ingestRun } = await import("./indexer.js");
  try {
    await ingestRun(db, { digest, address, tx, groupScope: null, ghostCode: null });
  } catch {
    // A digest that is not a finished run is skipped on the backfill pass.
  }
}
