import { env, exports } from "cloudflare:workers";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { beforeAll, describe, expect, it } from "vitest";
import { readSession, signSession } from "../src/auth/session.js";
import { applySchema } from "./schema.js";

async function issue(address: string) {
  const response = await exports.default.fetch("https://game.test/api/auth/nonce", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ address }),
  });
  expect(response.status, await response.clone().text()).toBe(200);
  return response.json() as Promise<{ nonce: string; message: string }>;
}

describe("wallet sign-in", () => {
  beforeAll(applySchema);

  it("signs in a test key and rejects a bad, stale, reused, or altered signature", async () => {
    const key = new Ed25519Keypair();
    const address = key.getPublicKey().toSuiAddress();
    const issued = await issue(address);
    expect(issued.message).toContain("Network: sui:testnet");
    expect(issued.message).toContain(`Address: ${address}`);
    expect(issued.message).toContain(`Domain: ${env.APP_HOST}`);
    const { signature } = await key.signPersonalMessage(new TextEncoder().encode(issued.message));

    const wrong = await exports.default.fetch("https://game.test/api/auth/verify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        nonce: issued.nonce,
        signature: (await new Ed25519Keypair().signPersonalMessage(new TextEncoder().encode(issued.message))).signature,
      }),
    });
    expect(wrong.status).toBe(401);

    const altered = await exports.default.fetch("https://game.test/api/auth/verify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        nonce: issued.nonce,
        signature: (await key.signPersonalMessage(new TextEncoder().encode(`${issued.message}\n`))).signature,
      }),
    });
    expect(altered.status).toBe(401);

    const ok = await exports.default.fetch("https://game.test/api/auth/verify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nonce: issued.nonce, signature }),
    });
    expect(ok.status, await ok.clone().text()).toBe(200);
    const signedIn = (await ok.json()) as { session: string; address: string };
    expect(signedIn.address).toBe(address);
    expect(await readSession(signedIn.session, "test-session-secret")).toMatchObject({ address });

    const me = await exports.default.fetch("https://game.test/api/me", { headers: { Authorization: `Bearer ${signedIn.session}` } });
    expect(await me.json()).toMatchObject({ address });

    const reused = await exports.default.fetch("https://game.test/api/auth/verify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nonce: issued.nonce, signature }),
    });
    expect(reused.status).toBe(401);

    const expiredIssue = await issue(address);
    await env.DB.prepare("UPDATE auth_nonces SET expires_at = 1 WHERE nonce = ?").bind(expiredIssue.nonce).run();
    const expiredSig = await key.signPersonalMessage(new TextEncoder().encode(expiredIssue.message));
    const expired = await exports.default.fetch("https://game.test/api/auth/verify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nonce: expiredIssue.nonce, signature: expiredSig.signature }),
    });
    expect(expired.status).toBe(401);

    const other = new Ed25519Keypair();
    const foreignIssue = await issue(other.getPublicKey().toSuiAddress());
    const foreignSig = await key.signPersonalMessage(new TextEncoder().encode(foreignIssue.message));
    const foreign = await exports.default.fetch("https://game.test/api/auth/verify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nonce: foreignIssue.nonce, signature: foreignSig.signature }),
    });
    expect(foreign.status).toBe(401);
  });

  it("rejects a tampered or expired session and a bad display name", async () => {
    const key = new Ed25519Keypair();
    const address = key.getPublicKey().toSuiAddress();
    const issued = await issue(address);
    const { signature } = await key.signPersonalMessage(new TextEncoder().encode(issued.message));
    const ok = await exports.default.fetch("https://game.test/api/auth/verify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nonce: issued.nonce, signature }),
    });
    const session = ((await ok.json()) as { session: string }).session;
    const tampered = await exports.default.fetch("https://game.test/api/me", { headers: { Authorization: `Bearer ${session}x` } });
    expect(tampered.status).toBe(401);
    expect(await tampered.text()).not.toContain("signature");

    const expired = await signSession("test-session-secret", { address, exp: 1 });
    const stale = await exports.default.fetch("https://game.test/api/me", { headers: { Authorization: `Bearer ${expired}` } });
    expect(stale.status).toBe(401);

    const auth = { Authorization: `Bearer ${session}`, "content-type": "application/json" };
    const bad = await exports.default.fetch("https://game.test/api/profile/name", { method: "PUT", headers: auth, body: JSON.stringify({ name: "no" }) });
    expect(bad.status).toBe(400);
    const named = await exports.default.fetch("https://game.test/api/profile/name", { method: "PUT", headers: auth, body: JSON.stringify({ name: "Climber" }) });
    expect(named.status).toBe(200);

    const other = new Ed25519Keypair();
    const otherIssue = await issue(other.getPublicKey().toSuiAddress());
    const otherSig = await other.signPersonalMessage(new TextEncoder().encode(otherIssue.message));
    const otherOk = await exports.default.fetch("https://game.test/api/auth/verify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ nonce: otherIssue.nonce, signature: otherSig.signature }),
    });
    const otherSession = ((await otherOk.json()) as { session: string }).session;
    const duplicate = await exports.default.fetch("https://game.test/api/profile/name", {
      method: "PUT",
      headers: { Authorization: `Bearer ${otherSession}`, "content-type": "application/json" },
      body: JSON.stringify({ name: "Climber" }),
    });
    expect(duplicate.status).toBe(409);
  });
});
