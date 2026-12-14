#!/usr/bin/env bash
# State:
#   Teams, Point-a-Board, American Whist, 5 teams. Every board is played.
source "$(cd "$(dirname "$0")" && pwd)/_lib.sh"
seed "E2E Teams PAB all played" --scoring TEAMS_PAB --tables 5 --play all "$@"
