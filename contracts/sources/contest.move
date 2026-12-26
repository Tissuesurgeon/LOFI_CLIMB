/// Paid contests: every day and every week has one round. Players pay the same
/// fee in testnet SUI, and the best half of them, up to five, share the fees.
///
/// 1. `open_round` opens today's or this week's round, once. The fee, the treasury
///    address, the trail and the rules table are frozen in it.
/// 2. `join` takes the fee. It buys 3 runs in a daily round and 10 in a weekly one.
/// 3. `start_run` draws a new course seed with `sui::random` for every run, so
///    nobody can copy another player's inputs. The player gets a soulbound `Attempt`.
/// 4. `submit_run` stores the input log and the claimed points. It does not replay.
/// 5. Until the round is settled, anyone can call `remove_false`. It replays the
///    stored log with `sim` and removes the entry if the claim is false.
/// 6. After the checking time, anyone can call `settle`. It sends 10% to the
///    treasury and 90% to the winners. With one player, or no scores, the round
///    opens for refunds instead, and `refund` returns each player's fee.
///
/// Fees can only leave a round through `settle` and `refund`. No admin call reaches them.
module lofi_jump::contest;

use lofi_jump::game::{AdminCap, Game};
use lofi_jump::sim;
use sui::balance::{Self, Balance};
use sui::clock::Clock;
use sui::coin::Coin;
use sui::event;
use sui::random::Random;
use sui::sui::SUI;
use sui::table::{Self, Table};

#[error]
const EPaused: vector<u8> = b"New rounds and entries are paused";
#[error]
const EBadKind: vector<u8> = b"A round is daily or weekly";
#[error]
const EAlreadyOpen: vector<u8> = b"This round is open already";
#[error]
const EJoinClosed: vector<u8> = b"Entry to this round has closed";
#[error]
const EWrongFee: vector<u8> = b"Pay exactly the entry fee";
#[error]
const EAlreadyJoined: vector<u8> = b"This player is in the round already";
#[error]
const ENotJoined: vector<u8> = b"This player has not paid the entry fee";
#[error]
const ENotOpen: vector<u8> = b"This round is over";
#[error]
const ENoRunsLeft: vector<u8> = b"No runs left";
#[error]
const EBarred: vector<u8> = b"A false score was removed for this player";
#[error]
const EWrongRound: vector<u8> = b"That run belongs to another round";
#[error]
const ELogInvalid: vector<u8> = b"The input log cannot be read";
#[error]
const ETooLong: vector<u8> = b"The run is longer than the cap";
#[error]
const ETooFast: vector<u8> = b"This run was saved faster than it could be played";
#[error]
const ETooLate: vector<u8> = b"A run must be saved within 10 minutes of starting";
#[error]
const EPointsTooHigh: vector<u8> = b"No run can score that much";
#[error]
const ENoEntry: vector<u8> = b"That player has no entry";
#[error]
const EEntryHonest: vector<u8> = b"The replay matches the entry";
#[error]
const EAlreadyListed: vector<u8> = b"That player is on the board already";
#[error]
const EBoardFull: vector<u8> = b"That score is too low for the board";
#[error]
const EStillChecking: vector<u8> = b"Scores are still being checked";
#[error]
const ENoRefunds: vector<u8> = b"This round does not pay refunds";
#[error]
const ENotPriceSetter: vector<u8> = b"Only the price setter can change the fee";
#[error]
const EBadFee: vector<u8> = b"The fee is out of range";

const DAILY: u8 = 0;
const WEEKLY: u8 = 1;

const DAY_MS: u64 = 86_400_000;
const WEEK_MS: u64 = 604_800_000;
/// Weeks start on Monday 00:00 UTC; 1970-01-01 was a Thursday.
const WEEK_SHIFT_MS: u64 = 259_200_000;
const DAILY_RUNS: u64 = 10;
const WEEKLY_RUNS: u64 = 30;
const DAILY_CHECK_MS: u64 = 1_800_000;
const WEEKLY_CHECK_MS: u64 = 3_600_000;
/// Entry closes this long before the end, so a new player still has time to play.
const JOIN_CLOSE_MS: u64 = 900_000;

/// 0.2, 0.05 and 50 testnet SUI.
const FIRST_FEE: u64 = 200_000_000;
const MIN_FEE: u64 = 50_000_000;
const MAX_FEE: u64 = 50_000_000_000;
const TREASURY_PERCENT: u64 = 10;
const MAX_WINNERS: u64 = 5;

