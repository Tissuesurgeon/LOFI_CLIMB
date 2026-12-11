import { describe, expect, it } from "vitest";
import { connectProblem, shortAddress } from "./connect.js";

describe("connectProblem", () => {
  it("names a blocked wallet window", () => {
    expect(connectProblem(new Error("Failed to open new window"))).toEqual({ kind: "blocked" });
  });

  it("names a wallet with no testnet account", () => {
    expect(connectProblem(new Error("No accounts were authorized."))).toEqual({ kind: "no-account" });
  });

  it("keeps any other message", () => {
    expect(connectProblem(new Error("User rejected the request"))).toEqual({
      kind: "message",
      message: "User rejected the request",
    });
    expect(connectProblem("nope")).toEqual({ kind: "message", message: "Could not connect" });
  });
});

describe("shortAddress", () => {
  it("keeps the start and end of an address", () => {
    expect(shortAddress("0x1234abcd5678ef90")).toBe("0x12…ef90");
    expect(shortAddress("short")).toBe("short");
  });
});
