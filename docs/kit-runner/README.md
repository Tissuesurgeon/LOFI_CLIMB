# Lofi's Climb: build kit for Cursor

![Canonical gameplay screen](images/climb-gameplay-mockup.jpg)

**This mockup is the canonical visual spec.** Build the game to look exactly like it: Lofi in a red scarf climbing a steep snowy ice trail that slopes up to the right, pale blue snowy mountains and falling snow, ALTITUDE in metres beside POINTS and BEST, an ice-spike cluster, a snowy owl, the Weekly Challenge panel (title, progress bar, "3/5 owls dodged") with the rank chip under it, POINTS and BEST top right, the Weekly Leaderboard button, floating "+50 near miss" text, the hint "Space to jump, Down to duck" and the Connect Slush pill. Two fixes: the floating text is spelled "near miss", and the browser tab title is "Lofi's Climb". Exact positions, colours and fonts are in `.cursor/rules/lofi-jump.mdc`.

- Spec (source of truth): https://cursor.com/canvas/store-d4a8c5b3-9509-40f4-9395-430b1b567606/212b8e7d-852f-4cc6-a4f9-1d8ea7838661
- The game: a Chrome-dino-style endless runner starring Lofi the Yeti for CLAY Hackathon III. One button (hold = higher jump, Down = duck), points for distance, clears, near misses and snowflakes. A **weekly challenge** course with a modifier and a bonus objective, and a **weekly leaderboard** that resets Monday 00:00 UTC. Free, no wagering.
- Trustless: runs play locally (even offline) from a seed drawn with Sui on-chain randomness, and a Move module replays the input log to verify the points. About two wallet approvals per ranked run (start and save), one with Run again.
- Wallet: players connect their own wallet (Slush first) and pay their own testnet gas. Practice needs no wallet.

## What's in the kit

| File | What it's for |
|---|---|
| `README.md` | This file |
| `.cursor/rules/lofi-jump.mdc` | Always-on rule: stack, sim and replay rules, points, weekly rules, chain rules and the exact visual spec |
| `cursor-prompts.md` | 25 build-order prompts plus Fix-it and Review templates |
| `browser-deployment-guide.md` | Testnet publish, hosting, wallet testing, go-live and the CLAY Hackathon III submission checklist |
| `migrate-existing-project.md` | Game-only prompt: replace the ledge scene in the existing repo with Lofi's Climb. Leaves the contract, server and SDK untouched. |
| `images/` | `climb-gameplay-mockup.jpg` (canonical), key art, mobile layout, run-over screen, weekly leaderboard, share card |

The concept images other than the canonical mockup are AI-generated in the same style. The Lofi character belongs to the Lofi team; ask before using official art.

## Prerequisites

| Tool / account | Why | Where |
|---|---|---|
| Node.js LTS + pnpm | Monorepo | nodejs.org, `corepack enable` |
| Sui CLI | Build, test, publish Move, measure gas | docs.sui.io → Install Sui (⚠️ check the current command) |
| Testnet address with testnet SUI | Publish | `sui client switch --env testnet`, https://faucet.sui.io |
| Slush (phone app + extension) | Play as a player | https://slush.app, switch to Testnet (⚠️ menu path unverified) |
| Throwaway testnet key | E2E and demo scripts | `.env.local` only |
| Cloudflare account (or Vercel) | Pages, Workers, D1, Cron | `pnpm dlx wrangler login` |
| GitHub, Cursor | Repo and Agent mode | github.com, cursor.com |

## How to use the kit

New project: create an empty repo, copy `.cursor/rules/lofi-jump.mdc` into `.cursor/rules/` and `images/` into `docs/art/`, then paste the prompts in `cursor-prompts.md` one at a time in Agent mode. Run the Review template after prompts 6, 9, 15 and 25.

Existing project (`lofi's_climb` on the ThinkPad): follow `migrate-existing-project.md` instead. That prompt changes only the game in `apps/game`. Do not run `cursor-prompts.md` on that repo; those prompts are for a new project and include contract work you should not do there.

Prompt 6 is a gate: it measures the on-chain replay gas and picks the verification option before any UI work.

## Prompt order at a glance

| Phase | Prompts | Result |
|---|---|---|
| Foundation | 1 | Monorepo, wording lint, art references |
| Sim | 2–4 | Deterministic integer sim, points, input log, golden vectors |
| Contracts | 5–7 | Weekly board, profile, replay verifier with measured gas, ranked start and submit |
| Testnet + SDK | 8–9 | Deploy script, tx builders |
| Server | 10–12 | Sign-in, indexer, weekly/crew/season boards, ghosts, share, crews |
| Game | 13–23 | Shell, scene and HUD matching the mockup, practice and offline PWA, wallet, ranked flow, meta screens, board, ghosts and share, art, mobile |
| Ship | 24–25 | E2E and fuzzing, deploy, docs, submission |

## Things to check yourself (⚠️ unverified)

- On-chain replay gas per run. The documented hard limit is 5,000,000 computation units per transaction; the actual cost must be measured (prompt 6).
- The maximum pure argument size for the input log and the event size limit
- Move shift semantics for xorshift64 (test it)
- Whether Clock 0x6 granularity makes the real-time check meaningful
- Slush web wallet popup on phone browsers and in an installed PWA window; whether the nested URL in `my.slush.app/browse/<url>` must be encoded
- `slushWalletConfig` field names and zkLogin signature verification on the server
- Slush Testnet and faucet menu paths, faucet limits; no auto-approve is documented
- Sui CLI install command and `--gas-budget`; Cloudflare, Vercel and X intent URL details
- Physics, speed, points and badge thresholds are design values to tune in playtests
