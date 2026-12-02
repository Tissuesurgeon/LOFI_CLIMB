# Lofi's Climb: build kit for Cursor

Everything you need to build **Lofi's Climb** with Cursor and ship it as a **browser game** on **Sui testnet**. It's for CLAY Hackathon III by Lofi the Yeti.

- Spec (source of truth): https://cursor.com/canvas/store-d4a8c5b3-9509-40f4-9395-430b1b567606/212b8e7d-852f-4cc6-a4f9-1d8ea7838661
- The game: free to play, push-your-luck across 15 icy ledges, Sui on-chain randomness, 3 runs a day (up to 6 with streak and mission bonuses), streaks, missions, weekly seasons, crew leaderboards and ghost challenges. No wagering.
- Platform: a responsive web app for phones and desktops, installable to the home screen (PWA). A link is the entry point.
- Wallets: players connect **their own Sui wallet** (Slush first, through dApp Kit; any Wallet Standard wallet works) and **pay their own testnet gas** for every step. There's no sponsorship. Players sign in with a wallet signature.
- Telegram was dropped on Dec 2, 2026: there's no Telegram, Mini App or bot in this kit.

## What's in the kit

| File | What it's for |
|---|---|
| `README.md` | This file: setup, order of work, repo layout |
| `.cursor/rules/lofi-climb.mdc` | A Cursor rule that's always on: stack, security rules, wording rules, game constants, conventions. Copy it into the repo first. |
| `cursor-prompts.md` | 25 numbered prompts in build order, plus a **Fix-it** template and a **Review** (security and gas) template |
| `browser-deployment-guide.md` | Testnet publish, backend and frontend hosting, domain, wallet testing on desktop and phone, go-live checklist, troubleshooting and the CLAY Hackathon III submission checklist |

The concept images (`ui-*.jpg`, `share-card.jpg`, `hero-key-art.jpg`, `badge-tiers.jpg`) are in `images/` in the full archive (or next to the kit files). Note: `ui-telegram-game.jpg` keeps its old file name, but it is the **mobile browser layout** concept of the climb screen.

## Prerequisites

Install or sign up for these before prompt 1:

| Tool / account | Why | Where |
|---|---|---|
| **Node.js LTS** | Game, server, scripts | nodejs.org (or `nvm install --lts`) |
| **pnpm** | Monorepo package manager | `corepack enable` then `corepack prepare pnpm@latest --activate` (or pnpm.io) |
| **Sui CLI** | Build, test and publish Move | docs.sui.io → "Install Sui" (⚠️ follow the current install command there, e.g. Homebrew `brew install sui` or `suiup`) |
| Sui testnet address with testnet SUI | Publish and admin calls | `sui client` (creates a key on first run), `sui client switch --env testnet`, then https://faucet.sui.io |
| **Slush wallet** (phone app + browser extension) | Testing as a player: connect, sign in, pay testnet gas | https://slush.app, switch the network to Testnet (⚠️ menu path unverified), then fund it at https://faucet.sui.io |
| A throwaway testnet key for scripts | Smoke and E2E scripts that play as a test player | `TEST_PLAYER_SECRET_KEY` in `.env.local` only, funded at https://faucet.sui.io |
| **Cloudflare account** (or Vercel) | Pages for the game, Workers + D1 + Cron for the server | `pnpm dlx wrangler login` |
| Git + GitHub | Public repo for judging | github.com |
| Cursor | Agent mode | cursor.com |

Optional: `cloudflared` for local HTTPS tunnels to test on a phone, and Playwright browsers (`pnpm exec playwright install`).

## How to use the kit

1. Create an empty repo: `mkdir lofi-climb && cd lofi-climb && git init`.
2. Copy `.cursor/rules/lofi-climb.mdc` into `lofi-climb/.cursor/rules/`. Cursor applies it to every prompt.
3. Open the folder in Cursor and use **Agent** mode.
4. Paste **one prompt at a time** from `cursor-prompts.md`, in order. Each one lists the files, acceptance criteria, commands, and a "Commit when green" message.
5. Don't move on until the commands pass. If something breaks, paste the **Fix-it** template with the error.
6. Run the **Review** template after prompts 6, 10, 16 and 25, and fix blocker and major findings first.
7. Do the wallet spike in prompt 15 on real phones before building the climb scene (it decides the mobile wallet path).
8. When prompt 23 is green, follow `browser-deployment-guide.md`, then run prompt 24 to deploy.
9. Watch for `// VERIFY:` comments: they mark API details Cursor wasn't sure about. Check each against the official docs before the final demo.

