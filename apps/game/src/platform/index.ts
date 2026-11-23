import { createTelegramPlatform, type TelegramWebApp } from "./telegram.js";
import type { Platform } from "./types.js";
import { createWebPlatform, type WebHost } from "./web.js";

interface HostWindow extends Window {
  Telegram?: { WebApp?: TelegramWebApp };
}

export function pickPlatform(host: HostWindow = window): Platform {
  const webApp = host.Telegram?.WebApp;
  if (webApp && webApp.initData.length > 0) return createTelegramPlatform(webApp);
  return createWebPlatform(host as unknown as WebHost);
}
