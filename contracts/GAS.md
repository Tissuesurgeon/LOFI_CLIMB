# Gas

Players pay their own testnet gas. Testnet SUI has no value. There is no sponsorship.

## What is measured today

`sui move test --statistics` (Sui CLI 1.73) prints a "Gas Used" column that is the
test-scenario budget remainder, about `49_999_995_000_000` for every test. It does
not isolate `climb`'s safe, golden and avalanche branches, so it is not a cost.

Branch parity for this phase is by construction, in `run::apply_step`: both random
draws happen before any branch. Every path then adds a 0-or-1 step, a 0-or-`added`
altitude delta and a 0-or-1 golden hit, writes the same five fields, and emits one
`Climbed` event. No path creates or deletes an object. The numbers below replace
that argument once the package is on testnet.

## How to measure on testnet

CLI 1.73 does not require `--gas-budget`. `--dry-run` executes nothing and prints
the gas summary. After `scripts/deploy-testnet.sh`:

```bash
sui client call --dry-run \
  --package "$PACKAGE_ID" --module run --function climb \
  --args "$GAME_CONFIG_ID" "$RUN_ID" "0x8"
```

Repeat for `profile::create_profile`, `run::start_run`, `run::cash_out`, and a
programmable transaction that is `cash_out` plus `claim_mission` and
`claim_badge_upgrade`. For the three `climb` branches, use a run sitting on a ledge
whose risk makes the next draw cheap to aim (or read three real climbs: one save
that is not golden, one golden, one avalanche) and compare `computationCost`.

## Costs

Not measured yet. Fill this table from dry runs after publish. Do not invent the
cells. `GAS_PER_STEP_MIST` in `@lofi/sdk` stays at the dry-run `climb` computation
cost, and the onboarding copy uses the typical-run total.

| Call | computationCost (MIST) | notes |
| --- | --- | --- |
| `create_profile` | — | |
| `start_run` | — | |
| `climb` safe | — | must sit with the other two branches |
| `climb` golden | — | |
| `climb` avalanche | — | |
| `cash_out` | — | |
| `cash_out` + claims | — | |

A typical run is one `start_run`, about eight `climb`s and one `cash_out`.
Cost in testnet SUI is `total_mist / 1_000_000_000`. Say "testnet SUI", and that it
has no value.
