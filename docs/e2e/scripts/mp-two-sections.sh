#!/usr/bin/env bash
# State:
#   Pairs, Matchpoints. Two sections (A and B), 3 tables each, 3 rounds.
#   Rounds 1 and 2 played. A timer (30 s play, 15 s move) is saved for each
#   section, paused at round 1.
source "$(cd "$(dirname "$0")" && pwd)/_lib.sh"
seed "E2E MP two sections" --scoring MP --sections 2 --rounds 3 --play partial --timer 30,15 --tokens "$@"
