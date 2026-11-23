import fixture from "./odds.fixture.json" with { type: "json" };

export const RISK_BPS = fixture.riskBps;
export const POINTS = fixture.points;
export const GOLD_ONE_IN = fixture.goldOneIn;
export const BASE_RUNS = fixture.baseRuns;
export const MAX_BONUS_RUNS = fixture.maxBonusRuns;
export const DAY_MS = fixture.dayMs;
export const WEEK_MS = fixture.weekMs;
export const TIERS = [
  { tier: 0, name: "Snow Pup", minAltitude: 0 },
  { tier: 1, name: "Ice Climber", minAltitude: 200 },
  { tier: 2, name: "Summit Yeti", minAltitude: 500 },
] as const;

export const LEDGE_COUNT = RISK_BPS.length;

export function riskAt(ledge: number): number {
  const risk = RISK_BPS[ledge];
  if (risk === undefined) throw new Error(`ledge ${ledge} is outside 0..${LEDGE_COUNT - 1}`);
  return risk;
}

/** Chance of reaching this ledge, having survived every earlier one. */
export function survivalTo(ledge: number): number {
  if (ledge < 0 || ledge > LEDGE_COUNT) throw new Error(`ledge ${ledge} is outside 0..${LEDGE_COUNT}`);
  let chance = 1;
  for (let i = 0; i < ledge; i += 1) chance *= (10_000 - riskAt(i)) / 10_000;
  return chance;
}

/** Altitude banked by stopping after this many successful ledges, with no golden ledge. */
export function bankedIfStop(ledge: number): number {
  if (ledge < 0 || ledge > LEDGE_COUNT) throw new Error(`ledge ${ledge} is outside 0..${LEDGE_COUNT}`);
  let total = 0;
  for (let i = 0; i < ledge; i += 1) total += POINTS[i] ?? 0;
  return total;
}

/**
 * Expected altitude added by attempting this ledge from a live run.
 * A golden ledge is 1 in GOLD_ONE_IN and triples the points. An avalanche adds nothing.
 */
export function expectedValue(ledge: number): number {
  const survive = (10_000 - riskAt(ledge)) / 10_000;
  const points = POINTS[ledge] ?? 0;
  const golden = 1 / GOLD_ONE_IN;
  return survive * points * (golden * 3 + (1 - golden));
}
