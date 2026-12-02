import { env } from "cloudflare:workers";
import one from "../migrations/0001_init.sql?raw";

export async function applySchema() {
  const statements = one
    .split(";")
    .map((statement) => statement.replace(/\s+/g, " ").trim())
    .filter((statement) => statement.length > 0 && statement.includes("CREATE TABLE"));
  for (const statement of statements) await env.DB.prepare(statement).run();
}
