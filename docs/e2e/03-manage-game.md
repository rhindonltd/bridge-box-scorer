# 03 — Manage Game

The director's side of a game that has started: the **Manage Game Menu**, sharing
director access, **Travellers**, director **rulings** (override, adjusted score,
weighted score, cancel, voids, board not played, mismatch), **Deals** (including
PBN import), the **Swiss draw**, the **Timer** controls, the **Pairs** and
**Teams** screens (withdrawals, late arrivals, reinstating, moving a pair to a
new device), how a missed or substituted board is **scored**, and **Delete
Game**. **Finalise Game** and the exports are in
[04 — Export Game](04-export-game.md). Setting a game up before the start is in
[01 — Create Game](01-create-game.md).

**Devices:** DIRECTOR, plus player devices where a section says so. A DISPLAY
device is useful for the leaderboard checks.
**Before you start:** the environment checks `ENV-1..5` in the [README](README.md) pass.

## How to set up each section

Each section starts with a **Setup** line naming a script. Run it **before** the
section, plant the **director token** it prints on the DIRECTOR device (see
[README → Plant a token](README.md#plant-a-token)), then open **Manage Game → the
event**. Plant player tokens only where a section says so. Running a script again
builds a **new** game with the time in its name; pick the newest.

**Where things are:** "**Travellers → Board N**", "**Pairs**", "**Timer**" and the
rest are buttons on the **Manage Game Menu**. "**Leaderboard**" means **Display
Game → the game → Leaderboard** on the DIRECTOR or a separate DISPLAY device
([05 — Display Game](05-display-game.md)). For a Matchpoints game choose
**Matchpoints** at "Show standings as" to see the "/ top" figures. A game with
every result in is not listed under **Display Game**, so open it by address:
`http://<box address>/game/<gameId>/display`. Every script prints the id.

| Script                                                                         | Game it builds                                                            | Used in                                 |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------- | --------------------------------------- |
| [`mp-in-progress.sh`](scripts/mp-in-progress.sh)                               | Matchpoints, rounds 1–2 played.                                           | 1, 2, 3, 15                             |
| [`mp-all-played.sh`](scripts/mp-all-played.sh)                                 | Matchpoints, every board played, hand entry on.                           | 4 (RULE-A..D, RULE-16), 5, 14 (AVEUP)   |
| [`xmip-all-played.sh`](scripts/xmip-all-played.sh)                             | Cross-IMPs, every board played.                                           | 3 (XIMP-6/7), 14 (AVEUP-IMP-1)          |
| [`swiss-pairs-mp-round1.sh`](scripts/swiss-pairs-mp-round1.sh)                 | Swiss Pairs, round 1 played, timer set.                                   | 4 (RULE-E, RULE-H), 6a, 7a, 13 (GATE-3) |
| [`swiss-pairs-mp-nothing-played.sh`](scripts/swiss-pairs-mp-nothing-played.sh) | Swiss Pairs, nothing played.                                              | 6a (SWISS-5)                            |
| [`swiss-pairs-mp-odd-round1.sh`](scripts/swiss-pairs-mp-odd-round1.sh)         | Swiss Pairs, 7 pairs, round 1 played with a bye, plan Bye / Half / Bye.   | 6b, 14 (SITOUT, HALFMATCH)              |
| [`swiss-pairs-xmip-odd-round1.sh`](scripts/swiss-pairs-xmip-odd-round1.sh)     | As above, Cross-IMPs.                                                     | 14 (SITOUT-2, HALFMATCH-1)              |
| [`swiss-teams-round1.sh`](scripts/swiss-teams-round1.sh)                       | Swiss Teams, 4 teams, round 1 played.                                     | 4 (RULE-27), 6c                         |
| [`swiss-teams-odd-round1.sh`](scripts/swiss-teams-odd-round1.sh)               | Swiss Teams, 5 teams, round 1 played with a bye; plan Bye / Short / Long. | 6c, 14 (SITOUT-TEAMS-1)                 |
| [`teams-imp-vp-round1.sh`](scripts/teams-imp-vp-round1.sh)                     | Teams IMP (VP), 5 teams, round 1 played.                                  | 4 (RULE-F, RULE-G), 12 (SUB-13), 13     |
| [`teams-bam-round1.sh`](scripts/teams-bam-round1.sh)                           | Teams Board-a-Match, round 1 played.                                      | 4 (RULE-20)                             |
| [`mp-timer-running.sh`](scripts/mp-timer-running.sh)                           | Started, nothing played, timer set and paused.                            | 7                                       |
| [`mp-round1-played.sh`](scripts/mp-round1-played.sh)                           | Round 1 played, everyone Active.                                          | 8 (PAIRS-9), 9                          |
| [`mp-withdrawn.sh`](scripts/mp-withdrawn.sh)                                   | A1NS withdrew from round 3.                                               | 8 (PAIRS-2..6), 10, 11, 14 (ABSENT)     |
| [`xmip-withdrawn.sh`](scripts/xmip-withdrawn.sh)                               | As above, Cross-IMPs.                                                     | 10 (AVE-9), 14 (ABSENT-1)               |
| [`mp-empty-seat-running-late.sh`](scripts/mp-empty-seat-running-late.sh)       | A3EW empty and Expected late.                                             | 8a, 14 (ABSENT-6)                       |
| [`mp-late-arrived.sh`](scripts/mp-late-arrived.sh)                             | A3EW arrived late in round 2.                                             | 8b, 14 (ABSENT-7)                       |
| [`mp-substituted.sh`](scripts/mp-substituted.sh)                               | Seat A2NS handed over; round 3 to play.                                   | 12                                      |
| [`mp-two-sections.sh`](scripts/mp-two-sections.sh)                             | Two sections, timer set for each.                                         | 7 (SEC-5), 8 (PAIRS-8)                  |
| [`mp-withdrawn-removed.sh`](scripts/mp-withdrawn-removed.sh)                   | A1NS withdrew; its missed boards set to Remove.                           | 14 (NEUBERG)                            |

---

## 1. The Manage Game Menu and finding a game (DIRECTOR)

**Setup:** `mp-in-progress.sh`.

| Check    | Step                                                                      | Expected                                                                                                                                                                                                                                               | Actual | Comments |
| -------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ | -------- |
| ☐ MGMT-1 | Plant the director token. Home → **Manage Game**.                         | The event is listed (started and not finalised).                                                                                                                                                                                                       |        |          |
| ☐ MGMT-2 | Tap the event.                                                            | The **Manage Game Menu**: **Travellers**, **Deals**, **Movement**, **Timer**, **Pairs**, **Finalise Game** and a red **Delete Game**. No **Set Up Game**, **Share Director Access** or **Review Mismatches** (the last only appears in a Swiss event). |        |          |
| ☐ MGMT-3 | Tap each button in turn, going back between them.                         | Each opens its page. The back arrow returns to the menu, and the menu's back arrow returns to the main menu.                                                                                                                                           |        |          |
| ☐ MGMT-4 | On a **device with no director token**, open **Manage Game →** the event. | The **Claim Director Code** screen appears instead of the menu (`SHARE-2`).                                                                                                                                                                            |        |          |
| ☐ MGMT-5 | Teams game (`teams-imp-vp-round1.sh`): open the **Manage Game Menu**.     | **Teams** is shown instead of **Pairs**.                                                                                                                                                                                                               |        |          |
| ☐ MGMT-6 | Swiss game (`swiss-pairs-mp-round1.sh`): open the **Manage Game Menu**.   | **Review Mismatches** is listed as well (`RULE-27a`).                                                                                                                                                                                                  |        |          |

---

## 2. Sharing director access

**Setup:** `mp-in-progress.sh`. DIRECTOR plus a second device. For `SHARE-4a..4e`
you also need a third device with no token.

| Check      | Step                                                                                                                                                                                                      | Expected                                                                                                                                                                           | Actual | Comments |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ SHARE-1  | Header menu (hamburger) → **Share Director Access**.                                                                                                                                                      | A 6-character **share code** with a countdown ("Expires in m:ss"). The back arrow returns to the page you came from.                                                               |        |          |
| ☐ SHARE-2  | On a **second** device: **Manage Game → the game** (or **Create Game → Not started yet → the game** if it hasn't started yet).                                                                            | Because this device isn't a director yet, the **Claim Director Code** screen appears.                                                                                              |        |          |
| ☐ SHARE-3  | Enter the code → **Claim Access**.                                                                                                                                                                        | The second device gains full director access (the Manage Game Menu, or the setup screens for a game not started yet).                                                              |        |          |
| ☐ SHARE-4  | On a fresh attempt, enter a **bogus** code.                                                                                                                                                               | Rejected ("That isn't a valid share code or the admin key."). No access is granted.                                                                                                |        |          |
| ☐ SHARE-4a | **Lost director device:** on a third device (no director token), open the game from **Manage Game** and enter the Bridge Box's **admin key** (from the device label or Settings) instead of a share code. | That device becomes a director and lands on the Manage Game Menu.                                                                                                                  |        |          |
| ☐ SHARE-4b | Repeat SHARE-4a for a game that hasn't started, from **Create Game → the game**.                                                                                                                          | That device becomes a director and lands on the game's setup screens.                                                                                                              |        |          |
| ☐ SHARE-4c | **Alerts:** keep the original director's device open while SHARE-4a happens. Seat the third device at a table first if you want its name shown.                                                           | The original director sees a **Security alert** popup naming the game, "using the admin key", and the third device's pair and table. The third device shows no alert about itself. |        |          |
| ☐ SHARE-4d | On another device enter three wrong codes on the Become Director screen within 2 minutes, then a fourth.                                                                                                  | The director sees "made 3 failed attempts…" (naming the device's seat if it has one). The fourth attempt says "Too many attempts. Try again in 5 minutes."                         |        |          |
| ☐ SHARE-4e | Unlock **Settings** on a device that isn't a director.                                                                                                                                                    | Every director device shows "…unlocked this Bridge Box's Settings using the admin key." Dismiss it; reload; it doesn't come back.                                                  |        |          |
| ☐ SHARE-5  | On the first device, tap **Generate New Code**.                                                                                                                                                           | A new code replaces the old one. The old code no longer works.                                                                                                                     |        |          |
| ☐ SHARE-6  | Let a code's countdown **expire**, then try to claim it.                                                                                                                                                  | Rejected (expired).                                                                                                                                                                |        |          |
| ☐ SHARE-7  | **Where it lives:** open the Manage Game Menu body.                                                                                                                                                       | **No** "Share Director Access" button there.                                                                                                                                       |        |          |
| ☐ SHARE-8  | Open the header **Menu** on a manage screen (for example **Travellers**) and on a **play** screen on a director device. (During setup it is a button on the **Set Up Game** menu instead.)                | **Share Director Access** is in each. On a **player-only** device's play Menu it is **not** offered.                                                                               |        |          |
| ☐ SHARE-9  | From **Travellers**, choose **Share Director Access**, then tap the **back arrow**.                                                                                                                       | Returns to **Travellers**, not the manage menu. Repeat from a play screen: back returns to that play screen.                                                                       |        |          |
| ☐ SHARE-10 | Open the share screen directly by address (`/game/<id>/manage/share-access`) in a fresh tab, then tap back.                                                                                               | Falls back to the **Manage Game Menu**.                                                                                                                                            |        |          |

> The seeding script plants a director token directly, so you don't need the
> share flow to get director access for a seeded game. `SHARE-*` still verifies
> the share and claim path itself.

---

## 3. Travellers

**Setup:** `mp-in-progress.sh` for `TRAV-*` and `MP-7/8`. `xmip-all-played.sh` for
`XIMP-6/7`. For `RES-3` and `TRAV-3` you also want a player device.

| Check    | Step                                                                                                              | Expected                                                                                                  | Actual | Comments |
| -------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ TRAV-1 | **Manage Game Menu → Travellers.**                                                                                | A list of the event's boards.                                                                             |        |          |
| ☐ TRAV-2 | Pick a board that has been played.                                                                                | The traveller: one line per table that played it.                                                         |        |          |
| ☐ MP-7   | Read a line on a **Matchpoints** traveller.                                                                       | Each line shows the pairs, the contract, the score, and that board's **matchpoints / top** for each pair. |        |          |
| ☐ MP-8   | Pick a board where two pairs got the **same** score.                                                              | They share the **same** matchpoints on that board (a tie splits the matchpoints).                         |        |          |
| ☐ XIMP-6 | On `xmip-all-played.sh`, open a **traveller** for a board.                                                        | Each line shows the result and score and that pair's **IMPs vs the field average** on the board.          |        |          |
| ☐ XIMP-7 | On a board, confirm a result **better than the field** shows **positive** IMPs and a worse one **negative**.      | Signs are correct, and the field roughly averages to zero.                                                |        |          |
| ☐ TRAV-3 | Put a player device and the DIRECTOR on the same board's traveller. Override a result on the DIRECTOR (`RULE-A`). | The player's traveller updates **live**, without a refresh (`RULE-3`).                                    |        |          |

---

## 4. Director rulings

Every ruling is reached the same way: **Manage Game Menu → Travellers → pick a
board → tap a result row → the director contract wizard opens** (marked
"Director"). Its first screen, **Adjust Result**, is the hub that routes to each
ruling. All rulings recompute the leaderboard and traveller **live** on every
device.

| Ruling                            | Offered for     | Setup script                             |
| --------------------------------- | --------------- | ---------------------------------------- |
| Override / played contract        | every game      | `mp-all-played.sh`                       |
| Adjusted score                    | every game      | `mp-all-played.sh`                       |
| Weighted score                    | every game      | `mp-all-played.sh`                       |
| Cancel / foul board (§3.3.2)      | every game      | `mp-all-played.sh`                       |
| Void match, pairs (§3.3.8)        | Swiss **Pairs** | `swiss-pairs-mp-round1.sh`               |
| Void match, teams (§3.3.6/§3.3.9) | **Teams**       | `teams-imp-vp-round1.sh`                 |
| Board not played, teams (§3.3.7)  | **Teams**       | `teams-imp-vp-round1.sh`                 |
| Mismatch (§3.5)                   | any **Swiss**   | `swiss-pairs-mp-round1.sh` + a live draw |

### RULE-A. Override a result

**Setup:** `mp-all-played.sh`.

| Check    | Step                                                                                                     | Expected                                                                           | Actual | Comments |
| -------- | -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ------ | -------- |
| ☐ RULE-1 | Travellers → a board with results → tap a result row.                                                    | The director wizard opens at the **Adjust Result** hub.                            |        |          |
| ☐ RULE-2 | Tap **Enter Contract**, enter a **different** contract/result, reach **Confirm**, tap **Submit**.        | Saves. The traveller row updates to the new result and the leaderboard recomputes. |        |          |
| ☐ RULE-3 | On a **player device** viewing that board's traveller, confirm the corrected result appears **live**.    | Updates without a refresh.                                                         |        |          |
| ☐ RULE-4 | **Pass Out / Not Played override:** repeat, choosing **Pass Out** (or **Not Played**) at the Level step. | Saved as "Pass Out" / "Not Played".                                                |        |          |

### RULE-B. Adjusted score

**Setup:** `mp-all-played.sh`.

| Check     | Step                                                                           | Expected                                                                                                                                                                                                          | Actual | Comments |
| --------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ RULE-5  | Open the wizard on a board row → **Adjusted Score**.                           | Presets (for example **AVE (50/50)**, **AVE+ / AVE− (60/40)**) and a **Custom** option.                                                                                                                           |        |          |
| ☐ RULE-6  | Pick **AVE+ / AVE− (60/40)** (or Custom NS 60 / EW 40) → **Submit**.           | Saved as an adjusted result. The traveller shows an **AVE-type** score (for example `A60/40`).                                                                                                                    |        |          |
| ☐ RULE-7  | Open the **Leaderboard**.                                                      | The two pairs' standings reflect the adjusted split. (On MP, an **exact** AVE+/AVE− is further uplifted in the standings: see `AVEUP-1` in section 13.)                                                           |        |          |
| ☐ RULE-7a | **MP:** on the same board's traveller, read the **real** results' matchpoints. | Each real line's matchpoints lie between **0 and the board top**: the top real score gets exactly the top. An adjusted line on the board must never push a real result above the top, or its opponent below zero. |        |          |

### RULE-C. Weighted score

**Setup:** `mp-all-played.sh`.

| Check     | Step                                                                                                                 | Expected                                                                                                 | Actual | Comments |
| --------- | -------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ RULE-8  | Open the wizard → **Weighted Score**.                                                                                | A screen to enter **weighted components** (contracts and weights).                                       |        |          |
| ☐ RULE-9  | Enter two components with weights summing to 100% → **Submit**.                                                      | Saved. The traveller shows the weighted result and the leaderboard reflects the director's chosen split. |        |          |
| ☐ RULE-10 | Confirm the weighted board is **not** re-matchpointed or re-scaled against the field (the director's figure stands). | The weighted value is preserved in standings.                                                            |        |          |

### RULE-D. Cancel / foul board (§3.3.2)

**Setup:** `mp-all-played.sh`.

| Check     | Step                                                                                                                        | Expected                                                                     | Actual | Comments |
| --------- | --------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------ | -------- |
| ☐ RULE-11 | Open the wizard → **Cancel / Foul Board**.                                                                                  | The adjusted-score picker (a cancel carries an AVE-type split).              |        |          |
| ☐ RULE-12 | Pick a split (for example AVE 50/50) → **Submit**.                                                                          | The board flips to **CANCELLED** with the artificial `A<ns>/<ew>` score.     |        |          |
| ☐ RULE-13 | Confirm the **correctly played** copies of that board still score among themselves (a fouled copy doesn't poison the rest). | Other copies form a Neuberg-scaled sub-field: see `NEUBERG-*` in section 13. |        |          |

### RULE-E. Void match: Swiss Pairs (§3.3.8)

**Setup:** `swiss-pairs-mp-round1.sh`.

| Check     | Step                                                                                                        | Expected                                                                                                                                                                             | Actual | Comments |
| --------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ | -------- |
| ☐ RULE-14 | Open the wizard on a board row → confirm a **Void Match (Pairs)** branch is offered (only for Swiss Pairs). | The branch is present.                                                                                                                                                               |        |          |
| ☐ RULE-15 | Choose a cause (for example an offending side) → **Submit**.                                                | The whole table's match is voided. Each pair gets an **AVE+/AVE−/AVE** compensation per the cause, and the match is removed from the field the other pairs are matchpointed against. |        |          |
| ☐ RULE-16 | Open the wizard in a **non-Swiss pairs** game (`mp-all-played.sh`).                                         | The **Void Match (Pairs)** branch is **absent**.                                                                                                                                     |        |          |

### RULE-F. Void match: Teams (§3.3.6 / §3.3.9)

**Setup:** `teams-imp-vp-round1.sh`.

| Check     | Step                                                              | Expected                                                                                                          | Actual | Comments |
| --------- | ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ RULE-17 | Open the wizard → **Void Match (Teams)**.                         | Cause options: a **standard** seating void and the **short** (§3.3.9) causes (offender NS / EW / both / neither). |        |          |
| ☐ RULE-18 | Choose the **standard** cause → **Submit**.                       | The match scores as a ruling **VP** (flat 40/60) instead of a margin → VP. The leaderboard updates.               |        |          |
| ☐ RULE-19 | On another match, choose a **short-offender** cause → **Submit**. | The §3.3.9 half-board AVE+/AVE− split is applied. The offending team gets the lower VP.                           |        |          |
| ☐ RULE-20 | On `teams-bam-round1.sh`, open the void wizard.                   | A **board-comparison** teams game phrases the void in **board-win** terms, not VP.                                |        |          |

### RULE-G. Board not played: Teams (§3.3.7)

**Setup:** `teams-imp-vp-round1.sh`.

| Check     | Step                                                                                                | Expected                                                                                                                | Actual | Comments |
| --------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ RULE-21 | Open the wizard → **Board Not Played (Teams)**.                                                     | A **fault** picker (EW at fault / NS at fault / neither / both).                                                        |        |          |
| ☐ RULE-22 | Choose **EW at fault** → **Submit**.                                                                | The board is removed. The non-offending side (NS) gets a **+3 IMP** indemnity (NS at fault → −3; neither/both → 0 net). |        |          |
| ☐ RULE-23 | Confirm the removed board contributes the ±3 IMP swing to the team totals (not a table comparison). | The teams IMP total moves by ±3.                                                                                        |        |          |

### RULE-H. Mismatch (§3.5)

A §3.5 mismatch is when a **retroactive** score change on an earlier round means a
later round's committed draw no longer matches what the corrected standings
would have produced: a pair or team ended up against opponents of the wrong
strength.

**Setup:** `swiss-pairs-mp-round1.sh` (4 tables, 3 rounds). Then, on the Movement
screen, draw round 2 (`SWISS-7`, `SWISS-13` in section 6), play some of it, go
back and **override** a round-1 result enough to reshuffle the round-1 standings.

| Check      | Step                                                                                                                                                    | Expected                                                                                                                                                                                         | Actual | Comments |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ | -------- |
| ☐ RULE-24  | After the retroactive change, open the wizard on an affected board row → confirm a **Mismatch (Swiss)** branch is offered.                              | The branch is present (Swiss only).                                                                                                                                                              |        |          |
| ☐ RULE-25  | Confirm the detection only flags a round where the **correct** opponent differs AND the two candidate opponents' current VPs differ by **more than 5**. | Below-threshold differences are not flagged.                                                                                                                                                     |        |          |
| ☐ RULE-26  | Enter a mismatch ruling (side / direction / fault) → **Submit**.                                                                                        | Only the **mismatched side's** round VP is adjusted (§3.5.2 one-sided). The boards themselves stay real and in the field.                                                                        |        |          |
| ☐ RULE-27  | On `swiss-teams-round1.sh` (after drawing round 2 and changing a round-1 result), open the mismatch branch.                                             | A **teams** Swiss game offers the same branch with sides labelled as **teams**.                                                                                                                  |        |          |
| ☐ RULE-27a | Before any correction, Manage Game Menu → **Review Mismatches**.                                                                                        | Shown for Swiss only. It says **No mismatches to review**.                                                                                                                                       |        |          |
| ☐ RULE-27b | After the retroactive change, open **Review Mismatches**.                                                                                               | A card per affected pair/team: round, table, the opponent met and the corrected one with their current VP, **stronger/weaker**, and the gap (> 5). Both pairs of one table can each have a card. |        |          |
| ☐ RULE-27c | On a **stronger opponent** card tap **Apply — not their fault**.                                                                                        | That pair's round VP becomes 5 + ¾ × actual, rounded up to 0.5 (10 → 12.5). No other pair's VP moves. The card goes.                                                                             |        |          |
| ☐ RULE-27d | Reopen **Review Mismatches**.                                                                                                                           | Every **other** card is still listed, including that pair's own opponent's. The ruled pair is not.                                                                                               |        |          |
| ☐ RULE-27e | On the opponent's (**weaker opponent**) card tap **Apply — their own fault**.                                                                           | Its round VP is docked a quarter above 5, rounded up (10 → 9). The first pair's 12.5 still stands.                                                                                               |        |          |
| ☐ RULE-27f | Tap **Not a mismatch** on another card, then reopen the review.                                                                                         | No score changes. The dismissed card is listed again (dismissing is not recorded).                                                                                                               |        |          |

---

## 5. Deals

**Setup:** `mp-all-played.sh` (it has **Allow Hand Entry** on).

| Check     | Step                                                       | Expected                                                                          | Actual | Comments |
| --------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------- | ------ | -------- |
| ☐ RULE-28 | Manage Game Menu → **Deals** → **Select Board** → a board. | Deal entry with direction tabs (North / East / South / West), each "{count}/13".  |        |          |
| ☐ RULE-29 | Lay out all four hands (52 cards).                         | **Save deal** becomes available.                                                  |        |          |
| ☐ RULE-30 | Tap **Save deal**.                                         | Saved. A **Show hand** button now appears on that board's traveller for everyone. |        |          |

### Import deals from a PBN file

Hands from a dealing machine (Duplimate) arrive as a `.pbn` file on the director's
own phone or tablet (email, AirDrop, cloud drive). Importing replaces any hands
already entered for the same boards, including ones players entered. Only the
hands are read.

**Setup:** `mp-all-played.sh`. You need a PBN file covering the event's boards
(a machine file with or without `[Board]` tags). To get a sample, run
`npm run pbn-samples` in the repository root: it writes `pbn-samples/sample.pbn`
with three boards. Copy it to the director's device. Ideally enter one board's
hand by hand first (`RULE-28..30`), to see it replaced.

| Check     | Step                                                                                                                                                         | Expected                                                                                                                                                                                                                                      | Actual | Comments |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ RULE-31 | Manage Game Menu → **Deals** → tap **Import from PBN file**.                                                                                                 | **Import PBN** page with the warning "Importing replaces any hands already entered for the same boards." at the top, a **From a file** / **Paste text** toggle (**From a file** selected) and a **PBN file** chooser. **Import** is disabled. |        |          |
| ☐ RULE-32 | Choose the `.pbn` file.                                                                                                                                      | "Loaded {file name}" appears, then a preview: "{n} boards found, {m} missing".                                                                                                                                                                |        |          |
| ☐ RULE-33 | Use a file that has extra boards, a board missing, and one damaged deal (for example a hand shown as `-`).                                                   | The preview lists "Event boards not in the file", "Not in this event, so skipped", and a red line for the damaged board ("Deal is incomplete…"). The valid boards are still counted.                                                          |        |          |
| ☐ RULE-34 | Clear the file and paste the PBN text instead.                                                                                                               | The same preview appears for the pasted text.                                                                                                                                                                                                 |        |          |
| ☐ RULE-35 | Tap **Import {n} boards**.                                                                                                                                   | A "{n} boards imported" confirmation. Tap **Done** to return to the Manage Game Menu.                                                                                                                                                         |        |          |
| ☐ RULE-36 | On a player device already showing a board that was imported (open its traveller, header **Menu**).                                                          | A **Deal** option is there without a refresh and shows the imported hands. A board that had a player-entered hand now shows the imported one.                                                                                                 |        |          |
| ☐ RULE-37 | Load a file where every board is outside the event. Then, with a good file loaded, switch the director's device off the Bridge Box Wi-Fi and tap **Import**. | With nothing usable, **Import** stays disabled. When the connection is lost, an error appears, nothing is imported, and the loaded text is kept so the import can be retried once reconnected.                                                |        |          |

---

## 6. The Swiss draw (Movement screen)

Swiss movements are **drawn round by round**: only round 1 is materialised at
start, and each later round is drawn by the director from the current standings
on the **Movement** screen. Drawing shows a **review** page of the proposed
seating or matches (with names) that the director can inspect, and for Swiss
Pairs edit, before committing. **OK** commits. **Cancel** discards.

### 6a. Draw Next Round, Swiss Pairs

**Setup:** `swiss-pairs-mp-nothing-played.sh` for `SWISS-5` only. Then
`swiss-pairs-mp-round1.sh` (4 tables, 3 rounds, round 1 played) for the rest.
Plant a player token on one device to prove the commit reaches players (`SWISS-8`).

| Check      | Step                                                                                                                          | Expected                                                                                                                                                       | Actual | Comments |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ SWISS-4  | **Movement** screen. Note the per-round **Played** column (played / total, colour-coded: green = all in, yellow = partial).   | Progress is visible so outstanding rounds are obvious.                                                                                                         |        |          |
| ☐ SWISS-5  | On `swiss-pairs-mp-nothing-played.sh` (round 1 not yet played), look at **Draw Next Round**.                                  | The button is **disabled** with "Waiting for all results in the current round."                                                                                |        |          |
| ☐ SWISS-6  | On `swiss-pairs-mp-round1.sh`, confirm **Draw Next Round** is **enabled**.                                                    | The button is enabled.                                                                                                                                         |        |          |
| ☐ SWISS-7  | Tap **Draw Next Round**.                                                                                                      | A **review** page: each table with the two pairs' **names** for the proposed round 2, plus the **sit-out** pair if the field is odd. Nothing is committed yet. |        |          |
| ☐ SWISS-8  | On a **player device**, confirm it has **not** moved to round 2.                                                              | Players are still on round 1 or waiting: the draw isn't committed.                                                                                             |        |          |
| ☐ SWISS-9  | On the review page, tap one pair then another.                                                                                | They **swap** seats and the display updates.                                                                                                                   |        |          |
| ☐ SWISS-10 | If there's a sit-out (use `swiss-pairs-mp-odd-round1.sh`): tap a seated pair, then the **sit-out** slot.                      | That pair takes the **bye**. The benched pair takes the vacated seat.                                                                                          |        |          |
| ☐ SWISS-11 | Make an edit that **repeats** an earlier-round pairing.                                                                       | A **warning** appears (for example "a pairing repeats an earlier-round opponent") but does **not** block you.                                                  |        |          |
| ☐ SWISS-12 | Tap **Cancel**.                                                                                                               | The review closes with **nothing saved**. You are back on Movement and can draw again.                                                                         |        |          |
| ☐ SWISS-13 | Tap **Draw Next Round** again, then **OK**.                                                                                   | Committed: a "Round 2 drawn." confirmation. The new seating appears on **every** device.                                                                       |        |          |
| ☐ SWISS-14 | Verify the committed seating matches exactly what the review showed (including any swaps or bye change you kept).             | Live round = reviewed seating.                                                                                                                                 |        |          |
| ☐ SWISS-15 | Play round 2, then draw round 3 the same way.                                                                                 | Each round previews then commits on OK.                                                                                                                        |        |          |
| ☐ SWISS-16 | After the final configured round (round 3), confirm **Draw Next Round** reports the event is complete.                        | "All rounds have already been drawn."                                                                                                                          |        |          |
| ☐ SWISS-S1 | **Stationary pairs:** on the **Pairs** screen of `swiss-pairs-mp-round1.sh` mark a pair stationary, then draw the next round. | The stationary pair keeps its round-1 table and direction in the new draw.                                                                                     |        |          |

### 6b. Swiss Pairs: odd field, bye and half matches

**Setup:** `swiss-pairs-mp-odd-round1.sh`. It has 7 pairs (seat A4EW empty). The
odd-round plan is round 1 **Bye** (already played), round 2 **Half matches**,
round 3 **Bye**.

| Check      | Step                                                                                                                         | Expected                                                                                                                                                                           | Actual | Comments |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ SWISS-17 | Look at round 1 on the **Movement** screen, then play round 2 and draw round 3 (a **Bye** round).                            | One pair is shown as the **sit-out / bye** in each Bye round. It is credited, not blanked: see `SITOUT-1` in section 14.                                                           |        |          |
| ☐ SWISS-18 | **Draw Next Round** for round 2 (**Half matches**).                                                                          | Three pairs form a group: an **anchor** plays the full round in two halves against two opponents. The other two each play one half and are **compensated** for the half they miss. |        |          |
| ☐ SWISS-19 | (Setup rule, in [01 — Create Game](01-create-game.md) `SWSETUP-6`.) A one-table odd field rejects half matches at the start. | Blocked with "needs at least three pairs (two tables)".                                                                                                                            |        |          |

### 6c. Swiss Teams

**Setup:** `swiss-teams-round1.sh` (4 teams, 3 rounds, round 1 played). For the odd
field use `swiss-teams-odd-round1.sh` (5 teams, 4 rounds: **Bye**, **Short**, then
a **Long** triple over rounds 3 and 4).

| Check      | Step                                                                                                                          | Expected                                                                                                                                     | Actual | Comments |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ SWISS-21 | With round 1 complete, **Draw Next Round** on the Movement screen.                                                            | A **review** of the proposed **matches** (team names), plus any **bye** or **triple**.                                                       |        |          |
| ☐ SWISS-22 | Confirm the teams review is **read-only** (accept or redraw; no hand-editing of matches, unlike Swiss Pairs).                 | No swap controls. **OK** / **Cancel** only.                                                                                                  |        |          |
| ☐ SWISS-23 | Tap **Cancel**, then draw again and **OK**.                                                                                   | Committed. New matches appear on every device. Players' away pairs learn where to move.                                                      |        |          |
| ☐ SWISS-24 | **Odd team count** (`swiss-teams-odd-round1.sh`): confirm one team has a **bye** in round 1 (and in any later **Bye** round). | The bye team is shown and credited about 12 VP (`SITOUT-TEAMS-1`).                                                                           |        |          |
| ☐ SWISS-25 | On the same game, play out round 1 and draw round 2 (**Short**), then rounds 3 and 4 (**Long**).                              | Round 2 draws a **short triple** (a three-way within one round). Rounds 3 and 4 draw one **long triple** spread over both rounds, not a bye. |        |          |
| ☐ SWISS-26 | (Setup rule, in [01 — Create Game](01-create-game.md) `SWSETUP-7`.) An odd team count with no triple option errors clearly.   | "needs at least three teams — add a table, or switch to the bye option".                                                                     |        |          |

---

## 7. Timer controls while running (DIRECTOR)

**Setup:** `mp-timer-running.sh`. The timer is set to 30 s play, 15 s move, and a
60 s break after round 1. It starts **paused** at the top of round 1. Open
**Manage Game Menu → Timer**: the header reads "Timer Controls". Put a player
device and a DISPLAY device on the game ([05 — Display Game](05-display-game.md))
to see changes in step.

| Check      | Step                                                                                 | Expected                                                                                                                         | Actual | Comments |
| ---------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ TIMER-0  | Open **Timer**.                                                                      | **Status** reads **paused**, **Remaining** reads 00:30, **Round** 1. The button reads **Start**.                                 |        |          |
| ☐ TIMER-1  | Confirm the status panel shows **Status**, **Remaining**, **Round**, **Live End**.   | All present.                                                                                                                     |        |          |
| ☐ TIMER-1a | Tap **Start**.                                                                       | The countdown runs. **Status** reads **play** and the button reads **Pause**.                                                    |        |          |
| ☐ TIMER-2  | Tap **Pause**.                                                                       | The countdown stops. The display shows **PAUSED**. The button reads **Start**.                                                   |        |          |
| ☐ TIMER-3  | Tap **Start**.                                                                       | The countdown resumes. PAUSED clears. The button reads **Pause**.                                                                |        |          |
| ☐ TIMER-4  | Tap **+1m**.                                                                         | Remaining increases by 1 minute (the display updates too).                                                                       |        |          |
| ☐ TIMER-5  | Tap **−15s**.                                                                        | Remaining decreases by 15 seconds.                                                                                               |        |          |
| ☐ TIMER-6  | Tick **"Apply to all subsequent phases of this type"**, then **+1m**.                | Future phases of that type also shift (verify on the next phase).                                                                |        |          |
| ☐ TIMER-7  | Tap **Next ›**.                                                                      | Advances to the next phase.                                                                                                      |        |          |
| ☐ TIMER-8  | Tap **‹ Prev**.                                                                      | Goes back a phase.                                                                                                               |        |          |
| ☐ TIMER-9  | Confirm **every device** (players and display) shows the director's changes in step. | All screens stay synchronised.                                                                                                   |        |          |
| ☐ TIMER-9a | Let round 1's play phase run out.                                                    | The **60 s break** starts instead of the move phase (a break replaces the move gap after its round), then round 2's play starts. |        |          |
| ☐ SEC-5    | On `mp-two-sections.sh`, open **Timer** and look for a section selector.             | A selector chooses the section. Each section's timer is controlled independently.                                                |        |          |

### 7a. Swiss timer between rounds

**Setup:** `swiss-pairs-mp-round1.sh` (timer 30 s play, 15 s move, paused at round 1).

| Check      | Step                                                                                            | Expected                                                                                                                        | Actual | Comments |
| ---------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ TIMER-10 | Open **Timer**, tap **Start** and let the 30 s play phase end. Round 1 is already fully played. | The timer **waits** (it does not auto-advance into the next round's play): a Swiss timer parks between rounds pending the draw. |        |          |
| ☐ TIMER-11 | Commit the next round's draw (**Movement → Draw Next Round → OK**).                             | The new round's clock **starts** on commit, on every device.                                                                    |        |          |

---

## 8. The Pairs screen

The **Pairs** screen is the director's roster of a **Pairs** event (Matchpoints
or Cross-IMPs, and Swiss Pairs).

| Check     | Step                                                                                                                                                              | Expected                                                                                                                                                                                           | Actual | Comments |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ PAIRS-2 | **Setup:** `mp-withdrawn.sh`. Manage Game Menu → **Pairs**.                                                                                                       | A **Pairs** screen: "Every pair in the game. Tap a pair to withdraw or reinstate it, or to choose how a late, withdrawn or substituted pair's boards score."                                       |        |          |
| ☐ PAIRS-3 | Look at the layout.                                                                                                                                               | One card per seat, headed by the seat (**1NS**, **1EW**, **2NS**, …) in **table order, NS before EW**.                                                                                             |        |          |
| ☐ PAIRS-4 | Read each card's badge (top-right of the header strip).                                                                                                           | **1NS** shows red **Withdrawn**. Every other seat shows green **Active**.                                                                                                                          |        |          |
| ☐ PAIRS-5 | Read the line under 1NS's names.                                                                                                                                  | "Withdrew in round 3 — 3 boards not played".                                                                                                                                                       |        |          |
| ☐ PAIRS-6 | Note the small **chevron** on each card; tap a card, then tap it again.                                                                                           | It expands to show that pair's actions (chevron flips), then collapses.                                                                                                                            |        |          |
| ☐ PAIRS-7 | **Setup:** `mp-empty-seat-running-late.sh`. Open **Pairs**.                                                                                                       | **3EW** shows amber **Not arrived**, "Seat not filled", and "Not arrived yet — 9 boards unplayed" (every board the seat has, until a pair sits there).                                             |        |          |
| ☐ PAIRS-8 | **Setup:** `mp-two-sections.sh`. Open **Pairs**.                                                                                                                  | Pills **All / Section A / Section B** at the top. Each section is a grey card headed "Section A" / "Section B". Tapping **Section B** shows only B's seats. (With one section there are no pills.) |        |          |
| ☐ PAIRS-9 | **Setup:** `mp-round1-played.sh`. Keep **Pairs** open on the DIRECTOR while a player withdraws from their phone (`WD-1..4` in [02 — Join Game](02-join-game.md)). | The seat turns **Withdrawn** **without** refreshing the screen.                                                                                                                                    |        |          |

### 8a. Expected-late seats that stay empty

**Setup:** `mp-empty-seat-running-late.sh`. Rounds 1–2 are played except the boards
against A3EW.

| Check   | Step                                                            | Expected                                                                                                                                                 | Actual | Comments |
| ------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ RUN-3 | DIRECTOR: **Travellers → Board 7**.                             | Line **A3NS v A3EW** (round 1) shows **A60/40**: A3NS AVE+, the empty seat AVE−.                                                                         |        |          |
| ☐ RUN-4 | **Leaderboard**, **E/W** list.                                  | **No line for A3EW**: an empty seat is never ranked.                                                                                                     |        |          |
| ☐ RUN-5 | DIRECTOR: **Pairs** → **3EW** → **Missed boards** → **Remove**. | Helper text: "The boards are taken out of the movement; its opponents are scored as if they sat out." It **saves immediately**; there is no Save button. |        |          |
| ☐ RUN-6 | **Travellers → Board 7**.                                       | The **A3NS v A3EW** line has **gone**.                                                                                                                   |        |          |
| ☐ RUN-7 | **Leaderboard** (Matchpoints view).                             | A3NS is now scored over **one round fewer** (its "/ top" figure drops), with no AVE+ credit.                                                             |        |          |
| ☐ RUN-8 | Switch **Missed boards** back to **AVE− / AVE+**.               | The traveller line and the credit return. Helper text: "Its opponents get AVE+ on each board they can't play."                                           |        |          |

### 8b. A late arrival, seen by the director

**Setup:** `mp-late-arrived.sh`. A3EW arrived in round 2. For `LATE-4` and `LATE-7`
continue from the live arrival in [02 — Join Game](02-join-game.md) §9b.

| Check     | Step                                                   | Expected                                                                                                                       | Actual | Comments |
| --------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------ | ------ | -------- |
| ☐ LATE-4  | After a live late arrival, tap **3EW** on **Pairs**.   | Only the **Missed boards** choice, carrying over whatever was set for the empty seat.                                          |        |          |
| ☐ LATE-7  | After the live late arrival, **Travellers → Board 7**. | **A3NS v A3EW** (round 1) still shows **A60/40**: the late pair is AVE− and A3NS is AVE+.                                      |        |          |
| ☐ LATE-8  | On `mp-late-arrived.sh`, DIRECTOR **Pairs**.           | **3EW** shows **Late**, "Arrived in round 2 — 3 boards missed".                                                                |        |          |
| ☐ LATE-10 | **Leaderboard**.                                       | A3EW is **ranked**: a late pair keeps its standing. It is scored on its real round-2 boards plus the AVE− boards from round 1. |        |          |
| ☐ LATE-11 | **Pairs → 3EW → Remove**, then **Leaderboard**.        | A3EW and A3NS are now scored over one round fewer. Boards 7–9's A3NS v A3EW line disappears from the traveller.                |        |          |

---

## 9. Withdrawing a pair as the director

For when a pair walks out and takes its device with it.

**Setup:** `mp-round1-played.sh`. Plant the **A1NS** and **A3EW** player tokens on two
devices, and the director token on the DIRECTOR device.

| Check   | Step                                                                       | Expected                                                                                                                          | Actual | Comments |
| ------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ WDD-1 | DIRECTOR **Pairs** → tap **1NS**.                                          | A red **Withdraw this pair** button.                                                                                              |        |          |
| ☐ WDD-2 | Tap it.                                                                    | "Withdraw? They won't play any more boards from the round they're on." with **Cancel** / **Confirm**. **Cancel** changes nothing. |        |          |
| ☐ WDD-3 | **Withdraw this pair → Confirm**.                                          | **1NS** becomes **Withdrawn** (round 2, 6 boards not played).                                                                     |        |          |
| ☐ WDD-4 | On the A1NS device, open **Join Game →** the event.                        | The **seat picker**: the device's token was retired when the pair was withdrawn.                                                  |        |          |
| ☐ WDD-5 | Opponent device (A3EW).                                                    | Moved on to round 3 without a reload, as in `WD-6`.                                                                               |        |          |
| ☐ WDD-6 | Expand a **Withdrawn**, **Late**, **Not arrived** or **Substituted** card. | **No** "Withdraw this pair" button. Only Active pairs offer it.                                                                   |        |          |

---

## 10. Scoring a withdrawal: AVE− / AVE+ or Remove

**Setup:** `mp-withdrawn.sh`. A1NS withdrew from round 3, so boards 7–9 against
A2EW are absent. Switch the leaderboard to **Matchpoints** so the "/ top" figures show.

| Check    | Step                                                                                      | Expected                                                                                                                                                                                | Actual | Comments |
| -------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ AVE-1  | **Pairs** → **1NS**.                                                                      | **Missed boards** set to **AVE− / AVE+** (default): "This pair gets AVE− and its opponents AVE+ on each missed board."                                                                  |        |          |
| ☐ AVE-2  | **Leaderboard** (Matchpoints).                                                            | **A1NS** (N/S) and **A2EW** (E/W) are scored over **three more boards** than everyone else (round 3 isn't played yet, but their absent boards already count). A1NS is still **ranked**. |        |          |
| ☐ AVE-3  | **Travellers → Board 7**.                                                                 | The A1NS v A2EW line shows **A40/60**.                                                                                                                                                  |        |          |
| ☐ AVE-4  | **Board tops:** on Board 7, every pair's matchpoints are between **0 and the top** shown. | No real result scores above the top or below zero, even though the board has an AVE line on it.                                                                                         |        |          |
| ☐ AVE-5  | **Uplift (§4.1.1.1):** look at A2EW's standing.                                           | If A2EW averages **above 60%** on its real boards, its AVE+ boards count at that **higher** average in the standings. The traveller still shows **A40/60**.                             |        |          |
| ☐ AVE-6  | **Missed boards → Remove**.                                                               | Saves straight away, with "The boards are taken out of the movement; its opponents are scored as if they sat out."                                                                      |        |          |
| ☐ AVE-7  | **Travellers → Board 7**.                                                                 | The A1NS v A2EW line has **gone**.                                                                                                                                                      |        |          |
| ☐ AVE-8  | **Leaderboard**.                                                                          | A1NS and A2EW are now scored over the **same** boards as everyone else, with no credit for boards 7–9. A1NS stays **ranked**.                                                           |        |          |
| ☐ AVE-9  | **Cross-IMPs:** on `xmip-withdrawn.sh`, repeat `AVE-1..3` and `AVE-6..7`.                 | The absent boards count **−3** to A1NS and **+3** to A2EW. **Remove** takes them out.                                                                                                   |        |          |
| ☐ AVE-10 | **Live update:** with the Leaderboard open on a DISPLAY, flip the choice on the DIRECTOR. | The display updates without a refresh.                                                                                                                                                  |        |          |

---

## 11. Reinstating a withdrawn pair and moving a pair to a new device

**Setup:** `mp-withdrawn.sh`. The returning device should have **no** token for the
game (a fresh browser). Plant **A2EW** on a second device.

### 11a. Reinstate

| Check   | Step                                                                                                                                  | Expected                                                                                                                                                                                                                     | Actual | Comments |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ RE-1  | DIRECTOR **Pairs** → **1NS** (Withdrawn).                                                                                             | The **Missed boards** choice and a blue **Reinstate on a device** button.                                                                                                                                                    |        |          |
| ☐ RE-2  | Tap **Reinstate on a device**.                                                                                                        | "On the returning pair's device, enter this code to bring them back in." A code, "Expires in 5:00" counting down, **Generate new code**, and "The returning pair claims the code on their device to pick up the seat again." |        |          |
| ☐ RE-3  | A2EW device, before claiming.                                                                                                         | At the end of its session: its last round was the withdrawn one.                                                                                                                                                             |        |          |
| ☐ RE-4  | Returning device: **Join Game →** the event → **Move a seat to this device** → enter the code → **Take over seat**.                   | Lands on the **A1NS play screen**, round 3, table 1. **No names are asked for**.                                                                                                                                             |        |          |
| ☐ RE-5  | DIRECTOR **Pairs** (no refresh).                                                                                                      | **1NS** is back to green **Active**.                                                                                                                                                                                         |        |          |
| ☐ RE-6  | A2EW device (no reload).                                                                                                              | Back on **round 3** against A1NS, with boards 7–9 ready to play.                                                                                                                                                             |        |          |
| ☐ RE-7  | **Travellers → Board 7**.                                                                                                             | No A40/60 any more: the board is waiting to be played.                                                                                                                                                                       |        |          |
| ☐ RE-8  | Play a board on both devices.                                                                                                         | It confirms normally.                                                                                                                                                                                                        |        |          |
| ☐ RE-9  | Try the same code again on another device.                                                                                            | Rejected: codes are **single-use**.                                                                                                                                                                                          |        |          |
| ☐ RE-10 | **Expiry:** withdraw the pair again (DIRECTOR **Pairs** → **Withdraw this pair**), tap **Reinstate on a device**, and wait past 5:00. | "Code expired." with **Generate new code**. Claiming the expired code is rejected.                                                                                                                                           |        |          |
| ☐ RE-11 | **Stale code:** with 1NS withdrawn, mint code X, then mint code Y and claim **Y**. Now claim **X** on another device.                 | **X** is rejected with "This pair has not withdrawn." (it is already back).                                                                                                                                                  |        |          |

### 11b. Device lost or broken (the pair has not withdrawn)

| Check   | Step                                                                                                                    | Expected                                                                                                                                                                                                                                                      | Actual | Comments |
| ------- | ----------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ DEV-1 | DIRECTOR **Pairs** → an **Active** pair (for example **2NS**).                                                          | Two buttons: **Move to a new device** and a red **Withdraw this pair**. (The same **Move to a new device** button is on a **Late** pair, not on a Withdrawn, Not arrived or Substituted one.)                                                                 |        |          |
| ☐ DEV-2 | Tap **Move to a new device**.                                                                                           | "Device lost or broken? Give this code to the pair to enter on their new device.", then "On the pair's new device, open this game, choose Move a seat to this device, and enter the code below. Their old device will be signed out." A code and a countdown. |        |          |
| ☐ DEV-3 | New device: **Join Game →** the event → **Move a seat to this device** → enter the code → **Take over seat**.           | Lands on the play screen where the pair left off. **No names are asked for**.                                                                                                                                                                                 |        |          |
| ☐ DEV-4 | DIRECTOR **Pairs** (no refresh).                                                                                        | The seat is still green **Active**, with no "Withdrew" text and no missed boards.                                                                                                                                                                             |        |          |
| ☐ DEV-5 | The old phone, which was switched off (or in airplane mode) during the move, is switched back on and the game reopened. | Within a few seconds it shows **"This seat has moved to another device"** instead of its play screen, and it cannot submit results. (A phone that was still connected shows the same screen at the moment of the move.) The new device can submit.            |        |          |

---

## 12. Substituted seats (Pairs screen)

A handover itself is done on the player's device ([02 — Join Game](02-join-game.md) §8).
This section is how the **director** ranks the seat.

**Setup:** `mp-substituted.sh`. Tap **2NS** on **Pairs**. The arriving pair
(**SubA2NS**) is listed first and is the **Main** pair to start with. Every change
**saves as soon as you make it**: there is no Save button.

| Check     | Step                                                                                                                      | Expected                                                                                                                                                                                                                                                                                                                                                                                          | Actual | Comments |
| --------- | ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ SUB-1   | Look at the expanded card.                                                                                                | First a **"Split by board?"** toggle (**One line** / **Two lines**) set to **One line**. Under it, an amber note: "One shared line: **PA2NS North & PA2NS South** gets no NGS/Masterpoint credit — it all goes to **SubA2NS North & SubA2NS South**." Then one box per pair: "SubA2NS North & SubA2NS South — 3 boards" with a purple **Main** badge, and "PA2NS North & PA2NS South — 6 boards". |        |          |
| ☐ SUB-2   | In each pair's box.                                                                                                       | A **Main pair** radio (only one can be selected) and **"Eligible for local ranking?"** (**No / Yes**, both **Yes**).                                                                                                                                                                                                                                                                              |        |          |
| ☐ SUB-3   | **Leaderboard** (N/S list).                                                                                               | **One** line for seat 2NS, named **"SubA2NS North / SubA2NS South"** with **"(Sub) PA2NS North / PA2NS South"** beneath, scored over **all** of the seat's boards.                                                                                                                                                                                                                                |        |          |
| ☐ SUB-4   | **Pairs**: select **Main pair** on the PA2NS box.                                                                         | The **Main** badge moves to PA2NS, the radio on SubA2NS clears, and the note now reads "One shared line: **SubA2NS …** gets no NGS/Masterpoint credit — it all goes to **PA2NS …**."                                                                                                                                                                                                              |        |          |
| ☐ SUB-5   | **Leaderboard**.                                                                                                          | The same single line, now named **"PA2NS North / PA2NS South"** with **"(Sub) SubA2NS …"** beneath. The score doesn't change.                                                                                                                                                                                                                                                                     |        |          |
| ☐ SUB-6   | Leave the page and come back to **Pairs** → 2NS.                                                                          | The choice has stuck (PA2NS is still Main).                                                                                                                                                                                                                                                                                                                                                       |        |          |
| ☐ SUB-7   | Set **Eligible for local ranking? = No** on **both** pairs.                                                               | The seat's line **disappears** from the leaderboard. Its opponents' scores are unchanged: its results still count for them.                                                                                                                                                                                                                                                                       |        |          |
| ☐ SUB-8   | Set both back to **Yes**, then **Split by board? = Two lines**.                                                           | The amber note, the **Main** badge and the **Main pair** radios disappear. Each pair keeps its own **Eligible** toggle.                                                                                                                                                                                                                                                                           |        |          |
| ☐ SUB-9   | **Leaderboard**.                                                                                                          | The original pair now has **its own** line, scored only on its 6 boards. (The arriving pair has no results yet, so it has no line.)                                                                                                                                                                                                                                                               |        |          |
| ☐ SUB-10  | Play round 3 (boards 1–3) on the A2NS and A3EW devices, then re-check the **Leaderboard**.                                | A **second** line appears for the arriving pair, scored only on its 3 boards.                                                                                                                                                                                                                                                                                                                     |        |          |
| ☐ SUB-11  | With **Two lines**, set the original pair's **Eligible = No**.                                                            | Only the arriving pair's line remains. The original pair is out of the ranking but still counts for its opponents.                                                                                                                                                                                                                                                                                |        |          |
| ☐ SUB-12  | **Error handling:** stop the box's network briefly (or close the server) and flip a toggle.                               | The toggle **snaps back**, with "Could not save. Please try again."                                                                                                                                                                                                                                                                                                                               |        |          |
| ☐ SUB-13  | **Teams** substitution: on `teams-imp-vp-round1.sh`, hand over a seat on a player device, then open the **Teams** screen. | The roster is empty for teams, as in `GATE-2`. The amber NGS note is a pairs-only warning.                                                                                                                                                                                                                                                                                                        |        |          |
| ☐ SUBST-1 | **Leaderboard**, seat left on **One line**.                                                                               | One ranked line over **all** the seat's boards, named after the **Main** pair with "(Sub) …" beneath. There is **no** artificial score for the change of pair.                                                                                                                                                                                                                                    |        |          |
| ☐ SUBST-2 | **Two lines**, after the arriving pair has played.                                                                        | Two lines, each pair ranked only on **its own** boards.                                                                                                                                                                                                                                                                                                                                           |        |          |
| ☐ SUBST-3 | A pair marked **Eligible = No**.                                                                                          | It drops out of the ranking, but its results **still count** for its opponents.                                                                                                                                                                                                                                                                                                                   |        |          |

---

## 13. Teams and Swiss: controls and withdrawals

| Check            | Step                                                                                                                             | Expected                                                                                                                                                                                      | Actual | Comments |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ GATE-2         | **Teams** (`teams-imp-vp-round1.sh`): Manage Game Menu.                                                                          | There is a **Teams** item and no **Pairs** item. **Teams** lists the five teams by number and name, each **Active**.                                                                          |        |          |
| ☐ GATE-3         | **Teams** (**Teams** item) or **Swiss Pairs** (**Pairs** item): tap a team or pair, after the start.                             | A **Change standing** button (Active / Withdrawn / Late / No standing) is offered. On a board-pooled Pairs event the row offers **Withdraw this pair** and **Mark without standing** instead. |        |          |
| ☐ ABSENT-TEAMS-1 | **Teams VP** game: Manage Game Menu → **Teams** → the team → **Change standing → Withdrawn** (choose a round, Remove/Penalised). | The team's unplayed matches score as a §3.3.9 void (withdrawer AVE−, opponent AVE+).                                                                                                          |        |          |

---

## 14. Scoring subtleties the director's choices cause

These are the EBU White Book subtleties that are easy to get wrong. Each has a
clear **observable effect** on a traveller or leaderboard. A recurring theme: the
**per-board traveller** often shows a flat figure (60/40, ±3) while the
**leaderboard total** reflects an adjustment. The two are _meant_ to differ.

### NEUBERG: short-board and half-table equalisation (Matchpoints)

When a board is played a **different number of times** from the others (a
half-table, a sit-out board, or a fouled or cancelled copy leaving fewer good
copies), its matchpoints are **scaled up** to the full-field top so pairs aren't
advantaged or disadvantaged by how many times their board was in play (§4.2.3).

**Setup:** `mp-withdrawn-removed.sh`. A1NS withdrew from round 3 and its missed
boards are set to **Remove**, so boards 7–9 have only **two** results while the
others have three. (You can also cancel one copy of a board, `RULE-D`.)

| Check       | Step                                                                                                                                                                                                                                                                                                       | Expected                                                                                                                                                                                                                                                           | Actual | Comments |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ | -------- |
| ☐ NEUBERG-1 | Open the traveller for **Board 7**, which was played fewer times than the others.                                                                                                                                                                                                                          | The pairs on that board are matchpointed among **themselves**.                                                                                                                                                                                                     |        |          |
| ☐ NEUBERG-2 | Read the traveller's matchpoints, then the leaderboard.                                                                                                                                                                                                                                                    | The **traveller itself shows only that board's own field** (for example 2 and 0 out of a top of 2). The **scaling to the full-field top is applied when the standings are built**: the same board counts as 4 and 1 out of a top of 4 (3 results on a full board). |        |          |
| ☐ NEUBERG-3 | Confirm a pair's **leaderboard percentage** equals its **Neuberg-scaled** matchpoints over the **full-field top** for every board it played (for example with 3 results on a full board each board is out of 4: 14 of 24 = 58.33%). The traveller's own-field figures are _not_ what the standings add up. | Standings reconcile with the scaled matchpoints.                                                                                                                                                                                                                   |        |          |
| ☐ NEUBERG-4 | **Small sub-field:** with only **2 or 3** copies of a board, confirm the fixed-percentage rule (§4.2.3.3) is used rather than a naive top (for example 2 copies → 55/65%).                                                                                                                                 | Fixed percentages for tiny sub-fields.                                                                                                                                                                                                                             |        |          |
| ☐ NEUBERG-5 | On a pair that played the short board, open **Menu → Scorecard** on its device.                                                                                                                                                                                                                            | The scorecard shows the **scaled** figure for the short board (out of the full-field top, for example 4), not the traveller's own-field figure, and its **Total** equals the pair's leaderboard percentage.                                                        |        |          |

### AVEUP: AVE+/AVE− "better than average" uplift (§4.1.1.1)

A strong pair given an **AVE+** keeps the **greater** of the flat 60% and its own
average on the boards it actually played (and AVE− the lesser of 40% and its
average). On the IMP scale it's the greater of **+3** and its average IMP.

**Setup:** `mp-all-played.sh`, then give a **strong pair** an **AVE+** adjusted
score on one board (`RULE-B`). The pair must be scoring **above 60%** elsewhere
for the uplift to show.

| Check         | Step                                                                                                                                                          | Expected                                                                                                                                                                   | Actual | Comments |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ AVEUP-1     | On the board you adjusted, open the **traveller**.                                                                                                            | The per-board display shows the **flat** `A60/40` for that pair.                                                                                                           |        |          |
| ☐ AVEUP-2     | Open the **Leaderboard** for that pair.                                                                                                                       | Its **standing** reflects an AVE+ worth the **greater of 60% and its own average**: a pair averaging 70% gets about 70% for that board in the ranking, **not** a flat 60%. |        |          |
| ☐ AVEUP-3     | Confirm a **weak** pair (averaging below 60%) given AVE+ gets the flat **60%** (the greater-of rule floors at 60).                                            | The weak pair is uplifted to 60%, not dragged to its lower average.                                                                                                        |        |          |
| ☐ AVEUP-IMP-1 | Repeat on `xmip-all-played.sh`: an AVE+ board gives the greater of **+3** and the pair's average IMP in the standings, while the traveller shows flat **+3**. | IMP-scale uplift in the standings only.                                                                                                                                    |        |          |
| ☐ AVEUP-4     | For the strong pair from AVEUP-2, open **Menu → Scorecard** on its device.                                                                                    | The adjusted board shows the **uplifted** figure the leaderboard counts (its own average, not a flat 60%), and the **Total** matches its leaderboard percentage.           |        |          |

### SITOUT: sit-out and bye credit

In a Swiss event a pair or team sitting out (a bye) is **credited**, not blanked,
so a forced bye doesn't drag its standing down. In an ordinary pairs game a pair
that sits out is scored on the boards it played (its average).

**Setup:** `swiss-pairs-mp-odd-round1.sh` (7 pairs, round 1 played with a bye).

| Check            | Step                                                                                                                              | Expected                                                                                                                                                                               | Actual | Comments |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ SITOUT-1       | Open the leaderboard.                                                                                                             | The bye pair is credited **12 VP** for the round it sat out (an average-plus VP): a visible credit, not a gap.                                                                         |        |          |
| ☐ SITOUT-2       | Repeat on `swiss-pairs-xmip-odd-round1.sh`.                                                                                       | The same **12 VP** for the bye round.                                                                                                                                                  |        |          |
| ☐ SITOUT-3       | On an ordinary **Mitchell** pairs game with a half table (one pair sits out a round), score the session and open the leaderboard. | The sit-out pair is scored on the boards it played only: its percentage is its average over those boards (EBU White Book §8.80.5), not lifted by a 60% credit for the round it missed. |        |          |
| ☐ SITOUT-4       | Finalise the Swiss Pairs game from SITOUT-1 (see [04 — Export Game](04-export-game.md) `EXP-11`) and download the USEBIO file.    | The bye pair's total includes the **12 VP** for its bye round, matching the leaderboard.                                                                                               |        |          |
| ☐ SITOUT-TEAMS-1 | On `swiss-teams-odd-round1.sh`, open the leaderboard.                                                                             | The bye **team** is credited about **12 VP** for the sit-out round (an average-plus VP).                                                                                               |        |          |
| ☐ SITOUT-TEAMS-2 | On a **BAM/PAB** teams game with a bye, confirm the bye counts as about a **60% boards-won** credit, not zero.                    | Board-comparison bye credit.                                                                                                                                                           |        |          |

> **Setup for `SITOUT-3`:** run [`unstarted-one-seat-empty.sh`](scripts/unstarted-one-seat-empty.sh)
> (seat A3EW is empty and unmarked). In **Create Game → Not started yet → the
> game → Start Game** it reads ready, because one empty seat is the single
> permitted sit-out. Start it, then enter results for the boards by director
> override in **Travellers** (or play them on devices) and open the leaderboard.

### ABSENT: withdrawals, late arrivals and empty late seats (Pairs events)

The step-by-step flows are in sections 8 to 10. These are the **scoring** points to
confirm, on a **Matchpoints** and a **Cross-IMPs** game.

| Check      | Setup script                                               | Step                                                             | Expected                                                                                                                                                                                                     | Actual | Comments |
| ---------- | ---------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ | -------- |
| ☐ ABSENT-1 | `mp-withdrawn.sh` (and `xmip-withdrawn.sh`)                | **Travellers → Board 7**.                                        | The withdrawn line shows **A40/60**: the absent pair 40%, its opponents 60%. On XIMP: **−3 / +3**.                                                                                                           |        |          |
| ☐ ABSENT-2 | `mp-withdrawn.sh`                                          | Every line on Board 7.                                           | Each pair's matchpoints lie between **0 and the board top**. An AVE line on the board must not push a real result above the top or below zero.                                                               |        |          |
| ☐ ABSENT-3 | `mp-withdrawn.sh`                                          | **Leaderboard**.                                                 | The absent pair stays **ranked**. It and its opponent are scored over the AVE boards as well as their real ones.                                                                                             |        |          |
| ☐ ABSENT-4 | `mp-withdrawn.sh`                                          | Compare the opponent's standing with a flat 60% on those boards. | **§4.1.1.1 uplift:** a pair averaging above 60% keeps its own higher average on its AVE+ boards (AVE− is lowered to the pair's average if that is below 40%). The traveller still shows the flat **A40/60**. |        |          |
| ☐ ABSENT-5 | `mp-withdrawn.sh`, then **Pairs → Missed boards → Remove** | Traveller and Leaderboard.                                       | The absent line is **gone** from the traveller, and both pairs are scored only on boards that were really played, as if the opponent sat out.                                                                |        |          |
| ☐ ABSENT-6 | `mp-empty-seat-running-late.sh`                            | **Travellers → Board 7**; **Leaderboard**.                       | The line against the empty seat shows **A60/40** (AVE+ to the pair that was there). The **empty seat is never ranked**. With **Remove**, the line disappears from the traveller too.                         |        |          |
| ☐ ABSENT-7 | `mp-late-arrived.sh`                                       | **Travellers → Board 7**; **Leaderboard**.                       | The latecomer's missed round-1 boards show **A60/40** (latecomer AVE−). It is still **ranked**, on real boards plus AVE− boards.                                                                             |        |          |
| ☐ ABSENT-8 | Any of the above                                           | Change the treatment with the leaderboard open on a DISPLAY.     | The display re-ranks live.                                                                                                                                                                                   |        |          |

> The old automatic rules (before/after-half cancel vs indemnity, the "fewer
> than half the boards loses standing" test for latecomers, REMOVE vs PENALISED
> and the 0–40% fine) **no longer apply to Pairs events**. The director's
> per-pair **AVE− / AVE+** or **Remove** choice decides. Teams and Swiss events
> keep their own handling (`ABSENT-TEAMS-1`).

### HALFMATCH: Swiss Pairs 2-half-matches odd round

(`SWISS-18` in section 6b is the draw. This is the scoring side.)

**Setup:** `swiss-pairs-mp-odd-round1.sh`, then draw round 2 (**Half matches**) and play it.
For the Cross-IMP figures use `swiss-pairs-xmip-odd-round1.sh`.

| Check         | Step                                                                                            | Expected                                                                                   | Actual | Comments |
| ------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ------ | -------- |
| ☐ HALFMATCH-1 | In a round drawn as **2 half matches**, open a non-anchor's leaderboard contribution.           | The non-anchor is **compensated** for the half it missed (MP 60/50/40%; XIMP +2/0/−2 IMP). |        |          |
| ☐ HALFMATCH-2 | Confirm the **anchor** plays the full round (both halves, two opponents) and is scored on both. | The anchor is scored over the whole round.                                                 |        |          |
| ☐ HALFMATCH-3 | Confirm the round's VP sums the two 10-VP half-scales back to a /20 round.                      | Per-round VP out of 20.                                                                    |        |          |

---

## 15. Delete Game

**Setup:** any started game, for example `mp-in-progress.sh`. (A finalised game must be
reopened first: it is not in **Manage Game**.)

| Check   | Step                                                            | Expected                                                           | Actual | Comments |
| ------- | --------------------------------------------------------------- | ------------------------------------------------------------------ | ------ | -------- |
| ☐ DEL-1 | Manage Game Menu → **Delete Game** (red).                       | A confirmation prompt. Cancelling keeps the game.                  |        |          |
| ☐ DEL-2 | Confirm deletion.                                               | The game is removed. It disappears from the Join and Manage lists. |        |          |
| ☐ DEL-3 | Confirm the deleted game no longer appears under **Join Game**. | Not listed.                                                        |        |          |
