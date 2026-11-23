import type { ActionOptions, HapticKind, Platform } from "./types.js";

export interface TelegramWebApp {
  initData: string;
  initDataUnsafe: { user?: { first_name?: string; username?: string }; start_param?: string };
  ready(): void;
  expand(): void;
  disableVerticalSwipes?: () => void;
  isVersionAtLeast(version: string): boolean;
  requestFullscreen?: () => void;
  lockOrientation?: () => void;
  onEvent(event: string, handler: () => void): void;
  setHeaderColor(color: string): void;
  setBottomBarColor?: (color: string) => void;
  HapticFeedback: {
    impactOccurred(style: string): void;
    notificationOccurred(type: string): void;
    selectionChanged(): void;
  };
  MainButton: TelegramButton;
  SecondaryButton?: TelegramButton;
  BackButton: { show(): void; hide(): void; onClick(handler: () => void): void; offClick(handler: () => void): void };
  CloudStorage?: {
    getItem(key: string, callback: (error: string | null, value?: string) => void): void;
    setItem(key: string, value: string, callback: (error: string | null) => void): void;
  };
  openLink(url: string): void;
  openTelegramLink(url: string): void;
  switchInlineQuery(query: string, choose?: string[]): void;
  requestWriteAccess(callback: (granted: boolean) => void): void;
  themeParams: Record<string, string | undefined>;
  colorScheme: "light" | "dark";
  contentSafeAreaInset?: { top: number; bottom: number; left: number; right: number };
  safeAreaInset?: { top: number; bottom: number; left: number; right: number };
}

interface TelegramButton {
  setParams(params: Record<string, unknown>): void;
  show(): void;
  hide(): void;
  showProgress(leaveActive?: boolean): void;
  hideProgress(): void;
  onClick(handler: () => void): void;
  offClick(handler: () => void): void;
}

const NAVY = "#1B2A4A";

