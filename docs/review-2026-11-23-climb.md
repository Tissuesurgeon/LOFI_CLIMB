# Review 3 — 2026-11-23

Scope: the climb scene and the wallet connect path (`3ab591b`). Device results in `docs/wallet-spike.md` are still blank. The default stays route A, the player's own Slush account, until a filled row says otherwise.

## Findings

### Low — the scene does not yet play a full climb

`apps/game/src/game/ClimbScene.ts`

The scene draws the 15 ledges and shakes from ledge 8 when motion is allowed. The climb button, the cash-out action, and the animation driven by a `Climbed` event are still the helpers around it (`tension.ts`, `mockClimb.ts`, `chain/tx.ts`). A mock roll never replaces a chain event. No change to the randomness rule: `sendClimb` signs one transaction and reads events from the execution.

### Low — the wallet spike has not been run

`docs/wallet-spike.md`

No phone or desktop result is recorded. Do not treat route A as proven on Telegram iOS or Android.

## Checked, no finding

- `tensionLevel` is 0 below ledge 8, 1 from 8, and 2 from 11. Haptics follow that, with golden, avalanche, and near-miss taking their own kinds.
- `src/game` does not import `platform/telegram`. The ESLint rule rejects that import.
- Link signs the server's message. A different connected account is `paused`. A rejected signature does not execute. Insufficient gas is a separate outcome. The game bundle has no keypair constructor.
- Batches stay inside the SDK guard from Review 2.

## Fix list

1. Fill `docs/wallet-spike.md` on the devices you have.
2. Drive the scene from `sendClimb` so a rejection returns to the same ledge and a `Climbed` event is the only thing that moves Lofi.
