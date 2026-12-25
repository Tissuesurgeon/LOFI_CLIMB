/// Ranked runs and the weekly leaderboard, verified optimistically.
///
/// 1. `start_ranked` draws a run seed with `sui::random` and gives the player a
///    soulbound `Run`. The first start of a week also draws the week seed, which
///    picks the week's modifier and objective.
/// 2. The run plays in the browser on `@lofi/sim`, the TypeScript twin of `sim`.
/// 3. `submit_run` stores the input log and the claimed points on the weekly
///    board. It does not replay: a full replay costs a long run about 2 testnet
///    SUI.
/// 4. Anyone can `challenge` an entry. That replays the stored log with `sim`
///    and removes the entry if the points, the ticks or the objective claim are
///    false. The server replays every run off-chain and challenges mismatches.
///
/// Every accepted log is replayable (`sim::log_ok`) and every credited run is
/// capped at the table's `max_ticks`, so a challenge always fits in one
/// transaction.
module lofi_jump::game;

use lofi_jump::sim;
use sui::clock::Clock;
use sui::event;
use sui::random::Random;
use sui::table::{Self, Table};

#[error]
const EPaused: vector<u8> = b"Ranked runs are paused";
#[error]
const ELogInvalid: vector<u8> = b"The input log cannot be read";
#[error]
const ETooLong: vector<u8> = b"The run is longer than the cap";
#[error]
const ETooFast: vector<u8> = b"This run was saved faster than it could be played";
#[error]
const ENoEntry: vector<u8> = b"That player has no entry this week";
#[error]
const EEntryHonest: vector<u8> = b"The replay matches the entry";
#[error]
const EBadParams: vector<u8> = b"Those parameters are not valid";

const DAY_MS: u64 = 86_400_000;
const WEEK_MS: u64 = 604_800_000;
/// A run may be saved 2 s sooner than its ticks take at 60 per second.
const REAL_TIME_SLACK_MS: u64 = 2_000;
const BOARD_SIZE: u64 = 50;
/// Places listed in `WeekClosed`.
const PODIUM_SIZE: u64 = 10;
const OBJECTIVE_BONUS: u64 = 500;
/// About 4 bytes a jump, so far more than a 6 min 40 s run needs.
const MAX_LOG_BYTES: u64 = 16_384;

public struct AdminCap has key, store {
    id: UID,
}

/// The one shared game object: the parameter table and this week's board.
public struct Game has key {
    id: UID,
    paused: bool,
    /// The sim table in `PARAM_KEYS` order, and each modifier's (index, value) pairs.
    /// A change applies from the next week.
    params: vector<u64>,
    modifiers: vector<vector<u64>>,
    /// Weeks start Monday 00:00 UTC: `(ms + 3 days) / 1 week`.
    week: u64,
    week_seed: u64,
    modifier: u64,
    objective: u64,
    /// `params` with the week's modifier applied, frozen when the week starts.
    week_params: vector<u64>,
    /// This week's board, highest score first, one place per player.
    ranks: vector<Rank>,
    /// The full entry (with its input log) of each player in `ranks`. Kept out
    /// of `Game` itself, so a save rewrites one entry, not the whole board.
    entries: Table<address, Entry>,
    runs_started: u64,
}

public struct Rank has store, copy, drop {
    player: address,
    score: u64,
}

public struct Entry has store, drop {
    player: address,
    /// `points`, plus the objective bonus if claimed.
    score: u64,
    points: u64,
    ticks: u64,
    objective_met: bool,
    seed: u64,
    log: vector<u8>,
    run: ID,
}

/// A ranked attempt. `key` only: the player cannot transfer it.
public struct Run has key {
    id: UID,
    player: address,
    week: u64,
    seed: u64,
    modifier: u64,
    started_ms: u64,
}

public struct WeekStarted has copy, drop {
    week: u64,
    seed: u64,
    modifier: u64,
    objective: u64,
}

public struct WeekClosed has copy, drop {
    week: u64,
    players: vector<address>,
    scores: vector<u64>,
}

public struct RunStarted has copy, drop {
    run: ID,
    player: address,
    week: u64,
    seed: u64,
    modifier: u64,
}

public struct RunSubmitted has copy, drop {
    run: ID,
    player: address,
    week: u64,
    seed: u64,
    modifier: u64,
    points: u64,
    ticks: u64,
    objective_met: bool,
    score: u64,
    /// False when the run's week is over: it is recorded but not ranked.
    credited: bool,
    /// Where the player's best entry sits after this run (1 = first), 0 if off the board.
    rank: u64,
    log: vector<u8>,
}

public struct EntryRemoved has copy, drop {
    player: address,
    week: u64,
    challenger: address,
    claimed_points: u64,
    replayed_points: u64,
    claimed_ticks: u64,
    replayed_ticks: u64,
}

