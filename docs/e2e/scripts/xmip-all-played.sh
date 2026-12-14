#!/usr/bin/env bash
# State:
#   Pairs, Cross-IMPs, 3 tables, 3 rounds. Every board is played.
source "$(cd "$(dirname "$0")" && pwd)/_lib.sh"
seed "E2E XIMP all played" --scoring XIMP --rounds 3 --play all --tokens "$@"
