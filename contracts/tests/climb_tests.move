#[test_only]
module lofi_climb::climb_tests;

use lofi_climb::config::{Self, GameConfig};
use lofi_climb::run::{Self, Run};
use sui::object;
use sui::test_scenario;

#[test]
fun resolve_step_boundaries() {
    let (avalanche, saved, golden, added) = run::resolve_step(100, 10, 99, 1, false);
    assert!(avalanche && !saved && !golden && added == 0);
    let (avalanche, _, golden, added) = run::resolve_step(100, 10, 100, 1, false);
    assert!(!avalanche && !golden && added == 10);
    let (_, _, golden, added) = run::resolve_step(100, 10, 100, 0, false);
    assert!(golden && added == 30);
    let (avalanche, saved, _, added) = run::resolve_step(100, 10, 99, 0, true);
    assert!(avalanche && saved && added == 0);
}

#[test]
fun a_save_keeps_the_ledge() {
    let mut scenario = test_scenario::begin(@0xA11);
    config::init_for_testing(scenario.ctx());
    scenario.next_tx(@0xA11);
    {
        let cfg = scenario.take_shared<GameConfig>();
        let mut run = run::mint_for_testing(
            object::id_from_address(@0x1),
            0,
            3,
            40,
            true,
            0,
            true,
            scenario.ctx(),
        );
        // Ledge 3 risk is 400. A roll under that is an avalanche, and the save holds the ledge.
        run::apply_step(&cfg, &mut run, 399, 0);
        assert!(run::ledge(&run) == 3);
        assert!(run::altitude(&run) == 40);
        assert!(run::alive(&run));
        assert!(!run::second_chance(&run));
        run::destroy_for_testing(run);
        test_scenario::return_shared(cfg);
    };
    scenario.end();
}
