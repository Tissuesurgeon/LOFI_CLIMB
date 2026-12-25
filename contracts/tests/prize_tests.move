#[test_only, allow(deprecated_usage, implicit_const_copy)]
module lofi_jump::prize_tests;

use lofi_jump::game::{Self, Game};
use lofi_jump::prize::{Self, PrizeChallenge, Try};
use sui::clock::{Self, Clock};
use sui::coin::{Self, Coin};
use sui::random::{Self, Random};
use sui::sui::SUI;
use sui::test_scenario::{Self, Scenario};

const ADMIN: address = @0xAD;
const MAKER: address = @0xC0;
const ALICE: address = @0xA11CE;
const BOB: address = @0xB0B;
const CAROL: address = @0xCA201;

const T0: u64 = 1_765_843_200_000;
const HOUR: u64 = 3_600_000;
const END: u64 = T0 + 24 * 3_600_000;
const CHECKED: u64 = END + 3_600_000;
/// Not a round number, so every split leaves MIST over.
const PRIZE: u64 = 1_000_000_007;

// Golden vectors for modifier 0, as in game_tests.
const SHORT_SEED: u64 = 11400714819323198485;
const SHORT_POINTS: u64 = 14;
const SHORT_TICKS: u64 = 165;
const MID_SEED: u64 = 4354685564936845354;
const MID_POINTS: u64 = 542;
const MID_TICKS: u64 = 1911;
const MID_LOG: vector<u8> = x"840561b00261980361c40361880361d40261a00361bc0261f402618a033bbc0361e40161a00361900361bc0261";
const LONG_SEED: u64 = 8709371129873690708;
const LONG_LOG: vector<u8> = x"840561c80361900261940261c80261e80361840361940261900261a00361c40261c00361800361b00261880361ac02619a022bf003618a032bfc0261940261b40261e00161f40161f80261940361c00761da062fc2152b940361b6052ff003618802619a032fc00261f00161cc0361e80261940361c40261f80161e40261a2022fca022fa6022f86022f8404619c0361d00361e40261980361880361d80361dc0761940361940361ca032b880261980461cc0361bc0361";
/// The long run stopped by the two minute cap.
const CAP_POINTS: u64 = 2_705;
const CAP_TICKS: u64 = 7_200;

fun clock_at(s: &mut Scenario, ms: u64): Clock {
    let now = clock::borrow().timestamp_ms();
    let mut c = clock::create_for_testing(s.ctx());
    c.set_for_testing(if (ms > now) ms else now);
    c
}

fun setup_with(split: vector<u64>, tries: u64): Scenario {
    let mut s = test_scenario::begin(ADMIN);
    game::init_for_testing(s.ctx());
    create_with(&mut s, b"Snow race", split, 0, tries, PRIZE, END, HOUR);
    s
}

fun setup(): Scenario { setup_with(vector[60, 30, 10], 3) }

fun create_with(
    s: &mut Scenario, title: vector<u8>, split: vector<u64>, modifier: u64, tries: u64, prize: u64, end: u64, check: u64,
) {
    s.next_tx(MAKER);
    let g = s.take_shared<Game>();
    let c = clock_at(s, T0);
    let coin = coin::mint_for_testing<SUI>(prize, s.ctx());
    prize::create(&g, coin, title.to_string(), split, modifier, tries, end, check, &c, s.ctx());
    c.destroy_for_testing();
    test_scenario::return_shared(g);
}

/// Returns the start time, which is later than `at` if the test clock is already past it.
fun start(s: &mut Scenario, who: address, seed: u64, at: u64): u64 {
    s.next_tx(who);
    let g = s.take_shared<Game>();
    let mut p = s.take_shared<PrizeChallenge>();
    let c = clock_at(s, at);
    p.start_try_for_testing(&g, seed, &c, s.ctx());
    let started = c.timestamp_ms();
    c.destroy_for_testing();
    test_scenario::return_shared(g);
    test_scenario::return_shared(p);
    started
}

