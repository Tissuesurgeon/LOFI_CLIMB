import { env } from "cloudflare:workers";
import one from "../migrations/0001_init.sql?raw";
import two from "../migrations/0002_wallet_link.sql?raw";
import three from "../migrations/0003_scores.sql?raw";
import four from "../migrations/0004_referrals.sql?raw";

export async function applySchema() {
  for (const sql of [one, two, three, four]) {
    const statements = sql
      .split(";")
      .map((statement) => statement.replace(/\s+/g, " ").trim())
      .filter((statement) => statement.length > 0);
    for (const statement of statements) await env.DB.prepare(statement).run();
  }
}
