#!/usr/bin/env bash
# State:
#   Pairs, Matchpoints, 3 tables, 3 rounds, Allow Hand Entry on. Every board
#   is played. Two-winner Mitchell (separate North/South and East/West
#   rankings).
source "$(cd "$(dirname "$0")" && pwd)/_lib.sh"
seed "E2E MP all played" --scoring MP --rounds 3 --play all --handEntry --tokens "$@"
