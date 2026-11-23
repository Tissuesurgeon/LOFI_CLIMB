#!/usr/bin/env bash
# Deploys the Worker and the Pages app. Skips when wrangler has no login.
set -euo pipefail
cd "$(dirname "$0")/.."
if ! command -v wrangler >/dev/null && ! command -v pnpm >/dev/null; then
  echo "deploy skipped: wrangler is not installed"
  exit 0
fi
if ! pnpm exec wrangler whoami >/dev/null 2>&1; then
  echo "deploy skipped: run wrangler login, then set the Worker secrets (BOT_TOKEN, SESSION_SECRET, BOT_WEBHOOK_SECRET)"
  exit 0
fi
pnpm --filter server exec wrangler d1 migrations apply DB --remote
pnpm --filter server exec wrangler deploy
pnpm --filter game build
pnpm exec wrangler pages deploy apps/game/dist --project-name lofi-climb
pnpm exec tsx scripts/set-webhook.ts
pnpm exec tsx scripts/set-menu-button.ts
