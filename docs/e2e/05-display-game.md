# 05 — Display Game

What the room sees on a wall display, tablet or phone: the **Display Menu**, the
live **Leaderboard** for every scoring method (Matchpoints, Cross-IMPs, Teams,
Swiss), the **Timer** screen, live updates, and multi-section cycling.

**Devices:** a DISPLAY device, plus a DIRECTOR (to change results and the timer)
and a player device for the live-update checks.
**Before you start:** the environment checks `ENV-1..5` in the [README](README.md) pass.

## How to set up each section

Each section starts with a **Setup** line naming a script. Run it **before** the
section. The DISPLAY device needs **no token**: anyone can open a display. Plant
the **director token** only on the DIRECTOR device, where a section uses one (see
[README → Plant a token](README.md#plant-a-token)). Running a script again builds
a **new** game with the time in its name; pick the newest.

> **Finished games are not listed.** A game with every result in is hidden from
> **Display Game**. For those, open the display by address:
> `http://<box address>/game/<gameId>/display`. Every script prints the
> `gameId` and the address. The sections below say which scripts need this.

| Script                                                                     | Game it builds                                   | Listed on Display Game? | Used in      |
| -------------------------------------------------------------------------- | ------------------------------------------------ | ----------------------- | ------------ |
| [`mp-in-progress.sh`](scripts/mp-in-progress.sh)                           | Matchpoints, rounds 1–2 played.                  | Yes                     | 1, 2, 3      |
| [`mp-all-played.sh`](scripts/mp-all-played.sh)                             | Matchpoints, every board played.                 | No (use the address)    | 2 (MP-6)     |
| [`mp-howell-all-played.sh`](scripts/mp-howell-all-played.sh)               | Matchpoints, 4-table Howell, every board played. | No                      | 2 (MP-B)     |
| [`xmip-all-played.sh`](scripts/xmip-all-played.sh)                         | Cross-IMPs, every board played.                  | No                      | 3            |
| [`xmip-in-progress.sh`](scripts/xmip-in-progress.sh)                       | Cross-IMPs, rounds 1–2 played.                   | Yes                     | 3 (XIMP-8/9) |
| [`teams-imp-vp-all-played.sh`](scripts/teams-imp-vp-all-played.sh)         | Teams IMP (VP), 5 teams, every board played.     | No                      | 4            |
| [`teams-imp-agg-all-played.sh`](scripts/teams-imp-agg-all-played.sh)       | Teams IMP (aggregate), 5 teams.                  | No                      | 4            |
| [`teams-bam-all-played.sh`](scripts/teams-bam-all-played.sh)               | Teams Board-a-Match, 5 teams.                    | No                      | 4            |
| [`teams-pab-all-played.sh`](scripts/teams-pab-all-played.sh)               | Teams Point-a-Board, 5 teams.                    | No                      | 4            |
| [`swiss-pairs-mp-round1.sh`](scripts/swiss-pairs-mp-round1.sh)             | Swiss Pairs MP→VP, round 1 played.               | No                      | 5            |
| [`swiss-pairs-xmip-round1.sh`](scripts/swiss-pairs-xmip-round1.sh)         | Swiss Pairs Cross-IMP→VP, round 1 played.        | No                      | 5            |
| [`swiss-teams-round1.sh`](scripts/swiss-teams-round1.sh)                   | Swiss Teams, round 1 played.                     | No                      | 5            |
| [`mp-timer-running.sh`](scripts/mp-timer-running.sh)                       | Started, nothing played, timer set and paused.   | Yes                     | 6            |
| [`mp-two-sections.sh`](scripts/mp-two-sections.sh)                         | Two sections, rounds 1–2 played, timers set.     | Yes                     | 7            |
| [`mp-two-sections-no-combined.sh`](scripts/mp-two-sections-no-combined.sh) | Two sections, combined ranking off.              | Yes                     | 7 (SEC-6)    |

---

## 1. The Display Menu

**Setup:** `mp-in-progress.sh`.

| Check     | Step                                                                                                | Expected                                                                                    | Actual | Comments |
| --------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ DISP-1  | DISPLAY device: home → **Display Game**.                                                            | A "Display Game" list that includes the event.                                              |        |          |
| ☐ DISP-2  | Tap the game.                                                                                       | The **Display Menu** (event name in the header) with **Timer** and **Leaderboard** buttons. |        |          |
| ☐ DISP-3  | Tap **Leaderboard**. For a Matchpoints pairs game, answer **"Show standings as"** → **Percentage**. | Full-screen live standings.                                                                 |        |          |
| ☐ DISP-2a | Tap the back arrow from the menu, then from the list.                                               | Back to the list, then home.                                                                |        |          |

---

## 2. Leaderboard: Pairs · Matchpoints

A **standard Mitchell** is a **two-winner** movement. North/South and East/West
never swap, so they form **separate fields with their own winners**, shown as two
rankings (NS and EW). A **Howell** is **one-winner**: a single pooled ranking. Each
board is scored by comparing a result against every other pair that played it.
A pair's **percentage** across all boards is its ranking.

### MP-A. Two-winner Mitchell

**Setup:** `mp-in-progress.sh` (rounds 1–2 played).

| Check  | Step                                                                                                                     | Expected                                                                                                                                                                                     | Actual | Comments |
| ------ | ------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ MP-1 | **Display Menu → Leaderboard**. For an MP pairs game you're first asked **"Show standings as"**.                         | A **Percentage** / **Matchpoints** choice appears.                                                                                                                                           |        |          |
| ☐ MP-2 | Choose **Percentage**.                                                                                                   | Full-screen live standings where each pair's score is a **percentage** (for example "62.5%").                                                                                                |        |          |
| ☐ MP-3 | Confirm the field is split into **two rankings**: a **North/South** list and an **East/West** list (tabs or two panels). | Two separate rankings, each with its own 1st place.                                                                                                                                          |        |          |
| ☐ MP-4 | Confirm each ranking is ordered **best percentage first** and positions are sensible (1, 2, 3…).                         | Correct descending order. Ties share a rank.                                                                                                                                                 |        |          |
| ☐ MP-5 | Switch **"Show standings as"** to **Matchpoints**.                                                                       | The same ranking, now showing raw **matchpoints** (for example "18 / 24") instead of a percentage.                                                                                           |        |          |
| ☐ MP-6 | **Setup:** `mp-all-played.sh`, with the **A1NS** token on a player device. Open `/game/<gameId>/play` on that device.    | The player's end-of-session **leaderboard** opens, with its own pair **highlighted** in the North/South list. Repeat with the **A1EW** token: the pair is highlighted in the East/West list. |        |          |

### MP-B. One-winner Howell

**Setup:** `mp-howell-all-played.sh`. Open the display by address.

| Check   | Step                                                                       | Expected                                        | Actual | Comments |
| ------- | -------------------------------------------------------------------------- | ----------------------------------------------- | ------ | -------- |
| ☐ MP-9  | Open the **Leaderboard** and choose **Percentage**.                        | A **single** ranking, with no NS/EW split.      |        |          |
| ☐ MP-10 | Confirm every pair appears **once** in that one field, ordered best-first. | One pooled list. Each pair appears once.        |        |          |
| ☐ MP-11 | Confirm there is exactly **one** 1st place (one winner).                   | A single winner (unless a genuine tie for 1st). |        |          |

### MP-C. Live recompute

**Setup:** `mp-in-progress.sh`, with the Leaderboard open on the DISPLAY device and
the director token on a second device. Round 3 has not been played.

| Check    | Step                                                                                                                                              | Expected                                                                           | Actual | Comments |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ------ | -------- |
| ☐ DISP-4 | On the director device, **Travellers →** a board **→** a result row, and override the result (`RULE-A` in [03 — Manage Game](03-manage-game.md)). | The display updates **automatically** within a couple of seconds, with no refresh. |        |          |
| ☐ MP-12  | Enter or confirm a **new** board result for a pair (from a player device, or by director override of an unplayed board).                          | The leaderboard **recomputes and updates live** within a couple of seconds.        |        |          |
| ☐ MP-13  | Confirm the changed pair's percentage and rank move the way you'd expect (a good result raises them).                                             | The ranking shifts correctly.                                                      |        |          |

> **Short-board equalisation (Neuberg)** and the **AVE+/AVE− better-than-average
> uplift** are matchpoint subtleties with their own checks in
> [03 — Manage Game](03-manage-game.md) §14 (`NEUBERG-*`, `AVEUP-*`).

---

## 3. Leaderboard: Pairs · Cross-IMPs

Cross-IMP (Butler) scoring compares each pair's result on a board against the
**average** of the field, in IMPs. A pair's standing is its **average cross-IMPs
per board**, shown to two decimals. Scores can be **negative** (below the field
average). The ranking follows the movement: a **Mitchell** has a separate
North/South list and East/West list, and a **Howell** a single pooled list.

### XIMP-A. The cross-IMP leaderboard

**Setup:** `xmip-all-played.sh`. Open the display by address.

| Check    | Step                                                                                                | Expected                                                                                                                           | Actual | Comments |
| -------- | --------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ XIMP-1 | Open the **Leaderboard**.                                                                           | **No "Show standings as" percentage/matchpoint prompt**: XIMP has one presentation.                                                |        |          |
| ☐ XIMP-2 | Confirm each pair's score is a **cross-IMP figure** (for example "+3.2", "−1.8"), not a percentage. | Cross-IMP values are shown.                                                                                                        |        |          |
| ☐ XIMP-3 | Confirm at least one pair shows a **negative** total (below field average).                         | Negatives render with a minus sign and rank below 0.                                                                               |        |          |
| ☐ XIMP-4 | Confirm the ranking is ordered **highest cross-IMP first**.                                         | Correct descending order.                                                                                                          |        |          |
| ☐ XIMP-5 | Confirm how the field is ranked.                                                                    | On this Mitchell: **two lists** (North/South and East/West), each ranked 1, 2, 3…. (On a Howell: one pooled list, each pair once.) |        |          |

(The traveller checks `XIMP-6/7` are in [03 — Manage Game](03-manage-game.md) §3.)

### XIMP-B. Board-count scaling and live recompute

**Setup:** `xmip-in-progress.sh`, with the director token on a second device.

| Check    | Step                                                                                                                                                 | Expected                                                                                                   | Actual | Comments |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ XIMP-8 | Note a pair's **average** cross-IMP. Add or override one more board result for that pair.                                                            | Its **average** recomputes over the new board count (not just a raw sum) and the leaderboard updates live. |        |          |
| ☐ XIMP-9 | Confirm a pair that has played **fewer** boards (for example after a withdrawal, `xmip-withdrawn.sh`) is ranked on a comparable **per-board** basis. | The ranking is per-board fair, and the pair is not penalised for board count.                              |        |          |

---

## 4. Leaderboard: Teams

A **team** is the two pairs seated at one home table. Each match is played in two
rooms, so a match spans two tables playing the **same** boards. Teams can be scored
four ways, chosen on the create form:

| Method                   | Internal | Ranked on                                                           | Leaderboard shows            |
| ------------------------ | -------- | ------------------------------------------------------------------- | ---------------------------- |
| **IMP (Victory Points)** | `IMP_VP` | per-round IMP margin → **Victory Points** (WBF 20-VP scale), summed | VP total                     |
| **IMP (Aggregate)**      | `IMP`    | **total net IMPs** across all boards, no VP conversion              | net IMPs (can be negative)   |
| **Board-a-Match**        | `BAM`    | **boards won** (win 1 / tie ½ / loss 0)                             | boards won, 1 pt/board scale |
| **Point-a-Board**        | `PAB`    | **boards won**, the same ranking as BAM                             | boards won, 2 pt/board scale |

Each script builds an **American Whist** with 5 teams, so every board exists at the
start and each team plays 4 rounds. Open each display by address.

### TEAM-A. IMP (Victory Points)

**Setup:** `teams-imp-vp-all-played.sh`.

| Check    | Step                                                                                                                                          | Expected                                                                                    | Actual | Comments |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ TEAM-1 | Open the **Leaderboard**.                                                                                                                     | Teams listed with a **Victory Points** total (for example "VP 42.3"), **not** a percentage. |        |          |
| ☐ TEAM-2 | Confirm each team appears **once** (a team, not its two pairs).                                                                               | One row per team, with team names (for example "Team A1NS" from a seeded game).             |        |          |
| ☐ TEAM-3 | Confirm ranking is **highest VP first**.                                                                                                      | Correct order.                                                                              |        |          |
| ☐ TEAM-4 | Open a match or round view and confirm a round's margin maps to VP on a **discrete 20-point scale** (a big win approaches 20–0, a tie 10–10). | VP within 0–20 per round, summing to the total.                                             |        |          |
| ☐ TEAM-5 | Confirm a round with no result yet (or a bye) contributes a neutral **about 10 VP**, not 0.                                                   | An undrawn or empty round scores neutrally.                                                 |        |          |

### TEAM-B. IMP (aggregate net IMPs)

**Setup:** `teams-imp-agg-all-played.sh`.

| Check    | Step                                                                                        | Expected                                                                             | Actual | Comments |
| -------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------ | -------- |
| ☐ TEAM-6 | Open the **Leaderboard**.                                                                   | Teams ranked on **total net IMPs** (for example "+37", "−12"), **no** VP conversion. |        |          |
| ☐ TEAM-7 | Confirm at least one team shows a **negative** total and it ranks below the positive teams. | Negatives are shown and ordered correctly.                                           |        |          |
| ☐ TEAM-8 | Compare two teams: the one with the larger net IMP margin ranks higher.                     | A pure aggregate ranking (no VP compression).                                        |        |          |

### TEAM-C. Board-a-Match

**Setup:** `teams-bam-all-played.sh`.

| Check     | Step                                                                                                                | Expected                                                                                       | Actual | Comments |
| --------- | ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ TEAM-9  | Open the **Leaderboard**.                                                                                           | Teams ranked on **boards won**, scored at the BAM scale (**1 pt** per board won, **½** a tie). |        |          |
| ☐ TEAM-10 | Open a match and confirm each board is a **win / tie / loss** comparison between the two rooms (not an IMP margin). | Board-by-board win/tie/loss.                                                                   |        |          |
| ☐ TEAM-11 | Confirm a team's total equals its boards won across the event.                                                      | Total = sum of per-board wins and ties.                                                        |        |          |

### TEAM-D. Point-a-Board

**Setup:** `teams-pab-all-played.sh`.

| Check     | Step                                                                                                                                              | Expected                                                                    | Actual | Comments |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ------ | -------- |
| ☐ TEAM-12 | Open the **Leaderboard**.                                                                                                                         | Teams ranked on boards won at the PAB scale (**2 pts** a win, **1** a tie). |        |          |
| ☐ TEAM-13 | Confirm the **ranking order** matches what BAM would give for the same results (PAB and BAM differ only in the presentation scale, not who wins). | The same order as BAM, with doubled point values.                           |        |          |

### TEAM-E. Teams structure

**Setup:** any of the teams scripts above, with the director token for `TEAM-16`.

| Check     | Step                                                                                                                  | Expected                                                                   | Actual | Comments |
| --------- | --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ------ | -------- |
| ☐ TEAM-14 | Open a **traveller** for a board (**Manage Game → Travellers**).                                                      | Both rooms' results for that board appear (the two tables that played it). |        |          |
| ☐ TEAM-15 | Confirm a team's **home NS** pair and its **away** pair are both attributed to the one team.                          | A team's two pairs roll up to one team row on the leaderboard.             |        |          |
| ☐ TEAM-16 | Live recompute: override a board result; confirm the leaderboard updates live and the affected team's standing moves. | Updates without a refresh.                                                 |        |          |

> Teams scoring also drives the **board-not-played (§3.3.7)** and **match-void
> (§3.3.6/§3.3.9)** director rulings: see `RULE-F` and `RULE-G` in
> [03 — Manage Game](03-manage-game.md).

---

## 5. Leaderboard: Swiss

Swiss is ranked on **Victory Points**:

| Movement                    | Scoring     | Per-round VP from                                 |
| --------------------------- | ----------- | ------------------------------------------------- |
| **Swiss Pairs** (MP mode)   | Matchpoints | each round's field **matchpoint %** → VP          |
| **Swiss Pairs** (XIMP mode) | Cross-IMPs  | each pair's per-round **cross-IMP** vs field → VP |
| **Swiss Teams**             | IMP (VP)    | each match's **IMP margin** → VP                  |

Round 1 is played in each script. Open each display by address.

| Check      | Setup script                 | Step                                                                                                                    | Expected                                                                                                       | Actual | Comments |
| ---------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ SWISS-1  | `swiss-pairs-mp-round1.sh`   | Open the **Leaderboard**.                                                                                               | Pairs ranked on **Victory Points** (one pooled field: Swiss is one-winner), not a raw percentage.              |        |          |
| ☐ SWISS-2  | `swiss-pairs-mp-round1.sh`   | Confirm round 1's field matchpoint result has been converted to a **per-round VP** (roughly 0–20 per round) and summed. | VP totals present and ordered best-first.                                                                      |        |          |
| ☐ SWISS-3  | `swiss-pairs-xmip-round1.sh` | Open the **Leaderboard**.                                                                                               | A VP leaderboard again, derived from per-round **cross-IMP** instead of matchpoints.                           |        |          |
| ☐ SWISS-20 | `swiss-teams-round1.sh`      | Open the **Leaderboard**.                                                                                               | Teams ranked on **Victory Points**, shown as a per-round **barometer** (each round's VP contribution visible). |        |          |

---

## 6. The Timer screen

**Setup:** `mp-timer-running.sh`. The timer is 30 s play, 15 s move, a 60 s break after
round 1, paused at the top of round 1. Put the DIRECTOR on **Manage Game Menu →
Timer** ([03 — Manage Game](03-manage-game.md) §7) and tap **Start** there.

| Check     | Step                                                  | Expected                                                                | Actual | Comments |
| --------- | ----------------------------------------------------- | ----------------------------------------------------------------------- | ------ | -------- |
| ☐ DISP-5  | DISPLAY: **Display Menu → Timer**.                    | Full-screen **MM:SS** countdown on black.                               |        |          |
| ☐ DISP-5a | Before the director taps **Start**.                   | The clock shows 00:30 and is not counting down.                         |        |          |
| ☐ DISP-6  | Watch the play clock reach the **warning** period.    | The clock turns **red / pulses** in the final seconds.                  |        |          |
| ☐ DISP-7  | Let a play phase end.                                 | Switches to the **move** (changeover) colour, then the next play phase. |        |          |
| ☐ DISP-8  | Reach the **break** after round 1.                    | Shows a tea-cup icon and "Next round starts at …".                      |        |          |
| ☐ DISP-9  | On the director device tap **Pause**, then **Start**. | The display shows **PAUSED**, then resumes, within a second or two.     |        |          |

---

## 7. More than one section

**Setup:** `mp-two-sections.sh`. Two sections (A and B), each with a timer set and
rounds 1–2 played.

| Check   | Step                            | Expected                                                                                                                | Actual | Comments |
| ------- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ SEC-4 | **Display Menu → Leaderboard**. | It **cycles** through the combined ranking and each section's tab (about 1 minute each). Tapping a **tab** jumps to it. |        |          |
| ☐ SEC-7 | **Display Menu → Timer**.       | The timer is shown for a section. Each section has its own clock, so the two can differ once the director starts one.   |        |          |

**Setup:** `mp-two-sections-no-combined.sh`. Combined ranking is turned off.

| Check   | Step                            | Expected                                                      | Actual | Comments |
| ------- | ------------------------------- | ------------------------------------------------------------- | ------ | -------- |
| ☐ SEC-6 | **Display Menu → Leaderboard**. | Only per-section rankings show. There is no combined overall. |        |          |
