/// Events use only plain fields so this module depends on nothing in the package.
module lofi_climb::events;

use sui::event;
use sui::object::ID;

public struct ProfileCreated has copy, drop {
    profile: ID,
    owner: address,
}

public struct RunStarted has copy, drop {
    profile: ID,
    runs_left: u64,
}

public struct Climbed has copy, drop {
    run: ID,
    ledge: u8,
    altitude: u64,
    /// True when the run died on this step. A save is `saved` and not this.
    avalanche: bool,
    saved: bool,
    golden: bool,
}

public struct RunEnded has copy, drop {
    profile: ID,
    ledge: u8,
    banked: u64,
    avalanche: bool,
    near_best: bool,
}

public struct BadgeUpgraded has copy, drop {
    profile: ID,
    tier: u8,
}

public struct StreakUpdated has copy, drop {
    profile: ID,
    count: u16,
    freezes: u8,
}

public struct MissionClaimed has copy, drop {
    profile: ID,
    kind: u8,
}

public struct Paused has copy, drop {
    paused: bool,
}

public struct OddsQueued has copy, drop {
    risk_bps: vector<u64>,
    points: vector<u64>,
}

public struct SeasonRolled has copy, drop {
    season: u64,
    top_players: vector<address>,
    top_altitudes: vector<u64>,
    top_ledges: vector<u8>,
    odds_hash: vector<u8>,
}

public(package) fun profile_created(profile: ID, owner: address) {
    event::emit(ProfileCreated { profile, owner });
}

public(package) fun run_started(profile: ID, runs_left: u64) {
    event::emit(RunStarted { profile, runs_left });
}

public(package) fun climbed(
    run: ID,
    ledge: u8,
    altitude: u64,
    avalanche: bool,
    saved: bool,
    golden: bool,
) {
    event::emit(Climbed { run, ledge, altitude, avalanche, saved, golden });
}

public(package) fun run_ended(profile: ID, ledge: u8, banked: u64, avalanche: bool, near_best: bool) {
    event::emit(RunEnded { profile, ledge, banked, avalanche, near_best });
}

public(package) fun badge_upgraded(profile: ID, tier: u8) {
    event::emit(BadgeUpgraded { profile, tier });
}

public(package) fun streak_updated(profile: ID, count: u16, freezes: u8) {
    event::emit(StreakUpdated { profile, count, freezes });
}

public(package) fun mission_claimed(profile: ID, kind: u8) {
    event::emit(MissionClaimed { profile, kind });
}

public(package) fun paused(paused: bool) {
    event::emit(Paused { paused });
}

public(package) fun odds_queued(risk_bps: vector<u64>, points: vector<u64>) {
    event::emit(OddsQueued { risk_bps, points });
}

public(package) fun season_rolled(
    season: u64,
    top_players: vector<address>,
    top_altitudes: vector<u64>,
    top_ledges: vector<u8>,
    odds_hash: vector<u8>,
) {
    event::emit(SeasonRolled { season, top_players, top_altitudes, top_ledges, odds_hash });
}

public(package) fun run_ended_near_best(e: &RunEnded): bool { e.near_best }
public(package) fun run_ended_banked(e: &RunEnded): u64 { e.banked }
public(package) fun run_ended_avalanche(e: &RunEnded): bool { e.avalanche }
public(package) fun climbed_golden(e: &Climbed): bool { e.golden }
public(package) fun climbed_avalanche(e: &Climbed): bool { e.avalanche }
public(package) fun climbed_saved(e: &Climbed): bool { e.saved }
public(package) fun climbed_ledge(e: &Climbed): u8 { e.ledge }
public(package) fun season_rolled_season(e: &SeasonRolled): u64 { e.season }
