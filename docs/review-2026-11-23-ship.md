# Review 4 — 2026-11-23

Scope: prompts 21 through 25, from the placeholder assets (`1e2eed5`) through the judge docs (`383016b`). No Critical or High findings. Nothing in this pass changes the odds, the randomness rule, or the network.

## Findings

### Low — the climb scene still does not follow a chain event

`apps/game/src/game/ClimbScene.ts`

Review 3 still stands. The scene draws the ledges. A `Climbed` event is not what moves Lofi. `sendClimb` remains the path that signs one transaction and reads the events.

### Low — device, bot and deploy checks were not run

`docs/wallet-spike.md`, `docs/manual-telegram-test.md`, `scripts/testnet-e2e.ts`, `scripts/seed-demo.ts`, `scripts/deploy-all.sh`

The spike and the Telegram checklist are empty tables. The end-to-end script, the demo seed and the deploy script exit before any network call when their secrets or a wrangler login are missing. Playwright reports two skipped tests. Do not treat the bot link or a Pages URL as live.

### Low — placeholder badges are 1×1

`apps/game/public/badges/`

The three badge files and the logo are tiny stand-ins. `apps/game/ASSETS.md` says to swap them before a public season. The SVG frames are original flat shapes.

### Low — Slush zkLogin linking is untested

The Worker still checks an Ed25519 signature offline and uses the testnet client only when that check does not apply. No Slush social-login account has signed a link message in this build.

### Low — the game script is close to 2 MB

`pnpm --filter game build` emits one script of about 1.88 MB (about 1.89 MB for the whole `dist`). Phaser and the wallet kit are imported up front. The production folder is under 2 MB. It will grow when the real pictures replace the placeholders.

## Checked, no finding

- Wording lint passes. Gameplay copy and the wallet and proof copy stay on their own lists.
- Game tests (14), SDK tests (8) and Worker tests (12) pass. `DEMO_MODE=true` only logs a digest on a reported run.
- `deployments/demo-keys.local.json` is gitignored. The seed script does not create keys.
- The Pages header allows the testnet fullnode and `https://my.slush.app`, and framing from `https://web.telegram.org`.
- Buttons are at least 44 px. `prefers-reduced-motion` turns off animation. The result actions have names.

## Fix list

1. Fill the device spike and the Telegram checklist on real clients.
2. Drive the scene from the climb event.
3. Log in to wrangler, set the Worker secrets, and run `scripts/deploy-all.sh` before calling the bot link live.
