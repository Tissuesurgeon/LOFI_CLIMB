# Lofi's Climb: Cursor Agent prompts (build order)

Paste these one at a time into **Cursor Agent mode**, from the repo root, with `.cursor/rules/lofi-climb.mdc` in place. Wait for each prompt to finish green before starting the next. Every prompt is self-contained: it restates what it needs. If something fails, use the **Fix-it prompt** at the end. After prompts 6, 11, 16 and 25, run the **Review prompt**.

Legend: 🧱 contracts · 📦 SDK · 🖥 server · 🎮 game · 🚀 deploy · 🧪 test

---

## Prompt 1: Monorepo scaffold 🧱📦🖥🎮

```text
Goal: create the Lofi's Climb monorepo skeleton exactly as described in .cursor/rules/lofi-climb.mdc.

Create:
- package.json (private, "packageManager": "pnpm@<current>", scripts: build, test, typecheck, lint, lint:wording, format), pnpm-workspace.yaml (apps/*, packages/*), .nvmrc (Node LTS), .gitignore (node_modules, .wrangler, .env*, !.env.example, deployments/*.local.json, apps/*/dist), .editorconfig, .prettierrc, tsconfig.base.json (strict, ES2022, moduleResolution bundler).
- contracts/ (empty Move package placeholder dir with README.md: "filled in prompt 2").
- packages/sdk/ (package.json name @lofi/sdk, tsconfig, src/index.ts exporting VERSION, vitest config, one passing test).
- apps/game/ (Vite + React + TypeScript template; add phaser dependency; src/main.tsx renders "Lofi's Climb"; src/i18n/en.json with {"title": "Lofi's Climb"}; src/i18n/proof.en.json {}).
- apps/server/ (Cloudflare Workers + Hono; src/index.ts with GET /health -> {ok:true}; wrangler.toml with name lofi-climb-server, compatibility_date today, [vars] NETWORK="testnet"; vitest test for /health).
- scripts/check-wording.ts: loads apps/game/src/i18n/en.json, fails (exit 1) if any value matches the banned words from the rules file (case-insensitive, whole word). proof.en.json is exempt. Wire it to the root "lint:wording" script.
- deployments/.gitkeep, docs/.gitkeep, .env.example files for apps/game (VITE_API_URL, VITE_NETWORK=testnet, VITE_APP_URL, VITE_FAUCET_URL=https://faucet.sui.io, VITE_BURNER_WALLET=false, plus the VITE_ deployment IDs) and apps/server (BOT_TOKEN, BOT_WEBHOOK_SECRET, SESSION_SECRET, PACKAGE_ID, GAME_CONFIG_ID, LEADERBOARD_ID, REGISTRY_ID, APP_URL, BOT_USERNAME, MINI_APP_SHORT_NAME). There are no sponsorship or Enoki variables: players pay their own testnet gas.
- apps/game/src/i18n/wallet.en.json {} (wallet and testnet SUI onboarding copy; see the wording rules).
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
Goal: the backend skeleton on Cloudflare Workers.

Create in apps/server:
- wrangler.toml: D1 binding DB, a cron trigger every 15 minutes ("*/15 * * * *") for reminders and indexing, [vars] NETWORK="testnet", APP_URL, BOT_USERNAME, MINI_APP_SHORT_NAME. Secrets are documented only: BOT_TOKEN, BOT_WEBHOOK_SECRET, SESSION_SECRET. Deployment IDs are vars. No sponsorship secrets exist: the server never pays gas.
- migrations/0001_init.sql:
  - users(tg_id PK, address UNIQUE, profile_id, created_at, allows_write INTEGER, remind_hour INTEGER, last_played_day INTEGER, last_reminded_day INTEGER, referral_code UNIQUE, referred_by)
  - seen_init_hashes(hash PK, expires_at)
  - groups(code PK, chat_id, title, created_at)
  - scores(season, tg_id, group_code NULL, best_altitude, best_ledge, updated_at, PRIMARY KEY(season, tg_id, group_code))
  - runs(run_id PK, tg_id, path_json, banked, ledge, digest, created_at)   (ghost paths)
  - share_codes(code PK, kind, ref, created_at)
  - rate_limits(key PK, window_start, count)
- src/env.ts (typed Env), src/db.ts (tiny query helpers), src/index.ts (Hono app: /health, route modules mounted under /api and /bot, and a scheduled() handler stub).
- CORS: allow only APP_URL origins (and localhost in dev).
- vitest with Miniflare/workers test pool if available (VERIFY current Cloudflare testing docs), else plain Hono app.request tests with a fake D1.

Acceptance criteria: pnpm --filter server test passes; wrangler dev serves /health; the migration applies locally (wrangler d1 migrations apply DB --local).
Commands: pnpm --filter server test; pnpm --filter server exec wrangler d1 migrations apply DB --local.
Commit when green: "feat(server): workers + hono + d1 scaffold".
```

---

## Prompt 10: initData HMAC validation, freshness and replay 🖥🔒

```text
Goal: Telegram Mini App auth middleware that follows core.telegram.org/bots/webapps "Validating data received via the Mini App".

Create apps/server/src/auth/initData.ts using WebCrypto (crypto.subtle), not node:crypto:
- validateInitData(raw, botToken, nowSec, maxAgeSec = 3600):
  1. params = new URLSearchParams(raw); hash = params.get("hash"); remove "hash".
  2. data_check_string = all remaining fields sorted alphabetically by key, formatted "key=value", joined with "\n".
  3. secret_key = HMAC_SHA256(key = "WebAppData", message = bot_token).
  4. expected = hex(HMAC_SHA256(key = secret_key, message = data_check_string)).
  5. Constant-time compare with hash. Reject if auth_date is older than maxAgeSec or more than 60 s in the future.
  6. Return { user: {id, username, first_name, language_code, allows_write_to_pm}, startParam, chatType, chatInstance, authDate, hash }.
- Replay protection: middleware stores the hash in seen_init_hashes with expiry = auth_date + maxAgeSec. Reuse is allowed only for read endpoints; mutating endpoints (/api/link/nonce, /api/link/verify, /api/link/code, /api/referral/accept) reject a hash already used for the SAME endpoint more than N=60 times per hour (Mini Apps reuse one initData per session, so do per-endpoint counting rather than single-use. Document this choice).
- requireTelegram middleware: reads the X-Telegram-Init-Data header, validates, sets c.var.tg. NEVER reads initDataUnsafe or any client-sent user object.
- Optional web fallback (path 2), stubbed now: auth/oidc.ts verifyTelegramIdToken(idToken) that checks the signature against https://oauth.telegram.org/.well-known/jwks.json, iss "https://oauth.telegram.org", aud = BOT_CLIENT_ID, and exp. Mark it VERIFY and leave it disabled unless OIDC_ENABLED=true.

Acceptance criteria (vitest):
- Builds a valid initData string in the test using a fake bot token and the same algorithm, and validation passes.
- Tampering with any field fails. A wrong token fails. A stale auth_date fails. A missing hash fails.
- Keys are sorted correctly when there are many fields (query_id, user, auth_date, start_param, chat_instance, chat_type, signature). Note: per the docs the HMAC check covers all fields except hash.
- The middleware returns 401 with no details leaked.

Commands: pnpm --filter server test.
Commit when green: "feat(server): telegram initData validation with freshness and replay checks".
```

