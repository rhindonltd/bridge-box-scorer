#!/usr/bin/env bash
# State:
#   Teams, IMP (Victory Points), American Whist, 5 teams. Every board is
#   played.
source "$(cd "$(dirname "$0")" && pwd)/_lib.sh"
seed "E2E Teams IMP VP all played" --scoring TEAMS_IMP_VP --tables 5 --play all "$@"
