# Lofi's Jump: Cursor Agent prompts (build order)

Paste these one at a time into **Cursor Agent mode** from the repo root, with `.cursor/rules/lofi-jump.mdc` in place and the kit's `images/` copied to `docs/art/`. Wait for each prompt to finish green before the next. If something fails, use the **Fix-it template**. Run the **Review template** after prompts 6, 9, 15 and 25.

The canonical look is `docs/art/runner-gameplay-mockup.jpg`. Every visual prompt must match it (see the Visual spec in the rules file).

Legend: 🧮 sim · 🧱 contracts · 📦 SDK · 🖥 server · 🎮 game · 🎨 art · 🚀 deploy · 🧪 test

---

## Prompt 1: Monorepo scaffold 🧱🧮📦🖥🎮

```text
Goal: create the monorepo skeleton exactly as described in .cursor/rules/lofi-jump.mdc.

Create:
- package.json (private, packageManager pnpm, scripts build/test/typecheck/lint/lint:wording/format), pnpm-workspace.yaml (apps/*, packages/*), .nvmrc, .gitignore (node_modules, .wrangler, .env*, !.env.example, deployments/*.local.json, dist), .editorconfig, .prettierrc, tsconfig.base.json (strict, ES2022, moduleResolution bundler).
- contracts/ (Move package lofi_jump placeholder with README).
- packages/sim (@lofi/sim, no dependencies, vitest) and packages/sdk (@lofi/sdk, depends on @lofi/sim and @mysten/sui), each with one passing test.
- apps/game (Vite + React + TS, phaser dependency, renders "Lofi's Jump"; i18n/en.json).
- apps/server (Workers + Hono, GET /health, wrangler.toml with NETWORK="testnet", vitest test).
- scripts/check-wording.ts (banned words from the rules file; "SUI" must be "testnet SUI"), wired to lint:wording.
- docs/art/ with the kit images (runner-gameplay-mockup.jpg is the canonical reference) and docs/art/README.md saying so.
- .env.example files: game (VITE_API_URL, VITE_NETWORK=testnet, VITE_APP_URL, VITE_FAUCET_URL=https://faucet.sui.io, VITE_BURNER_WALLET=false, VITE_ deployment IDs); server (SESSION_SECRET, PACKAGE_ID, GAME_CONFIG_ID, WEEKLY_BOARD_ID, APP_URL, ALLOWED_ORIGINS).

Acceptance criteria: pnpm install && pnpm -r build && pnpm -r test && pnpm lint:wording pass. No secrets committed.
Commit when green: "chore: scaffold runner monorepo".
```

---

## Prompt 2: Sim parameters, RNG and course generator 🧮

```text
Goal: packages/sim generates the same course from a seed everywhere.

Create in packages/sim/src:
- params.ts: the parameter table from the rules file (units, hitboxes, speed, jump, gravity, gap rule, obstacle sizes and unlock distances, snowflake rules, points table, near-miss threshold 12, combo cap 4) plus a MODIFIERS table (Blizzard Week, Owl Migration, Low Gravity, Crevasse Country, Speed Week, Night Shift) as parameter overrides, and an OBJECTIVES table (dodge owls in one run 5, clear crevasses in one run 10, collect snowflakes in one run 40, score in one run 3000, near misses in a row 3, reach 1500 m). Export applyModifier(params, id).
- rng.ts: xorshift64 (13, 7, 17) on BigInt masked to 64 bits; nextU64, nextRange(lo, hi) using modulo (document the small bias, same in Move). Seed 0 maps to 0x9E3779B97F4A7C15.
- course.ts: a lazy generator yielding obstacles in order { kind, x, w, yBottom, yTop } and snowflakes { x, y, golden }, using the speed at the obstacle's x for minGap. Unlocks by distance. Owl heights by band. Crevasse as a gap in the trail.
- weekFromSeed(seed): { modifier, objective } derived deterministically (document the derivation; Move uses the same).

Acceptance criteria: unit tests: same seed → identical first 500 obstacles; different seeds differ; unlock distances respected; gaps within [minGap, 2 × minGap); no floats (lint rule or test that scans for "Math." except Math.min/max/floor on integers, and no "/" without floor).
Commit when green: "feat(sim): parameters, rng, course generator".
```

