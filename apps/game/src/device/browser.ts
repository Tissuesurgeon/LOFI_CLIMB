import { HAPTIC_PATTERNS, type Device, type HapticKind } from "./types.js";

export interface BrowserHost {
  navigator: {
    vibrate?: (pattern: number | number[]) => boolean;
    share?: (data: { title?: string; text?: string; url?: string }) => Promise<void>;
    clipboard?: { writeText(value: string): Promise<void> };
  };
  localStorage: Storage;
  matchMedia(query: string): { matches: boolean };
  open(url: string, target: string, features: string): Window | null;
}

let vibrationOn = true;

export function setVibration(on: boolean) {
  vibrationOn = on;
}

export function createBrowserDevice(host: BrowserHost): Device {
  return {
    haptic(kind: HapticKind) {
      if (!vibrationOn || !host.navigator.vibrate) return;
      host.navigator.vibrate(HAPTIC_PATTERNS[kind]);
    },
    async share(payload) {
      if (host.navigator.share) {
        try {
          await host.navigator.share(payload);
          return "shared";
        } catch {
          return "failed";
        }
      }
      try {
        // Without a share sheet, copy the message too, so a pasted daily grid keeps its squares.
        const text = payload.text ? `${payload.text}\n${payload.url}` : payload.url;
        await host.navigator.clipboard?.writeText(text);
        return "copied";
      } catch {
        return "failed";
      }
    },
    openExternal(url) {
      host.open(url, "_blank", "noopener,noreferrer");
    },
    storage: {
      async get(key) {
        try {
          return host.localStorage.getItem(key);
        } catch {
          return null;
        }
      },
      async set(key, value) {
        try {
          host.localStorage.setItem(key, value);
        } catch {
          // Private mode can reject storage. Practice still runs.
        }
      },
    },
    reducedMotion() {
      return host.matchMedia("(prefers-reduced-motion: reduce)").matches;
    },
    colorScheme() {
      return host.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    },
    installPrompt: {
      available: () => false,
      prompt: async () => "dismissed",
    },
  };
}
