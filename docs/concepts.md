# Concepts & Glossary

A plain-English reference for the terms used across Bridge Box Scorer. See the
[Player Guide](player-guide.md) and [Director Guide](director-guide.md) for
step-by-step instructions.

---

## Games

- **Game / session** — one duplicate bridge session with an event name, date,
  and type.
- **Event type** — **Pairs**, **Teams**, **Swiss Pairs**, or **Swiss Teams**.
  The Pairs and Teams options use a fixed movement you pick from a list; the
  Swiss options are drawn round by round as the event runs.
- **Record opening lead** — a per-game setting. When on, players are asked to
  enter the opening lead card as part of each result.
- **Allow hand entry** — a per-game setting. When on, players can enter the
  hands (the four players' cards) at the end of a round.

## Sections

- **Section** — an independent group of tables within a game (e.g. "Section A").
  A game can have one section (the common case) or several for a large event.
- Each section has its **own tables**, its **own movement**, and its **own
  timer**, chosen independently.
- Section headings only appear in the app when a game has **more than one**
  section; single-section games just show the tables.
- The leaderboard shows **each section** ranked separately, plus a **combined**
  overall ranking across all sections.

## Seats and directions

- Players sit as a **pair** in one of two directions at each table:
  - **NS** — North–South
  - **EW** — East–West
- When joining, you pick a **table** and a **direction** (NS or EW). A
  direction already taken by another pair is disabled.

## Movements

- **Movement** — the schedule that says which pairs meet, at which table, on
  which boards, in each round. Common types include **Mitchell** and
  **Howell**.
- In the picker, movements are grouped by **how many boards a pair plays**,
  which effectively sets the **session length**.
- **Round** — one segment of play; a pair plays a fixed set of boards, then
  moves.
- **Swiss Pairs** — a movement where the schedule isn't fixed in advance.
  Everyone plays the same boards each round; then, based on the current
  standings, the director draws the next round so close-ranked pairs meet, and
  no two pairs play each other twice where it can be avoided. Only the first
  round is set at the start — the director draws each later round once the
  current one is fully scored. Swiss Pairs runs as a single group of tables
  (one section).
- **Swiss Teams** — the teams version of Swiss. A **team** is simply the two
  pairs sitting at one table: the North/South pair and the East/West pair — no
  separate team sign-up is needed. Each round two teams play the same boards
  against each other in two rooms: each team's North/South pair stays at their
  home table while their other pair goes to the opponents' table. The first
  round is a random draw; the director draws each later round from the
  standings, avoiding repeat opponents. Swiss Teams runs as a single group of
  tables (one section) and needs an **even number of teams**.
- **Score break** — in a Teams game, a point where each team's two pairs meet
  back at their home table to score up. The movement sets where they fall:
  after every match in a Circulation or Swiss Teams, after each stanza of a Head
  to Head, between the two parts of a Stagger, and only at the end in an All Play All or Thurner, whose matches
  are spread over the whole session.
- **Stationary pair** — a pair that stays at the same table and direction for
  the whole event, with their opponents coming to them. In Swiss Pairs the
  director can mark pairs as stationary on the Tables step.
- **Sit-out** — with some table counts a pair has no opponents in a round and
  sits it out. The app shows a sit-out screen and directs the pair where to go
  next. In Swiss Pairs, an odd number of pairs means one pair sits out (a
  **bye**) each round; no pair is given more than one bye, and a pair on a bye
  is credited an above-average score (12 of the round's 20 Victory Points) so
  the break doesn't hurt their standing. In other pairs events a pair that sits
  out is scored only on the boards it played, so its percentage (or average
  cross-IMPs) is its average over those boards.

## Contestant standing

A pair or team usually just plays the whole session. For the cases where they
don't, the director can set a **standing** from a table's dialog (see the
director guide):

- **Withdrawn** — a pair/team that stops partway through. The director records
  whether to drop them from the ranking or keep them in with a penalty; the
  boards they and their opponents can no longer play are scored by the rules.
- **Late** — a pair that arrives after the start. If present for at least half
  the boards they keep their place in the ranking; otherwise their missed
  boards are scored like a withdrawal.
- **Without standing** — a substitute pair whose results **count for their
  opponents** but who does **not appear in the final ranking** themselves.
- **Expected late** — before the game starts, the director can mark an empty
  seat as expected-late so the session can begin without that pair. The seat
  stays open until they arrive and sit down; the pairs who face the empty seat
  meanwhile are compensated in the scoring.

## Results

- **Contract** — level + suit + declarer + doubling (e.g. `4♠ by South,
doubled`).
- **Pass Out** — the board was passed in (no contract).
- **Not Played** — the board was not played.
- **Confirmation** — a board is only recorded once **both** pairs at the table
  submit the same board and result. This mutual check catches entry errors.
- **Mismatch** — the two pairs entered different details; they resolve it and
  one side re-enters. (For the Swiss drawing problem of the same name, see
  **Swiss mismatch** below.)
- **Override / correction** — a director can change a recorded result from the
  **Travellers** screen.
- **Adjusted score** — a director-assigned result given as a direct percentage
  split (e.g. 60/40 or 50/50) instead of a normal contract.
- **Weighted score** — a director-assigned result made of several possible
  contract results, each with a percentage weight that together total 100% (e.g.
  80% of 3NT making, 20% of 3NT+1). Each part is scored against the field and
  the parts are averaged by their weights.
- **Cancelled board** — a board that can't stand (fouled, mis-dealt) and is
  scored as an adjusted score instead.
- **Voided match** — a whole Teams or Swiss match that can't stand (for example
  the wrong teams were seated, or less than half the boards could be played).
  Each side is given a set share of the Victory Points, or averages, depending
  on who was at fault.
- **Swiss mismatch** — not to be confused with two sides entering different
  results. In a Swiss event, a pair or team that was drawn against the wrong
  opponents because an earlier result was corrected after the draw (their
  opponents' score is more than 5 VP away from the opponents they should have
  met). The director reviews these and can adjust that pair's Victory Points for
  the round; their opponents' score is left alone. See the
  [Director Guide](director-guide.md#reviewing-swiss-mismatches).

## Travellers and leaderboards

- **Traveller** — the collection of all results for a single **board** played
  around the room, scored so you can compare each table's outcome.
- **Leaderboard** — the overall standings for the game, updated live as results
  confirm.
- **Scoring methods:**
  - **MP** — matchpoints, usually shown as a percentage.
  - **IMP** — International Match Points, comparing each result against a
    benchmark score for the board.
  - **XIMP** — Cross-IMPs. Your result on a board is compared against every
    other table that played it, each comparison is turned into IMPs, and those
    are averaged to give your score for the board. A pair's total is the sum of
    these board averages, so it is shown to two decimal places.
  - Teams games are scored by comparing the two rooms of each match. A teams
    event can be ranked in one of three ways, chosen on the create form:
    - **IMP** — each match's result is measured in IMPs, and a team's standing
      is its **total IMPs** across all its matches (which can be negative). No
      conversion to Victory Points.
    - **IMP (Victory Points)** — the same match IMPs, but each match is turned
      into Victory Points (see below) and the team's standing is its total VP.
    - **Point-a-Board / Board-a-Match** — each board is its own mini-match won,
      tied, or lost, and a team is ranked on boards won. The name shown depends
      on the box's region.
- **Victory Points (VP)** — how a **Swiss** game (Pairs or Teams) is ranked
  overall. Each round is turned into Victory Points on a 20-point scale, and a
  pair's or team's session result is the sum of its Victory Points across every
  round, highest total first. How a round earns its points depends on the game:
  - **Swiss Pairs on IMPs**, each round is a head-to-head match and the margin
    between the two pairs decides how the 20 points are shared.
  - **Swiss Pairs on matchpoints**, each round is scored as a percentage
    against the whole field, and that percentage sets the pair's Victory Points.
  - **Swiss Teams**, each round is a match between two teams played over the
    same boards in two rooms; the two rooms' results are compared, and the
    winning margin decides how the 20 points are shared between the teams.

  The Swiss leaderboard shows each pair or team with a column per round, so you
  can see the points won in each one. The round in progress shows a live
  running estimate — it starts at 10 (an even, average result) and updates as
  each table's results come in, so treat it as a guide that can still move until
  the round is complete. Rounds that have not been drawn yet stay blank.

## Director access

- The person who **creates** a game becomes its director automatically on that
  device — there is **no director PIN**.
- **Share code** — a short code a director generates so a co-director can claim
  director access on another device.
- Access is stored **per device, per game**, so one device can direct several
  games at once and co-directors keep access on their own devices.
- Access lapses only after **60 days without use** on that device; every use
  restarts the count, so a director can come back to correct results or upload
  them long after the session. If it does lapse, use **Become Director** with
  the admin key to regain it. Deleting a game removes its director access.

## The timer

- **Phases:**
  - **Play** — time to play the round's boards.
  - **Move** — changeover between rounds (not used in Swiss events).
  - **Break** — a scheduled pause after a round (not used in Swiss events).
  - **Waiting for the next round** — in a Swiss event, the gap after a round's
    play while the director draws the next round; it has no countdown and ends
    when the draw starts the next round's play.
  - **Finished** — the session is over.
- **Timing mode** — **Per Round** (one play period per round) or **Per Board**
  (play time per board × boards).
- **Warning** — the play clock turns red for the last few seconds (a
  director-set number of seconds before play ends).
- **Breaks** — scheduled after a given round, set either by a fixed **duration**
  or by a **resume-at** clock time.
- **Per section** — each section runs its own timer, so sections can be timed
  independently. Every device shows the same countdown for a given section, so
  all screens stay in step.

## Devices and settings

- **Bridge Box** — the appliance you plug in at the venue to run the app. When
  switched on it creates its own local network; players and directors connect
  their phones or tablets to that network to use the app.
- **Bridge Box network** — the local network the Bridge Box creates for phones
  and tablets to join. It works with no internet at the venue.
- **Admin key** — a secret that protects the Bridge Box's settings (WiFi, club
  info). Not needed to run a game.
- **Cloud services** — subscription features that use the Bridge Box's internet
  connection: publishing results to the club's BridgeWebs website, receiving
  device updates, and backing up the Bridge Box's data. Running a session at the
  venue does not need them.
- **USEBIO** — the standard XML results format exported at the end of a session
  for the EBU or a scoring program.
