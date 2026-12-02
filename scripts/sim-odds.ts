import { GOLD_ONE_IN, POINTS, RISK_BPS, survivalTo } from "@lofi/sdk";

function mulberry32(seed: number) {
  let state = seed;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function oneRun(cashAt: number, random: () => number) {
  let altitude = 0;
  for (let ledge = 0; ledge < cashAt; ledge += 1) {
    const roll = Math.floor(random() * 10_000);
    const gold = Math.floor(random() * GOLD_ONE_IN);
    const risk = RISK_BPS[ledge] ?? 0;
    if (roll < risk) return { banked: 0, avalanche: true };
    const points = POINTS[ledge] ?? 0;
    altitude += gold === 0 ? points * 3 : points;
  }
  return { banked: altitude, avalanche: false };
}

const runs = 100_000;
for (const cashAt of [5, 8, 10, 12]) {
  const random = mulberry32(cashAt);
  let banked = 0;
  let avalanches = 0;
  for (let i = 0; i < runs; i += 1) {
    const result = oneRun(cashAt, random);
    banked += result.banked;
    if (result.avalanche) avalanches += 1;
  }
  const fraction = avalanches / runs;
  const expected = 1 - survivalTo(cashAt);
  const gap = Math.abs(fraction - expected);
  console.log(`ledge ${cashAt}: mean ${ (banked / runs).toFixed(1) } m, avalanche ${(fraction * 100).toFixed(1)}% (table ${(expected * 100).toFixed(1)}%)`);
  if (gap > 0.01) {
    console.error(`odds drifted at ledge ${cashAt}`);
    process.exit(1);
  }
}
