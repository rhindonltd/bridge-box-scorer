# Manual End-to-End Test Plan — Bridge Box Scorer

A **press-this-button** checklist for testing the app end to end on a real
**Bridge Box**. It is written so you can hand it to someone who has never seen the
app, and they can execute it exactly, ticking each box.

The goal is **high confidence the app works correctly** on the appliance, in the
places automated tests can't fully reach: real network, real devices, real
multi-device sync, timer wall-clock, WiFi, Cloud Backup, and the full set of
scoring methods.

The plan follows the five buttons on the home screen. Every test case has a stable
**ID** (for example `MP-3`, `RULE-7`) so a failure can be reported precisely.

---

## The test files

| File                                       | Home-screen button | Covers                                                                                                                                                                                                                                       | Scripts to run first        |
| ------------------------------------------ | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| [`01-create-game.md`](01-create-game.md)   | **Create Game**    | Home and navigation, the create form, the **Set Up Game** menu, tables, movement (Pairs, Teams, Swiss), timer setup, seating a field by hand, the start rules, expected-late seats, sections, delete before play                             | None (builds its own games) |
| [`02-join-game.md`](02-join-game.md)       | **Join Game**      | Finding a game and taking a seat, playing a board with dual-side confirmation, scorecard, change device, Call Director, reconnect, withdrawing, late arrivals, handovers and substitution from the player's side                             | Yes                         |
| [`03-manage-game.md`](03-manage-game.md)   | **Manage Game**    | The Manage Game Menu, sharing director access, Travellers, director rulings, Deals and PBN import, the Swiss draw, timer controls, the Pairs and Teams screens, withdrawals, reinstating, substitution scoring, special scoring, Delete Game | Yes                         |
| [`04-export-game.md`](04-export-game.md)   | **Export Game**    | Finalise Game, the read-only lock, USEBIO and PBN downloads, tournament level, BridgeWebs and EBU upload, Reopen                                                                                                                             | Yes                         |
| [`05-display-game.md`](05-display-game.md) | **Display Game**   | The Display Menu, the leaderboard for every scoring method (Matchpoints, Cross-IMPs, Teams, Swiss), the timer screen, live updates, more than one section                                                                                    | Yes                         |
| [`06-settings.md`](06-settings.md)         | **Settings** cog   | Admin unlock, WiFi, EBU club details, BridgeWebs, Cloud Backup, admin key. Not one of the five game categories, but it feeds exports and the create form                                                                                     | None                        |
| [`coverage-matrix.md`](coverage-matrix.md) |                    | Which app logic each file covers                                                                                                                                                                                                             |                             |
| [`scripts/`](scripts/README.md)            |                    | The scripts that build a game in a known state                                                                                                                                                                                               |                             |

**Suggested order for a full pass:** 01 → 02 → 03 → 05 → 04 → 06. For a quick
smoke test, sections 1 to 8 of 01 and section 2 of 02 exercise the core loop:
create, seat, start, play and confirm a board. Each section of files 02 to 05
starts from its own script, so sections can be run in any order.

---

## How to use this document

- Every step names the **exact button or label** to tap, in `**bold**`. Labels are
  quoted as they appear on screen.
- **Expected** says what you should see. If reality differs, the step **fails**:
  note the check ID.
- Tick `☐` → `☑` as you go. Use **Actual** and **Comments** to record what you saw.
- "Tap" means touch or click. On a laptop it is a click.

### Devices

Most of the plan needs **three** devices: one **DIRECTOR** and **two players** (a NS
pair and an EW pair), to prove dual-side confirmation and live sync. A fourth as a
**DISPLAY** is recommended. Label them with tape: "DIRECTOR", "NS", "EW",
"DISPLAY". Separate browsers or browser profiles on one laptop also work, because a
browser holds one seat per game.

### Before you start: environment

| Check   | Action                                                                                                 | Expected                                                                                | Actual | Comments |
| ------- | ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- | ------ | -------- |
| ☐ ENV-1 | Switch the Bridge Box on and wait about a minute.                                                      | It powers up.                                                                           |        |          |
| ☐ ENV-2 | On each test device, join the **Bridge Box's own WiFi network**.                                       | Connects. No internet needed.                                                           |        |          |
| ☐ ENV-3 | Open the browser and go to the box's address (for example `http://bridgebox.local` or the printed IP). | The **home screen** loads.                                                              |        |          |
| ☐ ENV-4 | Open `<address>/healthz`.                                                                              | JSON `"status":"ok"` and a version. If `error` or 503, **stop**: the box isn't healthy. |        |          |
| ☐ ENV-5 | Note the **version** at the bottom of the home screen.                                                 | Matches the release under test.                                                         |        |          |

---

## Building a game in a known state

Playing a whole game by hand on three devices just to test, say, a scoring
correction is slow. For every category except **Create Game**, each test section
names a **script**. The script builds a game straight into the box's databases,
seated, started and with the boards already played, and prints a **director token**
(and player tokens) to plant in the test browser.

