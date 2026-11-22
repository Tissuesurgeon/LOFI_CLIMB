#[test_only]
module lofi_climb::profile_tests;

use lofi_climb::badge::{Self, BadgeArt};
use lofi_climb::config;
use lofi_climb::profile::{Self, Profile, Registry};
use sui::clock;
use sui::test_scenario;

const ADMIN: address = @0xAD;

#[test]
fun create_profile_starts_at_tier_zero() {
    let mut scenario = test_scenario::begin(ADMIN);
    {
        config::init_for_testing(scenario.ctx());
        badge::init_for_testing(scenario.ctx());
        profile::init_for_testing(scenario.ctx());
    };
    scenario.next_tx(ADMIN);
    {
        let mut registry = scenario.take_shared<Registry>();
        let art = scenario.take_shared<BadgeArt>();
        let mut clock = clock::create_for_testing(scenario.ctx());
        clock.set_for_testing(10 * config::day_ms());
        profile::create_profile(&mut registry, &art, &clock, scenario.ctx());
        clock::destroy_for_testing(clock);
        test_scenario::return_shared(registry);
        test_scenario::return_shared(art);
    };
    scenario.next_tx(ADMIN);
    {
        let badge = scenario.take_from_sender<Profile>();
        assert!(profile::tier(&badge) == 0);
        assert!(profile::missions(&badge).length() == 3);
        test_scenario::return_to_sender(&scenario, badge);
    };
    scenario.end();
}

#[test]
#[expected_failure(abort_code = lofi_climb::config::EProfileExists)]
fun second_create_profile_aborts() {
    let mut scenario = test_scenario::begin(ADMIN);
    {
        config::init_for_testing(scenario.ctx());
        badge::init_for_testing(scenario.ctx());
        profile::init_for_testing(scenario.ctx());
    };
    scenario.next_tx(ADMIN);
    {
        let mut registry = scenario.take_shared<Registry>();
        let art = scenario.take_shared<BadgeArt>();
        let mut clock = clock::create_for_testing(scenario.ctx());
        clock.set_for_testing(10 * config::day_ms());
        profile::create_profile(&mut registry, &art, &clock, scenario.ctx());
        profile::create_profile(&mut registry, &art, &clock, scenario.ctx());
        clock::destroy_for_testing(clock);
        test_scenario::return_shared(registry);
        test_scenario::return_shared(art);
    };
    scenario.end();
}
