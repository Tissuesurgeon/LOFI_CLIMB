import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

/**
 * A fast copy of the prize challenges on chain, plus display names. The chain
 * is the truth: nothing here can move a prize.
 */
export default defineSchema({
  challenges: defineTable({
    objectId: v.string(),
    creator: v.string(),
    title: v.string(),
    /** MIST as text: a u64 does not fit a number. */
    prizeMist: v.string(),
    split: v.array(v.number()),
    modifier: v.number(),
    params: v.array(v.number()),
    tries: v.number(),
    endMs: v.number(),
    checkUntilMs: v.number(),
    state: v.union(v.literal("open"), v.literal("paid"), v.literal("cancelled")),
    paid: v.optional(v.array(v.object({ player: v.string(), mist: v.string() }))),
    returnedMist: v.optional(v.string()),
    /** Set by hand to keep a rude title off the list. The challenge still pays out. */
    hidden: v.optional(v.boolean()),
    /** After a failed send, when the checker may try this challenge again. */
    retryAtMs: v.optional(v.number()),
    failures: v.optional(v.number()),
  })
    .index("by_object", ["objectId"])
    .index("by_state_end", ["state", "endMs"]),

  /** One row per player and challenge: tries used and their best saved claim. */
  players: defineTable({
    challenge: v.string(),
    player: v.string(),
    triesUsed: v.number(),
    /** A false score was removed on chain. */
    barred: v.boolean(),
    best: v.optional(
      v.object({
        points: v.number(),
        ticks: v.number(),
        seed: v.string(),
        savedMs: v.number(),
      }),
    ),
    /** `best.points`, or -1 with no claim or after being barred. */
    points: v.number(),
    verdict: v.optional(v.union(v.literal("true"), v.literal("false"))),
    /** Set while `best` still has to be replayed. */
    unchecked: v.boolean(),
  })
    .index("by_challenge_player", ["challenge", "player"])
    .index("by_challenge_points", ["challenge", "points"])
    .index("by_unchecked", ["unchecked"]),

  /**
   * The input log of each player's `best`, up to 8 KB of text. Kept out of
   * `players`, so reading many boards at once does not read every log.
   */
  logs: defineTable({ player: v.id("players"), logHex: v.string() }).index("by_player", ["player"]),

  /** Where event reading stopped, and which job is running. One row per name. */
  jobs: defineTable({
    name: v.string(),
    cursor: v.optional(v.string()),
    leaseUntilMs: v.number(),
    note: v.optional(v.string()),
  }).index("by_name", ["name"]),

  users: defineTable({ address: v.string(), name: v.string(), nameKey: v.string() })
    .index("by_address", ["address"])
    .index("by_name_key", ["nameKey"]),

  nonces: defineTable({ nonce: v.string(), address: v.string(), issuedMs: v.number(), expiresMs: v.number() })
    .index("by_nonce", ["nonce"])
    .index("by_expiry", ["expiresMs"]),

  /** Only the hash of a session token is stored. */
  sessions: defineTable({ tokenHash: v.string(), address: v.string(), expiresMs: v.number() })
    .index("by_token", ["tokenHash"])
    .index("by_expiry", ["expiresMs"]),
});