/// Checking time left after a false score is removed.
const RECHECK_MS: u64 = 1_800_000;
/// Two minutes at 60 ticks a second. Keeps the cost of a replay low.
const MAX_TICKS: u64 = 7_200;
const MAX_LOG_BYTES: u64 = 4_096;
/// From start to save. Room for a pause and the wallet, not for practising the course.
const MAX_RUN_MS: u64 = 600_000;
/// Far above anything two minutes can score.
const MAX_POINTS: u64 = 1_000_000;
const BOARD_SIZE: u64 = 50;
/// A run may be saved 2 s sooner than its ticks take at 60 per second.
const REAL_TIME_SLACK_MS: u64 = 2_000;

const OPEN: u8 = 0;
const PAID: u8 = 1;
const REFUNDING: u8 = 2;

/// Settings for the next rounds, and every round opened so far.
public struct Arena has key {
    id: UID,
    treasury: address,
    price_setter: address,
    fee: u64,
    rounds: Table<RoundKey, ID>,
}

public struct RoundKey has copy, drop, store {
    kind: u8,
    index: u64,
}

public struct Round has key {
    id: UID,
    kind: u8,
    /// The day or week number.
    index: u64,
    state: u8,
    fee: u64,
    treasury: address,
    pot: Balance<SUI>,
    modifier: u64,
    /// The rules table with the modifier applied and the shorter run cap, frozen here.
    params: vector<u64>,
    /// Runs one entry buys.
    runs: u64,
    join_until_ms: u64,
    end_ms: u64,
    check_until_ms: u64,
    /// Everyone who paid. Unlike the size of `runs_used`, refunds do not lower it.
    players: u64,
    /// Runs started by each player who paid and was not refunded.
    runs_used: Table<address, u64>,
    /// Every player's best claim. An entry pushed off `ranks` stays here for `relist`.
    entries: Table<address, Entry>,
    /// Highest first; ties keep the earlier one ahead.
    ranks: vector<Rank>,
    /// Players with a removed false score.
    barred: Table<address, bool>,
}

public struct Rank has copy, drop, store {
    player: address,
    points: u64,
}

public struct Entry has drop, store {
    points: u64,
    ticks: u64,
    seed: u64,
    log: vector<u8>,
}

/// One run. `key` only: the player cannot transfer it.
public struct Attempt has key {
    id: UID,
    round: ID,
    player: address,
    seed: u64,
    started_ms: u64,
}

public struct RoundOpened has copy, drop {
    round: ID,
    kind: u8,
    index: u64,
    fee: u64,
    modifier: u64,
    params: vector<u64>,
    runs: u64,
    join_until_ms: u64,
    end_ms: u64,
    check_until_ms: u64,
}

public struct Joined has copy, drop {
    round: ID,
    player: address,
    fee: u64,
    /// Players in the round, this one included.
    players: u64,
}

public struct RunStarted has copy, drop {
    round: ID,
    attempt_id: ID,
    player: address,
    seed: u64,
    /// 1 for the player's first run.
    number: u64,
}

public struct RunSaved has copy, drop {
    round: ID,
    attempt_id: ID,
    player: address,
    seed: u64,
    points: u64,
    ticks: u64,
    /// Place of the player's best entry (1 = first), 0 if off the board.
    rank: u64,
    saved_ms: u64,
    log: vector<u8>,
}

public struct FalseRemoved has copy, drop {
    round: ID,
    player: address,
    checker: address,
    claimed_points: u64,
    replayed_points: u64,
    claimed_ticks: u64,
    replayed_ticks: u64,
    check_until_ms: u64,
}

public struct Relisted has copy, drop {
    round: ID,
    player: address,
    rank: u64,
}

public struct RoundSettled has copy, drop {
    round: ID,
    players: vector<address>,
    amounts: vector<u64>,
    treasury: u64,
    /// True when every player gets the fee back instead.
    refunding: bool,
}

public struct Refunded has copy, drop {
    round: ID,
    player: address,
    amount: u64,
}

public struct FeeChanged has copy, drop {
    fee: u64,
}

/// The publisher starts as treasury and price setter.
fun init(ctx: &mut TxContext) {
    transfer::share_object(Arena {
        id: object::new(ctx),
        treasury: ctx.sender(),
        price_setter: ctx.sender(),
        fee: FIRST_FEE,
        rounds: table::new(ctx),
    });
}

