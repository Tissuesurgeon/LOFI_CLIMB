import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fromHex } from "./log.js";
import { DEFAULT_PARAMS, MODIFIERS, paramsToVector } from "./params.js";
import { simulate } from "./run.js";
import { COUNTER_KEYS, countersToVector } from "./state.js";

interface Vector {
  seed: string;
  modifier: number;
  target: number;
  logHex: string;
  ticks: number;
  points: number;
  distanceM: number;
  alive: boolean;
  counters: number[];
}

const golden = JSON.parse(readFileSync(new URL("../vectors/golden.json", import.meta.url), "utf8")) as {
  counters: string[];
  defaultParams: number[];
  vectors: Vector[];
};

const REGENERATE = "re-run `pnpm exec tsx scripts/gen-vectors.ts` and `pnpm exec tsx scripts/vectors-to-move.ts`";

describe("golden vectors", () => {
  it("were generated from the current parameter table", () => {
    expect(golden.defaultParams, `parameters changed: ${REGENERATE}`).toEqual(paramsToVector(DEFAULT_PARAMS));
    expect(golden.counters).toEqual([...COUNTER_KEYS]);
  });

  it("cover 40 seeds in every week and every run length", () => {
    expect(golden.vectors).toHaveLength(40 * MODIFIERS.length);
    for (const m of MODIFIERS) expect(golden.vectors.filter((v) => v.modifier === m.id)).toHaveLength(40);
    for (const target of [500, 1_500, 3_000, 6_000]) {
      expect(golden.vectors.some((v) => v.target === target && v.points >= target)).toBe(true);
    }
  });

  it.each(golden.vectors.map((v, i) => [i, v] as const))("vector %i re-simulates exactly", (_i, v) => {
    const result = simulate(BigInt(v.seed), v.modifier, fromHex(v.logHex));
    expect(
      {
        ticks: result.ticks,
        points: result.points,
        distanceM: result.distanceM,
        alive: result.alive,
        counters: countersToVector(result.counters),
      },
      `the sim changed: ${REGENERATE}`,
    ).toEqual({ ticks: v.ticks, points: v.points, distanceM: v.distanceM, alive: v.alive, counters: v.counters });
  });
});
