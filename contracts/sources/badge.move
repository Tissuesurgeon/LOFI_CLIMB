/// Badge art URLs and the altitude thresholds for each tier.
module lofi_climb::badge;

use std::string::{Self, String};
use lofi_climb::config::{Self, AdminCap};
use sui::object::{Self, UID};
use sui::transfer;
use sui::tx_context::TxContext;

const TIER_CLIMBER: u64 = 200;
const TIER_SUMMIT: u64 = 500;

public struct BadgeArt has key {
    id: UID,
    urls: vector<String>,
}

fun init(ctx: &mut TxContext) {
    share_initial(ctx);
}

#[test_only]
public fun init_for_testing(ctx: &mut TxContext) {
    share_initial(ctx);
}

fun share_initial(ctx: &mut TxContext) {
    let art = BadgeArt {
        id: object::new(ctx),
        urls: vector[
            string::utf8(b"https://example.invalid/badges/0.png"),
            string::utf8(b"https://example.invalid/badges/1.png"),
            string::utf8(b"https://example.invalid/badges/2.png"),
        ],
    };
    transfer::share_object(art);
}

public fun tier_url(art: &BadgeArt, tier: u8): String {
    art.urls[tier as u64]
}

public fun tier_for(best_altitude: u64): u8 {
    if (best_altitude >= TIER_SUMMIT) 2
    else if (best_altitude >= TIER_CLIMBER) 1
    else 0
}

public fun set_badge_art(_: &AdminCap, art: &mut BadgeArt, urls: vector<String>) {
    config::require_odds(urls.length() == 3);
    art.urls = urls;
}
