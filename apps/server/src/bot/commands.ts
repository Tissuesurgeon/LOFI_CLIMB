import { randomCode } from "../auth/link.js";
import type { Outbound } from "./api.js";

export interface BotEnv {
  APP_URL: string;
  BOT_USERNAME: string;
  MINI_APP_SHORT_NAME: string;
}

function startLink(env: BotEnv, payload: string): string {
  return `https://t.me/${env.BOT_USERNAME}/${env.MINI_APP_SHORT_NAME}?startapp=${payload}`;
}

function playKeyboard(env: BotEnv, payload?: string) {
  const rows: Record<string, unknown>[][] = [[{ text: "Play", web_app: { url: env.APP_URL } }]];
  if (payload) rows.push([{ text: "Open this climb", url: startLink(env, payload) }]);
  return { inline_keyboard: rows };
}

export function startReply(env: BotEnv, chatId: number, payload: string): Outbound {
  return {
    method: "sendMessage",
    body: {
      chat_id: chatId,
      text: "Lofi is at base camp. Climb when you are ready.",
      reply_markup: playKeyboard(env, payload || undefined),
    },
  };
}

export async function playReply(db: D1Database, env: BotEnv, chatId: number, title: string): Promise<Outbound> {
  const code = randomCode();
  await db
    .prepare("INSERT INTO groups (code, chat_id, title, created_at) VALUES (?, ?, ?, ?)")
    .bind(code, String(chatId), title, Date.now())
    .run();
  return {
    method: "sendMessage",
    body: {
      chat_id: chatId,
      text: "Climb with this group.",
      reply_markup: { inline_keyboard: [[{ text: "Play", url: startLink(env, `grp_${code}`) }]] },
    },
  };
}

export async function topReply(db: D1Database, chatId: number): Promise<Outbound> {
  const group = await db
    .prepare("SELECT code FROM groups WHERE chat_id = ?")
    .bind(String(chatId))
    .first<{ code: string }>();
  const rows = group
    ? await db
        .prepare("SELECT address, best FROM scores WHERE scope = ? ORDER BY best DESC LIMIT 10")
        .bind(`grp_${group.code}`)
        .all<{ address: string; best: number }>()
    : { results: [] as { address: string; best: number }[] };
  const lines = rows.results.map((row, index) => `${index + 1}. ${row.address.slice(0, 6)}… ${row.best} m`);
  return {
    method: "sendMessage",
    body: {
      chat_id: chatId,
      text: lines.length > 0 ? `This week's climbs\n${lines.join("\n")}` : "No climbs yet this week.",
    },
  };
}

export async function stopReply(db: D1Database, chatId: number, tgId: string): Promise<Outbound> {
  await db.prepare("UPDATE users SET allows_write = 0, remind_hour = NULL WHERE telegram_id = ?").bind(tgId).run();
  return { method: "sendMessage", body: { chat_id: chatId, text: "Reminders are off." } };
}

export function helpReply(chatId: number): Outbound {
  return {
    method: "sendMessage",
    body: { chat_id: chatId, text: "Play opens the climb. /stop turns reminders off. /link opens a browser so you can connect." },
  };
}

/**
 * The plan puts the code in the path (`/l/<code>`). Slush browse examples are unencoded.
 * VERIFY if a future Slush build requires encoding the nested URL.
 */
export async function linkReply(db: D1Database, env: BotEnv, chatId: number, tgId: string): Promise<Outbound> {
  const code = randomCode();
  await db
    .prepare("INSERT INTO link_codes (code, telegram_id, nonce, expires_at, used) VALUES (?, ?, ?, ?, 0)")
    .bind(code, tgId, code, Date.now() + 10 * 60_000)
    .run();
  const browser = `${env.APP_URL}/l/${code}`;
  return {
    method: "sendMessage",
    body: {
      chat_id: chatId,
      text: "This links your Telegram player to the account you connect there.",
      reply_markup: {
        inline_keyboard: [
          [{ text: "Open in Slush", url: `https://my.slush.app/browse/${browser}` }],
          [{ text: "Open in browser", url: browser }],
        ],
      },
    },
  };
}

export async function ghostAnswer(db: D1Database, env: BotEnv, queryId: string, code: string): Promise<Outbound> {
  const ghost = await db
    .prepare("SELECT ledge, steps_json FROM ghosts WHERE code = ?")
    .bind(code)
    .first<{ ledge: number; steps_json: string }>();
  const ledge = ghost?.ledge ?? 0;
  const steps = ghost ? (JSON.parse(ghost.steps_json) as { altitude?: number }[]) : [];
  const altitude = steps.at(-1)?.altitude ?? 0;
  return {
    method: "answerInlineQuery",
    body: {
      inline_query_id: queryId,
      is_personal: true,
      cache_time: 0,
      results: [
        {
          type: "article",
          id: code,
          title: "Beat my climb",
          input_message_content: {
            message_text: `I reached ${ledge} (${altitude} m) on Lofi's Climb. Can you beat my ghost?`,
          },
          reply_markup: { inline_keyboard: [[{ text: "Try", url: startLink(env, `ghost_${code}`) }]] },
        },
      ],
    },
  };
}
