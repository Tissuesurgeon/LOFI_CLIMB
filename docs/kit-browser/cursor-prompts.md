# Lofi's Climb: Cursor Agent prompts (build order)

Paste these one at a time into **Cursor Agent mode**, from the repo root, with `.cursor/rules/lofi-climb.mdc` in place. Wait for each prompt to finish green before starting the next. Every prompt is self-contained: it restates what it needs. If something fails, use the **Fix-it prompt** at the end. After prompts 6, 10, 16 and 25, run the **Review prompt**.

Telegram was dropped on Dec 2, 2026: this is a plain browser game, so there are no Telegram prompts.

Legend: 🧱 contracts · 📦 SDK · 🖥 server · 🎮 game · 🚀 deploy · 🧪 test

---

## Prompt 1: Monorepo scaffold 🧱📦🖥🎮

```text
Goal: create the Lofi's Climb monorepo skeleton exactly as described in .cursor/rules/lofi-climb.mdc.

Create:
- package.json (private, "packageManager": "pnpm@<current>", scripts: build, test, typecheck, lint, lint:wording, format), pnpm-workspace.yaml (apps/*, packages/*), .nvmrc (Node LTS), .gitignore (node_modules, .wrangler, .env*, !.env.example, deployments/*.local.json, apps/*/dist), .editorconfig, .prettierrc, tsconfig.base.json (strict, ES2022, moduleResolution bundler).
- contracts/ (empty Move package placeholder dir with README.md: "filled in prompt 2").
- packages/sdk/ (package.json name @lofi/sdk, tsconfig, src/index.ts exporting VERSION, vitest config, one passing test).
- apps/game/ (Vite + React + TypeScript template; add phaser dependency; src/main.tsx renders "Lofi's Climb"; src/i18n/en.json with {"title": "Lofi's Climb"}).
- apps/server/ (Cloudflare Workers + Hono; src/index.ts with GET /health -> {ok:true}; wrangler.toml with name lofi-climb-server, compatibility_date today, [vars] NETWORK="testnet"; vitest test for /health).
- scripts/check-wording.ts: loads apps/game/src/i18n/en.json, fails (exit 1) if any value matches the banned words from the rules file (case-insensitive, whole word), or if "SUI" appears in copy without "testnet" before it. Wire it to the root "lint:wording" script.
- deployments/.gitkeep, docs/.gitkeep, .env.example files for apps/game (VITE_API_URL, VITE_NETWORK=testnet, VITE_APP_URL, VITE_FAUCET_URL=https://faucet.sui.io, VITE_BURNER_WALLET=false, plus the VITE_ deployment IDs) and apps/server (SESSION_SECRET, PACKAGE_ID, GAME_CONFIG_ID, LEADERBOARD_ID, REGISTRY_ID, APP_URL, ALLOWED_ORIGINS). There are no sponsorship or Enoki variables: players pay their own testnet gas.
- LICENSE (MIT), README.md stub.

Acceptance criteria:
- pnpm install && pnpm -r build && pnpm -r test && pnpm lint:wording all pass.
- No secrets committed. Only .env.example files.

Commands to run and check: pnpm install; pnpm -r build; pnpm -r test; pnpm lint:wording.
Commit when green: "chore: scaffold monorepo".
```

---

## Prompt 2: Move package: config, admin, profile, badge, registry 🧱

```text
Goal: create the Sui Move package contracts/ (package name lofi_climb, Move 2024 edition) with the base objects.

Create:
- contracts/Move.toml (edition = "2024"; depend on the Sui framework the way the current Sui docs show for this CLI version. Add // VERIFY if unsure).
- contracts/sources/config.move: module lofi_climb::config with
  - public struct GameConfig has key { id, risk_bps: vector<u64>, points: vector<u64>, gold_one_in: u64, base_runs: u8, max_bonus_runs: u8, season: u64, season_start_ms: u64, paused: bool, queued_risk_bps: Option<vector<u64>>, queued_points: Option<vector<u64>> }
  - public struct AdminCap has key, store { id }
  - fun init(ctx): share GameConfig with risk_bps [100,200,300,400,500,700,900,1200,1500,1900,2500,3300,4500,6000,7500], points [10,12,14,16,20,24,30,36,44,54,66,80,100,125,200], gold_one_in 20, base_runs 3, max_bonus_runs 3, season 0, season_start_ms 0, paused false. Transfer AdminCap to the sender.
  - public(package) getters for every field. Constants DAY_MS = 86_400_000, WEEK_MS = 604_800_000, MAX_LEDGE = 15.
  - Error constants with #[error] annotations if supported, else u64 codes: EPaused, EDailyLimit, ERunOver, EWrongProfile, ENoUpgrade, ENotDone, EAlreadyClaimed, ESeasonNotOver, EBadOdds, EProfileExists.
- contracts/sources/profile.move: module lofi_climb::profile with
  - public struct Profile has key (NO store: soulbound) { id, owner: address, best_altitude: u64, best_ledge: u8, tier: u8, image_url: String, season: u64, season_altitude: u64, day: u64, runs_today: u8, bonus_runs: u8, streak: Streak, missions: vector<Mission> }
  - public struct Streak has store, copy, drop { count: u16, last_day: u64, freezes: u8 }
  - public struct Mission has store, copy, drop { kind: u8, target: u64, progress: u64, claimed: bool }
  - public struct Registry has key { id, profiles: Table<address, ID> } shared in init.
  - public fun create_profile(registry: &mut Registry, art: &BadgeArt, clock: &Clock, ctx): mints a Profile at tier 0 with image_url = art tier 0 URL, records it in the registry (abort EProfileExists if the sender already has one), transfers it to the sender (transfer::transfer, because the type has no store). Emits ProfileCreated { profile, owner }.
  - public(package) mutators that later modules need. Keep fields private to the module.
- contracts/sources/badge.move: module lofi_climb::badge with a one-time witness, BadgeArt has key { id, urls: vector<String> } (3 URLs) shared in init, and a Display<Profile> created with a Publisher (fields name "Lofi's Climb badge", image_url "{image_url}", description "Best altitude {best_altitude} m", tier "{tier}"). Follow the current sui::display API (VERIFY against docs.sui.io). Admin fun set_badge_art(_: &AdminCap, art: &mut BadgeArt, urls: vector<String>).
- Events in contracts/sources/events.move (public(package) emit helpers): ProfileCreated, RunStarted, Climbed, RunEnded, BadgeUpgraded, StreakUpdated, MissionClaimed, SeasonRolled, Paused, OddsQueued.

Acceptance criteria:
- cd contracts && sui move build succeeds with no warnings you can reasonably fix.
- A test in contracts/tests/profile_tests.move creates a profile with test_scenario and checks tier 0, and checks that a second create_profile from the same address aborts with EProfileExists.

Commands: cd contracts && sui move build && sui move test.
Commit when green: "feat(contracts): config, admin, profile, badge, registry".
```

---

## Prompt 3: Move: runs, daily limit, streaks, missions 🧱

