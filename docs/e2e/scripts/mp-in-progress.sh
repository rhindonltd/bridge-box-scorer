#!/usr/bin/env bash
# State:
#   Pairs, Matchpoints, 3 tables, 3 rounds. Rounds 1 and 2 are played; round 3
#   is not.
source "$(cd "$(dirname "$0")" && pwd)/_lib.sh"
seed "E2E MP in progress" --scoring MP --rounds 3 --play partial --tokens "$@"