fun save(s: &mut Scenario, who: address, log: vector<u8>, points: u64, ticks: u64, at: u64) {
    s.next_tx(who);
    let mut p = s.take_shared<PrizeChallenge>();
    let t = s.take_from_sender<Try>();
    let c = clock_at(s, at);
    p.submit_try(t, log, points, ticks, &c);
    c.destroy_for_testing();
    test_scenario::return_shared(p);
}

/// Start, then save two minutes later: long enough for any run.
fun play(s: &mut Scenario, who: address, seed: u64, log: vector<u8>, points: u64, ticks: u64) {
    let started = start(s, who, seed, T0);
    save(s, who, log, points, ticks, started + 120_000);
}

/// An honest 14 points, and an honest 542.
fun play_short(s: &mut Scenario, who: address) { play(s, who, SHORT_SEED, vector[], SHORT_POINTS, SHORT_TICKS); }

fun play_mid(s: &mut Scenario, who: address) { play(s, who, MID_SEED, MID_LOG, MID_POINTS, MID_TICKS); }

fun remove(s: &mut Scenario, who: address, player: address, at: u64) {
    s.next_tx(who);
    let mut p = s.take_shared<PrizeChallenge>();
    let c = clock_at(s, at);
    p.remove_false(player, &c, s.ctx());
    c.destroy_for_testing();
    test_scenario::return_shared(p);
}

fun relist(s: &mut Scenario, player: address) {
    s.next_tx(CAROL);
    let mut p = s.take_shared<PrizeChallenge>();
    p.relist(player);
    test_scenario::return_shared(p);
}

fun settle(s: &mut Scenario, at: u64) {
    s.next_tx(CAROL);
    let mut p = s.take_shared<PrizeChallenge>();
    let c = clock_at(s, at);
    p.settle(&c, s.ctx());
    assert!(p.prize_value() == 0);
    c.destroy_for_testing();
    test_scenario::return_shared(p);
}

fun board(s: &mut Scenario): vector<address> {
    s.next_tx(ADMIN);
    let p = s.take_shared<PrizeChallenge>();
    let out = p.ranked();
    test_scenario::return_shared(p);
    out
}

/// Everything `who` was paid.
fun paid(s: &mut Scenario, who: address): u64 {
    s.next_tx(who);
    let mut sum = 0;
    while (s.has_most_recent_for_sender<Coin<SUI>>()) {
        let coin = s.take_from_sender<Coin<SUI>>();
        sum = sum + coin.burn_for_testing();
    };
    sum
}

fun someone(i: u64): address { sui::address::from_u256((1000 + i) as u256) }

// === Payout ===

#[test]
fun three_places_are_paid_and_first_gets_the_rounding() {
    let mut s = setup();
    play_mid(&mut s, ALICE);
    play_short(&mut s, BOB);
    play(&mut s, CAROL, SHORT_SEED, vector[], SHORT_POINTS, SHORT_TICKS);
    // Bob and Carol tie, so the earlier save is ahead.
    assert!(board(&mut s) == vector[ALICE, BOB, CAROL]);
    settle(&mut s, CHECKED);
    let (a, b, c) = (paid(&mut s, ALICE), paid(&mut s, BOB), paid(&mut s, CAROL));
    assert!(b == 300_000_002 && c == 100_000_000);
    assert!(a == PRIZE - b - c);
    assert!(paid(&mut s, MAKER) == 0);
    s.end();
}

/// Whatever the split and the number of players, exactly the prize is paid out.
fun pays_exactly(split: vector<u64>, players: u64) {
    let places = split.length();
    let mut s = setup_with(split, 1);
    players.do!(|i| play_short(&mut s, someone(i)));
    settle(&mut s, CHECKED);
    let mut sum = paid(&mut s, MAKER);
    assert!((sum == 0) == (players >= places));
    players.do!(|i| {
        let got = paid(&mut s, someone(i));
        assert!((got > 0) == (i < places));
        sum = sum + got;
    });
    assert!(sum == PRIZE);
    s.end();
}

#[test]
fun pays_one_short() { pays_exactly(vector[100], 0) }

#[test]
fun pays_one_full() { pays_exactly(vector[100], 1) }

#[test]
fun pays_one_over() { pays_exactly(vector[100], 2) }

