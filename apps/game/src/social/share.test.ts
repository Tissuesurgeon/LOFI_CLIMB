import { describe, expect, it } from "vitest";
import { shareClimb, xIntent } from "./share.js";

describe("share", () => {
  it("copies the preview link when the device cannot share", async () => {
    let url = "";
    const result = await shareClimb({
      ledge: 9,
      post: async () => ({ url: "https://game.example/s/ghost/abcd1234" }),
      share: async (payload) => {
        url = payload.url;
        return "copied";
      },
    });
    expect(result).toBe("copied");
    expect(url).toContain("/s/ghost/");
    expect(xIntent("Beat my ghost", url)).toContain("twitter.com/intent/tweet");
  });
});