// === Settings for later rounds ===

public fun set_treasury(_: &AdminCap, arena: &mut Arena, treasury: address) { arena.treasury = treasury; }

public fun set_price_setter(_: &AdminCap, arena: &mut Arena, setter: address) { arena.price_setter = setter; }

/// Changes the fee of rounds opened from now on. A round already open keeps its own.
public fun set_fee(arena: &mut Arena, fee: u64, ctx: &TxContext) {
    assert!(ctx.sender() == arena.price_setter, ENotPriceSetter);
    assert!(fee >= MIN_FEE && fee <= MAX_FEE, EBadFee);
    arena.fee = fee;
    event::emit(FeeChanged { fee });
}

// === Rounds ===

/// Opens the current day's or week's round. Anyone may call it, and it works
/// once a round, so nobody can choose its times, fee or trail.
public fun open_round(arena: &mut Arena, game: &Game, kind: u8, clock: &Clock, ctx: &mut TxContext) {
    assert!(!game.is_paused(), EPaused);
    assert!(kind == DAILY || kind == WEEKLY, EBadKind);
    let now = clock.timestamp_ms();
    let (index, end_ms, runs, check_ms) = if (kind == DAILY) {
        let day = now / DAY_MS;
        (day, (day + 1) * DAY_MS, DAILY_RUNS, DAILY_CHECK_MS)
    } else {
        let week = (now + WEEK_SHIFT_MS) / WEEK_MS;
        (week, (week + 1) * WEEK_MS - WEEK_SHIFT_MS, WEEKLY_RUNS, WEEKLY_CHECK_MS)
    };
    let key = RoundKey { kind, index };
    assert!(!arena.rounds.contains(key), EAlreadyOpen);
    let join_until_ms = end_ms - JOIN_CLOSE_MS;
    assert!(now < join_until_ms, EJoinClosed);

    // The trail follows the calendar.
    let modifier = index % sim::modifier_count();
    let params = sim::with_max_ticks(game.params_with(modifier), MAX_TICKS);
    let r = Round {
        id: object::new(ctx),
        kind,
        index,
        state: OPEN,
        fee: arena.fee,
        treasury: arena.treasury,
        pot: balance::zero(),
        modifier,
        params,
        runs,
        join_until_ms,
        end_ms,
        check_until_ms: end_ms + check_ms,
        players: 0,
        runs_used: table::new(ctx),
        entries: table::new(ctx),
        ranks: vector[],
        barred: table::new(ctx),
    };
    arena.rounds.add(key, object::id(&r));
    event::emit(RoundOpened {
        round: object::id(&r),
        kind,
        index,
        fee: r.fee,
        modifier,
        params,
        runs,
        join_until_ms,
        end_ms,
        check_until_ms: r.check_until_ms,
    });
    transfer::share_object(r);
}

/// Pays the entry fee, once per player and round.
public fun join(r: &mut Round, game: &Game, payment: Coin<SUI>, clock: &Clock, ctx: &TxContext) {
    assert!(!game.is_paused(), EPaused);
    assert!(r.state == OPEN && clock.timestamp_ms() < r.join_until_ms, EJoinClosed);
    assert!(payment.value() == r.fee, EWrongFee);
    let player = ctx.sender();
    assert!(!r.runs_used.contains(player), EAlreadyJoined);
    r.runs_used.add(player, 0);
    r.players = r.players + 1;
    r.pot.join(payment.into_balance());
    event::emit(Joined { round: object::id(r), player, fee: r.fee, players: r.players });
}

/// Private and `entry`, so nothing but coin transfers can follow it in a
/// transaction, and the seed is drawn on every path. A pause does not stop it:
/// the player has paid.
entry fun start_run(r: &mut Round, random: &Random, clock: &Clock, ctx: &mut TxContext) {
    let mut gen = random.new_generator(ctx);
    let seed = gen.generate_u64();
    begin(r, seed, clock, ctx);
}

fun begin(r: &mut Round, seed: u64, clock: &Clock, ctx: &mut TxContext) {
    let player = ctx.sender();
    let now = clock.timestamp_ms();
    assert!(r.state == OPEN && now < r.end_ms, ENotOpen);
    assert!(r.runs_used.contains(player), ENotJoined);
    assert!(!r.barred.contains(player), EBarred);
    let used = &mut r.runs_used[player];
    assert!(*used < r.runs, ENoRunsLeft);
    *used = *used + 1;
    let number = *used;
    let a = Attempt { id: object::new(ctx), round: object::id(r), player, seed, started_ms: now };
    event::emit(RunStarted { round: a.round, attempt_id: object::id(&a), player, seed, number });
    transfer::transfer(a, player);
}

