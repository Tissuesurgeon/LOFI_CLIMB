import { describe, expect, it } from "vitest";
import { HITSTOP_MAX_MS, hitstopMs } from "./hitstop.js";

describe("hit-stop", () => {
  it("holds longer as the combo grows, within a cap", () => {
    expect(hitstopMs(1)).toBe(60);
    expect(hitstopMs(2)).toBeGreaterThan(hitstopMs(1));
    expect(hitstopMs(4)).toBe(105);
    expect(hitstopMs(99)).toBe(HITSTOP_MAX_MS);
    expect(hitstopMs(0)).toBe(60);
  });
});
