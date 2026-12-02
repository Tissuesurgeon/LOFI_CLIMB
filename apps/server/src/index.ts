import { Hono } from "hono";
import { corsMiddleware } from "./cors.js";

export const app = new Hono<{ Bindings: Env }>();

app.use("*", corsMiddleware);
app.get("/health", (c) => c.json({ ok: true }));

export default {
  fetch: app.fetch.bind(app),
  async scheduled() {
    // The indexer is filled in the next prompt.
  },
};
