import { Hono } from "hono";
import { corsMiddleware } from "./cors.js";
import { accountRoutes, authRoutes } from "./routes/auth.js";
import { backfill, reportRoutes } from "./routes/report.js";
import { previewRoutes, shareRoutes } from "./routes/share.js";

export const app = new Hono<{ Bindings: Env; Variables: { address: string } }>();

app.use("*", corsMiddleware);
app.get("/health", (c) => c.json({ ok: true }));
app.route("/api/auth", authRoutes);
app.route("/api", accountRoutes);
app.route("/api", reportRoutes);
app.route("/api", shareRoutes);
app.route("/s", previewRoutes);

export default {
  fetch: app.fetch.bind(app),
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(backfill(env));
  },
};
