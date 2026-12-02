# Lofi's Climb server

Local Worker for wallet sign-in, sessions and the run index. It uses D1 and never holds a key.

```bash
pnpm --filter server dev
pnpm --filter server test
```

`wrangler dev` applies `migrations/` to the local D1 database. Tests run inside the Workers runtime through `@cloudflare/vitest-plugin` (the successor of `@cloudflare/vitest-pool-workers`, which no longer exports its config helper). `SESSION_SECRET` is the only Worker secret:

```bash
printf '%s' "$SESSION_SECRET" | pnpm --filter server exec wrangler secret put SESSION_SECRET
```

The tests use a fake secret through the Workers vitest pool. A real secret stays out of git.
