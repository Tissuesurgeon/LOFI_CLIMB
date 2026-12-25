/// Prize challenges: anyone locks a prize in testnet SUI, anyone else plays for it free.
///
/// 1. `create` locks the creator's prize in a shared `PrizeChallenge` with a frozen
///    copy of the rules table, the split between places, an end time and a
///    checking time after it.
/// 2. `start_try` draws a new course seed with `sui::random` for every try, so
///    nobody can copy another player's inputs. The player gets a soulbound `Try`.
/// 3. `submit_try` stores the input log and the claimed points. It does not replay.
/// 4. Until the prizes are paid, anyone can call `remove_false`. It replays the
///    stored log with `sim` and removes the entry if the claim is false.
/// 5. After the checking time, anyone can call `settle`. It pays the places and
///    returns the share of any unfilled place to the creator.
///
/// The prize can only leave through `settle` or `cancel`. No admin call reaches it.
module lofi_jump::prize;

use lofi_jump::game::Game;
use lofi_jump::sim;
use std::string::String;
use sui::balance::Balance;
use sui::clock::Clock;
use sui::coin::Coin;
use sui::event;
use sui::random::Random;
use sui::sui::SUI;
use sui::table::{Self, Table};

#[error]
const EPaused: vector<u8> = b"New challenges and tries are paused";
#[error]
const EBadTitle: vector<u8> = b"The title must be 1 to 60 bytes";
#[error]
const EPrizeTooSmall: vector<u8> = b"The prize is below the minimum";
#[error]
const EBadSplit: vector<u8> = b"The split must be 1 to 5 shares, highest first, adding up to 100";
#[error]
const EBadModifier: vector<u8> = b"There is no such trail condition";
#[error]
const EBadTries: vector<u8> = b"Tries must be 1 to 20";
#[error]
const EBadTime: vector<u8> = b"The end or checking time is out of range";
#[error]
const ENotOpen: vector<u8> = b"This challenge is over";
#[error]
const EOwnChallenge: vector<u8> = b"The creator cannot enter";
#[error]
const ENoTriesLeft: vector<u8> = b"No tries left";
#[error]
const EBarred: vector<u8> = b"A false score was removed for this player";
#[error]
const EWrongChallenge: vector<u8> = b"That try belongs to another challenge";
#[error]
const ELogInvalid: vector<u8> = b"The input log cannot be read";
#[error]
const ETooLong: vector<u8> = b"The run is longer than the cap";
#[error]
const ETooFast: vector<u8> = b"This run was saved faster than it could be played";
#[error]
const ETooLate: vector<u8> = b"A try must be saved within 10 minutes of starting";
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
const ENotCreator: vector<u8> = b"Only the creator can cancel";
#[error]
const EHasTries: vector<u8> = b"Someone has already played";

/// 0.01 testnet SUI.
const MIN_PRIZE: u64 = 10_000_000;
const MAX_TITLE_BYTES: u64 = 60;
const MAX_PLACES: u64 = 5;
const MAX_TRIES: u64 = 20;
const MIN_OPEN_MS: u64 = 5 * 60_000;
const MAX_OPEN_MS: u64 = 30 * 86_400_000;
const MIN_CHECK_MS: u64 = 10 * 60_000;
const MAX_CHECK_MS: u64 = 7 * 86_400_000;
/// Checking time left after a false score is removed.
const RECHECK_MS: u64 = 30 * 60_000;
/// Two minutes at 60 ticks a second. Keeps the cost of a replay low.
const MAX_TICKS: u64 = 7_200;
const MAX_LOG_BYTES: u64 = 4_096;
/// From start to save. Room for a pause and the wallet, not for practising the course.
const MAX_TRY_MS: u64 = 10 * 60_000;
/// Far above anything two minutes can score.
const MAX_POINTS: u64 = 1_000_000;
const BOARD_SIZE: u64 = 50;
/// Same slack as `game::submit_run`.
const REAL_TIME_SLACK_MS: u64 = 2_000;

const OPEN: u8 = 0;
const PAID: u8 = 1;
const CANCELLED: u8 = 2;

