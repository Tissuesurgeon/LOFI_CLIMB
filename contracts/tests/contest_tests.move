#[test_only, allow(deprecated_usage, implicit_const_copy)]
module lofi_jump::contest_tests;

use lofi_jump::contest::{Self, Arena, Attempt, Round};
use lofi_jump::game::{Self, Game};
use sui::clock::{Self, Clock};
use sui::coin::{Self, Coin};
use sui::random::{Self, Random};
use sui::sui::SUI;
use sui::test_scenario::{Self, Scenario};

const ADMIN: address = @0xAD;
const BANK: address = @0xBA;
const ALICE: address = @0xA11CE;
const BOB: address = @0xB0B;
const CAROL: address = @0xCA201;

const DAILY: u8 = 0;
const WEEKLY: u8 = 1;
/// Tuesday 2025-12-16 00:00 UTC, day 20438. 20438 mod 6 is trail 2, so rounds
/// for replays open four days later, on a day with trail 0.
const T0: u64 = 1_765_843_200_000 + 4 * DAY;
const HOUR: u64 = 3_600_000;
const DAY: u64 = 86_400_000;
const END: u64 = T0 + DAY;
const CHECKED: u64 = END + 1_800_000;
/// Not a round number, so every split leaves MIST over.
const FEE: u64 = 200_000_007;

// Golden vectors for modifier 0, as in game_tests.
const SHORT_SEED: u64 = 11400714819323198485;
const SHORT_POINTS: u64 = 14;
const SHORT_TICKS: u64 = 124;
const MID_SEED: u64 = 4354685564936845354;
const MID_POINTS: u64 = 540;
const MID_TICKS: u64 = 1641;
const MID_LOG: vector<u8> = x"e00361980361980261f40161e80261980361b40361a00261fa0133880361d2032f8c0261be022fa40261";
const LONG_SEED: u64 = 8709371129873690708;
const LONG_LOG: vector<u8> = x"e00361c40261e40261b80261b00361c80361880261bc0361cc0261fc026182022fdc0361880361d40161fe012bfc0161ba072ffc02619a032ff80261940261b40261e00161f40161f40261980361c40761da062bc2152f900361ba052bf403618802619a032bbc0261f40161cc0361e80261940361c80261f40161e40261a2022fce022ba6022f8a022b840461a00361d00361e00261980361880361d80361e00761940361900361ca032f840261";
/// The long run stopped by the two minute cap.
const CAP_POINTS: u64 = 2_783;
const CAP_TICKS: u64 = 7_200;

fun clock_at(s: &mut Scenario, ms: u64): Clock {
    let now = clock::borrow().timestamp_ms();
    let mut c = clock::create_for_testing(s.ctx());
    c.set_for_testing(if (ms > now) ms else now);
    c
}

fun setup_kind(kind: u8, at: u64): Scenario {
    let mut s = test_scenario::begin(ADMIN);
    game::init_for_testing(s.ctx());
    contest::init_for_testing(s.ctx());
    settings(&mut s, FEE, BANK);
    open(&mut s, kind, at);
    s
}

fun setup(): Scenario { setup_kind(DAILY, T0) }

fun settings(s: &mut Scenario, fee: u64, treasury: address) {
    s.next_tx(ADMIN);
    let cap = s.take_from_sender<game::AdminCap>();
    let mut arena = s.take_shared<Arena>();
    arena.set_fee(fee, s.ctx());
    contest::set_treasury(&cap, &mut arena, treasury);
    s.return_to_sender(cap);
    test_scenario::return_shared(arena);
}

fun open(s: &mut Scenario, kind: u8, at: u64) {
    s.next_tx(CAROL);
    let mut arena = s.take_shared<Arena>();
    let g = s.take_shared<Game>();
    let c = clock_at(s, at);
    arena.open_round(&g, kind, &c, s.ctx());
    c.destroy_for_testing();
    test_scenario::return_shared(arena);
    test_scenario::return_shared(g);
}

