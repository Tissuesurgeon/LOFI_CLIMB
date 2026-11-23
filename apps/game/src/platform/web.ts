import type { ActionOptions, HapticKind, Platform } from "./types.js";

export interface WebHost {
  location: { pathname: string; search: string };
  localStorage: Storage;
  open(url: string): void;
  vibrate?: (pattern: number | number[]) => boolean;
  history: { pushState(state: unknown, title: string, url?: string): void; back(): void };
  share?: (data: { title?: string; text?: string; url?: string }) => Promise<void>;
  matchMedia(query: string): { matches: boolean };
  fetch: typeof fetch;
}

const buttons = { main: null as ActionOptions | null, secondary: null as ActionOptions | null };

export function webActions() {
  return buttons;
}

export function createWebPlatform(host: WebHost): Platform {
  let onBack: (() => void) | null = null;
  return {
    kind: "web",
    async init() {},
    async auth() {
      const saved = host.localStorage.getItem("lofi.session");
      if (saved) return { header: { Authorization: `Bearer ${saved}` }, displayName: "Climber" };
      const code = host.location.pathname.match(/^\/l\/([^/]+)/)?.[1] ?? new URLSearchParams(host.location.search).get("link");
      if (!code) return { header: {} as Record<string, string>, displayName: "Climber" };
      const response = await host.fetch("/api/link/code/claim", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ code }),
      });
      if (!response.ok) return { header: {} as Record<string, string>, displayName: "Climber" };
      const body = (await response.json()) as { session: string };
      host.localStorage.setItem("lofi.session", body.session);
      return { header: { Authorization: `Bearer ${body.session}` }, displayName: "Climber" };
    },
    storage: {
      async get(key) {
        return host.localStorage.getItem(key);
      },
      async set(key, value) {
        host.localStorage.setItem(key, value);
      },
    },
    openLink(url) {
      host.open(url);
    },
    haptic(kind: HapticKind) {
      if (host.localStorage.getItem("lofi.haptics") === "0") return;
      const ms = kind === "ledgeHeavy" || kind === "avalanche" ? 40 : kind === "select" ? 10 : 20;
      host.vibrate?.(ms);
    },
    mainAction(opts) {
      buttons.main = opts;
    },
    secondaryAction(opts) {
      buttons.secondary = opts;
    },
    back(handler) {
      onBack = handler;
      if (handler) {
        host.history.pushState({ lofi: true }, "");
        window.addEventListener("popstate", function listener() {
          window.removeEventListener("popstate", listener);
          onBack?.();
        });
      }
    },
    async share(payload) {
      const url = `${host.location.pathname}?startapp=${payload.kind}_${payload.code}`;
      if (host.share) {
        await host.share({ text: payload.text, url });
        return;
      }
      await navigator.clipboard.writeText(`${payload.text} ${url}`);
    },
    async requestNotifications() {
      return false;
    },
    theme() {
      const dark = host.matchMedia("(prefers-color-scheme: dark)").matches;
      return {
        bg: "#1B2A4A",
        text: "#F5FAFF",
        hint: "#B8B5E8",
        button: "#7FD8F5",
        buttonText: "#1B2A4A",
        scheme: dark ? "dark" : "light",
      };
    },
    safeArea() {
      return { top: 0, bottom: 0, left: 0, right: 0 };
    },
  };
}
