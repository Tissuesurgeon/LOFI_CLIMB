import { Hono } from "hono";
import type { Authed } from "../auth/guard.js";
import { requireSession } from "../auth/guard.js";
import { randomCode } from "../auth/signin.js";
import { allow } from "../ratelimit.js";

const CODE = /^[A-Za-z0-9]{8}$/;

export const shareRoutes = new Hono<Authed>();
export const previewRoutes = new Hono<{ Bindings: Env }>();

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

shareRoutes.post("/share/ghost", requireSession, async (c) => {
  const address = c.get("address");
  if (!(await allow(c.env.DB, `share:${address}`, 20, 60 * 60 * 1000))) return c.json({ error: "slow down" }, 429);
  const body = await c.req.json<{ digest?: string }>().catch(() => ({ digest: undefined }));
  const run = await c.env.DB.prepare("SELECT digest FROM runs WHERE digest = ? AND address = ?")
    .bind(body.digest ?? "", address)
    .first<{ digest: string }>();
  if (!run) return c.json({ error: "that run is not yours" }, 403);
  const code = randomCode(8, "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789");
  await c.env.DB.prepare("INSERT INTO share_codes (code, kind, ref, created_at) VALUES (?, 'ghost', ?, ?)").bind(code, run.digest, Date.now()).run();
  return c.json({ code, url: `${c.env.APP_URL}/?ghost=${code}` });
});

shareRoutes.get("/ghost/:code", async (c) => {
  const code = c.req.param("code");
  if (!CODE.test(code)) return c.json({ error: "not found" }, 404);
  const share = await c.env.DB.prepare("SELECT ref FROM share_codes WHERE code = ? AND kind = 'ghost'").bind(code).first<{ ref: string }>();
  if (!share) return c.json({ error: "not found" }, 404);
  const run = await c.env.DB.prepare(
    `SELECT runs.ledge, runs.banked, runs.path_json, users.display_name
     FROM runs LEFT JOIN users ON users.address = runs.address WHERE runs.digest = ?`,
  )
    .bind(share.ref)
    .first<{ ledge: number; banked: number; path_json: string; display_name: string | null }>();
  if (!run) return c.json({ error: "not found" }, 404);
  return c.json({ name: run.display_name, ledge: run.ledge, banked: run.banked, path: JSON.parse(run.path_json) as unknown });
});

shareRoutes.post("/referral/accept", requireSession, async (c) => {
  const address = c.get("address");
  const body = await c.req.json<{ code?: string }>().catch(() => ({ code: undefined }));
  const owner = await c.env.DB.prepare("SELECT address FROM users WHERE referral_code = ?").bind(body.code ?? "").first<{ address: string }>();
  if (!owner || owner.address === address) return c.json({ error: "that code is not yours to use" }, 400);
  const current = await c.env.DB.prepare("SELECT referred_by FROM users WHERE address = ?").bind(address).first<{ referred_by: string | null }>();
  if (current?.referred_by) return c.json({ error: "already accepted" }, 409);
  await c.env.DB.prepare("UPDATE users SET referred_by = ? WHERE address = ? AND referred_by IS NULL").bind(body.code, address).run();
  return c.json({ ok: true });
});

function preview(env: Env, kind: "ghost" | "ref", code: string, description: string): string {
  const target = `${env.APP_URL}/?${kind}=${encodeURIComponent(code)}`;
  const image = `${env.APP_URL}/logo-1024.png`;
  const safe = escapeHtml(description);
  return `<!doctype html><html><head>
<meta charset="utf-8">
<title>Lofi's Climb</title>
<meta property="og:title" content="Lofi's Climb">
<meta property="og:description" content="${safe}">
<meta property="og:image" content="${image}">
<meta property="og:url" content="${escapeHtml(target)}">
<meta name="twitter:card" content="summary_large_image">
<meta http-equiv="refresh" content="0;url=${escapeHtml(target)}">
</head><body><a href="${escapeHtml(target)}">Lofi's Climb</a></body></html>`;
}

previewRoutes.get("/ghost/:code", async (c) => {
  const code = c.req.param("code");
  const share = await c.env.DB.prepare("SELECT ref FROM share_codes WHERE code = ? AND kind = 'ghost'").bind(code).first<{ ref: string }>();
  const run = share
    ? await c.env.DB.prepare(
        `SELECT runs.ledge, users.display_name FROM runs LEFT JOIN users ON users.address = runs.address WHERE runs.digest = ?`,
      )
        .bind(share.ref)
        .first<{ ledge: number; display_name: string | null }>()
    : null;
  const description = run ? `${run.display_name ?? "A climber"} reached ledge ${run.ledge}.` : "A climb is waiting.";
  return c.html(preview(c.env, "ghost", code, description));
});

previewRoutes.get("/ref/:code", async (c) => {
  const code = c.req.param("code");
  const owner = await c.env.DB.prepare("SELECT display_name FROM users WHERE referral_code = ?").bind(code).first<{ display_name: string | null }>();
  const description = owner ? `${owner.display_name ?? "A climber"} left a trail.` : "A climb is waiting.";
  return c.html(preview(c.env, "ref", code, description));
});

export { escapeHtml };
