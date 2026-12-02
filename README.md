# Lofi's Climb

Lofi the Yeti climbs 15 icy ledges. Each step is rolled on Sui testnet. The game is free. There is no wagering. It is a responsive browser game that can be installed on a phone's home screen.

## Try it in 2 minutes

1. Open the game link once it is deployed. Until then, run `pnpm --filter game dev`.
2. Install Slush and switch it to Testnet.
3. Get testnet SUI at https://faucet.sui.io. Testnet SUI has no value.
4. Connect and sign in. Approve each step in the wallet.
5. Cash out, then open Settings and On-chain proof. The Suiscan link is the transaction.

On a phone with no wallet in the browser, use Open in Slush.

## Package

Testnet package `0xf042adc801d24c4d93cdb7c21548ad277cd20c81ade4afccfc4bd23c198763b8`.

- https://suiscan.xyz/testnet/object/0xf042adc801d24c4d93cdb7c21548ad277cd20c81ade4afccfc4bd23c198763b8
- https://suivision.xyz/package/0xf042adc801d24c4d93cdb7c21548ad277cd20c81ade4afccfc4bd23c198763b8?network=testnet

## How to play

You have 3 runs a day, plus one when a streak reaches 3, plus one for each claimed daily mission. The extra runs stop at 3, so the day caps at 6. The day changes at 00:00 UTC.

Fifteen ledges. The avalanche chance, in parts per 10_000, is 100, 200, 300, 400, 500, 700, 900, 1200, 1500, 1900, 2500, 3300, 4500, 6000, 7500. Altitude in metres is 10, 12, 14, 16, 20, 24, 30, 36, 44, 54, 66, 80, 100, 125, 200. A successful step is golden 1 time in 20 and triples that ledge's altitude.

The badge tiers are Snow Pup, Ice Climber at a best of 200 m, and Summit Yeti at a best of 500 m.

## Architecture

```mermaid
flowchart LR
  player[Player wallet] --> game[apps/game]
  game --> server[apps/server]
  game --> chain[Sui testnet]
  server --> chain
```

`contracts/` is the Move package. `packages/sdk` builds the transactions. The game never holds a key.

## What Sui is doing

`climb` is a private entry function. It creates its random generator inside the function. A transaction that calls it may only transfer or merge coins afterwards. The three outcomes write the same fields. A start and the first climb can share one transaction. Later climbs are each their own. Cash out can share a transaction with a mission claim and a badge claim. See [contracts/GAS.md](contracts/GAS.md).

## Identity and custody

The player signs a server-built message that names the domain, the address, and `sui:testnet`. The session is an HMAC token. Players pay their own testnet gas. A typical run is about 0.028 testnet SUI. Testnet SUI has no value.

## Local dev

```bash
pnpm install
pnpm -r build
pnpm -r test
pnpm lint:wording
pnpm --filter game dev
```

Node 22 and pnpm 11. `VITE_BURNER_WALLET=true` is for local development only.

## Deploy

[docs/deploy.md](docs/deploy.md) and [docs/browser-deployment-guide.md](docs/browser-deployment-guide.md). `bash scripts/deploy-all.sh` does nothing until `wrangler login` succeeds.

## Testing

`pnpm -r test` covers the sim, the SDK, the game, and the Worker. The sim tests re-simulate the golden vectors in `packages/sim/vectors/golden.json`. `pnpm exec playwright test` skips until a live server is set. The device checklist is [docs/test-matrix.md](docs/test-matrix.md).

## Ethics

The game is free. There is no wagering and no pay-to-play. Runs are capped each day.

## Limits

This build is testnet only. A phone wallet depends on Open in Slush until the spike in [docs/wallet-spike.md](docs/wallet-spike.md) is filled in. Placeholder art is not the Lofi team's art. See [apps/game/ASSETS.md](apps/game/ASSETS.md).

## License

MIT. See [LICENSE](LICENSE).