---

## Prompt 11: Wallet link and auth (sign-in-with-Sui) 🖥🔗

```text
Goal: link each validated Telegram user to the Sui address of the wallet they connect, using a signed personal message. Players pay their own gas, so the server NEVER builds, signs, pays for or relays transactions.

Create in apps/server/src/routes and src/auth:
- GET /api/me (requirePlayer): { tgId, displayName, linkedAddress | null, profileId | null, startParam } from validated initData or the session.
- POST /api/link/nonce { address } (requireTelegram or a link-code session, see below):
  - Validate the address format, then create a single-use nonce (random 16 bytes, base64url) that expires in 10 minutes. Store it in D1 table link_nonces(nonce PK, tg_id, address, expires_at, used).
  - Return the exact message text for the wallet to sign (sign-in-with-Sui style, built ONLY on the server):
    "Lofi's Climb wants you to link this Sui account to your Telegram player.\n\nDomain: <APP_HOST>\nTelegram ID: <tg_id>\nAddress: <address>\nNetwork: sui:testnet\nNonce: <nonce>\nIssued at: <ISO>\nExpires at: <ISO>"
- POST /api/link/verify { nonce, signature }:
  - Load the nonce. Reject if it's missing, used, expired or belongs to another tg_id.
  - Verify with verifyPersonalMessageSignature from @mysten/sui/verify, passing the expected address. Slush social-login accounts are zkLogin accounts, and verifying those needs a Sui client passed to the verifier: VERIFY the exact option in the current SDK docs and test with a Slush zkLogin account.
  - Mark the nonce used. Save users.address and linked_at.
  - If the user already has a different address: return 409 { reason: "address_change" } unless the body has confirmReplace: true. Scores stay with the tg_id, but the old Profile can't move (it's soulbound), so the player starts a new Profile on the new address. Say so plainly in the UI.
  - Also reject an address already linked to another tg_id (409 { reason: "address_taken" }).
  - Return { linkedAddress, session } where session is a signed token (HMAC-SHA256 with SESSION_SECRET via WebCrypto; payload { tgId, address, exp: now + 24 h }).
- Link codes, for playing outside the Telegram webview (Slush in-app browser or a desktop browser; see prompt 15):
  - POST /api/link/code (requireTelegram) returns a one-time code (8 chars [A-Za-z0-9], 10-minute TTL) tied to the tg_id, stored in link_codes(code PK, tg_id, expires_at, used).
  - POST /api/link/code/claim { code } returns a short-lived (15 min) pending session { tgId, address: null } that only allows /api/link/nonce and /api/link/verify.
  - The bot's /link command (prompt 12) issues the same code.
- Middleware:
  - requirePlayer accepts EITHER validated initData (X-Telegram-Init-Data) OR a valid session (Authorization: Bearer <session>).
  - The tg_id always comes from the validated source, never from the body.
- Rate limits: nonce 10/min per tg_id, verify 10/min, code 5/10 min.
- Migration: migrations/0002_wallet_link.sql adds users.linked_at, link_nonces and link_codes.

Acceptance criteria (vitest):
- A valid signature from a TEST-ONLY Ed25519Keypair (test fixtures only; never in app code) links the address.
- These are rejected: a wrong signer, an expired nonce, a reused nonce, another user's nonce, a tampered message.
- Address change without confirmReplace gets 409. An address already used by another user gets 409.
- Session tokens round-trip, and expired or tampered tokens get 401.
- Link codes are single-use and expire.
- grep shows no "sponsor", "enoki" or private-key handling in apps/server/src.
- Live smoke script scripts/smoke-link.ts (testnet): uses a test key from TEST_PLAYER_SECRET_KEY (a throwaway testnet key funded at https://faucet.sui.io, kept in .env.local, never committed) and a test-bot initData signer. It links the address, then sends create_profile and start_run + climb PAID BY THE TEST KEY, and prints Suiscan links.

Commands: pnpm --filter server test; pnpm --filter server exec wrangler d1 migrations apply DB --local; pnpm tsx scripts/smoke-link.ts.
Commit when green: "feat(server): wallet link with signed personal message and sessions".
```

---

## Prompt 12: Bot webhook: /start, startapp, inline mode, /stop 🖥🤖