export function createTelegramPlatform(webApp: TelegramWebApp, storageFallback: Storage = localStorage): Platform {
  let mainHandler: (() => void) | null = null;
  let secondaryHandler: (() => void) | null = null;
  let backHandler: (() => void) | null = null;
  let hapticsOn = storageFallback.getItem("lofi.haptics") !== "0";

  const applyChrome = () => {
    if (typeof document === "undefined") return;
    const area = webApp.contentSafeAreaInset ?? webApp.safeAreaInset ?? { top: 0, bottom: 0, left: 0, right: 0 };
    const root = document.documentElement;
    root.style.setProperty("--tg-content-safe-area-inset-top", `${area.top}px`);
    root.style.setProperty("--tg-content-safe-area-inset-bottom", `${area.bottom}px`);
    root.style.setProperty("--tg-content-safe-area-inset-left", `${area.left}px`);
    root.style.setProperty("--tg-content-safe-area-inset-right", `${area.right}px`);
    for (const [key, value] of Object.entries(webApp.themeParams)) {
      if (value) root.style.setProperty(`--tg-theme-${key.replaceAll("_", "-")}`, value);
    }
  };

  const bind = (button: TelegramButton | undefined, previous: (() => void) | null, next: (() => void) | null) => {
    if (!button) return next;
    if (previous) button.offClick(previous);
    if (!next) {
      button.hide();
      return null;
    }
    button.onClick(next);
    return next;
  };

  return {
    kind: "telegram",
    async init() {
      webApp.ready();
      webApp.expand();
      if (webApp.isVersionAtLeast("7.7")) webApp.disableVerticalSwipes?.();
      if (webApp.isVersionAtLeast("8.0")) {
        webApp.requestFullscreen?.();
        webApp.lockOrientation?.();
      }
      if (webApp.isVersionAtLeast("7.10")) {
        webApp.setHeaderColor(NAVY);
        webApp.setBottomBarColor?.(NAVY);
      }
      for (const event of ["themeChanged", "viewportChanged", "safeAreaChanged", "contentSafeAreaChanged"]) {
        webApp.onEvent(event, applyChrome);
      }
      applyChrome();
    },
    async auth() {
      const user = webApp.initDataUnsafe.user;
      return {
        header: { "X-Telegram-Init-Data": webApp.initData },
        displayName: user?.first_name ?? user?.username ?? "Climber",
        startParam: webApp.initDataUnsafe.start_param,
      };
    },
    storage: {
      async get(key) {
        if (webApp.isVersionAtLeast("6.9") && webApp.CloudStorage) {
          return new Promise((resolve) => {
            webApp.CloudStorage?.getItem(key, (_error, value) => resolve(value ?? null));
          });
        }
        return storageFallback.getItem(key);
      },
      async set(key, value) {
        if (key === "lofi.haptics") hapticsOn = value !== "0";
        if (webApp.isVersionAtLeast("6.9") && webApp.CloudStorage) {
          await new Promise<void>((resolve) => webApp.CloudStorage?.setItem(key, value, () => resolve()));
          return;
        }
        storageFallback.setItem(key, value);
      },
    },
    openLink(url) {
      webApp.openLink(url);
    },
    haptic(kind) {
      if (!hapticsOn) return;
      playHaptic(webApp, kind);
    },
    mainAction(opts) {
      mainHandler = bind(webApp.MainButton, mainHandler, opts ? () => opts.onClick() : null);
      paint(webApp.MainButton, opts);
    },
    secondaryAction(opts) {
      secondaryHandler = bind(webApp.SecondaryButton, secondaryHandler, opts ? () => opts.onClick() : null);
      paint(webApp.SecondaryButton, opts);
    },
    back(onBack) {
      if (backHandler) webApp.BackButton.offClick(backHandler);
      backHandler = onBack;
      if (!onBack) {
        webApp.BackButton.hide();
        return;
      }
      webApp.BackButton.onClick(onBack);
      webApp.BackButton.show();
    },
    async share(payload) {
      if (payload.kind === "ghost" && webApp.isVersionAtLeast("6.7")) {
        webApp.switchInlineQuery(`ghost_${payload.code}`, ["users", "groups"]);
        return;
      }
      const link = `https://t.me/lofi_climb_bot/play?startapp=ref_${payload.code}`;
      webApp.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(payload.text)}`);
    },
    requestNotifications() {
      return new Promise((resolve) => {
        if (!webApp.isVersionAtLeast("6.9")) {
          resolve(false);
          return;
        }
        webApp.requestWriteAccess((granted) => resolve(granted));
      });
    },
    theme() {
      return {
        bg: webApp.themeParams.bg_color ?? NAVY,
        text: webApp.themeParams.text_color ?? "#F5FAFF",
        hint: webApp.themeParams.hint_color ?? "#B8B5E8",
        button: webApp.themeParams.button_color ?? "#7FD8F5",
        buttonText: webApp.themeParams.button_text_color ?? NAVY,
        scheme: webApp.colorScheme,
      };
    },
    safeArea() {
      return webApp.contentSafeAreaInset ?? { top: 0, bottom: 0, left: 0, right: 0 };
    },
  };
}

function paint(button: TelegramButton | undefined, opts: ActionOptions | null) {
  if (!button) return;
  if (!opts) return;
  button.setParams({ text: opts.label, color: opts.color, has_shine_effect: opts.shine === true });
  if (opts.progress) button.showProgress(false);
  else button.hideProgress();
  button.show();
}

export function playHaptic(webApp: TelegramWebApp, kind: HapticKind) {
  const impact = webApp.HapticFeedback.impactOccurred.bind(webApp.HapticFeedback);
  const notice = webApp.HapticFeedback.notificationOccurred.bind(webApp.HapticFeedback);
  if (kind === "ledgeLight") impact("light");
  if (kind === "ledgeMedium") impact("medium");
  if (kind === "ledgeHeavy") impact("heavy");
  if (kind === "crack") impact("rigid");
  if (kind === "golden" || kind === "cashOut") notice("success");
  if (kind === "avalanche") {
    notice("error");
    impact("heavy");
  }
  if (kind === "nearMiss") notice("warning");
  if (kind === "select") webApp.HapticFeedback.selectionChanged();
}
