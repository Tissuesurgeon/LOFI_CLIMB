#[test_only]
module lofi_climb::random_tests;

use lofi_climb::badge::{Self, BadgeArt};
use lofi_climb::config::{Self, AdminCap, GameConfig};
use lofi_climb::leaderboard::{Self, Leaderboard};
use lofi_climb::profile::{Self, Profile, Registry};
use lofi_climb::run::{Self, Run};
use std::string;
use sui::clock;
use sui::object;
use sui::random::{Self, Random};
use sui::test_scenario;

const PLAYER: address = @0xA11CE;
const SEED: vector<u8> = x"1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F";

fun world(scenario: &mut sui::test_scenario::Scenario) {
    config::init_for_testing(scenario.ctx());
    badge::init_for_testing(scenario.ctx());
    profile::init_for_testing(scenario.ctx());
    leaderboard::init_for_testing(scenario.ctx());
    random::create_for_testing(scenario.ctx());
}

fun refresh(
    scenario: &sui::test_scenario::Scenario,
    random_state: Random,
): Random {
    let cfg = scenario.take_shared<GameConfig>();
    let lb = scenario.take_shared<Leaderboard>();
    let registry = scenario.take_shared<Registry>();
    let art = scenario.take_shared<BadgeArt>();
    test_scenario::return_shared(cfg);
    test_scenario::return_shared(lb);
    test_scenario::return_shared(registry);
    test_scenario::return_shared(art);
    random_state
}

#[test]
fun climb_respects_the_ledge_cap_and_the_points_table() {
    let mut scenario = test_scenario::begin(@0x0);
    world(&mut scenario);
    scenario.next_tx(@0x0);
    {
        let mut random_state = scenario.take_shared<Random>();
        random_state.update_randomness_state_for_testing(0, SEED, scenario.ctx());
        random_state = refresh(&scenario, random_state);
        test_scenario::return_shared(random_state);
    };
    scenario.next_tx(PLAYER);
    {
        let mut registry = scenario.take_shared<Registry>();
        let art = scenario.take_shared<BadgeArt>();
        let cfg = scenario.take_shared<GameConfig>();
        let lb = scenario.take_shared<Leaderboard>();
        let random_state = scenario.take_shared<Random>();
        let mut clock = clock::create_for_testing(scenario.ctx());
        clock.set_for_testing(10 * config::day_ms());
        profile::create_profile(&mut registry, &art, &clock, scenario.ctx());
        clock::destroy_for_testing(clock);
        test_scenario::return_shared(registry);
        test_scenario::return_shared(art);
        test_scenario::return_shared(cfg);
        test_scenario::return_shared(lb);
        test_scenario::return_shared(random_state);
    };
    scenario.next_tx(PLAYER);
    {
        let cfg = scenario.take_shared<GameConfig>();
        let random_state = scenario.take_shared<Random>();
        let mut profile = scenario.take_from_sender<Profile>();
        let mut clock = clock::create_for_testing(scenario.ctx());
        clock.set_for_testing(10 * config::day_ms());
        let mut run = run::start_run(&cfg, &mut profile, &clock, scenario.ctx());
        let points = vector[10, 12, 14, 16, 20, 24, 30, 36, 44, 54, 66, 80, 100, 125, 200];
        let mut expected: u64 = 0;
        let mut steps: u64 = 0;
        while (run::alive(&run) && run::ledge(&run) < config::max_ledge() && steps < 20) {
            let before_ledge = run::ledge(&run);
            let before_alt = run::altitude(&run);
            run::climb_for_testing(&cfg, &mut run, &random_state, scenario.ctx());
            if (run::ledge(&run) == before_ledge + 1) {
                let delta = run::altitude(&run) - before_alt;
                let pts = points[before_ledge as u64];
                assert!(delta == pts || delta == pts * 3);
                expected = expected + delta;
            } else {
                assert!(run::altitude(&run) == before_alt);
                assert!(run::ledge(&run) == before_ledge);
            };
            steps = steps + 1;
        };
        assert!(run::ledge(&run) <= config::max_ledge());
        assert!(run::altitude(&run) == expected);
        clock::destroy_for_testing(clock);
        run::destroy_for_testing(run);
        test_scenario::return_to_sender(&scenario, profile);
        test_scenario::return_shared(cfg);
        test_scenario::return_shared(random_state);
    };
    scenario.end();
}

