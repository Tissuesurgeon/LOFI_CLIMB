# Migrating the existing Lofi's Climb repo to Lofi's Jump

Use these prompts in **Cursor Agent mode** on the existing project at `/home/richy/Desktop/lofi's_climb` (the pnpm monorepo with `apps/game`, `apps/server`, `contracts/`, `packages/sdk`, `docs/`). They turn the ledge-climb game into Lofi's Jump (the endless runner from the spec), remove the leftover Telegram files, keep the wallet, sign-in, server and social plumbing that still fits, and publish a new Move package.

What I found in the repo (read-only check on Dec 2, 2026):
- Last commit: `docs: add the browser build kit`. pnpm 11, `@mysten/sui` ^3, `@mysten/dapp-kit-react` ^3 / `-core` ^2, Phaser 3.90, React 19, Vite 7, Hono 4, Wrangler 4, Vitest 4.
- Deployed testnet package `0xf042adc801d24c4d93cdb7c21548ad277cd20c81ade4afccfc4bd23c198763b8` (`deployments/testnet.json`, Move package `lofi_climb`, modules `config`, `profile`, `badge`, `run`, `missions`, `leaderboard`, `events`).
- Ledge-climb code: `contracts/sources/run.move` (`climb` with `&Random`, `cash_out`, `apply_step`), `leaderboard.move`, `contracts/tests/climb_tests.move` and `random_tests.move`, `contracts/GAS.md`; `apps/game/src/game/ClimbScene.ts`, `tension.ts`, `mockClimb.ts`, `climbFlow.ts`, `audio.ts`; `apps/game/src/screens/loop.ts`, `results.tsx`, `FreePlay.tsx`, `Meta.tsx`; `scripts/sim-odds.ts`, `gen-odds-fixture.ts`; `docs/rules-and-odds.md`.
- Telegram leftovers: `docs/telegram.md`, `docs/manual-telegram-test.md`, `docs/kit/` (the old Telegram kit), `tests/e2e/initdata.spec.ts`, `scripts/set-webhook.ts`, `scripts/set-menu-button.ts`, `scripts/smoke-link.ts`, `apps/game/src/social/startParam.ts` (+ test), `apps/game/src/chain/link.ts`, Telegram mentions in `apps/game/eslint.config.js`, `apps/server/README.md` and `.cursor/rules/lofi-climb.mdc`.
- Reusable: `apps/server/src/auth/` (signin, session, guard), `cors.ts`, `ratelimit.ts`, `routes/auth.ts`, `routes/crew.ts`, `routes/share.ts`, `indexer.ts` (to adapt), D1 tables `users`, `auth_nonces`, `crews`, `crew_members`, `share_codes`, `rate_limits`; `apps/game/src/chain/dappkit.ts`, `tx.ts` and `state.ts` (to adapt), `device/`, `screens/ConnectWallet.tsx`, `OpenInSlush.tsx`, `GetTestnetSui.tsx`, `Crews.tsx`, `Shell.tsx`, `layout.ts`, `social/params.ts`, `social/share.ts`, `i18n/`, the PWA setup, Playwright config and CI.

Verify each of these again before deleting anything: the repo may have changed since.

---

## M0: Safety first

```text
Before changing anything:
1. Run git status. If there are uncommitted changes, stop and list them for me.
2. Create a branch: git switch -c runner-redesign. Tag the current state: git tag climb-v1-final.
3. Copy deployments/testnet.json to deployments/testnet.climb-v1.json (the old package stays on testnet; we publish a new one).
4. Run pnpm install && pnpm -r build && pnpm -r test and record what passes now in docs/migration-log.md.
Do not delete files in this step.
```

## M1: Install the runner kit and rules

```text
The runner kit is in docs/kit-runner/ (README.md, .cursor/rules/lofi-jump.mdc, cursor-prompts.md, browser-deployment-guide.md, images/).
1. Copy docs/kit-runner/.cursor/rules/lofi-jump.mdc to .cursor/rules/lofi-jump.mdc and delete .cursor/rules/lofi-climb.mdc and any leftover .cursor/rules/lofi-run.mdc (the old rules would contradict the new one).
2. Copy docs/kit-runner/images/* to docs/art/. docs/art/runner-gameplay-mockup.jpg is the canonical visual reference.
3. Read the new rules file fully and summarise the differences from the old game in docs/migration-log.md.
Commit: "chore: install runner rules and art references".
```

## M2: Remove Telegram leftovers

```text
Remove everything Telegram-related, after confirming each file is only used by Telegram code (grep for imports first):
- docs/telegram.md, docs/manual-telegram-test.md, docs/kit/ (old Telegram kit; keep docs/kit-browser/ only as history or delete it, ask me), tests/e2e/initdata.spec.ts, scripts/set-webhook.ts, scripts/set-menu-button.ts, scripts/smoke-link.ts, apps/game/src/social/startParam.ts and its test, apps/game/src/chain/link.ts (the old wallet-to-Telegram link) if nothing else imports it.
- Remove Telegram references from apps/game/eslint.config.js, apps/server/README.md, docs/fallback.md and any env examples (BOT_TOKEN, BOT_WEBHOOK_SECRET, BOT_USERNAME, MINI_APP_SHORT_NAME).
- Old review files (docs/review-*.md) stay as history.
Then run: grep -ri -E "telegram|initdata|botfather|startapp|webhook" --exclude-dir=node_modules --exclude-dir=.git . and fix anything left except the review history and docs/migration-log.md.
Acceptance: build and tests pass. Commit: "chore: remove telegram leftovers".
```

