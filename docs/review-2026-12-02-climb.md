# Review — climb — 2026-12-02

Scope: the climb scene now takes its next ledge from a Climbed event. A rejected approval stays on the current ledge. No blocker or major findings.

## Minor

- The Phaser scene still draws placeholder rectangles. The event decides the ledge. The sprite swap waits on the art pass.
- `docs/wallet-spike.md` is still an empty checklist. The in-page wallet stays the default until a row says the popup failed.
- Timing from approval to animation is not measured on testnet in this pass.

## Checked

- `ledgeAfter` returns the event ledge, and a rejection returns the current ledge.
- Tension and vibration still follow ledge 8 and ledge 11, with their own kinds for a golden ledge, an avalanche, and a near miss.
- Game code does not import `device/browser`.
