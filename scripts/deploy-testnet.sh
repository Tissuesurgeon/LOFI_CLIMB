#!/usr/bin/env bash
# Publishes contracts/ to Sui testnet from the active Sui CLI wallet and saves
# the new ids. Running it again publishes a new, separate package.
# It needs about 1.3 testnet SUI: testnet charges a flat 1 for any publish.
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ "$(sui client active-env)" != "testnet" ]]; then
  echo "The Sui CLI is not on testnet. Run: sui client switch --env testnet"
  exit 1
fi
echo "Publishing to testnet from $(sui client active-address)"

if [[ -f contracts/Published.toml ]]; then
  mkdir -p deployments/archive
  mv contracts/Published.toml "deployments/archive/Published-$(date -u +%Y%m%dT%H%M%SZ).toml"
fi
(cd contracts && sui move test | tail -1)
if ! (cd contracts && sui client publish --json > ../deployments/publish.testnet.json); then
  # With --json the CLI writes its errors to the same place as the result.
  cat deployments/publish.testnet.json
  echo "Nothing was published. For more testnet SUI: https://faucet.sui.io"
  exit 1
fi
pnpm exec tsx scripts/extract-ids.ts
pnpm --filter @lofi/sdk build
echo "Next: pnpm run deploy:all. On a deployment that already ran, also: pnpm --filter @lofi/server exec convex run jobs:reset"
