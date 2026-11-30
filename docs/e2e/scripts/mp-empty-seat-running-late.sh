#!/usr/bin/env bash
# State:
#   Pairs, Matchpoints, 3 tables, 3 rounds. Rounds 1 and 2 played, except the
#   boards against A3EW, which is empty and marked Expected late.
source "$(cd "$(dirname "$0")" && pwd)/_lib.sh"
seed "E2E MP seat running late" --scoring MP --rounds 3 --play partial --expectedLate A3EW --tokens "$@"
