#!/usr/bin/env bash
# State:
#   Pairs, Matchpoints, 3 tables, 3 rounds. Rounds 1 and 2 played. Seat A2NS
#   was handed over to SubA2NS North & South, who still have round 3 (boards
#   1-3) to play. The original pair keeps its six scored boards.
source "$(cd "$(dirname "$0")" && pwd)/_lib.sh"
seed "E2E MP substituted" --scoring MP --rounds 3 --play partial --handover A2NS --tokens "$@"
