#[test_only]
module lofi_climb::game_tests;

use lofi_climb::badge::{Self, BadgeArt};
use lofi_climb::config::{Self, AdminCap, GameConfig};
use lofi_climb::events::{Self, RunEnded};
use lofi_climb::leaderboard::{Self, Leaderboard};
use lofi_climb::profile::{Self, Profile, Registry};
use lofi_climb::run;
use sui::clock;
use sui::event;
use sui::object;
use sui::test_scenario;

const PLAYER: address = @0xA11CE;

fun setup(scenario: &mut sui::test_scenario::Scenario) {
    config::init_for_testing(scenario.ctx());
    badge::init_for_testing(scenario.ctx());
    profile::init_for_testing(scenario.ctx());
    leaderboard::init_for_testing(scenario.ctx());
}

fun profile_at(scenario: &mut sui::test_scenario::Scenario, at: u64) {
    let cfg = scenario.take_shared<GameConfig>();
    let lb = scenario.take_shared<Leaderboard>();
    let mut registry = scenario.take_shared<Registry>();
    let art = scenario.take_shared<BadgeArt>();
    let mut clock = clock::create_for_testing(scenario.ctx());
    clock.set_for_testing(at);
    profile::create_profile(&mut registry, &art, &clock, scenario.ctx());
    clock::destroy_for_testing(clock);
    test_scenario::return_shared(registry);
    test_scenario::return_shared(art);
    test_scenario::return_shared(cfg);
    test_scenario::return_shared(lb);
}

fun cash(
    cfg: &GameConfig,
    lb: &mut Leaderboard,
    profile: &mut Profile,
    run: lofi_climb::run::Run,
    at: u64,
    ctx: &mut sui::tx_context::TxContext,
) {
    let mut clock = clock::create_for_testing(ctx);
    clock.set_for_testing(at);
    run::cash_out(cfg, run, profile, lb, &clock, ctx);
    clock::destroy_for_testing(clock);
}

#[test]
fun avalanche_banks_nothing_and_a_live_run_banks_its_altitude() {
    let at = 10 * config::day_ms();
    let mut scenario = test_scenario::begin(PLAYER);
    setup(&mut scenario);
    scenario.next_tx(PLAYER);
    profile_at(&mut scenario, at);
    scenario.next_tx(PLAYER);
    {
        let mut profile = scenario.take_from_sender<Profile>();
        let cfg = scenario.take_shared<GameConfig>();
        let mut lb = scenario.take_shared<Leaderboard>();
        let dead = run::mint_for_testing(object::id(&profile), 0, 4, 80, false, 0, false, scenario.ctx());
        cash(&cfg, &mut lb, &mut profile, dead, at, scenario.ctx());
        assert!(profile::best_altitude(&profile) == 0);
        let live = run::mint_for_testing(object::id(&profile), 0, 4, 80, true, 0, false, scenario.ctx());
        cash(&cfg, &mut lb, &mut profile, live, at, scenario.ctx());
        assert!(profile::best_altitude(&profile) == 80);
        assert!(profile::best_ledge(&profile) == 4);
        test_scenario::return_to_sender(&scenario, profile);
        test_scenario::return_shared(cfg);
        test_scenario::return_shared(lb);
    };
    let ended = event::events_by_type<RunEnded>();
    assert!(events::run_ended_banked(&ended[0]) == 0);
    assert!(events::run_ended_avalanche(&ended[0]));
    assert!(events::run_ended_banked(&ended[1]) == 80);
    scenario.end();
}

#[test]
fun near_best_is_exactly_one_ledge_under() {
    let at = 10 * config::day_ms();
    let mut scenario = test_scenario::begin(PLAYER);
    setup(&mut scenario);
    scenario.next_tx(PLAYER);
    profile_at(&mut scenario, at);
    scenario.next_tx(PLAYER);
    {
        let mut profile = scenario.take_from_sender<Profile>();
        let cfg = scenario.take_shared<GameConfig>();
        let mut lb = scenario.take_shared<Leaderboard>();
        let best = run::mint_for_testing(object::id(&profile), 0, 8, 100, true, 0, false, scenario.ctx());
        cash(&cfg, &mut lb, &mut profile, best, at, scenario.ctx());
        let close = run::mint_for_testing(object::id(&profile), 0, 7, 90, false, 0, false, scenario.ctx());
        cash(&cfg, &mut lb, &mut profile, close, at, scenario.ctx());
        let far = run::mint_for_testing(object::id(&profile), 0, 6, 70, false, 0, false, scenario.ctx());
        cash(&cfg, &mut lb, &mut profile, far, at, scenario.ctx());
        test_scenario::return_to_sender(&scenario, profile);
        test_scenario::return_shared(cfg);
        test_scenario::return_shared(lb);
    };
    let ended = event::events_by_type<RunEnded>();
    assert!(events::run_ended_near_best(&ended[1]));
    assert!(!events::run_ended_near_best(&ended[2]));
    scenario.end();
}

