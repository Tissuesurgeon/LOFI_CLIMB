import type { Context, Next } from "hono";

function allowedOrigins(env: Env): string[] {
  return env.ALLOWED_ORIGINS.split(",").map((origin) => origin.trim()).filter(Boolean);
}

export async function corsMiddleware(c: Context<{ Bindings: Env }>, next: Next) {
  const origin = c.req.header("Origin");
  const allowed = origin !== undefined && allowedOrigins(c.env).includes(origin);
  const local = origin !== undefined && c.env.APP_HOST === "localhost" && origin.startsWith("http://localhost");
  if (c.req.method === "OPTIONS") {
    if (allowed || local) {
      c.header("Access-Control-Allow-Origin", origin);
      c.header("Access-Control-Allow-Headers", "Authorization, Content-Type");
      c.header("Access-Control-Allow-Methods", "GET, POST, PUT, OPTIONS");
      c.header("Vary", "Origin");
    }
    return c.body(null, 204);
  }
  await next();
  if (origin && (allowed || local)) {
    c.header("Access-Control-Allow-Origin", origin);
    c.header("Vary", "Origin");
  }
}
