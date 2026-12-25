/** Wallet sign-in, used only to pick the name shown on boards. Playing never needs it. */
import { env } from "./env";
import { makeSuiClient } from "@lofi/sdk";
import { verifyPersonalMessageSignature } from "@mysten/sui/verify";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { action, internalMutation, mutation, query, type QueryCtx } from "./_generated/server";
import { nodeUrl } from "./chain";
import { limits } from "./limits";

const ADDRESS = /^0x[0-9a-f]{64}$/;
const NAME = /^[A-Za-z0-9 _-]{3,16}$/;
const BLOCKED = new Set(["admin", "lofi", "null", "moderator"]);
const NONCE_MS = 10 * 60_000;
const SESSION_MS = 7 * 86_400_000;

function randomToken(bytes: number): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256(text: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

function messageFor(row: { address: string; nonce: string; issuedMs: number; expiresMs: number }): string {
  return [
    "Lofi's Climb wants you to sign in with your Sui account.",
    "",
    `Domain: ${env("APP_HOST") || "localhost"}`,
    `Address: ${row.address}`,
    "Network: sui:testnet",
    `Nonce: ${row.nonce}`,
    `Issued at: ${new Date(row.issuedMs).toISOString()}`,
    `Expires at: ${new Date(row.expiresMs).toISOString()}`,
  ].join("\n");
}

export const saveNonce = internalMutation({
  args: { nonce: v.string(), address: v.string(), issuedMs: v.number(), expiresMs: v.number() },
  handler: async (ctx, args) => {
    await ctx.db.insert("nonces", args);
  },
});

/** Hands a nonce out once: reading it deletes it. */
export const useNonce = internalMutation({
  args: { nonce: v.string() },
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query("nonces")
      .withIndex("by_nonce", (q) => q.eq("nonce", args.nonce))
      .unique();
    if (!row) return null;
    await ctx.db.delete(row._id);
    if (row.expiresMs <= Date.now()) return null;
    return { nonce: row.nonce, address: row.address, issuedMs: row.issuedMs, expiresMs: row.expiresMs };
  },
});

export const saveSession = internalMutation({
  args: { tokenHash: v.string(), address: v.string(), expiresMs: v.number() },
  handler: async (ctx, args) => {
    await ctx.db.insert("sessions", args);
  },
});

/** The message for the wallet to sign. */
export const begin = action({
  args: { address: v.string() },
  handler: async (ctx, args): Promise<{ nonce: string; message: string }> => {
    if (!ADDRESS.test(args.address)) throw new Error("bad address");
    await limits.limit(ctx, "nonceAddress", { key: args.address, throws: true });
    await limits.limit(ctx, "signInAll", { throws: true });
    const issuedMs = Date.now();
    const row = { nonce: randomToken(16), address: args.address, issuedMs, expiresMs: issuedMs + NONCE_MS };
    await ctx.runMutation(internal.auth.saveNonce, row);
    return { nonce: row.nonce, message: messageFor(row) };
  },
});

/**
 * Ordinary keys are checked here. A Slush social login (zkLogin) cannot be, so
 * it goes to the Sui node.
 * VERIFY: the zkLogin path has not been tried with a real Slush account.
 */
async function checkSignature(message: Uint8Array, signature: string, address: string): Promise<void> {
  try {
    await verifyPersonalMessageSignature(message, signature, { offline: true, address });
  } catch (error) {
    if (!(error instanceof Error && error.message.includes("zkLogin"))) throw error;
    await verifyPersonalMessageSignature(message, signature, { client: makeSuiClient(nodeUrl()), address });
  }
}

/** Trades a signed message for a session token, or null if the signature is not good. */
export const finish = action({
  args: { nonce: v.string(), signature: v.string() },
  handler: async (ctx, args): Promise<{ token: string } | null> => {
    await limits.limit(ctx, "signInAll", { throws: true });
    const row = await ctx.runMutation(internal.auth.useNonce, { nonce: args.nonce });
    if (!row) return null;
    const bytes = new TextEncoder().encode(messageFor(row));
    try {
      await checkSignature(bytes, args.signature, row.address);
    } catch {
      return null;
    }
    const token = randomToken(32);
    await ctx.runMutation(internal.auth.saveSession, {
      tokenHash: await sha256(token),
      address: row.address,
      expiresMs: Date.now() + SESSION_MS,
    });
    return { token };
  },
});

async function addressOf(ctx: QueryCtx, token: string): Promise<string | null> {
  const tokenHash = await sha256(token);
  const row = await ctx.db
    .query("sessions")
    .withIndex("by_token", (q) => q.eq("tokenHash", tokenHash))
    .unique();
  return row && row.expiresMs > Date.now() ? row.address : null;
}

export const nameFor = query({
  args: { address: v.string() },
  handler: async (ctx, args) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_address", (q) => q.eq("address", args.address))
      .unique();
    return user?.name ?? null;
  },
});

export const setName = mutation({
  args: { token: v.string(), name: v.string() },
  handler: async (ctx, args): Promise<"ok" | "signed-out" | "bad" | "taken" | "slow-down"> => {
    const address = await addressOf(ctx, args.token);
    if (!address) return "signed-out";
    const name = args.name.trim().replace(/\s+/g, " ");
    const nameKey = name.toLowerCase();
    if (!NAME.test(name) || BLOCKED.has(nameKey)) return "bad";
    if (!(await limits.limit(ctx, "name", { key: address })).ok) return "slow-down";
    const holder = await ctx.db
      .query("users")
      .withIndex("by_name_key", (q) => q.eq("nameKey", nameKey))
      .unique();
    if (holder && holder.address !== address) return "taken";
    const mine = await ctx.db
      .query("users")
      .withIndex("by_address", (q) => q.eq("address", address))
      .unique();
    if (mine) await ctx.db.patch(mine._id, { name, nameKey });
    else await ctx.db.insert("users", { address, name, nameKey });
    return "ok";
  },
});

/** Drops expired codes and sessions. */
export const tidy = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    for (const table of ["nonces", "sessions"] as const) {
      const old = await ctx.db
        .query(table)
        .withIndex("by_expiry", (q) => q.lt("expiresMs", now))
        .take(500);
      for (const row of old) await ctx.db.delete(row._id);
    }
  },
});
