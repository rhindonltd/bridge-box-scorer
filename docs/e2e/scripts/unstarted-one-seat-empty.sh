#!/usr/bin/env bash
# State:
#   Pairs, Matchpoints, 3 tables, 3 rounds. NOT started. Every seat is filled
#   except A3EW, which is empty and not marked Expected late.
source "$(cd "$(dirname "$0")" && pwd)/_lib.sh"
seed "E2E Unstarted - A3EW empty" --scoring MP --rounds 3 --prestart --empty A3EW --tokens "$@"