```text
Goal: add runs with an on-chain daily limit (Clock 0x6), streaks with freezes, and deterministic daily missions.

Create or modify:
- contracts/sources/missions.move: module lofi_climb::missions
  - Mission kinds: 0 CLIMB_LEDGES (target 30), 1 CASH_OUT_AT_LEDGE (cash out at ledge >= 6, target 1), 2 GOLDEN_LEDGE (target 1), 3 BANK_ALTITUDE (target 300), 4 NEAR_BEST (cash out within 1 ledge of best, target 1).
  - public(package) fun for_day(day: u64): vector<Mission>: deterministically picks 3 distinct kinds from the pool using day (for example rotate by day % 5), so everyone gets the same 3 missions that day.
  - public(package) fun record(missions: &mut vector<Mission>, ledges_climbed: u64, cash_ledge: u8, banked: u64, golden_hits: u8, near_best: bool).
- contracts/sources/run.move: module lofi_climb::run
  - public struct Run has key, store { id, profile: ID, season: u64, ledge: u8, altitude: u64, alive: bool, golden_hits: u8, second_chance: bool }   (store so a one-tap PTB can TransferObjects it; it is bound to a profile so transferring it is harmless)
  - public fun start_run(cfg: &GameConfig, p: &mut Profile, clock: &Clock, ctx): Run
    - abort EPaused if paused
    - today = clock.timestamp_ms() / DAY_MS; if today != p.day then roll_day(cfg, p, today)
    - assert runs_today < base_runs + bonus_runs (EDailyLimit); increment runs_today
    - second_chance = false for the MVP (Lucky Mitten is a stretch goal; leave a // STRETCH note)
    - emit RunStarted { profile, runs_left }
  - fun roll_day(cfg, p, today): exactly the spec logic.
    - if last_day + 1 == today, count += 1
    - else if last_day + 2 == today && freezes > 0, freezes -= 1 and count += 1
    - else count = 1
    - if count % 7 == 0 && freezes < 2, freezes += 1
    - set last_day, day and runs_today = 0; bonus_runs = if count >= 3 { 1 } else { 0 }; missions = missions::for_day(today)
    - emit StreakUpdated
  - public fun claim_mission(cfg: &GameConfig, p: &mut Profile, idx: u64): assert not claimed and progress >= target (ENotDone/EAlreadyClaimed), set claimed, and bonus_runs += 1 if bonus_runs < max_bonus_runs. Emit MissionClaimed.

Acceptance criteria:
- Unit tests (contracts/tests/run_tests.move) using sui::clock::create_for_testing and clock.set_for_testing / increment_for_testing:
  - 3 runs allowed on day 1 and the 4th aborts EDailyLimit.
  - The next day resets the runs.
  - Streak 1→2→3 gives bonus_runs 1 on day 3.
  - A 1-day gap with a freeze keeps the streak. Without a freeze it resets to 1.
  - On day 7 a freeze is earned, capped at 2.
  - claim_mission adds a bonus run and is capped.
  - for_day returns 3 distinct kinds and is deterministic.

Commands: cd contracts && sui move test.
Commit when green: "feat(contracts): runs, daily limit, streaks, missions".
```

---

## Prompt 4: Move: climb with sui::random 🧱

```text
Goal: implement the core climb step using Sui on-chain randomness, following docs.sui.io "On-chain randomness" exactly.

In contracts/sources/run.move add:
- public(package) fun resolve_step(risk_bps: u64, points: u64, roll: u64, gold_roll: u64, second_chance: bool): (bool /*avalanche*/, bool /*saved*/, bool /*golden*/, u64 /*points_added*/)
  - PURE function, so it can be unit tested deterministically.
  - avalanche = roll < risk_bps. saved = avalanche && second_chance. golden = !avalanche && gold_roll == 0. points_added = if golden { points * 3 } else if avalanche { 0 } else { points }.
- entry fun climb(cfg: &GameConfig, run: &mut Run, r: &Random, ctx: &mut TxContext)   <- PRIVATE entry, NOT public
  - assert run.alive && run.ledge < MAX_LEDGE (ERunOver)
  - let mut g = random::new_generator(r, ctx); draw roll = g.generate_u64_in_range(0, 9_999) AND gold = g.generate_u64_in_range(0, cfg.gold_one_in - 1) on EVERY path, before branching
  - apply resolve_step using risk_bps[(run.ledge as u64)] and points[(run.ledge as u64)]
  - avalanche && !saved: alive = false. saved: second_chance = false and the ledge is unchanged. Otherwise: ledge += 1, altitude += points_added, golden_hits += 1 if golden.
  - every branch only writes fields and emits exactly one Climbed { run, ledge, altitude, avalanche, saved, golden } event. No object creation or deletion in any branch (gas parity).
- Add a module doc comment explaining: private entry (anti abort-filtering), local generator, PTB rule (only TransferObjects/MergeCoins after a Random call), gas parity.

Acceptance criteria:
- sui move build passes. grep confirms there is no "public fun" or "public entry fun" anywhere in the package with a &Random parameter.
- Unit tests for resolve_step cover boundaries: roll == risk-1 is an avalanche, roll == risk is safe, gold 0 triples, a save keeps the ledge.

Commands: cd contracts && sui move build && sui move test && grep -rn "Random" sources/.
Commit when green: "feat(contracts): climb with on-chain randomness".
```

---

## Prompt 5: Move: cash out, leaderboard, badge upgrade, seasons, admin 🧱

```text
Goal: finish the game logic.

Create or modify:
- contracts/sources/leaderboard.move: public struct Leaderboard has key { id, season: u64, top: vector<Entry> } shared in init. public struct Entry has store, copy, drop { player: address, altitude: u64, ledge: u8 }.
  - public(package) fun submit(lb, player, altitude, ledge): keeps the top 10 sorted descending, with one entry per player (their best), and skips altitude 0.
  - public fun roll_season(cfg: &mut GameConfig, lb: &mut Leaderboard, clock: &Clock): anyone can call. Assert now >= season_start_ms + WEEK_MS (ESeasonNotOver), except when season_start_ms == 0 (first call starts season 1). Emit SeasonRolled { season, top10, odds_hash }, clear top, set the season and season_start_ms = now, and apply queued odds if present (then clear the queue).
- In run.move: public fun cash_out(cfg: &GameConfig, run: Run, p: &mut Profile, lb: &mut Leaderboard, clock: &Clock, ctx)
  - unpack and delete the Run; assert run.profile == object::id(p) (EWrongProfile)
  - banked = alive ? altitude : 0. near_best = p.best_ledge > 0 && ledge + 1 == p.best_ledge.
  - update best_altitude/best_ledge if banked is higher; missions::record(...)
  - if run.season == cfg.season: season_altitude += banked and leaderboard::submit
  - if the Profile's season differs from cfg.season, reset season_altitude first
  - emit RunEnded { profile, ledge, banked, avalanche: !alive, near_best }
  - leave a // STRETCH: loot::mint_chest hook comment (no chests in the MVP)
- In profile.move or badge.move: public fun claim_badge_upgrade(art: &BadgeArt, p: &mut Profile): next = best >= 500 ? 2 : best >= 200 ? 1 : 0; assert next > tier (ENoUpgrade); set tier and image_url; emit BadgeUpgraded.
- Admin (AdminCap): pause(cfg, bool) emits Paused. queue_odds(cfg, risk_bps, points) validates 15 entries, risk 0..10000 and non-decreasing risk (EBadOdds), stores them as queued and emits OddsQueued. They apply only at roll_season.

Acceptance criteria (tests in contracts/tests/game_tests.move):
- cash_out after an avalanche banks 0. A live run banks its altitude.
- near_best is true exactly when the ledge is 1 below the best ledge.
- The leaderboard keeps 10 sorted entries, one per player.
- roll_season aborts before 7 days and works after, and queued odds apply only at the roll.
- The badge upgrades at 200 and 500, and a second claim at the same tier aborts.
- A run from an old season gets no leaderboard credit.

Commands: cd contracts && sui move test.
Commit when green: "feat(contracts): cash out, leaderboard, badge upgrade, seasons, admin".
```

---

## Prompt 6: Move unit tests, including randomness 🧪🧱

