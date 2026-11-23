import { env, exports } from "cloudflare:workers";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { beforeAll, describe, expect, it } from "vitest";
import { readSession, signSession } from "../src/auth/session.js";
import { applySchema } from "./schema.js";
import { signedInitData, telegramHeaders } from "./telegramFixture.js";

async function nonceFor(userId: number, address: string) {
  const initData = await signedInitData(Math.floor(Date.now() / 1000), userId);
  const response = await exports.default.fetch("https://game.test/api/link/nonce", {
    method: "POST",
    headers: { ...telegramHeaders(initData), "content-type": "application/json" },
    body: JSON.stringify({ address }),
  });
  expect(response.status, await response.clone().text()).toBe(200);
  return response.json<{ nonce: string; message: string }>();
}

async function verify(userId: number, body: unknown, initData?: string) {
  const header = initData ?? (await signedInitData(Math.floor(Date.now() / 1000), userId));
  return exports.default.fetch("https://game.test/api/link/verify", {
    method: "POST",
    headers: { ...telegramHeaders(header), "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("wallet link", () => {
  beforeAll(applySchema);

  it("links a signed test key and rejects a bad, stale, reused, foreign, or altered signature", async () => {
    const key = new Ed25519Keypair();
    const address = key.getPublicKey().toSuiAddress();
    const issued = await nonceFor(42, address);
    expect(issued.message).toContain("Network: sui:testnet");
    expect(issued.message).toContain(`Address: ${address}`);
    const { signature } = await key.signPersonalMessage(new TextEncoder().encode(issued.message));

    const wrong = await verify(42, { nonce: issued.nonce, signature: (await new Ed25519Keypair().signPersonalMessage(new TextEncoder().encode(issued.message))).signature });
    expect(wrong.status).toBe(401);

    const altered = await verify(42, {
      nonce: issued.nonce,
      signature: (await key.signPersonalMessage(new TextEncoder().encode(`${issued.message}\n`))).signature,
    });
    expect(altered.status).toBe(401);

    const ok = await verify(42, { nonce: issued.nonce, signature });
    expect(ok.status, await ok.clone().text()).toBe(200);
    const linked = await ok.json<{ linkedAddress: string; session: string }>();
    expect(linked.linkedAddress).toBe(address);
    expect(await readSession(linked.session, "test-session-secret")).toMatchObject({ tgId: "42", address });

    const me = await exports.default.fetch("https://game.test/api/me", {
      headers: { Authorization: `Bearer ${linked.session}` },
    });
    await expect(me.json()).resolves.toMatchObject({ tgId: "42", linkedAddress: address });

    const reused = await verify(42, { nonce: issued.nonce, signature });
    expect(reused.status).toBe(401);

    const expiredIssue = await nonceFor(42, address);
    await env.DB.prepare("UPDATE link_nonces SET expires_at = 1 WHERE nonce = ?").bind(expiredIssue.nonce).run();
    const expiredSig = await key.signPersonalMessage(new TextEncoder().encode(expiredIssue.message));
    const expired = await verify(42, { nonce: expiredIssue.nonce, signature: expiredSig.signature });
    expect(expired.status).toBe(401);

    const foreignIssue = await nonceFor(42, address);
    const foreignSig = await key.signPersonalMessage(new TextEncoder().encode(foreignIssue.message));
    const foreign = await verify(7, { nonce: foreignIssue.nonce, signature: foreignSig.signature });
    expect(foreign.status).toBe(401);
  });

  it("refuses an address change or an address another player already linked", async () => {
    const first = new Ed25519Keypair();
    const second = new Ed25519Keypair();
    const firstAddress = first.getPublicKey().toSuiAddress();
    const secondAddress = second.getPublicKey().toSuiAddress();
    const issued = await nonceFor(42, secondAddress);
    const signature = (await first.signPersonalMessage(new TextEncoder().encode(issued.message))).signature;
    expect((await verify(42, { nonce: issued.nonce, signature })).status).toBe(401);

    const next = await nonceFor(42, secondAddress);
    const nextSig = (await second.signPersonalMessage(new TextEncoder().encode(next.message))).signature;
    const blocked = await verify(42, { nonce: next.nonce, signature: nextSig });
    expect(blocked.status).toBe(409);
    await expect(blocked.json()).resolves.toEqual({ reason: "address_change" });

    const replaced = await verify(42, { nonce: next.nonce, signature: nextSig, confirmReplace: true });
    expect(replaced.status, await replaced.clone().text()).toBe(200);

    const takenIssue = await nonceFor(8, secondAddress);
    const takenSig = (await second.signPersonalMessage(new TextEncoder().encode(takenIssue.message))).signature;
    const taken = await verify(8, { nonce: takenIssue.nonce, signature: takenSig });
    expect(taken.status).toBe(409);
    await expect(taken.json()).resolves.toEqual({ reason: "address_taken" });
  });

  it("rejects an expired or tampered session and a single-use link code", async () => {
    const expired = await signSession("test-session-secret", { tgId: "42", address: null, exp: 1 });
    expect((await exports.default.fetch("https://game.test/api/me", { headers: { Authorization: `Bearer ${expired}` } })).status).toBe(401);
    const flipped = `${expired.slice(0, -1)}${expired.endsWith("a") ? "b" : "a"}`;
    expect((await exports.default.fetch("https://game.test/api/me", { headers: { Authorization: `Bearer ${flipped}` } })).status).toBe(401);

    const initData = await signedInitData(Math.floor(Date.now() / 1000), 42);
    const created = await exports.default.fetch("https://game.test/api/link/code", {
      method: "POST",
      headers: telegramHeaders(initData),
    });
    expect(created.status).toBe(200);
    const { code } = await created.json<{ code: string }>();
    const claim = await exports.default.fetch("https://game.test/api/link/code/claim", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code }),
    });
    const pending = await claim.json<{ session: string; address: null }>();
    expect(pending.address).toBeNull();
    const me = await exports.default.fetch("https://game.test/api/me", { headers: { Authorization: `Bearer ${pending.session}` } });
    expect(me.status).toBe(401);
    const again = await exports.default.fetch("https://game.test/api/link/code/claim", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code }),
    });
    expect(again.status).toBe(401);

    const fresh = await exports.default.fetch("https://game.test/api/link/code", {
      method: "POST",
      headers: telegramHeaders(await signedInitData(Math.floor(Date.now() / 1000), 42)),
    });
    const staleCode = (await fresh.json<{ code: string }>()).code;
    await env.DB.prepare("UPDATE link_codes SET expires_at = 1 WHERE code = ?").bind(staleCode).run();
    const staleClaim = await exports.default.fetch("https://game.test/api/link/code/claim", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: staleCode }),
    });
    expect(staleClaim.status).toBe(401);
  });
});
