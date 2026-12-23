import { describe, expect, it } from "vitest";
import { closeCalls, closestCall } from "./closeCall.js";

const base = { points: 1000, distanceM: 300, best: 0, newBest: false };

describe("how close you came", () => {
  it("says how far short of your best", () => {
    expect(closestCall({ ...base, best: 1100 })?.text).toBe("100 pts short of your best");
    expect(closestCall({ ...base, best: 1040 })?.text).toBe("So close! 40 pts short of your best");
    expect(closestCall({ ...base, best: 1000 })?.text).toBe("So close! Level with your best");
  });

  it("says nothing about your best on a new best or a first run", () => {
    expect(closeCalls({ ...base, best: 900, newBest: true }).some((c) => c.kind === "best")).toBe(false);
    expect(closeCalls({ ...base, best: 0 }).some((c) => c.kind === "best")).toBe(false);
  });

  it("names what is left of the weekly challenge", () => {
    const call = closestCall({ ...base, objective: { stat: "owls", progress: 4, target: 5 } });
    expect(call).toEqual({ kind: "challenge", ratio: 0.2, text: "1 owl from this week's challenge" });
    expect(closestCall({ ...base, objective: { stat: "bestNearStreak", progress: 2, target: 3 } })?.text).toBe(
      "1 more near miss in a row from this week's challenge",
    );
    expect(closestCall({ ...base, objective: { stat: "snowflakes", progress: 10, target: 40 } })).toBeNull();
    expect(closestCall({ ...base, objective: { stat: "distanceM", progress: 1440, target: 1500 } })?.text).toBe(
      "So close! 60 m from this week's challenge",
    );
    expect(closeCalls({ ...base, objective: { stat: "owls", progress: 5, target: 5 } }).some((c) => c.kind === "challenge")).toBe(
      false,
    );
  });

  it("counts down to the next sky", () => {
    expect(closestCall({ ...base, distanceM: 650 })?.text).toBe("So close! 50 m short of dusk");
    expect(closestCall({ ...base, distanceM: 1300 })?.text).toBe("100 m short of nightfall");
    expect(closestCall({ ...base, distanceM: 2000 })?.text).toBe("100 m short of the blizzard");
    expect(closestCall({ ...base, distanceM: 2700 })?.text).toBe("100 m short of sunrise");
  });

  it("uses today's best only when this try did not set it", () => {
    expect(closestCall({ ...base, daily: { best: 1150, improved: false } })?.text).toBe("150 pts short of today's best");
    expect(closeCalls({ ...base, daily: { best: 1000, improved: true } }).some((c) => c.kind === "daily")).toBe(false);
  });

  it("picks the nearest goal as a share of itself", () => {
    // 200 pts of 1200 (0.17) beats 1 of 5 owls (0.2) and 400 m of 700 (0.57).
    const call = closestCall({
      ...base,
      best: 1200,
      objective: { stat: "owls", progress: 4, target: 5 },
    });
    expect(call?.kind).toBe("best");
    // 20 m of 700 (0.03) beats both.
    expect(closestCall({ ...base, distanceM: 680, best: 1200 })?.kind).toBe("sky");
  });

  it("stays quiet when nothing was close", () => {
    expect(closestCall({ ...base, points: 20, distanceM: 20, best: 3000 })).toBeNull();
  });
});