```text
Goal: a thorough Move test suite, including tests that exercise sui::random.

Create contracts/tests/random_tests.move:
- Set up Random the way the Sui framework tests do: in a test_scenario started by @0x0, call sui::random::create_for_testing(ctx). In the next tx (still @0x0) take the shared Random and call sui::random::update_randomness_state_for_testing(&mut random, 0, <32 random bytes>, ctx). Then switch to the player address. VERIFY the exact signatures in crates/sui-framework/packages/sui-framework/sources/random.move and adapt.
- Test: start_run, then call climb repeatedly in separate txs until the run ends or reaches ledge 15. Assert the invariants: ledge never exceeds 15; altitude equals the sum of points with golden multipliers; climbing a dead run aborts ERunOver.
- Statistical smoke test: using the pure resolve_step with rolls from sui::random::new_generator_for_testing() (test_only), simulate 2,000 single-step rolls at ledge 10 (risk 1900 bps). Assert the avalanche count is within a wide band (e.g. 280..480). Document that this checks wiring, not exact odds.
- Gas measurement (players pay their own gas now, so this matters): document in contracts/GAS.md how to measure gas on testnet (VERIFY the current CLI flags, e.g. a dry run of each call). Record the gas used for create_profile, start_run + climb, climb (safe, golden, avalanche branches: they must be about equal), cash_out and cash_out + claims. Compute the cost of a typical run (start + ~8 climbs + cash out) in testnet SUI. These numbers fill GAS_PER_STEP_MIST in @lofi/sdk (prompt 8) and the onboarding copy.
- An end-to-end flow test: create_profile → start_run → climb x N → cash_out → claim_mission → claim_badge_upgrade, with the Clock advanced across days, plus roll_season after 7 days.

Also add contracts/README.md explaining each module, object and entry function, and the randomness security rules.

Acceptance criteria: sui move test passes with all tests listed, and test coverage of every public/entry function in the package (list them in the README with the test that covers each).
Commands: cd contracts && sui move test.
Commit when green: "test(contracts): randomness and full-flow tests".
```

---

## Prompt 7: Testnet deploy script and deployments JSON 🚀🧱

```text
Goal: a reproducible, re-runnable testnet deploy (testnet can be reset at any time).

Create:
- scripts/deploy-testnet.sh (bash, set -euo pipefail):
  1. sui client switch --env testnet; print sui client active-env and active-address
  2. check the balance (sui client balance); if it's too low, print "Get test SUI at https://faucet.sui.io (select Testnet)" and exit 1
  3. (cd contracts && sui move test && sui client publish --json > ../deployments/publish.testnet.json). VERIFY whether the current CLI needs --gas-budget.
  4. pnpm tsx scripts/extract-ids.ts
  5. pnpm tsx scripts/init-game.ts
  6. print a summary with the Suiscan link https://suiscan.xyz/testnet/object/<PACKAGE_ID> and the Suivision link https://testnet.suivision.xyz/package/<PACKAGE_ID>
  7. print a reminder: "Run scripts/sync-env.ts, redeploy the server vars and the game (new PACKAGE_ID etc.). Players need testnet SUI again only if a testnet reset wiped balances."
- scripts/extract-ids.ts: parse publish.testnet.json objectChanges and write deployments/testnet.json { network:"testnet", packageId, gameConfigId, leaderboardId, registryId, badgeArtId, adminCapId, publisherId, upgradeCapId, publishedAt (ISO) }. Fail loudly if any ID is missing.
- scripts/init-game.ts: using the active CLI keystore address (or ADMIN_SECRET_KEY from env), call set_badge_art with 3 URLs (APP_URL + /badges/{0,1,2}.png) and roll_season once to start season 1. Use @lofi/sdk once it exists; until then use @mysten/sui directly.
- scripts/sync-env.ts: write apps/game/.env.local (VITE_*) and print the wrangler secret/vars commands for apps/server from deployments/testnet.json.

Acceptance criteria:
- Running ./scripts/deploy-testnet.sh on a funded testnet address publishes, writes deployments/testnet.json and initialises season 1.
- Re-running publishes a fresh package (documented as expected after a reset).
- Commit deployments/testnet.json (public IDs only).

Commands: chmod +x scripts/deploy-testnet.sh && ./scripts/deploy-testnet.sh && cat deployments/testnet.json.
Commit when green: "feat(scripts): reproducible testnet deploy".
```

---

## Prompt 8: TypeScript SDK (@lofi/sdk) 📦

```text
Goal: the shared TypeScript SDK used by the game, the server and the scripts.

Create in packages/sdk/src:
- ids.ts: loadDeployment() that reads JSON shaped like deployments/testnet.json (passed in, not fs, so it works in the browser and Workers). Export type Deployment.
- odds.ts: RISK_BPS, POINTS, GOLD_ONE_IN, BASE_RUNS, MAX_BONUS_RUNS, DAY_MS, WEEK_MS and TIERS (mirror the Move constants). Helpers: survivalTo(ledge), bankedIfStop(ledge), expectedValue(ledge), riskAt(ledge). A test asserts these match a fixture generated from contracts/sources/config.move by scripts/gen-odds-fixture.ts (parse the vectors from the source).
- client.ts: makeSuiClient(network="testnet") using the client that the current @mysten/sui docs recommend, with a VERIFY comment.
- tx.ts: builders returning Transaction:
  - createProfile(dep)
  - startAndClimb(dep, profileId, sender): start_run then climb(run, tx.object.random()) then tx.transferObjects([run], sender). Only TransferObjects after the Random call. Sender = the player's connected address; the player pays the gas (no gas owner override, no sponsorship).
  - climb(dep, runId)
  - cashOut(dep, runId, profileId)
  - claimMission(dep, profileId, idx)
  - claimBadge(dep, profileId)
  - rollSeason(dep)
  - Use tx.object.clock() and tx.object.random().
- events.ts: typed parsers for Climbed, RunEnded, RunStarted, BadgeUpgraded, StreakUpdated, MissionClaimed, SeasonRolled from transaction effects/events.
- reads.ts: getProfile(client, address) (find the owned Profile), getActiveRun(client, address), getLeaderboard(client, dep), getConfig(client, dep).
- nearMiss.ts: isNearMiss(ledge, bestLedge) and copy keys (no banned words).
- batch.ts: safe batching builders (the player signs and pays each one):
  - restartAndClimb(dep, profileId, sender, finishedRunId?): optionally cash_out(finished run) → start_run → climb(random) → transferObjects([run], sender). One wallet approval for "Climb again".
  - cashOutAndClaim(dep, runId, profileId, { missionIdxs, badge }): cash_out → claim_mission × n → claim_badge_upgrade. No randomness, so claims can share the transaction.
  - Every later climb stays its own transaction: climb(dep, runId).
- ptbGuard.ts: assertRandomSafe(tx) is a dev/test-time check that throws if any command after a MoveCall to run::climb is not TransferObjects/MergeCoins, or if a PTB contains more than one climb. Run it on every builder in tests.
- gas.ts: GAS_PER_STEP_MIST (filled from the gas measured in prompt 6) and estimateRunCost(ledges) → MIST and a testnet SUI string, used by onboarding copy.

Acceptance criteria:
- vitest unit tests for odds, nearMiss, ptbGuard (accepts restartAndClimb and climb; rejects a PTB with two climbs or a MoveCall after climb), gas estimate, and the command order of every builder.
- pnpm --filter @lofi/sdk build && pnpm --filter @lofi/sdk test pass. ESM output works in the browser and Workers (no Node-only imports).

Commands: pnpm --filter @lofi/sdk test && pnpm --filter @lofi/sdk build.
Commit when green: "feat(sdk): tx builders, safe batching, reads, events, odds, gas estimate".
```

---

## Prompt 9: Server scaffold (Workers + Hono + D1) 🖥

```text
Goal: the backend skeleton on Cloudflare Workers. It never builds, signs or pays for transactions.

Create in apps/server:
- wrangler.toml: D1 binding DB, a cron trigger every 15 minutes ("*/15 * * * *") for indexing, [vars] NETWORK="testnet", APP_URL, ALLOWED_ORIGINS. Secrets are documented only: SESSION_SECRET. Deployment IDs are vars. No sponsorship secrets exist.
- migrations/0001_init.sql:
  - users(address PK, display_name UNIQUE NULL, profile_id, created_at, last_played_day, referral_code UNIQUE, referred_by)
  - auth_nonces(nonce PK, address, expires_at, used INTEGER)
  - crews(code PK, name, owner_address, created_at)
  - crew_members(code, address, joined_at, PRIMARY KEY(code, address))
  - scores(season, address, crew_code TEXT NOT NULL DEFAULT '', best_altitude, best_ledge, updated_at, PRIMARY KEY(season, address, crew_code))   (crew_code '' means global)
  - runs(run_id PK, address, path_json, banked, ledge, digest UNIQUE, created_at)   (ghost paths)
  - share_codes(code PK, kind, ref, created_at)
  - rate_limits(key PK, window_start, count)
- src/env.ts (typed Env), src/db.ts (tiny query helpers), src/index.ts (Hono app: /health, route modules mounted under /api, an HTML route under /s, and a scheduled() handler stub).
- CORS: allow only the origins in ALLOWED_ORIGINS (and localhost in dev). Never "*".
- src/ratelimit.ts: a small D1-backed limiter used by later prompts.
- vitest with the Workers test pool if available (VERIFY current Cloudflare testing docs), else plain Hono app.request tests with a fake D1.

Acceptance criteria: pnpm --filter server test passes; wrangler dev serves /health; the migration applies locally (wrangler d1 migrations apply DB --local); a request from a disallowed origin gets no CORS headers.
Commands: pnpm --filter server test; pnpm --filter server exec wrangler d1 migrations apply DB --local.
Commit when green: "feat(server): workers + hono + d1 scaffold".
```