public struct PrizeChallenge has key {
    id: UID,
    creator: address,
    title: String,
    state: u8,
    prize: Balance<SUI>,
    /// Percent for each place, highest first.
    split: vector<u64>,
    modifier: u64,
    /// The rules table with the modifier applied and the shorter run cap, frozen here.
    params: vector<u64>,
    tries: u64,
    end_ms: u64,
    check_until_ms: u64,
    tries_started: u64,
    tries_used: Table<address, u64>,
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

/// One try. `key` only: the player cannot transfer it.
public struct Try has key {
    id: UID,
    challenge: ID,
    player: address,
    seed: u64,
    started_ms: u64,
}

public struct ChallengeCreated has copy, drop {
    challenge: ID,
    creator: address,
    title: String,
    prize: u64,
    split: vector<u64>,
    modifier: u64,
    params: vector<u64>,
    tries: u64,
    end_ms: u64,
    check_until_ms: u64,
}

public struct TryStarted has copy, drop {
    challenge: ID,
    try_id: ID,
    player: address,
    seed: u64,
    /// 1 for the player's first try.
    number: u64,
}

public struct TrySubmitted has copy, drop {
    challenge: ID,
    try_id: ID,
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
    challenge: ID,
    player: address,
    checker: address,
    claimed_points: u64,
    replayed_points: u64,
    claimed_ticks: u64,
    replayed_ticks: u64,
    check_until_ms: u64,
}

public struct Relisted has copy, drop {
    challenge: ID,
    player: address,
    rank: u64,
}

public struct ChallengeSettled has copy, drop {
    challenge: ID,
    players: vector<address>,
    amounts: vector<u64>,
    returned: u64,
}

public struct ChallengeCancelled has copy, drop {
    challenge: ID,
    returned: u64,
}

// === Create and cancel ===

public fun create(
    game: &Game,
    prize: Coin<SUI>,
    title: String,
    split: vector<u64>,
    modifier: u64,
    tries: u64,
    end_ms: u64,
    check_ms: u64,
    clock: &Clock,
    ctx: &mut TxContext,
) {
    assert!(!game.is_paused(), EPaused);
    assert!(!title.is_empty() && title.length() <= MAX_TITLE_BYTES, EBadTitle);
    assert!(prize.value() >= MIN_PRIZE, EPrizeTooSmall);
    check_split(&split);
    assert!(modifier < sim::modifier_count(), EBadModifier);
    assert!(tries > 0 && tries <= MAX_TRIES, EBadTries);
    let now = clock.timestamp_ms();
    assert!(end_ms >= now + MIN_OPEN_MS && end_ms <= now + MAX_OPEN_MS, EBadTime);
    assert!(check_ms >= MIN_CHECK_MS && check_ms <= MAX_CHECK_MS, EBadTime);

    let params = sim::with_max_ticks(game.params_with(modifier), MAX_TICKS);
    let challenge = PrizeChallenge {
        id: object::new(ctx),
        creator: ctx.sender(),
        title,
        state: OPEN,
        prize: prize.into_balance(),
        split,
        modifier,
        params,
        tries,
        end_ms,
        check_until_ms: end_ms + check_ms,
        tries_started: 0,
        tries_used: table::new(ctx),
        entries: table::new(ctx),
        ranks: vector[],
        barred: table::new(ctx),
    };
    event::emit(ChallengeCreated {
        challenge: object::id(&challenge),
        creator: challenge.creator,
        title,
        prize: challenge.prize.value(),
        split,
        modifier,
        params,
        tries,
        end_ms,
        check_until_ms: challenge.check_until_ms,
    });
    transfer::share_object(challenge);
}

/// Returns the whole prize, as long as nobody has started a try.
public fun cancel(c: &mut PrizeChallenge, ctx: &mut TxContext) {
    assert!(c.creator == ctx.sender(), ENotCreator);
    assert!(c.state == OPEN, ENotOpen);
    assert!(c.tries_started == 0, EHasTries);
    c.state = CANCELLED;
    let returned = c.prize.value();
    let creator = c.creator;
    pay(c, creator, returned, ctx);
    event::emit(ChallengeCancelled { challenge: object::id(c), returned });
}

// === Play ===

/// Private and `entry`, so nothing but coin transfers can follow it in a
/// transaction, and the seed is drawn on every path.
entry fun start_try(c: &mut PrizeChallenge, game: &Game, r: &Random, clock: &Clock, ctx: &mut TxContext) {
    let mut gen = r.new_generator(ctx);
    let seed = gen.generate_u64();
    begin(c, game, seed, clock, ctx);
}

fun begin(c: &mut PrizeChallenge, game: &Game, seed: u64, clock: &Clock, ctx: &mut TxContext) {
    let player = ctx.sender();
    let now = clock.timestamp_ms();
    assert!(!game.is_paused(), EPaused);
    assert!(c.state == OPEN && now < c.end_ms, ENotOpen);
    assert!(player != c.creator, EOwnChallenge);
    assert!(!c.barred.contains(player), EBarred);
    if (!c.tries_used.contains(player)) c.tries_used.add(player, 0);
    let used = &mut c.tries_used[player];
    assert!(*used < c.tries, ENoTriesLeft);
    *used = *used + 1;
    let number = *used;
    c.tries_started = c.tries_started + 1;
    let t = Try { id: object::new(ctx), challenge: object::id(c), player, seed, started_ms: now };
    event::emit(TryStarted { challenge: t.challenge, try_id: object::id(&t), player, seed, number });
    transfer::transfer(t, player);
}

/// Saves a finished try before the challenge ends. The claim is taken as given;
/// `remove_false` replays it.
public fun submit_try(c: &mut PrizeChallenge, t: Try, log: vector<u8>, points: u64, ticks: u64, clock: &Clock) {
    let Try { id, challenge, player, seed, started_ms } = t;
    let try_id = id.to_inner();
    id.delete();
    let now = clock.timestamp_ms();
    assert!(challenge == object::id(c), EWrongChallenge);
    assert!(c.state == OPEN && now < c.end_ms, ENotOpen);
    assert!(!c.barred.contains(player), EBarred);
    assert!(log.length() <= MAX_LOG_BYTES && sim::log_ok(&log), ELogInvalid);
    assert!(ticks <= MAX_TICKS, ETooLong);
    assert!(points <= MAX_POINTS, EPointsTooHigh);
    assert!(now + REAL_TIME_SLACK_MS >= started_ms + ticks * 1000 / 60, ETooFast);
    assert!(now <= started_ms + MAX_TRY_MS, ETooLate);

    let (listed, at) = find(&c.ranks, player);
    let better = !c.entries.contains(player) || c.entries[player].points < points;
    let rank = if (better) {
        if (listed) { c.ranks.remove(at); };
        if (c.entries.contains(player)) { c.entries.remove(player); };
        c.entries.add(player, Entry { points, ticks, seed, log });
        insert(&mut c.ranks, player, points)
    } else if (listed) at + 1 else 0;
    event::emit(TrySubmitted { challenge, try_id, player, seed, points, ticks, rank, saved_ms: now, log });
}

/// Deletes a try that will not be saved, to get its storage fee back.
public fun discard_try(t: Try) {
    let Try { id, .. } = t;
    id.delete();
}

// === Checking ===

/// Replays `player`'s entry and removes it if the claim is false. Aborts with
/// `EEntryHonest` when it matches, so an honest entry is never touched. Each
/// removal leaves time to check whoever moved up.
public fun remove_false(c: &mut PrizeChallenge, player: address, clock: &Clock, ctx: &TxContext) {
    assert!(c.state == OPEN, ENotOpen);
    assert!(c.entries.contains(player), ENoEntry);
    let p = sim::params_from_vector(&c.params);
    let e = &c.entries[player];
    // One tick past the claim is enough to tell a run that did not end there.
    let o = sim::replay(&p, e.seed, &e.log, e.ticks + 1);
    assert!(sim::points(&o) != e.points || sim::ticks(&o) != e.ticks, EEntryHonest);
    let (claimed_points, claimed_ticks) = (e.points, e.ticks);

    let (listed, at) = find(&c.ranks, player);
    if (listed) { c.ranks.remove(at); };
    c.entries.remove(player);
    c.barred.add(player, true);
    let recheck = clock.timestamp_ms() + RECHECK_MS;
    if (recheck > c.check_until_ms) c.check_until_ms = recheck;
    event::emit(FalseRemoved {
        challenge: object::id(c),
        player,
        checker: ctx.sender(),
        claimed_points,
        replayed_points: sim::points(&o),
        claimed_ticks,
        replayed_ticks: sim::ticks(&o),
        check_until_ms: c.check_until_ms,
    });
}

/// Puts back an entry that was pushed off a board full of false scores.
public fun relist(c: &mut PrizeChallenge, player: address) {
    assert!(c.state == OPEN, ENotOpen);
    assert!(c.entries.contains(player), ENoEntry);
    let (listed, _) = find(&c.ranks, player);
    assert!(!listed, EAlreadyListed);
    let points = c.entries[player].points;
    let rank = insert(&mut c.ranks, player, points);
    assert!(rank > 0, EBoardFull);
    event::emit(Relisted { challenge: object::id(c), player, rank });
}

// === Payout ===

/// Pays each filled place. The share of an unfilled place goes back to the
/// creator, and first place gets the few MIST lost to rounding.
public fun settle(c: &mut PrizeChallenge, clock: &Clock, ctx: &mut TxContext) {
    assert!(c.state == OPEN, ENotOpen);
    assert!(clock.timestamp_ms() >= c.check_until_ms, EStillChecking);
    c.state = PAID;
    let total = c.prize.value();
    let places = c.split.length();
    let mut shares = vector[];
    let mut left = total;
    let mut i = 0;
    while (i < places) {
        let share = ((total as u128) * (c.split[i] as u128) / 100) as u64;
        shares.push_back(share);
        left = left - share;
        i = i + 1;
    };
    *&mut shares[0] = shares[0] + left;

    let mut players = vector[];
    let mut amounts = vector[];
    i = 0;
    while (i < places && i < c.ranks.length()) {
        let player = c.ranks[i].player;
        pay(c, player, shares[i], ctx);
        players.push_back(player);
        amounts.push_back(shares[i]);
        i = i + 1;
    };
    let returned = c.prize.value();
    let creator = c.creator;
    pay(c, creator, returned, ctx);
    event::emit(ChallengeSettled { challenge: object::id(c), players, amounts, returned });
}

// === Helpers ===

fun pay(c: &mut PrizeChallenge, to: address, amount: u64, ctx: &mut TxContext) {
    if (amount > 0) transfer::public_transfer(c.prize.split(amount).into_coin(ctx), to);
}

fun check_split(split: &vector<u64>) {
    let places = split.length();
    assert!(places > 0 && places <= MAX_PLACES, EBadSplit);
    let mut sum = 0;
    let mut last = 100;
    let mut i = 0;
    while (i < places) {
        assert!(split[i] > 0 && split[i] <= last, EBadSplit);
        last = split[i];
        sum = sum + last;
        i = i + 1;
    };
    assert!(sum == 100, EBadSplit);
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

public fun prize_value(c: &PrizeChallenge): u64 { c.prize.value() }

public fun state(c: &PrizeChallenge): u8 { c.state }

public fun check_until_ms(c: &PrizeChallenge): u64 { c.check_until_ms }

public fun ranked(c: &PrizeChallenge): vector<address> { c.ranks.map_ref!(|r| r.player) }

public fun try_seed(t: &Try): u64 { t.seed }

// === Tests ===

#[test_only]
/// Starts a try with a chosen seed, so tests can use a golden vector's log.
public fun start_try_for_testing(c: &mut PrizeChallenge, game: &Game, seed: u64, clock: &Clock, ctx: &mut TxContext) {
    begin(c, game, seed, clock, ctx);
}

#[test_only]
public fun start_try_random_for_testing(
    c: &mut PrizeChallenge, game: &Game, r: &Random, clock: &Clock, ctx: &mut TxContext,
) {
    start_try(c, game, r, clock, ctx);
}
