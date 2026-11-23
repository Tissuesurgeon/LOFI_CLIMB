import { Transaction } from "@mysten/sui/transactions";
import { describe, expect, it } from "vitest";
import { linkAccount, linkStatus, slushBrowseUrl, supportsTestnet } from "./link.js";
import { minimumBalanceMist, needsTestnetSui } from "./state.js";
import { sendClimb } from "./tx.js";

describe("wallet link", () => {
  it("signs the exact server message and pauses when the account changes", async () => {
    let signed = "";
    const linked = await linkAccount({
      address: "0xabc",
      fetchNonce: async () => ({ nonce: "n1", message: "link this account" }),
      sign: async (message) => {
        signed = message;
        return "sig";
      },
      verify: async (body) => ({ session: "session", linkedAddress: body.nonce === "n1" ? "0xabc" : "" }),
    });
    expect(signed).toBe("link this account");
    expect(linked.session).toBe("session");
    expect(linkStatus("0xabc", "0xdef")).toBe("paused");
    expect(linkStatus("0xabc", "0xabc")).toBe("ready");
    expect(supportsTestnet(["sui:testnet"])).toBe(true);
    expect(supportsTestnet(["sui:devnet"])).toBe(false);
    expect(slushBrowseUrl("https://game.example", "Ab12")).toBe("https://my.slush.app/browse/https://game.example/l/Ab12");
  });

  it("keeps the run when the player rejects and asks for testnet SUI when gas is short", async () => {
    const tx = new Transaction();
    const rejected = await sendClimb(
      tx,
      async () => {
        throw new Error("User rejected the request");
      },
      { executeTransaction: async () => ({ digest: "nope" }) },
    );
    expect(rejected.kind).toBe("rejected");
    const poor = await sendClimb(
      tx,
      async () => ({ bytes: "bytes", signature: "sig" }),
      {
        executeTransaction: async () => {
          throw new Error("Insufficient gas");
        },
      },
    );
    expect(poor.kind).toBe("needs-testnet-sui");
    expect(needsTestnetSui(0n)).toBe(true);
    expect(minimumBalanceMist()).toBeGreaterThan(0n);
  });
});