---

## Prompt 10: Wallet sign-in (nonce, signature, session) 🖥🔑

```text
Goal: sign players in by a wallet signature (sign-in-with-Sui style). The server learns only which address is signed in. It never holds keys and never pays gas.

Create in apps/server/src/routes and src/auth:
- POST /api/auth/nonce { address }:
  - Validate the address format, rate limit 10/min per IP and per address.
  - Create a single-use nonce (16 random bytes, base64url), valid for 10 minutes, stored in auth_nonces.
  - Return { nonce, message } where the message is built ONLY on the server:
    "Lofi's Climb wants you to sign in with your Sui account.\n\nDomain: <APP_HOST>\nAddress: <address>\nNetwork: sui:testnet\nNonce: <nonce>\nIssued at: <ISO>\nExpires at: <ISO>"
- POST /api/auth/verify { nonce, signature }:
  - Load the nonce. Reject if it's missing, used or expired.
  - Rebuild the same message, then verify with verifyPersonalMessageSignature from @mysten/sui/verify, passing the expected address. VERIFY the exact import path and options in the current SDK docs. Slush social-login accounts are zkLogin accounts, and verifying those may need a Sui client passed to the verifier: test with a zkLogin account and document the result.
  - Mark the nonce used, upsert users(address), and generate a referral_code if missing.
  - Return { session, address, displayName } where session is a token signed with HMAC-SHA256 through WebCrypto using SESSION_SECRET (payload { address, exp: now + 24 h }).
- Middleware requireSession: reads "Authorization: Bearer <session>", verifies the HMAC in constant time and the expiry, and sets c.var.address. The address always comes from the session, never from the request body.
- GET /api/me (requireSession): { address, displayName, profileId | null, referralCode }.
- PUT /api/profile/name { name } (requireSession): 3 to 16 characters of [A-Za-z0-9 _-], unique, trimmed, checked against a small blocklist. Rate limit 5/hour.
- Migration 0002 if you need extra columns.

Acceptance criteria (vitest):
- A valid signature from a TEST-ONLY Ed25519Keypair (test fixtures only; never in app code) signs in.
- These are rejected: a wrong signer, an expired nonce, a reused nonce, a tampered message, a nonce issued for another address.
- Session tokens round-trip, and expired or tampered tokens get 401 with no details.
- Names: duplicates, bad characters and bad lengths are rejected.
- grep shows no "sponsor", "enoki", private-key handling or "secret key" in apps/server/src.
- A live smoke script scripts/smoke-signin.ts (testnet): uses TEST_PLAYER_SECRET_KEY (a throwaway testnet key funded at https://faucet.sui.io, kept in .env.local, never committed) to sign in against a local server and print the session address.

Commands: pnpm --filter server test; pnpm --filter server exec wrangler d1 migrations apply DB --local; pnpm tsx scripts/smoke-signin.ts.
Commit when green: "feat(server): wallet sign-in with nonce, signature check and sessions".
```

---

## Prompt 11: Run reports, indexer, leaderboards 🖥📊

```text
Goal: turn on-chain events into leaderboards and ghost paths. Only chain data counts.

Create in apps/server/src:
- POST /api/run/report { digest, crewCode?, ghostCode? } (requireSession):
  - Fetch the transaction by digest from the Sui testnet fullnode, verify the sender is the signed-in address and the package is ours, then parse the Climbed and RunEnded events with @lofi/sdk (the digest may contain several events).
  - Store runs(path_json = ledge sequence with golden/saved flags) and update scores for the season (global with crew_code '' and, when crewCode is given and the player is a member, that crew). Update users.last_played_day.
  - Idempotent: the same digest twice changes nothing.
  - Never trust client-sent numbers.
- GET /api/leaderboard?scope=global|crew&crew=<code>: global reads the on-chain Leaderboard via the SDK (with the backend scores as a cache and for display names); crew reads the crew's scores. Join display names by address, falling back to a shortened address (0x1234…abcd). Cache for 15 seconds. Friends is not built: return 501 for scope=friends.
- scheduled() every 15 minutes: poll recent RunEnded events for the package (VERIFY the event query API of the chosen client) and backfill scores and runs, so boards stay right even if a player never reports.

Acceptance criteria (vitest with a mocked Sui client): run/report rejects another address's digest and a foreign package; scores update for global and crew; reporting twice is a no-op; the indexer backfills; the leaderboard shows names and short addresses.
Commands: pnpm --filter server test.
Commit when green: "feat(server): run reports, indexer and leaderboards".
```

---

## Prompt 12: Share links, ghosts, referrals, Open Graph 🖥🔗

```text
Goal: links that bring friends in. No chat platform is involved: a link is the whole mechanism.

Create in apps/server/src:
- POST /api/share/ghost { digest } (requireSession): verify the run belongs to the signed-in address (from the runs table), create a short code ([A-Za-z0-9], 8 characters), and return { code, url: APP_URL + "/?ghost=" + code }.
- GET /api/ghost/:code: returns { name, ledge, banked, path } for the stored run.
- POST /api/referral/accept { code } (requireSession): store referred_by once; never for your own code; no reward in the MVP (a ReferralBook reward is a STRETCH goal behind a flag).
- GET /s/ghost/:code and GET /s/ref/:code (HTML, no auth): a tiny page with Open Graph and Twitter-card meta tags (title, description, a static image URL, canonical link) that redirects humans to APP_URL/?ghost=<code> (or ?ref=<code>) with a meta refresh and a link. Use these /s links when sharing, so link previews work. A different preview image per code is UNVERIFIED (Workers image rendering needs extra tooling): start with one static image, and record the idea in docs.
- Escape all stored text (names) in HTML.
- Rate limits: share creation 20/hour per address.

Acceptance criteria (vitest): another player's digest is refused; codes are unique and 8 characters; referral accepted once and not by yourself; the HTML escapes a name containing <script>; /s routes return the meta tags.
Commands: pnpm --filter server test.
Commit when green: "feat(server): share links, ghost paths, referrals, link previews".
```

---

## Prompt 13: Crews (invite-link boards) and abuse limits 🖥👥

```text
Goal: private-ish leaderboards for friends and communities, created and joined with an invite link.

Create in apps/server/src:
- POST /api/crew { name } (requireSession): create a crew (name 3 to 24 safe characters), code = 6 characters [A-Z2-9], owner = the signed-in address, auto-join the owner. Limit 5 crews per address.
- POST /api/crew/join { code } (requireSession): join (idempotent). Limit 20 crews per address and 500 members per crew.
- GET /api/crew/:code (requireSession): name, member count, your rank, and a join link APP_URL + "/?crew=" + code.
- POST /api/crew/leave { code }.
- The crew board is GET /api/leaderboard?scope=crew&crew=<code> from prompt 11. Weekly reset follows the on-chain season (the scores table keys on season).
- Global abuse limits: a per-IP and per-address limiter on every mutating route (reuse src/ratelimit.ts), and a request size limit.
- STRETCH (behind a flag WEB_PUSH=false, off by default): a placeholder module for opt-in web push reminders with a short README on what is needed. UNVERIFIED: whether Web Push works in your hosting stack and on iOS (it needs an installed PWA). Don't build it yet.

Acceptance criteria (vitest): a crew is created and joined by link; non-members' scores don't count toward a crew; limits trigger; leaving works; the crew board orders by best altitude with names.
Commands: pnpm --filter server test.
Commit when green: "feat(server): crews and abuse limits".
```