---

## Prompt 3: Sim physics, collisions, points and the input-log codec 🧮

```text
Goal: the full deterministic step function and scoring.

Create in packages/sim/src:
- state.ts: State { tick, x, y, vy, holdTicks, ducking, alive, points, combo, counters { owls, crevasses, spikes, boulders, nearMisses, bestNearStreak, snowflakes, golden } , obstacleCursor, rng }.
- step.ts: step(state, held, params) exactly as the rules file: speed tier, jump start only when grounded and jump was pressed this tick, gravity 4 / 2 while held (max 10 ticks, only while rising) / 8 when Down is held in the air, landing clamps y to 0, ducking only on the ground.
- collide.ts: for obstacles overlapping Lofi's hitbox this tick: collision → alive = false; crevasse → dead if grounded while Lofi's centre is over the gap. Track the minimum clearance per obstacle; when an obstacle's right edge passes Lofi's left edge: add clear points; if min clearance ≤ 12 add 50 × min(combo + 1, 4) and increment combo, else reset combo. Snowflakes: overlap → points and counters.
- run.ts: simulate(seed, modifier, log, maxTicks) → { ticks, points, distanceM, counters, alive } plus a frame callback for rendering and ghosts.
- log.ts: encode/decode the LEB128 event log (delta_ticks << 2 | action). Reject events that would make no sense (jump up without jump down) by ignoring them identically in TS and Move (document).
- plausibility.ts: minimum 3 ticks between two jump presses (documented as a soft rule; the Move side enforces the same).

Acceptance criteria: unit tests for tap jump peak 144 and full hold peak 254 units; duck clears a mid owl; standing clears a high owl; jumping into a high owl dies; near-miss scoring and combo; log round-trip; property tests (fast-check) that simulate is pure (same input → same output) for 1,000 random logs.
Commit when green: "feat(sim): physics, collisions, points, input log".
```

---

## Prompt 4: Golden vectors and the Move test-vector generator 🧮🧪

```text
Goal: lock TS and Move together.

Create:
- scripts/gen-vectors.ts: an auto-player bot (tests only) that produces input logs for 40 seeds × all modifiers with varied lengths (short deaths, 500, 1,500, 3,000, 6,000 points), and writes packages/sim/vectors/golden.json { seed, modifier, logHex, ticks, points, counters }.
- scripts/vectors-to-move.ts: writes contracts/tests/vectors_tests.move with one #[test] per vector calling the verifier (prompt 6) and asserting points, ticks and counters.
- A vitest that re-simulates golden.json and fails on any difference (so a param change forces regeneration).

Acceptance criteria: golden.json is committed; the vitest passes; the Move file is generated (it compiles after prompt 6).
Commit when green: "test(sim): golden vectors and move vector generator".
```

---

## Prompt 5: Move: config, profile, weekly board, attempts, missions, streak, badges 🧱

```text
Goal: the non-random state of the game.

Create contracts/sources:
- config.move: GameConfig (shared) mirroring packages/sim params (ints), modifiers and objectives tables, points table, badge thresholds [0, 3000, 10000], attempts (15 base, +1 per mission, +2 streak ≥ 3, max 20), max_ticks_per_tx, paused, queued changes applied at the next week. AdminCap. week_of(ms) = (ms + 3 * DAY_MS) / WEEK_MS (Monday 00:00 UTC) with a unit test on known Mondays.
- profile.move: Profile (key only, soulbound): owner, best_points, tier, week, attempts_used, bonus_attempts, week_best, objective_met, weekly streak { count, last_week, freezes }, 3 weekly missions (from the week index), cosmetics bitmask, season, season_points. create_profile (one per address via a Registry), roll_week(p, week) handles streak, freezes (earn at every 4th week, hold 1) and resets weekly fields.
- board.move: WeeklyBoard (shared): week, seed: Option<u64>, modifier, objective, top 20 entries { player, points }, past weeks as dynamic fields; insert keeping order, ties to the earlier entry.
- missions.move: pool and progress from RunVerified counters; claim gives +1 bonus attempt (cap) and sets a cosmetic shard bit.
- badge.move: tier_for(best_points), claim_badge_upgrade.
- events.move.

Acceptance criteria: sui move test passes with tests for week_of, roll_week (streak, freeze, gap), attempts cap, board ordering and ties, mission claims, badge tiers.
Commit when green: "feat(contracts): config, profile, weekly board, missions, streak, badges".
```

