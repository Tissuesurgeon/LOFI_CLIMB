#!/usr/bin/env bash
# Upgrades the published contract in place from the active Sui CLI wallet, which
# must hold the UpgradeCap. Rounds, fees and scores stay where they are.
# It needs about 1.3 testnet SUI. Structs and public functions cannot change in
# an upgrade: for that, publish a new package with deploy-testnet.sh.
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ "$(sui client active-env)" != "testnet" ]]; then
  echo "The Sui CLI is not on testnet. Run: sui client switch --env testnet"
  exit 1
fi
CAP="$(node -p 'require("./deployments/testnet.json").upgradeCapId')"
echo "Upgrading on testnet from $(sui client active-address)"
(cd contracts && sui move test | tail -1)
# The CLI cannot run its own compatibility check when testnet is on a newer
# protocol than it knows. Testnet makes the same check and refuses a bad upgrade.
if ! (cd contracts && sui client upgrade --upgrade-capability "$CAP" --skip-verify-compatibility --json > ../deployments/publish.testnet.json); then
  # With --json the CLI writes its errors to the same place as the result.
  cat deployments/publish.testnet.json
  echo "Nothing was upgraded. For more testnet SUI: https://faucet.sui.io"
  exit 1
fi
pnpm exec tsx scripts/extract-ids.ts --upgrade
pnpm --filter @lofi/sdk build
echo "Next: pnpm run deploy:all. Do not run jobs:reset, the rounds are still the same."
