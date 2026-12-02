import { describe, expect, it } from "vitest";
import { readLaunchParams } from "./params.js";
import { layoutFor } from "../screens/layout.js";

describe("launch params and layout", () => {
  it("keeps a short code and drops the rest", () => {
    expect(readLaunchParams("?ref=ada&ghost=nope!&crew=camp")).toEqual({ ref: "ada", crew: "camp" });
    expect(readLaunchParams(`?ghost=${"a".repeat(33)}`)).toEqual({});
  });

  it("fits a portrait stage at phone, tablet and desktop widths", () => {
    expect(layoutFor(360)).toEqual({ stage: 360, side: false, scrollsSideways: false });
    expect(layoutFor(768)).toEqual({ stage: 480, side: false, scrollsSideways: false });
    expect(layoutFor(1280)).toEqual({ stage: 480, side: true, scrollsSideways: false });
    expect(layoutFor(320).scrollsSideways).toBe(false);
  });
});
