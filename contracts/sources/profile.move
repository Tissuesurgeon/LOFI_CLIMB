/// The soulbound badge. One per address, recorded in the shared registry.
module lofi_climb::profile;

use std::internal;
use std::string::{Self, String};
use lofi_climb::badge::{Self, BadgeArt};
use lofi_climb::config::{Self, GameConfig};
use lofi_climb::events;
use lofi_climb::missions::{Self, Mission};
use sui::clock::Clock;
use sui::display_registry::{Self, DisplayRegistry};
use sui::object::{Self, ID, UID};
use sui::package;
use sui::table::{Self, Table};
use sui::transfer;
use sui::tx_context::TxContext;

public struct PROFILE has drop {}

public struct Streak has store, copy, drop {
    count: u16,
    last_day: u64,
    freezes: u8,
}

public struct Profile has key {
    id: UID,
    owner: address,
    best_altitude: u64,
    best_ledge: u8,
    tier: u8,
    image_url: String,
    season: u64,
    season_altitude: u64,
    day: u64,
    runs_today: u8,
    bonus_runs: u8,
    streak: Streak,
    missions: vector<Mission>,
}

public struct Registry has key {
    id: UID,
    profiles: Table<address, ID>,
}

fun init(otw: PROFILE, ctx: &mut TxContext) {
    share_initial(otw, ctx);
}

#[test_only]
public fun init_for_testing(ctx: &mut TxContext) {
    share_initial(sui::test_utils::create_one_time_witness<PROFILE>(), ctx);
}

#[allow(lint(share_owned, self_transfer))]
fun share_initial(otw: PROFILE, ctx: &mut TxContext) {
    let publisher = package::claim(otw, ctx);
    transfer::public_transfer(publisher, ctx.sender());
    transfer::share_object(Registry { id: object::new(ctx), profiles: table::new(ctx) });
}

/// Display V2. `init` cannot take the shared registry, so this runs once after publish.
/// The registry lives at `0xd`. A second call aborts because one display exists per type.
public fun create_badge_display(registry: &mut DisplayRegistry, ctx: &mut TxContext) {
    let (mut display, cap) = display_registry::new<Profile>(registry, internal::permit<Profile>(), ctx);
    display_registry::set(&mut display, &cap, string::utf8(b"name"), string::utf8(b"Lofi's Climb badge"));
    display_registry::set(
        &mut display,
        &cap,
        string::utf8(b"image_url"),
        string::utf8(b"{image_url}"),
    );
    display_registry::set(
        &mut display,
        &cap,
        string::utf8(b"description"),
        string::utf8(b"Best altitude {best_altitude} m"),
    );
    display_registry::set(&mut display, &cap, string::utf8(b"tier"), string::utf8(b"{tier}"));
    display_registry::share(display);
    transfer::public_transfer(cap, ctx.sender());
}

public fun create_profile(registry: &mut Registry, art: &BadgeArt, clock: &Clock, ctx: &mut TxContext) {
    let sender = ctx.sender();
    config::require_profile_new(!table::contains(&registry.profiles, sender));
    let mut profile = Profile {
        id: object::new(ctx),
        owner: sender,
        best_altitude: 0,
        best_ledge: 0,
        tier: 0,
        image_url: badge::tier_url(art, 0),
        season: 0,
        season_altitude: 0,
        day: 0,
        runs_today: 0,
        bonus_runs: 0,
        streak: Streak { count: 0, last_day: 0, freezes: 0 },
        missions: vector[],
    };
    roll_day(&mut profile, clock.timestamp_ms() / config::day_ms());
    table::add(&mut registry.profiles, sender, object::id(&profile));
    events::profile_created(object::id(&profile), sender);
    transfer::transfer(profile, sender);
}

public(package) fun tier(p: &Profile): u8 { p.tier }
public(package) fun owner(p: &Profile): address { p.owner }
public(package) fun best_altitude(p: &Profile): u64 { p.best_altitude }
public(package) fun best_ledge(p: &Profile): u8 { p.best_ledge }
public(package) fun image_url(p: &Profile): &String { &p.image_url }
public(package) fun season(p: &Profile): u64 { p.season }
public(package) fun season_altitude(p: &Profile): u64 { p.season_altitude }
public(package) fun day(p: &Profile): u64 { p.day }
public(package) fun runs_today(p: &Profile): u8 { p.runs_today }
public(package) fun bonus_runs(p: &Profile): u8 { p.bonus_runs }
public(package) fun streak_count(p: &Profile): u16 { p.streak.count }
public(package) fun streak_freezes(p: &Profile): u8 { p.streak.freezes }
public(package) fun streak_last_day(p: &Profile): u64 { p.streak.last_day }
public(package) fun missions(p: &Profile): &vector<Mission> { &p.missions }
public(package) fun missions_mut(p: &mut Profile): &mut vector<Mission> { &mut p.missions }
public(package) fun mission_mut(p: &mut Profile, idx: u64): &mut Mission { &mut p.missions[idx] }

public(package) fun increment_runs(p: &mut Profile) {
    p.runs_today = p.runs_today + 1;
}

public(package) fun add_bonus_run(p: &mut Profile, max_bonus: u8) {
    if (p.bonus_runs < max_bonus) p.bonus_runs = p.bonus_runs + 1;
}

public(package) fun set_best(p: &mut Profile, altitude: u64, ledge: u8) {
    p.best_altitude = altitude;
    p.best_ledge = ledge;
}

/// Drops season altitude when the profile is behind the live season.
public(package) fun sync_season(p: &mut Profile, season: u64) {
    if (p.season != season) {
        p.season = season;
        p.season_altitude = 0;
    }
}

public(package) fun add_season_altitude(p: &mut Profile, banked: u64) {
    p.season_altitude = p.season_altitude + banked;
}

public(package) fun set_tier(p: &mut Profile, tier: u8, image_url: String) {
    p.tier = tier;
    p.image_url = image_url;
}

public fun claim_badge_upgrade(art: &BadgeArt, p: &mut Profile) {
    let next = badge::tier_for(p.best_altitude);
    config::require_upgrade(next > p.tier);
    let url = badge::tier_url(art, next);
    p.tier = next;
    p.image_url = url;
    events::badge_upgraded(object::id(p), next);
}

/// First run of a new UTC day. See the spec for the freeze rules.
public(package) fun roll_day(p: &mut Profile, today: u64) {
    let s = &mut p.streak;
    if (s.last_day + 1 == today) {
        s.count = s.count + 1;
    } else if (s.last_day + 2 == today && s.freezes > 0) {
        s.freezes = s.freezes - 1;
        s.count = s.count + 1;
    } else {
        s.count = 1;
    };
    if (s.count % 7 == 0 && s.freezes < 2) {
        s.freezes = s.freezes + 1;
    };
    s.last_day = today;
    let count = s.count;
    let freezes = s.freezes;
    p.day = today;
    p.runs_today = 0;
    p.bonus_runs = if (count >= 3) 1 else 0;
    p.missions = missions::for_day(today);
    events::streak_updated(object::id(p), count, freezes);
}

#[test_only]
public(package) fun set_bonus_for_testing(p: &mut Profile, bonus: u8) {
    p.bonus_runs = bonus;
}
