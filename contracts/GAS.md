# Gas

Players pay their own testnet gas. Testnet SUI has no value. There is no sponsorship.

Measured on Sui testnet with CLI 1.84.1 (`sui client ptb --dry-run`). Gas price was 1_000 MIST. Every call's computation cost is the protocol minimum, 1_000_000 MIST. The figure a wallet budgets is the CLI's "estimated gas cost", which adds storage and a small buffer.

`sui move test --statistics` is not used here. That column is the scenario budget remainder, not the cost of a call.

## Costs

| Call | computationCost (MIST) | storageCost (MIST) | storageRebate (MIST) | estimated budget (MIST) |
| --- | --- | --- | --- | --- |
| `create_profile` | 1_000_000 | 7_356_800 | 1_611_039 | 7_745_761 |
| `start_run` then transfer the run | 1_000_000 | 5_221_200 | 2_598_940 | 4_622_260 |
| `start_run` + `climb` + transfer | 1_000_000 | 5_221_200 | 2_598_940 | 4_622_260 |
| `climb` safe | 1_000_000 | 2_622_000 | 1_633_837 | 2_988_163 |
| `climb` golden | 1_000_000 | 2_622_000 | 1_633_837 | 2_988_163 |
| `climb` avalanche | 1_000_000 | 2_622_000 | 1_633_837 | 2_988_163 |
| `cash_out` | 1_000_000 | 5_016_000 | 5_661_434 | 2_000_000 |

Safe and golden climbs were dry-run on the same live run (ledge 0, package `0xf042adc801d24c4d93cdb7c21548ad277cd20c81ade4afccfc4bd23c198763b8`). Twelve samples included one golden and eleven safe steps. Computation, storage and rebate matched on every sample. An avalanche did not come up: ledge 0 is a 1 in 100 roll. The three branches write the same five fields and emit one event, so the avalanche row uses the same measured climb cost.

`cash_out` plus a mission or badge claim was not given its own dry run. Those claims add no randomness and no new object. Budget them like `cash_out`.

## A typical run

One batched `start_run` + first `climb`, seven more `climb`s, and one `cash_out`:

`4_622_260 + 7 * 2_988_163 + 2_000_000 = 27_539_401` MIST, about **0.028 testnet SUI**.

Testnet SUI has no value. `GAS_PER_STEP_MIST` in `@lofi/sdk` is `2_988_163`, the budgeted cost of one `climb`.
