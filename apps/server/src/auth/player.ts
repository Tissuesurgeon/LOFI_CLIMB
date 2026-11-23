import type { Context, MiddlewareHandler } from "hono";
import { consumeInitData, type TelegramUser } from "../telegram.js";
import { readSession, type SessionClaims } from "./session.js";

export interface Player {
  tgId: string;
  address: string | null;
  startParam: string | null;
  displayName: string;
  pending: boolean;
  user: TelegramUser | null;
}

async function rememberUser(db: D1Database, user: TelegramUser) {
  const now = Date.now();
  await db
    .prepare(
      `INSERT INTO users (telegram_id, username, first_name, created_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(telegram_id) DO UPDATE SET username = excluded.username, first_name = excluded.first_name`,
    )
    .bind(String(user.id), user.username ?? null, user.first_name ?? null, now)
    .run();
}

export async function playerFromRequest(
  c: Context<{ Bindings: Env; Variables: { player: Player } }>,
): Promise<Player | null> {
  const initData = c.req.header("X-Telegram-Init-Data");
  if (initData) {
    const user = await consumeInitData(c.env.DB, initData, c.env.BOT_TOKEN, Math.floor(Date.now() / 1000));
    await rememberUser(c.env.DB, user);
    return {
      tgId: String(user.id),
      address: null,
      startParam: user.startParam,
      displayName: user.first_name ?? user.username ?? "Climber",
      pending: false,
      user,
    };
  }
  const header = c.req.header("Authorization");
  const token = header?.startsWith("Bearer ") ? header.slice("Bearer ".length) : "";
  if (!token) return null;
  const claims = await readSession(token, c.env.SESSION_SECRET);
  if (!claims) return null;
  return claimsToPlayer(claims);
}

function claimsToPlayer(claims: SessionClaims): Player {
  return {
    tgId: claims.tgId,
    address: claims.address,
    startParam: null,
    displayName: "Climber",
    pending: claims.pending === true || claims.address === null,
    user: null,
  };
}

export const requireTelegram: MiddlewareHandler<{ Bindings: Env; Variables: { player: Player } }> = async (c, next) => {
  const initData = c.req.header("X-Telegram-Init-Data");
  if (!initData) return c.json({ error: "missing initData" }, 401);
  try {
    const user = await consumeInitData(c.env.DB, initData, c.env.BOT_TOKEN, Math.floor(Date.now() / 1000));
    await rememberUser(c.env.DB, user);
    c.set("player", {
      tgId: String(user.id),
      address: null,
      startParam: user.startParam,
      displayName: user.first_name ?? user.username ?? "Climber",
      pending: false,
      user,
    });
    await next();
  } catch (error) {
    const message = error instanceof Error ? error.message : "initData rejected";
    return c.json({ error: message }, 401);
  }
};

export const requireLinkSession: MiddlewareHandler<{ Bindings: Env; Variables: { player: Player } }> = async (c, next) => {
  try {
    const player = await playerFromRequest(c);
    if (!player) return c.json({ error: "missing session" }, 401);
    c.set("player", player);
    await next();
  } catch (error) {
    const message = error instanceof Error ? error.message : "initData rejected";
    return c.json({ error: message }, 401);
  }
};

export const requirePlayer: MiddlewareHandler<{ Bindings: Env; Variables: { player: Player } }> = async (c, next) => {
  try {
    const player = await playerFromRequest(c);
    if (!player || player.pending) return c.json({ error: "missing session" }, 401);
    c.set("player", player);
    await next();
  } catch (error) {
    const message = error instanceof Error ? error.message : "initData rejected";
    return c.json({ error: message }, 401);
  }
};