#[test]
fun pays_two_short() { pays_exactly(vector[70, 30], 1) }

#[test]
fun pays_two_full() { pays_exactly(vector[70, 30], 2) }

#[test]
fun pays_two_over() { pays_exactly(vector[70, 30], 3) }

#[test]
fun pays_three_short() { pays_exactly(vector[34, 33, 33], 2) }

#[test]
fun pays_three_full() { pays_exactly(vector[34, 33, 33], 3) }

#[test]
fun pays_three_over() { pays_exactly(vector[34, 33, 33], 4) }

#[test]
fun pays_four_short() { pays_exactly(vector[40, 30, 20, 10], 3) }

#[test]
fun pays_four_full() { pays_exactly(vector[40, 30, 20, 10], 4) }

#[test]
fun pays_four_over() { pays_exactly(vector[40, 30, 20, 10], 5) }

#[test]
fun pays_five_short() { pays_exactly(vector[50, 20, 15, 10, 5], 4) }

#[test]
fun pays_five_full() { pays_exactly(vector[50, 20, 15, 10, 5], 5) }

#[test]
fun pays_five_over() { pays_exactly(vector[50, 20, 15, 10, 5], 6) }

#[test]
fun unfilled_places_go_back_to_the_creator() {
    let mut s = setup();
    play_mid(&mut s, ALICE);
    settle(&mut s, CHECKED);
    let a = paid(&mut s, ALICE);
    assert!(a == 600_000_005);
    assert!(paid(&mut s, MAKER) == PRIZE - a);
    s.end();
}

#[test, expected_failure(abort_code = prize::EStillChecking)]
fun prizes_wait_for_the_checking_time() {
    let mut s = setup();
    play_mid(&mut s, ALICE);
    settle(&mut s, CHECKED - 1);
    s.end();
}

#[test, expected_failure(abort_code = prize::ENotOpen)]
fun prizes_are_paid_once() {
    let mut s = setup();
    settle(&mut s, CHECKED);
    settle(&mut s, CHECKED);
    s.end();
}

// === Cancel ===

fun cancel(s: &mut Scenario, who: address) {
    s.next_tx(who);
    let mut p = s.take_shared<PrizeChallenge>();
    p.cancel(s.ctx());
    test_scenario::return_shared(p);
}

#[test]
fun the_creator_can_cancel_before_anyone_plays() {
    let mut s = setup();
    cancel(&mut s, MAKER);
    assert!(paid(&mut s, MAKER) == PRIZE);
    s.end();
}

#[test, expected_failure(abort_code = prize::EHasTries)]
fun no_cancel_after_a_try() {
    let mut s = setup();
    start(&mut s, ALICE, MID_SEED, T0);
    cancel(&mut s, MAKER);
    s.end();
}

#[test, expected_failure(abort_code = prize::ENotCreator)]
fun nobody_else_can_cancel() {
    let mut s = setup();
    cancel(&mut s, ALICE);
    s.end();
}

#[test, expected_failure(abort_code = prize::ENotOpen)]
fun no_tries_after_a_cancel() {
    let mut s = setup();
    cancel(&mut s, MAKER);
    start(&mut s, ALICE, MID_SEED, T0);
    s.end();
}

#[test, expected_failure(abort_code = prize::ENotOpen)]
fun a_cancelled_challenge_is_not_settled() {
    let mut s = setup();
    cancel(&mut s, MAKER);
    settle(&mut s, CHECKED);
    s.end();
}

// === Tries ===

#[test]
fun a_try_draws_a_random_course() {
    let mut s = test_scenario::begin(@0x0);
    game::init_for_testing(s.ctx());
    random::create_for_testing(s.ctx());
    s.next_tx(@0x0);
    let mut r = s.take_shared<Random>();
    r.update_randomness_state_for_testing(0, x"1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F", s.ctx());
    test_scenario::return_shared(r);
    create_with(&mut s, b"Snow race", vector[100], 0, 2, PRIZE, END, HOUR);
    let mut seeds = vector[];
    2u64.do!(|_| {
        s.next_tx(ALICE);
        let g = s.take_shared<Game>();
        let r = s.take_shared<Random>();
        let mut p = s.take_shared<PrizeChallenge>();
        let c = clock_at(&mut s, T0);
        p.start_try_random_for_testing(&g, &r, &c, s.ctx());
        c.destroy_for_testing();
        test_scenario::return_shared(g);
        test_scenario::return_shared(r);
        test_scenario::return_shared(p);
        s.next_tx(ALICE);
        let t = s.take_from_sender<Try>();
        seeds.push_back(t.try_seed());
        t.discard_try();
    });
    assert!(seeds[0] != seeds[1]);
    s.end();
}

