#!/usr/bin/env bash
# State:
#   As mp-withdrawn, but A1NS's missed boards are set to Remove, so boards 7-9
#   against A2EW are taken out of the movement. Boards 7-9 have two results
#   instead of three (short boards).
source "$(cd "$(dirname "$0")" && pwd)/_lib.sh"
seed "E2E MP withdrawn Removed" --scoring MP --rounds 3 --play partial --withdraw A1NS@3 --treatment A1NS=REMOVED --tokens "$@"
