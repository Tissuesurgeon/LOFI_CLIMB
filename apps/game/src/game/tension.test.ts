import { describe, expect, it } from "vitest";
import { ledgeAfter } from "./climbFlow.js";
import { mockClimb } from "./mockClimb.js";
import { hapticFor, tensionLevel } from "./tension.js";

describe("climb tension", () => {
  it("raises the tension and the haptic with the ledge", () => {
    expect(tensionLevel(7)).toBe(0);
    expect(tensionLevel(8)).toBe(1);
    expect(tensionLevel(11)).toBe(2);
    expect(hapticFor({ ledge: 3, golden: false, avalanche: false, nearMiss: false })).toEqual(["ledgeLight"]);
    expect(hapticFor({ ledge: 9, golden: false, avalanche: false, nearMiss: false })).toEqual(["ledgeMedium"]);
    expect(hapticFor({ ledge: 12, golden: false, avalanche: false, nearMiss: false })).toEqual(["ledgeHeavy", "crack"]);
    expect(hapticFor({ ledge: 4, golden: true, avalanche: false, nearMiss: false })).toEqual(["golden"]);
    expect(hapticFor({ ledge: 4, golden: false, avalanche: true, nearMiss: false })).toEqual(["avalanche"]);
    expect(hapticFor({ ledge: 4, golden: false, avalanche: false, nearMiss: true })).toEqual(["nearMiss"]);
  });

  it("moves only from a climbed event", () => {
    expect(ledgeAfter(4, { kind: "rejected" })).toBe(4);
    expect(ledgeAfter(4, { kind: "ok", ledge: 5, altitude: 20, golden: false, avalanche: false })).toBe(5);
  });

  it("uses the same odds in mock mode", () => {
    expect(mockClimb(0, 50, 1).avalanche).toBe(true);
    expect(mockClimb(0, 200, 0)).toMatchObject({ avalanche: false, golden: true, ledge: 1 });
  });
});