#[test, expected_failure(abort_code = prize::ENoTriesLeft)]
fun tries_run_out() {
    let mut s = setup_with(vector[100], 2);
    play_short(&mut s, ALICE);
    play_mid(&mut s, ALICE);
    start(&mut s, ALICE, MID_SEED, T0 + HOUR);
    s.end();
}

#[test]
fun the_best_try_counts() {
    let mut s = setup();
    play_short(&mut s, BOB);
    play_mid(&mut s, ALICE);
    play_short(&mut s, ALICE);
    assert!(board(&mut s) == vector[ALICE, BOB]);
    play_mid(&mut s, BOB);
    // A tie keeps the earlier entry ahead, and nobody is listed twice.
    assert!(board(&mut s) == vector[ALICE, BOB]);
    s.end();
}

#[test, expected_failure(abort_code = prize::EOwnChallenge)]
fun the_creator_cannot_enter() {
    let mut s = setup();
    start(&mut s, MAKER, MID_SEED, T0);
    s.end();
}

#[test, expected_failure(abort_code = prize::ENotOpen)]
fun no_tries_after_the_end() {
    let mut s = setup();
    start(&mut s, ALICE, MID_SEED, END);
    s.end();
}

#[test, expected_failure(abort_code = prize::ENotOpen)]
fun no_saves_after_the_end() {
    let mut s = setup();
    start(&mut s, ALICE, MID_SEED, T0);
    save(&mut s, ALICE, MID_LOG, MID_POINTS, MID_TICKS, END);
    s.end();
}

#[test, expected_failure(abort_code = prize::ETooFast)]
fun a_run_saved_faster_than_it_plays_aborts() {
    let mut s = setup();
    start(&mut s, ALICE, MID_SEED, T0 + HOUR);
    save(&mut s, ALICE, MID_LOG, MID_POINTS, MID_TICKS, T0 + HOUR + MID_TICKS * 1000 / 60 - 2_001);
    s.end();
}

#[test, expected_failure(abort_code = prize::ETooLate)]
fun a_course_cannot_be_practised_before_saving() {
    let mut s = setup();
    let started = start(&mut s, ALICE, MID_SEED, T0);
    save(&mut s, ALICE, MID_LOG, MID_POINTS, MID_TICKS, started + 600_001);
    s.end();
}

#[test]
fun ten_minutes_is_in_time() {
    let mut s = setup();
    let started = start(&mut s, ALICE, MID_SEED, T0);
    save(&mut s, ALICE, MID_LOG, MID_POINTS, MID_TICKS, started + 600_000);
    assert!(board(&mut s) == vector[ALICE]);
    s.end();
}

#[test, expected_failure(abort_code = prize::ETooLong)]
fun a_run_past_two_minutes_aborts() {
    let mut s = setup();
    play(&mut s, ALICE, LONG_SEED, LONG_LOG, CAP_POINTS, CAP_TICKS + 1);
    s.end();
}

#[test, expected_failure(abort_code = prize::ELogInvalid)]
fun an_unreadable_log_aborts() {
    let mut s = setup();
    play(&mut s, ALICE, SHORT_SEED, x"8080", SHORT_POINTS, SHORT_TICKS);
    s.end();
}

#[test, expected_failure(abort_code = prize::EPointsTooHigh)]
fun an_impossible_score_aborts() {
    let mut s = setup();
    play(&mut s, ALICE, SHORT_SEED, vector[], 1_000_001, SHORT_TICKS);
    s.end();
}