#[test]
#[expected_failure(abort_code = lofi_climb::config::ERunOver)]
fun climbing_a_dead_run_aborts() {
    let mut scenario = test_scenario::begin(@0x0);
    world(&mut scenario);
    scenario.next_tx(@0x0);
    {
        let mut random_state = scenario.take_shared<Random>();
        random_state.update_randomness_state_for_testing(0, SEED, scenario.ctx());
        let cfg = scenario.take_shared<GameConfig>();
        let mut run = run::mint_for_testing(object::id_from_address(@0x1), 0, 2, 10, false, 0, false, scenario.ctx());
        run::climb_for_testing(&cfg, &mut run, &random_state, scenario.ctx());
        run::destroy_for_testing(run);
        test_scenario::return_shared(cfg);
        test_scenario::return_shared(random_state);
    };
    scenario.end();
}

/// Wiring check, not a proof of the odds. 1,900 / 10,000 of 2,000 rolls is 380.
/// The band is wide on purpose so a different seed still passes.
#[test]
fun ledge_ten_avalanche_count_is_in_a_wide_band() {
    let mut g = random::new_generator_for_testing();
    let mut avalanches: u64 = 0;
    let mut i: u64 = 0;
    while (i < 2_000) {
        let roll = random::generate_u64_in_range(&mut g, 0, 9_999);
        let gold = random::generate_u64_in_range(&mut g, 0, 19);
        let (avalanche, _, _, _) = run::resolve_step(1_900, 54, roll, gold, false);
        if (avalanche) avalanches = avalanches + 1;
        i = i + 1;
    };
    assert!(avalanches >= 280 && avalanches <= 480);
}