---

## Prompt 6: Move: the replay verifier and the gas decision 🧱🧪

```text
Goal: a Move port of packages/sim that verifies runs, and an honest gas measurement.

Create contracts/sources/sim.move (package-private): rng (xorshift64; VERIFY shift semantics with tests), course generator, step, collide, scoring, log decoder. It must match packages/sim exactly. Use u64 only; avoid overflow (assert ranges). Option A: step every tick.

Then:
- Make contracts/tests/vectors_tests.move (from prompt 4) pass.
- Measure: write scripts/measure-gas.ts that dry-runs (devInspect or dry run, VERIFY the current SDK call) a verify-only entry for vectors of 500, 1,500, 3,000 and 6,000 points on testnet, and records computation units and storage in contracts/GAS.md with the date. Sui caps computation at 5,000,000 units per transaction (docs.sui.io gas page).
- Decision gate written in contracts/GAS.md:
  - if a 6,000-point run fits under about half the cap: keep option A;
  - else implement option B (fast-forward between obstacle windows using the closed-form jump arc; prove equivalence with the golden vectors plus 10,000 fuzzed logs) and measure again;
  - if long runs still don't fit: option C, verify_chunk with a checkpoint in the Run (max_ticks_per_tx in GameConfig);
  - last resort for the hackathon: option D, a tick cap with points beyond it not credited, shown clearly in the UI.
- Also measure the largest log you can pass as one pure vector<u8> argument (VERIFY the limit) and the event size you emit.

Acceptance criteria: all vectors pass in Move; GAS.md has real measured numbers and the chosen option; nothing is estimated without a measurement.
Commit when green: "feat(contracts): on-chain replay verifier with measured gas".
```

---

## Prompt 7: Move: start_ranked, submit_run, chunks, claims, seasons 🧱

```text
Goal: the player-facing functions.

Create contracts/sources/run.move:
- Run (key only): profile, week, seed, modifier, started_ms, checkpoint fields.
- entry fun start_ranked(cfg, board, profile, r: &Random, clock, ctx): private entry. Sync the week (roll_week, open a new WeeklyBoard week if needed: on a new week draw the seed from a RandomGenerator created here, derive modifier and objective exactly like weekFromSeed in the sim, emit WeekOpened). Draw a value on every path so no branch depends on a random outcome. Check paused and attempts, increment attempts_used, mint the Run to the sender.
- public fun submit_run(cfg, board, profile, run, log, claimed_points, clock, ctx): replay (from the checkpoint if chunks were used), assert points == claimed_points, assert real time now - started_ms >= ticks * 1000 / 60 - 2000, update best, week best (only if run.week == current week), objective_met (+500 to the weekly score once), board top 20, mission progress, season points, emit RunVerified { player, week, points, distance, counters, ticks }, delete the Run.
- public fun verify_chunk(cfg, run, log_part) if prompt 6 chose option C.
- claim_mission, claim_badge_upgrade, roll_season(cfg, board, clock) callable by anyone after a 4-week season ends.
- Admin: pause, queue_params (applies next week), set_badge_art.

Acceptance criteria: tests for: attempts exhausted, wrong owner, late submission (counts for best and missions, not the board), mismatched points abort, too-fast submission abort, week rollover draws a new seed once, the Random function is private entry (compile check), PTB rule documented, golden vectors credited correctly.
Commit when green: "feat(contracts): ranked start, replay submit, claims, seasons".
```

