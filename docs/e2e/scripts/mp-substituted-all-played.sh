#!/usr/bin/env bash
# State:
#   As mp-substituted, but every remaining board is also played, so the game
#   is complete and can be finalised.
source "$(cd "$(dirname "$0")" && pwd)/_lib.sh"
seed "E2E MP substituted all played" --scoring MP --rounds 3 --play partial --handover A2NS --finish --handEntry --tokens "$@"