fun init(ctx: &mut TxContext) {
    share_new(ctx);
    transfer::public_transfer(AdminCap { id: object::new(ctx) }, ctx.sender());
}

fun share_new(ctx: &mut TxContext) {
    let params = sim::default_params();
    let modifiers = sim::modifier_pairs();
    check_params(&params, &modifiers);
    transfer::share_object(Game {
        id: object::new(ctx),
        paused: false,
        params,
        modifiers,
        week: 0,
        week_seed: 0,
        modifier: 0,
        objective: 0,
        week_params: vector[],
        ranks: vector[],
        entries: table::new(ctx),
        runs_started: 0,
    });
}

public fun week_of(ms: u64): u64 { (ms + 3 * DAY_MS) / WEEK_MS }

// === Ranked runs ===

/// Starts a ranked run. Private and `entry`, so nothing but coin transfers can
/// follow it in a transaction, and both seeds are drawn on every path.
entry fun start_ranked(game: &mut Game, r: &Random, clock: &Clock, ctx: &mut TxContext) {
    assert!(!game.paused, EPaused);
    let mut gen = r.new_generator(ctx);
    let week_seed = gen.generate_u64();
    let run_seed = gen.generate_u64();
    let now = clock.timestamp_ms();
    let week = week_of(now);
    if (week != game.week || game.week_params.is_empty()) roll(game, week, week_seed);
    let run = Run {
        id: object::new(ctx),
        player: ctx.sender(),
        week,
        seed: run_seed,
        modifier: game.modifier,
        started_ms: now,
    };
    game.runs_started = game.runs_started + 1;
    event::emit(RunStarted {
        run: object::id(&run),
        player: run.player,
        week,
        seed: run_seed,
        modifier: game.modifier,
    });
    transfer::transfer(run, ctx.sender());
}

/// Saves a finished run. The board takes the claim as given; `challenge`
/// replays it. A run from a week that is over is recorded but not ranked.
public fun submit_run(
    game: &mut Game,
    run: Run,
    log: vector<u8>,
    points: u64,
    ticks: u64,
    objective_met: bool,
    clock: &Clock,
) {
    let Run { id, player, week, seed, modifier, started_ms } = run;
    let run_id = id.to_inner();
    id.delete();
    assert!(log.length() <= MAX_LOG_BYTES && sim::log_ok(&log), ELogInvalid);
    let p = sim::params_from_vector(&game.week_params);
    assert!(ticks <= sim::max_ticks(&p), ETooLong);
    let now = clock.timestamp_ms();
    let play_ms = ticks * 1000 / 60;
    assert!(now + REAL_TIME_SLACK_MS >= started_ms + play_ms, ETooFast);

    let score = if (objective_met) points + OBJECTIVE_BONUS else points;
    let credited = week == game.week && week_of(now) == week;
    let rank = if (credited) {
        insert(game, Entry { player, score, points, ticks, objective_met, seed, log, run: run_id })
    } else 0;
    event::emit(RunSubmitted {
        run: run_id,
        player,
        week,
        seed,
        modifier,
        points,
        ticks,
        objective_met,
        score,
        credited,
        rank,
        log,
    });
}

/// Replays `player`'s entry and removes it if the claim is false. Aborts with
/// `EEntryHonest` when the replay matches, so an honest entry is never touched.
public fun challenge(game: &mut Game, player: address, ctx: &TxContext) {
    let (found, i) = find(&game.ranks, player);
    assert!(found, ENoEntry);
    let p = sim::params_from_vector(&game.week_params);
    let e = &game.entries[player];
    let o = sim::replay(&p, e.seed, &e.log, sim::max_ticks(&p));
    let met = sim::stat(&o, sim::objective_stats()[game.objective]) >= sim::objective_targets()[game.objective];
    let honest = sim::points(&o) == e.points && sim::ticks(&o) == e.ticks && (met || !e.objective_met);
    assert!(!honest, EEntryHonest);
    event::emit(EntryRemoved {
        player,
        week: game.week,
        challenger: ctx.sender(),
        claimed_points: e.points,
        replayed_points: sim::points(&o),
        claimed_ticks: e.ticks,
        replayed_ticks: sim::ticks(&o),
    });
    game.ranks.remove(i);
    game.entries.remove(player);
}

// === Board ===

