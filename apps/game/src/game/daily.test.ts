import { describe, expect, it } from "vitest";
import { DAY_MS, weekFromSeed, weekOf, type RunResult } from "@lofi/sim";
import {
  climbBar,
  dailyNumber,
  dailySeed,
  dayOf,
  DAILY_EPOCH_DAY,
  MAX_SQUARES,
  parseDaily,
  recordDaily,
  shareGrid,
} from "./daily.js";
import { practiceWeek, type PracticeGhost } from "./practice.js";

function result(points: number, distanceM: number): RunResult {
  return {
    ticks: 100,
    points,
    distanceM,
    alive: false,
    counters: { spikes: 3, boulders: 2, owls: 4, crevasses: 1, nearMisses: 5, bestNearStreak: 3, snowflakes: 37, golden: 1 },
  };
}

const ghost = (points: number): PracticeGhost => ({ seed: "7", modifier: 0, logHex: "00", points, name: "You" });

describe("daily climb", () => {
  it("numbers days from 14 December 2026", () => {
    expect(dailyNumber(DAILY_EPOCH_DAY)).toBe(1);
    expect(dailyNumber(dayOf(Date.UTC(2026, 11, 18, 23, 59)))).toBe(5);
    expect(dayOf(Date.UTC(2026, 11, 19))).toBe(DAILY_EPOCH_DAY + 5);
  });

  it("gives everyone the same seed, a new one each day, under the week's challenge", () => {
    const day = DAILY_EPOCH_DAY + 4;
    expect(dailySeed(day)).toBe(dailySeed(day));
    expect(dailySeed(day)).not.toBe(dailySeed(day + 1));
    for (let d = day; d < day + 14; d += 1) {
      const seed = dailySeed(d);
      expect(seed).not.toBe(0n);
      expect(weekFromSeed(seed)).toEqual(practiceWeek(weekOf(d * DAY_MS)));
    }
  });

  it("counts tries and keeps the best run of the day", () => {
    const day = DAILY_EPOCH_DAY + 4;
    const first = recordDaily(null, day, result(900, 400), ghost(900));
    expect(first.improved).toBe(true);
    expect(first.record.tries).toBe(1);
    const worse = recordDaily(first.record, day, result(500, 200), ghost(500));
    expect(worse.improved).toBe(false);
    expect(worse.record).toMatchObject({ tries: 2, points: 900, distanceM: 400 });
    const better = recordDaily(worse.record, day, result(1200, 600), ghost(1200));
    expect(better.record).toMatchObject({ tries: 3, points: 1200 });
    expect(better.record.ghost?.points).toBe(1200);
    const tomorrow = recordDaily(better.record, day + 1, result(10, 5), ghost(10));
    expect(tomorrow.record).toMatchObject({ day: day + 1, tries: 1, points: 10 });
  });

  it("reads back a stored record only on the same day", () => {
    const day = DAILY_EPOCH_DAY + 4;
    const { record } = recordDaily(null, day, result(900, 400), ghost(900));
    const raw = JSON.stringify(record);
    expect(parseDaily(raw, day)).toEqual(record);
    expect(parseDaily(raw, day + 1)).toBeNull();
    expect(parseDaily("not json", day)).toBeNull();
    expect(parseDaily(JSON.stringify({ day, tries: 0, points: 1, distanceM: 1 }), day)).toBeNull();
  });

  it("draws the climb as sky-coloured squares ending in a crash", () => {
    expect(climbBar(0)).toBe("🟦💥");
    expect(climbBar(175)).toBe("🟦💥");
    expect(climbBar(1840)).toBe("🟦🟦🟦🟦🟧🟧🟧🟧🟪🟪🟪💥");
    const top = climbBar(10_000);
    expect(top.endsWith("🏔️")).toBe(true);
    expect([...top.replace("🏔️", "")].length).toBe(MAX_SQUARES);
  });

  it("writes a share grid that says how it went without the course", () => {
    const day = DAILY_EPOCH_DAY + 4;
    let { record } = recordDaily(null, day, result(2310, 1840), ghost(2310));
    record = recordDaily(record, day, result(100, 50), ghost(100)).record;
    expect(shareGrid(record)).toBe(
      [
        "Lofi's Climb · Daily #5",
        "2,310 pts · 1,840 m · 2 tries",
        "🟦🟦🟦🟦🟧🟧🟧🟧🟪🟪🟪💥",
        "❄️37 🦉4 ⛄6 ⚡5",
      ].join("\n"),
    );
  });
});
