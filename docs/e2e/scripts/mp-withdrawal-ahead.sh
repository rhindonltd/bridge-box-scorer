#!/usr/bin/env bash
# State:
#   Pairs, Matchpoints, 3 tables, 3 rounds. Round 1 played. A1NS has withdrawn
#   from round 3, so A2EW will meet nobody in round 3.
source "$(cd "$(dirname "$0")" && pwd)/_lib.sh"
seed "E2E MP withdrawal ahead" --scoring MP --rounds 3 --play round1 --withdraw A1NS@3 --tokens "$@"
