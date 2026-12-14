#!/usr/bin/env bash
# State:
#   Swiss Pairs, Matchpoints to VP, 4 tables (8 pairs), 3 rounds. Started,
#   round 1 drawn, nothing played.
source "$(cd "$(dirname "$0")" && pwd)/_lib.sh"
seed "E2E Swiss Pairs MP nothing played" --scoring SWISS_PAIRS_MP --tables 4 --rounds 3 --play none --tokens "$@"
