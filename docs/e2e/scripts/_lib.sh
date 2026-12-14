#!/usr/bin/env bash
# Shared by every state script in this folder. Not run on its own.
#
# seed "<event name>" <flags...> runs the fixture seeder (`npm run seed:e2e`)
# from the repository root. The seeder writes the data directories named in
# `.env` (DATABASE_URL / DATABASE_GAMES_URL), so on a Bridge Box it adds a game
# to the box's own data. Flags you pass to the script are added after the
# script's own, so you can append e.g. `--tokens`. The event name gets the time
# appended, so running a script twice gives two games you can tell apart.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"

seed() {
  local event_name
  event_name="$1 $(date +%H:%M)"
  shift
  cd "$REPO_ROOT"
  npm run --silent seed:e2e -- --eventName "$event_name" "$@"
}
