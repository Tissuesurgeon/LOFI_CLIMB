import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";
import { createTelegramPlatform, type TelegramWebApp } from "./telegram.js";
import { pickPlatform } from "./index.js";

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

function fakeWebApp(): TelegramWebApp & { calls: string[] } {
  const calls: string[] = [];
  const note = (name: string) => () => calls.push(name);
  return {
    calls,
    initData: "signed",
    initDataUnsafe: { user: { first_name: "Lofi" }, start_param: "grp_camp" },
    ready: note("ready"),
    expand: note("expand"),
    disableVerticalSwipes: note("disableVerticalSwipes"),
    isVersionAtLeast: () => true,
    requestFullscreen: note("requestFullscreen"),
    lockOrientation: note("lockOrientation"),
    onEvent: note("onEvent"),
    setHeaderColor: note("setHeaderColor"),
    setBottomBarColor: note("setBottomBarColor"),
    HapticFeedback: {
      impactOccurred(style) {
        calls.push(`impact:${style}`);
      },
      notificationOccurred(type) {
        calls.push(`notice:${type}`);
      },
      selectionChanged() {
        calls.push("select");
      },
    },
    MainButton: button("main", calls),
    BackButton: {
      show: note("back:show"),
      hide: note("back:hide"),
      onClick: note("back:on"),
      offClick: note("back:off"),
    },
    openLink: note("openLink"),
    openTelegramLink: note("openTelegramLink"),
    switchInlineQuery: note("switchInlineQuery"),
    requestWriteAccess(callback) {
      callback(true);
    },
    themeParams: {},
    colorScheme: "dark",
  };
}

function button(name: string, calls: string[]) {
  return {
    setParams() {
      calls.push(`${name}:params`);
    },
    show() {
      calls.push(`${name}:show`);
    },
    hide() {
      calls.push(`${name}:hide`);
    },
    showProgress() {},
    hideProgress() {},
    onClick() {},
    offClick() {},
  };
}

describe("platform", () => {
  it("prepares the Mini App and maps haptics", async () => {
    const webApp = fakeWebApp();
    const platform = createTelegramPlatform(webApp, memory());
    await platform.init();
    expect(webApp.calls).toEqual(
      expect.arrayContaining(["ready", "expand", "disableVerticalSwipes", "requestFullscreen", "setHeaderColor"]),
    );
    platform.haptic("ledgeLight");
    platform.haptic("avalanche");
    platform.haptic("golden");
    expect(webApp.calls).toContain("impact:light");
    expect(webApp.calls).toContain("notice:error");
    expect(webApp.calls).toContain("impact:heavy");
    expect(webApp.calls).toContain("notice:success");
    const auth = await platform.auth();
    expect(auth.header["X-Telegram-Init-Data"]).toBe("signed");
    expect(auth.displayName).toBe("Lofi");
    expect(auth.startParam).toBe("grp_camp");
  });

  it("uses the web adapter when there is no Mini App payload", () => {
    const empty = { Telegram: { WebApp: { initData: "" } } } as unknown as Window;
    expect(pickPlatform(empty).kind).toBe("web");
    expect(pickPlatform({} as Window).kind).toBe("web");
  });

  it("rejects a Telegram import from game code", async () => {
    const eslint = new ESLint({ cwd: new URL("../..", import.meta.url).pathname });
    const [result] = await eslint.lintText(`import { createTelegramPlatform } from "../platform/telegram";\n`, {
      filePath: "src/game/climb.ts",
    });
    expect(result?.errorCount).toBeGreaterThan(0);
  });
});
