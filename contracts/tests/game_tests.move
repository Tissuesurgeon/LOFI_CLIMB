#[test_only, allow(deprecated_usage, implicit_const_copy)]
module lofi_jump::game_tests;

use lofi_jump::game::{Self, Game, Run};
use sui::clock::{Self, Clock};
use sui::random::{Self, Random};
use sui::test_scenario::{Self, Scenario};

const ADMIN: address = @0xAD;
const ALICE: address = @0xA11CE;
const BOB: address = @0xB0B;
const CAROL: address = @0xCA201;

/// Tuesday of some week, well after the epoch.
const T0: u64 = 1_765_843_200_000;
/// Modifier 0 (Blizzard Week) and objective 3 (score 3,000 in one run).
const WEEK_SEED: u64 = 3 << 16;

// Golden vectors for modifier 0, from packages/sim/vectors/golden.json.
const SHORT_SEED: u64 = 11400714819323198485;
const SHORT_POINTS: u64 = 14;
const SHORT_TICKS: u64 = 165;
const MID_SEED: u64 = 4354685564936845354;
const MID_POINTS: u64 = 542;
const MID_TICKS: u64 = 1911;
const MID_LOG: vector<u8> = x"840561b00261980361c40361880361d40261a00361bc0261f402618a033bbc0361e40161a00361900361bc0261";
const LONG_SEED: u64 = 8709371129873690708;
const LONG_POINTS: u64 = 3080;
const LONG_TICKS: u64 = 8199;
const LONG_LOG: vector<u8> = x"840561c80361900261940261c80261e80361840361940261900261a00361c40261c00361800361b00261880361ac02619a022bf003618a032bfc0261940261b40261e00161f40161f80261940361c00761da062fc2152b940361b6052ff003618802619a032fc00261f00161cc0361e80261940361c40261f80161e40261a2022fca022fa6022f86022f8404619c0361d00361e40261980361880361d80361dc0761940361940361ca032b880261980461cc0361bc0361";

fun setup(): Scenario {
    let mut s = test_scenario::begin(ADMIN);
    game::init_for_testing(s.ctx());
    s.next_tx(ADMIN);
    {
        let mut g = s.take_shared<Game>();
        g.roll_for_testing(game::week_of(T0), WEEK_SEED);
        test_scenario::return_shared(g);
    };
    s
}

/// A clock at `ms`, or at the test clock's time if that is later: each
/// `next_tx` moves the test clock on a little, and it never goes back.
fun clock_at(s: &mut Scenario, ms: u64): Clock {
    let now = clock::borrow().timestamp_ms();
    let mut c = clock::create_for_testing(s.ctx());
    c.set_for_testing(if (ms > now) ms else now);
    c
}

fun play_ms(ticks: u64): u64 { ticks * 1000 / 60 }

/// `who` saves a run with this seed, log and claim, an hour after it started:
/// longer than any test run plays, and the test clock never goes back.
fun submit(s: &mut Scenario, who: address, seed: u64, log: vector<u8>, points: u64, ticks: u64, met: bool) {
    s.next_tx(who);
    let mut g = s.take_shared<Game>();
    let run = g.run_for_testing(seed, T0, s.ctx());
    let c = clock_at(s, T0 + 3_600_000);
    g.submit_run(run, log, points, ticks, met, &c);
    c.destroy_for_testing();
    test_scenario::return_shared(g);
}

fun challenge(s: &mut Scenario, who: address, player: address) {
    s.next_tx(who);
    let mut g = s.take_shared<Game>();
    g.challenge(player, s.ctx());
    test_scenario::return_shared(g);
}

fun entries(s: &mut Scenario): vector<address> {
    s.next_tx(ADMIN);
    let g = s.take_shared<Game>();
    let mut out = vector[];
    let mut i = 0;
    while (i < g.entry_count()) {
        let (player, _, _, _, _) = g.entry_at(i);
        out.push_back(player);
        i = i + 1;
    };
    test_scenario::return_shared(g);
    out
}

fun score_of(s: &mut Scenario, i: u64): u64 {
    s.next_tx(ADMIN);
    let g = s.take_shared<Game>();
    let (_, score, _, _, _) = g.entry_at(i);
    test_scenario::return_shared(g);
    score
}

