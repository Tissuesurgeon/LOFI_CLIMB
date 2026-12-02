import { Hono } from "hono";
import { corsMiddleware } from "./cors.js";
import { accountRoutes, authRoutes } from "./routes/auth.js";

export const app = new Hono<{ Bindings: Env; Variables: { address: string } }>();

app.use("*", corsMiddleware);
app.get("/health", (c) => c.json({ ok: true }));
app.route("/api/auth", authRoutes);
app.route("/api", accountRoutes);

export default {
  fetch: app.fetch.bind(app),
  async scheduled() {
    // The indexer is filled in the next prompt.
  },
};
