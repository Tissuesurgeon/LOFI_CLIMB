import { climbedEvents, runEndedEvents, type ChainEvent } from "@lofi/sdk";

export interface LoadedTx {
  sender: string;
  packageId: string;
  events: ChainEvent[];
}

export interface BoardRow {
  address: string;
  altitude: number;
  ledge: number;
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
        packageId,
        events: [{ type: event.eventType ?? "", parsedJson: (event.json ?? {}) as Record<string, unknown> }],
      },
    }));
  },
  async leaderboard(): Promise<BoardRow[]> {
    return [];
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
  const mapped = events.map((event) => {
    const row = event as Record<string, unknown>;
    return {
      type: String(row.type ?? row.eventType ?? ""),
      parsedJson: (row.parsedJson as Record<string, unknown> | null) ?? ((row.json ?? {}) as Record<string, unknown>),
    };
  });
  const packageId = mapped.find((event) => event.type.includes("::"))?.type.split("::")[0] ?? "";
  return { sender, packageId, events: mapped };
}

const DAY_MS = 86_400_000;
const SEASON = 1;

export async function ingestRun(
  db: D1Database,
  input: { digest: string; address: string; packageId: string; tx: LoadedTx; crewCode?: string | null; now?: number },
): Promise<{ banked: number; ledge: number; duplicate: boolean }> {
  if (input.tx.sender.toLowerCase() !== input.address.toLowerCase()) {
    throw Object.assign(new Error("sender does not match the signed-in account"), { status: 403 });
  }
  if (input.tx.packageId.toLowerCase() !== input.packageId.toLowerCase()) {
    throw Object.assign(new Error("foreign package"), { status: 400 });
  }
  const ended = runEndedEvents(input.tx.events)[0];
  if (!ended) throw Object.assign(new Error("transaction has no finished run"), { status: 400 });
  const steps = climbedEvents(input.tx.events).map((step) => ({
    ledge: step.ledge,
    golden: step.golden,
    saved: step.saved,
  }));
  const now = input.now ?? Date.now();
  const inserted = await db
    .prepare(
      `INSERT INTO runs (run_id, address, path_json, banked, ledge, digest, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(digest) DO NOTHING`,
    )
    .bind(input.digest, input.address, JSON.stringify(steps), ended.banked, ended.ledge, input.digest, now)
    .run();
  if ((inserted.meta.changes ?? 0) === 0) return { banked: ended.banked, ledge: ended.ledge, duplicate: true };
  await upsertScore(db, input.address, "", ended.banked, ended.ledge, now);
  if (input.crewCode) {
    const member = await db
      .prepare("SELECT 1 AS ok FROM crew_members WHERE code = ? AND address = ?")
      .bind(input.crewCode, input.address)
      .first<{ ok: number }>();
    if (member) await upsertScore(db, input.address, input.crewCode, ended.banked, ended.ledge, now);
  }
  await db.prepare("UPDATE users SET last_played_day = ? WHERE address = ?").bind(Math.floor(now / DAY_MS), input.address).run();
  return { banked: ended.banked, ledge: ended.ledge, duplicate: false };
}

async function upsertScore(db: D1Database, address: string, crewCode: string, banked: number, ledge: number, now: number) {
  await db
    .prepare(
      `INSERT INTO scores (season, address, crew_code, best_altitude, best_ledge, updated_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(season, address, crew_code) DO UPDATE SET
         best_altitude = excluded.best_altitude,
         best_ledge = excluded.best_ledge,
         updated_at = excluded.updated_at
       WHERE excluded.best_altitude > scores.best_altitude`,
    )
    .bind(SEASON, address, crewCode, banked, ledge, now)
    .run();
}

export function shortAddress(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}