---

## Prompt 14: Game scaffold, responsive layout, device layer 🎮📱

```text
Goal: the frontend shell: one responsive app for phones and desktops, with a thin device layer so game code never touches browser quirks directly.

Create in apps/game/src:
- device/types.ts: interface Device {
    haptic(kind: "ledgeLight"|"ledgeMedium"|"ledgeHeavy"|"crack"|"golden"|"avalanche"|"nearMiss"|"cashOut"|"select"): void;
    share(p: { title: string; text: string; url: string }): Promise<"shared" | "copied" | "failed">;
    openExternal(url: string): void;
    storage: { get(k: string): Promise<string | null>; set(k: string, v: string): Promise<void> };
    reducedMotion(): boolean;
    colorScheme(): "light" | "dark";
    installPrompt: { available(): boolean; prompt(): Promise<"accepted" | "dismissed"> };   // filled in prompt 22
  }
- device/browser.ts: the implementation.
  - haptic uses navigator.vibrate with the pattern table (ledgeLight [10], ledgeMedium [20], ledgeHeavy [35], crack [15,30,15], golden [20,40,20,40,60], avalanche [80,40,120], nearMiss [30,60,30], cashOut [25,50,25], select [8]). Feature-detect, respect the Settings toggle. Browser support varies, and iOS Safari is UNVERIFIED: never rely on it.
  - share uses navigator.share when available (check navigator.canShare where needed), otherwise copies the link to the clipboard and returns "copied".
  - openExternal uses window.open with noopener,noreferrer.
  - storage uses localStorage (wrapped in try/catch for private mode), never for secrets.
- Layout (styles.css and a Shell component):
  - Portrait-first stage with a max width of about 480 px, centred on wide screens, with side panels (missions, leaderboard) shown only above about 1024 px.
  - Use dvh units, viewport-fit=cover and env(safe-area-inset-*). No horizontal scroll at 320 px width.
  - Keyboard: Space climbs, Enter cashes out, Escape closes sheets. Show the key hints on desktop only.
  - Buttons at least 44 px, thumb-reachable placement.
  - The icy palette as CSS variables (Frost Navy #1B2A4A, Lofi Blue #5B8FD4, Ice Cyan #7FD8F5, Snow White #F5FAFF, Mist Lavender #B8B5E8, Ember Gold #F5B942, Scarf Red #D9483B), light and dark variants for menus through prefers-color-scheme, and <meta name="theme-color"> set to Frost Navy.
- i18n: all UI strings go in src/i18n/en.json through a t(key) helper. Copy must pass pnpm lint:wording.
- Routing by URL: ?ref=<code>, ?ghost=<code> and ?crew=<code> are parsed once on load by social/params.ts (codes [A-Za-z0-9_-], at most 32 characters) and then removed from the address bar with history.replaceState.
- ESLint no-restricted-imports: src/game and src/screens may import only from device/types, never from device/browser.

Acceptance criteria: pnpm --filter game build passes; unit tests: the vibrate patterns, the share fallback to copy, params parsing (valid/invalid); a Playwright or Testing Library layout check at 360, 768 and 1280 px widths; no horizontal scroll at 320 px.
Commands: pnpm --filter game test && pnpm --filter game build && pnpm lint:wording.
Commit when green: "feat(game): responsive shell and browser device layer".
```

---

## Prompt 15: Wallet connect (dApp Kit + Slush), sign-in, testnet SUI onboarding 🎮👛

```text
Goal: let players connect their own Sui wallet (Slush first, any Wallet Standard wallet allowed), sign in, get testnet SUI, and sign and pay for every game transaction themselves. Works on desktop and phone browsers.

Docs to follow (quote them in comments, and VERIFY anything not shown there):
- sdk.mystenlabs.com/dapp-kit (new dApp Kit: @mysten/dapp-kit-react + @mysten/dapp-kit-core, createDAppKit, DAppKitProvider, signAndExecuteTransaction, signPersonalMessage)
- sdk.mystenlabs.com/slush-wallet/dapp and /slush-wallet/deep-linking

Create in apps/game/src/chain and src/screens:
- chain/dappkit.ts:
  - createDAppKit({ networks: ['testnet'], defaultNetwork: 'testnet', createClient: (network) => new SuiGrpcClient({ network, baseUrl: 'https://fullnode.testnet.sui.io:443' }), autoConnect: true, slushWalletConfig: { ... } }).
    - VERIFY the slushWalletConfig field names; the docs only say it configures Slush and null disables it. Set the app name to "Lofi's Climb" if the config allows it.
    - enableBurnerWallet: true ONLY when import.meta.env.DEV && VITE_BURNER_WALLET === 'true' (the docs call it dev-only; we use it for E2E).
  - Register the dApp Kit type for hooks and wrap the app in DAppKitProvider. Do NOT also call registerSlushWallet: dApp Kit already includes the Slush web wallet.
- Connect UX:
  - screens/ConnectWallet.tsx: what a wallet is in one line, that this is testnet with no real money, that each step costs a tiny testnet gas fee, and a big Connect button that opens the dApp Kit connect modal (Slush listed first). Link to slush.app for installing.
  - Desktop: if no wallet is found, show "Install the Slush extension" (slush.app) and the Slush web wallet option.
  - Phone: if dApp Kit finds no wallet, show screens/OpenInSlush.tsx as the main path: a button that opens https://my.slush.app/browse/<APP_URL>, keeping the current ref, ghost or crew query string so the context survives.
    - The my.slush.app/browse/<url> universal link is documented. It opens the Slush app's in-app browser, or the Slush web app if Slush isn't installed.
    - VERIFY whether the nested URL must be URL-encoded (the docs say to encode parameter values, but their browse examples aren't encoded).
    - Inside the Slush browser, the wallet is found through the Wallet Standard. The session doesn't cross browsers, so the player signs in again there.
  - The Slush web wallet popup (window.open + postMessage) is UNVERIFIED on phones. Detect failure (window.open returns null, the popup closes at once, or there's no answer in 60 s) and then show OpenInSlush.
  - Installed home-screen (PWA) window: show OpenInSlush too. UNVERIFIED whether wallets are reachable there.
  - Never rely on user-agent sniffing for wallet detection: use dApp Kit's wallet list.
- chain/auth.ts:
  - After connecting: POST /api/auth/nonce { address }, show the exact message, dAppKit.signPersonalMessage({ message: new TextEncoder().encode(message) }), then POST /api/auth/verify { nonce, signature }.
  - Keep the session token in memory and sessionStorage. Refresh by signing in again when it expires.
  - Subscribe to dAppKit.stores.$connection. If the connected address stops matching the session address, pause play and offer "Sign in with this account" (a new sign-in) or "Switch back".
- chain/network.ts: block play unless the connected account supports 'sui:testnet' (check account.chains). If not, show steps to switch Slush to Testnet (VERIFY the Slush menu path; third-party guides say Settings > Network).
- chain/tx.ts: send(tx: Transaction):
  - Show the "Approve in your wallet" overlay with what the step does, e.g. "Climb to ledge 9, 15% risk".
  - Call dAppKit.signAndExecuteTransaction({ transaction: tx }).
  - On result.FailedTransaction, map the Move abort code to friendly copy.
  - On user rejection, show "Not sent. Tap again when ready."; the run is unchanged on chain.
  - On insufficient gas, open GetTestnetSui.
  - Parse the game events from the executed transaction (VERIFY how to read events from the result or by digest with the current client) and return { digest, events }.
  - Never sign anything except transactions built by @lofi/sdk.
- screens/GetTestnetSui.tsx:
  - Show the address with a copy button, and the testnet SUI balance (VERIFY the getBalance call on SuiGrpcClient).
  - Steps: 1) copy your address, 2) open https://faucet.sui.io (device.openExternal), choose Testnet, paste the address and request testnet SUI (alternative: the testnet faucet built into Slush; sui.io mentions it, VERIFY where it is in the app; developers can use `sui client faucet`), 3) come back: the balance refreshes every 5 s for 2 minutes.
  - Show "A full run costs about <X> testnet SUI" using GAS_PER_STEP_MIST measured in prompt 6, and recommend at least 20 runs' worth. Faucet amounts and limits aren't documented here, so don't promise an amount.
- chain/state.ts: profile, activeRun, bestLedge, runsLeft, streak, missions, season, balance. Refresh from chain reads after each transaction.
- First-run flow: Landing → Connect → Sign in → GetTestnetSui (only if the balance is under one run's cost) → create_profile (the player pays) → Tutorial.
- Always say "testnet SUI" for the coin, and say it has no value.

Acceptance criteria:
- Unit tests with a mocked dAppKit: the sign-in flow sends the exact server message; an address change pauses play; rejection keeps the state; insufficient gas opens onboarding; the phone path shows OpenInSlush when no wallet is found; nothing in apps/game creates or stores private keys (grep for Keypair/fromSecretKey outside tests).
- A spike BEFORE prompt 16, documented in docs/wallet-spike.md with dates, browser and wallet versions: Slush extension on desktop Chrome; the Slush web wallet popup on desktop Chrome and Safari; the same popup on iOS Safari and Android Chrome; the Open in Slush link on iOS and Android with and without the Slush app installed. Record whether connect, signPersonalMessage and signAndExecuteTransaction work. Decision rule: wherever the popup fails, that platform defaults to OpenInSlush.
- Check whether Slush or any wallet you test offers an auto-approve or trusted-app setting for testnet. None is documented for Slush (sui.io describes Nightly's Auto-Confirm for trusted apps only). Record the findings, and never rely on one.

Commands: pnpm --filter game test && pnpm --filter game build; manual spike on real devices.
Commit when green: "feat(game): wallet connect (dApp Kit + Slush), sign-in, testnet SUI onboarding".
```

