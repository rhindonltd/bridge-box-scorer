#!/usr/bin/env bash
# Runs every state script against a throwaway data directory and reports which
# ones fail. Use it after changing the app or the seeder, to find a script that
# no longer builds its game. It never touches the Bridge Box's real data.
set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$HERE/../../.." && pwd)"
DATA_DIR="$(mktemp -d /tmp/e2e-script-check.XXXXXX)"
trap 'rm -rf "$DATA_DIR"' EXIT

# The seeder and the prepare step both read these two variables. The prepare
# step refuses to wipe anything outside /tmp or an e2e-* directory, which is
# why the directory is made under /tmp rather than $TMPDIR.
export DATABASE_URL="$DATA_DIR"
export DATABASE_GAMES_URL="$DATA_DIR/games"

cd "$REPO_ROOT"
echo "Preparing a throwaway data directory at $DATA_DIR ..."
if ! npx tsx --require ./scripts/allow-server-only.cjs src/scripts/e2e/e2e-prepare.ts >/dev/null 2>&1; then
  echo "Could not prepare the data directory. Run it by hand to see why:"
  echo "  DATABASE_URL=$DATA_DIR DATABASE_GAMES_URL=$DATA_DIR/games npx tsx --require ./scripts/allow-server-only.cjs src/scripts/e2e/e2e-prepare.ts"
  exit 2
fi

failed=0
for script in "$HERE"/*.sh; do
  name="$(basename "$script")"
  case "$name" in _lib.sh | check-scripts.sh) continue ;; esac
  if output="$("$script" 2>&1)"; then
    printf 'ok    %s\n' "$name"
  else
    printf 'FAIL  %s\n' "$name"
    printf '%s\n' "$output" | sed 's/^/        /' | tail -8
    failed=$((failed + 1))
  fi
done

echo
if [ "$failed" -eq 0 ]; then
  echo "All state scripts built their games."
else
  echo "$failed script(s) failed."
  exit 1
fi
