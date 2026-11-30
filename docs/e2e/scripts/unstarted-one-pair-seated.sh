#!/usr/bin/env bash
# State:
#   Pairs, Matchpoints, 3 tables, 3 rounds, Allow Hand Entry on. NOT started.
#   Only pair A1NS is seated; the other five seats are empty.
source "$(cd "$(dirname "$0")" && pwd)/_lib.sh"
seed "E2E Unstarted - 1 pair" --scoring MP --rounds 3 --prestart --empty A1EW,A2NS,A2EW,A3NS,A3EW --handEntry --tokens "$@"
