#!/usr/bin/env bash
# State:
#   Pairs, Matchpoints, 4 tables, a Howell from the movement library (the
#   first card the Movement screen offers for 4 tables). Every board is
#   played. One-winner (a single ranking).
source "$(cd "$(dirname "$0")" && pwd)/_lib.sh"
seed "E2E MP Howell all played" --scoring MP --tables 4 --movement recommended --play all "$@"
