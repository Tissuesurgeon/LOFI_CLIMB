import { describe, expect, it } from "vitest";
import { clearWidth, jumpArc, speedAt } from "./course.js";
import {
  applyModifier,
  DEFAULT_PARAMS,
  modifierPairs,
  MODIFIERS,
  OBJECTIVES,
  PARAM_KEYS,
  paramsFromVector,
  paramsToVector,
  type Params,
} from "./params.js";

const ALL: Params[] = MODIFIERS.map((m) => applyModifier(DEFAULT_PARAMS, m.id));

describe("parameter table", () => {
  it("has exactly the keys in PARAM_KEYS, all non-negative integers", () => {
    expect(Object.keys(DEFAULT_PARAMS).sort()).toEqual([...PARAM_KEYS].sort());
    for (const key of PARAM_KEYS) {
      expect(Number.isSafeInteger(DEFAULT_PARAMS[key]), key).toBe(true);
      expect(DEFAULT_PARAMS[key], key).toBeGreaterThanOrEqual(0);
    }
  });

  it("round-trips through the on-chain vector", () => {
    expect(paramsFromVector(paramsToVector(DEFAULT_PARAMS))).toEqual(DEFAULT_PARAMS);
    expect(paramsFromVector(paramsToVector(DEFAULT_PARAMS).map(String))).toEqual(DEFAULT_PARAMS);
    expect(() => paramsFromVector([1, 2, 3])).toThrow(RangeError);
    expect(() => paramsFromVector(paramsToVector(DEFAULT_PARAMS).map(() => -1))).toThrow(RangeError);
  });

  it("keeps the rules-file values", () => {
    expect(DEFAULT_PARAMS.nearMissMax).toBe(12);
    expect(DEFAULT_PARAMS.comboMax).toBe(4);
    expect(DEFAULT_PARAMS.unitsPerM).toBe(100);
    expect([DEFAULT_PARAMS.lofiW, DEFAULT_PARAMS.lofiH, DEFAULT_PARAMS.lofiDuckH]).toEqual([120, 320, 180]);
    expect([DEFAULT_PARAMS.pointsSpikes, DEFAULT_PARAMS.pointsOwl, DEFAULT_PARAMS.pointsCrevasse]).toEqual([10, 15, 20]);
  });
});

describe("modifiers", () => {
  it("are the six named weeks, overriding known keys only", () => {
    expect(MODIFIERS.map((m) => m.name)).toEqual([
      "Blizzard Week",
      "Owl Migration",
      "Low Gravity",
      "Crevasse Country",
      "Speed Week",
      "Night Shift",
    ]);
    MODIFIERS.forEach((m, index) => {
      expect(m.id).toBe(index);
      for (const key of Object.keys(m.overrides)) expect(PARAM_KEYS).toContain(key);
    });
  });

  it("apply without touching the defaults", () => {
    const snow = applyModifier(DEFAULT_PARAMS, 0);
    expect(snow.flakeChancePct).toBe(100);
    expect(DEFAULT_PARAMS.flakeChancePct).toBe(50);
    expect(() => applyModifier(DEFAULT_PARAMS, 6)).toThrow(RangeError);
  });

  it("flatten to index/value pairs sorted by index", () => {
    for (const m of MODIFIERS) {
      const pairs = modifierPairs(m.id);
      expect(pairs.length).toBe(Object.keys(m.overrides).length * 2);
      const indexes = pairs.filter((_, i) => i % 2 === 0);
      expect(indexes).toEqual([...indexes].sort((a, b) => a - b));
      const rebuilt: Record<string, number> = {};
      for (let i = 0; i < pairs.length; i += 2) rebuilt[PARAM_KEYS[pairs[i]!]!] = pairs[i + 1]!;
      expect(rebuilt).toEqual(m.overrides);
    }
  });
});

describe("objectives", () => {
  it("match the prompt targets", () => {
    expect(OBJECTIVES.map((o) => [o.stat, o.target])).toEqual([
      ["owls", 5],
      ["crevasses", 10],
      ["snowflakes", 40],
      ["points", 3000],
      ["bestNearStreak", 3],
      ["distanceM", 1500],
    ]);
  });
});

describe("every week stays playable", () => {
  it.each(ALL.map((p, i) => [MODIFIERS[i]!.name, p] as const))("%s", (_name, p) => {
    const arc = jumpArc(p);
    const slowest = p.v0;
    expect(arc.length).toBeLessThan(p.gapTicks);
    expect(clearWidth(arc, p.spikeHMax, slowest, p)).toBeGreaterThanOrEqual(p.spikeWMin);
    expect(clearWidth(arc, p.boulderSMin, speedAt(p.boulderFromM * p.unitsPerM, p), p)).toBeGreaterThanOrEqual(
      p.boulderSMin,
    );
    expect(p.lofiDuckH).toBeLessThan(p.owlMidBottom);
    expect(p.lofiH).toBeLessThan(p.owlHighBottom);
    expect(p.owlMidBottom).toBeLessThan(p.lofiH);
    expect(p.owlLowBottom).toBeLessThan(p.lofiDuckH);
  });
});
