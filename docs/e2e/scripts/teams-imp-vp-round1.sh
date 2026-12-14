#!/usr/bin/env bash
# State:
#   Teams, IMP (Victory Points), American Whist, 5 teams. Round 1 played.
#   Teams are named Team A1NS and so on.
source "$(cd "$(dirname "$0")" && pwd)/_lib.sh"
seed "E2E Teams IMP VP round 1" --scoring TEAMS_IMP_VP --tables 5 --play round1 --tokens "$@"