```text
Goal: the Telegram bot side, via webhook (Bot API, core.telegram.org/bots/api).

Create apps/server/src/bot/:
- webhook.ts: POST /bot. Reject unless the header X-Telegram-Bot-Api-Secret-Token equals BOT_WEBHOOK_SECRET. Parse the Update and route message / inline_query / my_chat_member. Always 200 quickly.
- api.ts: a minimal typed Bot API client (fetch https://api.telegram.org/bot<token>/<method>) with retry on 429 using parameters.retry_after, plus a per-chat 1 msg/s and per-group 20 msg/min limiter (D1 rate_limits).
- commands:
  - /start [payload] in a private chat: reply with a short welcome (no banned words) and an inline keyboard with a web_app button "Play" → APP_URL (web_app buttons work only in private chats per the Bot API docs). Payload forms: ref_<code>, ghost_<code>, grp_<code>. Pass the payload through as a startapp link button too: https://t.me/<BOT_USERNAME>/<MINI_APP_SHORT_NAME>?startapp=<payload>.
  - /play in a group: create a group code (groups table, chat_id, title) and post a URL button to https://t.me/<BOT_USERNAME>/<MINI_APP_SHORT_NAME>?startapp=grp_<code> (direct link, so the Mini App opens in the chat context).
  - /top in a group: post this season's top 10 for that group's code (from the scores table).
  - /stop: set allows_write = 0 and remind_hour NULL; confirm opt-out. /help: short help.
  - /link in a private chat: issue a one-time link code (POST logic from prompt 11) and reply with a URL button "Open in Slush" → https://my.slush.app/browse/<APP_URL>/?link=<code> (VERIFY whether the nested URL needs encoding) plus a plain "Open in browser" URL button → <APP_URL>/?link=<code>. Explain in one line that this links your Telegram player to the wallet you connect there.
- inline.ts: answer inline_query "ghost_<code>" with one InlineQueryResultArticle titled "Beat my climb", text "I reached <ledge> (<m> m) on Lofi's Climb. Can you beat my ghost?", and an inline keyboard URL button to https://t.me/<BOT_USERNAME>/<MINI_APP_SHORT_NAME>?startapp=ghost_<code>. Set is_personal true and cache_time 0.
- prepared.ts: POST /api/share/prepare (requireTelegram) that calls savePreparedInlineMessage for the user (Bot API 8.0+) and returns the id for WebApp.shareMessage. VERIFY the parameters against the Bot API docs.
- scripts/set-webhook.ts: calls setWebhook with url = <SERVER_URL>/bot, secret_token = BOT_WEBHOOK_SECRET (1-256 chars of A-Z a-z 0-9 _ -), allowed_updates ["message","inline_query","my_chat_member"], drop_pending_updates true. Print getWebhookInfo.
- scripts/set-menu-button.ts: setChatMenuButton with menu_button { type: "web_app", text: "Play", web_app: { url: APP_URL } }.

Acceptance criteria (vitest): a wrong secret header gives 403; /start with each payload type produces the right buttons; /top formats correctly; the inline answer has the URL button; the limiter delays a burst; a 429 is retried after retry_after.
Commands: pnpm --filter server test.
Commit when green: "feat(bot): webhook, start payloads, group play/top, inline ghost cards, opt-out".
```

---

## Prompt 13: Indexer, group boards, opt-in reminders 🖥⏰

```text
Goal: turn on-chain events into group leaderboards, ghost paths and polite daily reminders.

Create in apps/server/src:
- POST /api/run/report { digest, groupCode?, ghostCode? } (requirePlayer): fetch the tx by digest from Sui testnet, verify the sender is the user's linked wallet address (requirePlayer: initData or session), and parse the Climbed and RunEnded events with @lofi/sdk. Store runs(path_json = ledge sequence with golden/saved flags) and update scores for the season (global and the group code if present). Store last_played_day. Never trust client-sent numbers. Only the chain data counts.
  - Group codes come from start_param grp_<code> in VALIDATED initData. Also store chat_instance for analytics.
- GET /api/leaderboard?scope=group|global|friends: group uses the startParam group code from initData; global reads the on-chain Leaderboard via the SDK (with backend scores as a cache); friends is a stretch goal (return 501 for now).
- GET /api/ghost/:code: returns the stored path for a ghost share code.
- POST /api/reminders/optin { hour } (requireTelegram): only accept if the user granted write access (the client calls WebApp.requestWriteAccess first; also trust user.allows_write_to_pm from validated initData when present). Store remind_hour (0-23 UTC).
- scheduled(): every 15 min:
  1. Index: if needed, poll recent RunEnded events for the package (VERIFY the event query API for the chosen client) to backfill scores.
  2. Reminders: users with allows_write = 1, remind_hour == current UTC hour, last_reminded_day != today and last_played_day != today. Send at most ONE message per user per day: "Lofi is still at base camp. Today's runs are ready." with a web_app Play button. Throttle ≤ 25 msg/s overall, and honour 429 retry_after. On 403 (blocked bot) set allows_write = 0.
  3. Streak notice (stretch, behind flag STREAK_NOTICES=false).

Acceptance criteria (vitest with mocked Sui client and Bot API): run/report rejects another user's digest; scores update for both global and group; reminders send once per day, skip users who played today, and throttle; 403 disables the reminder.
Commands: pnpm --filter server test.
Commit when green: "feat(server): indexer, group boards, ghost paths, opt-in reminders".
```

---

## Prompt 14: Game scaffold, platform adapter, Telegram SDK init 🎮

