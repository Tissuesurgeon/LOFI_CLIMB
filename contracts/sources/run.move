/// Runs, the daily limit, and mission claims. Climb and cash-out land in later sections.
module lofi_climb::run;

use lofi_climb::config::{Self, GameConfig};
use lofi_climb::events;
use lofi_climb::missions;
use lofi_climb::profile::{Self, Profile};
use sui::clock::Clock;
use sui::object::{Self, ID, UID};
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

public(package) fun profile_id(run: &Run): ID { run.profile }
public(package) fun season(run: &Run): u64 { run.season }
public(package) fun ledge(run: &Run): u8 { run.ledge }
public(package) fun altitude(run: &Run): u64 { run.altitude }
public(package) fun alive(run: &Run): bool { run.alive }
public(package) fun golden_hits(run: &Run): u8 { run.golden_hits }
public(package) fun second_chance(run: &Run): bool { run.second_chance }