#[test, expected_failure(abort_code = prize::EWrongChallenge)]
fun a_try_only_counts_where_it_started() {
    let mut s = setup();
    start(&mut s, ALICE, MID_SEED, T0);
    create_with(&mut s, b"Other", vector[100], 0, 1, PRIZE, END, HOUR);
    // The newest shared challenge is the other one.
    save(&mut s, ALICE, MID_LOG, MID_POINTS, MID_TICKS, T0 + HOUR);
    s.end();
}

// === Checking ===

#[test]
fun a_false_score_is_removed_and_the_prize_goes_to_the_honest_player() {
    let mut s = setup_with(vector[100], 3);
    play_short(&mut s, BOB);
    play(&mut s, ALICE, MID_SEED, MID_LOG, MID_POINTS + 1, MID_TICKS);
    assert!(board(&mut s) == vector[ALICE, BOB]);
    remove(&mut s, CAROL, ALICE, END);
    assert!(board(&mut s) == vector[BOB]);
    settle(&mut s, CHECKED);
    assert!(paid(&mut s, BOB) == PRIZE);
    assert!(paid(&mut s, ALICE) == 0);
    s.end();
}

#[test, expected_failure(abort_code = prize::EEntryHonest)]
fun an_honest_score_cannot_be_removed() {
    let mut s = setup();
    play_mid(&mut s, ALICE);
    remove(&mut s, BOB, ALICE, END);
    s.end();
}

#[test, expected_failure(abort_code = prize::EEntryHonest)]
fun an_honest_run_to_the_cap_cannot_be_removed() {
    let mut s = setup();
    play(&mut s, ALICE, LONG_SEED, LONG_LOG, CAP_POINTS, CAP_TICKS);
    remove(&mut s, BOB, ALICE, END);
    s.end();
}

#[test]
fun a_run_that_did_not_end_where_it_claims_is_false() {
    let mut s = setup();
    // The course is still being climbed at tick 1,000.
    play(&mut s, ALICE, MID_SEED, MID_LOG, MID_POINTS, 1_000);
    remove(&mut s, BOB, ALICE, END);
    assert!(board(&mut s).is_empty());
    s.end();
}

#[test, expected_failure(abort_code = prize::EBarred)]
fun a_player_with_a_false_score_cannot_try_again() {
    let mut s = setup();
    play(&mut s, ALICE, MID_SEED, MID_LOG, MID_POINTS + 1, MID_TICKS);
    remove(&mut s, BOB, ALICE, T0 + HOUR);
    start(&mut s, ALICE, MID_SEED, T0 + 2 * HOUR);
    s.end();
}

#[test, expected_failure(abort_code = prize::EBarred)]
fun a_try_already_open_is_barred_too() {
    let mut s = setup();
    start(&mut s, ALICE, SHORT_SEED, T0);
    play(&mut s, ALICE, MID_SEED, MID_LOG, MID_POINTS + 1, MID_TICKS);
    remove(&mut s, BOB, ALICE, T0 + HOUR);
    save(&mut s, ALICE, vector[], SHORT_POINTS, SHORT_TICKS, T0 + HOUR);
    s.end();
}

#[test, expected_failure(abort_code = prize::EStillChecking)]
fun a_late_removal_leaves_time_to_check_again() {
    let mut s = setup();
    play(&mut s, ALICE, MID_SEED, MID_LOG, MID_POINTS + 1, MID_TICKS);
    remove(&mut s, BOB, ALICE, CHECKED - 60_000);
    settle(&mut s, CHECKED);
    s.end();
}

#[test, expected_failure(abort_code = prize::ENoEntry)]
fun there_must_be_an_entry_to_remove() {
    let mut s = setup();
    remove(&mut s, BOB, ALICE, END);
    s.end();
}

#[test]
fun an_honest_score_pushed_off_by_false_ones_can_come_back() {
    let mut s = setup_with(vector[100], 1);
    play_mid(&mut s, ALICE);
    50u64.do!(|i| play(&mut s, someone(i), SHORT_SEED, vector[], 1_000 + i, SHORT_TICKS));
    let full = board(&mut s);
    assert!(full.length() == 50 && !full.contains(&ALICE));
    50u64.do!(|i| remove(&mut s, CAROL, someone(i), END));
    assert!(board(&mut s).is_empty());
    relist(&mut s, ALICE);
    assert!(board(&mut s) == vector[ALICE]);
    settle(&mut s, CHECKED);
    assert!(paid(&mut s, ALICE) == PRIZE);
    s.end();
}

