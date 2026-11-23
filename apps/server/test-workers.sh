#!/usr/bin/env bash
# workerd's Vitest runner splices the project path into a script. A folder
# name with an apostrophe becomes a syntax error, so the suite runs from a copy.
set -euo pipefail
cd "$(dirname "$0")"
if [[ "$(pwd)" == *"'"* ]]; then
  dest="/tmp/lofi-climb-test"
  mkdir -p "$dest"
  rsync -a --delete \
    --exclude .pnpm-store \
    --exclude .git \
    --exclude docs/kit/images \
    "$(cd ../.. && pwd)/" "$dest/"
  cd "$dest/apps/server"
fi
exec ./node_modules/.bin/vitest run "$@"