## M3: Add packages/sim (from the runner kit)

```text
Follow docs/kit-runner/cursor-prompts.md prompts 2, 3 and 4 to create packages/sim (@lofi/sim): parameters, rng, course generator, physics, collisions, points, input-log codec, golden vectors and the Move vector generator. Add it to the workspace and make @lofi/sdk and the game depend on it.
Delete scripts/sim-odds.ts and scripts/gen-odds-fixture.ts (ledge odds) once nothing imports them.
Acceptance: pnpm --filter @lofi/sim test passes; golden vectors committed.
```

## M4: Replace the Move package

```text
Replace the ledge-climb Move code with the runner package, following docs/kit-runner/cursor-prompts.md prompts 5, 6 and 7.
- Rename the package in contracts/Move.toml to lofi_jump (a fresh publish; the old lofi_climb package on testnet is not upgraded). Remove contracts/Published.toml and Move.lock entries that tie the build to the old package if the CLI requires it (VERIFY with the current Sui CLI).
- Remove run.move's climb/cash_out/apply_step, leaderboard.move and the ledge config fields; reuse what still fits: the Registry pattern and create_profile in profile.move, badge.move's BadgeArt and Display setup, AdminCap and pause in config.move, and the event style.
- New: sim.move (replay verifier), board.move (WeeklyBoard), run.move (start_ranked private entry with &Random, submit_run, verify_chunk), weekly missions and streak.
- Delete climb_tests.move and the old random_tests.move; add vectors_tests.move and new tests.
- Rewrite contracts/GAS.md with measured replay costs (prompt 6 decision gate).
Acceptance: sui move test passes including all golden vectors; GAS.md has measured numbers.
```

## M5: Republish on testnet

```text
Update scripts/deploy-testnet.sh, extract-ids.ts, init-game.ts and sync-env.ts for the new objects (GameConfig, WeeklyBoard, Registry, BadgeArt, AdminCap, UpgradeCap) as in docs/kit-runner/cursor-prompts.md prompt 8. Publish, write deployments/testnet.json, keep deployments/testnet.climb-v1.json for history, and print the Suiscan link.
Acceptance: the new package is live on testnet; ids are committed. Report the new Package ID to me.
```

## M6: Update the SDK

```text
Rework packages/sdk following prompt 9: remove climb/cashOut/startAndClimb/restartAndClimb builders and odds helpers; add startRanked, submitRun, runAgain (start_ranked last), claimMission, claimBadge, reads for the weekly board and attempts, RunVerified/WeekOpened event types, log codec re-export and verifyLocally.
Acceptance: unit tests pass, including the PTB guard.
```

## M7: Adapt the server

```text
Keep auth (signin, session, guard), cors, ratelimit, crews and share routes. Then, following prompts 11 and 12:
- Add migration 0002_runner.sql: new runs table (digest, address, week, seed, modifier, log_hex, points, ticks) and scores keyed by week (and crew), and drop the ledge-era runs/scores tables (testnet data only; confirm with me before applying remotely).
- Replace routes/report.ts and the ledge indexer with the RunVerified indexer that reads the submit_run log, re-simulates with @lofi/sim and stores runs and weekly scores.
- Add GET /api/board, GET /api/ghost/:digest, GET /api/week. Update env names (WEEKLY_BOARD_ID instead of LEADERBOARD_ID).
Acceptance: server tests pass; old ledge tests removed or rewritten.
```

## M8: Replace the game scene and screens

```text
Keep: chain/dappkit.ts, device/, ConnectWallet, OpenInSlush, GetTestnetSui, Crews, Shell, layout, social/params and share, i18n, the PWA setup.
Replace: ClimbScene.ts, tension.ts, mockClimb.ts, climbFlow.ts, screens/loop.ts, results.tsx, FreePlay.tsx (becomes Practice), Meta.tsx (weekly missions, streak, badge), OnChainProof.tsx (update to the new package and RunVerified).
Follow docs/kit-runner/cursor-prompts.md prompts 13 to 23. The scene and HUD must match docs/art/runner-gameplay-mockup.jpg exactly (positions, colours and fonts from the rules file; the project already has @fontsource/fredoka and nunito). Replace the ledge art and audio with runner placeholders (prompt 22).
Remove copy about ledges, cash out, odds and avalanches from en.json; keep the wording lint.
Acceptance: game tests pass; screenshots reviewed next to the mockup.
```

## M9: Tests, CI and deploy

```text
Follow prompts 24 and 25: E2E with the burner wallet, sim/Move equivalence fuzzing, CI, deploy the server and frontend (docs/kit-runner/browser-deployment-guide.md), update smoke-deployed.ts and seed-demo.ts for the runner.
Acceptance: CI green; the deployed game runs a ranked run end to end on testnet.
```

## M10: Update the docs

```text
Rewrite README.md (canonical mockup at the top, Try it in 2 minutes, replay design, measured gas, new Package ID), docs/contracts.md, docs/security.md (bots and tool-assisted runs, sim mismatch, replay gas), docs/browser.md, docs/submission.md, docs/demo-script.md; replace docs/rules-and-odds.md with docs/rules-and-points.md. Rewrite the game as Lofi's Jump throughout (display name, PWA manifest, document.title, share card). Note in README that the previous ledge-climb package 0xf042…63b8 is retired.
Commit: "docs: runner redesign".
```

Run the Review template from docs/kit-runner/cursor-prompts.md after M4, M7 and M10.
