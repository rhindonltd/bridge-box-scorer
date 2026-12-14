#!/usr/bin/env bash
# State:
#   Pairs, Cross-IMPs. Rounds 1 and 2 played. A1NS withdrew from round 3, so
#   its boards 7-9 against A2EW are absent (AVE-/AVE+).
source "$(cd "$(dirname "$0")" && pwd)/_lib.sh"
seed "E2E XIMP withdrawn" --scoring XIMP --rounds 3 --play partial --withdraw A1NS@3 --tokens "$@"
