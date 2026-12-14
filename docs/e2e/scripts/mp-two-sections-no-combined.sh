#!/usr/bin/env bash
# State:
#   As mp-two-sections, with the combined overall ranking turned OFF (per-
#   section rankings only).
source "$(cd "$(dirname "$0")" && pwd)/_lib.sh"
seed "E2E MP two sections no combined" --scoring MP --sections 2 --rounds 3 --play partial --noCombinedRanking --tokens "$@"