/// Saves a finished try before the round ends. The claim is taken as given;
/// `remove_false` replays it.
public fun submit_run(r: &mut Round, a: Attempt, log: vector<u8>, points: u64, ticks: u64, clock: &Clock) {
    let Attempt { id, round, player, seed, started_ms } = a;
    let attempt_id = id.to_inner();
    id.delete();
    let now = clock.timestamp_ms();
    assert!(round == object::id(r), EWrongRound);
    assert!(r.state == OPEN && now < r.end_ms, ENotOpen);
    assert!(!r.barred.contains(player), EBarred);
    assert!(log.length() <= MAX_LOG_BYTES && sim::log_ok(&log), ELogInvalid);
    assert!(ticks <= MAX_TICKS, ETooLong);
    assert!(points <= MAX_POINTS, EPointsTooHigh);
    assert!(now + REAL_TIME_SLACK_MS >= started_ms + ticks * 1000 / 60, ETooFast);
    assert!(now <= started_ms + MAX_RUN_MS, ETooLate);

    let (listed, at) = find(&r.ranks, player);
    let better = !r.entries.contains(player) || r.entries[player].points < points;
    let rank = if (better) {
        if (listed) { r.ranks.remove(at); };
        if (r.entries.contains(player)) { r.entries.remove(player); };
        r.entries.add(player, Entry { points, ticks, seed, log });
        insert(&mut r.ranks, player, points)
    } else if (listed) at + 1 else 0;
    event::emit(RunSaved { round, attempt_id, player, seed, points, ticks, rank, saved_ms: now, log });
}

/// Deletes a run that will not be saved, to get its storage fee back.
public fun discard_run(a: Attempt) {
    let Attempt { id, .. } = a;
    id.delete();
}

// === Checking ===

/// Replays `player`'s entry and removes it if the claim is false. Aborts with
/// `EEntryHonest` when it matches, so an honest entry is never touched. Each
/// removal leaves time to check whoever moved up.
public fun remove_false(r: &mut Round, player: address, clock: &Clock, ctx: &TxContext) {
    assert!(r.state == OPEN, ENotOpen);
    assert!(r.entries.contains(player), ENoEntry);
    let p = sim::params_from_vector(&r.params);
    let e = &r.entries[player];
    // One tick past the claim is enough to tell a run that did not end there.
    let o = sim::replay(&p, e.seed, &e.log, e.ticks + 1);
    assert!(sim::points(&o) != e.points || sim::ticks(&o) != e.ticks, EEntryHonest);
    let (claimed_points, claimed_ticks) = (e.points, e.ticks);

    let (listed, at) = find(&r.ranks, player);
    if (listed) { r.ranks.remove(at); };
    r.entries.remove(player);
    r.barred.add(player, true);
    let recheck = clock.timestamp_ms() + RECHECK_MS;
    if (recheck > r.check_until_ms) r.check_until_ms = recheck;
    event::emit(FalseRemoved {
        round: object::id(r),
        player,
        checker: ctx.sender(),
        claimed_points,
        replayed_points: sim::points(&o),
        claimed_ticks,
        replayed_ticks: sim::ticks(&o),
        check_until_ms: r.check_until_ms,
    });
}

/// Puts back an entry that was pushed off a board full of false scores.
public fun relist(r: &mut Round, player: address) {
    assert!(r.state == OPEN, ENotOpen);
    assert!(r.entries.contains(player), ENoEntry);
    let (listed, _) = find(&r.ranks, player);
    assert!(!listed, EAlreadyListed);
    let points = r.entries[player].points;
    let rank = insert(&mut r.ranks, player, points);
    assert!(rank > 0, EBoardFull);
    event::emit(Relisted { round: object::id(r), player, rank });
}

// === Payout ===