---

## Prompt 16: Climb scene: tension, vibration, cash out 🎮⛰

```text
Goal: the Phaser 3 climb scene that matches the spec's game screen.

Create in apps/game/src/game:
- ClimbScene.ts:
  - Portrait cliff with 15 numbered ledges and Lofi on the current ledge (placeholder sprite from prompt 21).
  - A dashed BEST line at the player's best ledge.
  - An optional translucent ghost Lofi that replays a friend's path (from /api/ghost/:code) one ledge per climb.
  - HUD (React overlay inside the safe area): altitude, streak flame, risk meter showing the NEXT ledge's risk from @lofi/sdk riskAt(), and a runs-left chip.
  - A big round cyan CLIMB button at thumb height (React overlay). A CASH OUT <m> button (Ember Gold, Enter key on desktop) sits under it, with a shine when the run is within 1 ledge of the best. The Climb button also answers the Space key.
  - Climb flow:
    - the first climb of a run uses startAndClimb or restartAndClimb (one PTB, one wallet approval); every later climb is its OWN transaction: climb(runId). Never put two climbs in one PTB (randomness rule).
    - each climb needs a wallet approval: show the "Approve in your wallet" overlay (from chain/tx.ts) with the ledge number and its risk, keep Lofi in an anticipation pose, and disable input until it settles
    - if the player rejects in the wallet, return to the ledge calmly (no penalty: nothing happened on chain)
    - animate ONLY from the returned Climbed event (never pre-decide the result)
    - measure two timings and log them: tap → wallet shown, and approval → animation start (target < 2 s on testnet). Wallet time is the player's and is reported separately
  - Tension effects keyed to the ledge:
    - from ledge 8: music layer 2 and faster tempo, light camera shake, and cracks drawn on the frame edges
    - from ledge 11: layer 3, stronger shake and bigger cracks
    - golden ledge: gold flash and chime
  - Vibration map via device.haptic (navigator.vibrate; feature-detected, off when unsupported):
    - safe ledges 1–7: ledgeLight; 8–10: ledgeMedium; 11+: ledgeHeavy, then crack
    - golden: golden; avalanche: avalanche
    - near miss on the result: nearMiss; cash out: cashOut
  - reduce-motion setting: no shake and no flashes. Sound and vibration toggles.
- audio.ts: three placeholder loop layers with crossfades (Web Audio). Start on the first user tap.
- Pure helpers with tests: tensionLevel(ledge) → 0|1|2 and hapticFor(event, bestLedge) → kind[].

Acceptance criteria: helper unit tests pass; the scene renders in web mode with a mocked chain (VITE_MOCK_CHAIN=true uses a local RNG with the same odds for UI work); build passes; src/game imports only device/types (never browser APIs directly).
Commands: pnpm --filter game test && pnpm --filter game build && pnpm --filter game dev (manual: mock mode).
Commit when green: "feat(game): climb scene with tension effects and vibration".
```

---

## Prompt 17: Results, near-miss, one-tap restart, out of runs 🎮🔁

```text
Goal: the result loop that keeps players going.

Create in apps/game/src/screens:
- ResultCashOut.tsx: flag plant, count-up of banked altitude, a "New best!" chip or "+<m> to your best", mission ticks animated from the updated profile, and a badge-upgrade prompt if the best crossed 200 or 500 (calls claimBadge). Buttons: CLIMB AGAIN and Share climb.
- ResultAvalanche.tsx: comic tumble (no harsh red), near-miss banner "1 ledge from your best!" when isNearMiss (nearMiss vibration), a "Ledge X · Best Y" card. Buttons: CLIMB AGAIN and Share climb.
- One-approval restart: CLIMB AGAIN sends restartAndClimb (cash_out of the finished run if it still exists, then start_run, then the first climb) as ONE transaction the player approves and pays for, and goes straight to the climb scene animating ledge 1. After an avalanche the dead Run is cleaned up inside this same transaction, so the player never needs a separate approval for it. Measure tap → animation and show it in a dev overlay.
- Cash out: the CASH OUT button calls cashOutAndClaim (cash_out plus any claimable missions and the badge upgrade in ONE approval), then POST /api/run/report { digest, crewCode, ghostCode } (codes from the URL context saved at launch), then shows the result.
- Low balance: if the balance is below one run's estimated cost (estimateRunCost from @lofi/sdk), replace CLIMB AGAIN with GET TESTNET SUI (opens GetTestnetSui).
- OutOfRuns.tsx: streak flame, "Next runs at 00:00 UTC" plus local time, missions that still grant runs, and a countdown. A "Remind me" web push opt-in is a STRETCH (flag WEB_PUSH, off by default; see prompt 13), so for now suggest installing the app to the home screen.
- A routing/state machine (xstate or a small reducer) for screens: Loading → FirstRun/Tutorial → Climb → Result → (Climb | OutOfRuns | Meta screens).

Acceptance criteria: reducer unit tests for every transition; a near-miss test (best 8, died at 7 → banner; died at 6 → no banner); build passes; copy passes lint:wording.
Commands: pnpm --filter game test && pnpm --filter game build && pnpm lint:wording.
Commit when green: "feat(game): results, near-miss, one-tap restart, out-of-runs".
```

---

## Prompt 18: Missions, streak calendar, badge, leaderboard, settings 🎮📋

```text
Goal: the meta screens from the spec's UI table.

Create in apps/game/src/screens:
- Missions.tsx: today's 3 missions from the Profile, with progress bars and "Claim +1 run" (claimMission), disabled when the bonus cap is reached. a Back control.
- StreakCalendar.tsx: a 7-day flame strip plus a month grid built from StreakUpdated events or the profile (current count, freezes held, next freeze at day 7). Explain freezes in plain words.
- Badge.tsx: the badge shown as an in-game item (Snow Pup / Ice Climber / Summit Yeti art), best altitude, a progress bar to the next tier, and a claim button when eligible. No trading or transfer language.
- Leaderboard.tsx: tabs This crew / Global (Friends tab hidden until implemented), a podium plus rows 4–10, your row pinned, a season time-left chip and display names (short address when no name is set). The crew tab shows when you belong to a crew; "Copy crew link" is its share action.
- Settings.tsx: sound, vibration and reduce-motion toggles saved with device.storage, display name, Install app, Invite friends, Crews, a link to the On-chain proof screen, and a "How the odds work" sheet showing the 15-ledge table from @lofi/sdk.
- Navigation: a menu sheet from the HUD, with a Back control on every meta screen (and the browser back button works).

Acceptance criteria: component tests (vitest + Testing Library) for mission claim enablement, badge progress math and leaderboard pinning; build passes; wording lint passes.
Commands: pnpm --filter game test && pnpm --filter game build && pnpm lint:wording.
Commit when green: "feat(game): missions, streak calendar, badge, leaderboard, settings".
```