/// Keeps one entry per player, their best. Returns the player's rank after the
/// insert (1-based), or 0 if they are off the board.
fun insert(game: &mut Game, e: Entry): u64 {
    let player = e.player;
    let score = e.score;
    let (found, old) = find(&game.ranks, player);
    if (found) {
        if (game.ranks[old].score >= score) return old + 1;
        game.ranks.remove(old);
        game.entries.remove(player);
    };
    let len = game.ranks.length();
    if (len >= BOARD_SIZE && game.ranks[len - 1].score >= score) return 0;
    // Ties keep the earlier entry ahead.
    let mut at = len;
    while (at > 0 && game.ranks[at - 1].score < score) at = at - 1;
    game.ranks.insert(Rank { player, score }, at);
    game.entries.add(player, e);
    if (game.ranks.length() > BOARD_SIZE) {
        let out = game.ranks.pop_back();
        game.entries.remove(out.player);
    };
    at + 1
}

fun find(ranks: &vector<Rank>, player: address): (bool, u64) {
    let mut i = 0;
    let len = ranks.length();
    while (i < len) {
        if (ranks[i].player == player) return (true, i);
        i = i + 1;
    };
    (false, 0)
}

fun roll(game: &mut Game, week: u64, seed: u64) {
    if (!game.week_params.is_empty()) {
        let mut players = vector[];
        let mut scores = vector[];
        let mut i = 0;
        while (i < game.ranks.length() && i < PODIUM_SIZE) {
            players.push_back(game.ranks[i].player);
            scores.push_back(game.ranks[i].score);
            i = i + 1;
        };
        event::emit(WeekClosed { week: game.week, players, scores });
    };
    let modifier = seed % sim::modifier_count();
    let objective = (seed >> 16) % sim::objective_targets().length();
    game.week = week;
    game.week_seed = seed;
    game.modifier = modifier;
    game.objective = objective;
    game.week_params = sim::apply_pairs(&game.params, &game.modifiers[modifier]);
    while (!game.ranks.is_empty()) {
        let out = game.ranks.pop_back();
        game.entries.remove(out.player);
    };
    event::emit(WeekStarted { week, seed, modifier, objective });
}

// === Admin ===

public fun set_paused(_: &AdminCap, game: &mut Game, paused: bool) {
    game.paused = paused;
}

/// Replaces the table from the next week. The current week keeps replaying with
/// the table it started with.
public fun set_params(_: &AdminCap, game: &mut Game, params: vector<u64>, modifiers: vector<vector<u64>>) {
    check_params(&params, &modifiers);
    game.params = params;
    game.modifiers = modifiers;
}

fun check_params(params: &vector<u64>, modifiers: &vector<vector<u64>>) {
    assert!(params.length() == sim::param_count(), EBadParams);
    assert!(modifiers.length() == sim::modifier_count(), EBadParams);
    let mut i = 0;
    while (i < modifiers.length()) {
        let pairs = &modifiers[i];
        assert!(pairs.length() % 2 == 0, EBadParams);
        let mut j = 0;
        while (j < pairs.length()) {
            assert!(pairs[j] < sim::param_count(), EBadParams);
            j = j + 2;
        };
        let p = sim::params_from_vector(&sim::apply_pairs(params, pairs));
        sim::validate(&p);
        i = i + 1;
    };
}

// === Reads ===

public fun week(game: &Game): u64 { game.week }

public fun modifier(game: &Game): u64 { game.modifier }

public fun objective(game: &Game): u64 { game.objective }

public fun entry_count(game: &Game): u64 { game.ranks.length() }

public fun entry_at(game: &Game, i: u64): (address, u64, u64, u64, bool) {
    let e = &game.entries[game.ranks[i].player];
    (e.player, e.score, e.points, e.ticks, e.objective_met)
}

public(package) fun is_paused(game: &Game): bool { game.paused }

/// The newest rules table with `modifier` applied, for prize challenges.
public(package) fun params_with(game: &Game, modifier: u64): vector<u64> {
    sim::apply_pairs(&game.params, &game.modifiers[modifier])
}

public fun run_seed(run: &Run): u64 { run.seed }

public fun run_week(run: &Run): u64 { run.week }

// === Tests ===

#[test_only]
public fun init_for_testing(ctx: &mut TxContext) {
    init(ctx);
}

#[test_only]
/// A run with a chosen seed, so tests can submit a golden vector's log.
public fun run_for_testing(game: &Game, seed: u64, started_ms: u64, ctx: &mut TxContext): Run {
    Run { id: object::new(ctx), player: ctx.sender(), week: game.week, seed, modifier: game.modifier, started_ms }
}

#[test_only]
public fun start_ranked_for_testing(game: &mut Game, r: &Random, clock: &Clock, ctx: &mut TxContext) {
    start_ranked(game, r, clock, ctx);
}

#[test_only]
/// Starts `week` with a chosen week seed, as the first `start_ranked` of the week would.
public fun roll_for_testing(game: &mut Game, week: u64, seed: u64) {
    roll(game, week, seed);
}
