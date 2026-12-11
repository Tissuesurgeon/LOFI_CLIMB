import { describe, expect, it } from "vitest";
import { atmosphereAt, BLEND_M, PHASE_M } from "./atmosphere.js";

describe("atmosphereAt", () => {
  it("starts in clear daylight", () => {
    expect(atmosphereAt(0)).toMatchObject({ name: "day", alpha: 0 });
    expect(atmosphereAt(PHASE_M - BLEND_M)).toMatchObject({ name: "day", alpha: 0 });
  });

  it("walks day, dusk, night, blizzard and loops every 700 m", () => {
    expect(atmosphereAt(PHASE_M + 10).name).toBe("dusk");
    expect(atmosphereAt(2 * PHASE_M + 10).name).toBe("night");
    expect(atmosphereAt(3 * PHASE_M + 10).name).toBe("blizzard");
    expect(atmosphereAt(4 * PHASE_M + 10)).toMatchObject({ name: "day", alpha: 0 });
  });

  it("blends smoothly into the next phase", () => {
    const a = atmosphereAt(2 * PHASE_M - BLEND_M / 2);
    const dusk = atmosphereAt(PHASE_M + 10).alpha;
    const night = atmosphereAt(2 * PHASE_M + 10).alpha;
    expect(a.alpha).toBeGreaterThan(dusk);
    expect(a.alpha).toBeLessThan(night);
  });

  it("keeps the dusk colour while fading in from day", () => {
    expect(atmosphereAt(PHASE_M - BLEND_M / 2).color).toBe(atmosphereAt(PHASE_M + 10).color);
  });
});
