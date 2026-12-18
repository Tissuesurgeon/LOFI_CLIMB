import { describe, expect, it } from "vitest";
import { ESLint } from "eslint";
import { HAPTIC_PATTERNS } from "./types.js";
import { createBrowserDevice, type BrowserHost } from "./browser.js";

function memory(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear() {
      values.clear();
    },
    getItem(key) {
      return values.get(key) ?? null;
    },
    key() {
      return null;
    },
    removeItem(key) {
      values.delete(key);
    },
    setItem(key, value) {
      values.set(key, value);
    },
  };
}

function host(extra: Partial<BrowserHost["navigator"]> = {}): BrowserHost & { vibrated: number[][] } {
  const vibrated: number[][] = [];
  return {
    vibrated,
    navigator: {
      vibrate(pattern) {
        vibrated.push(Array.isArray(pattern) ? pattern : [pattern]);
        return true;
      },
      clipboard: { writeText: async () => undefined },
      ...extra,
    },
    localStorage: memory(),
    matchMedia: () => ({ matches: false }),
    open: () => null,
  };
}

describe("browser device", () => {
  it("vibrates with the pattern table and copies a link when sharing is missing", async () => {
    const browser = host();
    const device = createBrowserDevice(browser);
    device.haptic("select");
    device.haptic("crash");
    expect(browser.vibrated).toEqual([HAPTIC_PATTERNS.select, HAPTIC_PATTERNS.crash]);
    let copied = "";
    browser.navigator.clipboard = { writeText: async (value) => { copied = value; } };
    const result = await device.share({ title: "Lofi's Climb", text: "Beat this", url: "https://game.example/?ghost=abcd1234" });
    expect(result).toBe("copied");
    expect(copied).toContain("ghost=");
    expect(copied).toContain("Beat this");
  });

  it("rejects a browser-device import from game code", async () => {
    const eslint = new ESLint({ cwd: new URL("../..", import.meta.url).pathname });
    const [result] = await eslint.lintText(`import { createBrowserDevice } from "../device/browser";\n`, {
      filePath: "src/game/climb.ts",
    });
    expect(result?.errorCount).toBeGreaterThan(0);
  });
});
