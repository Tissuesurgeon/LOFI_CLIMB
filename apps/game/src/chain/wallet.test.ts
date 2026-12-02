import { Transaction } from "@mysten/sui/transactions";
import { describe, expect, it } from "vitest";
import { describe, expect, it } from "vitest";
import { loadSession, saveSession, signIn, linkStatus, slushBrowseUrl, supportsTestnet, walletPath } from "./signin.js";
import { minimumBalanceMist, needsTestnetSui } from "./state.js";
import { sendClimb } from "./tx.js";

describe("wallet link", () => {
  it("signs the exact server message and pauses when the account changes", async () => {
    let signed = "";
    const linked = await signIn({
      address: "0xabc",
      fetchNonce: async () => ({ nonce: "n1", message: "link this account" }),
      sign: async (message) => {
        signed = message;
        return "sig";
      },
      verify: async (body) => ({ session: "session", address: body.nonce === "n1" ? "0xabc" : "" }),
    });
    expect(signed).toBe("link this account");
    expect(linked.session).toBe("session");
    expect(linkStatus("0xabc", "0xdef")).toBe("paused");
    expect(linkStatus("0xabc", "0xabc")).toBe("ready");
    expect(supportsTestnet(["sui:testnet"])).toBe(true);
    expect(supportsTestnet(["sui:devnet"])).toBe(false);
    expect(slushBrowseUrl("https://game.example", "ghost=Ab12")).toBe("https://my.slush.app/browse/https://game.example/?ghost=Ab12");
    expect(walletPath({ wallets: 0, standalone: false })).toBe("open-in-slush");
    expect(walletPath({ wallets: 1, standalone: true })).toBe("open-in-slush");
    expect(walletPath({ wallets: 1, standalone: false })).toBe("connect");
    const box = { value: "", setItem(_key: string, value: string) { this.value = value; }, getItem() { return this.value; } } as unknown as Storage;
    saveSession(box, "session");
    expect(loadSession(box)).toBe("session");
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
