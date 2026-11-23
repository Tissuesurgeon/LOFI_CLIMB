import type { Context } from "hono";
import { ghostAnswer, helpReply, linkReply, playReply, startReply, stopReply, topReply, type BotEnv } from "./commands.js";
import { reserveSend, telegram, type Outbound } from "./api.js";

interface Update {
  update_id?: number;
  message?: {
    text?: string;
    chat: { id: number; type: string; title?: string };
    from?: { id: number };
  };
  inline_query?: { id: string; query: string; from: { id: number } };
}

function commandOf(text: string): { name: string; arg: string } {
  const [head, ...rest] = text.trim().split(/\s+/);
  return { name: (head ?? "").split("@")[0]?.toLowerCase() ?? "", arg: rest.join(" ") };
}

export async function planUpdate(db: D1Database, env: BotEnv, update: Update): Promise<Outbound[]> {
  if (update.inline_query) {
    const code = update.inline_query.query.replace(/^ghost_/, "");
    return [await ghostAnswer(db, env, update.inline_query.id, code)];
  }
  const message = update.message;
  if (!message?.text?.startsWith("/")) return [];
  const { name, arg } = commandOf(message.text);
  const chatId = message.chat.id;
  const tgId = String(message.from?.id ?? "");
  const group = message.chat.type === "group" || message.chat.type === "supergroup";
  if (name === "/start" && !group) return [startReply(env, chatId, arg)];
  if (name === "/play" && group) return [await playReply(db, env, chatId, message.chat.title ?? "Group")];
  if (name === "/top" && group) return [await topReply(db, chatId)];
  if (name === "/stop") return [await stopReply(db, chatId, tgId)];
  if (name === "/help") return [helpReply(chatId)];
  if (name === "/link" && !group) return [await linkReply(db, env, chatId, tgId)];
  return [];
}

export async function deliver(env: Env, update: Update, now = Date.now()): Promise<void> {
  if (update.update_id !== undefined) {
    const seen = await env.DB.prepare("INSERT INTO seen_updates (update_id, seen_at) VALUES (?, ?) ON CONFLICT DO NOTHING")
      .bind(String(update.update_id), now)
      .run();
    if ((seen.meta.changes ?? 0) === 0) return;
  }
  const planned = await planUpdate(env.DB, env, update);
  for (const call of planned) {
    const chatId = String(call.body.chat_id ?? update.inline_query?.from.id ?? "");
    const group = update.message?.chat.type === "group" || update.message?.chat.type === "supergroup";
    const wait = chatId ? await reserveSend(env.DB, chatId, group, Date.now()) : 0;
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    await telegram(env.BOT_TOKEN, call.method, call.body);
  }
}

export async function botWebhook(c: Context<{ Bindings: Env }>) {
  if (c.req.header("X-Telegram-Bot-Api-Secret-Token") !== c.env.BOT_WEBHOOK_SECRET) {
    return c.json({ error: "forbidden" }, 403);
  }
  const update = await c.req.json<Update>();
  c.executionCtx.waitUntil(deliver(c.env, update));
  return c.json({ ok: true });
}