---

## Prompt 8: Testnet deploy script 🚀🧱

```text
Goal: a reproducible testnet publish.

Create scripts/deploy-testnet.sh (set -euo pipefail): switch to testnet, check the balance (point to https://faucet.sui.io), sui move test, publish (VERIFY whether --gas-budget is needed) to deployments/publish.testnet.json, then scripts/extract-ids.ts → deployments/testnet.json { packageId, gameConfigId, weeklyBoardId, registryId, badgeArtId, adminCapId, upgradeCapId, publishedAt }, scripts/init-game.ts (badge art URLs), and print Suiscan and Suivision links. scripts/sync-env.ts writes the game's .env.local and prints the server vars.

Acceptance criteria: a funded address publishes and writes deployments/testnet.json; rerunning publishes a fresh package (expected after a testnet reset).
Commit when green: "feat(scripts): testnet deploy".
```

---

## Prompt 9: SDK 📦

```text
Goal: @lofi/sdk wraps everything the game and server need.

Create in packages/sdk/src:
- ids.ts (load deployments/testnet.json), reads.ts (profile, weekly board top 20, current week info, attempts left), events.ts (typed RunVerified, WeekOpened, ...).
- tx.ts: startRanked(), submitRun(run, log, points), runAgain(prevRun, log, points, claims) = submit + claims + start_ranked LAST (randomness PTB rule), claimMission, claimBadge. A guard throws if anything other than TransferObjects/MergeCoins would follow start_ranked.
- log.ts re-exports the sim codec. verifyLocally(seed, modifier, log) runs @lofi/sim before sending.
- gas.ts: estimate from contracts/GAS.md numbers and show it in testnet SUI.

Acceptance criteria: unit tests for the PTB guard, runAgain ordering, codec, reads with a mocked client.
Commit when green: "feat(sdk): tx builders, reads, codec".
```

---

## Prompt 10: Server: scaffold and wallet sign-in 🖥

```text
Goal: Workers + Hono + D1 with wallet sign-in.

Create: migrations (users, auth_nonces, crews, crew_members, scores(week, address, crew_code, points, run_digest), runs(digest, address, week, seed, modifier, log_hex, points, ticks), share_codes, rate_limits), CORS allow-list, rate limiter, POST /api/auth/nonce, POST /api/auth/verify (verifyPersonalMessageSignature from @mysten/sui/verify, VERIFY options for zkLogin accounts), HMAC sessions (24 h), GET /api/me, PUT /api/profile/name.

Acceptance criteria: tests for valid sign-in with a test keypair, replayed/expired/foreign nonces, tampered tokens, name rules. No sponsor or key handling.
Commit when green: "feat(server): scaffold and wallet sign-in".
```

---

## Prompt 11: Server: indexer, weekly, crew and season boards, ghosts 🖥

```text
Goal: boards and ghosts from chain data only.

Create:
- Cron every 5 minutes: query RunVerified events (VERIFY the event query API), fetch each transaction, read the log argument of submit_run, re-simulate with @lofi/sim (defence in depth) and store runs and scores.
- GET /api/board?scope=week|crew|season&week=&crew= (names joined, short addresses as fallback; the on-chain top 20 is authoritative for the global week board).
- GET /api/ghost/:digest → { seed, modifier, log_hex, points, name }.
- GET /api/week → current week number, modifier, objective, seconds to Monday 00:00 UTC.

Acceptance criteria: tests with a mocked Sui client: indexing is idempotent, re-simulation mismatches are flagged not stored, boards order correctly, crew boards only count members.
Commit when green: "feat(server): indexer, boards, ghosts".
```

---

## Prompt 12: Server: share links, Open Graph, crews, referrals 🖥

```text
Goal: link-based social features.

Create: POST /api/share { digest } → short code; GET /s/:code (HTML with Open Graph and Twitter tags and a static share image, redirects to APP_URL/?ghost=<digest>); crews (create, join by code, leave, limits); referrals (accepted once, never yourself). Escape all user text. Rate limits on all mutating routes.

Acceptance criteria: tests for escaping, limits, referral rules, crew membership.
Commit when green: "feat(server): share links, crews, referrals".
```

