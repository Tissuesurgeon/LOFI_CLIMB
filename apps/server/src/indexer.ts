import { climbedEvents, runEndedEvents, type ChainEvent } from "@lofi/sdk";

export interface LoadedTx {
  sender: string;
  events: ChainEvent[];
}

export const chain = {
  async load(digest: string): Promise<LoadedTx | null> {
    const { makeSuiClient } = await import("@lofi/sdk");
    const client = makeSuiClient("testnet");
    const result = await client.getTransaction({ digest, include: { events: true } });
    return normalizeTx(result);
  },
  /**
   * Backfill recent RunEnded events.
   * VERIFY: listEvents filter shape against a live testnet page. Unit tests replace this.
   */
  async poll(packageId: string): Promise<{ digest: string; tx: LoadedTx }[]> {
    const { makeSuiClient } = await import("@lofi/sdk");
    const client = makeSuiClient("testnet");
    const page = await client.listEvents({
      filter: { eventType: `${packageId}::events::RunEnded` },
      limit: 20,
    });
    return page.events.map((event) => ({
      digest: event.transactionDigest,
      tx: {
        sender: event.sender ?? "",
        events: [{ type: event.eventType ?? "", parsedJson: (event.json ?? {}) as Record<string, unknown> }],
      },
    }));
  },
};

function normalizeTx(result: unknown): LoadedTx | null {
  if (!result || typeof result !== "object") return null;
  const root = result as Record<string, unknown>;
  const tx = (root.Transaction ?? root.transaction ?? root) as Record<string, unknown>;
  const inner = (tx.transaction as Record<string, unknown> | undefined) ?? tx;
  const sender = typeof inner.sender === "string" ? inner.sender : typeof tx.sender === "string" ? tx.sender : "";
  const events = Array.isArray(tx.events) ? tx.events : Array.isArray(inner.events) ? inner.events : [];
  if (!sender) return null;
  return {
    sender,
    events: events.map((event) => {
      const row = event as Record<string, unknown>;
      return {
        type: String(row.type ?? row.eventType ?? ""),
        parsedJson: (row.parsedJson as Record<string, unknown> | null) ?? {},
      };
    }),
  };
}

const DAY_MS = 86_400_000;

export async function ingestRun(
  db: D1Database,
  input: { digest: string; address: string; tx: LoadedTx; groupScope: string | null; ghostCode: string | null; now?: number },
): Promise<{ banked: number; ledge: number }> {
  if (input.tx.sender.toLowerCase() !== input.address.toLowerCase()) {
    throw Object.assign(new Error("sender does not match the linked account"), { status: 403 });
  }
  const ended = runEndedEvents(input.tx.events)[0];
  if (!ended) throw Object.assign(new Error("transaction has no finished run"), { status: 400 });
  const steps = climbedEvents(input.tx.events).map((step) => ({
    ledge: step.ledge,
    altitude: step.altitude,
    golden: step.golden,
    saved: step.saved,
  }));
  const now = input.now ?? Date.now();
  await db
    .prepare(
      `INSERT INTO runs (tx_digest, address, ledge, altitude, banked, avalanche, near_best, season, ended_at, path_json, group_code)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
       ON CONFLICT(tx_digest) DO NOTHING`,
    )
    .bind(
      input.digest,
      input.address,
      ended.ledge,
      ended.banked,
      ended.banked,
      ended.avalanche ? 1 : 0,
      ended.nearBest ? 1 : 0,
      now,
      JSON.stringify(steps),
      input.groupScope,
    )
    .run();
  for (const scope of ["global", input.groupScope].filter((scope): scope is string => Boolean(scope))) {
    await db
      .prepare(
        `INSERT INTO scores (season, scope, address, best, ledge, updated_at) VALUES (1, ?, ?, ?, ?, ?)
         ON CONFLICT(season, scope, address) DO UPDATE SET
           best = excluded.best,
           ledge = excluded.ledge,
           updated_at = excluded.updated_at
         WHERE excluded.best > scores.best`,
      )
      .bind(scope, input.address, ended.banked, ended.ledge, now)
      .run();
  }
  if (input.ghostCode) {
    await db
      .prepare("INSERT INTO ghosts (address, ledge, steps_json, created_at, code) VALUES (?, ?, ?, ?, ?)")
      .bind(input.address, ended.ledge, JSON.stringify(steps), now, input.ghostCode)
      .run();
  }
  await db
    .prepare("UPDATE users SET last_played_day = ? WHERE address = ?")
    .bind(Math.floor(now / DAY_MS), input.address)
    .run();
  return { banked: ended.banked, ledge: ended.ledge };
}

export async function remindDue(
  db: D1Database,
  now: number,
  send: (tgId: string) => Promise<void>,
  cap = 25,
): Promise<number> {
  const hour = new Date(now).getUTCHours();
  const day = Math.floor(now / DAY_MS);
  const due = await db
    .prepare(
      `SELECT telegram_id FROM users
       WHERE allows_write = 1 AND remind_hour = ?
         AND (last_reminded_day IS NULL OR last_reminded_day != ?)
         AND (last_played_day IS NULL OR last_played_day != ?)`,
    )
    .bind(hour, day, day)
    .all<{ telegram_id: string }>();
  let sent = 0;
  for (const row of due.results) {
    if (sent >= cap) break;
    try {
      await send(row.telegram_id);
      await db.prepare("UPDATE users SET last_reminded_day = ? WHERE telegram_id = ?").bind(day, row.telegram_id).run();
      sent += 1;
    } catch (error) {
      const status = error instanceof Error && "status" in error ? Number(error.status) : 0;
      if (status === 403) {
        await db.prepare("UPDATE users SET allows_write = 0, remind_hour = NULL WHERE telegram_id = ?").bind(row.telegram_id).run();
      }
    }
  }
  return sent;
}