---

## Prompt 19: On-chain proof screen and wording guard 🎮🔎

```text
Goal: put every Sui detail on ONE quiet screen and enforce the wording rules.

Create:
- apps/game/src/screens/OnChainProof.tsx (Settings > On-chain proof). Copy comes ONLY from src/i18n/en.json (proof.* keys). It shows:
  - connected wallet name and address (copy button), Profile object ID, Package ID, network "Sui testnet", testnet SUI balance and the gas spent by your last run
  - the last 10 transaction digests from local state with links https://suiscan.xyz/testnet/tx/<digest> (VERIFY the Suiscan path format) and a package link https://suiscan.xyz/testnet/object/<PACKAGE_ID>
  - "How fairness works": a private entry function, on-chain randomness, the odds stored in GameConfig, and the odds table
  - a custody note: "Your wallet holds your keys and pays a small testnet gas fee for each step. Lofi's Climb never sees your keys." plus Disconnect and Switch account (a new wallet sign-in)
  - Links open through device.openExternal
- scripts/check-wording.ts upgrade: also scan .tsx files under apps/game/src for string literals containing banned words, so hard-coded copy can't bypass en.json. The banned list is the gambling and finance words from the rules file (bet, wager, gamble, jackpot, odds-as-prize wording, profit, invest, earn, buy, sell, trade, price, airdrop, mainnet). Wallet words (wallet, gas, sign) are allowed. Require the phrase "testnet SUI" wherever SUI appears.
- A test that fails if OnChainProof is reachable from anywhere other than Settings.

Acceptance criteria: pnpm lint:wording passes; deliberately adding "jackpot" to en.json, or a bare "SUI", makes it fail (test this, then revert); build passes.
Commands: pnpm lint:wording && pnpm --filter game build && pnpm --filter game test.
Commit when green: "feat(game): on-chain proof screen and wording guard".
```

---

## Prompt 20: Ghost challenges, referrals, crews, share links and the X card 🎮🤝

```text
Goal: link-based sharing that brings friends in. No chat platform is involved.

Create in apps/game/src/social:
- params.ts (from prompt 14) feeds this module on launch: ref=<code> calls POST /api/referral/accept once after sign-in; ghost=<code> loads GET /api/ghost/:code and shows the friend's ghost in the next climb ("Beat Sam's 9 ledges!"); crew=<code> opens a join sheet (POST /api/crew/join after the player confirms) and sets the crew context for /api/run/report and the leaderboard.
- Share climb (Result screens): POST /api/share/ghost { digest } → { url } then device.share({ title: "Lofi's Climb", text: "I reached ledge <n>. Can you beat my ghost?", url }) with the /s/ghost/<code> link from the server (so previews work). If navigator.share is missing, copy the link and show "Link copied".
- Invite friends (Settings): the same share flow with the /s/ref/<code> link.
- X share card: a "Share on X" button opens https://twitter.com/intent/tweet?text=<text>&url=<link> through device.openExternal (VERIFY the intent URL is still current). Also render a share image in the browser: a canvas drawing of ledge, altitude and the Lofi art from the share-card concept, with a "Save image" button (canvas.toBlob). The image is for manual posting: posting it automatically is not possible.
- Crews (screens/Crews.tsx, from Settings and the Leaderboard tab): create a crew, show its invite link with a copy/share button, list members and your rank, leave.
- Display name (first-run optional step and Settings): PUT /api/profile/name.
- Stretch (flag SHARE_IMAGE_PER_CODE): per-code preview images from the server (UNVERIFIED tooling on Workers).

Acceptance criteria: unit tests for the share fallback and param handling; a server-integrated test that a referral is accepted once and never by yourself; manual: open a ghost link in a second browser profile, the ghost shows, and a shared link previews in a messenger.
Commit when green: "feat: ghost challenges, referrals, crews and share links".
```

---

## Prompt 21: Art and asset placeholders 🎨

```text
Goal: placeholder art and audio so the game is fully playable and easy to reskin.

Create in apps/game/public and src/assets:
- SVG placeholders (simple, cute, original; NOT copies of official Lofi art): lofi-idle.svg, lofi-climb-1.svg, lofi-climb-2.svg, lofi-tumble.svg, lofi-flag.svg, ghost.svg, ledge.svg, ledge-golden.svg, crack-1.svg, crack-2.svg, bg-sky.svg (Frost Navy → Mist Lavender gradient), snow particles.
- Badges: public/badges/0.png, 1.png, 2.png (512×512, rendered from SVG with a script) for Snow Pup, Ice Climber and Summit Yeti. These URLs are what set_badge_art stores.
- Loading icon and logo: public/logo-1024.png (1:1) for the hackathon submission, the PWA manifest and the link previews.
- Audio placeholders: 3 short loopable layers and sfx (step, crack, golden chime, avalanche, flag) generated with a tiny script (WebAudio/OfflineAudioContext or a CC0 source listed in ASSETS.md).
- src/assets/manifest.ts: one typed manifest for Phaser preload; a service-worker precache list (prompt 22).
- ASSETS.md: every asset, its license/source, and a note: "Lofi the Yeti is the Lofi team's IP. Replace placeholders with official assets only with written permission."

Acceptance criteria: the build includes all assets; no 404s in mock mode (check the console); total initial payload < 2 MB.
Commands: pnpm --filter game build && du -sh apps/game/dist.
Commit when green: "feat(game): placeholder art, badges, audio, manifest".
```

---

## Prompt 22: PWA, accessibility and polish 🎮✨

```text
Goal: installable on a phone's home screen, fast, accessible and resilient.

Do:
- PWA: public/manifest.webmanifest (name, short_name "Lofi's Climb", start_url "/", display "standalone", theme and background colours from the palette, maskable icons from public/logo-1024.png), a service worker that caches the built assets with a cache-first strategy (vite-plugin-pwa is fine, VERIFY current docs) and NEVER caches /api calls or wallet pages. Use cache versioning so a new deploy updates the app.
- Add-to-home-screen: capture beforeinstallprompt where it exists and fill device.installPrompt; show an "Install" button in Settings. On iOS, show a short Share → Add to Home Screen hint (iOS has no install prompt). UNVERIFIED: whether wallet connect works from an installed PWA window, so keep the "Open in Slush" fallback from prompt 15 visible there.
- Performance: preload the Phaser assets, 60 fps on a mid-range Android phone, pause the music and the loop when the tab is hidden (visibilitychange) and resume after, lazy-load screens, first load under 2 MB.
- Accessibility:
  - WCAG AA contrast on the icy palette
  - Climb and Cash out differ by colour, position and label
  - focus order and visible focus rings, aria-live announcements for results ("Climbed to ledge 9", "Fell. Best was 8")
  - vibration, sound and motion each toggle, and no information conveyed by vibration alone
  - reduce-motion honours prefers-reduced-motion
- First-run tutorial: one screen with three panels, skippable, remembered in storage.
- Error states: offline banner; the Sui RPC unreachable shows a calm retry; a testnet reset (the package or objects are missing) shows "Testnet was reset. A new season is starting" with a re-create-profile path.
- Wrong network, locked wallet, closed wallet popup and pending approvals have clear copy and a way to continue.

Acceptance criteria: Lighthouse PWA and accessibility checks pass (record the scores in docs/quality.md); the app installs on Android Chrome and iOS Safari; works at 320 px to 1920 px; the service worker never serves a stale API response; wording lint passes.
Commands: pnpm --filter game build && pnpm --filter game preview (then Lighthouse).
Commit when green: "feat(game): PWA, accessibility, resilience".
```