---

## Prompt 13: Game shell: layout, device layer, routing 🎮

```text
Goal: the page structure of the canonical mockup.

Create:
- Layout: a white top bar 40 px tall with the Connect Slush pill on the right (x 91–97.5%), and below it the game area at 16:9 on desktop, letterboxed in #CCEDFE; on portrait phones the game area spans the width with the HUD scaled and a controls area below (prompt 23).
- device layer (haptic via navigator.vibrate, share with clipboard fallback, storage, reducedMotion, installPrompt) behind an interface; game code imports only the interface.
- URL params: ?ghost=<digest>, ?crew=<code>, ?ref=<code>, parsed once, then removed with history.replaceState.
- i18n with all copy in en.json; document.title "Lofi's Jump".
- Fonts: @fontsource/fredoka (700) and @fontsource/nunito (800).

Acceptance criteria: layout tests at 360, 768, 1280 and 1920 px; the top bar and game area proportions match the mockup within 2%; wording lint passes.
Commit when green: "feat(game): shell, layout, device layer".
```

---

## Prompt 14: Game scene to the canonical mockup 🎮🎨

```text
Goal: a Phaser scene that renders @lofi/sim exactly like docs/art/runner-gameplay-mockup.jpg. Open the image and compare as you work.

Create apps/game/src/game:
- RunScene.ts: renders only; the sim runs at a fixed 60 Hz in a loop driven by an accumulator (requestAnimationFrame time → whole ticks; cap catch-up at 5 ticks). Interpolate positions for drawing.
- Background exactly per the rules file: sky gradient #B7DFF9 → #CCEDFE, clouds #E1F3FF (parallax 0.1), far peaks #DAF0FE/#C0E3FC (0.2), near peaks #87BBED/#A5CFF6 with snow caps (0.4), falling snow at two depths.
- Trail: snow cap over a faceted ice cliff (#4D8BCE, cracks #266CB2), top edge from (0%, 84%) to (80%, 68%) of the game area: put the playfield in a container rotated about −6° so the trail climbs to the right; physics stays flat.
- Lofi: sprite box x 25–46%, y 38–76% of the game area at rest; map world units so Lofi's 320-unit height equals that sprite's body height; the hitbox is narrower than the sprite.
- Obstacles and snowflakes from the sim: ice-spike clusters, boulder (rolling), owls (flapping), crevasse gaps, snowflakes (sparkle), golden snowflakes.
- Input: Space/Up (press and release), Down; pointer/touch zones (tap = jump, hold = higher, swipe down = duck). Inputs are queued with the tick they apply to and recorded to the input log.
- Effects: near-miss camera shake (off with reduce-motion), stumble and dazed-sit death, day/dusk/night/blizzard tints every 700 m (visual only).

Acceptance criteria: a screenshot test (Playwright) of a fixed seed at tick 600 compared side by side with the mockup in docs/art/compare.png (manual review), no sim code in the scene (lint), 60 fps on a mid-range laptop.
Commit when green: "feat(game): run scene matching the canonical mockup".
```

---

## Prompt 15: HUD and feedback exactly as the mockup 🎮🎨

