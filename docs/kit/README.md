# Lofi's Climb: build kit for Cursor

Everything you need to build **Lofi's Climb** with Cursor and ship it as a **Telegram Mini App** on **Sui testnet**. It's for CLAY Hackathon III by Lofi the Yeti.

- Spec (source of truth): https://cursor.com/canvas/store-d4a8c5b3-9509-40f4-9395-430b1b567606/212b8e7d-852f-4cc6-a4f9-1d8ea7838661
- The game: free to play, push-your-luck across 15 icy ledges, Sui on-chain randomness, 3 runs a day (up to 6 with streak and mission bonuses), streaks, missions, weekly seasons, group leaderboards and ghost challenges. No wagering.
- Wallets: players connect **their own Sui wallet** (Slush first, through dApp Kit) and **pay their own testnet gas** for every step. There's no sponsorship. Telegram identity is checked on the server and linked to the wallet address with a signed message.
- Policy path: **path 1** (a Sui Mini App, Telegram ToS section 7 risk accepted), with **path 2** (bot plus web game) ready as a fallback. Connecting an outside non-TON wallet inside the Mini App directly breaches ToS 7.2, so the accepted risk is now higher.

## What's in the kit

| File | What it's for |
|---|---|
| `README.md` | This file: setup, order of work, repo layout |
| `.cursor/rules/lofi-climb.mdc` | A Cursor rule that's always on: stack, security rules, wording rules, game constants, conventions. Copy it into the repo first. |
| `cursor-prompts.md` | 25 numbered prompts in build order, plus a **Fix-it** template and a **Review** (security and gas) prompt |
| `telegram-mini-app-guide.md` | A beginner step-by-step guide from BotFather to go-live, with testing, debugging, env vars, a go-live checklist, troubleshooting and the fallback switch |

## Prerequisites

Install or sign up for these before prompt 1:

| Tool / account | Why | Where |
|---|---|---|
| **Node.js LTS** | Game, server, scripts | nodejs.org (or `nvm install --lts`) |
| **pnpm** | Monorepo package manager | `corepack enable` then `corepack prepare pnpm@latest --activate` (or pnpm.io) |
| **Sui CLI** | Build, test and publish Move | docs.sui.io → "Install Sui" (⚠️ follow the current install command there, e.g. Homebrew `brew install sui` or `suiup`) |
| Sui testnet address with test SUI | Publish and admin calls | `sui client` (creates a key on first run), `sui client switch --env testnet`, then https://faucet.sui.io |
| **Telegram account** (phone + Desktop) | Bots and testing | telegram.org |
| **Slush wallet** (phone app + browser extension or web app) | Testing as a player: connect, link, pay testnet gas | https://slush.app, switch the network to Testnet (⚠️ menu path unverified), then fund it at https://faucet.sui.io |
| A throwaway testnet key for scripts | Smoke/E2E scripts that play as a test player | `TEST_PLAYER_SECRET_KEY` in `.env.local` only, funded at https://faucet.sui.io |
| **Cloudflare account** (or Vercel) | Pages for the game, Workers + D1 + Cron for the server | `pnpm dlx wrangler login` |
| Git + GitHub | Public repo for judging | github.com |
| Cursor | Agent mode | cursor.com |

Optional: `cloudflared` for local HTTPS tunnels, and Playwright browsers (`pnpm exec playwright install`).

## How to use the kit

1. Create an empty repo: `mkdir lofi-climb && cd lofi-climb && git init`.
2. Copy `.cursor/rules/lofi-climb.mdc` into `lofi-climb/.cursor/rules/`. Cursor applies it to every prompt.
3. Open the folder in Cursor and use **Agent** mode.
4. Paste **one prompt at a time** from `cursor-prompts.md`, in order. Each one lists the files, acceptance criteria, commands, and a "Commit when green" message.
5. Don't move on until the commands pass. If something breaks, paste the **Fix-it prompt** with the error.
6. Run the **Review prompt** after prompts 6, 11, 16 and 25, and fix Critical/High findings first.
7. When prompt 22 is green, follow `telegram-mini-app-guide.md` to set up the bots (do steps 1–5 earlier if you want to test on your phone sooner), then run prompt 23 to deploy.
8. Watch for `// VERIFY:` comments: they mark API details Cursor wasn't sure about. Check each against the official docs before the final demo.

