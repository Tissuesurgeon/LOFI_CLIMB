import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ACTION, decodeLog, encodeLog, type Action, type InputEvent } from "./log.js";
import { applyModifier, DEFAULT_PARAMS, OBJECTIVES } from "./params.js";
import { realTimeOk } from "./plausibility.js";
import { createSim, objectiveProgress, resultOf, simulate, statOf, stepSim, type RunResult } from "./run.js";

function toEvents(raw: { delta: number; action: number }[]): InputEvent[] {
  let tick = 0;
  return raw.map(({ delta, action }) => {
    tick += delta;
    return { tick, action: action as Action };
  });
}

describe("simulate", () => {
  it("ends at the first spikes with no input", () => {
    const result = simulate(1n, 0, new Uint8Array());
    expect(result.alive).toBe(false);
    expect(result.distanceM).toBeLessThan(25);
    expect(result.points).toBe(result.distanceM);
  });

  it("matches stepping a live sim tick by tick", () => {
    const events = toEvents([
      { delta: 60, action: ACTION.JUMP_DOWN },
      { delta: 8, action: ACTION.JUMP_UP },
      { delta: 30, action: ACTION.DUCK_DOWN },
      { delta: 20, action: ACTION.DUCK_UP },
    ]);
    const replay = simulate(77n, 3, encodeLog(events), { maxTicks: 3_000 });
    const sim = createSim(77n, applyModifier(DEFAULT_PARAMS, 3));
    let i = 0;
    while (sim.state.alive && sim.state.tick < 3_000) {
      const now: Action[] = [];
      while (i < events.length && events[i]!.tick === sim.state.tick) now.push(events[i++]!.action);
      stepSim(sim, now);
    }
    expect(resultOf(sim)).toEqual(replay);
  });

  it("stops at maxTicks and never past params.maxTicks", () => {
    const result = simulate(1n, 0, new Uint8Array(), { params: { ...DEFAULT_PARAMS, startX: 100_000_000 }, maxTicks: 500 });
    expect(result).toMatchObject({ ticks: 500, alive: true });
    const capped = simulate(1n, 0, new Uint8Array(), {
      params: { ...DEFAULT_PARAMS, startX: 100_000_000, maxTicks: 300 },
      maxTicks: 500,
    });
    expect(capped.ticks).toBe(300);
  });

  it("is pure: the same seed, week and log always give the same result", () => {
    const rawLog = fc.array(
      fc.record({ delta: fc.integer({ min: 0, max: 90 }), action: fc.integer({ min: 0, max: 3 }) }),
      { maxLength: 120 },
    );
    fc.assert(
      fc.property(fc.bigInt({ min: 0n, max: (1n << 64n) - 1n }), fc.integer({ min: 0, max: 5 }), rawLog, (seed, modifier, raw) => {
        const bytes = encodeLog(toEvents(raw));
        const a = simulate(seed, modifier, bytes, { maxTicks: 4_000 });
        const b = simulate(seed, modifier, bytes, { maxTicks: 4_000 });
        const c = simulate(seed, modifier, decodeLog(bytes), { maxTicks: 4_000 });
        expect(b).toEqual(a);
        expect(c).toEqual(a);
        expect(a.ticks).toBeLessThanOrEqual(4_000);
        expect(a.points).toBeGreaterThanOrEqual(a.distanceM);
        if (a.alive) expect(a.ticks).toBe(4_000);
      }),
      { numRuns: 1_000 },
    );
  });
});

describe("stats and objectives", () => {
  const result: RunResult = {
    ticks: 10,
    points: 3_100,
    distanceM: 1_600,
    alive: false,
    counters: { spikes: 1, boulders: 2, owls: 5, crevasses: 10, nearMisses: 6, bestNearStreak: 3, snowflakes: 40, golden: 1 },
  };

  it("reads each objective's stat", () => {
    expect(OBJECTIVES.map((o) => objectiveProgress(result, o.id) >= o.target)).toEqual([true, true, true, true, true, true]);
    expect(statOf(result, "golden")).toBe(1);
  });
});

describe("real-time check", () => {
  it("needs ticks / 60 seconds minus 2 s of slack", () => {
    expect(realTimeOk(1_000, 1_000, 120)).toBe(true);
    expect(realTimeOk(1_000, 1_000, 121)).toBe(false);
    expect(realTimeOk(0, 58_000, 3_600)).toBe(true);
    expect(realTimeOk(0, 57_999, 3_600)).toBe(false);
  });
});
