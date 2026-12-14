#!/usr/bin/env bash
# State:
#   Pairs, Matchpoints, 3 tables, 3 rounds, started. Session timer: 30 s play,
#   15 s move, a 60 s break after round 1. The clock is at the top of round 1
#   and PAUSED: press Start on the Timer screen.
source "$(cd "$(dirname "$0")" && pwd)/_lib.sh"
seed "E2E MP timer" --scoring MP --rounds 3 --play none --timer 30,15 --timerBreak 1:60 --tokens "$@"
