#!/usr/bin/env bash
# State:
#   Swiss Pairs, Cross-IMPs to VP, 7 pairs (seat A4EW empty), 3 rounds. Round
#   1 played with one pair on a bye. Odd-round plan: Bye, Half matches, Bye.
source "$(cd "$(dirname "$0")" && pwd)/_lib.sh"
seed "E2E Swiss Pairs XIMP odd field" --scoring SWISS_PAIRS_XIMP --tables 4 --rounds 3 --play round1 --sitOut A4EW --oddRounds BYE,HALF,BYE --tokens "$@"