```text
Goal: the HUD overlay, pixel-faithful to docs/art/runner-gameplay-mockup.jpg (positions are % of the game area; see the rules file).

Create a React overlay (or Phaser UI layer) with:
- Challenge emblem (compass medallion) x 2–7.4%, y 4–14.6%; "WEEKLY CHALLENGE:" label (Nunito 800, ink #0A1622) at x 9%, y 3%; week title (e.g. Blizzard Week) in white Fredoka 700 with an ink outline at y 4.9–8.1%; progress bar x 9–21.5%, y 9.1–11.9% (fill #58C7FE, track #2A6994, white rim, ink outline); progress text (e.g. "3/5 owls dodged") at y 13–15.3%. Practice shows the same panel with a small "Practice" tag.
- Rank chip x 2–12.1%, y 20–27.4% (fill #4791CF, border #336D9F, medal icon, "Week 49" / "rank #17"); hidden until signed in.
- POINTS block right-aligned at 97.4%: "POINTS" label y 3.2–5.9%, number y 7.2–12.3% zero-padded to 5 digits with a comma (04,820), white fill with a thick ink outline; "BEST 12,340" y 13.8–16.3%.
- Weekly Leaderboard button x 85.8–97.5%, y 20.2–27.8% (fill #3C89CB, border #306DA4, highlight #70A8D7, radius 6 px, white bold text) opening the board overlay (prompt 20).
- Floating text "+50 near miss" (with the combo value) centred over Lofi at y 32–35%, #4A6577 with a white outline, rising 6% and fading over 800 ms. Spell it "near miss".
- Milestone every 100 m: the POINTS number flashes white and a chime plays.
- Hint "Space to jump, Down to duck" centred at y 94–96.4% (touch: "Tap to jump, swipe down to duck"), fading out after the first 5 jumps.
- All sizes scale with the game area; text stays crisp (use DOM or high-DPI canvas).

Acceptance criteria: a visual test overlays the HUD on the mockup at 1280×720 and checks each element's box is within 1.5% of the spec; keyboard and screen-reader labels exist; wording lint passes.
Commit when green: "feat(game): HUD matching the canonical mockup".
```

---

## Prompt 16: Practice mode and offline PWA 🎮

```text
Goal: play with no wallet and no network.

Create:
- Practice: random seed (crypto.getRandomValues) or this week's course if its seed is cached; results stay local (practice best in storage); clear "Practice" tag; instant restart on Space/tap.
- PWA: manifest (name "Lofi's Jump", theme #B7DFF9, icons), a service worker that precaches the app and art, never caches /api; offline banner; the game starts offline after one visit.
- Ghost replay in practice: load a cached ghost log and draw a translucent Lofi.

Acceptance criteria: Playwright test with the network offline after first load: practice starts and restarts; Lighthouse PWA installable.
Commit when green: "feat(game): practice mode and offline PWA".
```

---

## Prompt 17: Wallet connect, sign-in and testnet SUI onboarding 🎮

```text
Goal: the Connect Slush pill works on desktop and phones.

Create chain/dappkit.ts (createDAppKit testnet, SuiGrpcClient, Slush built in, burner wallet only in dev with VITE_BURNER_WALLET=true), the connect modal from the pill, sign-in (nonce → signPersonalMessage → verify → session), address-change and wrong-network handling, Open in Slush (https://my.slush.app/browse/<APP_URL>, VERIFY whether the nested URL must be encoded) when no wallet is found on a phone or the popup fails, a Get testnet SUI screen (copy address, https://faucet.sui.io, balance polling, cost per ranked run from contracts/GAS.md), and create_profile.

Acceptance criteria: unit tests with a mocked dAppKit; docs/wallet-spike.md records real-device results for Slush extension, web wallet popup (desktop and phones) and Open in Slush. The pill shows the short address once connected.
Commit when green: "feat(game): wallet connect, sign-in, onboarding".
```

---

## Prompt 18: Ranked flow: start, play, save, run again 🎮

```text
Goal: two approvals per ranked run, one with Run again.

Create game/rankedFlow.ts:
- Ranked button (and Space on the challenge card) → startRanked → read the Run (seed, modifier) → countdown 3-2-1 → run the sim with the recorded log.
- On death: verifyLocally, then show the result (prompt 19) with Save score on-chain (submitRun) and Run again (runAgain batch).
- Pending saves: if offline or the wallet is closed, keep { runId, log, points } in storage and show "Save before Monday 00:00 UTC"; retry on reconnect.
- Errors: rejected approval (calm, nothing changed), points mismatch abort (report a bug with the seed and log), too-fast abort, attempts exhausted (show the next reset).
- Never send a transaction per jump.

Acceptance criteria: tests with a mocked chain for every path; a manual testnet run recorded in docs/test-matrix.md.
Commit when green: "feat(game): ranked flow with replay submit".
```

