/** D1 window limiter. Returns false when the caller is over the limit. */
export async function allow(db: D1Database, key: string, limit: number, windowMs: number, now = Date.now()): Promise<boolean> {
  const windowStart = now - (now % windowMs);
  const row = await db.prepare("SELECT window_start, count FROM rate_limits WHERE key = ?").bind(key).first<{ window_start: number; count: number }>();
  if (row && row.window_start === windowStart && row.count >= limit) return false;
  const count = row && row.window_start === windowStart ? row.count + 1 : 1;
  await db
    .prepare(
      `INSERT INTO rate_limits (key, window_start, count) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET window_start = excluded.window_start, count = excluded.count`,
    )
    .bind(key, windowStart, count)
    .run();
  return true;
}

export function clientIp(header: (name: string) => string | undefined): string {
  return header("cf-connecting-ip") ?? header("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
}
