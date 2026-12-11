# Lofi's Climb: browser deployment guide (testnet)

A step-by-step guide from "the code works locally" to "anyone can open the link on a phone or a laptop", plus the CLAY Hackathon III submission checklist. Lofi's Climb is a Chrome-dino-style endless runner on **Sui testnet**, scored in points with a weekly leaderboard and a weekly challenge. Practice works offline with no wallet. Ranked runs need two wallet approvals (start and save); players pay their own testnet gas.

Legend: ✅ confirmed in official docs · ⚠️ unverified, check it before you rely on it.

---

## 0. Before you start

- The monorepo from `cursor-prompts.md` builds and the tests pass (`pnpm -r build && pnpm -r test`).
- A funded testnet address in the Sui CLI (`sui client switch --env testnet`, then https://faucet.sui.io, ✅ the official faucet). `sui client faucet` also works for developers. ⚠️ Faucet amounts and limits change: the docs don't promise them.
- A Cloudflare account (Pages, Workers, D1) and `pnpm dlx wrangler login`. Vercel is an alternative for the frontend.
- A public GitHub repo (judges need it).
- Slush on your phone (slush.app) and the Slush browser extension on your laptop, both set to **Testnet** (⚠️ the menu path comes from third-party guides: look in Slush's Settings > Network).

## 1. Publish the Move package to testnet

1. `sui client switch --env testnet` and check `sui client active-address` and `sui client balance`.
2. Run the script from prompt 7: `./scripts/deploy-testnet.sh`. It runs `sui move test` (including the golden-vector replay tests), publishes (⚠️ check whether your CLI version still needs `--gas-budget`), writes `deployments/testnet.json` and runs `init-game.ts` (badge art URLs). The first ranked start of each week (Monday 00:00 UTC) draws that week's seed, so there is nothing to initialise per week.
3. Commit `deployments/testnet.json` (public IDs only).
4. Open the package on Suiscan: `https://suiscan.xyz/testnet/object/<PACKAGE_ID>` (⚠️ check the URL format) or Suivision: `https://testnet.suivision.xyz/package/<PACKAGE_ID>`.
5. **Testnet can be reset.** After a reset, run the script again, then `scripts/sync-env.ts`, then redeploy the server vars and the game. Do this once right before judging (a fresh deploy).

Keep the `AdminCap` and `UpgradeCap` on a testnet address you control. They hold no real value, but you need them for `pause`, `queue_params` and `set_badge_art`. `roll_season` can be called by anyone after a 4-week season ends.

## 2. Deploy the backend (Cloudflare Workers + D1)

⚠️ Check each command against the current Cloudflare docs (developers.cloudflare.com) before running it.

1. `pnpm --filter server exec wrangler d1 create lofi-jump` and put the database id into `apps/server/wrangler.toml`.
2. `pnpm --filter server exec wrangler d1 migrations apply DB --remote`.
3. `pnpm --filter server exec wrangler secret put SESSION_SECRET` (a long random string, for example `openssl rand -base64 48`).
4. Set the public vars from `deployments/testnet.json` (`scripts/sync-env.ts` prints them): `PACKAGE_ID`, `GAME_CONFIG_ID`, `WEEKLY_BOARD_ID`, `REGISTRY_ID`, `NETWORK=testnet`, `APP_URL`, `ALLOWED_ORIGINS`.
5. `pnpm --filter server exec wrangler deploy`, then `curl https://<worker>/health` should return `{"ok":true}`.
6. Confirm the cron trigger (every 5 minutes, the RunVerified indexer) is listed in the Cloudflare dashboard.

There are no gas, sponsor or wallet keys on the server. The only secret is `SESSION_SECRET`.

## 3. Deploy the frontend

### Option A: Cloudflare Pages (the plan)
1. Set the `VITE_` variables for the build: `VITE_API_URL` (the Worker URL), `VITE_NETWORK=testnet`, `VITE_APP_URL`, `VITE_FAUCET_URL=https://faucet.sui.io`, `VITE_BURNER_WALLET=false`, and the deployment IDs.
2. `pnpm --filter game build`, then `pnpm dlx wrangler pages deploy apps/game/dist --project-name lofi-jump` (⚠️ check the flags).
3. Single-page fallback: make sure unknown paths return `index.html`.
4. Headers: add `apps/game/public/_headers` (Cloudflare Pages) with a strict Content-Security-Policy, `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`.
   - Allow `connect-src` for your Worker and the Sui testnet fullnode (`https://fullnode.testnet.sui.io:443`), and the Slush web wallet origin `https://my.slush.app` (⚠️ check which other directives the wallet needs).
   - **Do not send `Cross-Origin-Opener-Policy: same-origin`.** The Slush web wallet opens in a popup and answers through `window.opener` (from its source), so this header would likely break connect. ⚠️ Test it.

### Option B: Vercel
Import the repo, set the root to `apps/game`, build with `pnpm build`, output `dist`, add the same env vars, and put the same headers in `vercel.json`. ⚠️ Follow the current Vercel docs.

### Option C (optional, not part of the build): Walrus Sites
Walrus Sites can host a static site on Walrus. ⚠️ When we checked, wal.app didn't serve testnet sites, so only use it if you run your own portal. Don't depend on it for the submission.

## 4. Domain (optional)

1. Add a custom domain in Cloudflare Pages (or Vercel) for the game, and optionally one for the Worker (`api.<domain>`).
2. Update `APP_URL`, `VITE_APP_URL`, `VITE_API_URL` and `ALLOWED_ORIGINS`, then redeploy both sides.
3. The sign-in message contains the domain, so old sessions and nonces stop working when it changes. That's expected.
4. Re-check the CSP and the wallet after a domain change.

## 5. Smoke test the deployed app

1. `pnpm tsx scripts/smoke-deployed.ts` checks `/health`, the frontend, a link-preview route and that the package exists on testnet.
2. Open the game link and play one full run with your own wallet.

## 6. Wallet testing: desktop and phone

Do this on the deployed HTTPS URL, and write the results in `docs/test-matrix.md` with dates and versions.

| # | Environment | What to do | Expected | Status |
|---|---|---|---|---|
| 1 | Desktop Chrome or Brave + Slush extension (testnet) | Connect, sign in, create profile, ranked run, save score, Run again | Wallet found automatically through the Wallet Standard | ✅ documented |
| 2 | Desktop Chrome, no extension | Connect with the Slush web wallet popup | A popup opens, connect and signing work | ⚠️ test |
| 3 | Desktop Safari and Firefox | Same as 2 | Popup not blocked, or a clear message | ⚠️ test |
| 4 | Phone with the Slush app: tap Open in Slush from the game page in Safari or Chrome | The game opens in the Slush browser, sign in again, play | The mobile path | ⚠️ the universal link is documented, the behaviour needs a test (also whether the nested URL must be encoded) |
| 5 | Phone with the Slush app: open `https://my.slush.app/browse/<game URL>` directly | Same as 4 | Opens the in-app browser | ✅ documented |
| 6 | Phone without Slush installed | Tap Open in Slush | Opens the Slush web app, or offers the install | ⚠️ test |
| 7 | Phone browser, Slush web wallet popup | Connect | Might work or be blocked | ⚠️ unverified, the fallback is 4 |
| 8 | Home-screen (PWA) window on Android and iOS | Connect | Might not reach a wallet | ⚠️ unverified, keep Open in Slush visible |
| 9 | Wallet on mainnet | Connect | The game says "switch to testnet" | ✅ the game checks `sui:testnet` |
| 10 | Rejecting an approval | Start a ranked run or save a score, reject in the wallet | Calm message, nothing changed on chain; a pending save is kept | test |
| 12 | Offline practice | Load once, switch to airplane mode, play practice | Practice runs and restarts with no network | test |
| 11 | No testnet SUI | Start a ranked run | The Get testnet SUI steps open | test |

**Phone tips.** Test on real devices (the simulators don't have wallets). To see a phone's console: Android Chrome with `chrome://inspect` over USB; iOS Safari with Develop > your iPhone on a Mac. For local testing from a phone, use a tunnel (`cloudflared tunnel --url http://localhost:5173`, ⚠️ check the flags), because wallets want HTTPS.

**Auto-approve.** ⚠️ No auto-approve setting is documented for Slush: players approve each step. sui.io describes an Auto-Confirm feature for trusted apps in the Nightly wallet only. Don't rely on either.

## 7. Getting testnet SUI (what players do)

The game shows these steps (prompt 15):
1. Copy your address in the game.
2. Open https://faucet.sui.io, choose **Testnet**, paste the address and request testnet SUI. ✅ Alternative: sui.io says Slush has a built-in testnet faucet (⚠️ where it is in the app is unverified).
3. Return to the game. The balance refreshes. The testnet SUI has no value.

If the faucet is slow or rate limited, a friend can send some testnet SUI.

## 8. Environment variable checklist

| Name | Where | Secret? | Value |
|---|---|---|---|
| `SESSION_SECRET` | server | **yes** | long random string (Worker secret) |
| `PACKAGE_ID`, `GAME_CONFIG_ID`, `WEEKLY_BOARD_ID`, `REGISTRY_ID` | server | no | from `deployments/testnet.json` |
| `NETWORK` | server | no | `testnet` |
| `APP_URL` | server | no | the game URL |
| `ALLOWED_ORIGINS` | server | no | the game URL(s), comma separated |
| `VITE_API_URL` | game | no | the Worker URL |
| `VITE_NETWORK` | game | no | `testnet` |
| `VITE_APP_URL` | game | no | the game URL (used to build Slush `browse` links) |
| `VITE_FAUCET_URL` | game | no | `https://faucet.sui.io` |
| `VITE_BURNER_WALLET` | game | no | `false` in production (dev and E2E only) |
| `VITE_` deployment IDs | game | no | from `deployments/testnet.json` |
| `TEST_PLAYER_SECRET_KEY` | your machine only (`.env.local`) | **yes** | throwaway faucet-funded testnet key for smoke and E2E scripts; never deployed |

## 9. Go-live checklist

- [ ] `sui move test` passes, including the golden-vector replay tests, and `contracts/GAS.md` has measured replay costs
- [ ] The package is published on testnet and `deployments/testnet.json` is committed
- [ ] The Worker is deployed, migrations applied, `SESSION_SECRET` set, `/health` is OK, the cron runs
- [ ] The frontend is deployed over HTTPS with the CSP, no COOP same-origin header, and single-page fallback
- [ ] `VITE_BURNER_WALLET=false` in the production build
- [ ] Wallet sign-in works with Slush on desktop and on a phone (rows 1 to 5 of the table above)
- [ ] The Get testnet SUI steps work end to end
- [ ] A full ranked run works: start, play, save (replay verified), claims, Run again. The weekly leaderboard shows your name and points
- [ ] Practice works offline with no wallet
- [ ] A ghost link (replays the exact run), a referral link and a crew link open correctly, and a shared link previews in a messenger
- [ ] The PWA installs on Android and iOS, and the Open in Slush link is visible there
- [ ] No private keys or secrets in the repo (grep, and check git history)
- [ ] `pnpm lint:wording` passes and the copy says "testnet SUI" everywhere
- [ ] A fresh deploy done right before judging (testnet may have been reset)

## 10. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Connect does nothing on desktop | No wallet found and the popup was blocked | Allow popups for the site, install the Slush extension |
| The wallet popup opens and never answers | COOP header or a CSP problem blocks `window.opener` | Remove `Cross-Origin-Opener-Policy`, check the CSP |
| "Wrong network" or transactions fail at once | The wallet is on mainnet | Switch Slush to Testnet |
| The phone has no wallet | Mobile browsers have no extensions | Use Open in Slush (the Slush in-app browser) |
| Signed in on the phone browser but not in Slush | Different browsers don't share the session | Sign in again inside the Slush browser |
| Sign-in signature rejected by the server | Nonce expired or reused, or a zkLogin account checked without a client | Request a new nonce; pass a Sui client to the verifier |
| Everything fails after a while | Testnet was reset | Re-publish, sync env, redeploy, re-create profiles |
| Leaderboard is empty | The indexer cron hasn't run or the package ID is stale | Check the cron logs and the vars |
| Save score aborts with a points mismatch | TS sim and Move verifier differ, or params changed without new vectors | Regenerate golden vectors, run the diff tool, fix the first differing tick |
| Save score aborts with too fast | The real-time check failed (clock skew or a sim bug) | Check started_ms and the tick count |
| Save score fails for long runs | Replay exceeds the per-transaction computation cap | Use the chunked path from contracts/GAS.md |
| CORS errors | `ALLOWED_ORIGINS` doesn't include the game URL | Fix the var and redeploy |
| The app shows an old version | The service worker cached an old build | Bump the cache version, hard refresh |
| Link preview shows no image | The messenger caches or blocks the image | Check the Open Graph tags; use the platform's debugger |

## 11. CLAY Hackathon III submission checklist

Prepare these (⚠️ check the hackathon page for the current required fields and the deadline):

- [ ] **Project title:** Lofi's Climb
- [ ] **Description:** a short pitch (free Chrome-dino-style endless runner with Lofi, points, a weekly challenge and weekly leaderboard, runs replay-verified on Sui testnet, practice offline, bring your own wallet, no wagering)
- [ ] **Logo, 1:1:** `public/logo-1024.png` (1024×1024). Only use official Lofi art with written permission
- [ ] **Public GitHub repo** URL, with the README for judges (prompt 25)
- [ ] **Demo video, 3 to 5 minutes** (YouTube or similar): follow `docs/demo-script.md`: offline practice, connect Slush, a ranked run with near misses, save and show the replay transaction on Suiscan, the weekly leaderboard, a ghost race
- [ ] Optional: **website** URL (the deployed game)
- [ ] Optional: **docs** (the repo's `docs/` folder)
- [ ] Optional: **testnet Package ID** with the Suiscan link
- [ ] The deployed game works on the day: do a fresh deploy and a full run right before submitting
- [ ] Confirm the Lofi IP position (the team owns Lofi the Yeti) if you use official art

## 12. Things I couldn't verify (check before relying on them)

1. The exact Sui CLI install command and whether `sui client publish` still needs `--gas-budget`.
2. Cloudflare Pages, Workers, D1, Vercel and cloudflared command flags: use their current docs.
3. Whether the Slush web wallet popup works in mobile browsers and in an installed PWA window.
4. Whether the nested URL in `my.slush.app/browse/<url>` must be URL-encoded, and what happens without the Slush app installed.
5. The Slush menu paths for Testnet and for its built-in faucet, and the faucet amounts and limits.
6. Any auto-approve or trusted-app setting in Slush for testnet (none documented).
7. The exact `slushWalletConfig` fields in `createDAppKit`, and how to verify zkLogin personal-message signatures on the server.
8. The CSP directives the Slush web wallet needs, and whether COOP `same-origin` breaks it (inferred from its source: it uses `window.opener`).
9. Web Share, vibration and install-prompt behaviour on iOS Safari.
10. The Suiscan URL formats, and the current hackathon submission fields and deadline.
11. On-chain replay gas per run, the maximum pure argument size for the input log, and the event size limit (measure in prompt 6).
12. Whether Clock 0x6 granularity makes the real-time check meaningful.
