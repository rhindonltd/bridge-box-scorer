#!/usr/bin/env bash
# State:
#   Teams, Board-a-Match, American Whist, 5 teams. Every board is played.
source "$(cd "$(dirname "$0")" && pwd)/_lib.sh"
seed "E2E Teams BAM all played" --scoring TEAMS_BAM --tables 5 --play all "$@"
