import { readFileSync, writeFileSync } from "node:fs";

const source = readFileSync("contracts/sources/config.move", "utf8");
const risk = vectorAfter(source, "risk_bps: vector[");
const points = vectorAfter(source, "points: vector[");

const fixture = {
  riskBps: risk,
  points,
  goldOneIn: 20,
  baseRuns: 3,
  maxBonusRuns: 3,
  dayMs: 86_400_000,
  weekMs: 604_800_000,
};

writeFileSync("packages/sdk/src/odds.fixture.json", `${JSON.stringify(fixture, null, 2)}\n`);
console.log(`wrote ${risk.length} risk values and ${points.length} point values`);

function vectorAfter(text: string, marker: string): number[] {
  const start = text.indexOf(marker);
  if (start < 0) throw new Error(`missing ${marker}`);
  const end = text.indexOf("]", start);
  return text
    .slice(start + marker.length, end)
    .split(",")
    .map((part) => Number(part.trim()))
    .filter((value) => Number.isFinite(value));
}
