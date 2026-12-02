import { Hono } from "hono";
import { corsMiddleware } from "./cors.js";
import { accountRoutes, authRoutes } from "./routes/auth.js";
import { crewRoutes } from "./routes/crew.js";
import { backfill, reportRoutes } from "./routes/report.js";
import { previewRoutes, shareRoutes } from "./routes/share.js";
import { allow, clientIp } from "./ratelimit.js";

export const app = new Hono<{ Bindings: Env; Variables: { address: string } }>();

app.use("*", corsMiddleware);
app.use("*", async (c, next) => {
  const length = Number(c.req.header("content-length") ?? 0);
  if (length > 8_000) return c.json({ error: "too large" }, 413);
  if (c.req.method === "POST" || c.req.method === "PUT") {
    const ip = clientIp((name) => c.req.header(name));
    if (!(await allow(c.env.DB, `mutate:${ip}`, 200, 60_000))) return c.json({ error: "slow down" }, 429);
  }
  await next();
});
app.get("/health", (c) => c.json({ ok: true }));
app.route("/api/auth", authRoutes);
app.route("/api", accountRoutes);
app.route("/api", reportRoutes);
app.route("/api", shareRoutes);
app.route("/api", crewRoutes);
app.route("/s", previewRoutes);

export default {
  fetch: app.fetch.bind(app),
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(backfill(env));
  },
};
