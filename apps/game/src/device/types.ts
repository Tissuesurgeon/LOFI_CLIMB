export type HapticKind = "select" | "nearMiss" | "flake" | "golden" | "smash" | "milestone" | "crash";

export const HAPTIC_PATTERNS: Record<HapticKind, number[]> = {
  select: [8],
  nearMiss: [14],
  flake: [6],
  golden: [20, 40, 20, 40, 60],
  smash: [24, 20, 16],
  milestone: [10, 30, 10],
  crash: [60, 40, 120],
};

export interface Device {
  haptic(kind: HapticKind): void;
  share(payload: { title: string; text: string; url: string }): Promise<"shared" | "copied" | "failed">;
  openExternal(url: string): void;
  storage: { get(key: string): Promise<string | null>; set(key: string, value: string): Promise<void> };
  reducedMotion(): boolean;
  colorScheme(): "light" | "dark";
  installPrompt: { available(): boolean; prompt(): Promise<"accepted" | "dismissed"> };
}
