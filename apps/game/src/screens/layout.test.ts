import { describe, expect, it } from "vitest";
import { layoutFor } from "./layout.js";

describe("layout", () => {
  it("uses a wide stage on desktop widths", () => {
    expect(layoutFor(1280, 720).side).toBe(true);
    expect(layoutFor(1920, 1080).touchControls).toBe(false);
  });

  it("shows touch controls on a portrait phone", () => {
    expect(layoutFor(390, 844).touchControls).toBe(true);
    expect(layoutFor(360, 800).touchControls).toBe(true);
    expect(layoutFor(768, 1024).touchControls).toBe(true);
  });
});
