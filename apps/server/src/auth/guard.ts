import type { MiddlewareHandler } from "hono";
import { readSession } from "./session.js";

export type Authed = { Bindings: Env; Variables: { address: string } };

export const requireSession: MiddlewareHandler<Authed> = async (c, next) => {
  const header = c.req.header("Authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  const claims = token ? await readSession(token, c.env.SESSION_SECRET) : null;
  if (!claims) return c.json({ error: "unauthorized" }, 401);
  c.set("address", claims.address);
  await next();
};