fun join_with(s: &mut Scenario, who: address, fee: u64, at: u64) {
    s.next_tx(who);
    let g = s.take_shared<Game>();
    let mut r = s.take_shared<Round>();
    let c = clock_at(s, at);
    r.join(&g, coin::mint_for_testing<SUI>(fee, s.ctx()), &c, s.ctx());
    c.destroy_for_testing();
    test_scenario::return_shared(g);
    test_scenario::return_shared(r);
}

fun join(s: &mut Scenario, who: address) { join_with(s, who, FEE, T0) }

/// Returns the start time, which is later than `at` if the test clock is already past it.
fun start(s: &mut Scenario, who: address, seed: u64, at: u64): u64 {
    s.next_tx(who);
    let mut r = s.take_shared<Round>();
    let c = clock_at(s, at);
    r.start_run_for_testing(seed, &c, s.ctx());
    let started = c.timestamp_ms();
    c.destroy_for_testing();
    test_scenario::return_shared(r);
    started
}

fun save(s: &mut Scenario, who: address, log: vector<u8>, points: u64, ticks: u64, at: u64) {
    s.next_tx(who);
    let mut r = s.take_shared<Round>();
    let a = s.take_from_sender<Attempt>();
    let c = clock_at(s, at);
    r.submit_run(a, log, points, ticks, &c);
    c.destroy_for_testing();
    test_scenario::return_shared(r);
}

/// Start, then save two minutes later: long enough for any run.
fun play(s: &mut Scenario, who: address, seed: u64, log: vector<u8>, points: u64, ticks: u64) {
    let started = start(s, who, seed, T0);
    save(s, who, log, points, ticks, started + 120_000);
}

/// An honest 14 points, and an honest 540.
fun play_short(s: &mut Scenario, who: address) { play(s, who, SHORT_SEED, vector[], SHORT_POINTS, SHORT_TICKS); }

fun play_mid(s: &mut Scenario, who: address) { play(s, who, MID_SEED, MID_LOG, MID_POINTS, MID_TICKS); }

/// A claim one point too high.
fun play_false(s: &mut Scenario, who: address) { play(s, who, MID_SEED, MID_LOG, MID_POINTS + 1, MID_TICKS); }

fun remove(s: &mut Scenario, who: address, player: address, at: u64) {
    s.next_tx(who);
    let mut r = s.take_shared<Round>();
    let c = clock_at(s, at);
    r.remove_false(player, &c, s.ctx());
    c.destroy_for_testing();
    test_scenario::return_shared(r);
}

fun relist(s: &mut Scenario, player: address) {
    s.next_tx(CAROL);
    let mut r = s.take_shared<Round>();
    r.relist(player);
    test_scenario::return_shared(r);
}

fun settle(s: &mut Scenario, at: u64) {
    s.next_tx(CAROL);
    let mut r = s.take_shared<Round>();
    let c = clock_at(s, at);
    r.settle(&c, s.ctx());
    c.destroy_for_testing();
    test_scenario::return_shared(r);
}

fun refund(s: &mut Scenario, player: address) {
    s.next_tx(CAROL);
    let mut r = s.take_shared<Round>();
    r.refund(player, s.ctx());
    test_scenario::return_shared(r);
}

fun pot(s: &mut Scenario): u64 {
    s.next_tx(ADMIN);
    let r = s.take_shared<Round>();
    let out = r.pot_value();
    test_scenario::return_shared(r);
    out
}