#[test, expected_failure(abort_code = prize::EBoardFull)]
fun relist_needs_a_free_place() {
    let mut s = setup_with(vector[100], 1);
    play_mid(&mut s, ALICE);
    50u64.do!(|i| play(&mut s, someone(i), SHORT_SEED, vector[], 1_000 + i, SHORT_TICKS));
    relist(&mut s, ALICE);
    s.end();
}

#[test, expected_failure(abort_code = prize::EAlreadyListed)]
fun relist_does_not_list_twice() {
    let mut s = setup();
    play_mid(&mut s, ALICE);
    relist(&mut s, ALICE);
    s.end();
}

// === Create ===

fun bad(title: vector<u8>, split: vector<u64>, modifier: u64, tries: u64, prize: u64, end: u64, check: u64) {
    let mut s = test_scenario::begin(ADMIN);
    game::init_for_testing(s.ctx());
    create_with(&mut s, title, split, modifier, tries, prize, end, check);
    s.end();
}

#[test, expected_failure(abort_code = prize::EBadTitle)]
fun a_title_is_needed() { bad(b"", vector[100], 0, 1, PRIZE, END, HOUR) }

#[test, expected_failure(abort_code = prize::EPrizeTooSmall)]
fun a_prize_is_needed() { bad(b"x", vector[100], 0, 1, 9_999_999, END, HOUR) }

#[test, expected_failure(abort_code = prize::EBadSplit)]
fun a_split_adds_up_to_100() { bad(b"x", vector[60, 30], 0, 1, PRIZE, END, HOUR) }

#[test, expected_failure(abort_code = prize::EBadSplit)]
fun a_split_is_highest_first() { bad(b"x", vector[30, 70], 0, 1, PRIZE, END, HOUR) }

#[test, expected_failure(abort_code = prize::EBadSplit)]
fun a_split_has_at_most_five_places() { bad(b"x", vector[20, 20, 20, 20, 10, 10], 0, 1, PRIZE, END, HOUR) }

#[test, expected_failure(abort_code = prize::EBadModifier)]
fun the_condition_must_exist() { bad(b"x", vector[100], 6, 1, PRIZE, END, HOUR) }

#[test, expected_failure(abort_code = prize::EBadTries)]
fun at_least_one_try() { bad(b"x", vector[100], 0, 0, PRIZE, END, HOUR) }

#[test, expected_failure(abort_code = prize::EBadTime)]
fun not_open_too_long() { bad(b"x", vector[100], 0, 1, PRIZE, T0 + 31 * 24 * HOUR, HOUR) }

#[test, expected_failure(abort_code = prize::EBadTime)]
fun checking_needs_ten_minutes() { bad(b"x", vector[100], 0, 1, PRIZE, END, 599_999) }

#[test, expected_failure(abort_code = prize::EPaused)]
fun a_pause_stops_new_challenges() {
    let mut s = test_scenario::begin(ADMIN);
    game::init_for_testing(s.ctx());
    pause(&mut s);
    create_with(&mut s, b"x", vector[100], 0, 1, PRIZE, END, HOUR);
    s.end();
}

fun pause(s: &mut Scenario) {
    s.next_tx(ADMIN);
    let cap = s.take_from_sender<game::AdminCap>();
    let mut g = s.take_shared<Game>();
    game::set_paused(&cap, &mut g, true);
    s.return_to_sender(cap);
    test_scenario::return_shared(g);
}

#[test]
fun a_pause_never_holds_up_scores_or_prizes() {
    let mut s = setup();
    start(&mut s, ALICE, MID_SEED, T0);
    pause(&mut s);
    save(&mut s, ALICE, MID_LOG, MID_POINTS, MID_TICKS, T0 + 120_000);
    settle(&mut s, CHECKED);
    assert!(paid(&mut s, ALICE) > 0);
    s.end();
}
