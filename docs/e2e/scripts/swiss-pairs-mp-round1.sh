#!/usr/bin/env bash
# State:
#   Swiss Pairs, Matchpoints to VP, 4 tables (8 pairs), 3 rounds. Round 1
#   played, so round 2 can be drawn. Timer 30 s play, 15 s move, paused at
#   round 1.
source "$(cd "$(dirname "$0")" && pwd)/_lib.sh"
seed "E2E Swiss Pairs MP round 1" --scoring SWISS_PAIRS_MP --tables 4 --rounds 3 --play round1 --timer 30,15 --tokens "$@"
