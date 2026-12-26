import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

/**
 * A fast copy of the rounds on chain, plus display names. The chain is the
 * truth: nothing here can move money.
 */
export default defineSchema({
  rounds: defineTable({
    objectId: v.string(),
    kind: v.union(v.literal("daily"), v.literal("weekly")),
    /** The day or week number. */
    index: v.number(),
    /** MIST as text: a u64 does not fit a number. */
    feeMist: v.string(),
    modifier: v.number(),
    params: v.array(v.number()),
    /** Runs one entry buys. */
    runs: v.number(),
    joinUntilMs: v.number(),
    endMs: v.number(),
    checkUntilMs: v.number(),
    /** Everyone who paid. */
    players: v.number(),
    /** "refunding" until every fee is back, then "refunded". */
    state: v.union(v.literal("open"), v.literal("paid"), v.literal("refunding"), v.literal("refunded")),
    paid: v.optional(v.array(v.object({ player: v.string(), mist: v.string() }))),
    treasuryMist: v.optional(v.string()),
    /** After a failed send, when the checker may try this round again. */
    retryAtMs: v.optional(v.number()),
    failures: v.optional(v.number()),
  })
    .index("by_object", ["objectId"])
    .index("by_state_end", ["state", "endMs"])
    .index("by_kind_index", ["kind", "index"]),

  /** One row per player and round: runs used and their best saved claim. */
  entries: defineTable({
    round: v.string(),
    player: v.string(),
    runsUsed: v.number(),
    /** A false score was removed on chain. */
    barred: v.boolean(),
    refunded: v.boolean(),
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
    .index("by_round_player", ["round", "player"])
    .index("by_round_points", ["round", "points"])
    .index("by_round_refunded", ["round", "refunded"])
    .index("by_unchecked", ["unchecked"]),

  /**
   * The input log of each player's `best`, up to 8 KB of text. Kept out of
   * `entries`, so reading many boards at once does not read every log.
   */
  logs: defineTable({ entry: v.id("entries"), logHex: v.string() }).index("by_entry", ["entry"]),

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
