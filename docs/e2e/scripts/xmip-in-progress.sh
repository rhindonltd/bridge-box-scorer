#!/usr/bin/env bash
# State:
#   Pairs, Cross-IMPs, 3 tables, 3 rounds. Rounds 1 and 2 are played.
source "$(cd "$(dirname "$0")" && pwd)/_lib.sh"
seed "E2E XIMP in progress" --scoring XIMP --rounds 3 --play partial --tokens "$@"
