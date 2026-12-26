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

  /** The rules the contract drew for a ranked week. No row until someone starts its first run. */
  weeks: defineTable({ week: v.number(), modifier: v.number(), objective: v.number() }).index("by_week", ["week"]),

  /** One row per saved ranked run. The board shows each player's best run that is not false. */
  ranked: defineTable({
    run: v.string(),
    week: v.number(),
    player: v.string(),
    seed: v.string(),
    points: v.number(),
    ticks: v.number(),
    objectiveMet: v.boolean(),
    score: v.number(),
    logHex: v.string(),
    verdict: v.optional(v.union(v.literal("true"), v.literal("false"))),
    /** The replay did not match. */
    bad: v.boolean(),
    /** On the board and not replayed yet. */
    unchecked: v.boolean(),
    /** When to take a bad run off the contract's own board, or 0 with nothing to do. */
    removeAtMs: v.number(),
    /** Failed removals so far, and how long the contract's replay takes. */
    removeFailures: v.number(),
    replayTicks: v.number(),
  })
    .index("by_run", ["run"])
    .index("by_player_score", ["week", "player", "bad", "score"])
    .index("by_unchecked", ["unchecked"])
    .index("by_remove", ["removeAtMs"]),

  /**
   * What the board shows, one small row per player and week, so reading 50
   * places does not read 50 input logs.
   */
  places: defineTable({
    week: v.number(),
    player: v.string(),
    ranked: v.id("ranked"),
    score: v.number(),
    points: v.number(),
    objectiveMet: v.boolean(),
    savedMs: v.number(),
    verdict: v.optional(v.literal("true")),
  })
    .index("by_player", ["week", "player"])
    .index("by_score", ["week", "score"]),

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
