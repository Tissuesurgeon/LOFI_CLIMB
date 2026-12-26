# Deploy

Testnet only. Convex runs the server and database, and hosts the page.

## Work on it locally

1. `pnpm install`
2. `pnpm run dev`. The first time, Convex asks you to log in and pick a project. The game opens at http://localhost:5173.

## Go live

1. Once: `pnpm --filter @lofi/server exec convex login`.
2. `pnpm run deploy:all`. It deploys the server, builds the page with the live address, and uploads it. The last lines print the page's address.
3. Open the page on a laptop and a phone.

Until the contract is published, the live game is practice only: the Ranked run and Prize challenges buttons are hidden and the server jobs do nothing. After publishing, run `pnpm run deploy:all` again to turn prizes on. Then set the name shown in the sign-in message: `pnpm --filter @lofi/server exec convex env set APP_HOST your-site.convex.site --prod`.

## Put the contract on testnet (once, or after a contract change)

1. Put about 1.5 testnet SUI in your Sui CLI wallet from https://faucet.sui.io. Testnet charges a flat 1 for any publish.
2. `pnpm run deploy:contract`. It tests, publishes, and writes the public ids to `deployments/testnet.json` and `packages/sdk/src/deployed.ts`. Commit both.
3. If the server already ran with an older package: `pnpm --filter @lofi/server exec convex run jobs:reset` (add `--prod` for the live one). This also clears the weekly ranked board, which belongs to the old package. A new package starts with no challenges. Old ones stay in the old package, where anyone can still settle them.

## Start the score checker (once for each deployment)

1. `pnpm exec tsx scripts/new-checker.ts` for development, or with `--prod` for live. It keeps the key as a Convex secret and prints only the address.
2. Send that address 2 testnet SUI. Checking one 2 minute run can cost about 1.2. The checker keeps 1.5 back for prizes: with less than that plus the cost of the replay, a false ranked run leaves the game's board but stays on the contract's until there is more.

## If something looks wrong

| What you see | Why | Fix |
| --- | --- | --- |
| No Prize challenges button | The contract was not published when the page was built | Publish it, then run `pnpm run deploy:all` |
| Scores stay "Not checked yet", or prizes are not paid | The checker wallet is empty or has no key | Read the `jobs` table and the logs in the Convex dashboard, then top up the wallet |
| The list is empty after a new publish | The server still reads from its old place | Run `jobs:reset` as above |
| A title should not be shown | Anyone can write a title | `pnpm --filter @lofi/server exec convex run challenges:hide '{"id":"0x…","hidden":true}'` |

The content rules in `apps/game/public/_headers` let the page talk to Convex, the testnet node and Slush only. Convex does not read that file, so the build copies the rules into the page.
