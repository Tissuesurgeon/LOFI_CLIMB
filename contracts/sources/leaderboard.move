/// Weekly top 10. One entry per player: their best single banked run.
module lofi_climb::leaderboard;

use lofi_climb::config::{Self, GameConfig};
use lofi_climb::events;
use sui::clock::Clock;
use sui::object::{Self, UID};
use sui::transfer;
use sui::tx_context::TxContext;

const MAX_ENTRIES: u64 = 10;

public struct Entry has store, copy, drop {
    player: address,
    altitude: u64,
    ledge: u8,
}

public struct Leaderboard has key {
    id: UID,
    season: u64,
    top: vector<Entry>,
}

fun init(ctx: &mut TxContext) {
    share_initial(ctx);
}

#[test_only]
public fun init_for_testing(ctx: &mut TxContext) {
    share_initial(ctx);
}

fun share_initial(ctx: &mut TxContext) {
    transfer::share_object(Leaderboard {
        id: object::new(ctx),
        season: 0,
        top: vector[],
    });
}

public(package) fun submit(lb: &mut Leaderboard, player: address, altitude: u64, ledge: u8) {
    if (altitude == 0) return;
    let top = &mut lb.top;
    let n = top.length();
    let mut i = 0;
    let mut found = false;
    while (i < n) {
        if (top[i].player == player) {
            if (altitude > top[i].altitude || (altitude == top[i].altitude && ledge > top[i].ledge)) {
                top[i].altitude = altitude;
                top[i].ledge = ledge;
            };
            found = true;
            break
        };
        i = i + 1;
    };
    if (!found) top.push_back(Entry { player, altitude, ledge });
    sort(top);
    while (top.length() > MAX_ENTRIES) { let Entry { player: _, altitude: _, ledge: _ } = top.pop_back(); };
}

public fun roll_season(cfg: &mut GameConfig, lb: &mut Leaderboard, clock: &Clock) {
    let now = clock.timestamp_ms();
    if (config::season_start_ms(cfg) != 0) {
        config::require_season_over(now >= config::season_start_ms(cfg) + config::week_ms());
    };
    let (players, altitudes, ledges) = snapshot(lb);
    let season = config::advance_season(cfg, now);
    events::season_rolled(season, players, altitudes, ledges, config::odds_hash(cfg));
    lb.top = vector[];
    lb.season = season;
}

public(package) fun len(lb: &Leaderboard): u64 { lb.top.length() }
public(package) fun player_at(lb: &Leaderboard, i: u64): address { lb.top[i].player }
public(package) fun altitude_at(lb: &Leaderboard, i: u64): u64 { lb.top[i].altitude }
public(package) fun season(lb: &Leaderboard): u64 { lb.season }

fun snapshot(lb: &Leaderboard): (vector<address>, vector<u64>, vector<u8>) {
    let mut players = vector[];
    let mut altitudes = vector[];
    let mut ledges = vector[];
    let n = lb.top.length();
    let mut i = 0;
    while (i < n) {
        players.push_back(lb.top[i].player);
        altitudes.push_back(lb.top[i].altitude);
        ledges.push_back(lb.top[i].ledge);
        i = i + 1;
    };
    (players, altitudes, ledges)
}

fun sort(top: &mut vector<Entry>) {
    let n = top.length();
    let mut i = 1;
    while (i < n) {
        let mut j = i;
        while (j > 0) {
            let worse = top[j - 1].altitude < top[j].altitude
                || (top[j - 1].altitude == top[j].altitude && top[j - 1].ledge < top[j].ledge);
            if (!worse) break;
            top.swap(j - 1, j);
            j = j - 1;
        };
        i = i + 1;
    }
}