#[test]
fun leaderboard_keeps_ten_sorted_entries_one_per_player() {
    let mut scenario = test_scenario::begin(PLAYER);
    setup(&mut scenario);
    scenario.next_tx(PLAYER);
    {
        let mut lb = scenario.take_shared<Leaderboard>();
        let players = vector[
            @0x1, @0x2, @0x3, @0x4, @0x5, @0x6, @0x7, @0x8, @0x9, @0xA, @0xB, @0xC,
        ];
        let mut i = 0;
        while (i < 12) {
            leaderboard::submit(&mut lb, players[i], (i + 1) * 10, 1);
            i = i + 1;
        };
        leaderboard::submit(&mut lb, @0x1, 5, 1);
        leaderboard::submit(&mut lb, @0xC, 200, 9);
        assert!(leaderboard::len(&lb) == 10);
        assert!(leaderboard::player_at(&lb, 0) == @0xC);
        assert!(leaderboard::altitude_at(&lb, 0) == 200);
        let mut seen = false;
        i = 0;
        while (i < 10) {
            if (leaderboard::player_at(&lb, i) == @0x1) seen = true;
            i = i + 1;
        };
        assert!(!seen);
        test_scenario::return_shared(lb);
    };
    scenario.end();
}

#[test]
fun queued_odds_apply_only_when_the_season_rolls() {
    let mut scenario = test_scenario::begin(PLAYER);
    setup(&mut scenario);
    scenario.next_tx(PLAYER);
    {
        let cap = scenario.take_from_sender<AdminCap>();
        let mut cfg = scenario.take_shared<GameConfig>();
        assert!(config::points_at(&cfg, 0) == 10);
        config::queue_odds(
            &cap,
            &mut cfg,
            vector[100, 200, 300, 400, 500, 700, 900, 1200, 1500, 1900, 2500, 3300, 4500, 6000, 7500],
            vector[11, 12, 14, 16, 20, 24, 30, 36, 44, 54, 66, 80, 100, 125, 200],
        );
        assert!(config::points_at(&cfg, 0) == 10);
        let mut lb = scenario.take_shared<Leaderboard>();
        let mut clock = clock::create_for_testing(scenario.ctx());
        clock.set_for_testing(1_000_000_000);
        leaderboard::roll_season(&mut cfg, &mut lb, &clock);
        assert!(config::points_at(&cfg, 0) == 11);
        assert!(config::season(&cfg) == 1);
        clock::destroy_for_testing(clock);
        test_scenario::return_to_sender(&scenario, cap);
        test_scenario::return_shared(cfg);
        test_scenario::return_shared(lb);
    };
    scenario.end();
}

#[test]
#[expected_failure(abort_code = lofi_climb::config::ESeasonNotOver)]
fun roll_season_aborts_before_seven_days() {
    let mut scenario = test_scenario::begin(PLAYER);
    setup(&mut scenario);
    scenario.next_tx(PLAYER);
    {
        let mut cfg = scenario.take_shared<GameConfig>();
        let mut lb = scenario.take_shared<Leaderboard>();
        let mut clock = clock::create_for_testing(scenario.ctx());
        clock.set_for_testing(1_000_000_000);
        leaderboard::roll_season(&mut cfg, &mut lb, &clock);
        leaderboard::roll_season(&mut cfg, &mut lb, &clock);
        clock::destroy_for_testing(clock);
        test_scenario::return_shared(cfg);
        test_scenario::return_shared(lb);
    };
    scenario.end();
}

