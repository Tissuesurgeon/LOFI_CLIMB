import type { MiddlewareHandler } from "hono";

const MAX_AGE_SECONDS = 3600;

export interface TelegramUser {
  id: number;
  username?: string;
  first_name?: string;
  allows_write_to_pm?: boolean;
  startParam: string | null;
}

interface InitFields {
  hash: string;
  authDate: number;
  user: TelegramUser;
  dataCheckString: string;
}

export function parseInitData(initData: string): InitFields {
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  const authDate = Number(params.get("auth_date"));
  const userRaw = params.get("user");
  if (!hash || !Number.isFinite(authDate) || !userRaw) {
    throw new Error("initData is missing hash, auth_date, or user");
  }
  const pairs: string[] = [];
  for (const [key, value] of params) {
    if (key === "hash") continue;
    pairs.push(`${key}=${value}`);
  }
  pairs.sort();
  const user = JSON.parse(userRaw) as TelegramUser;
  user.startParam = params.get("start_param");
  return { hash, authDate, user, dataCheckString: pairs.join("\n") };
}

async function hmac(key: BufferSource, message: string): Promise<ArrayBuffer> {
  const cryptoKey = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", cryptoKey, new TextEncoder().encode(message));
}

function sameText(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}

function toHex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function signInitData(botToken: string, dataCheckString: string): Promise<string> {
  const secret = await hmac(new TextEncoder().encode("WebAppData"), botToken);
  return toHex(await hmac(secret, dataCheckString));
}

export async function assertFreshInitData(
  initData: string,
  botToken: string,
  nowSeconds: number,
): Promise<TelegramUser> {
  const parsed = parseInitData(initData);
  if (nowSeconds - parsed.authDate > MAX_AGE_SECONDS || parsed.authDate > nowSeconds + 30) {
    throw new Error("initData auth_date is stale");
  }
  const expected = await signInitData(botToken, parsed.dataCheckString);
  if (!sameText(expected, parsed.hash)) throw new Error("initData hash does not match");
  return parsed.user;
}

export async function consumeInitData(db: D1Database, initData: string, botToken: string, nowSeconds: number) {
  const user = await assertFreshInitData(initData, botToken, nowSeconds);
  const hash = parseInitData(initData).hash;
  await db.prepare("DELETE FROM seen_init_hashes WHERE seen_at < ?").bind(nowSeconds - MAX_AGE_SECONDS).run();
  const inserted = await db
    .prepare("INSERT INTO seen_init_hashes (hash, seen_at) VALUES (?, ?) ON CONFLICT DO NOTHING")
    .bind(hash, nowSeconds)
    .run();
  if ((inserted.meta.changes ?? 0) === 0) throw new Error("initData was already used");
  return user;
}

export const telegramUser: MiddlewareHandler<{ Bindings: Env }> = async (c, next) => {
  const initData = c.req.header("X-Telegram-Init-Data");
  if (!initData) return c.json({ error: "missing initData" }, 401);
  try {
    const user = await consumeInitData(c.env.DB, initData, c.env.BOT_TOKEN, Math.floor(Date.now() / 1000));
    c.set("telegramId", String(user.id));
    await next();
  } catch (error) {
    const message = error instanceof Error ? error.message : "initData rejected";
    return c.json({ error: message }, 401);
  }
};

declare module "hono" {
  interface ContextVariableMap {
    telegramId: string;
  }
}
