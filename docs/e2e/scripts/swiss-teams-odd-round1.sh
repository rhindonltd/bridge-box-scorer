#!/usr/bin/env bash
# State:
#   Swiss Teams, IMP (Victory Points), 5 teams, 4 rounds. Round 1 played with
#   one team on a bye. Odd-round plan: Bye, Short triple, then a Long triple
#   over rounds 3 and 4.
source "$(cd "$(dirname "$0")" && pwd)/_lib.sh"
seed "E2E Swiss Teams odd field" --scoring SWISS_TEAMS --tables 5 --rounds 4 --play round1 --oddRounds BYE,SHORT,LONG,LONG --tokens "$@"
