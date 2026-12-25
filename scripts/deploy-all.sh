#!/usr/bin/env bash
# The live deploy: Convex functions, then the page, both on Convex.
# Needs `convex login` once. See docs/deploy.md.
set -euo pipefail
cd "$(dirname "$0")/.."
# Node gives up on a connection after 0.25 s, which is too short on a slow line.
export NODE_OPTIONS="${NODE_OPTIONS:-} --network-family-autoselection-attempt-timeout=5000"

pnpm --filter @lofi/sim --filter @lofi/sdk build
cd apps/server
# Agrees to the live deploy: running this script is the decision.
pnpm exec convex deploy --yes
# Builds the page with the live address, then swaps it in all at once.
# The reference pictures in art/ref are never shown, so they stay out.
pnpm exec static-hosting upload --prod --dist ../game/dist \
  --build-command "pnpm --dir ../.. --filter game build && rm -rf ../game/dist/art/ref"
