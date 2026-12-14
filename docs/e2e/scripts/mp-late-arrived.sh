#!/usr/bin/env bash
# State:
#   Pairs, Matchpoints, 3 tables, 2 rounds. A3EW arrived in round 2: its
#   round-1 boards (7-9) are absent and its round-2 boards (4-6 against A1NS)
#   are left to play.
source "$(cd "$(dirname "$0")" && pwd)/_lib.sh"
seed "E2E MP late arrival" --scoring MP --rounds 2 --play all --expectedLate A3EW --lateArrive A3EW --tokens "$@"
