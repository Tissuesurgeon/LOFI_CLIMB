import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.toml" },
      miniflare: {
        bindings: {
          BOT_TOKEN: "123456:test-bot-token",
          SESSION_SECRET: "test-session-secret",
          BOT_WEBHOOK_SECRET: "test-webhook-secret",
        },
      },
    }),
  ],
});
