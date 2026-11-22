#[test_only]
module lofi_climb::run_tests;

use lofi_climb::badge::{Self, BadgeArt};
use lofi_climb::config::{Self, GameConfig};
use lofi_climb::missions;
use lofi_climb::profile::{Self, Profile, Registry};
use lofi_climb::run;
use sui::clock;
use sui::test_scenario;
use sui::transfer;

const PLAYER: address = @0xA11CE;

fun day(n: u64): u64 { n * config::day_ms() }

fun setup(scenario: &mut sui::test_scenario::Scenario) {
    config::init_for_testing(scenario.ctx());
    badge::init_for_testing(scenario.ctx());
    profile::init_for_testing(scenario.ctx());
}

fun new_profile(scenario: &mut sui::test_scenario::Scenario, at: u64) {
    let mut registry = scenario.take_shared<Registry>();
    let art = scenario.take_shared<BadgeArt>();
    let mut clock = clock::create_for_testing(scenario.ctx());
    clock.set_for_testing(at);
    profile::create_profile(&mut registry, &art, &clock, scenario.ctx());
    clock::destroy_for_testing(clock);
    test_scenario::return_shared(registry);
    test_scenario::return_shared(art);
}

fun start_at(scenario: &mut sui::test_scenario::Scenario, at: u64) {
    let cfg = scenario.take_shared<GameConfig>();
    let mut profile = scenario.take_from_sender<Profile>();
    let mut clock = clock::create_for_testing(scenario.ctx());
    clock.set_for_testing(at);
    let run = run::start_run(&cfg, &mut profile, &clock, scenario.ctx());
    clock::destroy_for_testing(clock);
    transfer::public_transfer(run, PLAYER);
    test_scenario::return_to_sender(scenario, profile);
    test_scenario::return_shared(cfg);
}

#[test]
fun three_runs_then_the_fourth_aborts() {
    let mut scenario = test_scenario::begin(PLAYER);
    setup(&mut scenario);
    scenario.next_tx(PLAYER);
    new_profile(&mut scenario, day(10));
    scenario.next_tx(PLAYER);
    start_at(&mut scenario, day(10));
    scenario.next_tx(PLAYER);
    start_at(&mut scenario, day(10));
    scenario.next_tx(PLAYER);
    start_at(&mut scenario, day(10));
    scenario.next_tx(PLAYER);
    {
        let profile = scenario.take_from_sender<Profile>();
        assert!(profile::runs_today(&profile) == 3);
        assert!(profile::bonus_runs(&profile) == 0);
        test_scenario::return_to_sender(&scenario, profile);
    };
    scenario.end();
}

#[test]
#[expected_failure(abort_code = lofi_climb::config::EDailyLimit)]
fun fourth_run_aborts() {
    let mut scenario = test_scenario::begin(PLAYER);
    setup(&mut scenario);
    scenario.next_tx(PLAYER);
    new_profile(&mut scenario, day(10));
    scenario.next_tx(PLAYER);
    start_at(&mut scenario, day(10));
    scenario.next_tx(PLAYER);
    start_at(&mut scenario, day(10));
    scenario.next_tx(PLAYER);
    start_at(&mut scenario, day(10));
    scenario.next_tx(PLAYER);
    start_at(&mut scenario, day(10));
    scenario.end();
}

#[test]
fun next_day_resets_runs_and_streak_grows() {
    let mut scenario = test_scenario::begin(PLAYER);
    setup(&mut scenario);
    scenario.next_tx(PLAYER);
    new_profile(&mut scenario, day(10));
    scenario.next_tx(PLAYER);
    start_at(&mut scenario, day(10));
    scenario.next_tx(PLAYER);
    start_at(&mut scenario, day(11));
    scenario.next_tx(PLAYER);
    {
        let profile = scenario.take_from_sender<Profile>();
        assert!(profile::day(&profile) == 11);
        assert!(profile::runs_today(&profile) == 1);
        assert!(profile::streak_count(&profile) == 2);
        assert!(profile::bonus_runs(&profile) == 0);
        test_scenario::return_to_sender(&scenario, profile);
    };
    scenario.next_tx(PLAYER);
    start_at(&mut scenario, day(12));
    scenario.next_tx(PLAYER);
    {
        let profile = scenario.take_from_sender<Profile>();
        assert!(profile::streak_count(&profile) == 3);
        assert!(profile::bonus_runs(&profile) == 1);
        test_scenario::return_to_sender(&scenario, profile);
    };
    scenario.end();
}

