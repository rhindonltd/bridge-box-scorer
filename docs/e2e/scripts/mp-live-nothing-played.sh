#!/usr/bin/env bash
# State:
#   Pairs, Matchpoints, 3 tables, 3 rounds, Allow Hand Entry on and Record
#   Opening Lead on. Started and fully seated. No board has been played.
source "$(cd "$(dirname "$0")" && pwd)/_lib.sh"
seed "E2E MP live" --scoring MP --rounds 3 --play none --handEntry --tokens "$@"
