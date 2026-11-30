#!/usr/bin/env bash
# State:
#   Swiss Teams, IMP (Victory Points), 4 teams, 3 rounds. Round 1 played, so
#   round 2 can be drawn.
source "$(cd "$(dirname "$0")" && pwd)/_lib.sh"
seed "E2E Swiss Teams round 1" --scoring SWISS_TEAMS --tables 4 --rounds 3 --play round1 --timer 30,15 --tokens "$@"
