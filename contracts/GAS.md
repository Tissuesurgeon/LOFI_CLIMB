# Gas

Measured on a local network with Sui CLI 1.84.1 (`sui start`, then `sui client call --dry-run` or real calls), gas price 1,000 MIST. Testnet uses the same protocol rules. Re-check the figures on testnet after publishing.

## Replay (`sim::replay`)

| Run | Ticks | Computation units | Per tick |
| --- | --- | --- | --- |
| Golden v134, Low Gravity, 6,264 points | 16,557 | 2,784,000 | 168 |
| Golden v019, Owl Migration, 6,081 points | 16,523 | 2,790,000 | 169 |
| Golden v239, Night Shift, 6,059 points | 16,465 | 2,807,000 | 170 |

Measured again on 24 December 2026 after the golden ice star was added. The three runs in the table were recorded before the jump was lowered on 25 December 2026, so the vectors with those numbers are different now. The older rules cost 170 to 173 units a tick on the same network.

A transaction may use at most 5,000,000 computation units. The run cap of 24,000 ticks (6 min 40 s) is about 4.1M units, so `challenge` can always replay a credited run.

A full replay on every save would cost a long run about 2.3 testnet SUI. That is why saving is optimistic and `challenge` does the replay.

## Ranked flow

| Call | Computation units | Storage paid | Storage refunded |
| --- | --- | --- | --- |
| `start_ranked` | 1,000 (the minimum) | about 13.7M MIST | about 8.5–12.2M MIST |
| `submit_run`, 300-byte log | 1,000 | about 17.2M MIST | about 13.7–18.9M MIST |
| `challenge`, short run, entry removed | 1,000 | about 11.9M MIST | about 17.2M MIST |

A ranked run (start plus save) costs about 0.01 testnet SUI net. A long challenge costs its replay, at about 170 units a tick.

## Paid rounds

Measured on a local network with `scripts/contest-e2e.ts`. Net is computation plus storage paid, less storage refunded. The entry fee is not included.

| Call | Net testnet SUI |
| --- | --- |
| `join` with the first `start_run` | 0.0006 |
| `submit_run`, 4 s to 10 s runs | 0.0016 |
| Everything the checker sent for a 10-player round and a 1-player round, with one short false score removed | 0.05 |

A player's first save also needs about 0.012 of storage up front. Replaying a false 2 minute run costs up to 1.2 (170 units a tick, as above).
## Publishing

On 23 December 2026 testnet (protocol 147) charged 1.05 in computation and 0.19 in storage to publish this package. A package with only `sim` still cost 1.01 in computation, so about 1 of it is a flat fee. A local network on protocol 142 charged 0.002.

## Why entries live in a Table

Storage is charged on every object a transaction writes. If the 50 board entries and their logs (about 500 bytes each) sat inside `Game`, every start and save would rewrite about 25 KB and need about 0.2 testnet SUI of storage budget up front. `Game` keeps only the ranked list (player and score). Each player's entry and log is a dynamic field in `entries`, so a save writes one of them.
