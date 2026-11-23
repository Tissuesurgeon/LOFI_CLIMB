import { signInitData } from "../src/telegram.js";

const BOT = "123456:test-bot-token";

export async function signedInitData(authDate: number, userId = 42, startParam?: string): Promise<string> {
  const user = JSON.stringify({ id: userId, username: "lofi", first_name: "Lofi" });
  const pairs = [`auth_date=${authDate}`, `query_id=${crypto.randomUUID()}`, `user=${user}`];
  if (startParam) pairs.push(`start_param=${startParam}`);
  pairs.sort();
  const hash = await signInitData(BOT, pairs.join("\n"));
  return `${pairs.join("&")}&hash=${hash}`;
}

export function telegramHeaders(initData: string): HeadersInit {
  return { "X-Telegram-Init-Data": initData };
}
