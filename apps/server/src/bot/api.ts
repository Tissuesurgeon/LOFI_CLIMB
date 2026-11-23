export interface Outbound {
  method: string;
  body: Record<string, unknown>;
}

export async function reserveSend(db: D1Database, chatId: string, group: boolean, now: number): Promise<number> {
  const second = Math.floor(now / 1000);
  const chat = await db
    .prepare("SELECT count FROM rate_limits WHERE bucket = ? AND window_start = ?")
    .bind(`chat:${chatId}`, second)
    .first<{ count: number }>();
  if ((chat?.count ?? 0) >= 1) return (second + 1) * 1000 - now;
  await db
    .prepare(
      `INSERT INTO rate_limits (bucket, window_start, count) VALUES (?, ?, 1)
       ON CONFLICT(bucket, window_start) DO UPDATE SET count = count + 1`,
    )
    .bind(`chat:${chatId}`, second)
    .run();
  if (!group) return 0;
  const minute = Math.floor(now / 60_000);
  const burst = await db
    .prepare("SELECT count FROM rate_limits WHERE bucket = ? AND window_start = ?")
    .bind(`group:${chatId}`, minute)
    .first<{ count: number }>();
  if ((burst?.count ?? 0) >= 20) return (minute + 1) * 60_000 - now;
  await db
    .prepare(
      `INSERT INTO rate_limits (bucket, window_start, count) VALUES (?, ?, 1)
       ON CONFLICT(bucket, window_start) DO UPDATE SET count = count + 1`,
    )
    .bind(`group:${chatId}`, minute)
    .run();
  return 0;
}

export async function telegram(
  token: string,
  method: string,
  body: Record<string, unknown>,
  fetchImpl: typeof fetch = fetch,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<unknown> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await fetchImpl(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const payload = (await response.json()) as { parameters?: { retry_after?: number } };
    if (response.status !== 429) return payload;
    await sleep((payload.parameters?.retry_after ?? 1) * 1000);
  }
  throw new Error("Telegram kept asking us to wait");
}