#[test]
fun start_ranked_rolls_the_week_and_gives_a_run() {
    let mut s = test_scenario::begin(@0x0);
    game::init_for_testing(s.ctx());
    random::create_for_testing(s.ctx());
    s.next_tx(@0x0);
    {
        let mut r = s.take_shared<Random>();
        r.update_randomness_state_for_testing(0, x"1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F", s.ctx());
        test_scenario::return_shared(r);
    };
    s.next_tx(ALICE);
    {
        let mut g = s.take_shared<Game>();
        let r = s.take_shared<Random>();
        let c = clock_at(&mut s, T0);
        game::start_ranked_for_testing(&mut g, &r, &c, s.ctx());
        assert!(g.week() == game::week_of(T0));
        assert!(g.modifier() < 6 && g.objective() < 6);
        c.destroy_for_testing();
        test_scenario::return_shared(g);
        test_scenario::return_shared(r);
    };
    s.next_tx(ALICE);
    {
        let run = s.take_from_sender<Run>();
        assert!(run.run_week() == game::week_of(T0));
        s.return_to_sender(run);
    };
    s.end();
}

#[test]
fun an_honest_entry_survives_a_challenge_attempt_untouched() {
    let mut s = setup();
    submit(&mut s, ALICE, MID_SEED, MID_LOG, MID_POINTS, MID_TICKS, false);
    assert!(entries(&mut s) == vector[ALICE]);
    assert!(score_of(&mut s, 0) == MID_POINTS);
    s.end();
}

#[test, expected_failure(abort_code = game::EEntryHonest)]
fun challenging_an_honest_entry_aborts() {
    let mut s = setup();
    submit(&mut s, ALICE, MID_SEED, MID_LOG, MID_POINTS, MID_TICKS, false);
    challenge(&mut s, BOB, ALICE);
    s.end();
}

#[test, expected_failure(abort_code = game::EEntryHonest)]
fun an_honest_objective_claim_survives() {
    let mut s = setup();
    submit(&mut s, ALICE, LONG_SEED, LONG_LOG, LONG_POINTS, LONG_TICKS, true);
    assert!(score_of(&mut s, 0) == LONG_POINTS + 500);
    challenge(&mut s, BOB, ALICE);
    s.end();
}

#[test]
fun inflated_points_are_removed_by_a_challenge() {
    let mut s = setup();
    submit(&mut s, BOB, SHORT_SEED, vector[], SHORT_POINTS, SHORT_TICKS, false);
    submit(&mut s, ALICE, MID_SEED, MID_LOG, MID_POINTS * 10, MID_TICKS, false);
    assert!(entries(&mut s) == vector[ALICE, BOB]);
    challenge(&mut s, CAROL, ALICE);
    assert!(entries(&mut s) == vector[BOB]);
    s.end();
}

#[test]
fun a_false_objective_claim_is_removed() {
    let mut s = setup();
    // 542 points do not meet "score 3,000 in one run".
    submit(&mut s, ALICE, MID_SEED, MID_LOG, MID_POINTS, MID_TICKS, true);
    challenge(&mut s, BOB, ALICE);
    assert!(entries(&mut s) == vector[]);
    s.end();
}

#[test]
fun a_log_that_does_not_match_the_seed_is_removed() {
    let mut s = setup();
    // The long run's inputs on the mid run's course.
    submit(&mut s, ALICE, MID_SEED, LONG_LOG, LONG_POINTS, LONG_TICKS, false);
    challenge(&mut s, BOB, ALICE);
    assert!(entries(&mut s) == vector[]);
    s.end();
}

#[test, expected_failure(abort_code = game::ENoEntry)]
fun challenging_a_player_with_no_entry_aborts() {
    let mut s = setup();
    challenge(&mut s, BOB, ALICE);
    s.end();
}

#[test]
fun the_board_keeps_each_players_best_highest_first() {
    let mut s = setup();
    submit(&mut s, ALICE, SHORT_SEED, vector[], SHORT_POINTS, SHORT_TICKS, false);
    submit(&mut s, BOB, MID_SEED, MID_LOG, MID_POINTS, MID_TICKS, false);
    assert!(entries(&mut s) == vector[BOB, ALICE]);
    submit(&mut s, ALICE, LONG_SEED, LONG_LOG, LONG_POINTS, LONG_TICKS, false);
    assert!(entries(&mut s) == vector[ALICE, BOB]);
    // A worse run does not replace a better one.
    submit(&mut s, ALICE, SHORT_SEED, vector[], SHORT_POINTS, SHORT_TICKS, false);
    assert!(entries(&mut s) == vector[ALICE, BOB]);
    assert!(score_of(&mut s, 0) == LONG_POINTS);
    s.end();
}

