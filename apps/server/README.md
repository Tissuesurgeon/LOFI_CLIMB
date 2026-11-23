# Lofi's Climb server

Local Worker for Telegram identity, the wallet link, and the run index. It uses D1 and never holds a key.

```bash
pnpm --filter server dev
pnpm --filter server test
```

`wrangler dev` applies `migrations/` to the local D1 database. Tests run inside the Workers runtime through `@cloudflare/vitest-plugin` (the successor of `@cloudflare/vitest-pool-workers`, which no longer exports its config helper). `BOT_TOKEN` and `SESSION_SECRET` are Worker secrets:

```bash
printf '%s' "$BOT_TOKEN" | pnpm --filter server exec wrangler secret put BOT_TOKEN
printf '%s' "$SESSION_SECRET" | pnpm --filter server exec wrangler secret put SESSION_SECRET
```

The tests use a fake token through the Workers vitest pool. A real token stays out of git.
