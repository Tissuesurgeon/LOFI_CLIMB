import { describe, expect, it } from "vitest";
import { nextScreen, showNearMiss } from "./loop.js";

describe("result loop", () => {
  it("walks the screens", () => {
    expect(nextScreen("loading", { type: "ready", first: true })).toBe("tutorial");
    expect(nextScreen("tutorial", { type: "skip" })).toBe("climb");
    expect(nextScreen("climb", { type: "finished", runsLeft: 2 })).toBe("result");
    expect(nextScreen("climb", { type: "finished", runsLeft: 0 })).toBe("out");
    expect(nextScreen("result", { type: "again" })).toBe("climb");
    expect(nextScreen("result", { type: "menu" })).toBe("meta");
    expect(nextScreen("meta", { type: "back" })).toBe("climb");
  });

  it("banners a near miss one ledge under the best", () => {
    expect(showNearMiss(7, 8)).toBe(true);
    expect(showNearMiss(6, 8)).toBe(false);
  });
});