#[test]
fun full_flow_across_days_and_a_season_roll() {
    let mut scenario = test_scenario::begin(@0x0);
    world(&mut scenario);
    scenario.next_tx(@0x0);
    {
        let mut random_state = scenario.take_shared<Random>();
        random_state.update_randomness_state_for_testing(0, SEED, scenario.ctx());
        random_state = refresh(&scenario, random_state);
        test_scenario::return_shared(random_state);
    };
    scenario.next_tx(PLAYER);
    {
        let mut registry = scenario.take_shared<Registry>();
        let art = scenario.take_shared<BadgeArt>();
        let cfg = scenario.take_shared<GameConfig>();
        let lb = scenario.take_shared<Leaderboard>();
        let random_state = scenario.take_shared<Random>();
        let mut clock = clock::create_for_testing(scenario.ctx());
        clock.set_for_testing(10 * config::day_ms());
        profile::create_profile(&mut registry, &art, &clock, scenario.ctx());
        clock::destroy_for_testing(clock);
        test_scenario::return_shared(registry);
        test_scenario::return_shared(art);
        test_scenario::return_shared(cfg);
        test_scenario::return_shared(lb);
        test_scenario::return_shared(random_state);
    };
    scenario.next_tx(PLAYER);
    {
        let mut cfg = scenario.take_shared<GameConfig>();
        let mut lb = scenario.take_shared<Leaderboard>();
        let mut art = scenario.take_shared<BadgeArt>();
        let cap = scenario.take_from_address<AdminCap>(@0x0);
        let random_state = scenario.take_shared<Random>();
        let mut profile = scenario.take_from_sender<Profile>();
        let mut clock = clock::create_for_testing(scenario.ctx());
        clock.set_for_testing(11 * config::day_ms());
        let mut run = run::start_run(&cfg, &mut profile, &clock, scenario.ctx());
        let mut steps: u64 = 0;
        while (run::alive(&run) && run::ledge(&run) < 3 && steps < 6) {
            run::climb_for_testing(&cfg, &mut run, &random_state, scenario.ctx());
            steps = steps + 1;
        };
        run::cash_out(&cfg, run, &mut profile, &mut lb, &clock, scenario.ctx());
        // Finish today's first mission if the short climb did not, then claim it.
        lofi_climb::missions::record(profile::missions_mut(&mut profile), 30, 6, 300, 1, true);
        let mut idx = 0;
        while (idx < 3) {
            let m = profile::mission_mut(&mut profile, idx);
            if (!lofi_climb::missions::claimed(m) && lofi_climb::missions::progress(m) >= lofi_climb::missions::target(m)) {
                run::claim_mission(&cfg, &mut profile, idx, &clock);
                break
            };
            idx = idx + 1;
        };
        let top_up = run::mint_for_testing(object::id(&profile), config::season(&cfg), 10, 500, true, 0, false, scenario.ctx());
        run::cash_out(&cfg, top_up, &mut profile, &mut lb, &clock, scenario.ctx());
        profile::claim_badge_upgrade(&art, &mut profile);
        assert!(profile::tier(&profile) == 2);
        clock.increment_for_testing(config::week_ms());
        leaderboard::roll_season(&mut cfg, &mut lb, &clock);
        assert!(config::season(&cfg) == 1);
        badge::set_badge_art(
            &cap,
            &mut art,
            vector[
                string::utf8(b"https://example.invalid/badges/0.png"),
                string::utf8(b"https://example.invalid/badges/1.png"),
                string::utf8(b"https://example.invalid/badges/2.png"),
            ],
        );
        clock::destroy_for_testing(clock);
        test_scenario::return_to_sender(&scenario, profile);
        test_scenario::return_to_address(@0x0, cap);
        test_scenario::return_shared(cfg);
        test_scenario::return_shared(lb);
        test_scenario::return_shared(art);
        test_scenario::return_shared(random_state);
    };
    scenario.end();
}

#[test]
#[expected_failure(abort_code = lofi_climb::config::EPaused)]
fun pause_blocks_a_new_run() {
    let mut scenario = test_scenario::begin(PLAYER);
    config::init_for_testing(scenario.ctx());
    badge::init_for_testing(scenario.ctx());
    profile::init_for_testing(scenario.ctx());
    scenario.next_tx(PLAYER);
    {
        let mut registry = scenario.take_shared<Registry>();
        let art = scenario.take_shared<BadgeArt>();
        let mut clock = clock::create_for_testing(scenario.ctx());
        clock.set_for_testing(10 * config::day_ms());
        profile::create_profile(&mut registry, &art, &clock, scenario.ctx());
        clock::destroy_for_testing(clock);
        test_scenario::return_shared(registry);
        test_scenario::return_shared(art);
        let cfg = scenario.take_shared<GameConfig>();
        test_scenario::return_shared(cfg);
    };
    scenario.next_tx(PLAYER);
    {
        let cap = scenario.take_from_sender<AdminCap>();
        let mut cfg = scenario.take_shared<GameConfig>();
        let mut profile = scenario.take_from_sender<Profile>();
        config::pause(&cap, &mut cfg, true);
        let mut clock = clock::create_for_testing(scenario.ctx());
        clock.set_for_testing(10 * config::day_ms());
        let run = run::start_run(&cfg, &mut profile, &clock, scenario.ctx());
        clock::destroy_for_testing(clock);
        run::destroy_for_testing(run);
        test_scenario::return_to_sender(&scenario, cap);
        test_scenario::return_to_sender(&scenario, profile);
        test_scenario::return_shared(cfg);
    };
    scenario.end();
}