#[test]
fun the_board_holds_fifty_and_drops_the_lowest() {
    let mut s = setup();
    let mut i = 0;
    while (i < 50) {
        // Scores 100..149; challenges are not run, so claims need not replay.
        submit(&mut s, sui::address::from_u256((1000 + i) as u256), SHORT_SEED, vector[], 100 + i, SHORT_TICKS, false);
        i = i + 1;
    };
    submit(&mut s, ALICE, SHORT_SEED, vector[], 50, SHORT_TICKS, false);
    assert!(entries(&mut s).length() == 50);
    assert!(!entries(&mut s).contains(&ALICE));
    submit(&mut s, BOB, SHORT_SEED, vector[], 500, SHORT_TICKS, false);
    let board = entries(&mut s);
    assert!(board.length() == 50 && board[0] == BOB);
    assert!(score_of(&mut s, 49) == 101);
    s.end();
}

#[test]
fun a_run_from_last_week_is_not_ranked() {
    let mut s = setup();
    s.next_tx(ALICE);
    let mut g = s.take_shared<Game>();
    let run = g.run_for_testing(MID_SEED, T0, s.ctx());
    // Saved a week later.
    let c = clock_at(&mut s, T0 + 7 * 86_400_000);
    g.submit_run(run, MID_LOG, MID_POINTS, MID_TICKS, false, &c);
    assert!(g.entry_count() == 0);
    c.destroy_for_testing();
    test_scenario::return_shared(g);
    s.end();
}

#[test, expected_failure(abort_code = game::ETooFast)]
fun a_run_saved_faster_than_it_plays_aborts() {
    let mut s = setup();
    s.next_tx(ALICE);
    let mut g = s.take_shared<Game>();
    let run = g.run_for_testing(MID_SEED, T0, s.ctx());
    let c = clock_at(&mut s, T0 + play_ms(MID_TICKS) - 2_001);
    g.submit_run(run, MID_LOG, MID_POINTS, MID_TICKS, false, &c);
    abort 0
}

#[test]
fun two_seconds_of_slack_is_allowed() {
    let mut s = setup();
    s.next_tx(ALICE);
    let mut g = s.take_shared<Game>();
    let run = g.run_for_testing(MID_SEED, T0, s.ctx());
    let c = clock_at(&mut s, T0 + play_ms(MID_TICKS) - 2_000);
    g.submit_run(run, MID_LOG, MID_POINTS, MID_TICKS, false, &c);
    assert!(g.entry_count() == 1);
    c.destroy_for_testing();
    test_scenario::return_shared(g);
    s.end();
}

#[test, expected_failure(abort_code = game::ETooLong)]
fun a_run_past_the_tick_cap_aborts() {
    let mut s = setup();
    submit(&mut s, ALICE, SHORT_SEED, vector[], 10, 24_001, false);
    s.end();
}

#[test, expected_failure(abort_code = game::ELogInvalid)]
fun an_unreadable_log_aborts() {
    let mut s = setup();
    // A varint that never ends.
    submit(&mut s, ALICE, SHORT_SEED, x"8080", 10, SHORT_TICKS, false);
    s.end();
}

#[test, expected_failure(abort_code = game::ELogInvalid)]
fun a_six_byte_varint_aborts() {
    let mut s = setup();
    submit(&mut s, ALICE, SHORT_SEED, x"80808080807f", 10, SHORT_TICKS, false);
    s.end();
}

#[test]
fun a_five_byte_varint_is_readable() {
    let mut s = setup();
    submit(&mut s, ALICE, SHORT_SEED, x"808080807f", 10, SHORT_TICKS, false);
    // It is accepted, so a challenge can replay it (and removes the false claim).
    challenge(&mut s, BOB, ALICE);
    assert!(entries(&mut s) == vector[]);
    s.end();
}

#[test]
fun a_new_week_clears_the_board() {
    let mut s = setup();
    submit(&mut s, ALICE, MID_SEED, MID_LOG, MID_POINTS, MID_TICKS, false);
    s.next_tx(ADMIN);
    {
        let mut g = s.take_shared<Game>();
        g.roll_for_testing(game::week_of(T0) + 1, 7);
        assert!(g.entry_count() == 0 && g.modifier() == 1);
        test_scenario::return_shared(g);
    };
    s.end();
}

#[test, expected_failure(abort_code = game::EBadParams)]
fun set_params_rejects_a_short_table() {
    let mut s = setup();
    s.next_tx(ADMIN);
    let cap = s.take_from_sender<game::AdminCap>();
    let mut g = s.take_shared<Game>();
    game::set_params(&cap, &mut g, vector[1, 2, 3], vector[]);
    abort 0
}
