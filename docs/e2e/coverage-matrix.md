# Coverage matrix

What app logic each test file covers, so you can see the whole picture and spot
gaps. Files are grouped by the home-screen button they test.

| File                                    | Button           |
| --------------------------------------- | ---------------- |
| [01 — Create Game](01-create-game.md)   | **Create Game**  |
| [02 — Join Game](02-join-game.md)       | **Join Game**    |
| [03 — Manage Game](03-manage-game.md)   | **Manage Game**  |
| [04 — Export Game](04-export-game.md)   | **Export Game**  |
| [05 — Display Game](05-display-game.md) | **Display Game** |
| [06 — Settings](06-settings.md)         | Settings cog     |

## Create Game

| Area                                                                                            | Checks                                     |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Home screen, navigation, the five buttons and the cog                                           | `HOME-1..6`                                |
| Create form: validation, event types, scoring options, toggles                                  | `CREATE-1..12`, `CREATE-6a`, `CREATE-BW-1` |
| Set Up Game menu, game details, scoring change                                                  | `MENU-1..7`                                |
| Tables, table dialog, expected-late toggle, movement-no-longer-fits                             | `SETUP-1..3a`                              |
| Movement picker (Pairs), preview, select, even and odd counts                                   | `SETUP-4..7a`                              |
| Teams movements (American Whist, Circulation, Thurner, Stagger, Head to Head)                   | `TMOVE-1..3`                               |
| Swiss Pairs and Swiss Teams setup, per-round bye/half/short/long, stationary pairs, start rules | `SWSETUP-1..7`                             |
| Timer setup: durations, per-board, breaks, persistence                                          | `SETUP-8..12`                              |
| Seating a field by hand                                                                         | `SEAT-1..4`                                |
| Start rules: readiness, one sit-out, more than one missing, expected late                       | `START-1..6`, `EL-1..8`                    |
| Delete before play                                                                              | `CDEL-1..2`                                |
| Sections: split, add, per-section movement, combined ranking                                    | `SEC-1..3a`                                |

## Join Game

| Area                                                                        | Checks               | Script                                                             |
| --------------------------------------------------------------------------- | -------------------- | ------------------------------------------------------------------ |
| Finding the game, seat picker, taking a seat, duplicate guard, leave, evict | `JOIN-1..13`         | `unstarted-one-pair-seated`, `mp-all-played`                       |
| Dual-side play: match, mismatch, Pass Out, Not Played, opening lead, move   | `PLAY-1..15`         | `mp-live-nothing-played`                                           |
| Deal entry by a player                                                      | `PLAY-11`            | `mp-live-nothing-played`                                           |
| Scorecard                                                                   | `SCORE-1..3`         | `mp-live-nothing-played`                                           |
| Change device and seat transfer                                             | `XFER-1..6`          | `mp-live-nothing-played`                                           |
| Call Director                                                               | `CALL-1..9`          | `mp-live-nothing-played`                                           |
| Resilience and reconnect                                                    | `RES-1..4`           | `mp-live-nothing-played`                                           |
| Player self-withdrawal, opponent moved on, "opponents have withdrawn"       | `WD-1..12`, `GATE-1` | `mp-round1-played`, `mp-withdrawal-ahead`, `swiss-pairs-mp-round1` |
| Opponent of an empty seat: "running late", move on                          | `RUN-1/2/9`          | `mp-empty-seat-running-late`                                       |
| Late arrival: join, arrival round                                           | `LATE-1/2/3/5/6/9`   | `mp-empty-seat-running-late`, `mp-late-arrived`                    |
| Handover on the same device and to a different device                       | `HAND-1..14`         | `mp-round1-played`                                                 |
| Returning pair, third-pair, teams limit, retired tokens                     | `RET-1..7`           | `mp-substituted`, `teams-imp-vp-round1`                            |
| Completed-game redirect                                                     | `DEL-4`              | `mp-all-played`                                                    |

## Manage Game

