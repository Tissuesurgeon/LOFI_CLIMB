/** Player settings, stored on this device as JSON. */
export const SETTINGS_KEY = "lofi-jump.settings";
export const TIPS_KEY = "lofi-jump.tipsSeen";

export interface Settings {
  sfx: boolean;
  music: boolean;
  vibration: boolean;
  reduceMotion: boolean;
  highContrast: boolean;
}

export function defaultSettings(systemReducedMotion: boolean): Settings {
  return { sfx: true, music: true, vibration: true, reduceMotion: systemReducedMotion, highContrast: false };
}

/** Unknown or broken fields fall back to the defaults. */
export function parseSettings(raw: string | null, fallback: Settings): Settings {
  if (!raw) return fallback;
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    if (!value || typeof value !== "object") return fallback;
    const pick = (key: keyof Settings) => (typeof value[key] === "boolean" ? (value[key] as boolean) : fallback[key]);
    return {
      sfx: pick("sfx"),
      music: pick("music"),
      vibration: pick("vibration"),
      reduceMotion: pick("reduceMotion"),
      highContrast: pick("highContrast"),
    };
  } catch {
    return fallback;
  }
}

export type TipKey = "big" | "owlLow" | "owlMid" | "owlHigh" | "star";

export function parseTips(raw: string | null): Set<TipKey> {
  const known: TipKey[] = ["big", "owlLow", "owlMid", "owlHigh", "star"];
  try {
    const list = JSON.parse(raw ?? "[]") as unknown;
    if (!Array.isArray(list)) return new Set();
    return new Set(known.filter((k) => list.includes(k)));
  } catch {
    return new Set();
  }
}