---

## Prompt 23: End-to-end tests and the device matrix 🧪

```text
Goal: confidence before the demo.

Create:
- Playwright E2E for apps/game against a local server and Sui testnet:
  - Use the dApp Kit burner wallet (VITE_BURNER_WALLET=true in a dev build only) with a throwaway key funded from https://faucet.sui.io (kept in .env.local).
  - Flow: connect → sign in → create profile → start run + first climb → climb until the run ends → restart → cash out and claim → leaderboard shows the player.
  - Also: a rejected approval keeps the state; the mismatched-address pause; the out-of-runs screen; opening a ghost link and a crew link.
  - Playwright projects for mobile Chrome, mobile Safari (WebKit) and desktop Chrome.
- A contract-level simulation script (scripts/sim-odds.ts): 100k simulated runs per policy (cash out at ledge 5, 8, 10, 12) using the same odds table, printing the expected banked altitude per policy and the fraction of runs ending in an avalanche. It must agree with the spec's odds table.
- docs/test-matrix.md: a manual checklist with date, device, browser, wallet and result for: Slush extension on desktop Chrome and Edge; Slush web wallet popup on desktop Chrome, Safari and Firefox; Slush mobile app with the Open in Slush link on iPhone and Android; mobile Safari and Chrome with no wallet installed; PWA install flow. Mark UNVERIFIED rows until tested.
- CI (GitHub Actions): install, typecheck, lint, lint:wording, unit tests, sui move test, a Playwright run against mock chain mode (VITE_MOCK_CHAIN=true), no testnet calls in CI.

Acceptance criteria: the E2E passes locally on testnet; the sim agrees with the odds; CI is green.
Commands: pnpm test && pnpm exec playwright test && pnpm tsx scripts/sim-odds.ts.
Commit when green: "test: e2e, odds simulation, device matrix, CI".
```

---

## Prompt 24: Deploy frontend and backend 🚀

```text
Goal: a public testnet build anyone can open by link.

Follow docs/browser-deployment-guide.md (copy it from the kit into docs/) and automate what you can:
- Backend: wrangler d1 create, migrations apply --remote, wrangler secret put SESSION_SECRET, set vars from deployments/testnet.json (scripts/sync-env.ts prints the commands), wrangler deploy. Then curl /health.
- Frontend: build apps/game with the VITE_ variables and deploy to Cloudflare Pages or Vercel (VERIFY current commands: wrangler pages deploy / vercel). Single-page fallback to index.html. Add a _headers (Cloudflare) or vercel.json with: a strict Content-Security-Policy that allows the Sui testnet fullnode, the faucet link only as a navigation target, and the Slush wallet origin https://my.slush.app (connect-src and frame/popup needs: VERIFY on the Slush web wallet's current requirements); X-Content-Type-Options; Referrer-Policy; and NO "Cross-Origin-Opener-Policy: same-origin" (the Slush web wallet talks to the game through window.opener, so this header would likely break it: UNVERIFIED, test it).
- Domain: attach a custom domain (optional), set APP_URL and ALLOWED_ORIGINS, redeploy both sides.
- scripts/smoke-deployed.ts: GET /health, GET the frontend, fetch /s/ref/test (404 is fine), and check the package exists on testnet.
- Optional note (do not build now): Walrus Sites could host the static build. UNVERIFIED: wal.app didn't serve testnet sites when we checked, so use it only if you self-host a portal.

Acceptance criteria: https://<app> loads on a phone and a desktop; wallet connect and one full run work against the deployed servers; the smoke script is green; the CSP doesn't block the wallet.
Commands: the commands in the guide, then pnpm tsx scripts/smoke-deployed.ts.
Commit when green: "chore: deploy frontend and backend".
```

---

## Prompt 25: Demo seed, docs and the hackathon submission 🎬

```text
Goal: everything the judges see.

Create:
- scripts/seed-demo.ts: against testnet, creates 8 throwaway TEST players (keys in deployments/demo-keys.local.json, gitignored; fund each from https://faucet.sui.io or by sending testnet SUI from the deployer address), signs them in against the deployed server, and gives them profiles, a few runs, names and two crews, so the leaderboards look alive for the demo. These are demo accounts: never use them as an "activity" claim.
- README.md for judges:
  - one-paragraph pitch and a GIF/screenshots
  - Try it in 2 minutes: open the game link → install Slush and switch it to Testnet → get testnet SUI at https://faucet.sui.io → connect and sign in → climb (approve each step) → cash out → Settings > On-chain proof → check the transaction on Suiscan
  - testnet Package ID with Suiscan/Suivision links, and the game link
  - architecture diagram (Mermaid from the spec)
  - Sui features used: on-chain randomness (private entry function, equal gas), PTB batching, objects as player state, events, dynamic fields and Display
  - identity and custody (a wallet signature sign-in, your own wallet, players pay their own testnet gas, and the typical cost per run from contracts/GAS.md)
  - ethics: free, no wagering, run caps, no pay-to-play
  - roadmap and known limitations (testnet only; mobile wallet connection depends on the in-app browser path)
- docs/: rules-and-odds.md, contracts.md (objects, functions, events), security.md (threat model: sign-in replay, address swapping, abort-filtering, gas-limit attack, wallet phishing, sybil and referral farming, display-name abuse), browser.md (wallet matrix, PWA, hosting, CSP), submission.md.
- docs/submission.md for CLAY Hackathon III: title, description, 1:1 logo (public/logo-1024.png), public GitHub repo URL, 3 to 5 minute demo video link, and optionally the website, docs and testnet Package ID. Also: a fresh deploy before judging, and confirmation of the Lofi IP position.
- docs/demo-script.md following the spec's demo video script.

Acceptance criteria: a fresh clone follows the README to a working local run; all links resolve; the submission checklist is complete except the video.
Commit when green: "docs: judge README, demo seed and submission checklist".
```

---

## Fix-it template

```text
Something is wrong: <describe what you saw, with the exact error text or a screenshot>.
1. Reproduce it first. Say which command, test or page shows it.
2. Find the root cause: don't patch the symptom.
3. Check the official docs if an API is involved (docs.sui.io, sdk.mystenlabs.com incl. /dapp-kit and /slush-wallet, and the MDN docs for browser APIs) and quote the relevant line. Don't guess API names.
4. Add a failing test that proves the bug, then fix it.
5. Run the full check: pnpm typecheck && pnpm test && pnpm lint:wording (and sui move test if contracts changed).
6. Summarise: cause, fix, and any follow-up risks.
Constraints: follow .cursor/rules/lofi-climb.mdc, change as little as possible, no new dependencies unless you ask first.
```

---

## Review template (run after prompts 6, 10, 16 and 25)

```text
Review the work since the last review as a strict senior engineer. Don't change code yet: output a findings list with severity (blocker/major/minor), file:line, and a suggested fix.
Check against .cursor/rules/lofi-climb.mdc and the spec:
- Randomness: `&Random` only in private entry functions, drawn before branching, equal gas across branches, no randomness PTB with other commands after it (other than TransferObjects/MergeCoins), exactly one climb per transaction.
- Sign-in: the nonce is single-use and short-lived, the message names the domain, address, network and nonce, the signature is verified server-side (incl. zkLogin accounts), sessions are HMAC-signed and expire, and the address comes from the session only.
- Custody: no private keys, seed phrases or secret keys in app code, logs, localStorage or analytics (test fixtures excepted). The server never builds, signs or pays for player transactions.
- Safe batching only: start + first climb, cash out + claims, finished-run cash out + restart.
- Never trust client-sent numbers: leaderboards use on-chain data.
- Wallet UX: every approval says what it does, rejection is calm, wrong network and address changes are handled.
- Security: CORS allow-list, rate limits, HTML escaping in the link-preview routes, CSP, no COOP that breaks the wallet popup, no secrets in the repo.
- Wording: no gambling or finance wording; "testnet SUI" has no value; run caps respected.
- Tests exist for every rule above and pass. List anything unverified.
```
