/// Shared game configuration, the admin capability, and the error codes.
module lofi_climb::config;

use std::option::{Self, Option};
use sui::bcs;
use lofi_climb::events;
use sui::hash;
use sui::object::{Self, UID};
use sui::transfer;
use sui::tx_context::TxContext;

#[error]
const EPaused: vector<u8> = b"The game is paused";
#[error]
const EDailyLimit: vector<u8> = b"No runs left today";
#[error]
const ERunOver: vector<u8> = b"This run is already over";
#[error]
const EWrongProfile: vector<u8> = b"This run belongs to another badge";
#[error]
const ENoUpgrade: vector<u8> = b"No badge upgrade is ready";
#[error]
const ENotDone: vector<u8> = b"That mission is not done";
#[error]
const EAlreadyClaimed: vector<u8> = b"That mission is already claimed";
#[error]
const ESeasonNotOver: vector<u8> = b"The season is still running";
#[error]
const EBadOdds: vector<u8> = b"Those odds are not valid";
#[error]
const EProfileExists: vector<u8> = b"This address already has a badge";

const DAY_MS: u64 = 86_400_000;
const WEEK_MS: u64 = 604_800_000;
const MAX_LEDGE: u8 = 15;
const LEDGE_COUNT: u64 = 15;

public struct GameConfig has key {
    id: UID,
    risk_bps: vector<u64>,
    points: vector<u64>,
    gold_one_in: u64,
    base_runs: u8,
    max_bonus_runs: u8,
    season: u64,
    season_start_ms: u64,
    paused: bool,
    queued_risk_bps: Option<vector<u64>>,
    queued_points: Option<vector<u64>>,
}

public struct AdminCap has key, store {
    id: UID,
}

public fun require_unpaused(is_unpaused: bool) { assert!(is_unpaused, EPaused); }
public fun require_runs_left(ok: bool) { assert!(ok, EDailyLimit); }
public fun require_run_open(ok: bool) { assert!(ok, ERunOver); }
public fun require_right_profile(ok: bool) { assert!(ok, EWrongProfile); }
public fun require_upgrade(ok: bool) { assert!(ok, ENoUpgrade); }
public fun require_mission_done(ok: bool) { assert!(ok, ENotDone); }
public fun require_unclaimed(ok: bool) { assert!(ok, EAlreadyClaimed); }
public fun require_season_over(ok: bool) { assert!(ok, ESeasonNotOver); }
public fun require_odds(ok: bool) { assert!(ok, EBadOdds); }
public fun require_profile_new(ok: bool) { assert!(ok, EProfileExists); }

fun init(ctx: &mut TxContext) {
    share_initial(ctx);
}

#[test_only]
public fun init_for_testing(ctx: &mut TxContext) {
    share_initial(ctx);
}

#[allow(lint(self_transfer))]
fun share_initial(ctx: &mut TxContext) {
    let cfg = GameConfig {
        id: object::new(ctx),
        risk_bps: vector[100, 200, 300, 400, 500, 700, 900, 1200, 1500, 1900, 2500, 3300, 4500, 6000, 7500],
        points: vector[10, 12, 14, 16, 20, 24, 30, 36, 44, 54, 66, 80, 100, 125, 200],
        gold_one_in: 20,
        base_runs: 3,
        max_bonus_runs: 3,
        season: 0,
        season_start_ms: 0,
        paused: false,
        queued_risk_bps: option::none(),
        queued_points: option::none(),
    };
    transfer::share_object(cfg);
    transfer::transfer(AdminCap { id: object::new(ctx) }, ctx.sender());
}

public fun day_ms(): u64 { DAY_MS }
public fun week_ms(): u64 { WEEK_MS }
public fun max_ledge(): u8 { MAX_LEDGE }

public(package) fun risk_bps(cfg: &GameConfig): &vector<u64> { &cfg.risk_bps }
public(package) fun points(cfg: &GameConfig): &vector<u64> { &cfg.points }
public(package) fun gold_one_in(cfg: &GameConfig): u64 { cfg.gold_one_in }
public(package) fun base_runs(cfg: &GameConfig): u8 { cfg.base_runs }
public(package) fun max_bonus_runs(cfg: &GameConfig): u8 { cfg.max_bonus_runs }
public(package) fun season(cfg: &GameConfig): u64 { cfg.season }
public(package) fun season_start_ms(cfg: &GameConfig): u64 { cfg.season_start_ms }
public(package) fun paused(cfg: &GameConfig): bool { cfg.paused }
public(package) fun queued_risk_bps(cfg: &GameConfig): &Option<vector<u64>> { &cfg.queued_risk_bps }
public(package) fun queued_points(cfg: &GameConfig): &Option<vector<u64>> { &cfg.queued_points }

public(package) fun risk_at(cfg: &GameConfig, ledge: u64): u64 { cfg.risk_bps[ledge] }
public(package) fun points_at(cfg: &GameConfig, ledge: u64): u64 { cfg.points[ledge] }

public fun pause(_: &AdminCap, cfg: &mut GameConfig, paused: bool) {
    cfg.paused = paused;
    events::paused(paused);
}

/// Stores odds that `roll_season` applies. Nothing here changes the live table.
public fun queue_odds(_: &AdminCap, cfg: &mut GameConfig, risk_bps: vector<u64>, points: vector<u64>) {
    require_odds(risk_bps.length() == LEDGE_COUNT && points.length() == LEDGE_COUNT);
    let mut i = 0;
    let mut prev = 0;
    while (i < LEDGE_COUNT) {
        let risk = risk_bps[i];
        require_odds(risk <= 10_000 && risk >= prev);
        prev = risk;
        i = i + 1;
    };
    cfg.queued_risk_bps = option::some(risk_bps);
    cfg.queued_points = option::some(points);
    events::odds_queued(
        *option::borrow(&cfg.queued_risk_bps),
        *option::borrow(&cfg.queued_points),
    );
}

/// Called only from `roll_season`. Returns the season number now in effect.
public(package) fun advance_season(cfg: &mut GameConfig, now: u64): u64 {
    if (option::is_some(&cfg.queued_risk_bps)) {
        cfg.risk_bps = option::extract(&mut cfg.queued_risk_bps);
        cfg.points = option::extract(&mut cfg.queued_points);
    };
    let next = if (cfg.season_start_ms == 0) 1 else cfg.season + 1;
    cfg.season = next;
    cfg.season_start_ms = now;
    next
}

public(package) fun odds_hash(cfg: &GameConfig): vector<u8> {
    let mut bytes = bcs::to_bytes(&cfg.risk_bps);
    vector::append(&mut bytes, bcs::to_bytes(&cfg.points));
    hash::blake2b256(&bytes)
}
