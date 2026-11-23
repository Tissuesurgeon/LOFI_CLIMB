import { describe, expect, it } from "vitest";
import { parseStartParam } from "./startParam.js";

describe("start params", () => {
  it("accepts a short code and rejects the rest", () => {
    expect(parseStartParam("ref_ada")).toEqual({ kind: "ref", code: "ada" });
    expect(parseStartParam("ghost_ada")).toEqual({ kind: "ghost", code: "ada" });
    expect(parseStartParam("grp_camp")).toEqual({ kind: "grp", code: "camp" });
    expect(parseStartParam("ref_")).toBeNull();
    expect(parseStartParam("nope_ada")).toBeNull();
    expect(parseStartParam(`ref_${"a".repeat(33)}`)).toBeNull();
    expect(parseStartParam(undefined)).toBeNull();
  });
});
