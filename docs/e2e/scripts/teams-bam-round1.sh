#!/usr/bin/env bash
# State:
#   Teams, Board-a-Match, American Whist, 5 teams. Round 1 played.
source "$(cd "$(dirname "$0")" && pwd)/_lib.sh"
seed "E2E Teams BAM round 1" --scoring TEAMS_BAM --tables 5 --play round1 --tokens "$@"
