# Deploy

Testnet only. Convex runs the server and database, and hosts the page.

## Work on it locally

1. `pnpm install`
2. `pnpm run dev`. The first time, Convex asks you to log in and pick a project. The game opens at http://localhost:5173.

## Go live

1. Once: `pnpm --filter @lofi/server exec convex login`.
2. `pnpm run deploy:all`. It deploys the server, builds the page with the live address, and uploads it. The last lines print the page's address.
3. Open the page on a laptop and a phone.

Until the contract is published, the live game is the free trial only: the Challenge mode button is hidden and the server jobs do nothing. After publishing, run `pnpm run deploy:all` again to turn it on. Then set the name shown in the sign-in message: `pnpm --filter @lofi/server exec convex env set APP_HOST your-site.convex.site --prod`.

## Put the contract on testnet (once, or after a contract change)

1. Put about 1.5 testnet SUI in your Sui CLI wallet from https://faucet.sui.io. Testnet charges a flat 1 for any publish.
2. `pnpm run deploy:contract`. It tests, publishes, and writes the public ids to `deployments/testnet.json` and `packages/sdk/src/deployed.ts`. Commit both.
3. If the server already ran with an older package: `pnpm --filter @lofi/server exec convex run jobs:reset` (add `--prod` for the live one). This also clears the rounds, which belong to the old package. Rounds that are still open there stay on chain, and anyone can still settle them, but the game and the checker no longer look at them: finish them first.

The wallet that publishes becomes the treasury and the price setter. To send the 10% somewhere else, for rounds opened from then on:

```bash
sui client call --package PACKAGE_ID --module contest --function set_treasury --args ADMIN_CAP_ID ARENA_ID NEW_ADDRESS
```

## Change the contract without closing the rounds

For changes that keep every struct and public function as it is, such as a limit:

1. `pnpm exec tsx scripts/upgrade-e2e.ts` with a local Sui network running.
2. `pnpm run upgrade:contract`, with about 1.3 testnet SUI in the wallet that published. Commit the ids it writes.
3. `pnpm run deploy:all`. Do not run `jobs:reset`: the rounds, fees and scores are the same objects.

A round that is already open keeps the limits it opened with. Sui names events after the first version of the package (`originalId`), and calls go to the newest one (`packageId`).

The older version can still be called. If somebody opened a round through it before the server did, that round would have the older limits.

## Start the score checker (once for each deployment)

1. `pnpm exec tsx scripts/new-checker.ts` for development, or with `--prod` for live. It keeps the key as a Convex secret and prints only the address.
2. Send that address 2 testnet SUI. Checking one 2 minute run can cost about 1.2. Opening and paying out rounds costs far less.

## Charge the real $2

The fee starts at 0.2 testnet SUI. To make it follow the SUI price:

1. Make the checker's wallet the price setter, with the admin's wallet: `sui client call --package PACKAGE_ID --module contest --function set_price_setter --args ADMIN_CAP_ID ARENA_ID CHECKER_ADDRESS`
2. `pnpm --filter @lofi/server exec convex env set PRICE_MODE usd --prod`

The server then checks the price every hour. A round that is already open keeps its fee. To go back, unset `PRICE_MODE` and have the price setter call `contest::set_fee`.

## If something looks wrong

| What you see | Why | Fix |
| --- | --- | --- |
| No Challenge mode button | The contract was not published when the page was built | Publish it, then run `pnpm run deploy:all` |
| Scores stay "Not checked yet", or a round is not opened or paid | The checker wallet is empty or has no key | Read the `jobs` table and the logs in the Convex dashboard, then top up the wallet |
| No rounds after a new publish | The server still reads from its old place | Run `jobs:reset` as above |

The content rules in `apps/game/public/_headers` let the page talk to Convex, the testnet node and Slush only. Convex does not read that file, so the build copies the rules into the page.