| Area                                                                       | Checks                            | Script                                                                              |
| -------------------------------------------------------------------------- | --------------------------------- | ----------------------------------------------------------------------------------- |
| Manage Game Menu contents by game type and state                           | `MGMT-1..6`, `PAIRS-1`            | `mp-in-progress`, `teams-imp-vp-round1`                                             |
| Share director access, claim, admin key, alerts, expiry, placement         | `SHARE-1..10`                     | `mp-in-progress`                                                                    |
| Travellers (Matchpoints, Cross-IMPs)                                       | `TRAV-1..3`, `MP-7/8`, `XIMP-6/7` | `mp-in-progress`, `xmip-all-played`                                                 |
| Override and played contract                                               | `RULE-1..4`                       | `mp-all-played`                                                                     |
| Adjusted score                                                             | `RULE-5..7a`                      | `mp-all-played`                                                                     |
| Weighted score                                                             | `RULE-8..10`                      | `mp-all-played`                                                                     |
| Cancel / foul board (§3.3.2)                                               | `RULE-11..13`                     | `mp-all-played`                                                                     |
| Void match, pairs (§3.3.8)                                                 | `RULE-14..16`                     | `swiss-pairs-mp-round1`                                                             |
| Void match, teams (§3.3.6/§3.3.9)                                          | `RULE-17..20`                     | `teams-imp-vp-round1`, `teams-bam-round1`                                           |
| Board not played, teams (§3.3.7)                                           | `RULE-21..23`                     | `teams-imp-vp-round1`                                                               |
| Mismatch (§3.5) and Review Mismatches                                      | `RULE-24..27f`                    | `swiss-pairs-mp-round1`, `swiss-teams-round1`                                       |
| Deals: enter or correct                                                    | `RULE-28..30`                     | `mp-all-played`                                                                     |
| Deals: import from a PBN file                                              | `RULE-31..37`                     | `mp-all-played`                                                                     |
| Swiss draw: preview, edit, cancel, commit, completion, stationary pairs    | `SWISS-4..16`, `SWISS-S1`         | `swiss-pairs-mp-nothing-played`, `swiss-pairs-mp-round1`                            |
| Swiss odd field: bye and half matches                                      | `SWISS-17..19`                    | `swiss-pairs-mp-odd-round1`                                                         |
| Swiss Teams draw, bye, short and long triples                              | `SWISS-21..26`                    | `swiss-teams-round1`, `swiss-teams-odd-round1`                                      |
| Timer live controls, break, Swiss timer between rounds, per-section timers | `TIMER-0..11`, `SEC-5`            | `mp-timer-running`, `swiss-pairs-mp-round1`, `mp-two-sections`                      |
| Pairs screen: layout, ordering, badges, pills, live refresh                | `PAIRS-2..9`                      | `mp-withdrawn`, `mp-empty-seat-running-late`, `mp-two-sections`, `mp-round1-played` |
| Empty seat, running late, Remove vs AVE                                    | `RUN-3..8`                        | `mp-empty-seat-running-late`                                                        |
| Late arrival (director's view)                                             | `LATE-4/7/8/10/11`                | `mp-late-arrived`                                                                   |
| Director withdraws a pair, token retired                                   | `WDD-1..6`                        | `mp-round1-played`                                                                  |
| AVE− / AVE+ vs Remove, uplift                                              | `AVE-1..10`                       | `mp-withdrawn`, `xmip-withdrawn`                                                    |
| Reinstating a withdrawn pair by code                                       | `RE-1..11`                        | `mp-withdrawn`                                                                      |
| Moving a pair to a new device                                              | `DEV-1..5`                        | `mp-withdrawn`                                                                      |
| Substituted seat: Main pair, eligibility, split lines                      | `SUB-1..13`, `SUBST-1..3`         | `mp-substituted`                                                                    |
| Teams and Swiss controls, Change standing, team withdrawal                 | `GATE-2/3`, `ABSENT-TEAMS-1`      | `teams-imp-vp-round1`, `swiss-pairs-mp-round1`                                      |
| Neuberg / short-board equalisation                                         | `NEUBERG-1..5`                    | `mp-withdrawn-removed`                                                              |
| AVE+/AVE− better-than-average uplift (§4.1.1.1)                            | `AVEUP-1..4`, `AVEUP-IMP-1`       | `mp-all-played`, `xmip-all-played`                                                  |
| Sit-out and bye credit                                                     | `SITOUT-1..4`, `SITOUT-TEAMS-1/2` | `swiss-pairs-mp-odd-round1`, `swiss-teams-odd-round1`                               |
| Absent pairs: AVE− / AVE+ vs Remove, empty seats never ranked              | `ABSENT-1..8`                     | `mp-withdrawn`, `mp-empty-seat-running-late`, `mp-late-arrived`                     |
| Swiss half matches (scoring)                                               | `HALFMATCH-1..3`                  | `swiss-pairs-mp-odd-round1`, `swiss-pairs-xmip-odd-round1`                          |
| Delete game                                                                | `DEL-1..3`                        | `mp-in-progress`                                                                    |

## Export Game

| Area                                                                     | Checks                      | Script                      |
| ------------------------------------------------------------------------ | --------------------------- | --------------------------- |
| Finalise blocked until all results are in; export list is finalised only | `EXP-1`, `EXP-2`, `EXP-2a`  | `mp-in-progress`            |
| Finalise, read-only lock, completed-game redirect                        | `EXP-3`, `EXP-4`, `EXP-4a`  | `mp-all-played`             |
| Player export: USEBIO and PBN, no-deals message                          | `EXP-5`, `EXP-6`, `EXP-6a`  | `mp-all-played`             |
| Director export: PBN with deals, tournament level                        | `EXP-6b`, `EXP-7`, `EXP-7a` | `mp-all-played`             |
| Absent boards and export completeness                                    | `EXP-8`, `EXP-9`            | `mp-withdrawn`              |
| Reopen                                                                   | `EXP-10`, `EXP-10a`         | any finalised game          |
| Swiss bye in the file                                                    | `EXP-11`                    | `swiss-pairs-mp-odd-round1` |
| Teams file                                                               | `EXP-12`                    | `teams-imp-vp-all-played`   |
| Substituted seat in the file                                             | `SUB-USEBIO-1`              | `mp-substituted-all-played` |
| BridgeWebs and EBU upload (optional, needs credentials)                  | `EXP-BW-1`, `EXP-EBU-1`     | any finalised game          |

## Display Game

| Area                                                                     | Checks                    | Script                                                                   |
| ------------------------------------------------------------------------ | ------------------------- | ------------------------------------------------------------------------ |
| Display list and Display Menu                                            | `DISP-1..2a`              | `mp-in-progress`                                                         |
| Matchpoints leaderboard: two-winner Mitchell, percentage and matchpoints | `MP-1..6`                 | `mp-in-progress`, `mp-all-played`                                        |
| Matchpoints leaderboard: one-winner Howell                               | `MP-9..11`                | `mp-howell-all-played`                                                   |
| Live recompute                                                           | `DISP-4`, `MP-12/13`      | `mp-in-progress`                                                         |
| Cross-IMP leaderboard                                                    | `XIMP-1..5`, `XIMP-8/9`   | `xmip-all-played`, `xmip-in-progress`                                    |
| Teams: IMP (VP), IMP (aggregate), Board-a-Match, Point-a-Board           | `TEAM-1..16`              | `teams-*-all-played`                                                     |
| Swiss Pairs (MP, XIMP) and Swiss Teams leaderboards                      | `SWISS-1..3`, `SWISS-20`  | `swiss-pairs-mp-round1`, `swiss-pairs-xmip-round1`, `swiss-teams-round1` |
| Timer screen: colours, warning, move, break, pause                       | `DISP-5..9`               | `mp-timer-running`                                                       |
| More than one section: cycling, per-section timers, combined ranking off | `SEC-4`, `SEC-6`, `SEC-7` | `mp-two-sections`, `mp-two-sections-no-combined`                         |

## Settings (not a game category)

| Area                        | Checks       |
| --------------------------- | ------------ |
| Admin unlock                | `SET-1..4`   |
| WiFi                        | `SET-5..8`   |
| EBU club details            | `SET-9..10`  |
| BridgeWebs                  | `SET-11..12` |
| Cloud Backup (both states)  | `CLOUD-1..7` |
| Admin key update and logout | `SET-13..15` |

## Scoring methods

| Scoring method                   | Internal id      | Movement          | Display file check | Script                            |
| -------------------------------- | ---------------- | ----------------- | ------------------ | --------------------------------- |
| Pairs · Matchpoints (two-winner) | `MP`             | standard Mitchell | `MP-1..6`          | `mp-in-progress`, `mp-all-played` |
| Pairs · Matchpoints (one-winner) | `MP`             | Howell            | `MP-9..11`         | `mp-howell-all-played`            |
| Pairs · Cross-IMPs               | `XIMP`           | Mitchell          | `XIMP-1..9`        | `xmip-all-played`                 |
| Teams · IMP (Victory Points)     | `IMP_VP`         | American Whist    | `TEAM-1..5`        | `teams-imp-vp-all-played`         |
| Teams · IMP (aggregate)          | `IMP`            | American Whist    | `TEAM-6..8`        | `teams-imp-agg-all-played`        |
| Teams · Board-a-Match            | `BAM`            | American Whist    | `TEAM-9..11`       | `teams-bam-all-played`            |
| Teams · Point-a-Board            | `PAB`            | American Whist    | `TEAM-12..13`      | `teams-pab-all-played`            |
| Swiss Pairs · MP→VP              | `MP` (SWISS)     | Swiss Pairs       | `SWISS-1..2`       | `swiss-pairs-mp-round1`           |
| Swiss Pairs · XIMP→VP            | `XIMP` (SWISS)   | Swiss Pairs       | `SWISS-3`          | `swiss-pairs-xmip-round1`         |
| Swiss Teams · IMP(VP)            | `IMP_VP` (SWISS) | Swiss Teams       | `SWISS-20`         | `swiss-teams-round1`              |

## Known gaps and out of scope

- **Accessibility (WCAG):** needs assistive technology and expert review. Not covered.
- **Arrow-switched Mitchell as its own script:** the scripts build a standard
  (two-winner) Mitchell, and the one-winner path is covered with a Howell.
- **Appliance update flow** (receiving software updates): a subscription and ops
  feature outside the in-app functional surface.
- **Board played the wrong way round (mark and clear):** automated only, by the
  journey `played-reversed` and the `*-seat-swap` service integration tests.
- **Third-party services:** BridgeWebs and EBU upload (`EXP-BW-1`, `EXP-EBU-1`) need
  real or sandbox credentials. The automated journeys cover them against local
  stand-ins.
- **A Swiss game with several rounds drawn and part-played:** the scripts build
  round 1 only, because later rounds are drawn live. The checks that need more
  (`RULE-H`, `SWISS-15/16`, `EXP-11`) say how to draw them.
