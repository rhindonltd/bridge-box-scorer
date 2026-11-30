#!/usr/bin/env bash
# State:
#   Pairs, Matchpoints, 3 tables, 3 rounds. Round 1 is played; every pair is
#   Active and sitting in round 2.
source "$(cd "$(dirname "$0")" && pwd)/_lib.sh"
seed "E2E MP round 1 played" --scoring MP --rounds 3 --play round1 --tokens "$@"
