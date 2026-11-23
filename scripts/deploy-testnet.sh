#!/usr/bin/env bash
# Publish lofi_climb to Sui testnet and start season 1.
# Re-running publishes again. Pass --fresh after a testnet reset, or whenever
# contracts/Published.toml still names an old package: it is archived first.
# VERIFY: the first successful publish is what records the address in Published.toml.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [[ "${1:-}" == "--fresh" ]]; then
  pub="$ROOT/contracts/Published.toml"
  if [[ -f "$pub" ]]; then
    mkdir -p "$ROOT/deployments/archive"
    stamp="$(date -u +%Y%m%dT%H%M%SZ)"
    mv "$pub" "$ROOT/deployments/archive/Published-${stamp}.toml"
    echo "Archived Published.toml to deployments/archive/Published-${stamp}.toml"
  fi
fi

sui client switch --env testnet >/dev/null
echo "env: $(sui client active-env)"
echo "address: $(sui client active-address)"

# Floor is 0.2 testnet SUI. Publishing a package usually costs more than a
# climb, and the CLI reports the real shortfall if this floor is still too low.
balance_json="$(sui client balance --json)"
balance_mist="$(printf '%s' "$balance_json" | node --input-type=module -e '
import { readFileSync } from "node:fs";
const raw = readFileSync(0, "utf8");
const data = JSON.parse(raw);
let total = 0n;
const walk = (value) => {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) walk(item);
    return;
  }
  const coinType = value.coinType ?? value.coin_type;
  const balance = value.balance ?? value.totalBalance ?? value.total_balance;
  if (typeof coinType === "string" && coinType.endsWith("::sui::SUI") && typeof balance === "string") {
    total += BigInt(balance);
    return;
  }
  for (const child of Object.values(value)) walk(child);
};
walk(data);
process.stdout.write(total.toString());
')"
echo "balance: ${balance_mist} MIST"
if [[ "$balance_mist" -lt 200000000 ]]; then
  echo "Get test SUI at https://faucet.sui.io (select Testnet)"
  exit 1
fi

mkdir -p "$ROOT/deployments"
(
  cd "$ROOT/contracts"
  sui move test
  # CLI 1.73: --gas-budget is optional. Omitted, the CLI dry-runs, then signs.
  sui client publish --json --quiet > "$ROOT/deployments/publish.testnet.json"
)

pnpm exec tsx "$ROOT/scripts/extract-ids.ts"
pnpm exec tsx "$ROOT/scripts/init-game.ts"

package_id="$(node --input-type=module -e '
import { readFileSync } from "node:fs";
const dep = JSON.parse(readFileSync("deployments/testnet.json", "utf8"));
process.stdout.write(dep.packageId);
')"
echo "Suiscan:    https://suiscan.xyz/testnet/object/${package_id}"
echo "Suivision:  https://testnet.suivision.xyz/package/${package_id}"
echo "Run scripts/sync-env.ts, redeploy the server vars and the game (new PACKAGE_ID etc.). Players need testnet SUI again only if a testnet reset wiped balances."
