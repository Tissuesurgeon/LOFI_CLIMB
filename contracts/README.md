# lofi_jump

The Move package behind prize challenges and ranked runs in Lofi's Climb. Testnet only. Players sign every transaction and pay their own testnet gas. Testnet SUI has no value.

`sui move test` runs 318 tests:
- `tests/vectors_tests.move` (generated) replays all 240 golden vectors with `sim` and must match the TypeScript sim exactly.
- `tests/game_tests.move` covers the ranked flow.
- `tests/prize_tests.move` covers prize challenges, and that the prize paid in always equals the prize paid out.

## Modules

| Module | What it does |
| --- | --- |
| `sim` | A line-by-line port of `packages/sim`. `replay(params, seed, log, max_ticks)` returns the ticks, points, distance and counters. Its parameter block is generated from `packages/sim/src/params.ts` by `scripts/params-to-move.ts`. |
| `game` | The shared `Game` object (parameter table and weekly board), the soulbound `Run`, and `start_ranked`, `submit_run` and `challenge`. |
| `prize` | Challenges with a prize that their creator locks in: `create`, `cancel`, `start_try`, `submit_try`, `remove_false`, `relist`, `settle`. |

## How a prize challenge works

1. **`create`** locks the prize (at least 0.01 testnet SUI) in a shared `PrizeChallenge`, with a title, 1 to 5 paid places, one trail condition, 1 to 20 tries for each player, 5 minutes to 30 days open, and 10 minutes to 7 days of checking. The rules table is copied in, so later changes cannot touch it.
2. **`start_try`** is a private `entry` function. It draws a new course with `sui::random` and gives a `Try` that cannot be transferred.
3. **`submit_try`** takes the inputs, points and ticks, before the challenge ends and within 10 minutes of the start. Runs end at 7,200 ticks (2 minutes). Each player's best stays on a 50-place board. Between equal scores, the earlier save is first.
4. **`remove_false`** replays a player's saved run. If it does not match, the score goes and the player is barred. If it does, the call fails and nothing changes. Checking then lasts at least 30 more minutes.
5. **`relist`** puts back a true score that false ones pushed off the board.
6. **`settle`** pays each place after checking ends. Unfilled places go back to the creator. Anyone can call it.

The creator cannot enter, and can `cancel` only before the first try. No admin function can touch a prize.

## How a ranked run is checked

1. **`start_ranked(game, random, clock)`** is a private `entry` function.
   - It draws two numbers with `sui::random` on every path: a week seed and a run seed.
   - The first start of a week uses the week seed to pick the week's modifier (`seed % 6`) and objective (`(seed >> 16) % 6`). It also freezes that week's parameter table.
   - The player gets a `Run`. It has `key` only, so it can't be transferred.
2. The run plays in the browser on `@lofi/sim` with the run seed and the week's table.
3. **`submit_run(game, run, log, points, ticks, objective_met, clock)`** consumes the `Run`. Before storing the entry it checks:
   - the log is readable (`sim::log_ok`) and at most 16 KiB;
   - `ticks` is within the table's cap (24,000);
   - the save came no sooner than the run takes to play (with 2 s of slack).

   The board keeps each player's best score (points, plus 500 if the objective is claimed), top 50. A `RunSubmitted` event carries the seed and the log.
4. **`challenge(game, player)`** can be called by anyone.
   - It replays the stored log with `sim`.
   - If the points, the ticks or a claimed objective don't match, it removes the entry and emits `EntryRemoved`.
   - If the entry is honest it aborts with `EEntryHonest` and changes nothing.
   - The server replays every `RunSubmitted` off-chain and challenges mismatches.

Saving doesn't replay, because a full replay costs a long run about 2 testnet SUI. Correctness rests on the challenge. Every accepted log can be replayed, and every credited run is under the tick cap, so a challenge always fits in one transaction. A false entry can always be removed.

## Objects

- **Game** (shared): parameter table, modifiers, current week, week seed, modifier, objective, the week's frozen table, ranks, and a `Table<address, Entry>` holding each ranked player's log.
- **Run** (owned, soulbound): player, week, run seed, modifier, start time.
- **AdminCap** (owned): `set_paused`, and `set_params` (takes effect from the next week).

Gas: [GAS.md](GAS.md).
