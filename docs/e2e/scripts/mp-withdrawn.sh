#!/usr/bin/env bash
# State:
#   Pairs, Matchpoints, 3 tables, 3 rounds. Rounds 1 and 2 played. A1NS
#   withdrew from round 3, so boards 7-9 against A2EW are absent (AVE-/AVE+).
source "$(cd "$(dirname "$0")" && pwd)/_lib.sh"
seed "E2E MP withdrawn" --scoring MP --rounds 3 --play partial --withdraw A1NS@3 --tokens "$@"
