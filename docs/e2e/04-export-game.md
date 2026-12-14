# 04 — Export Game

Finalising a game and getting the results out: the **Finalise Game** checks, the
read-only lock, **Export Game** for players and for the director (USEBIO and PBN
downloads, tournament level, BridgeWebs and EBU upload) and **Reopen game**.

**Devices:** DIRECTOR, plus a player device (to see what a player can export).
**Before you start:** the environment checks `ENV-1..5` in the [README](README.md) pass.

## How to set up each section

Each section starts with a **Setup** line naming a script. Run it **before** the
section, plant the **director token** it prints on the DIRECTOR device (see
[README → Plant a token](README.md#plant-a-token)), and plant a player token on the
player device where a section says so. Running a script again builds a **new**
game with the time in its name; pick the newest.

| Script                                                                 | Game it builds                                  | Used in |
| ---------------------------------------------------------------------- | ----------------------------------------------- | ------- |
| [`mp-in-progress.sh`](scripts/mp-in-progress.sh)                       | Matchpoints, rounds 1–2 played, round 3 not.    | 1       |
| [`mp-all-played.sh`](scripts/mp-all-played.sh)                         | Matchpoints, every board played, hand entry on. | 2, 3, 4 |
| [`mp-withdrawn.sh`](scripts/mp-withdrawn.sh)                           | A1NS withdrew from round 3 (absent boards).     | 5       |
| [`mp-substituted-all-played.sh`](scripts/mp-substituted-all-played.sh) | Seat A2NS handed over, every board played.      | 6       |
| [`teams-imp-vp-all-played.sh`](scripts/teams-imp-vp-all-played.sh)     | Teams IMP (VP), 5 teams, every board played.    | 7       |
| [`swiss-pairs-mp-odd-round1.sh`](scripts/swiss-pairs-mp-odd-round1.sh) | Swiss Pairs, 7 pairs, 3 rounds, round 1 played. | 8       |

---

## 1. Finalise is blocked until every result is in

**Setup:** `mp-in-progress.sh`. Round 3 has not been played.

| Check    | Step                                                                        | Expected                                                                                                           | Actual | Comments |
| -------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------ | -------- |
| ☐ EXP-1  | Manage Game Menu → **Finalise Game**.                                       | The screen lists what's outstanding (the boards by name when only a few remain) and offers **no** finalise button. |        |          |
| ☐ EXP-2  | Try `/game/<gameId>/export` on a player device, and on the director device. | The player is sent to the main menu. The director is sent to **Finalise Game**. Nothing can be downloaded yet.     |        |          |
| ☐ EXP-2a | Home → **Export Game**.                                                     | The game is **not** listed: only finalised games are.                                                              |        |          |

---

## 2. Finalise and the read-only lock

**Setup:** `mp-all-played.sh`. Every result is in. Plant a player token (any seat,
for example **A1NS**) on the player device.

| Check    | Step                                                                                                                        | Expected                                                                                                                                           | Actual | Comments |
| -------- | --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ EXP-3  | Manage Game Menu → **Finalise Game** → **Tap to Finalise Game** → **Finalise**.                                             | **Everything's in** is shown before you finalise. You then return to the main menu. The game has gone from **Manage Game** (and Join and Display). |        |          |
| ☐ EXP-4  | **Read-only:** on a player device try to enter a result. As director open an old Manage Game link (for example Travellers). | The result is refused ("This game is finalised. Reopen it to make changes."). The manage link goes to the game's **Export Game** page instead.     |        |          |
| ☐ EXP-4a | Open an old join or play link for the finalised game on a player device.                                                    | Redirected to the game's **leaderboard**, not the seat picker (see `DEL-4` in [02 — Join Game](02-join-game.md)).                                  |        |          |

---

## 3. What a player can export

**Setup:** the game finalised in section 2.

| Check    | Step                                                            | Expected                                                                                                                               | Actual | Comments |
| -------- | --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ EXP-5  | On a **player** device: main menu → **Export Game** → the game. | Only finalised games are listed. The page shows **Download USEBIO** and **Download PBN** only: no tournament level, uploads or Reopen. |        |          |
| ☐ EXP-6  | Player: **Download USEBIO**. Open the file.                     | The USEBIO is non-empty with the event name, the **club details** from [06 — Settings](06-settings.md) `SET-9/10` and the results.     |        |          |
| ☐ EXP-6a | Player: **Download PBN** on a game where no deals were entered. | The message "No deals entered" and no file.                                                                                            |        |          |

---

## 4. Director export, tournament level and PBN

**Setup:** `mp-all-played.sh` again, with deals entered before finalising so the PBN has
content: in [03 — Manage Game](03-manage-game.md) §5 either enter a board by hand
(`RULE-28..30`) or import the sample file (`RULE-31..35`, `npm run pbn-samples`).
Then finalise it.

| Check    | Step                                                                                                           | Expected                                                                                                                                        | Actual | Comments |
| -------- | -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ EXP-6b | Player: **Download PBN**. Open the file.                                                                       | The PBN contains the entered deals, and only those.                                                                                             |        |          |
| ☐ EXP-7  | On the **director** device open the same export page. Change **Tournament Level**, then download USEBIO again. | The director controls show (tournament level, uploads if configured, **Reopen game**). The new file carries the new level's masterpoint fields. |        |          |
| ☐ EXP-7a | Change the **Tournament Level** with the network down (or the server stopped).                                 | The level snaps back to its previous value and an error is shown.                                                                               |        |          |

---

## 5. Absent boards don't block finalising

**Setup:** `mp-withdrawn.sh`. A1NS withdrew from round 3, so boards 7–9 against A2EW are
absent. Plant the director token and the **A2EW** and **A3NS** player tokens.

| Check   | Step                                                                                                                                | Expected                                                                                                                              | Actual | Comments |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ EXP-8 | Play the remaining round-3 boards at tables 2 and 3 (or override them in Travellers). Then open **Finalise Game**.                  | **Everything's in**: the withdrawn pair's absent boards count as resolved, whichever treatment is chosen.                             |        |          |
| ☐ EXP-9 | Finalise and export with the treatment on **AVE− / AVE+**, then reopen (`EXP-10`), switch to **Remove**, finalise and export again. | With AVE, the absent boards appear with their AVE result. With Remove, those boards are left out. The leaderboard and the file agree. |        |          |

---

## 6. Reopen a finalised game

**Setup:** any finalised game from the sections above, on the director device.

| Check     | Step                                    | Expected                                                                                              | Actual | Comments |
| --------- | --------------------------------------- | ----------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ EXP-10  | Director: **Reopen game** → **Reopen**. | Back to the main menu. The game is in **Manage Game** again, gone from **Export Game**, and editable. |        |          |
| ☐ EXP-10a | Tap **Reopen game**, then **Cancel**.   | The game stays finalised.                                                                             |        |          |

---

## 7. Substituted seats and teams in the file

**Setup:** `mp-substituted-all-played.sh` for `SUB-USEBIO-1` (every board played, so it can
be finalised). `teams-imp-vp-all-played.sh` for `EXP-12`.

| Check          | Step                                                                                                                                                                                                | Expected                                                                                                                                                                              | Actual | Comments |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ SUB-USEBIO-1 | Finalise `mp-substituted-all-played.sh`. **Download USEBIO**. With the seat on **One line** (the default), look at seat 2NS. Then reopen, set **Two lines** (`SUB-8`), finalise and download again. | With **One line**, the seat appears as **one** `PAIR` carrying the **Main** pair's names and EBU numbers. With **Two lines**, there are **two** pairs, each with only its own boards. |        |          |
| ☐ EXP-12       | Finalise `teams-imp-vp-all-played.sh` and **Download USEBIO**.                                                                                                                                      | A non-empty file with each team and its matches, and the same totals as the leaderboard.                                                                                              |        |          |

---

## 8. A Swiss Pairs file with a bye

**Setup:** `swiss-pairs-mp-odd-round1.sh` (7 pairs, 3 rounds, round 1 played with a bye).
You need to draw and play rounds 2 and 3 (`SWISS-7..16` in
[03 — Manage Game](03-manage-game.md)) before the game can be finalised.

| Check    | Step                                                                                   | Expected                                                                                                                          | Actual | Comments |
| -------- | -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ EXP-11 | Finalise the game after round 3 and **Download USEBIO**. Compare with the leaderboard. | The bye pair's total includes the **12 VP** for its bye round, and matches the leaderboard (`SITOUT-4`). A bye has no match line. |        |          |

---

## 9. Uploads (optional, needs configuration)

These need the club's credentials from [06 — Settings](06-settings.md). Do not use
real credentials on a test box unless you intend to publish.

| Check       | Step                                                                                                          | Expected                                                                                                                                                                       | Actual | Comments |
| ----------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ | -------- |
| ☐ EXP-BW-1  | With BridgeWebs configured (`SET-11/12`), on the director's export page tap **Upload to BridgeWebs**.         | A success message. Without BridgeWebs configured the button is absent.                                                                                                         |        |          |
| ☐ EXP-EBU-1 | With an EBU club number and password saved (`SET-9/10`), on the director's export page tap **Submit to EBU**. | A page headed **Submit to EBU** with a **Submit to EBU** button. It reports "Submission successful" or "Submission failed". Without a saved EBU password the button is absent. |        |          |
