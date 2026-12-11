# Migration log: Lofi's Climb to Lofi's Jump

The runner kit is in `docs/kit-runner/`. The steps follow `docs/kit-runner/migrate-existing-project.md` (M0 to M10).

## M0: safety (Dec 2, 2026)

- Branch `runner-redesign`, created from `5dc03e4` (`docs: add the browser build kit`).
- Tag `climb-v1-final` on `5dc03e4`: the last committed state of the ledge-climb game.
- The uncommitted free-play mode and icy UI from the climb game were saved as a stash (`climb free play + icy UI, superseded by the runner`, limited to `apps/game` and `pnpm-lock.yaml`). The runner replaces those screens, so nothing from it is carried over.
- `deployments/testnet.climb-v1.json` keeps the ids of the retired `lofi_climb` package (`0xf042adc801d24c4d93cdb7c21548ad277cd20c81ade4afccfc4bd23c198763b8`). That package stays on testnet and is not upgraded.

### Baseline before any change

Commands: `pnpm install`, `pnpm -r build`, `pnpm -r test`, `pnpm lint:wording`, `sui move test` (Sui CLI 1.84.1).

| Check | Result |
| --- | --- |
| `pnpm install` | ok, lockfile up to date |
| `pnpm -r build` | ok (sdk, game, server) |
| `@lofi/sdk` tests | 8 passed (1 file) |
| `game` tests | 17 passed (10 files) |
| `server` tests | 8 passed on one run; on two other runs the first test in `src/index.test.ts` and `test/share.test.ts` hit the 20 s timeout while workerd started. A flake, not a functional failure. |
| `pnpm lint:wording` | ok |
| `sui move test` | 26 passed |

The Playwright E2E was not part of the baseline.

## M1: rules and art

`.cursor/rules/lofi-jump.mdc` replaces `.cursor/rules/lofi-climb.mdc`. The kit images are in `docs/art/`, and `docs/art/runner-gameplay-mockup.jpg` is the canonical visual reference.

### What changes between the two rule files

| Topic | Lofi's Climb (old) | Lofi's Jump (new) |
| --- | --- | --- |
| Game | Push-your-luck climb up 15 ledges | Chrome-dino-style endless runner |
| Where play happens | Every step is an on-chain `climb` with `&Random` | Runs play locally (even offline) in a deterministic integer sim; a Move module replays the input log to verify the points |
| Randomness | `climb` draws on every step; one transaction per step | `start_ranked` only; the first ranked start of a week draws the week seed |
| Score | Altitude in metres | Points: 1 per metre, clears (10, 15, 20), near misses (50 × combo up to 4), snowflakes (5, golden 50) |
| Near miss | The run ended 1 ledge below your best | Clearance ≤ 12 units at any overlapping tick |
| Limits | Runs per day: 3 base, max 6; reset 00:00 UTC | Ranked attempts per week: 15 base, +1 per claimed weekly mission, +2 for a streak ≥ 3, max 20; reset Monday 00:00 UTC |
| Time unit | `day = ms / 86_400_000` | `week = (ms + 3 * 86_400_000) / 604_800_000` |
| Streak | Daily, a freeze every 7th day, hold 2 | Weekly, a freeze every 4th week, hold 1 |
| Season | 7 days | 4 weeks; season points are the sum of weekly scores; the top 10 get a cosmetic crown |
| Badge tiers | Best altitude 200 m and 500 m | Lifetime best run points 3,000 and 10,000 |
| Weekly score | none | Best verified ranked run + 500 if the week's objective was met |
| Safe batching | `start_run` + first `climb`; every `climb` alone | `submit_run` + claims + `start_ranked` (last) is the one-approval Run again |
| Verification | Randomness decides every step on chain | `submit_run` replays the log, asserts the claimed points and a real-time bound |
| Gas | A fixed small cost per step | Replay cost must be measured; the cap is 5,000,000 computation units per transaction; options A to D |
| Packages | `contracts`, `sdk`, `game`, `server` | adds `packages/sim` (`@lofi/sim`), integer-only, mirrored by `GameConfig` |
| Practice | none (a free play mode was being added) | Unlimited, offline-capable, nothing on chain |
| Visual spec | Free style | Exact layout, colours and fonts from the canonical mockup; tab title "Lofi's Jump" |
| Mobile | Portrait-first layout | Same HUD scaled to the width, big Jump and Duck buttons |

Kept from the old rules (they still apply through the prompts, the review template and the deployment guide):

- Sui testnet only, players connect their own wallet (Slush first) and pay their own testnet gas, no sponsorship.
- Wallet sign-in with a single-use nonce and an HMAC session; the address is the identity.
- No secrets or keys in app code; the burner wallet only in dev builds.
- CORS allow-list, rate limits on mutating routes, HTML escaping, a strict CSP, no `Cross-Origin-Opener-Policy: same-origin`, and a service worker that never caches `/api`.
- The same banned-word list and "testnet SUI" wording.
- Game code reaches browser features only through the `Device` interface.
- Telegram stays dropped.

## M2: Telegram leftovers

