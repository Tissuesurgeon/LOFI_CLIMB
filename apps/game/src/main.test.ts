import { describe, expect, it } from "vitest";
import en from "./i18n/en.json";

describe("game shell", () => {
  it("titles the game", () => {
    expect(en.title).toBe("Lofi's Climb");
  });
});