#[test]
fun roll_season_works_after_seven_days() {
    let mut scenario = test_scenario::begin(PLAYER);
    setup(&mut scenario);
    scenario.next_tx(PLAYER);
    {
        let mut cfg = scenario.take_shared<GameConfig>();
        let mut lb = scenario.take_shared<Leaderboard>();
        let mut clock = clock::create_for_testing(scenario.ctx());
        clock.set_for_testing(1_000_000_000);
        leaderboard::roll_season(&mut cfg, &mut lb, &clock);
        clock.increment_for_testing(config::week_ms());
        leaderboard::roll_season(&mut cfg, &mut lb, &clock);
        assert!(config::season(&cfg) == 2);
        assert!(leaderboard::season(&lb) == 2);
        clock::destroy_for_testing(clock);
        test_scenario::return_shared(cfg);
        test_scenario::return_shared(lb);
    };
    scenario.end();
}

#[test]
fun badge_upgrades_at_200_and_500_and_not_twice() {
    let at = 10 * config::day_ms();
    let mut scenario = test_scenario::begin(PLAYER);
    setup(&mut scenario);
    scenario.next_tx(PLAYER);
    profile_at(&mut scenario, at);
    scenario.next_tx(PLAYER);
    {
        let mut profile = scenario.take_from_sender<Profile>();
        let cfg = scenario.take_shared<GameConfig>();
        let mut lb = scenario.take_shared<Leaderboard>();
        let art = scenario.take_shared<BadgeArt>();
        let first = run::mint_for_testing(object::id(&profile), 0, 10, 200, true, 0, false, scenario.ctx());
        cash(&cfg, &mut lb, &mut profile, first, at, scenario.ctx());
        profile::claim_badge_upgrade(&art, &mut profile);
        assert!(profile::tier(&profile) == 1);
        let second = run::mint_for_testing(object::id(&profile), 0, 14, 500, true, 0, false, scenario.ctx());
        cash(&cfg, &mut lb, &mut profile, second, at, scenario.ctx());
        profile::claim_badge_upgrade(&art, &mut profile);
        assert!(profile::tier(&profile) == 2);
        test_scenario::return_to_sender(&scenario, profile);
        test_scenario::return_shared(art);
        test_scenario::return_shared(cfg);
        test_scenario::return_shared(lb);
    };
    scenario.end();
}

#[test]
#[expected_failure(abort_code = lofi_climb::config::ENoUpgrade)]
fun second_badge_claim_at_the_same_tier_aborts() {
    let at = 10 * config::day_ms();
    let mut scenario = test_scenario::begin(PLAYER);
    setup(&mut scenario);
    scenario.next_tx(PLAYER);
    profile_at(&mut scenario, at);
    scenario.next_tx(PLAYER);
    {
        let mut profile = scenario.take_from_sender<Profile>();
        let cfg = scenario.take_shared<GameConfig>();
        let mut lb = scenario.take_shared<Leaderboard>();
        let art = scenario.take_shared<BadgeArt>();
        let run = run::mint_for_testing(object::id(&profile), 0, 10, 200, true, 0, false, scenario.ctx());
        cash(&cfg, &mut lb, &mut profile, run, at, scenario.ctx());
        profile::claim_badge_upgrade(&art, &mut profile);
        profile::claim_badge_upgrade(&art, &mut profile);
        test_scenario::return_to_sender(&scenario, profile);
        test_scenario::return_shared(art);
        test_scenario::return_shared(cfg);
        test_scenario::return_shared(lb);
    };
    scenario.end();
}

#[test]
fun a_run_from_an_old_season_gets_no_board_credit() {
    let mut scenario = test_scenario::begin(PLAYER);
    setup(&mut scenario);
    scenario.next_tx(PLAYER);
    profile_at(&mut scenario, 10 * config::day_ms());
    scenario.next_tx(PLAYER);
    {
        let mut cfg = scenario.take_shared<GameConfig>();
        let mut lb = scenario.take_shared<Leaderboard>();
        let mut clock = clock::create_for_testing(scenario.ctx());
        clock.set_for_testing(1_000_000_000);
        leaderboard::roll_season(&mut cfg, &mut lb, &clock);
        clock::destroy_for_testing(clock);
        let mut profile = scenario.take_from_sender<Profile>();
        let stale = run::mint_for_testing(object::id(&profile), 0, 5, 120, true, 0, false, scenario.ctx());
        cash(&cfg, &mut lb, &mut profile, stale, 1_000_000_000, scenario.ctx());
        assert!(leaderboard::len(&lb) == 0);
        assert!(profile::season_altitude(&profile) == 0);
        assert!(profile::best_altitude(&profile) == 120);
        test_scenario::return_to_sender(&scenario, profile);
        test_scenario::return_shared(cfg);
        test_scenario::return_shared(lb);
    };
    scenario.end();
}