## Prompt order at a glance

| Phase | Prompts | Result |
|---|---|---|
| Foundation | 1 | Monorepo, wording lint |
| Contracts | 2–6 | Move package with randomness, full tests |
| Testnet | 7 | `deploy-testnet.sh` + `deployments/testnet.json` |
| SDK | 8 | `@lofi/sdk`: tx builders, safe batching, randomness PTB guard, reads, odds, gas estimate |
| Server | 9–13 | Workers/Hono/D1, wallet sign-in and sessions, run reports and indexer, leaderboards, share links and Open Graph, crews |
| Game | 14–21 | Responsive shell and device layer, wallet connect (dApp Kit + Slush) and testnet SUI onboarding, climb scene, results, meta screens, proof screen, sharing and crews, art |
| Ship | 22–25 | PWA + accessibility, E2E + CI, deploy, demo seed + docs + submission |

Rough timing against the 4-week plan in the spec: week 1 = 1–8, week 2 = 9–15, week 3 = 16–21, week 4 = 22–25 + video.

## Monorepo structure (what the prompts build)

```
lofi-climb/
├─ .cursor/rules/lofi-climb.mdc
├─ contracts/                 # Sui Move package lofi_climb (testnet)
│  ├─ Move.toml
│  ├─ sources/  config.move profile.move badge.move run.move missions.move leaderboard.move events.move
│  └─ tests/    profile_tests.move run_tests.move game_tests.move random_tests.move
├─ packages/
│  └─ sdk/                    # @lofi/sdk: tx builders, reads, events, odds, allowlist (browser + Workers)
├─ apps/
│  ├─ game/                   # Vite + React + Phaser 3 → Cloudflare Pages (PWA)
│  │  └─ src/ device/(types,browser).ts  game/  screens/  chain/  social/  i18n/en.json
│  └─ server/                 # Cloudflare Workers + Hono + D1 + Cron
│     ├─ migrations/0001_init.sql
│     └─ src/ auth/ routes/ index.ts
├─ scripts/                   # deploy-testnet.sh, extract-ids.ts, init-game.ts, sync-env.ts,
│                             # smoke-signin.ts, smoke-deployed.ts, seed-demo.ts, sim-odds.ts, check-wording.ts
├─ deployments/testnet.json   # public IDs after each publish
├─ tests/e2e/                 # Playwright
├─ docs/                      # judge docs, security, browser and wallet matrix, submission
└─ README.md
```

## Ground rules (short version of the Cursor rule)

- **Testnet only.** No mainnet config anywhere.
- **Randomness:** only in private `entry` functions; draw before branching; equal gas on every branch; nothing but TransferObjects/MergeCoins after a Random call in a PTB.
- **Sign-in:** a wallet signature over a server-issued single-use nonce; the server verifies it (incl. zkLogin accounts) and issues an HMAC session. The address comes from the session only.
- **Own wallet, own gas:** players sign and pay for every transaction in their wallet. No sponsorship, and no private keys anywhere in our code. The session secret lives only in Worker secrets.
- **Batch only where safe:** start + first climb, cash out + claims, and clean-up + restart share a transaction. Every climb is its own transaction.
- **Wording:** no gambling or finance words; always say "testnet SUI" and that it has no value. `pnpm lint:wording` enforces it.
- **Portable browser code:** game code uses the `Device` interface (vibration, share, storage, install), never browser quirks directly.
- **Web hardening:** CORS allow-list, rate limits, strict CSP, and no COOP `same-origin` header (it likely breaks the Slush web wallet popup).

## Things to check yourself

These are marked ⚠️ in the files because I couldn't confirm them in official docs:
- the exact Sui CLI install command, and whether `sui client publish` still needs `--gas-budget`
- whether the Slush web wallet popup works in phone browsers and in an installed PWA window (prompt 15 has a required spike, and the Open in Slush link is the mobile path)
- whether the nested URL in `my.slush.app/browse/<url>` must be URL-encoded, and what happens when the Slush app isn't installed
- the `slushWalletConfig` field names, and server-side verification of zkLogin signatures
- any auto-approve or trusted-app setting for testnet (none documented for Slush)
- the Slush menu paths for Testnet and its built-in faucet, and faucet amounts and limits
- the CSP directives the Slush web wallet needs, and whether COOP `same-origin` breaks it
- Cloudflare, Vercel and cloudflared flags
- Web Share, vibration and install-prompt behaviour on iOS Safari, and Web Push on iOS (stretch)
- Walrus Sites for testnet hosting (optional note only)
- the current CLAY Hackathon III submission fields and deadline
