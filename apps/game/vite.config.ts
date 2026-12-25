import { readFileSync } from "node:fs";
import { DEPLOYED } from "@lofi/sdk";
import react from "@vitejs/plugin-react";
import { loadEnv, type Plugin } from "vite";
import { defineConfig } from "vitest/config";

/**
 * Convex hosting does not read `public/_headers`, so the built page carries the
 * same content rules itself.
 */
function pageRules(): Plugin {
  return {
    name: "page-rules",
    apply: "build",
    transformIndexHtml() {
      const file = readFileSync(new URL("./public/_headers", import.meta.url), "utf8");
      const rules = /Content-Security-Policy: (.+)/.exec(file)?.[1];
      if (!rules) throw new Error("public/_headers has no Content-Security-Policy");
      return [
        { tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: rules }, injectTo: "head-prepend" },
        { tag: "meta", attrs: { name: "referrer", content: "no-referrer" }, injectTo: "head-prepend" },
      ];
    },
  };
}

export default defineConfig(({ command, mode }) => {
  // In development, use the address `convex dev` wrote for the server package.
  if (command === "serve" && mode === "development") {
    process.env.VITE_CONVEX_URL ||= loadEnv(mode, "../server", "CONVEX_").CONVEX_URL ?? "";
  }
  if (DEPLOYED.packageId) process.env.VITE_PRIZES ||= "1";
  return {
    plugins: [react(), pageRules()],
    test: {
      environment: "node",
      include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    },
  };
});
