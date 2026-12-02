import { Hono } from "hono";
import type { Authed } from "../auth/guard.js";
import { requireSession } from "../auth/guard.js";
import { randomCode } from "../auth/signin.js";

const NAME = /^[A-Za-z0-9 _-]{3,24}$/;
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ23456789";

export const crewRoutes = new Hono<Authed>();

crewRoutes.post("/crew", requireSession, async (c) => {
  const address = c.get("address");
  const body = await c.req.json<{ name?: string }>().catch(() => ({ name: undefined }));
  const name = (body.name ?? "").trim();
  if (!NAME.test(name)) return c.json({ error: "bad name" }, 400);
  const owned = await c.env.DB.prepare("SELECT count(*) AS n FROM crews WHERE owner_address = ?").bind(address).first<{ n: number }>();
  if ((owned?.n ?? 0) >= 5) return c.json({ error: "crew limit" }, 429);
  const code = randomCode(6, ALPHABET);
  const now = Date.now();
  await c.env.DB.prepare("INSERT INTO crews (code, name, owner_address, created_at) VALUES (?, ?, ?, ?)").bind(code, name, address, now).run();
  await c.env.DB.prepare("INSERT INTO crew_members (code, address, joined_at) VALUES (?, ?, ?)").bind(code, address, now).run();
  return c.json({ code, name });
});

crewRoutes.post("/crew/join", requireSession, async (c) => {
  const address = c.get("address");
  const body = await c.req.json<{ code?: string }>().catch(() => ({ code: undefined }));
  const code = (body.code ?? "").toUpperCase();
  const crew = await c.env.DB.prepare("SELECT code FROM crews WHERE code = ?").bind(code).first<{ code: string }>();
  if (!crew) return c.json({ error: "not found" }, 404);
  const already = await c.env.DB.prepare("SELECT 1 AS ok FROM crew_members WHERE code = ? AND address = ?").bind(code, address).first<{ ok: number }>();
  if (already) return c.json({ ok: true });
  const joined = await c.env.DB.prepare("SELECT count(*) AS n FROM crew_members WHERE address = ?").bind(address).first<{ n: number }>();
  const members = await c.env.DB.prepare("SELECT count(*) AS n FROM crew_members WHERE code = ?").bind(code).first<{ n: number }>();
  if ((joined?.n ?? 0) >= 20 || (members?.n ?? 0) >= 500) return c.json({ error: "crew limit" }, 429);
  await c.env.DB.prepare("INSERT INTO crew_members (code, address, joined_at) VALUES (?, ?, ?)").bind(code, address, Date.now()).run();
  return c.json({ ok: true });
});

crewRoutes.post("/crew/leave", requireSession, async (c) => {
  const address = c.get("address");
  const body = await c.req.json<{ code?: string }>().catch(() => ({ code: undefined }));
  await c.env.DB.prepare("DELETE FROM crew_members WHERE code = ? AND address = ?").bind((body.code ?? "").toUpperCase(), address).run();
  return c.json({ ok: true });
});

crewRoutes.get("/crew/:code", requireSession, async (c) => {
  const address = c.get("address");
  const code = c.req.param("code").toUpperCase();
  const crew = await c.env.DB.prepare("SELECT name FROM crews WHERE code = ?").bind(code).first<{ name: string }>();
  if (!crew) return c.json({ error: "not found" }, 404);
  const members = await c.env.DB.prepare("SELECT count(*) AS n FROM crew_members WHERE code = ?").bind(code).first<{ n: number }>();
  const mine = await c.env.DB.prepare("SELECT best_altitude FROM scores WHERE season = 1 AND crew_code = ? AND address = ?")
    .bind(code, address)
    .first<{ best_altitude: number }>();
  const ahead = mine
    ? await c.env.DB.prepare("SELECT count(*) AS n FROM scores WHERE season = 1 AND crew_code = ? AND best_altitude > ?")
        .bind(code, mine.best_altitude)
        .first<{ n: number }>()
    : null;
  return c.json({
    name: crew.name,
    members: members?.n ?? 0,
    rank: ahead ? ahead.n + 1 : null,
    joinUrl: `${c.env.APP_URL}/?crew=${code}`,
  });
});