```text
Goal: the frontend shell that runs both inside Telegram and as a plain web app.

Create in apps/game/src:
- platform/types.ts: interface Platform {
    kind: "telegram" | "web";
    init(): Promise<void>;
    auth(): Promise<{ header: Record<string,string>; displayName: string; startParam?: string }>;
    storage: { get(k): Promise<string|null>; set(k,v): Promise<void> };
    openLink(url: string): void;   // external links: faucet, Slush deep links, Suiscan
    haptic(kind: "ledgeLight"|"ledgeMedium"|"ledgeHeavy"|"crack"|"golden"|"avalanche"|"nearMiss"|"cashOut"|"select"): void;
    mainAction(opts: { label: string; color?: string; shine?: boolean; progress?: boolean; onClick: () => void } | null): void;
    secondaryAction(opts | null): void;
    back(onBack: (() => void) | null): void;
    share(p: { kind: "ghost"|"referral"; code: string; text: string }): Promise<void>;
    requestNotifications(): Promise<boolean>;
    theme(): { bg: string; text: string; hint: string; button: string; buttonText: string; scheme: "light"|"dark" };
    safeArea(): { top: number; bottom: number; left: number; right: number };
  }
- platform/telegram.ts (Mini App): load https://telegram.org/js/telegram-web-app.js in index.html <head> BEFORE the bundle. In init():
  - ready() and expand()
  - disableVerticalSwipes() (7.7+)
  - if isVersionAtLeast("8.0"): requestFullscreen(), and on fullscreenFailed stay expanded; lockOrientation() (8.0+)
  - setHeaderColor("#1B2A4A") and setBottomBarColor("#1B2A4A") (7.10+)
  - listen to themeChanged, viewportChanged, safeAreaChanged and contentSafeAreaChanged, and write CSS vars
  - auth() returns header { "X-Telegram-Init-Data": WebApp.initData } and uses initDataUnsafe ONLY for displayName and startParam display
  - haptic() maps to HapticFeedback: ledgeLight→impactOccurred("light"), ledgeMedium→"medium", ledgeHeavy→"heavy", crack→"rigid", golden→notificationOccurred("success"), avalanche→notificationOccurred("error") + impactOccurred("heavy"), nearMiss→notificationOccurred("warning"), cashOut→notificationOccurred("success"), select→selectionChanged(). Respect the settings toggle.
  - mainAction/secondaryAction use MainButton/SecondaryButton setParams (text, color, text_color, has_shine_effect), showProgress/hideProgress, onClick/offClick (remove old handlers).
  - back() uses BackButton.
  - storage uses CloudStorage (6.9+), falling back to localStorage. No keys are stored anywhere: the wallet holds them.
  - openLink(url) uses WebApp.openLink for https links (opens outside Telegram). Slush universal links (my.slush.app) also go through openLink. VERIFY on iOS and Android that my.slush.app links opened with openLink hand off to the Slush app.
  - share(): ghost → switchInlineQuery("ghost_<code>", ["users","groups"]) (6.7+); referral → openTelegramLink("https://t.me/share/url?url=<direct link with startapp=ref_code>&text=..."). VERIFY the share/url format.
  - requestNotifications() → requestWriteAccess (6.9+)
  - Guard every call with isVersionAtLeast and document the versions.
- platform/web.ts (fallback path 2, and the Slush in-app browser route): auth via a link code from the bot or Mini App (?link=<code> → POST /api/link/code/claim → wallet link → session bearer token); Telegram OIDC stays an optional stub; openLink = window.open; storage via localStorage + IndexedDB, haptic via navigator.vibrate where available, an in-page fixed bottom button component for mainAction/secondaryAction, the browser history API for back, the Web Share API with a copy-link fallback for share, theme from the icy palette and prefers-color-scheme.
- platform/index.ts: pickPlatform() returns telegram if window.Telegram?.WebApp?.initData is non-empty, otherwise web.
- styles.css: safe-area CSS using var(--tg-content-safe-area-inset-top) etc. with env(safe-area-inset-*) fallbacks, plus the icy palette CSS variables (Frost Navy #1B2A4A, Lofi Blue #5B8FD4, Ice Cyan #7FD8F5, Snow White #F5FAFF, Mist Lavender #B8B5E8, Ember Gold #F5B942, Scarf Red #D9483B). Menus use --tg-theme-* when present.
- i18n: all UI strings go in src/i18n/en.json through a t(key) helper. Copy must pass pnpm lint:wording.
- An ESLint rule (no-restricted-imports) forbids importing platform/telegram from src/game and src/screens.

Acceptance criteria: pnpm --filter game build passes; a unit test with a fake window.Telegram.WebApp checks init calls and the haptic mapping; the web adapter is chosen when initData is empty; the lint rule catches a forbidden import.
Commands: pnpm --filter game test && pnpm --filter game build && pnpm lint:wording.
Commit when green: "feat(game): platform adapter (telegram + web) and Telegram init".
```

---

## Prompt 15: Wallet connect (dApp Kit + Slush), link, testnet SUI onboarding 🎮👛

