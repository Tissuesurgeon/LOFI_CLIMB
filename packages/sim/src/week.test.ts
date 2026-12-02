import { describe, expect, it } from "vitest";
import { msUntilNextWeek, seasonOf, weekFromSeed, weekOf, weekStartMs } from "./week.js";

describe("weeks", () => {
  it("start on Monday 00:00 UTC", () => {
    const mondays = [Date.UTC(1970, 0, 5), Date.UTC(2026, 10, 30), Date.UTC(2026, 11, 7), Date.UTC(2027, 0, 4)];
    for (const monday of mondays) {
      expect(new Date(monday).getUTCDay()).toBe(1);
      expect(weekOf(monday)).toBe(weekOf(monday - 1) + 1);
      expect(weekOf(monday + 7 * 86_400_000 - 1)).toBe(weekOf(monday));
      expect(weekStartMs(weekOf(monday))).toBe(monday);
    }
    expect(weekOf(0)).toBe(0);
    expect(weekOf(Date.UTC(1970, 0, 5))).toBe(1);
  });

  it("counts down to the next Monday", () => {
    const sunday = Date.UTC(2026, 11, 6, 23, 0);
    expect(msUntilNextWeek(sunday)).toBe(3_600_000);
  });

  it("groups four weeks into a season", () => {
    expect([seasonOf(0), seasonOf(3), seasonOf(4), seasonOf(7), seasonOf(8)]).toEqual([0, 0, 1, 1, 2]);
  });
});

describe("weekFromSeed", () => {
  it("is seed mod 6 and (seed >> 16) mod 6", () => {
    expect(weekFromSeed(0n)).toEqual({ modifier: 0, objective: 0 });
    expect(weekFromSeed(7n)).toEqual({ modifier: 1, objective: 0 });
    expect(weekFromSeed((5n << 16n) + 3n)).toEqual({ modifier: 5, objective: 5 });
    expect(weekFromSeed((1n << 64n) - 1n)).toEqual({
      modifier: Number(((1n << 64n) - 1n) % 6n),
      objective: Number((((1n << 64n) - 1n) >> 16n) % 6n),
    });
  });

  it("always lands in range", () => {
    for (let i = 0n; i < 2_000n; i += 1n) {
      const { modifier, objective } = weekFromSeed(i * 0x1_0001_0003n);
      expect(modifier).toBeGreaterThanOrEqual(0);
      expect(modifier).toBeLessThan(6);
      expect(objective).toBeGreaterThanOrEqual(0);
      expect(objective).toBeLessThan(6);
    }
  });
});
