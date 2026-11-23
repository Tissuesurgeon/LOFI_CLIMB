import { Hono } from "hono";
import { hitRateLimit, isSuiAddress, linkMessage, randomCode, randomToken, verifyLinkSignature } from "../auth/link.js";
import { requireLinkSession, requireTelegram, type Player } from "../auth/player.js";
import { pendingExpiry, sessionExpiry, signSession } from "../auth/session.js";

const NONCE_MS = 10 * 60 * 1000;
const CODE_MS = 10 * 60 * 1000;

export const linkRoutes = new Hono<{ Bindings: Env; Variables: { player: Player } }>();

linkRoutes.post("/nonce", requireLinkSession, async (c) => {
  const player = c.get("player");
  if (!(await hitRateLimit(c.env.DB, `nonce:${player.tgId}`, 10, 60_000))) {
    return c.json({ error: "slow down" }, 429);
  }
  const body = await c.req.json<{ address?: string }>();
  const address = body.address ?? "";
  if (!isSuiAddress(address)) return c.json({ error: "address must be 32 bytes of hex" }, 400);
  const now = Date.now();
  const nonce = randomToken(16);
  const issuedAt = new Date(now).toISOString();
  const expiresAt = new Date(now + NONCE_MS).toISOString();
  const message = linkMessage({ host: c.env.APP_HOST, tgId: player.tgId, address, nonce, issuedAt, expiresAt });
  await c.env.DB.prepare(
    "INSERT INTO link_nonces (nonce, tg_id, address, message, expires_at, used) VALUES (?, ?, ?, ?, ?, 0)",
  )
    .bind(nonce, player.tgId, address, message, now + NONCE_MS)
    .run();
  return c.json({ nonce, message });
});

linkRoutes.post("/verify", requireLinkSession, async (c) => {
  const player = c.get("player");
  if (!(await hitRateLimit(c.env.DB, `verify:${player.tgId}`, 10, 60_000))) {
    return c.json({ error: "slow down" }, 429);
  }
  const body = await c.req.json<{ nonce?: string; signature?: string; confirmReplace?: boolean }>();
  const row = await c.env.DB.prepare(
    "SELECT tg_id, address, message, expires_at, used FROM link_nonces WHERE nonce = ?",
  )
    .bind(body.nonce ?? "")
    .first<{ tg_id: string; address: string; message: string; expires_at: number; used: number }>();
  if (!row || row.used || row.expires_at <= Date.now() || row.tg_id !== player.tgId) {
    return c.json({ error: "nonce is not usable" }, 401);
  }
  try {
    await verifyLinkSignature(row.message, body.signature ?? "", row.address);
  } catch {
    return c.json({ error: "signature does not match this message" }, 401);
  }
  const owner = await c.env.DB.prepare("SELECT telegram_id, address FROM users WHERE address = ?")
    .bind(row.address)
    .first<{ telegram_id: string; address: string }>();
  if (owner && owner.telegram_id !== player.tgId) return c.json({ reason: "address_taken" }, 409);
  const current = await c.env.DB.prepare("SELECT address FROM users WHERE telegram_id = ?")
    .bind(player.tgId)
    .first<{ address: string | null }>();
  if (current?.address && current.address !== row.address && !body.confirmReplace) {
    return c.json({ reason: "address_change" }, 409);
  }
  const linkedAt = Date.now();
  await c.env.DB.prepare("UPDATE link_nonces SET used = 1 WHERE nonce = ?").bind(body.nonce).run();
  await c.env.DB.prepare("UPDATE users SET address = ?, linked_at = ?, profile_id = NULL WHERE telegram_id = ?")
    .bind(row.address, linkedAt, player.tgId)
    .run();
  await c.env.DB.prepare(
    `INSERT INTO wallets (telegram_id, address, linked_at) VALUES (?, ?, ?)
     ON CONFLICT(telegram_id) DO UPDATE SET address = excluded.address, linked_at = excluded.linked_at`,
  )
    .bind(player.tgId, row.address, linkedAt)
    .run();
  const session = await signSession(c.env.SESSION_SECRET, {
    tgId: player.tgId,
    address: row.address,
    exp: sessionExpiry(linkedAt),
  });
  return c.json({ linkedAddress: row.address, session });
});

linkRoutes.post("/code", requireTelegram, async (c) => {
  const player = c.get("player");
  if (!(await hitRateLimit(c.env.DB, `code:${player.tgId}`, 5, 10 * 60_000))) {
    return c.json({ error: "slow down" }, 429);
  }
  const code = randomCode();
  const expiresAt = Date.now() + CODE_MS;
  await c.env.DB.prepare(
    "INSERT INTO link_codes (code, telegram_id, nonce, expires_at, used) VALUES (?, ?, ?, ?, 0)",
  )
    .bind(code, player.tgId, code, expiresAt)
    .run();
  return c.json({ code, expiresAt });
});

linkRoutes.post("/code/claim", async (c) => {
  const body = await c.req.json<{ code?: string }>();
  const row = await c.env.DB.prepare("SELECT telegram_id, expires_at, used FROM link_codes WHERE code = ?")
    .bind(body.code ?? "")
    .first<{ telegram_id: string; expires_at: number; used: number }>();
  if (!row || row.used || row.expires_at <= Date.now()) return c.json({ error: "code is not usable" }, 401);
  await c.env.DB.prepare("UPDATE link_codes SET used = 1 WHERE code = ?").bind(body.code).run();
  const session = await signSession(c.env.SESSION_SECRET, {
    tgId: row.telegram_id,
    address: null,
    exp: pendingExpiry(),
    pending: true,
  });
  return c.json({ tgId: row.telegram_id, address: null, session });
});
