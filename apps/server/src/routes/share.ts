import { Hono } from "hono";
import { requireTelegram, type Player } from "../auth/player.js";
import { ghostAnswer } from "../bot/commands.js";
import { telegram } from "../bot/api.js";

export const shareRoutes = new Hono<{ Bindings: Env; Variables: { player: Player } }>();

shareRoutes.post("/prepare", requireTelegram, async (c) => {
  const player = c.get("player");
  const body = await c.req.json<{ code?: string }>().catch(() => ({ code: player.tgId }));
  const answer = await ghostAnswer(c.env.DB, c.env, "prepare", body.code ?? player.tgId);
  const result = (answer.body.results as unknown[])[0];
  // VERIFY: savePreparedInlineMessage parameters against the current Bot API.
  const saved = (await telegram(c.env.BOT_TOKEN, "savePreparedInlineMessage", {
    user_id: Number(player.tgId),
    result,
    allow_user_chats: true,
    allow_group_chats: true,
  })) as { result?: { id?: string } };
  return c.json({ id: saved.result?.id ?? null });
});