fun board(s: &mut Scenario): vector<address> {
    s.next_tx(ADMIN);
    let r = s.take_shared<Round>();
    let out = r.ranked();
    test_scenario::return_shared(r);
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

/// `scored` of `players` save a run. Checks the treasury's 10%, each place, and
/// that every MIST left the pot.
fun pays(players: u64, scored: u64, want: vector<u64>) {
    let mut s = setup();
    players.do!(|i| join(&mut s, someone(i)));
    scored.do!(|i| play_short(&mut s, someone(i)));
    let total = players * FEE;
    assert!(pot(&mut s) == total);
    settle(&mut s, CHECKED);
    assert!(pot(&mut s) == 0);
    let cut = total / 10;
    assert!(paid(&mut s, BANK) == cut);
    let mut left = total - cut;
    let mut first = 0;
    players.do!(|i| {
        let got = paid(&mut s, someone(i));
        left = left - got;
        // A tie keeps the earlier save ahead, so places follow the order of play.
        if (i >= want.length()) assert!(got == 0)
        else if (i == 0) first = got
        else assert!(got == (total - cut) * want[i] / 100);
        if (scored >= want.length() && i < want.length()) assert!(got > FEE);
    });
    assert!(left == 0);
    let exact = (total - cut) * want[0] / 100;
    assert!(first >= exact && first < exact + 5);
    s.end();
}

#[test]
fun two_players_have_one_winner() { pays(2, 2, vector[100]) }

#[test]
fun three_players_have_one_winner() { pays(3, 3, vector[100]) }

#[test]
fun four_players_have_two_winners() { pays(4, 4, vector[60, 40]) }

#[test]
fun six_players_have_three_winners() { pays(6, 6, vector[50, 30, 20]) }

#[test]
fun nine_players_have_four_winners() { pays(9, 9, vector[38, 26, 20, 16]) }

#[test]
fun ten_players_have_five_winners() { pays(10, 10, vector[35, 22, 18, 13, 12]) }

#[test]
fun eleven_players_have_five_winners() { pays(11, 11, vector[35, 22, 18, 13, 12]) }

#[test]
fun the_players_who_scored_share_every_place() { pays(10, 2, vector[60, 40]) }

#[test]
fun every_split_is_whole_and_falls() {
    5u64.do!(|i| {
        let shares = contest::split(i + 1);
        assert!(shares.length() == i + 1);
        let mut sum = 0;
        let mut last = 100;
        shares.do!(|share| {
            assert!(share > 0 && share <= last);
            last = share;
            sum = sum + share;
        });
        assert!(sum == 100);
    });
}

#[test, expected_failure(abort_code = contest::EStillChecking)]
fun prizes_wait_for_the_checking_time() {
    let mut s = setup();
    settle(&mut s, CHECKED - 1);
    s.end();
}

#[test, expected_failure(abort_code = contest::ENotOpen)]
fun prizes_are_paid_once() {
    let mut s = setup();
    settle(&mut s, CHECKED);
    settle(&mut s, CHECKED);
    s.end();
}

#[test]
fun an_empty_round_closes() {
    let mut s = setup();
    settle(&mut s, CHECKED);
    assert!(paid(&mut s, BANK) == 0);
    s.end();
}

// === Refunds ===

#[test]
fun a_lone_player_gets_the_whole_fee_back() {
    let mut s = setup();
    join(&mut s, ALICE);
    play_mid(&mut s, ALICE);
    settle(&mut s, CHECKED);
    refund(&mut s, ALICE);
    assert!(paid(&mut s, ALICE) == FEE);
    assert!(paid(&mut s, BANK) == 0 && pot(&mut s) == 0);
    s.end();
}

#[test]
fun with_no_scores_everyone_is_refunded() {
    let mut s = setup();
    join(&mut s, ALICE);
    join(&mut s, BOB);
    settle(&mut s, CHECKED);
    refund(&mut s, BOB);
    refund(&mut s, ALICE);
    assert!(paid(&mut s, ALICE) == FEE && paid(&mut s, BOB) == FEE);
    assert!(paid(&mut s, BANK) == 0 && pot(&mut s) == 0);
    s.end();
}

#[test, expected_failure(abort_code = contest::ENotJoined)]
fun a_refund_is_paid_once() {
    let mut s = setup();
    join(&mut s, ALICE);
    join(&mut s, BOB);
    settle(&mut s, CHECKED);
    refund(&mut s, ALICE);
    refund(&mut s, ALICE);
    s.end();
}

#[test, expected_failure(abort_code = contest::ENoRefunds)]
fun no_refund_before_the_round_is_settled() {
    let mut s = setup();
    join(&mut s, ALICE);
    refund(&mut s, ALICE);
    s.end();
}

#[test, expected_failure(abort_code = contest::ENoRefunds)]
fun no_refund_from_a_paid_round() {
    let mut s = setup();
    join(&mut s, ALICE);
    join(&mut s, BOB);
    play_mid(&mut s, ALICE);
    settle(&mut s, CHECKED);
    refund(&mut s, BOB);
    s.end();
}

// === Joining ===

#[test, expected_failure(abort_code = contest::EAlreadyJoined)]
fun a_player_joins_once() {
    let mut s = setup();
    join(&mut s, ALICE);
    join(&mut s, ALICE);
    s.end();
}

#[test, expected_failure(abort_code = contest::EWrongFee)]
fun the_fee_is_exact_from_below() {
    let mut s = setup();
    join_with(&mut s, ALICE, FEE - 1, T0);
    s.end();
}

#[test, expected_failure(abort_code = contest::EWrongFee)]
fun the_fee_is_exact_from_above() {
    let mut s = setup();
    join_with(&mut s, ALICE, FEE + 1, T0);
    s.end();
}

#[test, expected_failure(abort_code = contest::EJoinClosed)]
fun entry_closes_before_the_end() {
    let mut s = setup();
    join_with(&mut s, BOB, FEE, END - 900_001);
    join_with(&mut s, ALICE, FEE, END - 900_000);
    s.end();
}

#[test, expected_failure(abort_code = contest::ENotJoined)]
fun nobody_plays_without_paying() {
    let mut s = setup();
    start(&mut s, ALICE, MID_SEED, T0);
    s.end();
}

// === Rounds ===

#[test, expected_failure(abort_code = contest::EAlreadyOpen)]
fun a_day_has_one_round() {
    let mut s = setup();
    open(&mut s, DAILY, T0 + HOUR);
    s.end();
}

#[test]
fun the_next_day_and_the_week_have_their_own() {
    let mut s = setup();
    open(&mut s, DAILY, END);
    open(&mut s, WEEKLY, END);
    s.end();
}

#[test, expected_failure(abort_code = contest::EBadKind)]
fun there_are_two_kinds() {
    let mut s = setup();
    open(&mut s, 2, T0);
    s.end();
}

#[test, expected_failure(abort_code = contest::EJoinClosed)]
fun no_round_opens_too_late_to_join() {
    let mut s = setup_kind(DAILY, END - 900_000);
    s.next_tx(ADMIN);
    s.end();
}

#[test]
fun rounds_follow_the_calendar() {
    let mut s = setup_kind(WEEKLY, T0);
    s.next_tx(ADMIN);
    let r = s.take_shared<Round>();
    let (join_until, end, check_until) = r.round_times();
    // T0 is a Saturday. The next Monday is two days later.
    assert!(end == T0 + 2 * DAY);
    assert!(join_until == end - 900_000 && check_until == end + HOUR);
    test_scenario::return_shared(r);
    s.end();
}

#[test]
fun a_round_keeps_the_fee_and_treasury_it_opened_with() {
    let mut s = setup();
    settings(&mut s, 2 * FEE, CAROL);
    join(&mut s, ALICE);
    join(&mut s, BOB);
    play_short(&mut s, ALICE);
    settle(&mut s, CHECKED);
    assert!(paid(&mut s, BANK) == 2 * FEE / 10);
    assert!(paid(&mut s, CAROL) == 0);
    s.end();
}

fun set_fee(s: &mut Scenario, who: address, fee: u64) {
    s.next_tx(who);
    let mut arena = s.take_shared<Arena>();
    arena.set_fee(fee, s.ctx());
    assert!(arena.fee() == fee);
    test_scenario::return_shared(arena);
}

#[test]
fun the_fee_has_limits_it_can_reach() {
    let mut s = setup();
    set_fee(&mut s, ADMIN, 50_000_000);
    set_fee(&mut s, ADMIN, 50_000_000_000);
    s.end();
}

#[test, expected_failure(abort_code = contest::EBadFee)]
fun the_fee_cannot_be_too_low() {
    let mut s = setup();
    set_fee(&mut s, ADMIN, 49_999_999);
    s.end();
}

#[test, expected_failure(abort_code = contest::EBadFee)]
fun the_fee_cannot_be_too_high() {
    let mut s = setup();
    set_fee(&mut s, ADMIN, 50_000_000_001);
    s.end();
}

#[test, expected_failure(abort_code = contest::ENotPriceSetter)]
fun only_the_price_setter_sets_the_fee() {
    let mut s = setup();
    set_fee(&mut s, ALICE, FEE);
    s.end();
}

#[test, expected_failure(abort_code = contest::ENotPriceSetter)]
fun a_new_price_setter_replaces_the_old_one() {
    let mut s = setup();
    s.next_tx(ADMIN);
    let cap = s.take_from_sender<game::AdminCap>();
    let mut arena = s.take_shared<Arena>();
    contest::set_price_setter(&cap, &mut arena, BOB);
    s.return_to_sender(cap);
    test_scenario::return_shared(arena);
    set_fee(&mut s, BOB, FEE);
    set_fee(&mut s, ADMIN, FEE);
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

#[test, expected_failure(abort_code = contest::EPaused)]
fun a_pause_stops_new_rounds() {
    let mut s = setup();
    pause(&mut s);
    open(&mut s, WEEKLY, T0);
    s.end();
}

#[test, expected_failure(abort_code = contest::EPaused)]
fun a_pause_stops_new_entries() {
    let mut s = setup();
    pause(&mut s);
    join(&mut s, ALICE);
    s.end();
}

#[test]
fun a_pause_never_holds_up_paid_runs_or_prizes() {
    let mut s = setup();
    join(&mut s, ALICE);
    join(&mut s, BOB);
    pause(&mut s);
    play_mid(&mut s, ALICE);
    settle(&mut s, CHECKED);
    assert!(paid(&mut s, ALICE) > FEE);
    s.end();
}

// === Runs ===

#[test]
fun a_run_draws_a_random_course() {
    let mut s = test_scenario::begin(@0x0);
    game::init_for_testing(s.ctx());
    contest::init_for_testing(s.ctx());
    random::create_for_testing(s.ctx());
    s.next_tx(@0x0);
    let mut r = s.take_shared<Random>();
    r.update_randomness_state_for_testing(0, x"1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F1F", s.ctx());
    test_scenario::return_shared(r);
    open(&mut s, DAILY, T0);
    join_with(&mut s, ALICE, 200_000_000, T0);
    let mut seeds = vector[];
    2u64.do!(|_| {
        s.next_tx(ALICE);
        let random = s.take_shared<Random>();
        let mut r = s.take_shared<Round>();
        let c = clock_at(&mut s, T0);
        r.start_run_random_for_testing(&random, &c, s.ctx());
        c.destroy_for_testing();
        test_scenario::return_shared(random);
        test_scenario::return_shared(r);
        s.next_tx(ALICE);
        let a = s.take_from_sender<Attempt>();
        seeds.push_back(a.run_seed());
        a.discard_run();
    });
    assert!(seeds[0] != seeds[1]);
    s.end();
}

fun runs(kind: u8, count: u64) {
    let mut s = setup_kind(kind, T0);
    join(&mut s, ALICE);
    count.do!(|_| start(&mut s, ALICE, MID_SEED, T0));
    s.end();
}

#[test]
fun a_daily_entry_buys_ten_runs() { runs(DAILY, 10) }

#[test, expected_failure(abort_code = contest::ENoRunsLeft)]
fun a_daily_entry_does_not_buy_eleven() { runs(DAILY, 11) }

#[test]
fun a_weekly_entry_buys_thirty_runs() { runs(WEEKLY, 30) }

#[test, expected_failure(abort_code = contest::ENoRunsLeft)]
fun a_weekly_entry_does_not_buy_thirty_one() { runs(WEEKLY, 31) }

#[test]
fun the_best_run_counts() {
    let mut s = setup();
    join(&mut s, ALICE);
    join(&mut s, BOB);
    play_short(&mut s, BOB);
    play_mid(&mut s, ALICE);
    play_short(&mut s, ALICE);
    assert!(board(&mut s) == vector[ALICE, BOB]);
    play_mid(&mut s, BOB);
    // A tie keeps the earlier entry ahead, and nobody is listed twice.
    assert!(board(&mut s) == vector[ALICE, BOB]);
    s.end();
}

#[test, expected_failure(abort_code = contest::ENotOpen)]
fun no_runs_after_the_end() {
    let mut s = setup();
    join(&mut s, ALICE);
    start(&mut s, ALICE, MID_SEED, END);
    s.end();
}

#[test, expected_failure(abort_code = contest::ENotOpen)]
fun no_saves_after_the_end() {
    let mut s = setup();
    join(&mut s, ALICE);
    start(&mut s, ALICE, MID_SEED, T0);
    save(&mut s, ALICE, MID_LOG, MID_POINTS, MID_TICKS, END);
    s.end();
}

#[test, expected_failure(abort_code = contest::ETooFast)]
fun a_run_saved_faster_than_it_plays_aborts() {
    let mut s = setup();
    join(&mut s, ALICE);
    start(&mut s, ALICE, MID_SEED, T0 + HOUR);
    save(&mut s, ALICE, MID_LOG, MID_POINTS, MID_TICKS, T0 + HOUR + MID_TICKS * 1000 / 60 - 2_001);
    s.end();
}

#[test, expected_failure(abort_code = contest::ETooLate)]
fun a_course_cannot_be_practised_before_saving() {
    let mut s = setup();
    join(&mut s, ALICE);
    let started = start(&mut s, ALICE, MID_SEED, T0);
    save(&mut s, ALICE, MID_LOG, MID_POINTS, MID_TICKS, started + 600_001);
    s.end();
}

#[test]
fun ten_minutes_is_in_time() {
    let mut s = setup();
    join(&mut s, ALICE);
    let started = start(&mut s, ALICE, MID_SEED, T0);
    save(&mut s, ALICE, MID_LOG, MID_POINTS, MID_TICKS, started + 600_000);
    assert!(board(&mut s) == vector[ALICE]);
    s.end();
}

#[test, expected_failure(abort_code = contest::ETooLong)]
fun a_run_past_two_minutes_aborts() {
    let mut s = setup();
    join(&mut s, ALICE);
    play(&mut s, ALICE, LONG_SEED, LONG_LOG, CAP_POINTS, CAP_TICKS + 1);
    s.end();
}

#[test, expected_failure(abort_code = contest::ELogInvalid)]
fun an_unreadable_log_aborts() {
    let mut s = setup();
    join(&mut s, ALICE);
    play(&mut s, ALICE, SHORT_SEED, x"8080", SHORT_POINTS, SHORT_TICKS);
    s.end();
}

#[test, expected_failure(abort_code = contest::EPointsTooHigh)]
fun an_impossible_score_aborts() {
    let mut s = setup();
    join(&mut s, ALICE);
    play(&mut s, ALICE, SHORT_SEED, vector[], 1_000_001, SHORT_TICKS);
    s.end();
}

#[test, expected_failure(abort_code = contest::EWrongRound)]
fun a_run_only_counts_where_it_started() {
    let mut s = setup();
    join(&mut s, ALICE);
    start(&mut s, ALICE, MID_SEED, T0);
    // The newest shared round is the weekly one.
    open(&mut s, WEEKLY, T0);
    save(&mut s, ALICE, MID_LOG, MID_POINTS, MID_TICKS, T0 + 120_000);
    s.end();
}

// === Checking ===

#[test]
fun a_false_score_is_removed_and_the_prize_goes_to_the_honest_player() {
    let mut s = setup();
    join(&mut s, ALICE);
    join(&mut s, BOB);
    play_short(&mut s, BOB);
    play_false(&mut s, ALICE);
    assert!(board(&mut s) == vector[ALICE, BOB]);
    remove(&mut s, CAROL, ALICE, END);
    assert!(board(&mut s) == vector[BOB]);
    settle(&mut s, CHECKED);
    assert!(paid(&mut s, BOB) == 2 * FEE - 2 * FEE / 10);
    assert!(paid(&mut s, ALICE) == 0);
    s.end();
}

#[test, expected_failure(abort_code = contest::EEntryHonest)]
fun an_honest_score_cannot_be_removed() {
    let mut s = setup();
    join(&mut s, ALICE);
    play_mid(&mut s, ALICE);
    remove(&mut s, BOB, ALICE, END);
    s.end();
}

#[test, expected_failure(abort_code = contest::EEntryHonest)]
fun an_honest_run_to_the_cap_cannot_be_removed() {
    let mut s = setup();
    join(&mut s, ALICE);
    play(&mut s, ALICE, LONG_SEED, LONG_LOG, CAP_POINTS, CAP_TICKS);
    remove(&mut s, BOB, ALICE, END);
    s.end();
}

#[test]
fun a_run_that_did_not_end_where_it_claims_is_false() {
    let mut s = setup();
    join(&mut s, ALICE);
    // The course is still being climbed at tick 1,000.
    play(&mut s, ALICE, MID_SEED, MID_LOG, MID_POINTS, 1_000);
    remove(&mut s, BOB, ALICE, END);
    assert!(board(&mut s).is_empty());
    s.end();
}

#[test, expected_failure(abort_code = contest::EBarred)]
fun a_player_with_a_false_score_cannot_play_again() {
    let mut s = setup();
    join(&mut s, ALICE);
    play_false(&mut s, ALICE);
    remove(&mut s, BOB, ALICE, T0 + HOUR);
    start(&mut s, ALICE, MID_SEED, T0 + 2 * HOUR);
    s.end();
}

#[test, expected_failure(abort_code = contest::EBarred)]
fun a_run_already_open_is_barred_too() {
    let mut s = setup();
    join(&mut s, ALICE);
    start(&mut s, ALICE, SHORT_SEED, T0);
    play_false(&mut s, ALICE);
    remove(&mut s, BOB, ALICE, T0 + HOUR);
    save(&mut s, ALICE, vector[], SHORT_POINTS, SHORT_TICKS, T0 + HOUR);
    s.end();
}

#[test, expected_failure(abort_code = contest::EStillChecking)]
fun a_late_removal_leaves_time_to_check_again() {
    let mut s = setup();
    join(&mut s, ALICE);
    play_false(&mut s, ALICE);
    remove(&mut s, BOB, ALICE, CHECKED - 60_000);
    settle(&mut s, CHECKED);
    s.end();
}

#[test, expected_failure(abort_code = contest::ENoEntry)]
fun there_must_be_an_entry_to_remove() {
    let mut s = setup();
    remove(&mut s, BOB, ALICE, END);
    s.end();
}

#[test]
fun an_honest_score_pushed_off_by_false_ones_can_come_back() {
    let mut s = setup();
    join(&mut s, ALICE);
    play_mid(&mut s, ALICE);
    50u64.do!(|i| join(&mut s, someone(i)));
    50u64.do!(|i| play(&mut s, someone(i), SHORT_SEED, vector[], 1_000 + i, SHORT_TICKS));
    let full = board(&mut s);
    assert!(full.length() == 50 && !full.contains(&ALICE));
    50u64.do!(|i| remove(&mut s, CAROL, someone(i), END));
    assert!(board(&mut s).is_empty());
    relist(&mut s, ALICE);
    assert!(board(&mut s) == vector[ALICE]);
    settle(&mut s, CHECKED + HOUR);
    assert!(paid(&mut s, ALICE) == 51 * FEE - 51 * FEE / 10);
    s.end();
}

#[test, expected_failure(abort_code = contest::EBoardFull)]
fun relist_needs_a_free_place() {
    let mut s = setup();
    join(&mut s, ALICE);
    play_mid(&mut s, ALICE);
    50u64.do!(|i| join(&mut s, someone(i)));
    50u64.do!(|i| play(&mut s, someone(i), SHORT_SEED, vector[], 1_000 + i, SHORT_TICKS));
    relist(&mut s, ALICE);
    s.end();
}

#[test, expected_failure(abort_code = contest::EAlreadyListed)]
fun relist_does_not_list_twice() {
    let mut s = setup();
    join(&mut s, ALICE);
    play_mid(&mut s, ALICE);
    relist(&mut s, ALICE);
    s.end();
}
