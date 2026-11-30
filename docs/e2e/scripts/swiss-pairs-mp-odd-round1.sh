#!/usr/bin/env bash
# State:
#   Swiss Pairs, Matchpoints to VP, 7 pairs (seat A4EW empty), 3 rounds. Round
#   1 played with one pair on a bye. Odd-round plan: round 1 Bye, round 2 Half
#   matches, round 3 Bye.
source "$(cd "$(dirname "$0")" && pwd)/_lib.sh"
seed "E2E Swiss Pairs MP odd field" --scoring SWISS_PAIRS_MP --tables 4 --rounds 3 --play round1 --sitOut A4EW --oddRounds BYE,HALF,BYE --timer 30,15 --tokens "$@"
