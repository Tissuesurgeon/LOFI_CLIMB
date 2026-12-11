import { describe, expect, it } from "vitest";
import { clearWidth, Course, jumpArc, KIND, speedAt, type Entry } from "./course.js";
import { idiv } from "./int.js";
import { applyModifier, DEFAULT_PARAMS, MODIFIERS, type Params } from "./params.js";

function entries(seed: bigint, p: Params, count: number): Entry[] {
  const course = new Course(seed, p);
  return Array.from({ length: count }, (_, i) => course.entry(i));
}

const SEEDS = Array.from({ length: 20 }, (_, i) => BigInt(i) * 0x9e37_79b9n + 11n);
const WEEKS = MODIFIERS.map((m) => applyModifier(DEFAULT_PARAMS, m.id));

describe("jump arc", () => {
  it("is the documented full-hold arc", () => {
    expect(jumpArc(DEFAULT_PARAMS)).toEqual([
      28, 55, 81, 106, 130, 153, 175, 196, 216, 235, 253, 270, 286, 301, 315, 327, 337, 345, 351, 355, 357, 357, 355,
      351, 345, 337, 327, 315, 301, 285, 267, 247, 225, 201, 175, 147, 117, 85, 51, 15,
    ]);
  });
});

describe("course generator", () => {
  it("gives identical first 500 obstacles for the same seed", () => {
    expect(entries(123_456_789n, DEFAULT_PARAMS, 500)).toEqual(entries(123_456_789n, DEFAULT_PARAMS, 500));
  });

  it("does not depend on how far ahead it was generated", () => {
    const eager = new Course(99n, DEFAULT_PARAMS);
    eager.entry(300);
    const lazy = new Course(99n, DEFAULT_PARAMS);
    for (let i = 0; i <= 300; i += 1) expect(lazy.entry(i)).toEqual(eager.entry(i));
  });

  it("differs between seeds", () => {
    expect(entries(1n, DEFAULT_PARAMS, 50)).not.toEqual(entries(2n, DEFAULT_PARAMS, 50));
  });

  it("starts at startX and chains obstacles through their gaps", () => {
    for (const p of WEEKS) {
      const list = entries(5n, p, 300);
      expect(list[0]!.obstacle.x).toBe(p.startX);
      for (let i = 1; i < list.length; i += 1) {
        const prev = list[i - 1]!;
        expect(list[i]!.obstacle.x).toBe(prev.obstacle.x + prev.obstacle.w + prev.gap);
      }
    }
  });

  it("keeps gaps within [minGap, 2 x minGap) at the obstacle's speed", () => {
    for (const p of WEEKS) {
      for (const seed of SEEDS) {
        for (const { obstacle, gap } of entries(seed, p, 400)) {
          const minGap = speedAt(obstacle.x, p) * p.gapTicks;
          expect(gap).toBeGreaterThanOrEqual(minGap);
          expect(gap).toBeLessThan(2 * minGap);
        }
      }
    }
  });

  it("respects unlock distances", () => {
    for (const p of WEEKS) {
      for (const seed of SEEDS) {
        for (const { obstacle } of entries(seed, p, 400)) {
          const m = idiv(obstacle.x, p.unitsPerM);
          if (obstacle.kind === KIND.BOULDER) expect(m).toBeGreaterThanOrEqual(p.boulderFromM);
          if (obstacle.kind === KIND.OWL_LOW || obstacle.kind === KIND.OWL_MID) expect(m).toBeGreaterThanOrEqual(p.owlFromM);
          if (obstacle.kind === KIND.OWL_HIGH) expect(m).toBeGreaterThanOrEqual(p.owlHighFromM);
          if (obstacle.kind === KIND.CREVASSE) expect(m).toBeGreaterThanOrEqual(p.crevasseFromM);
        }
      }
    }
  });

  it("uses every kind with a weight once unlocked", () => {
    const seen = new Set<number>();
    for (const seed of SEEDS) for (const { obstacle } of entries(seed, DEFAULT_PARAMS, 400)) seen.add(obstacle.kind);
    // Crevasses have weight 0 in the playable table.
    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4]);
    const withCrevasses = { ...DEFAULT_PARAMS, weightCrevasse: 2, crevasseFromM: 300 };
    for (const seed of SEEDS) for (const { obstacle } of entries(seed, withCrevasses, 400)) seen.add(obstacle.kind);
    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("puts owls in their bands and gives crevasses no height", () => {
    const p = DEFAULT_PARAMS;
    for (const seed of SEEDS) {
      for (const { obstacle: o } of entries(seed, p, 400)) {
        if (o.kind === KIND.OWL_LOW) expect([o.yBottom, o.yTop, o.w]).toEqual([p.owlLowBottom, p.owlLowTop, p.owlW]);
        if (o.kind === KIND.OWL_MID) expect([o.yBottom, o.yTop, o.w]).toEqual([p.owlMidBottom, p.owlMidTop, p.owlW]);
        if (o.kind === KIND.OWL_HIGH) expect([o.yBottom, o.yTop, o.w]).toEqual([p.owlHighBottom, p.owlHighTop, p.owlW]);
        if (o.kind === KIND.CREVASSE) {
          expect([o.yBottom, o.yTop]).toEqual([0, 0]);
          expect(o.w).toBeGreaterThanOrEqual(p.crevasseWMin);
          expect(o.w).toBeLessThanOrEqual(p.crevasseWMax);
        }
      }
    }
  });

  it("only makes jump-over obstacles a full jump can clear", () => {
    for (const p of WEEKS) {
      const arc = jumpArc(p);
      for (const seed of SEEDS) {
        for (const { obstacle: o } of entries(seed, p, 400)) {
          if (o.kind === KIND.SPIKES || o.kind === KIND.BOULDER || o.kind === KIND.OWL_LOW) {
            expect(o.w).toBeLessThanOrEqual(clearWidth(arc, o.yTop, speedAt(o.x, p), p));
          }
          if (o.kind === KIND.SPIKES) {
            expect(o.yTop).toBeGreaterThanOrEqual(p.spikeHMin);
            expect(o.yTop).toBeLessThanOrEqual(p.spikeHMax);
            expect(o.w).toBeGreaterThanOrEqual(p.spikeWMin);
            expect(o.w).toBeLessThanOrEqual(p.spikeWMax);
          }
          if (o.kind === KIND.BOULDER) {
            expect(o.w).toBe(o.yTop);
            expect(o.w).toBeGreaterThanOrEqual(p.boulderSMin);
            expect(o.w).toBeLessThanOrEqual(p.boulderSMax);
          }
        }
      }
    }
  });

  it("places snowflakes in the gap, golden about 1 in goldenOneIn", () => {
    const p = applyModifier(DEFAULT_PARAMS, 0);
    let flakes = 0;
    let golden = 0;
    for (const seed of SEEDS) {
      for (const { obstacle: o, gap, flake } of entries(seed, p, 400)) {
        expect(flake).not.toBeNull();
        expect(flake!.x).toBe(o.x + o.w + idiv(gap, 2));
        expect(flake!.y).toBeGreaterThanOrEqual(p.flakeYMin);
        expect(flake!.y).toBeLessThanOrEqual(p.flakeYMax);
        flakes += 1;
        if (flake!.golden) golden += 1;
      }
    }
    const expected = flakes / p.goldenOneIn;
    expect(golden).toBeGreaterThan(expected * 0.7);
    expect(golden).toBeLessThan(expected * 1.3);
  });

  it("speeds up by distance and caps at vMax", () => {
    const p = DEFAULT_PARAMS;
    expect(speedAt(0, p)).toBe(p.v0);
    expect(speedAt(p.speedStep - 1, p)).toBe(p.v0);
    expect(speedAt(p.speedStep, p)).toBe(p.v0 + 1);
    expect(speedAt(10_000_000, p)).toBe(p.vMax);
  });
});
