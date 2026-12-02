# Deploy

Testnet only. Nothing here sends a transaction for the player.

1. `pnpm exec wrangler login`
2. Create the D1 database and put its id in `apps/server/wrangler.toml`.
3. Set Worker secrets: `BOT_TOKEN`, `SESSION_SECRET`, `BOT_WEBHOOK_SECRET`. They stay out of git.
4. `bash scripts/deploy-all.sh`

`scripts/deploy-all.sh` stops before any deploy when wrangler is not logged in. `scripts/sync-env.ts` copies public ids into the game env file. `scripts/set-webhook.ts` and `scripts/set-menu-button.ts` skip when the bot token or the app URL is missing.

The game's `public/_headers` allows the page to talk to the testnet fullnode and Slush. It does not set a same-origin opener policy. The longer checklist is [browser-deployment-guide.md](browser-deployment-guide.md).