---

## Prompt 19: Run over, challenge card, missions, badge, streak 🎮🎨

```text
Goal: the meta screens in the mockup's style (see docs/art/runner-ui-result.jpg).

Create:
- RunOver: white rounded card with an ink outline over the dimmed scene: "RUN OVER", big outlined points, breakdown (distance, obstacles, near misses, snowflakes), the So close line ("So close! 120 pts from your week best" when within 5% of the week best), week rank, objective progress, buttons Run again (Space), Save score on-chain, Share ghost, Share on X, in the blue button style. Lofi sits dazed on the left.
- Challenge card: this week's modifier and objective, attempts left, countdown to Monday 00:00 UTC.
- Missions (3 weekly, claim → +1 attempt), weekly streak with freeze, badge tier progress and claim.

Acceptance criteria: component tests for the So close rule, attempts display and claims; screenshots reviewed against docs/art.
Commit when green: "feat(game): run over and meta screens".
```

---

## Prompt 20: Weekly leaderboard overlay 🎮

```text
Goal: the Weekly Leaderboard button opens the board (see docs/art/runner-ui-weekly-board.jpg).

Create: a white rounded panel with ink outline: title "Weekly Leaderboard · Week N", modifier chip, "resets Monday 00:00 UTC", tabs This week / Crew / Season, podium with three Lofi heads in red, blue and gold scarves, rows 4–10 with name or short address, points, a snowflake icon when the objective was met, Race ghost buttons, a pinned own row with the real rank, footer "replay-verified on Sui testnet". Data: on-chain top 20 for the week, the server for names, crews and seasons.

Acceptance criteria: tests for pinning, ties, empty states; Escape closes; works at mobile widths.
Commit when green: "feat(game): weekly leaderboard overlay".
```

---

## Prompt 21: Ghosts, share links and the X share card 🎮

```text
Goal: social loops.

Create: Race ghost (fetch /api/ghost/:digest, replay its log on its seed with a translucent Lofi and a name tag), Share ghost (POST /api/share → /s/<code>, Web Share or copy), Share on X (twitter.com/intent/tweet, VERIFY current URL) and a share image drawn on a canvas in the style of docs/art/runner-share-card.jpg (title, points, week, rank, Race my ghost), crews UI, referral handling.

Acceptance criteria: a ghost replay matches the original run's points exactly; share fallback works without navigator.share.
Commit when green: "feat(game): ghosts, share links, X card".
```

---

## Prompt 22: Placeholder art and audio matching the mockup 🎨

```text
Goal: original placeholder art that matches docs/art/runner-gameplay-mockup.jpg (style, palette, proportions). Use the images in docs/art as references. Do not copy official Lofi art.

Create in apps/game/public/art (SVG first, rasterised by a script to PNG atlases):
- lofi-run (6 frames), lofi-jump-up, lofi-jump-down, lofi-duck (4), lofi-stumble, lofi-dazed: white shaggy fur, blue face/hands/feet #5192D8, red scarf #A93B35, ink outline #0A1622.
- owl-flap (4), owl-glide; spikes 1–6; boulder; crevasse edges; snowflake, golden snowflake; clouds; far and near mountain layers; cliff tiles; snow particles; challenge emblem; medal icon.
- Audio: jump, land, near miss, milestone chime, snowflake, crash, short loop.
- ASSETS.md with sources and licences, and the note that Lofi is the Lofi team's IP.

Acceptance criteria: the scene with placeholders is reviewed next to the mockup; initial payload under 3 MB.
Commit when green: "feat(art): placeholder art and audio in the mockup style".
```

---

## Prompt 23: Mobile layout, accessibility and polish 🎮

