# lofi_jump

The Move package behind challenge mode in Lofi's Climb. Testnet only. Players sign every transaction and pay their own testnet gas. Testnet SUI has no value.

`sui move test` runs all the tests:
- `tests/vectors_tests.move` (generated) replays all 240 golden vectors with `sim` and must match the TypeScript sim exactly.
- `tests/game_tests.move` covers the ranked flow.
- `tests/contest_tests.move` covers the paid rounds, and that the fees paid in always equal the money paid out.

## Modules

| Module | What it does |
| --- | --- |
| `sim` | A line-by-line port of `packages/sim`. `replay(params, seed, log, max_ticks)` returns the ticks, points, distance and counters. Its parameter block is generated from `packages/sim/src/params.ts` by `scripts/params-to-move.ts`. |
| `game` | The shared `Game` object with the parameter table and the pause switch, which `contest` uses. Also a free weekly board (`start_ranked`, `submit_run`, `challenge`), which the game no longer shows. |
| `contest` | The daily and weekly paid rounds: `open_round`, `join`, `start_run`, `submit_run`, `remove_false`, `relist`, `settle`, `refund`. |

## How a round works

1. **`open_round`** opens the current day's or week's round, once. Anyone can call it. The times and the trail come from the calendar. The fee, the treasury address and the rules table are copied in, so later changes cannot touch them.
2. **`join`** takes exactly the entry fee, once per player, until 15 minutes before the end. It buys 10 runs in a daily round and 30 in a weekly one.
3. **`start_run`** is a private `entry` function. It draws a new course with `sui::random` and gives an `Attempt` that cannot be transferred.
4. **`submit_run`** takes the inputs, points and ticks, before the round ends and within 10 minutes of the start. Runs end at 7,200 ticks (2 minutes). Each player's best stays on a 50-place board. Between equal scores, the earlier save is first.
5. **`remove_false`** replays a player's saved run. If it does not match, the score goes and the player is barred. If it does, the call fails and nothing changes. Checking then lasts at least 30 more minutes.
6. **`relist`** puts back a true score that false ones pushed off the board.
7. **`settle`** works after checking ends (30 minutes for a day, 1 hour for a week). It sends 10% to the treasury and the rest to the best half of the players, up to five. With one player, or no scores, it opens the round for refunds instead.
8. **`refund`** sends one player's fee back to them, once.

`set_treasury` and `set_price_setter` need the `AdminCap`. `set_fee` needs the price setter's wallet and stays between 0.05 and 50 testnet SUI. All three only affect rounds opened later. No admin function can touch a round's fees.

## The free weekly board

Still in `game`, but not used by the game any more.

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
- **Arena** (shared): treasury address, price setter, next fee, and the id of every round.
- **Round** (shared): the fees, frozen rules, players, entries and board of one day or week.
- **Attempt** (owned, soulbound): one challenge run.
- **Run** (owned, soulbound): player, week, run seed, modifier, start time.
- **AdminCap** (owned): `set_paused`, and `set_params` (takes effect from the next week).

Gas: [GAS.md](GAS.md).
