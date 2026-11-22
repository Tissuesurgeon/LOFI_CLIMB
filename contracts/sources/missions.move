/// The day's three missions. Kinds are shared by every player.
module lofi_climb::missions;

const CLIMB_LEDGES: u8 = 0;
const CASH_OUT_AT_LEDGE: u8 = 1;
const GOLDEN_LEDGE: u8 = 2;
const BANK_ALTITUDE: u8 = 3;
const NEAR_BEST: u8 = 4;
const KIND_COUNT: u8 = 5;

public struct Mission has store, copy, drop {
    kind: u8,
    target: u64,
    progress: u64,
    claimed: bool,
}

public fun kind(m: &Mission): u8 { m.kind }
public fun target(m: &Mission): u64 { m.target }
public fun progress(m: &Mission): u64 { m.progress }
public fun claimed(m: &Mission): bool { m.claimed }

public(package) fun set_claimed(m: &mut Mission) {
    m.claimed = true;
}

/// Three distinct kinds, rotated by `day % 5`, so everyone shares the day's set.
public(package) fun for_day(day: u64): vector<Mission> {
    let start = ((day % (KIND_COUNT as u64)) as u8);
    vector[
        make((start) % KIND_COUNT),
        make((start + 1) % KIND_COUNT),
        make((start + 2) % KIND_COUNT),
    ]
}

fun make(kind: u8): Mission {
    let target = if (kind == CLIMB_LEDGES) 30
        else if (kind == BANK_ALTITUDE) 300
        else 1;
    Mission { kind, target, progress: 0, claimed: false }
}

public(package) fun record(
    missions: &mut vector<Mission>,
    ledges_climbed: u64,
    cash_ledge: u8,
    banked: u64,
    golden_hits: u8,
    near_best: bool,
) {
    let n = missions.length();
    let mut i = 0;
    while (i < n) {
        let m = &mut missions[i];
        if (!m.claimed) {
            if (m.kind == CLIMB_LEDGES) {
                m.progress = m.progress + ledges_climbed;
            } else if (m.kind == CASH_OUT_AT_LEDGE) {
                if (banked > 0 && cash_ledge >= 6) m.progress = m.progress + 1;
            } else if (m.kind == GOLDEN_LEDGE) {
                m.progress = m.progress + (golden_hits as u64);
            } else if (m.kind == BANK_ALTITUDE) {
                m.progress = m.progress + banked;
            } else if (m.kind == NEAR_BEST) {
                if (near_best && banked > 0) m.progress = m.progress + 1;
            };
        };
        i = i + 1;
    };
}