## Prompt order at a glance

| Phase | Prompts | Result |
|---|---|---|
| Foundation | 1 | Monorepo, wording lint |
| Contracts | 2–6 | Move package with randomness, full tests |
| Testnet | 7 | `deploy-testnet.sh` + `deployments/testnet.json` |
| SDK | 8 | `@lofi/sdk`: tx builders, safe batching, randomness PTB guard, reads, odds, gas estimate |
| Server | 9–13 | Workers/Hono/D1, initData auth, wallet link (signed message) and sessions, bot webhook, indexer, reminders |
| Game | 14–21 | Platform adapter, wallet connect (dApp Kit + Slush) and testnet SUI onboarding, climb scene, results, meta screens, proof screen, sharing, art |
| Ship | 22–25 | E2E + CI, deploy, polish + accessibility, demo seed + docs |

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
│  ├─ game/                   # Vite + React + Phaser 3 → Cloudflare Pages
│  │  └─ src/ platform/(types,telegram,web,index).ts  game/  screens/  chain/  social/  i18n/(en,proof.en).json
│  └─ server/                 # Cloudflare Workers + Hono + D1 + Cron
│     ├─ migrations/0001_init.sql
│     └─ src/ auth/ bot/ routes/ index.ts
├─ scripts/                   # deploy-testnet.sh, extract-ids.ts, init-game.ts, sync-env.ts,
│                             # set-webhook.ts, set-menu-button.ts, deploy-all.sh, seed-demo.ts, check-wording.ts
├─ deployments/testnet.json   # public IDs after each publish
├─ tests/e2e/                 # Playwright
├─ docs/                      # judge docs, security, manual Telegram test, fallback
└─ README.md
```

## Ground rules (short version of the Cursor rule)

- **Testnet only.** No mainnet config anywhere.
- **Randomness:** only in private `entry` functions; draw before branching; equal gas on every branch; nothing but TransferObjects/MergeCoins after a Random call in a PTB.
- **Auth:** the server validates Telegram `initData` with HMAC, plus freshness and replay checks. Never trust `initDataUnsafe`.
- **Own wallet, own gas:** players sign and pay for every transaction in their wallet. No sponsorship, and no private keys anywhere in our code. Bot token and session secret live only in server secrets.
- **Batch only where safe:** start + first climb, cash out + claims, and clean-up + restart share a transaction. Every climb is its own transaction.
- **Wording:** no token, NFT or crypto words in gameplay copy; wallet copy lives only on connect/onboarding screens, the approve overlay and On-chain proof; always say "testnet SUI". `pnpm lint:wording` enforces it.
- **Portable:** game code never imports Telegram directly; it uses the `Platform` adapter, so the web fallback is a switch, not a rewrite.

## Things to check yourself

These are marked ⚠️ in the files because I couldn't confirm them in official docs:
- the BotFather `/newapp` flow for named direct-link apps
- the exact Sui CLI install command, and whether `sui client publish` still needs `--gas-budget`
- whether the Slush web wallet popup works inside Telegram's iOS, Android, Desktop and Web webviews (prompt 15 has a required spike, and the "Play in Slush" route as a fallback)
- the `slushWalletConfig` field names, server-side verification of zkLogin signatures, and whether the nested URL in `my.slush.app/browse/<url>` must be encoded
- any auto-approve or trusted-app setting for testnet (none documented for Slush)
- the Slush menu paths for Testnet and its built-in faucet, and faucet amounts and limits
- Cloudflare, Vercel and cloudflared flags
- the `startapp` length limit (64 characters is documented for `?start=`)
- the Telegram Login (OIDC) BotFather setup for the web fallback
