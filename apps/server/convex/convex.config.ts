import rateLimiter from "@convex-dev/rate-limiter/convex.config.js";
import staticHosting from "@convex-dev/static-hosting/convex.config";
import { defineApp } from "convex/server";

// The component serves the page at "/". Any routes of our own would be under "/api".
const app = defineApp({ httpPrefix: "/api" });
app.use(rateLimiter);
app.use(staticHosting, { httpPrefix: "/" });

export default app;
