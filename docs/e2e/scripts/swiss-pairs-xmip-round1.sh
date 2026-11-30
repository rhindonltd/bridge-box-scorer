#!/usr/bin/env bash
# State:
#   Swiss Pairs, Cross-IMPs to VP, 4 tables (8 pairs), 3 rounds. Round 1
#   played.
source "$(cd "$(dirname "$0")" && pwd)/_lib.sh"
seed "E2E Swiss Pairs XIMP round 1" --scoring SWISS_PAIRS_XIMP --tables 4 --rounds 3 --play round1 --tokens "$@"
