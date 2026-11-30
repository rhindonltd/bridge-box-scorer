# 01 — Create Game

Everything from the home screen up to pressing **Start Game**: the create form,
the **Set Up Game** menu, **Tables**, **Movement**, **Timer**, seating by hand,
the start rules, and **Delete Game** before play. What happens after the game
has started is in [03 — Manage Game](03-manage-game.md).

**No script is needed for this file.** Every test here builds its own game from
the **Create Game** button, which is the thing being tested. Where a check needs
a seated field, you seat the pairs by hand (section 7). One optional shortcut is
given for the start-rule checks that need a seated field (see below).

**Devices:** DIRECTOR, plus one or two player devices for section 7.
**Before you start:** the environment checks `ENV-1..5` in the [README](README.md) pass.

**Optional shortcut.** To skip seating by hand for `START-5` and `EL-1..8`, run
[`scripts/unstarted-one-seat-empty.sh`](scripts/unstarted-one-seat-empty.sh). It
creates an unstarted 3-table game with every seat filled except `A3EW`. Plant
the director token it prints (see [README → Plant a token](README.md#plant-a-token)),
then open **Create Game → Not started yet → the game**. Use it only for those
checks; the rest of this file starts from a new game.

---

## 1. Home screen and navigation (DIRECTOR)

| Check    | Step                                     | Expected                                                                                                         | Actual | Comments |
| -------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ HOME-1 | On the home screen, look at the buttons. | Five buttons: **Join Game**, **Create Game**, **Manage Game**, **Export Game**, **Display Game**.                |        |          |
| ☐ HOME-2 | Look at the top-right corner.            | A **Settings** cog (covered in [06 — Settings](06-settings.md)). The version is shown at the foot of the screen. |        |          |
| ☐ HOME-3 | Tap **Join Game**, then the back arrow.  | A "Select Game" list (or an empty state), then home.                                                             |        |          |
| ☐ HOME-4 | Tap **Manage Game**, then back.          | A list of started games that are not finalised (may include games from other dates), then home.                  |        |          |
| ☐ HOME-5 | Tap **Display Game**, then back.         | A "Display Game" list, then home.                                                                                |        |          |
| ☐ HOME-6 | Tap **Export Game**, then back.          | A list of finalised games only (likely empty), then home.                                                        |        |          |

---

## 2. The create form (DIRECTOR)

The create form is one page called **Game Details**.

| Check       | Step                                                                                               | Expected                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Actual | Comments |
| ----------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ | -------- |
| ☐ CREATE-1  | From home tap **Create Game**, then **New Game**.                                                  | The **Create Game** screen shows a **New Game** button and a **Not started yet** list of games created but not started ("No games are waiting to be started." when there are none). **New Game** opens **Game Details** with **Event Name**, **Director Name**, **Event Type**, **Scoring**, **Record Opening Lead**, **Allow Hand Entry** and **Create Game** at the bottom. There is no **Next** button. The back arrow returns to the Create Game screen. |        |          |
| ☐ CREATE-2  | Type Event Name `Manual Test Pairs`, Director Name `Test Director`.                                | Both entered.                                                                                                                                                                                                                                                                                                                                                                                                                                                |        |          |
| ☐ CREATE-3  | **Validation:** clear Event Name (or Director), then tap **Create Game**.                          | The empty field is outlined in red and no game is created.                                                                                                                                                                                                                                                                                                                                                                                                   |        |          |
| ☐ CREATE-4  | Refill both.                                                                                       | The red outline clears.                                                                                                                                                                                                                                                                                                                                                                                                                                      |        |          |
| ☐ CREATE-5  | Open **Event Type**.                                                                               | Four options: **Pairs**, **Teams**, **Swiss Pairs**, **Swiss Teams**. **Pairs** is selected. Leave it on **Pairs**.                                                                                                                                                                                                                                                                                                                                          |        |          |
| ☐ CREATE-6  | With **Pairs** selected, open **Scoring**.                                                         | **Matchpoints** and **Cross-IMPs**. Leave it on **Matchpoints**.                                                                                                                                                                                                                                                                                                                                                                                             |        |          |
| ☐ CREATE-6a | Switch **Event Type** to **Swiss Pairs**.                                                          | **Scoring** still offers **Matchpoints** and **Cross-IMPs** (each is converted to Victory Points as the event is played).                                                                                                                                                                                                                                                                                                                                    |        |          |
| ☐ CREATE-7  | Switch **Event Type** to **Teams**.                                                                | **Scoring** offers **IMP (Victory Points)**, **IMP (aggregate)** and a board-comparison option (**Point-a-Board** in the UK, **Board-a-Match** in the US).                                                                                                                                                                                                                                                                                                   |        |          |
| ☐ CREATE-8  | Switch **Event Type** to **Swiss Teams**.                                                          | **Scoring** shows the fixed text **IMP (Victory Points)** instead of a dropdown.                                                                                                                                                                                                                                                                                                                                                                             |        |          |
| ☐ CREATE-9  | Switch back to **Pairs**. Set **Record Opening Lead** = **No** and **Allow Hand Entry** = **Yes**. | The toggles update.                                                                                                                                                                                                                                                                                                                                                                                                                                          |        |          |
| ☐ CREATE-10 | **Back-nav:** tap the back arrow, then **New Game** again.                                         | Back on the Create Game screen with nothing created. The form opens again. Refill it as in CREATE-2 and CREATE-9.                                                                                                                                                                                                                                                                                                                                            |        |          |
| ☐ CREATE-11 | Tap **Create Game**.                                                                               | You land on the **Set Up Game** menu for the new game, with **Game Details**, **Tables**, **Movement**, **Timer**, **Start Game**, **Share Director Access** and a red **Delete Game**.                                                                                                                                                                                                                                                                      |        |          |
| ☐ CREATE-12 | Back arrow to the main menu, then **Create Game** again.                                           | `Manual Test Pairs` is listed under **Not started yet**. Tapping it opens its **Set Up Game** menu. It is **not** listed under **Manage Game**.                                                                                                                                                                                                                                                                                                              |        |          |

> **Known issue (from an earlier run):** on `CREATE-8` the fixed **IMP
> (Victory Points)** text should sit on the right, where the dropdown is, and
> the label should stay bold. Record whether this is still the case.

> **BridgeWebs (optional):** if the club has BridgeWebs configured with events
> for today ([06 — Settings](06-settings.md) `SET-11/12`), a **Use BridgeWebs
> Event** toggle appears above Event Name. Set it to **Yes**, confirm a dropdown
> lists events, pick one, confirm the name is filled in, then set it to **No** to
> type freely. (`CREATE-BW-1`)

---

## 3. The Set Up Game menu (DIRECTOR)

Setup starts at the **Set Up Game** menu. Its buttons open the setup pages. The
menu and those pages have no header menu. The back arrow on each page returns
to the menu.

| Check    | Step                                                                                         | Expected                                                                                                                                             | Actual | Comments |
| -------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ MENU-1 | Open **Set Up Game** (after creating a game, or from **Create Game → Not started yet**).     | Buttons **Game Details**, **Tables**, **Movement**, **Timer**, **Start Game**, **Share Director Access**, and a red **Delete Game**. No header menu. |        |          |
| ☐ MENU-2 | Tap **Tables**, **Movement**, **Timer** and **Start Game** in turn, going back between them. | Each lands on the matching page, with no header menu.                                                                                                |        |          |
| ☐ MENU-3 | On Tables, Movement, Timer or Start Game tap the back arrow.                                 | Returns to the **Set Up Game** menu.                                                                                                                 |        |          |
| ☐ MENU-4 | Tap **Game Details**, change the name, then **Save**.                                        | Event details open pre-filled. Saving returns to the menu and the new name shows in the header.                                                      |        |          |
| ☐ MENU-5 | Tap **Delete Game**.                                                                         | The delete confirmation (the full delete flow is `DEL-*` in [03 — Manage Game](03-manage-game.md)).                                                  |        |          |
| ☐ MENU-6 | Tap **Share Director Access** on the menu.                                                   | The share screen with a code. The full share and claim flow is `SHARE-*` in [03 — Manage Game](03-manage-game.md).                                   |        |          |
| ☐ MENU-7 | On **Game Details**, change **Scoring** to a different value.                                | The app asks before changing it, and choosing the change clears the selected movement.                                                               |        |          |

---

## 4. Tables

| Check      | Step                                                                | Expected                                                                                                                                                                                                                                           | Actual | Comments |
| ---------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ SETUP-1  | On **Tables**, use the stepper to set **3** tables.                 | The card reads "3 tables" and three **Manage table** cards show **North / South / East / West** as **Empty**. (A new game starts at 5 tables.)                                                                                                     |        |          |
| ☐ SETUP-2  | Before a movement is chosen, look under the header.                 | No "Select a movement" banner: the movement is chosen on the **Movement** page.                                                                                                                                                                    |        |          |
| ☐ SETUP-3  | Tap a table card to open the **"Table {n}"** dialog, then **Done**. | The dialog shows **North / South** and **East / West** rows. Each empty row has an **Expected late** toggle (No / Yes) with "Start without this pair; seat them when they arrive." **Done** closes it. (The expected-late rules are in section 8.) |        |          |
| ☐ SETUP-3a | Change the table count after choosing a movement (section 5).       | A banner says the section's movement no longer fits its table count and asks you to update the movement.                                                                                                                                           |        |          |

---

## 5. Movement

| Check      | Step                                                                                               | Expected                                                                                                                 | Actual | Comments |
| ---------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ------ | -------- |
| ☐ SETUP-4  | Open **Movement** (3 tables set).                                                                  | A picker with recommendation cards grouped by "{n} boards". Each card shows rounds, boards per round and boards per set. |        |          |
| ☐ SETUP-5  | Tap a **Standard Mitchell** card.                                                                  | A preview dialog titled with the movement name, showing the round and table breakdown.                                   |        |          |
| ☐ SETUP-6  | Tap **Select Movement**.                                                                           | The dialog closes. On **Tables** the section shows "Movement: {name}".                                                   |        |          |
| ☐ SETUP-7  | Back on **Tables**, confirm each table shows its **boards to put out** (for example "Boards 1–3"). | Board guidance appears.                                                                                                  |        |          |
| ☐ SETUP-7a | Set an **even** table count (for example 4) and open **Movement**.                                 | The cards change to suit the count (for example Howell movements). A Mitchell is only offered for an odd count.          |        |          |

### 5a. Teams movements

Create a second game with **Event Type = Teams**. A team is the two pairs at one
home table, so the table count is the team count.

| Check     | Step                                 | Expected                                                                                                                                             | Actual | Comments |
| --------- | ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ TMOVE-1 | Set **5** tables, open **Movement**. | Team movement cards for 5 teams, including **American Whist** (offered for an odd team count). Tap one to see its preview, then **Select Movement**. |        |          |
| ☐ TMOVE-2 | Set **4** tables, open **Movement**. | Cards for 4 teams, including **Circulation**, **Thurner** and **Stagger**.                                                                           |        |          |
| ☐ TMOVE-3 | Set **2** tables, open **Movement**. | A **Head to Head** card (two teams, one match).                                                                                                      |        |          |

### 5b. Swiss setup

Create a game with **Event Type = Swiss Pairs**, then open **Movement**.

| Check       | Step                                                                                                                                      | Expected                                                                                                                                                                                                                  | Actual | Comments |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ SWSETUP-1 | Open **Movement**.                                                                                                                        | A Swiss form with steppers for **Tables**, **Rounds** and **Boards per round**, and a per-round table where each round is **Bye** or **Half matches** (used only if the field is odd). **Select Movement** at the bottom. |        |          |
| ☐ SWSETUP-2 | Set 4 tables, 3 rounds, 3 boards per round. Choose **Half matches** for round 2 and leave the others on **Bye**. Tap **Select Movement**. | Saved. The Tables page shows the Swiss movement for the section.                                                                                                                                                          |        |          |
| ☐ SWSETUP-3 | Tap the info button beside **Bye** and beside **Half matches**.                                                                           | Each explains what it does: **Bye** sits one pair out, credited an average-plus result. **Half matches** has three pairs play two half matches, with the other two compensated for the half they miss.                    |        |          |
| ☐ SWSETUP-4 | On **Tables**, open a seated table's dialog (seat a pair first, section 7).                                                               | Each seated pair has a **Stationary** toggle (No / Yes) in a Swiss event only. A stationary pair keeps its round-1 table and direction for the whole event.                                                               |        |          |
| ☐ SWSETUP-5 | Swiss Teams: create a game with **Event Type = Swiss Teams** and open **Movement**.                                                       | A teams form with the team count, rounds and boards per round. With an **odd** team count each round is **Bye**, **Short** or **Long**, with an info button beside each (a long triple spans two rounds).                 |        |          |
| ☐ SWSETUP-6 | Swiss Pairs: set **1** table, seat one pair and leave the other seat empty, choose **Half matches** for a round, then try **Start Game**. | Blocked: half matches "needs at least three pairs (two tables)".                                                                                                                                                          |        |          |
| ☐ SWSETUP-7 | Swiss Teams: set **1** table (one team), set a round to **Short** or **Long**, then try **Start Game**.                                   | Blocked: "needs at least three teams — add a table, or switch to the bye option".                                                                                                                                         |        |          |

---

## 6. Timer (setup)

The live controls are in [03 — Manage Game](03-manage-game.md) (`TIMER-*`).

| Check      | Step                                                                                                 | Expected                                                                                    | Actual | Comments |
| ---------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ SETUP-8  | Open **Timer**.                                                                                      | Config: "Timing" (Per Round / Per Board), "Play Duration", "Move Duration", "Warning at…".  |        |          |
| ☐ SETUP-9  | Set **Play Duration** 0 min 30 sec and **Move Duration** 0 min 15 sec.                               | Values update. They **auto-save**: there is no Save button.                                 |        |          |
| ☐ SETUP-10 | Tap **+ Add break**, set it after round 1 with a duration of 1 min. Then **Remove** it (or keep it). | The break row appears with no "invalid break" warning. It is removed or kept as chosen.     |        |          |
| ☐ SETUP-11 | Switch **Timing** to **Per Board**, enter a time per board, then back to **Per Round**.              | The play duration is derived from the per-board time, and the toggle is restored on reload. |        |          |
| ☐ SETUP-12 | Leave the page and come back to **Timer**.                                                           | The values you set are still there.                                                         |        |          |

---

## 7. Players take seats (DIRECTOR + player devices)

Use a 3-table Mitchell game (`Manual Test Pairs`, section 4 and 5 done). Keep the
DIRECTOR on **Tables** to watch seats fill live. Full player-side seating
checks (seat picker, duplicate guard, leaving a table) are in
[02 — Join Game](02-join-game.md); this section only seats the field.

| Check    | Step                                                                                                                                          | Expected                                                     | Actual | Comments |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ | ------ | -------- |
| ☐ SEAT-1 | **NS device:** home → **Join Game → "Manual Test Pairs"** → **Table 1** → **NS**. North = `Alice North`, South = `Bob South`. **Enter Pair**. | Seated.                                                      |        |          |
| ☐ SEAT-2 | **DIRECTOR:** watch Table 1.                                                                                                                  | Alice and Bob appear on Table 1 **live**, with no refresh.   |        |          |
| ☐ SEAT-3 | Seat the other five seats (Table 1 EW, Tables 2 and 3, both directions) on the player devices or spares. Use guest names.                     | All six seats filled.                                        |        |          |
| ☐ SEAT-4 | **DIRECTOR:** open a table with a seated pair.                                                                                                | The pair's row shows its names and an **Evict pair** button. |        |          |

---

## 8. Start rules

| Check     | Step                                                                                                                                                        | Expected                                                                                                                                                                                                                                                                                                      | Actual | Comments |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ START-1 | With the field seated, open **Start Game** from the **Set Up Game** menu.                                                                                   | A readiness panel.                                                                                                                                                                                                                                                                                            |        |          |
| ☐ START-2 | Confirm it reads ready.                                                                                                                                     | For example **"Everything's ready"**, with no blocking issues listed.                                                                                                                                                                                                                                         |        |          |
| ☐ EL-1    | Tap **Table 3**; look at the **East / West** row.                                                                                                           | If empty, an **Expected late** toggle (**No / Yes**) with "Start without this pair; seat them when they arrive."                                                                                                                                                                                              |        |          |
| ☐ EL-2    | Look at a **seated** row.                                                                                                                                   | An **Evict pair** button and no expected-late toggle.                                                                                                                                                                                                                                                         |        |          |
| ☐ EL-3    | Evict one pair (for example Table 3 EW) and leave it unmarked. Back to the **Set Up Game** menu → **Start Game**.                                           | **Ready**: one empty seat is the single permitted **sit-out**.                                                                                                                                                                                                                                                |        |          |
| ☐ EL-4    | Back on **Tables**, evict **table 2's N/S** pair too (Table 2 → **Evict pair** → confirm). Open **Start Game**.                                             | **Blocked**, with both: "One or more tables have only one pair seated. Seat both pairs, mark the empty seat as expected late, or leave the whole table empty." and "More than one pair is missing. A session allows at most one sit-out — mark the other empty seats as expected late to start without them." |        |          |
| ☐ START-5 | (Same state as EL-4.) Confirm the game cannot be started.                                                                                                   | The game cannot be started. The readiness panel lists each problem under its section.                                                                                                                                                                                                                         |        |          |
| ☐ EL-5    | Mark **both** empty seats **Expected late = Yes** (Table 3 E/W, Table 2 N/S). **Done** → **Start Game**.                                                    | **Ready**: any number of seats may be expected late.                                                                                                                                                                                                                                                          |        |          |
| ☐ EL-6    | Set both toggles back to **No**. Seat a pair at table 2 N/S again, then evict **table 3's N/S** pair so the whole of table 3 is empty. Open **Start Game**. | **Blocked** with only "More than one pair is missing…": no half-table message, because table 3 is wholly empty.                                                                                                                                                                                               |        |          |
| ☐ EL-7    | Mark both table-3 seats **Expected late = Yes**.                                                                                                            | Ready to start with table 3 empty.                                                                                                                                                                                                                                                                            |        |          |
| ☐ START-3 | Seat everyone again (or keep the EL-7 state) and tap **Start Game**.                                                                                        | The game starts. You return to the **main menu**. **Manage Game → this game** opens the **Manage Game Menu**, whose back arrow returns to the main menu. The timer (if set) is ready on the Timer screen.                                                                                                     |        |          |
| ☐ START-4 | **Player devices:** open the game.                                                                                                                          | Players move into round play: "Table 1, Round 1".                                                                                                                                                                                                                                                             |        |          |
| ☐ START-6 | After the start, look at the **Manage Game Menu**.                                                                                                          | **Travellers**, **Deals**, **Movement**, **Timer**, **Pairs** (**Teams** in a Teams event), **Finalise Game** and a red **Delete Game**. **Review Mismatches** appears in a Swiss event. There is no **Set Up Game** and no **Share Director Access** button (that is in the header **Menu**, `SHARE-*`).     |        |          |
| ☐ EL-8    | If you started with table 3 empty (EL-7): **Manage Game Menu → Pairs**.                                                                                     | Table 3's two seats show a **Not arrived** badge, headed by their pair numbers. Seated pairs offer **Withdraw this pair**, not **Evict**. (More in [03 — Manage Game](03-manage-game.md) `PAIRS-*`.)                                                                                                          |        |          |
| ☐ PAIRS-1 | On a game that has **not** started, replace the end of the address with `/manage` (`/game/<gameId>/manage`).                                                | The Manage Game Menu offers **Set Up Game** and **Delete Game** only. There is no **Travellers**, **Deals**, **Movement**, **Timer**, **Pairs** or **Finalise Game** until the game has started.                                                                                                              |        |          |

---

## 9. Delete before play (DIRECTOR)

| Check    | Step                                                                             | Expected                                                                          | Actual | Comments |
| -------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------ | -------- |
| ☐ CDEL-1 | On a new unstarted game's **Set Up Game** menu tap **Delete Game**, then cancel. | The game is kept.                                                                 |        |          |
| ☐ CDEL-2 | Tap **Delete Game** again and confirm.                                           | The game is removed and no longer listed under **Create Game → Not started yet**. |        |          |

---

## 10. Multiple sections

| Check    | Step                                                                                                                                                                         | Expected                                                                                                                                                                        | Actual | Comments |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ SEC-1  | Create a new Pairs game. On **Tables** (or **Movement**) tap **Split into sections**. Choose **Add new** or **Split existing**, name the sections, then **Add** / **Split**. | Section **pills** appear (Section A, Section B) with a **+ Add section** pill. Splitting divides the existing tables between the sections.                                      |        |          |
| ☐ SEC-2  | Set a table count and pick a movement **for each** section independently.                                                                                                    | Both sections are configured.                                                                                                                                                   |        |          |
| ☐ SEC-3  | Seat both sections (players pick their table under the correct **section heading**) and **Start Game**.                                                                      | The game starts across both sections.                                                                                                                                           |        |          |
| ☐ SEC-3a | With more than one section, find **Combined ranking across sections** on **Tables** and set it to **Separate**.                                                              | The toggle shows **Separate** / **Combined**. With **Separate** only per-section rankings are produced (check on the display, [05 — Display Game](05-display-game.md) `SEC-6`). |        |          |