```text
Goal: let players connect their own Sui wallet (Slush first), link it to their Telegram player, get testnet SUI, and sign and pay for every game transaction themselves.

Docs to follow (quote them in comments, and VERIFY anything not shown there):
- sdk.mystenlabs.com/dapp-kit (new dApp Kit: @mysten/dapp-kit-react + @mysten/dapp-kit-core, createDAppKit, DAppKitProvider, signAndExecuteTransaction, signPersonalMessage)
- sdk.mystenlabs.com/slush-wallet/dapp and /slush-wallet/deep-linking

Create in apps/game/src/chain and src/screens:
- chain/dappkit.ts:
  - createDAppKit({ networks: ['testnet'], defaultNetwork: 'testnet', createClient: (network) => new SuiGrpcClient({ network, baseUrl: 'https://fullnode.testnet.sui.io:443' }), autoConnect: true, slushWalletConfig: { appName: "Lofi's Climb" } }).
    - VERIFY the slushWalletConfig field names; the docs only say it configures Slush and null disables it.
    - enableBurnerWallet: true ONLY when import.meta.env.DEV && VITE_BURNER_WALLET === 'true' (the docs call it dev-only; we use it for E2E).
  - Register the dAppKit type for hooks and wrap the app in DAppKitProvider.
  - Do NOT also call registerSlushWallet: dApp Kit already includes the Slush web wallet.
- Connect routes (decide in this order; Telegram adapter only):
  A. Inside the Telegram webview: dApp Kit connect modal → Slush.
     - With no Slush extension, this falls back to the Slush web wallet, which opens a popup with window.open and answers through window.opener.postMessage (seen in @mysten/window-wallet-core).
     - UNVERIFIED: whether Telegram's iOS, Android, Desktop and Web clients allow that popup and keep window.opener.
     - Detect failure: window.open returns null, the popup closes at once, or there's no answer in 60 s. Then offer route B.
  B. "Play in the Slush app": POST /api/link/code, then platform.openLink(`https://my.slush.app/browse/${APP_URL}/?link=${code}`).
     - The my.slush.app/browse/<url> universal link is documented. It opens the Slush app's in-app browser on mobile, or the Slush web app if Slush isn't installed.
     - VERIFY whether the nested URL must be URL-encoded (the docs say to encode parameter values, but their browse examples aren't encoded).
     - There, the game runs with the web adapter, Slush is found through the Wallet Standard, and the link code ties the session to the Telegram player.
     - There's no MainButton or haptics in this route: the web adapter's in-page buttons and navigator.vibrate take over.
  C. Desktop: the same link opened in a normal browser with the Slush extension, found through the Wallet Standard.
  - Show only Slush by default. Other Wallet Standard Sui wallets sit behind "Other wallets" (allowed, not promoted).
- chain/link.ts:
  - After connecting: POST /api/link/nonce { address }, then show the exact message from the server.
  - dAppKit.signPersonalMessage({ message: new TextEncoder().encode(message) }), then POST /api/link/verify { nonce, signature }.
  - Store the session in memory (in the web route, also in sessionStorage).
  - Subscribe to dAppKit.stores.$connection. If the connected address stops matching the linked one, pause play and offer "Switch back" or "Link this account" (address_change flow from prompt 11).
- chain/network.ts:
  - Block play unless the connected account supports 'sui:testnet' (check account.chains).
  - If it doesn't, show steps to switch Slush to Testnet (VERIFY the Slush menu path; third-party guides say Settings > Network).
- chain/tx.ts: send(tx: Transaction):
  - Show the "Approve in your wallet" overlay with what the step does, e.g. "Climb to ledge 9".
  - Call dAppKit.signAndExecuteTransaction({ transaction: tx }).
  - On result.FailedTransaction, map the Move abort code to friendly copy.
  - On user rejection, show "Not sent. Tap again when ready."; the run is unchanged on chain.
  - On insufficient gas, open GetTestnetSui.
  - Parse the game events from the executed transaction (VERIFY how to read events from the result or by digest with the current client) and return { digest, events }.
  - Never sign anything except transactions built by @lofi/sdk.
- screens/ConnectWallet.tsx (copy in wallet.en.json): what a wallet is, that this is testnet with no real money, that you pay a tiny testnet gas fee per step, and a Connect Slush button. Link to slush.app for installing.
- screens/GetTestnetSui.tsx (copy in wallet.en.json):
  - Show the address with a copy button, and the testnet SUI balance (VERIFY the getBalance call on SuiGrpcClient).
  - Steps:
    1. Copy your address.
    2. Open https://faucet.sui.io (platform.openLink), choose Testnet, paste the address and request testnet SUI. Alternative: the testnet faucet built into Slush (sui.io mentions it; VERIFY where it is in the app). Developers can also use `sui client faucet`.
    3. Come back. The balance refreshes every 5 s for 2 minutes.
  - Show "A full run costs about <X> testnet SUI" using the GAS_PER_STEP_MIST constant measured in prompt 6. Recommend at least 20 runs' worth before playing.
  - Faucet limits and amounts aren't documented here, so don't promise an amount.
- chain/state.ts: profile, activeRun, bestLedge, runsLeft, streak, missions, season, balance. Refresh from chain reads after each transaction.
- First-run flow: Connect → Link (sign message) → GetTestnetSui (only if the balance is under the minimum) → create_profile (player pays) → Tutorial.

Acceptance criteria:
- Unit tests with a mocked dAppKit: the link flow sends the exact server message; an address change pauses play; rejection keeps the state; insufficient gas opens onboarding; nothing in apps/game creates or stores private keys (grep for Keypair/fromSecretKey outside tests).
- A spike BEFORE prompt 16, documented in docs/wallet-spike.md with dates and client versions: route A on Telegram iOS, Android, Desktop and Web; route B on iOS and Android. Record whether connect, signPersonalMessage and signAndExecuteTransaction work. Decision rule: if route A fails on a platform, that platform defaults to route B.
- Check whether Slush or the other wallets you test offer any auto-approve or trusted-app setting for testnet. None is documented by Slush (Nightly's Auto-Confirm is described by sui.io for trusted apps only). Record the findings, and never rely on one.

Commands: pnpm --filter game test && pnpm --filter game build; manual spike on real devices.
Commit when green: "feat(game): wallet connect (dApp Kit + Slush), link, testnet SUI onboarding".
```

---

## Prompt 16: Climb scene: tension, haptics, cash out 🎮⛰

```text
Goal: the Phaser 3 climb scene that matches the spec's game screen.

Create in apps/game/src/game:
- ClimbScene.ts:
  - Portrait cliff with 15 numbered ledges and Lofi on the current ledge (placeholder sprite from prompt 21).
  - A dashed BEST line at the player's best ledge.
  - An optional translucent ghost Lofi that replays a friend's path (from /api/ghost/:code) one ledge per climb.
  - HUD (React overlay in the content safe area): altitude, streak flame, risk meter showing the NEXT ledge's risk from @lofi/sdk riskAt(), and a runs-left chip.
  - A big round cyan CLIMB button at thumb height (React overlay). The MainButton via platform.mainAction shows "CASH OUT <m>" (Ember Gold), with shine when the run is within 1 ledge of the best.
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
  - Haptics map via platform.haptic:
    - safe ledges 1–7: ledgeLight; 8–10: ledgeMedium; 11+: ledgeHeavy, then crack
    - golden: golden; avalanche: avalanche
    - near miss on the result: nearMiss; cash out: cashOut
  - reduce-motion setting: no shake and no flashes. Sound and haptics toggles.
- audio.ts: three placeholder loop layers with crossfades (Web Audio). Start on the first user tap.
- Pure helpers with tests: tensionLevel(ledge) → 0|1|2 and hapticFor(event, bestLedge) → kind[].

Acceptance criteria: helper unit tests pass; the scene renders in web mode with a mocked chain (VITE_MOCK_CHAIN=true uses a local RNG with the same odds for UI work); build passes; no Telegram imports in src/game.
Commands: pnpm --filter game test && pnpm --filter game build && pnpm --filter game dev (manual: mock mode).
Commit when green: "feat(game): climb scene with tension effects and haptics".
```

---

## Prompt 17: Results, near-miss, one-tap restart, out of runs 🎮🔁

```text
Goal: the result loop that keeps players going.

Create in apps/game/src/screens:
- ResultCashOut.tsx: flag plant, count-up of banked altitude, a "New best!" chip or "+<m> to your best", mission ticks animated from the updated profile, and a badge-upgrade prompt if the best crossed 200 or 500 (calls claimBadge). MainButton: CLIMB AGAIN. SecondaryButton: Share climb.
- ResultAvalanche.tsx: comic tumble (no harsh red), near-miss banner "1 ledge from your best!" when isNearMiss (nearMiss haptic), a "Ledge X · Best Y" card. MainButton: CLIMB AGAIN. SecondaryButton: Share climb.
- One-approval restart: CLIMB AGAIN sends restartAndClimb (cash_out of the finished run if it still exists, then start_run, then the first climb) as ONE transaction the player approves and pays for, and goes straight to the climb scene animating ledge 1. After an avalanche the dead Run is cleaned up inside this same transaction, so the player never needs a separate approval for it. Measure tap → animation and show it in a dev overlay.
- Cash out: the MainButton calls cashOutAndClaim (cash_out plus any claimable missions and the badge upgrade in ONE approval), then POST /api/run/report { digest, groupCode, ghostCode } (codes from the startParam context), then shows the result.
- Low balance: if the balance is below one run's estimated cost (estimateRunCost from @lofi/sdk), replace CLIMB AGAIN with GET TESTNET SUI (opens GetTestnetSui).
- OutOfRuns.tsx: streak flame, "Next runs at 00:00 UTC" plus local time, missions that still grant runs, and a REMIND ME DAILY MainButton → platform.requestNotifications() then POST /api/reminders/optin { hour } (hour picker, default the current hour).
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
- Missions.tsx: today's 3 missions from the Profile, with progress bars and "Claim +1 run" (claimMission), disabled when the bonus cap is reached. BackButton.
- StreakCalendar.tsx: a 7-day flame strip plus a month grid built from StreakUpdated events or the profile (current count, freezes held, next freeze at day 7). Explain freezes in plain words.
- Badge.tsx: the badge shown as an in-game item (Snow Pup / Ice Climber / Summit Yeti art), best altitude, a progress bar to the next tier, and a claim button when eligible. No trading or transfer language.
- Leaderboard.tsx: tabs This group / Global (Friends tab hidden until implemented), a podium plus rows 4–10, your row pinned, and a season time-left chip. The group tab is only shown when the app was opened with grp_<code>. SecondaryButton "Post to group" in group context (sends /top through the bot via a server endpoint).
- Settings.tsx: sound, haptics and reduce-motion toggles saved in platform.storage (CloudStorage in Telegram), a link to the On-chain proof screen, and a "How the odds work" sheet showing the 15-ledge table from @lofi/sdk.
- Navigation: a menu sheet from the HUD, with BackButton on every meta screen.

Acceptance criteria: component tests (vitest + Testing Library) for mission claim enablement, badge progress math and leaderboard pinning; build passes; wording lint passes.
Commands: pnpm --filter game test && pnpm --filter game build && pnpm lint:wording.
Commit when green: "feat(game): missions, streak calendar, badge, leaderboard, settings".
```

---

## Prompt 19: On-chain proof screen and wording guard 🎮🔎

```text
Goal: put every Sui detail on ONE quiet screen and enforce the wording rules.

Create:
- apps/game/src/screens/OnChainProof.tsx (Settings > On-chain proof). Copy comes ONLY from src/i18n/proof.en.json. It shows:
  - connected wallet name and address (copy button), Profile object ID, Package ID, network "Sui testnet", testnet SUI balance and the gas spent by your last run
  - the last 10 transaction digests from local state with links https://suiscan.xyz/testnet/tx/<digest> (VERIFY the Suiscan path format) and a package link https://suiscan.xyz/testnet/object/<PACKAGE_ID>
  - "How fairness works": a private entry function, on-chain randomness, the odds stored in GameConfig, and the odds table
  - a custody note: "Your wallet holds your keys and pays a small testnet gas fee for each step. Lofi's Climb never sees your keys." plus Disconnect and Link another account (address_change flow)
  - Links open with platform-safe external link handling (openLink in Telegram)
- scripts/check-wording.ts upgrade: also scan .tsx files under apps/game/src (except OnChainProof.tsx, ConnectWallet.tsx, GetTestnetSui.tsx and the wallet overlay) for string literals containing banned words, so hard-coded copy can't bypass en.json. Apply the "banned everywhere" list to wallet.en.json and proof.en.json, and require the phrase "testnet SUI" wherever SUI appears.
- A CI-style test that fails if OnChainProof is reachable from anywhere other than Settings, or if wallet screens are reachable outside the onboarding flow, the approve overlay, low-balance prompts and Settings.

Acceptance criteria: pnpm lint:wording passes; deliberately adding "wallet" to en.json, or "earn" to wallet.en.json, makes it fail (test this, then revert); build passes.
Commands: pnpm lint:wording && pnpm --filter game build && pnpm --filter game test.
Commit when green: "feat(game): on-chain proof screen and wording guard".
```

---

## Prompt 20: Ghost challenges, referrals, startapp routing 🎮🤝

```text
Goal: Telegram-native sharing that brings friends in.

Create:
- apps/game/src/social/startParam.ts: parse the start param (from platform.auth().startParam, which is display-only; the server re-reads the validated value). Patterns: ref_<code>, ghost_<code>, grp_<code>. Codes are [A-Za-z0-9_-] and short (≤ 32 chars; VERIFY the startapp length limit in the Telegram docs).
- On launch with ghost_<code>: load /api/ghost/:code, show "Beat <name>'s climb: ledge N", and run the ghost in ClimbScene. A mission progresses when you beat it (server-side check in /api/run/report).
- On launch with ref_<code>: POST /api/referral/accept (server stores referred_by once; no reward in the MVP; reward via ReferralBook is a STRETCH goal and stays behind a flag).
- On launch with grp_<code>: set the group context for /api/run/report and the leaderboard tab.
- Share climb (SecondaryButton): the server creates a ghost share code (POST /api/share/ghost { digest }), then platform.share({ kind: "ghost", code }) → switchInlineQuery("ghost_<code>", ["users","groups"]). If WebApp.shareMessage is available (8.0+), prefer POST /api/share/prepare + shareMessage(id).
- Invite friends (Settings): platform.share({ kind: "referral", code }) with the direct link https://t.me/<bot>/<app>?startapp=ref_<code>.
- Stretch (flag SHARE_TO_STORY): shareToStory(<APP_URL>/share/<code>.png, { text }) (7.8+); story widget links are Premium-only, so the bot name goes in the text.
- Server: /api/share/ghost and /api/referral/accept, plus the beat-ghost check.

Acceptance criteria: unit tests for startParam parsing (valid/invalid); a server test that a referral can be accepted only once and never by yourself; manual: sharing in a test chat produces the inline card with a working button.
Commands: pnpm -r test && pnpm --filter game build.
Commit when green: "feat: ghost challenges, referrals and startapp routing".
```

---

## Prompt 21: Art and asset placeholders 🎨

```text
Goal: placeholder art and audio so the game is fully playable and easy to reskin.

Create in apps/game/public and src/assets:
- SVG placeholders (simple, cute, original; NOT copies of official Lofi art): lofi-idle.svg, lofi-climb-1.svg, lofi-climb-2.svg, lofi-tumble.svg, lofi-flag.svg, ghost.svg, ledge.svg, ledge-golden.svg, crack-1.svg, crack-2.svg, bg-sky.svg (Frost Navy → Mist Lavender gradient), snow particles.
- Badges: public/badges/0.png, 1.png, 2.png (512×512, rendered from SVG with a script) for Snow Pup, Ice Climber and Summit Yeti. These URLs are what set_badge_art stores.
- Loading icon and logo: public/logo-1024.png (1:1) for BotFather and the hackathon.
- Audio placeholders: 3 short loopable layers and sfx (step, crack, golden chime, avalanche, flag) generated with a tiny script (WebAudio/OfflineAudioContext or a CC0 source listed in ASSETS.md).
- src/assets/manifest.ts: one typed manifest for Phaser preload; DeviceStorage/IndexedDB caching hook (optional).
- ASSETS.md: every asset, its license/source, and a note: "Lofi the Yeti is the Lofi team's IP. Replace placeholders with official assets only with written permission."

Acceptance criteria: the build includes all assets; no 404s in web mock mode (check the console); total initial payload < 2 MB.
Commands: pnpm --filter game build && du -sh apps/game/dist.
Commit when green: "feat(game): placeholder art, badges, audio, manifest".
```

---

## Prompt 22: End-to-end testing with a test bot 🧪🤖

```text
Goal: confidence across contracts, server, game and Telegram.

Create:
- tests/e2e/web.spec.ts (Playwright): start the game in web mode against a local server (wrangler dev) using dApp Kit's dev-only burner wallet (VITE_BURNER_WALLET=true, local only) on testnet, or VITE_MOCK_CHAIN=true for CI. Script: first launch → connect → link (sign message) → profile → climb 3 times → cash out → result → CLIMB AGAIN → out of runs after the daily limit (mock) → missions → leaderboard → proof screen. Assert no banned words are visible outside the proof screen.
- tests/e2e/initdata.spec.ts: call the deployed server with forged and expired initData and expect 401; call with a correctly signed test initData (test bot token) and expect 200.
- scripts/testnet-e2e.ts: a headless script against real testnet + server that links a throwaway TEST key (TEST_PLAYER_SECRET_KEY, faucet-funded, never committed) with a signed message, creates a profile, does startAndClimb and climbs until the end or cashes out at ledge 3 (all paid by the test key), reports the run, prints Suiscan links and the total gas spent.
- docs/manual-telegram-test.md: a checklist using a SEPARATE test bot (and optionally Telegram's test environment):
  - open from the menu button, /start Play, the direct link, and a group /play link
  - fullscreen and safe areas on iOS/Android/Desktop
  - haptics at each moment, MainButton/SecondaryButton/BackButton
  - CloudStorage settings persist; the wallet stays connected after closing/reopening (dApp Kit autoConnect)
  - wallet: connect Slush (route A) in the webview, the "Play in Slush" route B, link signature, a rejected approval, a low balance → faucet steps, wrong network (mainnet) → switch prompt, account switched in the wallet → re-link prompt
  - count wallet approvals in one full run and note the time each takes
  - reminder opt-in and /stop
  - inline ghost card in a chat
  - theme switch (light/dark)
  - offline and slow network behaviour
- A GitHub Actions workflow (.github/workflows/ci.yml): pnpm install, sui move test (install the Sui CLI per the docs; VERIFY the install action), pnpm -r test, pnpm -r build, pnpm lint:wording, and Playwright in mock mode.

Acceptance criteria: CI passes on a branch; scripts/testnet-e2e.ts succeeds once against testnet; the manual checklist is complete with dates.
Commands: pnpm -r test && pnpm exec playwright test && pnpm tsx scripts/testnet-e2e.ts.
Commit when green: "test: e2e web, initData, testnet flow, manual Telegram checklist, CI".
```

---

## Prompt 23: Deploy frontend and backend 🚀

```text
Goal: live HTTPS URLs for the Mini App and the server, wired to the bot.

Do:
- apps/server:
  - wrangler d1 create lofi-climb (once) and put the ID in wrangler.toml
  - wrangler d1 migrations apply DB --remote
  - set secrets with wrangler secret put: BOT_TOKEN, BOT_WEBHOOK_SECRET, SESSION_SECRET
  - set vars from deployments/testnet.json (scripts/sync-env.ts prints the commands)
  - wrangler deploy
  - print the server URL
- apps/game: VITE_API_URL=<server URL>, VITE_APP_URL, VITE_FAUCET_URL, the VITE_ deployment IDs, VITE_BURNER_WALLET=false; pnpm --filter game build; deploy dist with wrangler pages deploy (create the project once). Alternative: Vercel (vercel deploy --prod) documented in docs/deploy.md.
- Security headers for the game (_headers file on Pages): Content-Security-Policy allowing self, https://telegram.org (the SDK script), the server URL, the Sui testnet fullnode (https://fullnode.testnet.sui.io), and the Slush web wallet origin https://my.slush.app (the default origin in @mysten/slush-wallet); VERIFY which other origins the dApp Kit and Slush need by watching CSP reports; frame-ancestors must allow Telegram's web clients (VERIFY which origins; at least https://web.telegram.org). Also Referrer-Policy and X-Content-Type-Options.
- Bot wiring: pnpm tsx scripts/set-webhook.ts (secret_token) and pnpm tsx scripts/set-menu-button.ts.
- scripts/deploy-all.sh: deploy-testnet.sh (optional --skip-publish) → sync-env → server deploy → game build/deploy → set-webhook → set-menu-button → print the bot link https://t.me/<BOT_USERNAME>/<MINI_APP_SHORT_NAME>.
- docs/deploy.md: every step, plus the BotFather steps that are manual (see telegram-mini-app-guide.md).

Acceptance criteria: GET <server>/health ok; getWebhookInfo shows the URL with no recent errors; the game URL loads over HTTPS; opening the Mini App from the test bot completes a run on testnet.
Commands: ./scripts/deploy-all.sh; curl <server>/health.
Commit when green: "chore(deploy): pages + workers + webhook + menu button".
```

---

## Prompt 24: Polish and accessibility ✨♿

```text
Goal: make it feel great and inclusive without changing the rules.

Do:
- Performance: preload and cache assets (DeviceStorage in Telegram, the Cache API on the web); keep 60 fps on mid-range Android; pause the music and loop on WebApp "deactivated" and resume on "activated" (8.0+).
- Feel: easing on ledge moves, a squash/stretch on Lofi, snow particles, a 150 ms anticipation before the reveal (never fake the outcome), and a count-up on cash out.
- Accessibility:
  - Climb and Cash out differ by colour, position AND label
  - minimum 44 px touch targets and WCAG AA text contrast on the icy palette
  - screen-reader labels on HUD values and buttons
  - reduce motion honours prefers-reduced-motion
  - haptics, sound and motion each toggle
  - no information conveyed by haptics alone
- Resilience: an offline/slow banner; rebuild and resend a transaction once when it fails because objects changed (stale versions); a clear error copy table in en.json; never lose a live Run (resume it on reopen via getActiveRun).
- First-run tutorial: one screen, three panels, skippable, stored in CloudStorage.
- addToHomeScreen prompt after a 3-day streak (8.0+), behind a check.
- Lighthouse/axe pass on the web build.

- Fewer wallet interruptions (without breaking the randomness rules): build the next climb transaction in advance while the previous animation plays; keep the approve overlay short; a setting "Cash out automatically at ledge N" is NOT allowed (it would need another approval anyway), so instead show the risk clearly before each approval.

Acceptance criteria: axe has no serious issues; approval → animation p50 is logged under 2 s on testnet; reopening mid-run resumes it; all tests and the wording lint pass.
Commands: pnpm -r test && pnpm --filter game build && pnpm lint:wording.
Commit when green: "feat(game): polish, accessibility and resilience".
```

---

## Prompt 25: Demo-mode seed, README and judge docs 🎬📚

```text
Goal: a smooth demo and docs judges can follow in 60 seconds.

Create:
- scripts/seed-demo.ts: against testnet, creates 8 throwaway TEST players (keys in deployments/demo-keys.local.json, gitignored; fund each from https://faucet.sui.io or by sending testnet SUI from the deployer address), links them through a dev-only server route enabled ONLY when DEMO_SEED=true (with a test initData signer), and plays scripted climbs so the global board and one demo group have realistic entries. Also creates one ghost code for the demo. Prints the group link and the ghost link.
- A demo flag in the server (DEMO_MODE=true): extra logging of digests for the video. NEVER changes odds.
- README.md (root), with these sections:
  - pitch and GIF
  - Try it in 2 minutes: install Slush and switch it to Testnet → get testnet SUI at https://faucet.sui.io → open t.me/<bot>/<app> → connect Slush and sign the link message → climb (approve each step) → cash out → Settings > On-chain proof → Suiscan
  - bot link and testnet Package ID with Suiscan/Suivision links
  - how to play and the odds table
  - architecture (mermaid)
  - fairness: private entry, local generator, PTB rule, gas parity
  - identity and custody (Telegram initData, your own Slush wallet, the signed link message; players pay their own testnet gas, and the typical cost per run from contracts/GAS.md)
  - Telegram integration
  - local dev
  - deploy (deploy-all.sh)
  - testing
  - policy note: Telegram Bot Developer Terms section 7 + Blockchain Guidelines; path 1 chosen with the risk accepted; the fallback switch to the web app
  - ethics: free, no wagering, run caps, opt-in reminders
  - roadmap and stretch goals
  - credits and the Lofi IP notice
  - MIT license
- docs/: rules-and-odds.md, contracts.md (objects, functions, events), telegram.md (setup, initData, haptics map, storage), security.md (threat model: initData spoofing, link-message replay, address swapping, abort-filtering, gas-limit attack, wallet phishing look-alikes, testnet reset), demo-script.md (the 3–5 min video timeline from the spec), fallback.md (switching to path 2 in a day).
- Submission checklist in docs/submission.md: title, description, 1:1 logo, bot link, Package ID on testnet, explorer link, public repo, YouTube demo, website URL, docs, fresh deploy before judging, Lofi IP confirmation.

Acceptance criteria: a fresh clone can follow the README to run tests and the mock mode; every link in the README resolves; seed-demo.ts runs on testnet.
Commands: pnpm -r test && pnpm tsx scripts/seed-demo.ts && pnpm lint:wording.
Commit when green: "docs: README, judge docs, demo seed".
```

---

## Fix-it prompt (template)

```text
Something is broken. Fix it with the smallest safe change and keep every rule in .cursor/rules/lofi-climb.mdc.

What I ran: <command>
What I expected: <expected>
What happened (full error/log): <paste>
Files I think are involved: <paths or "unknown">

Steps:
1. Reproduce the failure and explain the root cause in 2–3 sentences.
2. Check the official docs if an API is involved (core.telegram.org, docs.sui.io, sdk.mystenlabs.com incl. /dapp-kit and /slush-wallet) and quote the relevant line. Don't guess API names.
3. Fix it, and add or adjust a test that would have caught it.
4. Run: <the same command> plus pnpm -r test, and sui move test if contracts changed.
5. Summarise the change, the test and any // VERIFY left.
Commit when green: "fix: <short description>".
```

## Review prompt (security and gas)

```text
Do a security and gas review of the whole repo against .cursor/rules/lofi-climb.mdc and the spec. Don't change code yet. Write docs/review-<date>.md with findings ranked Critical/High/Medium/Low, each with file:line, why it matters and a concrete fix.

Check at least:
Move / randomness:
- Every function taking &Random is a private entry fun. No RandomGenerator parameter anywhere.
- All random values are drawn before branching. Every branch after a random draw has about the same gas (no object create/delete on one branch only). Profile climb's branches with the CLI gas output (VERIFY flags) and paste the numbers.
- No PTB path needs commands after a Random call other than TransferObjects/MergeCoins (check the SDK builders).
- Daily limit, streak and missions math vs. the spec. Leaderboard bounded at 10. roll_season can't be called early. Odds changes only at roll_season.
- Soulbound Profile (no store). Run bound to its profile. cash_out checks the profile ID.
Server:
- initData: HMAC exactly as the Telegram docs say, constant-time compare, auth_date freshness, replay handling. initDataUnsafe never used server-side.
- The wallet link: nonce single-use and short-lived, the message names the Telegram ID, address, domain and testnet, the signature is verified (incl. zkLogin accounts), address changes need confirmation. Sessions are HMAC-signed and expire. No sponsorship code or keys exist on the server.
- The webhook checks X-Telegram-Bot-Api-Secret-Token. Bot rate limits and 429 handling. Reminders are opt-in, at most 1/day, and stop on 403.
- run/report trusts only chain data. CORS locked to APP_URL.
Client:
- No secrets in the bundle (grep the dist for key patterns). The game never creates or stores private keys. Only @lofi/sdk-built transactions are sent to the wallet. CSP present.
- Every climb is its own transaction; batching only as allowed (start+first climb, cash out+claims, cash out of a finished run+restart).
- Wording lint passes. Wallet UI only on onboarding, the approve overlay, low-balance prompts and Settings. Always "testnet SUI". No buying or mainnet prompts.
Ops:
- deploy-testnet.sh is reproducible after a testnet reset. deployments/testnet.json is current. Gas per run measured and the onboarding copy matches it.

Finish with a prioritised fix list I can paste back as Fix-it prompts.
```
