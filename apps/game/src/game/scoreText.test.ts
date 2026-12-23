import { describe, expect, it } from "vitest";
import { agoText, challengeRest, leftText, runRibbon } from "./scoreText.js";

const MIN = 60_000;
const H = 60 * MIN;

describe("times", () => {
  it("says how long ago a run was", () => {
    const now = 1e12;
    expect([0, 59_000, MIN, 59 * MIN, 2.9 * H, 25 * H].map((gap) => agoText(now - gap, now))).toEqual([
      "just now", "just now", "1 min ago", "59 min ago", "2 h ago", "1 d ago",
    ]);
    // a clock set back never shows a negative time
    expect(agoText(now + H, now)).toBe("just now");
  });

  it("counts down in the two largest units", () => {
    expect([76 * H, 24 * H, 4 * H + 12 * MIN, 12 * MIN, 10].map(leftText)).toEqual([
      "3 d 4 h", "1 d 0 h", "4 h 12 min", "12 min", "1 min",
    ]);
  });
});

describe("run ribbon", () => {
  const run = { points: 1000, distanceM: 100, best: 1000, newBest: true, daily: { best: 1000, improved: true } };

  it("puts beating a friend before a new best, and that before the daily best", () => {
    expect(runRibbon({ ...run, rivalPoints: 400 })).toEqual({ tone: "green", text: "You beat their ghost by 600 pts!" });
    expect(runRibbon({ ...run, rivalPoints: 2000 })?.text).toBe("New best!");
    expect(runRibbon({ ...run, best: 5000, newBest: false })?.text).toBe("New daily best!");
  });

  it("says how far short of a friend, or shows the closest call", () => {
    const plain = { points: 950, distanceM: 100, best: 1000, newBest: false };
    expect(runRibbon({ ...plain, rivalPoints: 2000 })?.text).toBe("1,050 pts short of their ghost");
    expect(runRibbon(plain)).toEqual({ tone: "ice", text: "So close! 50 pts short of your best", close: "best" });
    expect(runRibbon({ ...plain, points: 10 })).toBeNull();
  });
});

it("drops the target number from the challenge label", () => {
  expect(challengeRest("5 owls dodged", 5)).toBe("owls dodged");
  expect(challengeRest("Climb far", 5)).toBe("Climb far");
});