```text
Goal: phones and accessibility (see docs/art/runner-ui-mobile.jpg).

Do: portrait layout with the same HUD scaled, game area in the middle, big Jump (hold = higher) and Duck buttons at the bottom in the blue button style, hint "Tap to jump, swipe down to duck"; landscape phones use the desktop layout with touch zones. Input latency under one tick. Settings: sound, music, vibration, reduce motion, high-contrast HUD. aria-live for results. Pause on visibilitychange. 60 fps on a mid-range Android.

Acceptance criteria: works from 320 px to 1920 px; Lighthouse accessibility ≥ 90; manual phone test recorded.
Commit when green: "feat(game): mobile layout, accessibility, polish".
```

---

## Prompt 24: E2E, equivalence fuzzing and CI 🧪

```text
Goal: confidence.

Create: Playwright E2E with the burner wallet on testnet (connect, sign in, profile, ranked run with a scripted log, save, run again, board shows the player, ghost race); a nightly job that fuzzes 10,000 random logs through @lofi/sim and the Move verifier (via sui move test vectors) and fails on any mismatch; CI with typecheck, lint, wording, unit tests, sui move test, mock-chain E2E; docs/test-matrix.md for devices and wallets.

Acceptance criteria: CI green; the fuzz job finds no mismatch.
Commit when green: "test: e2e, equivalence fuzzing, CI".
```

---

## Prompt 25: Deploy, demo seed, docs and submission 🚀🎬

```text
Goal: everything judges see.

Do: follow browser-deployment-guide.md (copy to docs/) to deploy server and frontend; scripts/seed-demo.ts creates throwaway test players with verified runs and crews (never presented as real activity); README for judges with the canonical mockup at the top, Try it in 2 minutes (practice offline → connect Slush → testnet SUI → ranked run → save → check the replay transaction on Suiscan), the replay design and the measured gas table, the testnet Package ID; docs/submission.md for CLAY Hackathon III (title, description, 1:1 logo, public repo, 3–5 minute video, optional website, docs, Package ID); docs/demo-script.md.

Acceptance criteria: a fresh clone reaches a working local run from the README; the deployed game works on desktop and phone.
Commit when green: "docs: deploy, demo seed, judge docs".
```

---

## Fix-it template

```text
Something is wrong: <what you saw, exact error text or screenshot>.
1. Reproduce it and name the command, test or page.
2. Find the root cause. If it is a TS/Move sim mismatch, find the first tick where states differ (write a diff tool if needed).
3. Check official docs for any API (docs.sui.io, sdk.mystenlabs.com, MDN, Cloudflare) and quote the line.
4. Add a failing test, then fix.
5. Run pnpm typecheck && pnpm test && pnpm lint:wording (and sui move test if contracts changed; regenerate golden vectors if params changed).
6. Summarise cause, fix and follow-up risks.
Follow .cursor/rules/lofi-jump.mdc. Change as little as possible. Ask before adding dependencies.
```

---

## Review template (run after prompts 6, 9, 15 and 25)

```text
Review the work since the last review as a strict senior engineer. Don't change code yet: list findings with severity (blocker/major/minor), file:line and a fix.
Check against .cursor/rules/lofi-jump.mdc and the spec:
- Determinism: integer-only sim, no floats/Date/Math.random, fixed tick, one parameter table, golden vectors current, TS and Move identical.
- Randomness: &Random only in private entry start_ranked, generator created inside, no branch on random outcomes, nothing after it in a PTB except TransferObjects/MergeCoins.
- Replay: points recomputed on chain, claimed points asserted, real-time check, week boundary Monday 00:00 UTC, late runs don't touch an old board, gas measured and within the cap.
- Weekly rules: attempts, objective bonus once, streak and freezes, missions, seasons, badge thresholds.
- Sign-in and custody: single-use nonce, verified signature, HMAC sessions, no keys in app code, no sponsorship.
- Visual: the scene and HUD match docs/art/runner-gameplay-mockup.jpg (positions, colours, fonts); "near miss" spelled right; tab title "Lofi's Jump".
- Web: CORS allow-list, rate limits, HTML escaping, CSP, no COOP same-origin.
- Wording and ethics: no gambling or finance words, practice is free and unlimited, no prizes.
List anything unverified.
```
