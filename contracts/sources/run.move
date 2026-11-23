/// Runs, the daily limit, mission claims, and the climb step.
///
/// `climb` is a private entry function. A caller cannot wrap it and abort
/// when the roll is a bad one. The generator is created inside the function
/// and is never a parameter. In a programmable transaction, only
/// TransferObjects or MergeCoins may follow the call. Every branch writes the
/// same fields and emits one event. The step, the altitude delta and the golden
/// hit are each `if` expressions with two single-value arms, so a short gas
/// budget cannot pick the outcome.
module lofi_climb::run;

use lofi_climb::config::{Self, GameConfig};
use lofi_climb::events;
use lofi_climb::leaderboard::{Self, Leaderboard};
use lofi_climb::missions;
use lofi_climb::profile::{Self, Profile};
use sui::clock::Clock;
use sui::object::{Self, ID, UID};
use sui::random::{Self, Random};
use sui::tx_context::TxContext;

public struct Run has key, store {
    id: UID,
    profile: ID,
    season: u64,
    ledge: u8,
    altitude: u64,
    alive: bool,
    golden_hits: u8,
    /// STRETCH: Lucky Mitten arms this once a day. The MVP leaves it false.
    second_chance: bool,
}

public fun start_run(cfg: &GameConfig, p: &mut Profile, clock: &Clock, ctx: &mut TxContext): Run {
    config::require_unpaused(!config::paused(cfg));
    let today = clock.timestamp_ms() / config::day_ms();
    if (today != profile::day(p)) profile::roll_day(p, today);
    let cap = config::base_runs(cfg) + profile::bonus_runs(p);
    config::require_runs_left(profile::runs_today(p) < cap);
    profile::increment_runs(p);
    let runs_left = (cap - profile::runs_today(p)) as u64;
    events::run_started(object::id(p), runs_left);
    Run {
        id: object::new(ctx),
        profile: object::id(p),
        season: config::season(cfg),
        ledge: 0,
        altitude: 0,
        alive: true,
        golden_hits: 0,
        second_chance: false,
    }
}

/// Rolls the day first, so a bonus claimed today is not wiped by the next start.
public fun claim_mission(cfg: &GameConfig, p: &mut Profile, idx: u64, clock: &Clock) {
    let today = clock.timestamp_ms() / config::day_ms();
    if (today != profile::day(p)) profile::roll_day(p, today);
    let m = profile::mission_mut(p, idx);
    config::require_unclaimed(!missions::claimed(m));
    config::require_mission_done(missions::progress(m) >= missions::target(m));
    let kind = missions::kind(m);
    missions::set_claimed(m);
    profile::add_bonus_run(p, config::max_bonus_runs(cfg));
    events::mission_claimed(object::id(p), kind);
}

/// Settles a run. No randomness, so mission and badge claims may share its transaction.
public fun cash_out(
    cfg: &GameConfig,
    run: Run,
    p: &mut Profile,
    lb: &mut Leaderboard,
    clock: &Clock,
    ctx: &mut TxContext,
) {
    let today = clock.timestamp_ms() / config::day_ms();
    if (today != profile::day(p)) profile::roll_day(p, today);
    let Run { id, profile, season, ledge, altitude, alive, golden_hits, second_chance: _ } = run;
    config::require_right_profile(profile == object::id(p));
    id.delete();
    let banked = if (alive) altitude else 0;
    let near_best = profile::best_ledge(p) > 0 && ledge + 1 == profile::best_ledge(p);
    if (banked > profile::best_altitude(p)) profile::set_best(p, banked, ledge);
    // STRETCH: loot::mint_chest. No chests in the MVP.
    profile::sync_season(p, config::season(cfg));
    missions::record(
        profile::missions_mut(p),
        (ledge as u64),
        ledge,
        banked,
        golden_hits,
        near_best && banked > 0,
    );
    if (season == config::season(cfg)) {
        profile::add_season_altitude(p, banked);
        leaderboard::submit(lb, ctx.sender(), banked, ledge);
    };
    events::run_ended(profile, ledge, banked, !alive, near_best);
}