**For each section: run its script, plant the token it prints, open the game, then
follow the steps.** The scripts are in [`scripts/`](scripts/README.md), one per
state, named for the state they build (for example `mp-round1-played.sh`).

### Step 1: run the script

On the box, or any machine pointed at the box's data, from the repository root:

```bash
docs/e2e/scripts/mp-round1-played.sh
```

The script uses the box's own `.env`, so it writes the real databases. It prints:

```
✅ E2E fixture ready

   Fixture      : Pairs · Matchpoints · standard two-winner Mitchell
   gameId       : 96a540bbd2178624d450809ea08cb32c
   directorToken: e2e-7b1c…-…
   field        : 3 tables, section A, full seating
   boards played: 9

   Addresses (after the box's own address, e.g. http://bridgebox.local):
     Manage  : /game/96a540…/manage
     Display : /game/96a540…/display

   Plant the director token in the test browser's console:
   localStorage.setItem("director:96a540…", "e2e-7b1c…")

   Player tokens (plant on a device to play that seat):
   A1NS: localStorage.setItem("player:96a540…", '{"startingPosition":"A1NS","token":"…"}')
   …
```

The game is named for its state with the time added, for example **E2E MP round 1
played 14:32**, so running a script twice gives two games you can tell apart.
Extra flags you add on the command line go after the script's own (for example
`--tokens` prints every seat's token).

### Plant a token

Director-only actions (corrections, draws, finalising, uploads) are checked
server-side: the browser must hold a valid **director token** for that game. The
token is a real server session stored in the box's `system` database, so you can't
invent one in the browser. The script **creates** one and prints it.

- **Director token:** browser `localStorage`, key `director:<gameId>`, value the raw
  token string.
- **Player token:** key `player:<gameId>`, JSON `{ "startingPosition", "token" }`.
  Needed only to drive the _player_ side as a particular seat.
- **Admin key:** separate. It gates device **Settings** only, not game management.

To plant a token:

1. On the test device, open the app at the box's address.
2. Open the browser **developer console**. On a tablet, use a laptop browser pointed
   at the same box, or a remote-debug session.
3. Paste the `localStorage.setItem(...)` line the script printed.
4. Open **Manage Game** and the event (for the director), or **Join Game** and the
   event (for a player). You now hold that role.

Use **one browser per seat**: a browser holds one seat per game. For a withdrawn or
handed-over seat the script also prints the original pair's **retired** token. The
server should **reject** it (`WDD-4`, `RET-6`).

### Finding the game

- **Manage Game** lists started games that are not finalised.
- **Join Game** and **Display Game** list games that are **not finished**. A game
  with every result in is hidden from both. For those, open the game by address
  (`http://<box address>/game/<gameId>/display`, printed by the script). The test
  sections tell you when this applies.
- **Export Game** lists finalised games only.
- A game that has not started is under **Create Game → Not started yet**.

### Resetting

Each run creates a **new** game (new `gameId`), so runs never collide. Delete a
finished game from **Manage Game Menu → Delete Game**, or leave it: the next run is
independent.

### Checking the scripts still work

After changing the app or the seeder, run:

```bash
docs/e2e/scripts/check-scripts.sh
```

It runs every script against a throwaway data directory under `/tmp` and reports
the ones that fail. It never touches the box's own data.

---

## Test data naming

Seeded games name players `P<seat>` (for example `PA1NS North / PA1NS South`) and
teams `Team A1NS`, so a seat is obvious at a glance. A late pair is `Late<seat>` and
a substitute `Sub<seat>`. When seating by hand, pick memorable names (for example
**Alice North / Bob South**, **Carol East / Dave West**) so mismatches stand out.

---

## Sign-off (per run)

| Field          | Value                           |
| -------------- | ------------------------------- |
| Tester name    |                                 |
| Date           |                                 |
| App version    |                                 |
| Files executed |                                 |
| Device(s) used |                                 |
| Overall result | ☐ Pass ☐ Pass with notes ☐ Fail |

**Failures / notes** (reference the check ID, for example `MP-4`):

```
(record here)
```

---

## Scope and known limitations

- **Cloud Backup** depends on whether the box is cloud-configured and entitled (a
  subscription feature). On a box that isn't, the "not enabled" state is the correct
  result: see file 06.
- **Accessibility:** automated checks pass, but full WCAG conformance needs manual
  testing with assistive technology (screen reader, keyboard-only) and expert
  review. It is out of scope for this functional plan.
- **The scripts write to the box's live databases.** Use them on a test box, or a
  box whose data you are happy to add games to, and delete the games when done.
- **Appliance update flow** (receiving software updates) is a subscription and ops
  feature outside the in-app functional surface.
- **Arrow-switched Mitchell** is not a script of its own: the scripts build a standard
  (two-winner) Mitchell, and the one-winner path is covered with a Howell. Create an
  arrow-switched Mitchell by hand if you want that specific path.
