# lofi_climb

Sui Move package for Lofi's Climb (testnet only). Players sign every transaction
and pay their own testnet gas. Testnet SUI has no value.

`sui move test` is the check. 26 tests, in `tests/profile_tests.move`,
`tests/run_tests.move`, `tests/climb_tests.move`, `tests/game_tests.move` and
`tests/random_tests.move`.

## Modules

| Module | Owns |
| --- | --- |
| `config` | `GameConfig` (shared odds, season, pause, queued odds) and `AdminCap` |
| `events` | Event structs and emit helpers. Fields are plain values, never other structs |
| `missions` | `Mission`, the five kinds, `for_day`, `record` |
| `badge` | `BadgeArt` (three image URLs) and the tier thresholds |
| `profile` | `Profile` (no `store`), `Streak`, `Registry`, the `Display<Profile>` |
| `leaderboard` | `Leaderboard`, best single banked run of the week, top 10 |
| `run` | `Run`, `start_run`, `climb`, `cash_out`, `claim_mission` |

`badge` does not create the display. `profile::init` claims the `Publisher`.
`profile::create_badge_display` then builds the Display V2 for `Profile` on the
shared registry at `0xd`. Testnet no longer accepts `display::new_with_fields`.

## Objects

- **GameConfig** (shared). Risk in bps `[100,200,300,400,500,700,900,1200,1500,1900,2500,3300,4500,6000,7500]`. Altitude in metres `[10,12,14,16,20,24,30,36,44,54,66,80,100,125,200]`. Golden ledge 1 in 20. Base runs 3, bonus cap 3. Season 0 until the first `roll_season`.
- **AdminCap** (owned, `key` + `store`). Held by the publisher. Gates `pause`, `queue_odds` and `set_badge_art`.
- **BadgeArt** (shared). Three URLs. Placeholders are `https://example.invalid/badges/{0,1,2}.png` until an admin sets them.
- **Registry** (shared). `Table<address, ID>`. One profile per address.
- **Profile** (owned, `key` only). Soulbound: it cannot be transferred by another module. Tier 0 below 200 m, tier 1 at 200 m, tier 2 at 500 m.
- **Leaderboard** (shared). At most 10 entries, one per player, the best banked altitude of the season (ties break on the higher ledge).
- **Run** (`key` + `store`). Bound to one profile. `store` lets a programmable transaction transfer it after `start_run` or `climb`. `cash_out` rejects a run whose profile id does not match.

## Randomness rules

`climb` is a private `entry` function. Nothing in this package takes a
`RandomGenerator` as a parameter; `climb` builds one with `random::new_generator`.
Both draws (`0..9999` and `0..gold_one_in-1`) happen before any branch. Every path
then adds a step of 0 or 1, an altitude delta of 0 or the rolled points, and a
golden hit of 0 or 1, writes the same five fields, and emits one `Climbed` event.
No path creates or deletes an object. A programmable transaction may only call `TransferObjects` or
`MergeCoins` after `climb`.

`Climbed.avalanche` means the run died, not the raw roll. A save (second chance)
emits `avalanche = false` and `saved = true`. Second chance stays false in the MVP.

`climb_for_testing` is `public(package)` and `#[test_only]`. It is not `public`,
so the published package still has no public function that takes `&Random`.

## Public and entry functions

| Function | Test |
| --- | --- |
| `config::pause` | `random_tests::pause_blocks_a_new_run` |
| `config::queue_odds` | `game_tests::queued_odds_apply_only_when_the_season_rolls` |
| `badge::set_badge_art` | `random_tests::full_flow_across_days_and_a_season_roll` |
| `badge::tier_for`, `badge::tier_url` | `game_tests::badge_upgrades_at_200_and_500_and_not_twice` |
| `profile::create_profile` | `profile_tests::create_profile_starts_at_tier_zero`, `profile_tests::second_create_profile_aborts` |
| `profile::create_badge_display` | Called once after publish against registry `0xd`. The unit-test runtime cannot construct that system object |
| `profile::claim_badge_upgrade` | `game_tests::badge_upgrades_at_200_and_500_and_not_twice`, `game_tests::second_badge_claim_at_the_same_tier_aborts` |
| `run::start_run` | `run_tests::three_runs_then_the_fourth_aborts`, `run_tests::fourth_run_aborts`, `random_tests::pause_blocks_a_new_run` |
| `run::claim_mission` | `run_tests::claim_adds_a_bonus_run_and_stops_at_the_cap`, `random_tests::full_flow_across_days_and_a_season_roll` |
| `run::cash_out` | `game_tests::avalanche_banks_nothing_and_a_live_run_banks_its_altitude`, `game_tests::a_run_from_an_old_season_gets_no_board_credit` |
| `run::climb` | private `entry`. Body covered by `climb_for_testing` in `random_tests::climb_respects_the_ledge_cap_and_the_points_table` and `random_tests::climbing_a_dead_run_aborts` |
| `leaderboard::roll_season` | `game_tests::roll_season_aborts_before_seven_days`, `game_tests::roll_season_works_after_seven_days` |
| `missions::for_day` | `run_tests::for_day_is_three_distinct_kinds_and_stable` |
| `run::resolve_step` | `climb_tests::resolve_step_boundaries`, `random_tests::ledge_ten_avalanche_count_is_in_a_wide_band` |

`init` and `init_for_testing` run inside every scenario test. `init_for_testing`
is `#[test_only]` and is not in the published bytecode.

## Day, streak, season

The day is `timestamp_ms / 86_400_000` from `Clock` `0x6`. `create_profile` rolls
that day, so the three missions exist immediately. `claim_mission` and `cash_out`
roll before they read missions. A bonus claimed today is still there for the next
`start_run`. A run cashed out after UTC midnight is recorded on the new day's
missions.

A streak grows on the next day. A gap of one day spends one freeze. A wider gap
resets the count to 1. A freeze is earned when the count is a multiple of 7, and
only two are held. Three or more streak days add one bonus run. Claimed missions
add the rest, capped at three bonus runs (six runs in a day).

`roll_season` is permissionless. The first call starts season 1. Later calls wait
until `season_start_ms + 604_800_000`. Queued odds replace the live table in that
call, and the `SeasonRolled` event carries the new season and the hash of the new
odds.
