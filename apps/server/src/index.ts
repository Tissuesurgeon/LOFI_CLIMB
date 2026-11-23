import { Hono } from "hono";
import { telegramUser } from "./telegram.js";

const app = new Hono<{ Bindings: Env }>();

app.get("/health", (c) => c.json({ ok: true }));

app.use("/api/*", telegramUser);

app.get("/api/me", (c) => c.json({ telegramId: c.get("telegramId") }));

export default app;
