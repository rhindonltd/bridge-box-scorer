#!/usr/bin/env bash
# State:
#   Teams, IMP (aggregate net IMPs), American Whist, 5 teams. Every board is
#   played.
source "$(cd "$(dirname "$0")" && pwd)/_lib.sh"
seed "E2E Teams IMP aggregate all played" --scoring TEAMS_IMP_AGG --tables 5 --play all "$@"
