# 02 — Join Game

The player's side of a session: finding the game, taking a seat, playing boards
with dual-side confirmation, the scorecard, moving a seat to another device,
calling the director, withdrawing, arriving late, and handing a seat over to
another pair. Director screens that react to these actions are checked here only
where the player's action causes them. The director's own decisions (how a
missed board scores, withdrawing a pair, reinstating) are in
[03 — Manage Game](03-manage-game.md).

**Devices:** DIRECTOR, plus player devices. The play checks need a **NS** and an
**EW** device. Separate browsers or browser profiles on one laptop work: a
browser holds one seat per game. Label each device with tape ("DIRECTOR", "NS",
"EW").
**Before you start:** the environment checks `ENV-1..5` in the [README](README.md) pass.

## How to set up each section

Each section starts with a **Setup** line naming a script. Run it **before** the
section, plant the tokens it prints (see [README → Plant a token](README.md#plant-a-token)),
then open the game named in the table. Running a script again builds a **new**
game with the time added to its name; pick the newest.

| Script                                                                   | Game it builds                                                  | Used in                                          |
| ------------------------------------------------------------------------ | --------------------------------------------------------------- | ------------------------------------------------ |
| [`unstarted-one-pair-seated.sh`](scripts/unstarted-one-pair-seated.sh)   | Not started. Only pair A1NS seated.                             | 1 (JOIN)                                         |
| [`mp-live-nothing-played.sh`](scripts/mp-live-nothing-played.sh)         | Started, fully seated, no boards played. Hand entry on.         | 2 (PLAY), 3 (SCORE), 4 (XFER), 5 (CALL), 6 (RES) |
| [`mp-round1-played.sh`](scripts/mp-round1-played.sh)                     | Round 1 played; everyone Active in round 2.                     | 7 (WD), 8 (HAND)                                 |
| [`mp-empty-seat-running-late.sh`](scripts/mp-empty-seat-running-late.sh) | Seat A3EW empty and Expected late; rounds 1–2 played around it. | 9 (RUN, LATE)                                    |
| [`mp-late-arrived.sh`](scripts/mp-late-arrived.sh)                       | A3EW arrived late in round 2.                                   | 9 (LATE-9)                                       |
| [`mp-withdrawal-ahead.sh`](scripts/mp-withdrawal-ahead.sh)               | A1NS has withdrawn from round 3.                                | 7b (WD-10..12)                                   |
| [`mp-substituted.sh`](scripts/mp-substituted.sh)                         | Seat A2NS handed over to a substitute pair; round 3 to play.    | 8 (RET)                                          |
| [`teams-imp-vp-round1.sh`](scripts/teams-imp-vp-round1.sh)               | Teams, 5 teams, round 1 played.                                 | 8 (RET-7)                                        |
| [`swiss-pairs-mp-round1.sh`](scripts/swiss-pairs-mp-round1.sh)           | Swiss Pairs, round 1 played.                                    | 7c (GATE-1)                                      |
| [`mp-all-played.sh`](scripts/mp-all-played.sh)                           | Every board played.                                             | 1 (JOIN-12), 10 (DEL-4, RET-5)                   |

Run any script from the repository root:

```bash
docs/e2e/scripts/mp-live-nothing-played.sh
```

---

## 1. Finding the game and taking a seat (player + DIRECTOR)

**Setup:** `unstarted-one-pair-seated.sh`. It builds an **unstarted** 3-table game
named **E2E Unstarted - 1 pair** with only **A1NS** seated, so five seats are
free. Plant the **director token** on the DIRECTOR device. Plant the **A1NS**
player token on one player device (the "A1NS device"). Use a fresh browser, with no
token, as the "new pair" device.

| Check     | Step                                                                                                                                  | Expected                                                                                                                                     | Actual | Comments |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ JOIN-1  | **New-pair device:** home → **Join Game**.                                                                                            | A "Select Game" list that includes the E2E event.                                                                                            |        |          |
| ☐ JOIN-2  | Tap the event.                                                                                                                        | **Select Seat** with **Table 1**, **Table 2** and **Table 3** cards. **Table 1 NS** is greyed out as taken.                                  |        |          |
| ☐ JOIN-3  | On **Table 1**, tap **EW**.                                                                                                           | A name panel titled "Table 1" with **East** and **West** fields.                                                                             |        |          |
| ☐ JOIN-4  | Type `Carol` in East. If a search list appears, pick an EBU match or the "Add guest: …" option. Set West to `Dave West` the same way. | Matching players are listed as you type, and a guest can be added when there is no match.                                                    |        |          |
| ☐ JOIN-5  | Tap **Enter Pair**.                                                                                                                   | You are seated and see the **"You're seated"** screen with **Leave table**. The game has not started, so there is no Menu.                   |        |          |
| ☐ JOIN-6  | **DIRECTOR:** Create Game → **Not started yet** → the event → **Tables** → **Table 1**.                                               | Carol and Dave appear on Table 1 **live**, with no refresh.                                                                                  |        |          |
| ☐ JOIN-7  | **A1NS device:** open **Join Game → the event**.                                                                                      | It goes straight to the "You're seated" screen for A1NS, not the seat picker.                                                                |        |          |
| ☐ JOIN-8  | **Another new device:** **Join Game → the event**. Look at Table 1.                                                                   | Both **NS** and **EW** at Table 1 are greyed out. Tables 2 and 3 are free.                                                                   |        |          |
| ☐ JOIN-9  | **Duplicate guard:** on that device take Table 2 NS and enter a player with the **same EBU number** as someone already seated.        | Rejected with "A player with EBU number … is already seated".                                                                                |        |          |
| ☐ JOIN-10 | **DIRECTOR:** open **Table 1** on **Tables**.                                                                                         | Each seated pair's row shows its names and an **Evict pair** button (before the start only).                                                 |        |          |
| ☐ JOIN-11 | **Leave before start:** on the Carol/Dave device (the "You're seated" screen) tap **Leave table** and confirm.                        | The seat is freed. The DIRECTOR's table updates live and the pair can be seated again from **Join Game**.                                    |        |          |
| ☐ JOIN-12 | Run `mp-all-played.sh`, then open **Join Game** on any device.                                                                        | The finished game is **not** listed: a game with every result in is hidden from **Join Game**. (It is reachable by address, see section 10.) |        |          |
| ☐ JOIN-13 | **DIRECTOR:** on the unstarted game, tap **Evict pair** on a seated pair and confirm.                                                 | The pair is removed from the table live, and the seat can be taken again from **Join Game**.                                                 |        |          |

> **Empty seats:** leaving one seat empty is a sanctioned sit-out. More empty
> seats must be marked **Expected late** before the game can start. That is a
> Create Game check: see [01 — Create Game](01-create-game.md) `EL-*`.

---

## 2. Playing a board with dual-side confirmation (NS + EW)

**Setup:** `mp-live-nothing-played.sh`. It builds a started 3-table, 3-round game
named **E2E MP live** with **Allow Hand Entry** on and **Record Opening Lead** on.
Plant the **A1NS** token on the NS device and the **A1EW** token on the EW device.
Both start at Table 1, Round 1.

The heart of the app: both sides enter the **same** board and it confirms.

### 2a. Matching contract

| Check    | NS device                                                                                                               | EW device                   | Expected                                                                                                                                                                                                                      | Actual | Comments |
| -------- | ----------------------------------------------------------------------------------------------------------------------- | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ PLAY-1 | Open **Join Game → the event**.                                                                                         | Same.                       | Both go to the play screen: "Table 1, Round 1" with an **Enter Round** button.                                                                                                                                                |        |          |
| ☐ PLAY-2 | Tap **Enter Round**. If asked, tap the first **board number**.                                                          | Same board.                 | **Enter Contract**.                                                                                                                                                                                                           |        |          |
| ☐ PLAY-3 | **Level** 4 → **Suit** ♠ → **Declarer** South → double **None** → **Opening Lead** (any card) → **Result** Made, **=**. | Same choices.               | Each step advances. Because **Record Opening Lead** is on, an **Opening Lead** step appears between Declarer and Result (`PLAY-LEAD-1`). Submitting the result goes straight to the waiting screen: there is no Confirm page. |        |          |
| ☐ PLAY-4 | After submitting, look at the screen.                                                                                   | —                           | NS shows **"Waiting for confirmation"**, with **You entered** `4♠S=` underneath.                                                                                                                                              |        |          |
| ☐ PLAY-5 | —                                                                                                                       | Submit the matching result. | The board **confirms**. Both devices show the **Board Results** (traveller).                                                                                                                                                  |        |          |

### 2b. Mismatch safety check

| Check    | Step                                                                                     | Expected                                                                         | Actual | Comments |
| -------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ------ | -------- |
| ☐ PLAY-6 | On the next board, NS enters **Made =**, EW enters **Down −1** (deliberately different). | After both submit, both see **"Results Don't Match"** showing each side's entry. |        |          |
| ☐ PLAY-7 | Tap **Re-enter Result** on one device and enter the value matching the other side.       | The board confirms once they agree.                                              |        |          |

### 2c. Pass Out and Not Played

| Check    | Step                                                                                 | Expected                  | Actual | Comments |
| -------- | ------------------------------------------------------------------------------------ | ------------------------- | ------ | -------- |
| ☐ PLAY-8 | On another board, at the **Level** step tap **Pass Out** on both sides, then submit. | Confirms as "Pass Out".   |        |          |
| ☐ PLAY-9 | On another board, tap **Not Played** on both sides, then submit.                     | Confirms as "Not Played". |        |          |

### 2d. Finishing the round and moving

| Check     | Step                                                                                                                                                               | Expected                                  | Actual | Comments |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------- | ------ | -------- |
| ☐ PLAY-10 | After the last board of the round, tap **Next Board** / **Next Round**.                                                                                            | Advances.                                 |        |          |
| ☐ PLAY-11 | **Deal entry** (this game has **Allow Hand Entry** on): an **Enter cards** step may appear. Lay a full deal (four hands, 13 each) and **Save cards**, or **Skip**. | Saves or skips. It never blocks the move. |        |          |
| ☐ PLAY-12 | A **Move Info** screen names the next table and direction. Tap **Continue**.                                                                                       | Advances to the next round's info.        |        |          |
| ☐ PLAY-13 | Play through the remaining rounds the same way (Pass Out is quickest).                                                                                             | Each round confirms and advances.         |        |          |
| ☐ PLAY-14 | After the final round, the device shows the **leaderboard** with your pair highlighted.                                                                            | Final standings are shown.                |        |          |
| ☐ PLAY-15 | **Opening lead off:** on a different game created with **Record Opening Lead = No** (create one by hand, see [01](01-create-game.md)), enter a board.              | No **Opening Lead** step appears.         |        |          |

---

## 3. Scorecard (player)

Use the NS device from section 2 after a few boards are confirmed.

| Check     | Step                                                            | Expected                                                                                                                             | Actual | Comments |
| --------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------ | -------- |
| ☐ SCORE-1 | On a device that has played nothing, open **Menu → Scorecard**. | "No boards played yet. Your results will appear here as you play."                                                                   |        |          |
| ☐ SCORE-2 | After some boards are confirmed, open **Menu → Scorecard**.     | The **Scorecard** lists each board the pair has played with its result and score, and a **Total** row that carries the pair's total. |        |          |
| ☐ SCORE-3 | Confirm another board while the scorecard is open.              | The new board appears without a refresh.                                                                                             |        |          |

---

## 4. Change device / seat transfer (player devices)

**Setup:** `mp-live-nothing-played.sh` again (or continue section 2). Plant the **A1NS**
token on the NS device. Use a fresh browser as the spare.

| Check    | Step                                                                                                                   | Expected                                                                                                                                                                                                                                                                                                          | Actual | Comments |
| -------- | ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ XFER-1 | On the NS play screen, open the **Menu** (top-right).                                                                  | It lists **Scorecard**, **Handover**, **Withdraw**, **Change device**, **Pair details** and **Call Director**. Tap **Change device**: a **Change device** screen (not a pop-up) with a short code and "Once the code is used, this device will be signed out of the seat." The header back arrow returns to play. |        |          |
| ☐ XFER-2 | On the spare device: **Join Game → the event** → **Move a seat to this device** → enter the code → **Take over seat**. | The spare takes the NS seat and lands on the play screen. **No names are asked for**: it is the same pair.                                                                                                                                                                                                        |        |          |
| ☐ XFER-3 | Check the original NS device.                                                                                          | It is signed out: "This seat has moved to another device" with a **Back to main menu** button, and it no longer controls the seat. **Back to main menu** returns home.                                                                                                                                            |        |          |
| ☐ XFER-4 | On the active device, **Menu → Pair details**.                                                                         | The pair number (for example **Pair: 1NS**) and both names. Tap **Done**.                                                                                                                                                                                                                                         |        |          |
| ☐ XFER-5 | DIRECTOR **Manage Game → the game → Pairs**.                                                                           | The seat is still **Active** with the **same** pair. A change of device is not a substitution.                                                                                                                                                                                                                    |        |          |
| ☐ XFER-6 | Enter a **wrong** code on **Move a seat to this device**.                                                              | Rejected with a clear message. No seat moves.                                                                                                                                                                                                                                                                     |        |          |

The same **Move a seat to this device** entry is used to claim a **handover** code
(section 8) and a **reinstate** code ([03 — Manage Game](03-manage-game.md) `RE-*`).

---

## 5. Call Director (player + two director devices)

**Setup:** `mp-live-nothing-played.sh`. Plant the **A1NS** token on the player
device. Plant the director token on one device (DIRECTOR 1). On a second device
(DIRECTOR 2) claim director access with a share code, as in
[03 — Manage Game](03-manage-game.md) `SHARE-1..3`. Phones may stay silent until
tapped once, so tap each director device first.

| Check    | Step                                                                                                  | Expected                                                                                                                        | Actual | Comments |
| -------- | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ CALL-1 | Player: play header **Menu**.                                                                         | A **Call Director** item.                                                                                                       |        |          |
| ☐ CALL-2 | Tap **Call Director**, then **Cancel**.                                                               | "Call the director?" with **Call Director** and **Cancel**. Cancel sends nothing, and no director sees a popup.                 |        |          |
| ☐ CALL-3 | Tap **Call Director** → **Call Director**.                                                            | The player sees **Director called**: "The director has been asked to come to Table 1, Round 1."                                 |        |          |
| ☐ CALL-4 | Both director devices, on any screen.                                                                 | A chime and a **Director called** popup: "Go to Table 1, Round 1", the pair's names and the event.                              |        |          |
| ☐ CALL-5 | Player: call again before anyone answers.                                                             | "You have called 2 times." Both directors' popup updates to "They have called 2 times", with a second chime and no extra popup. |        |          |
| ☐ CALL-6 | Director 1: **Dismiss**.                                                                              | Director 1's popup closes. The player sees **The director is on the way**. Director 2 still has their popup.                    |        |          |
| ☐ CALL-7 | Director 2: **Dismiss**.                                                                              | Closes. The player sees nothing more.                                                                                           |        |          |
| ☐ CALL-8 | After round 2 starts, the player calls again.                                                         | The popup names the pair's **new** table and round.                                                                             |        |          |
| ☐ CALL-9 | Finalise the game (see [04 — Export Game](04-export-game.md)), then try to call from a player device. | Rejected with the game-is-finalised message.                                                                                    |        |          |

---

## 6. Resilience and reconnect

Use the game from section 2, part-way through.

| Check   | Step                                                                        | Expected                                                  | Actual | Comments |
| ------- | --------------------------------------------------------------------------- | --------------------------------------------------------- | ------ | -------- |
| ☐ RES-1 | Mid-game, **reload** a player's browser.                                    | Returns to the **first incomplete round**, not the start. |        |          |
| ☐ RES-2 | Turn a player device's WiFi off and on during play.                         | On reconnect it re-syncs current state automatically.     |        |          |
| ☐ RES-3 | Put two devices on the **same board's traveller** and make a change on one. | Both update live.                                         |        |          |
| ☐ RES-4 | Check `http://<box address>/healthz` again.                                 | Still `"status":"ok"`.                                    |        |          |

---

## 7. Withdrawing from your own phone

### 7a. Withdrawing from the round it is on

**Setup:** `mp-round1-played.sh`. Round 1 is played and everyone is in round 2.
Plant **A1NS** on the "withdrawing" device and **A3EW** on the "opponent" device.
They meet in **round 2**, table 1. Plant the director token on the DIRECTOR device.

| Check  | Step                                                                                                                | Expected                                                                                                                                                                                                                                                                                        | Actual | Comments |
| ------ | ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ WD-1 | Withdrawing device: play header **Menu**.                                                                           | A **Withdraw** item alongside Pair details, Handover and Change device.                                                                                                                                                                                                                         |        |          |
| ☐ WD-2 | Tap **Withdraw**.                                                                                                   | A **Withdraw** page headed, in bold, **"Withdraw your pair from the event?"**, then "You won't play any more boards, starting with the next board you haven't scored." and "Results you've already entered stand. This can't be undone from your device — if it's a mistake, ask the director." |        |          |
| ☐ WD-3 | Tap the header **back arrow** (there is no separate Cancel button, just the red **Withdraw** button at the bottom). | Back to play. DIRECTOR **Pairs** still shows 1NS **Active**.                                                                                                                                                                                                                                    |        |          |
| ☐ WD-4 | **Menu → Withdraw →** the red **Withdraw** button.                                                                  | Header **Withdrawn**: "Your pair has withdrawn. Your opponents will be moved on, and the director will decide how the boards you miss are scored." **Done** goes home.                                                                                                                          |        |          |
| ☐ WD-5 | Withdrawing device: **Join Game →** the event.                                                                      | The **seat picker** (with 1NS taken), not the play screen: the device has been signed out of A1NS.                                                                                                                                                                                              |        |          |
| ☐ WD-6 | Opponent device (A3EW), without a reload.                                                                           | **Moved on**: it now shows **round 3**, table 2 against **A2NS** (boards 1–3).                                                                                                                                                                                                                  |        |          |
| ☐ WD-7 | DIRECTOR **Pairs**.                                                                                                 | **1NS** shows **Withdrawn**: "Withdrew in round 2 — 6 boards not played".                                                                                                                                                                                                                       |        |          |
| ☐ WD-8 | DIRECTOR **Travellers → Board 4**.                                                                                  | **A1NS v A3EW** (round 2) shows **A40/60**: A1NS AVE−, A3EW AVE+.                                                                                                                                                                                                                               |        |          |
| ☐ WD-9 | **Results already entered stand:** DIRECTOR **Travellers → Board 1**.                                               | A1NS's round-1 result is unchanged.                                                                                                                                                                                                                                                             |        |          |

### 7b. Meeting a pair that has already withdrawn

**Setup:** `mp-withdrawal-ahead.sh`. Round 1 is played and A1NS has withdrawn
from round 3. Plant **A2EW** and **A3NS** on two devices; they meet in round 2,
table 3 (boards 1–3). A2EW's round-3 opponent (A1NS) has withdrawn.

| Check   | Step                                                                                                 | Expected                                                                                                                                     | Actual | Comments |
| ------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ WD-10 | Play round 2 on both devices (Pass Out is quickest). On A2EW, continue past **Move Info**.           | Round 3 info shows: "Your opponents have withdrawn, so these boards won't be played. Move on to the next round." The round can't be entered. |        |          |
| ☐ WD-11 | Tap **Move on to next round**.                                                                       | A2EW reaches the end of its session (the **leaderboard**).                                                                                   |        |          |
| ☐ WD-12 | **Not before the start:** on `unstarted-one-pair-seated.sh`, plant the A1NS token and open the game. | The **"You're seated"** screen offers **Leave table**, with no Menu and no Withdraw. Withdrawal only exists once play has started.           |        |          |

### 7c. Which events offer Withdraw

**Setup:** `swiss-pairs-mp-round1.sh`. Plant any player token it prints.

| Check    | Step                                  | Expected                                              | Actual | Comments |
| -------- | ------------------------------------- | ----------------------------------------------------- | ------ | -------- |
| ☐ GATE-1 | Open the player play header **Menu**. | There is **no Withdraw** item in a Swiss Pairs event. |        |          |

---

## 8. Handing a seat over to another pair

A **handover** (EBU White Book §2.4.7) is a different pair taking over a seat
part-way through. The pair who leaves keeps the boards it has **already scored**,
and the arriving pair plays **every board without a result yet**. The seat then
shows as **Substituted** on the director's **Pairs** screen. How the director
ranks it is in [03 — Manage Game](03-manage-game.md) `SUB-*`.

### 8a. Same device

**Setup:** `mp-round1-played.sh`. Plant **A2NS** on the stand-in device and the
director token on the DIRECTOR device.

| Check    | Step                                                                                                              | Expected                                                                                                                                                                                                                                                                                                                                       | Actual | Comments |
| -------- | ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ HAND-1 | Play header **Menu**.                                                                                             | A **Handover** item. It is offered in every game type, before and after scoring starts.                                                                                                                                                                                                                                                        |        |          |
| ☐ HAND-2 | Tap **Handover**.                                                                                                 | "A new pair is taking over this seat. Where will they play?" with two cards: **Same device** ("The new pair will use this device. Enter their names and carry on from the next board.") and **Different device** ("The new pair has their own phone or tablet. Show them a code to enter on it. This device will be signed out of the seat."). |        |          |
| ☐ HAND-3 | Tap **Same device**.                                                                                              | A **Handover** page: "Enter your names to take over this seat. You keep this device and carry on from the next board." with **Player 1** / **Player 2** search fields. **Take over this device** stays disabled until both are filled.                                                                                                         |        |          |
| ☐ HAND-4 | Enter two new players (for example **Sam Sub / Sue Sub**, via "Add guest" if needed) → **Take over this device**. | Back on the play screen, still at **round 2**, table 2. The device now plays for the new pair.                                                                                                                                                                                                                                                 |        |          |
| ☐ HAND-5 | **Menu → Pair details**.                                                                                          | Shows the **new** pair's names.                                                                                                                                                                                                                                                                                                                |        |          |
| ☐ HAND-6 | DIRECTOR **Pairs** (no refresh).                                                                                  | **2NS** shows blue **Substituted**. The card lists **both** pairs ("Sam Sub & Sue Sub", then "PA2NS North & PA2NS South"), with the detail line "A pair took over part-way through".                                                                                                                                                           |        |          |
| ☐ HAND-7 | Tap **2NS**.                                                                                                      | Each pair shows its board count: the new pair **6 boards**, the original pair **3 boards** (the round-1 boards it scored).                                                                                                                                                                                                                     |        |          |
| ☐ HAND-8 | Play round 2 on this device and A1EW's.                                                                           | Boards confirm normally. The travellers show the **new** pair's names on boards 7–9 and the original pair's names on boards 4–6.                                                                                                                                                                                                               |        |          |

### 8b. Different device

**Setup:** a fresh `mp-round1-played.sh`. Plant **A2NS** on the stand-in device. The
arriving pair uses a fresh browser with no token.

| Check     | Step                                                                                                               | Expected                                                                                                                                                                                                                                                         | Actual | Comments |
| --------- | ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ HAND-9  | Stand-in: **Menu → Handover → Different device**.                                                                  | A code, with "On the arriving pair's device, open this game, choose **Move a seat to this device**, enter the code below, then enter their names.", "Expires in 5:00", and "Once the arriving pair claims the code, this device will be signed out of the seat." |        |          |
| ☐ HAND-10 | Arriving device: **Join Game →** the event → **Move a seat to this device** → enter the code → **Take over seat**. | A name step: **"Take over this seat"** / "Another pair has been playing this seat. Enter your names to take over from the next board."                                                                                                                           |        |          |
| ☐ HAND-11 | Enter two players → **Take over seat**.                                                                            | The arriving device lands on the A2NS play screen (round 2).                                                                                                                                                                                                     |        |          |
| ☐ HAND-12 | Stand-in device.                                                                                                   | "This seat has moved to another device" with **Back to main menu**. It can no longer play the seat.                                                                                                                                                              |        |          |
| ☐ HAND-13 | DIRECTOR **Pairs** (no refresh).                                                                                   | **2NS** turns **Substituted**, listing both pairs.                                                                                                                                                                                                               |        |          |
| ☐ HAND-14 | Arriving device: tap **Back** on the name step instead of submitting, then claim again with the same code.         | The code still works: it is only used up once the names are submitted.                                                                                                                                                                                           |        |          |

### 8c. Who can take over, and coming back

**Setup:** `mp-substituted.sh`. Seat A2NS was already handed over to **SubA2NS
North / South**, who have round 3 (boards 1–3) to play. Plant the **A2NS** token
(the arriving pair) on one device and **A3EW** on another (A2NS's round-3
opponent). The seeder also prints the original pair's **retired** token for A2NS.

| Check   | Step                                                                                                                                                                                                            | Expected                                                                                                                                              | Actual | Comments |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ RET-1 | **Menu → Handover → Same device**, and enter the **current** pair's own names (SubA2NS North / SubA2NS South).                                                                                                  | Rejected: "That pair is already playing this seat."                                                                                                   |        |          |
| ☐ RET-2 | Same, but enter a **third** pair (for example Tom Third / Tess Third).                                                                                                                                          | Rejected: "This seat already has a substitute. Only the pair who played it earlier (PA2NS North & PA2NS South) can take it back."                     |        |          |
| ☐ RET-3 | Play **board 1** of round 3 (with the A3EW device). Then **Menu → Handover → Same device**, entering the **original** pair (PA2NS North / PA2NS South). Names in either order, any capitalisation.              | Accepted: the original pair is back. DIRECTOR **Pairs** still shows **Substituted** (one substitute), now **original 8 boards / substitute 1 board**. |        |          |
| ☐ RET-4 | On a fresh `mp-substituted.sh`, do the same return **before** the substitute plays anything.                                                                                                                    | Accepted. **2NS** goes back to **Active** with the original pair's names: a substitute who played nothing leaves no trace.                            |        |          |
| ☐ RET-6 | **Old tokens die:** on a fresh browser, plant the original pair's **retired** token that the seeder printed, then **Join Game →** the event.                                                                    | The seat picker opens (the device is not treated as holding A2NS).                                                                                    |        |          |
| ☐ RET-7 | **Teams limit:** run `teams-imp-vp-round1.sh`. Plant the **A1NS** token. **Menu → Handover** and hand the seat over to a new pair. Then plant **A1EW** (same team) and try to hand it over to another new pair. | The second is rejected: "This team already has a substitute. A team can have at most six players."                                                    |        |          |

---

## 9. Seats that are empty or late (player)

**Setup:** `mp-empty-seat-running-late.sh`. Rounds 1–2 are played except the boards
against **A3EW**, which is empty and marked **Expected late**. Plant the **A1NS**
token: A1NS is due to meet the empty A3EW in **round 2** (boards 4–6). Plant the
director token on the DIRECTOR device.

### 9a. The opponent of an empty seat

| Check   | Step                                                                                                                                          | Expected                                                                                                                                                                                                                                          | Actual | Comments |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ RUN-1 | Open the game on the A1NS device.                                                                                                             | It sits on **round 2** with the amber notice: "Your opponents haven't arrived yet — they're running late. Wait for them and this round will open automatically when the director seats them. If they're missing this round, move on to the next." |        |          |
| ☐ RUN-2 | Confirm the round **can't be entered** and a **Move on to next round** button is offered. **Don't tap it yet** (`LATE-5` needs A1NS to wait). | As described.                                                                                                                                                                                                                                     |        |          |

### 9b. Seating a latecomer live

The latecomer uses a fresh browser with no token. Keep A1NS waiting on round 2.

| Check    | Step                                                         | Expected                                                                                                                    | Actual | Comments |
| -------- | ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ LATE-1 | Latecomer: **Join Game →** the E2E event → **Table 3 → EW**. | The seat can be taken: it was never filled.                                                                                 |        |          |
| ☐ LATE-2 | Enter two names → **Enter Pair**.                            | Seated, starting at the **round the room is on**: **round 2**, table 1 against **A1NS** (boards 4–6), not round 1.          |        |          |
| ☐ LATE-3 | DIRECTOR **Pairs** (no refresh).                             | **3EW** turns amber **Late**: "Arrived in round 2 — 3 boards missed".                                                       |        |          |
| ☐ LATE-5 | A1NS device (still on round 2).                              | **Without a reload**, the running-late notice is replaced by a normal round 2 against the late pair, with boards 4–6 ready. |        |          |
| ☐ LATE-6 | Play boards 4–6 on both devices.                             | They confirm normally and count as real results.                                                                            |        |          |

### 9c. Moving on from a missing opponent

**Setup:** a fresh `mp-empty-seat-running-late.sh`. Plant **A1NS**.

| Check   | Step                                     | Expected                                                                    | Actual | Comments |
| ------- | ---------------------------------------- | --------------------------------------------------------------------------- | ------ | -------- |
| ☐ RUN-9 | A1NS device → **Move on to next round**. | Lands on **round 3**, table 1 against **A2EW** (boards 7–9), ready to play. |        |          |

### 9d. A late pair that is already in the game

**Setup:** `mp-late-arrived.sh`. A3EW arrived in round 2. Plant the **A3EW** and **A1NS** tokens on two devices.

| Check    | Step                           | Expected                                                      | Actual | Comments |
| -------- | ------------------------------ | ------------------------------------------------------------- | ------ | -------- |
| ☐ LATE-9 | Open the game on both devices. | Both open round 2, table 1, with boards 4–6 ready. Play them. |        |          |

---

## 10. A finished game

**Setup:** `mp-all-played.sh`. Every board is played, so the game is hidden from
**Join Game** and **Display Game**. Open it by address:
`http://<box address>/game/<gameId>/display` (the script prints the id).

| Check   | Step                                                                                                                                             | Expected                                                                                                                                                                                            | Actual | Comments |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ DEL-4 | Plant a player token for any seat (for example **A1NS**) and open an old join or play link for the game (`/game/<gameId>/play`).                 | Redirected to the game's **leaderboard**, not the seat picker or a play screen.                                                                                                                     |        |          |
| ☐ RET-5 | **Nothing left to play:** on the finished game, try **Menu → Handover → Same device** with new names, if the device still reaches a play screen. | Rejected: "Every board here already has a result — nothing to hand over." If the device is redirected to the leaderboard first (`DEL-4`), the case cannot be reached from the screens: record that. |        |          |
