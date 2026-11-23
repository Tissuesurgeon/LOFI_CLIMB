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

export interface ActionOptions {
  label: string;
  color?: string;
  shine?: boolean;
  progress?: boolean;
  onClick: () => void;
}

export interface Platform {
  kind: "telegram" | "web";
  init(): Promise<void>;
  auth(): Promise<{ header: Record<string, string>; displayName: string; startParam?: string }>;
  storage: { get(key: string): Promise<string | null>; set(key: string, value: string): Promise<void> };
  openLink(url: string): void;
  haptic(kind: HapticKind): void;
  mainAction(opts: ActionOptions | null): void;
  secondaryAction(opts: ActionOptions | null): void;
  back(onBack: (() => void) | null): void;
  share(payload: { kind: "ghost" | "referral"; code: string; text: string }): Promise<void>;
  requestNotifications(): Promise<boolean>;
  theme(): { bg: string; text: string; hint: string; button: string; buttonText: string; scheme: "light" | "dark" };
  safeArea(): { top: number; bottom: number; left: number; right: number };
}