#[test]
fun freeze_keeps_a_one_day_gap_and_caps_at_two() {
    let mut scenario = test_scenario::begin(PLAYER);
    setup(&mut scenario);
    scenario.next_tx(PLAYER);
    new_profile(&mut scenario, day(10));
    let mut d = 10;
    while (d < 17) {
        scenario.next_tx(PLAYER);
        start_at(&mut scenario, day(d));
        d = d + 1;
    };
    scenario.next_tx(PLAYER);
    {
        let profile = scenario.take_from_sender<Profile>();
        // Days 10 through 16 are seven starts. Count reaches 7 and earns one freeze.
        assert!(profile::streak_count(&profile) == 7);
        assert!(profile::streak_freezes(&profile) == 1);
        test_scenario::return_to_sender(&scenario, profile);
    };
    // Skip day 17. Day 18 is a one-day gap covered by the freeze.
    scenario.next_tx(PLAYER);
    start_at(&mut scenario, day(18));
    scenario.next_tx(PLAYER);
    {
        let profile = scenario.take_from_sender<Profile>();
        assert!(profile::streak_count(&profile) == 8);
        assert!(profile::streak_freezes(&profile) == 0);
        test_scenario::return_to_sender(&scenario, profile);
    };
    scenario.end();
}

#[test]
fun gap_without_a_freeze_resets_the_streak() {
    let mut scenario = test_scenario::begin(PLAYER);
    setup(&mut scenario);
    scenario.next_tx(PLAYER);
    new_profile(&mut scenario, day(10));
    scenario.next_tx(PLAYER);
    start_at(&mut scenario, day(10));
    scenario.next_tx(PLAYER);
    start_at(&mut scenario, day(12));
    scenario.next_tx(PLAYER);
    {
        let profile = scenario.take_from_sender<Profile>();
        assert!(profile::streak_count(&profile) == 1);
        test_scenario::return_to_sender(&scenario, profile);
    };
    scenario.end();
}

#[test]
fun freeze_earn_is_capped_at_two() {
    let mut scenario = test_scenario::begin(PLAYER);
    setup(&mut scenario);
    scenario.next_tx(PLAYER);
    new_profile(&mut scenario, day(1));
    let mut d = 1;
    while (d <= 21) {
        scenario.next_tx(PLAYER);
        start_at(&mut scenario, day(d));
        d = d + 1;
    };
    scenario.next_tx(PLAYER);
    {
        let profile = scenario.take_from_sender<Profile>();
        assert!(profile::streak_count(&profile) == 21);
        assert!(profile::streak_freezes(&profile) == 2);
        test_scenario::return_to_sender(&scenario, profile);
    };
    scenario.end();
}

#[test]
fun claim_adds_a_bonus_run_and_stops_at_the_cap() {
    let mut scenario = test_scenario::begin(PLAYER);
    setup(&mut scenario);
    scenario.next_tx(PLAYER);
    new_profile(&mut scenario, day(10));
    scenario.next_tx(PLAYER);
    {
        let cfg = scenario.take_shared<GameConfig>();
        let mut profile = scenario.take_from_sender<Profile>();
        missions::record(profile::missions_mut(&mut profile), 30, 0, 0, 0, false);
        let mut clock = clock::create_for_testing(scenario.ctx());
        clock.set_for_testing(day(10));
        run::claim_mission(&cfg, &mut profile, 0, &clock);
        assert!(profile::bonus_runs(&profile) == 1);
        profile::set_bonus_for_testing(&mut profile, config::max_bonus_runs(&cfg));
        missions::record(profile::missions_mut(&mut profile), 0, 6, 10, 0, false);
        run::claim_mission(&cfg, &mut profile, 1, &clock);
        assert!(profile::bonus_runs(&profile) == config::max_bonus_runs(&cfg));
        clock::destroy_for_testing(clock);
        test_scenario::return_to_sender(&scenario, profile);
        test_scenario::return_shared(cfg);
    };
    scenario.end();
}

#[test]
fun for_day_is_three_distinct_kinds_and_stable() {
    let a = missions::for_day(10);
    let b = missions::for_day(10);
    assert!(a.length() == 3);
    assert!(missions::kind(&a[0]) != missions::kind(&a[1]));
    assert!(missions::kind(&a[1]) != missions::kind(&a[2]));
    assert!(missions::kind(&a[0]) != missions::kind(&a[2]));
    assert!(missions::kind(&a[0]) == missions::kind(&b[0]));
    assert!(missions::kind(&a[2]) == missions::kind(&b[2]));
    let next = missions::for_day(11);
    assert!(missions::kind(&next[0]) != missions::kind(&a[0]));
}
