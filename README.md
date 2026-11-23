# Lofi's Climb

Lofi the Yeti climbs 15 icy ledges. Each step is rolled on Sui testnet. The game is free. There is no wagering. It runs as a Telegram Mini App and as the same web app in a browser.

## Try it in 2 minutes

1. Install Slush and switch it to Testnet.
2. Get testnet SUI at https://faucet.sui.io. Testnet SUI has no value.
3. Open the bot once BotFather has the menu button: `https://t.me/lofi_climb_bot/play`.
4. Connect Slush and sign the link message.
5. Climb. Approve each step in the wallet. Cash out when you want to stop.
6. Open Settings, then On-chain proof, then the Suiscan link for the transaction.

## Package

Testnet package `0xf042adc801d24c4d93cdb7c21548ad277cd20c81ade4afccfc4bd23c198763b8`.

- https://suiscan.xyz/testnet/object/0xf042adc801d24c4d93cdb7c21548ad277cd20c81ade4afccfc4bd23c198763b8
- https://suivision.xyz/package/0xf042adc801d24c4d93cdb7c21548ad277cd20c81ade4afccfc4bd23c198763b8?network=testnet

The bot username in config is `lofi_climb_bot` and the short name is `play`. Both are set in BotFather before the link works.

## How to play

You have 3 runs a day, plus one when a streak reaches 3, plus one for each claimed daily mission. The extra runs stop at 3, so the day caps at 6. A day is `timestamp_ms / 86_400_000` from the shared Clock.

Fifteen ledges. The avalanche chance, in parts per 10_000, is 100, 200, 300, 400, 500, 700, 900, 1200, 1500, 1900, 2500, 3300, 4500, 6000, 7500. Altitude in metres is 10, 12, 14, 16, 20, 24, 30, 36, 44, 54, 66, 80, 100, 125, 200. A successful step is golden 1 time in 20 and triples that ledge's altitude.

The badge tiers are Snow Pup, Ice Climber at a best of 200 m, and Summit Yeti at a best of 500 m. A streak freeze arrives every 7th day, you can hold 2, and one freeze covers one missed day.

## Architecture

```mermaid
flowchart LR
  player[Player wallet] --> game[apps/game]
  game --> server[apps/server]
  game --> chain[Sui testnet]
  server --> chain
  bot[Telegram bot] --> server
```

`contracts/` is the Move package. `packages/sdk` builds the transactions. The game never holds a key.

## Fairness

`climb` is a private entry function. It creates its random generator inside the function. A transaction that calls it may only transfer or merge coins afterwards. The three outcomes write the same fields, so their gas matches. See [contracts/GAS.md](contracts/GAS.md).

## Identity and custody

Telegram identity is checked on the server from the raw init data. The wallet address is linked with a signed personal message over a server nonce. Players pay their own testnet gas. A typical run of one start, eight climbs and a cash out is about 0.028 testnet SUI. Testnet SUI has no value.

## Telegram

The webhook checks `X-Telegram-Bot-Api-Secret-Token`. Setup steps are in [docs/telegram.md](docs/telegram.md) and [docs/kit/telegram-mini-app-guide.md](docs/kit/telegram-mini-app-guide.md).

## Local dev

```bash
pnpm install
pnpm -r build
pnpm -r test
pnpm lint:wording
pnpm --filter game dev
```

Node 22 and pnpm 11. The game runs without Telegram. Wallet connection needs a testnet wallet. `VITE_BURNER_WALLET=true` is for local development only.

## Deploy

[docs/deploy.md](docs/deploy.md). `bash scripts/deploy-all.sh` does nothing until `wrangler login` succeeds.

## Testing

`pnpm -r test` covers the SDK, the game and the Worker. `pnpm exec playwright test` skips the browser flows until a live server is set. `pnpm exec tsx scripts/testnet-e2e.ts` skips until a throwaway key and a bot token are in `.env.local`. The phone checklist is [docs/manual-telegram-test.md](docs/manual-telegram-test.md).

## Policy

Connecting a wallet that is not TON from a Mini App conflicts with Telegram's Bot Developer Terms, section 7.2. That risk is accepted for this testnet build. The same app runs in a normal browser if the Mini App path is closed. Wording in the game stays free of wagering language. That does not make the wallet connection compliant.

## Ethics

The game is free. There is no wagering. Runs are capped each day. Reminders are opt-in, and `/stop` turns them off.

## Roadmap

Finish the device wallet notes in [docs/wallet-spike.md](docs/wallet-spike.md). Replace the placeholder art after written permission. Record the demo in [docs/demo-script.md](docs/demo-script.md).

## Credits

Lofi the Yeti is the Lofi team's character. The pictures in this repo are placeholders. See [apps/game/ASSETS.md](apps/game/ASSETS.md).

## License

MIT. See [LICENSE](LICENSE).