Removed: `docs/telegram.md`, `docs/manual-telegram-test.md`, the tracked files of `docs/kit/`, `docs/kit-browser/`, `docs/fallback.md` (it only described a Mini App fallback), `tests/e2e/initdata.spec.ts`, `scripts/set-webhook.ts`, `scripts/set-menu-button.ts`, `scripts/smoke-link.ts`, `apps/game/src/social/startParam.ts` and its test. Telegram mentions were removed from the ESLint config, the server README and env example, `deploy-all.sh`, `sync-env.ts`, `testnet-e2e.ts`, `docs/deploy.md` and `docs/browser-deployment-guide.md`.

Kept, unlike the guide suggested: `apps/game/src/chain/link.ts` was not Telegram code. It holds the wallet sign-in, Open in Slush and session helpers, and `ConnectWallet.tsx` imports it. It is now `apps/game/src/chain/signin.ts`.

Left on disk: `docs/kit/images/` was gitignored and never committed (11 images; the old `.gitignore` notes that two may be official Lofi art). It is outside the repo, and deleting it can't be undone, so it stays until you remove it yourself.

Found, not caused by this step: `pnpm --filter game lint` fails on every TypeScript file because ESLint has no TypeScript parser, so the Device-boundary rule never ran. It was not part of `build`, `test` or CI. M8 replaces it with source-scanning tests.

## M3: `packages/sim`

`@lofi/sim` holds the parameter table, the xorshift64 RNG, the course generator, the step function, collisions and points, the LEB128 input log and the week helpers. It has no runtime dependencies (fast-check is a dev dependency, named by prompt 3). `@lofi/sdk` and the game depend on it.

Design choices the Move port relies on:

- **No negative numbers.** Vertical speed is a magnitude plus a `rising` flag, and every state field is a non-negative integer or a boolean, so `sim.move` holds the same state in `u64`.
- **Integer only.** Division goes through `idiv` in `int.ts`. A test scans every source file and fails on any other `/`, on `Math.*` other than `min`, `max` and `floor`, and on float literals.
- **One live obstacle and one live snowflake.** The gap rule keeps them at least 880 units apart, so collisions check one box per tick.
- **Tick order.** Start a jump, move, apply gravity, then collide. That order gives the tap peak of 144 and the full-hold peak of 254.

Three design values changed, because the rules-file values make some obstacles impossible to clear. The speed is now 22 to 28 units per tick instead of 10 to 16. Jump-over widths are capped by what a full jump clears with 5 ticks of margin. Boulders are 110 to 170 instead of a fixed 170. [rules-and-points.md](rules-and-points.md) has the numbers.

Golden vectors: `scripts/gen-vectors.ts` has a bot (`scripts/lib/bot.ts`, tests only) play 40 seeds in all 6 weeks to short deaths, 500, 1,500, 3,000 and 6,000 points. That makes 240 vectors in `packages/sim/vectors/golden.json`, and a vitest re-simulates each one. Two thirds of the runs avoid near misses, so they are as long as a human's run for the same score (6,000 points takes up to 12,242 ticks). The other third takes frame-perfect near misses, which exercises the combo code. `scripts/vectors-to-move.ts` turns the file into `contracts/tests/vectors_tests.move`. That file is generated and committed together with `sim.move` in M4, because the old `lofi_climb` package cannot compile it.

Removed: `scripts/sim-odds.ts`, `scripts/gen-odds-fixture.ts` and the CI step that ran the odds sim. CI now builds before it tests, because the game and server tests import the built `@lofi/sdk`.

## Scope change (2 Dec 2026, evening)

The kit's `docs/kit-runner/migrate-existing-project.md` was rewritten to a **game-only** path: replace the ledge scene in `apps/game`, leave `contracts/`, `packages/sdk`, `apps/server` and `deployments/` alone, and do not publish a new Move package from this prompt.

What that means here:

- M4–M7 and M9 from the earlier full plan are **paused**. The unfinished Move work is in `stash@{0}` (`wip(contracts): M4 lofi_jump modules…`). `stash@{1}` is still the old climb UI.
- `packages/sim` stays. The game imports it directly (the guide said to put a local sim under `apps/game`, but keeping the tested package avoids duplicating 328 tests).
- Speeds stay at the tuned 22–28 units/tick so obstacles can be cleared.

## Game-only practice runner

In `apps/game`:

- Renamed player-facing copy to **Lofi's Jump** (title, manifest, dApp Kit app name, share text).
- Kit mockups live at `apps/game/public/art/ref/`.
- Practice mode is the default: Play → run on `@lofi/sim` → run over → Run again. No wallet required. Best score and last ghost stay in `localStorage`.
- Phaser `RunScene` draws the trail, Lofi, spikes, boulders, owls, crevasses and snowflakes; React owns the HUD, start card, run-over card and a mock weekly board.
- Portrait phones get JUMP / DUCK buttons. Keyboard: Space / Up jump (hold = higher), Down duck. Phaser's keyboard is disabled so React keeps the keys.
- PWA cache renamed to `lofi-jump-v1`; `/api` is still never cached.

Verified in the browser: a practice run scored 158 points (73 m, 3 obstacles, 2 snowflakes), the weekly board opens, and the phone layout shows on-screen controls.
