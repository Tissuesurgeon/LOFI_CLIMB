# Gas

Measured on a local network with Sui CLI 1.84.1 (`sui start`, then `sui client call --dry-run` or real calls), gas price 1,000 MIST. Testnet uses the same protocol rules. Re-check the figures on testnet after publishing.

## Replay (`sim::replay`)

| Run | Ticks | Computation units | Per tick |
| --- | --- | --- | --- |
| Golden v019, Owl Migration, 6,074 points | 16,966 | 2,897,000 | 171 |
| Golden v239, Night Shift, 6,026 points | 16,864 | 2,916,000 | 173 |
| Golden v119, Night Shift, 6,047 points | 16,594 | 2,835,000 | 171 |

A transaction may use at most 5,000,000 computation units. The run cap of 24,000 ticks (6 min 40 s) is about 4.15M units, so `challenge` can always replay a credited run.

A full replay on every save would cost a long run about 2.3 testnet SUI. That is why saving is optimistic and `challenge` does the replay.

## Ranked flow

| Call | Computation units | Storage paid | Storage refunded |
| --- | --- | --- | --- |
| `start_ranked` | 1,000 (the minimum) | about 13.7M MIST | about 8.5–12.2M MIST |
| `submit_run`, 300-byte log | 1,000 | about 17.2M MIST | about 13.7–18.9M MIST |
| `challenge`, short run, entry removed | 1,000 | about 11.9M MIST | about 17.2M MIST |

A ranked run (start plus save) costs about 0.01 testnet SUI net. A long challenge costs its replay, at about 172 units a tick.

## Why entries live in a Table

Storage is charged on every object a transaction writes. If the 50 board entries and their logs (about 500 bytes each) sat inside `Game`, every start and save would rewrite about 25 KB and need about 0.2 testnet SUI of storage budget up front. `Game` keeps only the ranked list (player and score). Each player's entry and log is a dynamic field in `entries`, so a save writes one of them.