/// Pays the treasury and the winners, or opens the round for refunds when it
/// had one player or no scores. First place gets the few MIST lost to rounding.
public fun settle(r: &mut Round, clock: &Clock, ctx: &mut TxContext) {
    assert!(r.state == OPEN, ENotOpen);
    assert!(clock.timestamp_ms() >= r.check_until_ms, EStillChecking);
    let round = object::id(r);
    if (r.players == 1 || (r.players > 0 && r.ranks.is_empty())) {
        r.state = REFUNDING;
        event::emit(RoundSettled { round, players: vector[], amounts: vector[], treasury: 0, refunding: true });
        return
    };
    r.state = PAID;
    let cut = percent(r.pot.value(), TREASURY_PERCENT);
    let treasury = r.treasury;
    pay(r, treasury, cut, ctx);

    let prize = r.pot.value();
    let mut players = vector[];
    let mut amounts = vector[];
    let places = winners(r.players).min(r.ranks.length());
    if (places > 0) {
        amounts = split(places).map!(|share| percent(prize, share));
        let mut left = prize;
        amounts.do_ref!(|amount| left = left - *amount);
        *&mut amounts[0] = amounts[0] + left;
        places.do!(|i| {
            let player = r.ranks[i].player;
            pay(r, player, amounts[i], ctx);
            players.push_back(player);
        });
    };
    event::emit(RoundSettled { round, players, amounts, treasury: cut, refunding: false });
}

/// Sends `player` their fee back, once. Anyone may call it for them.
public fun refund(r: &mut Round, player: address, ctx: &mut TxContext) {
    assert!(r.state == REFUNDING, ENoRefunds);
    assert!(r.runs_used.contains(player), ENotJoined);
    r.runs_used.remove(player);
    let amount = r.fee;
    pay(r, player, amount, ctx);
    event::emit(Refunded { round: object::id(r), player, amount });
}

// === Helpers ===

fun pay(r: &mut Round, to: address, amount: u64, ctx: &mut TxContext) {
    if (amount > 0) transfer::public_transfer(r.pot.split(amount).into_coin(ctx), to);
}

fun percent(amount: u64, share: u64): u64 { ((amount as u128) * (share as u128) / 100) as u64 }

/// Half the players, at least one and at most five.
public fun winners(players: u64): u64 { (players / 2).max(1).min(MAX_WINNERS) }

/// Percent of the prize for each place. The last place always gets more than
/// the fee it paid, when every winning place is filled.
public fun split(places: u64): vector<u64> {
    if (places == 1) vector[100]
    else if (places == 2) vector[60, 40]
    else if (places == 3) vector[50, 30, 20]
    else if (places == 4) vector[38, 26, 20, 16]
    else vector[35, 22, 18, 13, 12]
}

fun find(ranks: &vector<Rank>, player: address): (bool, u64) {
    let mut i = 0;
    while (i < ranks.length()) {
        if (ranks[i].player == player) return (true, i);
        i = i + 1;
    };
    (false, 0)
}

/// Returns the new place (1-based), or 0 if the score is too low for a full board.
fun insert(ranks: &mut vector<Rank>, player: address, points: u64): u64 {
    let mut at = ranks.length();
    while (at > 0 && ranks[at - 1].points < points) at = at - 1;
    if (at >= BOARD_SIZE) return 0;
    ranks.insert(Rank { player, points }, at);
    if (ranks.length() > BOARD_SIZE) { ranks.pop_back(); };
    at + 1
}

// === Reads ===

public fun fee(arena: &Arena): u64 { arena.fee }

public fun pot_value(r: &Round): u64 { r.pot.value() }

public fun state(r: &Round): u8 { r.state }

public fun players(r: &Round): u64 { r.players }

public fun modifier(r: &Round): u64 { r.modifier }

public fun round_times(r: &Round): (u64, u64, u64) { (r.join_until_ms, r.end_ms, r.check_until_ms) }

public fun ranked(r: &Round): vector<address> { r.ranks.map_ref!(|rank| rank.player) }

public fun run_seed(a: &Attempt): u64 { a.seed }

// === Tests ===

#[test_only]
public fun init_for_testing(ctx: &mut TxContext) { init(ctx); }

#[test_only]
/// Starts a run with a chosen seed, so tests can use a golden vector's log.
public fun start_run_for_testing(r: &mut Round, seed: u64, clock: &Clock, ctx: &mut TxContext) {
    begin(r, seed, clock, ctx);
}

#[test_only]
public fun start_run_random_for_testing(r: &mut Round, random: &Random, clock: &Clock, ctx: &mut TxContext) {
    start_run(r, random, clock, ctx);
}
