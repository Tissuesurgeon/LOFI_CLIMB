import { describe, expect, it } from "vitest";
import { readLaunchParams } from "./params.js";
import { layoutFor } from "../screens/layout.js";

describe("launch params and layout", () => {
  it("keeps a short code and drops the rest", () => {
    expect(readLaunchParams("?ref=ada&ghost=nope!&crew=camp")).toEqual({ ref: "ada", crew: "camp" });
    expect(readLaunchParams(`?ghost=${"a".repeat(33)}`)).toEqual({});
  });

  it("fits a portrait stage at phone, tablet and desktop widths", () => {
    expect(layoutFor(360, 800).touchControls).toBe(true);
    expect(layoutFor(768, 1024).touchControls).toBe(true);
    expect(layoutFor(1280, 720).side).toBe(true);
    expect(layoutFor(1920, 1080).touchControls).toBe(false);
    expect(layoutFor(320, 568).scrollsSideways).toBe(false);
  });
});