/// Pure step. `roll` and `gold_roll` are already drawn, so tests can pin every boundary.
public(package) fun resolve_step(
    risk_bps: u64,
    points: u64,
    roll: u64,
    gold_roll: u64,
    second_chance: bool,
): (bool, bool, bool, u64) {
    let avalanche = roll < risk_bps;
    let saved = avalanche && second_chance;
    let golden = !avalanche && gold_roll == 0;
    let points_added = if (golden) points * 3 else if (avalanche) 0 else points;
    (avalanche, saved, golden, points_added)
}

/// Private entry. Not public, so no other package can filter the abort.
entry fun climb(cfg: &GameConfig, run: &mut Run, r: &Random, ctx: &mut TxContext) {
    climb_internal(cfg, run, r, ctx);
}

#[test_only]
public(package) fun climb_for_testing(cfg: &GameConfig, run: &mut Run, r: &Random, ctx: &mut TxContext) {
    climb_internal(cfg, run, r, ctx);
}

fun climb_internal(cfg: &GameConfig, run: &mut Run, r: &Random, ctx: &mut TxContext) {
    config::require_run_open(run.alive && run.ledge < config::max_ledge());
    let mut g = random::new_generator(r, ctx);
    // Both draws happen on every path, before any branch.
    let roll = random::generate_u64_in_range(&mut g, 0, 9_999);
    let gold = random::generate_u64_in_range(&mut g, 0, config::gold_one_in(cfg) - 1);
    apply_step(cfg, run, roll, gold);
}

public(package) fun apply_step(cfg: &GameConfig, run: &mut Run, roll: u64, gold_roll: u64) {
    let i = (run.ledge as u64);
    let (avalanche, saved, golden, added) = resolve_step(
        config::risk_at(cfg, i),
        config::points_at(cfg, i),
        roll,
        gold_roll,
        run.second_chance,
    );
    // Every path does the same assignments. Each `if` has two single-value arms,
    // so a tight gas budget cannot keep the cheap outcome and abort the other.
    let died = avalanche && !saved;
    let advanced = !died && !saved;
    let step: u8 = if (advanced) 1 else 0;
    let added_now = if (advanced) added else 0;
    let hit_now: u8 = if (golden) 1 else 0;
    run.ledge = run.ledge + step;
    run.altitude = run.altitude + added_now;
    run.alive = run.alive && !died;
    run.second_chance = run.second_chance && !saved;
    run.golden_hits = run.golden_hits + hit_now;
    events::climbed(object::id(run), run.ledge, run.altitude, !run.alive, saved, golden);
}

public(package) fun profile_id(run: &Run): ID { run.profile }
public(package) fun season(run: &Run): u64 { run.season }
public(package) fun ledge(run: &Run): u8 { run.ledge }
public(package) fun altitude(run: &Run): u64 { run.altitude }
public(package) fun alive(run: &Run): bool { run.alive }
public(package) fun golden_hits(run: &Run): u8 { run.golden_hits }
public(package) fun second_chance(run: &Run): bool { run.second_chance }

#[test_only]
public(package) fun mint_for_testing(
    profile: ID,
    season: u64,
    ledge: u8,
    altitude: u64,
    alive: bool,
    golden_hits: u8,
    second_chance: bool,
    ctx: &mut TxContext,
): Run {
    Run {
        id: object::new(ctx),
        profile,
        season,
        ledge,
        altitude,
        alive,
        golden_hits,
        second_chance,
    }
}

#[test_only]
public(package) fun destroy_for_testing(run: Run) {
    let Run { id, profile: _, season: _, ledge: _, altitude: _, alive: _, golden_hits: _, second_chance: _ } = run;
    id.delete();
}
