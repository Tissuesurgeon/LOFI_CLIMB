# Lofi's Climb

A free, no-wagering push-your-luck game. Lofi the Yeti climbs 15 icy ledges, and each step is rolled with Sui on-chain randomness. It ships as a Telegram Mini App and also runs as a plain web app. Testnet only. Players connect their own wallet and pay their own testnet gas.

This repository is the build in progress. The design spec, the numbered build prompts and the Telegram setup guide live in [`docs/kit/`](docs/kit/).

## Layout

```
contracts/        Sui Move package lofi_climb (filled in later prompts)
packages/sdk/     @lofi/sdk
apps/game/        Vite + React + Phaser 3
apps/server/      Cloudflare Workers + Hono + D1
scripts/          deploy, seed and wording checks
```

## Local checks

```bash
pnpm install
pnpm -r build
pnpm -r test
pnpm lint:wording
```

Requires Node 22 (see `.nvmrc`) and pnpm 11.
