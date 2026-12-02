export type HapticKind =
  | "ledgeLight"
  | "ledgeMedium"
  | "ledgeHeavy"
  | "crack"
  | "golden"
  | "avalanche"
  | "nearMiss"
  | "cashOut"
  | "select";

export const HAPTIC_PATTERNS: Record<HapticKind, number[]> = {
  ledgeLight: [10],
  ledgeMedium: [20],
  ledgeHeavy: [35],
  crack: [15, 30, 15],
  golden: [20, 40, 20, 40, 60],
  avalanche: [80, 40, 120],
  nearMiss: [30, 60, 30],
  cashOut: [25, 50, 25],
  select: [8],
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
