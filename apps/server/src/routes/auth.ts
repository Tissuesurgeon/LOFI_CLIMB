import { Hono } from "hono";
import { isSuiAddress, randomCode, randomToken, signInMessage, verifySignIn } from "../auth/signin.js";
import { requireSession, type Authed } from "../auth/guard.js";
import { sessionExpiry, signSession } from "../auth/session.js";
import { allow, clientIp } from "../ratelimit.js";

const NAME = /^[A-Za-z0-9 _-]{3,16}$/;
const BLOCKED = new Set(["admin", "lofi", "null", "moderator"]);

export const authRoutes = new Hono<Authed>();
export const accountRoutes = new Hono<Authed>();

authRoutes.post("/nonce", async (c) => {
  const body = await c.req.json<{ address?: string }>().catch(() => ({ address: undefined }));
  const address = body.address ?? "";
  if (!isSuiAddress(address)) return c.json({ error: "bad address" }, 400);
  const ip = clientIp((name) => c.req.header(name));
  const ipOk = await allow(c.env.DB, `nonce-ip:${ip}`, 10, 60_000);
  const addressOk = await allow(c.env.DB, `nonce-address:${address}`, 10, 60_000);
  if (!ipOk || !addressOk) return c.json({ error: "slow down" }, 429);
  const nonce = randomToken(16);
  const issuedAtMs = Date.now();
  const expiresAtMs = issuedAtMs + 10 * 60 * 1000;
  const issuedAt = new Date(issuedAtMs).toISOString();
  const expiresAt = new Date(expiresAtMs).toISOString();
  const message = signInMessage({ host: c.env.APP_HOST, address, nonce, issuedAt, expiresAt });
  await c.env.DB.prepare("INSERT INTO auth_nonces (nonce, address, issued_at, expires_at, used) VALUES (?, ?, ?, ?, 0)")
    .bind(nonce, address, issuedAtMs, expiresAtMs)
    .run();
  return c.json({ nonce, message });
});

authRoutes.post("/verify", async (c) => {
  const body = await c.req.json<{ nonce?: string; signature?: string }>().catch(() => ({ nonce: undefined, signature: undefined }));
  if (!body.nonce || !body.signature) return c.json({ error: "unauthorized" }, 401);
  const row = await c.env.DB.prepare("SELECT address, issued_at, expires_at, used FROM auth_nonces WHERE nonce = ?")
    .bind(body.nonce)
    .first<{ address: string; issued_at: number; expires_at: number; used: number }>();
  if (!row || row.used || row.expires_at <= Date.now()) return c.json({ error: "unauthorized" }, 401);
  const message = signInMessage({
    host: c.env.APP_HOST,
    address: row.address,
    nonce: body.nonce,
    issuedAt: new Date(row.issued_at).toISOString(),
    expiresAt: new Date(row.expires_at).toISOString(),
  });
  try {
    await verifySignIn(message, body.signature, row.address);
  } catch {
    return c.json({ error: "unauthorized" }, 401);
  }
  await c.env.DB.prepare("UPDATE auth_nonces SET used = 1 WHERE nonce = ?").bind(body.nonce).run();
  const existing = await c.env.DB.prepare("SELECT display_name, referral_code FROM users WHERE address = ?")
    .bind(row.address)
    .first<{ display_name: string | null; referral_code: string | null }>();
  let referral = existing?.referral_code ?? null;
  if (!existing) {
    referral = randomCode(8, "abcdefghijklmnopqrstuvwxyz0123456789");
    await c.env.DB.prepare("INSERT INTO users (address, created_at, referral_code) VALUES (?, ?, ?)").bind(row.address, Date.now(), referral).run();
  }
  const session = await signSession(c.env.SESSION_SECRET, { address: row.address, exp: sessionExpiry() });
  return c.json({ session, address: row.address, displayName: existing?.display_name ?? null, referralCode: referral });
});

accountRoutes.get("/me", requireSession, async (c) => {
  const address = c.get("address");
  const row = await c.env.DB.prepare("SELECT display_name, profile_id, referral_code FROM users WHERE address = ?")
    .bind(address)
    .first<{ display_name: string | null; profile_id: string | null; referral_code: string | null }>();
  return c.json({
    address,
    displayName: row?.display_name ?? null,
    profileId: row?.profile_id ?? null,
    referralCode: row?.referral_code ?? null,
  });
});

accountRoutes.put("/profile/name", requireSession, async (c) => {
  const address = c.get("address");
  if (!(await allow(c.env.DB, `name:${address}`, 5, 60 * 60 * 1000))) return c.json({ error: "slow down" }, 429);
  const body = await c.req.json<{ name?: string }>().catch(() => ({ name: undefined }));
  const name = (body.name ?? "").trim();
  if (!NAME.test(name) || BLOCKED.has(name.toLowerCase())) return c.json({ error: "bad name" }, 400);
  const taken = await c.env.DB.prepare("SELECT address FROM users WHERE display_name = ? AND address != ?")
    .bind(name, address)
    .first<{ address: string }>();
  if (taken) return c.json({ error: "name taken" }, 409);
  await c.env.DB.prepare("UPDATE users SET display_name = ? WHERE address = ?").bind(name, address).run();
  return c.json({ displayName: name });
});
