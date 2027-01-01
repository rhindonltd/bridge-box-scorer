# Notes carried into the real-time tasks

Decisions and findings from Tasks 1 to 8 that later tasks must honour. Delete
this file when the tasks it names are done and the architecture doc says it all.

## Cache key (done in Task 6)

`gameDataRevision` (`src/db/data-revision.ts`) is the one helper that builds the
key; only `scoreGame` uses it. Tests: `data-revision.int.test.ts`,
`score-cache.int.test.ts`, `tests/results-cache.spec.ts` (both bundles). The key
holds, for both databases the scoring reads:

- the game database: connection identity, `total_changes()`, `PRAGMA data_version`;
- the game-index database: connection identity, `total_changes()`, `PRAGMA data_version`.

It is null (do not cache) while either connection is in a transaction. The
cache keeps one entry per game (the latest revision) and at most 8 games,
least recently used first out. Cached scores are deep-frozen. ETags are a hash
of the exact response body (`successWithETag`), never the revision, which
restarts with the server.

Task 7 must not add a second cache, or key anything on socket notifications.

## Notify, then read (Tasks 7 and 8)

Every piece of server-owned state a screen shows follows one rule: the server
commits, sends a small notification naming what changed, and each screen that
shows it reads it again over HTTP. The timer is the one exception (below).

### The notification

`game:changed` with `{ gameId, topics, sections? }`, sent to the game's room
after a commit by `notifyGameChanged` (`src/socket/broadcast/game-changed.ts`).
It carries no state. The topics (`ChangeTopic` in `socket-events.ts`):

| Topic          | What changed                                                                                                | Sent by                                                                                                                                                                          |
| -------------- | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `game`         | the game's setup: settings, sections, tables, movements, the start, a Swiss draw, finalise/reopen, deletion | the game PATCH, start, finalise, tournament-level, delete and section routes; the Swiss draw handlers                                                                            |
| `participants` | who sits where, their players and standing                                                                  | self-seating, leave table, standing, expected late, same-device handover, seat transfer (when the roster changed), withdraw; the pairs, substitutions, eviction and split routes |
| `schedule`     | boards a pair can no longer play were marked absent                                                         | a withdrawal (socket or pairs route), a late pair seated after the start, a seat transfer that changed the roster                                                                |
| `entries`      | both pairs' entries at a table disagree                                                                     | result entry (a clash)                                                                                                                                                           |
| `results`      | anything the results screens read                                                                           | result entry (confirmed), rulings, hands, mismatches marked, and every change above that moves standings                                                                         |

`sections`: present only when the change is known to touch just those sections
(a result entered or a board ruled at one table, a director's mismatch mark).
A screen that shows one section's data (a seat's play state) then reads again
only for its own section. Absent means "may touch any section": every
section's screens read again. HTTP routes never name sections. A match-level
ruling and hands (boards shared across sections) do not either.

`games:changed` (no payload) goes to every socket when the list of games
changes: a game created, deleted, finalised or reopened, its date changed, or a
game from an earlier day moved to today at the start. Only the two lobby
screens listen (`useLobbyGames`). There is no lobby room.

### The client

- `useLiveGameData(gameId, key, fetcher, { topics, section, config })`: SWR,
  plus reading again on a notification that `concerns` it (its game, one of
  its topics, and its section when both it and the notification name one),
  with a fixed 100 ms window from the first notification; and rejoining the
  game room then reading again on mount and on every reconnect.
- Who reads what:

| Screen / hook                                                       | Reads                                                   | Topics                                       |
| ------------------------------------------------------------------- | ------------------------------------------------------- | -------------------------------------------- |
| `GameContext`                                                       | `GET /api/games/[id]`                                   | `game` (404 means deleted: the game is null) |
| `useSections`, `useGameStarted`                                     | sections, boards                                        | `game`                                       |
| `useStartCheck`                                                     | start check                                             | `game`, `participants`                       |
| `useFinaliseCheck`, `useResultsComplete`                            | finalise check, results summary                         | `game`, `results`                            |
| `ManageMovementPage`                                                | the section's movement                                  | `game`, `results`                            |
| `useSwissDrawPrompt`                                                | `GET .../swiss-draw-status`                             | `game`, `results`                            |
| `usePairs` (seat picker, tables, `AssignmentContext`), both rosters | pairs, roster                                           | `participants`                               |
| `AssignmentContext` (assignment id)                                 | play state                                              | `game`                                       |
| `useResolvedSchedule` (the play flow)                               | play state, its section only                            | `game`, `participants`, `entries`, `results` |
| results screens (Task 7)                                            | leaderboard, traveller, scorecard, round results, hands | `results`                                    |
| `SelectGamePage`, `ExportSelectGamePage`                            | joinable, finalised games                               | `games:changed`                              |

### The play flow

The play state read over HTTP is the source of truth for a confirmation, a
clash and a ruling. `usePlayStateSync` passes every fresh read through
`followServer` (`@/modules/play-flow`), which turns it into the reducer's
existing actions: a seat waiting on a board that is now settled (`CONFIRMED`,
`OVERRIDDEN`, `CANCELLED`, `REMOVED_TEAMS`) gets `boardConfirmed`; a seat
waiting at a table whose entries now disagree (whichever boards they name)
gets `boardMismatch`; a seat between rounds takes the server's position. Any
other screen is left alone, and an answer older than what the seat has seen
cannot move it back. The reducer is unchanged. A `schedule` notification
replaces the position outright (`resync`), as `SCHEDULE_CHANGED` did. The
reconnect-while-waiting re-read in `usePlayFlow` is gone: the reconnect read of
`useLiveGameData` goes through `followServer`, so a missed confirmation now
shows the board's results instead of skipping to the round screen.

### Removed in Task 8

Events: `game:updated`, `game:deleted`, `game:participants`, `joinable-games`,
`game:scheduleChanged`, `game:sectionUpdated`, `game:boardResultUpdated`,
`game:boardConfirmed`, `game:boardMismatch`, `game:boardRuled`,
`swiss:drawStatus`, `swiss:requestDrawStatus`. Rooms: `Rooms.section`,
`Rooms.table` (and `game:join`'s section). Code: `game-broadcast`,
`game-deleted-broadcast`, `joinable-broadcast`, `participant-broadcast`,
`swiss-draw-status` (the push), `draw-status-request.handler`,
`broadcastResultsChanged`, `broadcastLeaderboardChanged`,
`use-board-result-events`, `useSocketRevalidate`, `useSocketSWRSync`,
`requestSwissDrawStatus`. `reset-timer-if-movement-changed` keeps only
`resetTimerIfMovementChanged` (the timer's own `timer:cleared`).

### Kept as socket events

- Acknowledged commands (result entry, rulings, draws, seating, transfers).
- Messages to one device: `game:seatTakenOver`, `game:seatEvicted`,
  `game:seatRenumbered`, director alerts and calls.
- The timer (`timer:*`): the accepted snapshot exception, unchanged.

### Tests

`src/socket/test/realtime-topics.int.test.ts` (topics and sections per change,
the lobby notification, reads on arrival, a missed confirmation recovered on
reconnect), `game-changed.int.test.ts`, `submit-result.real-db.int.test.ts`,
`follow-server.test.ts`, `use-live-game-data.test.tsx` (topics, sections,
`concerns`), `use-lobby-games.test.tsx`, `GameContext.test.tsx` (real SWR),
`use-play-flow.dom.test.ts`, `tests/socket-broadcast.spec.ts` (both bundles).
Measured in Task 7: 30 devices refetching at once after one change cost 42 to
78 ms on an M2, so no client jitter was added; revisit with the Pi numbers.

## Known issues (left for a later task)

- A device that is offline when its seat is renumbered (a section split) or
  evicted is not told when it reconnects. `game:seatRenumbered` and
  `game:seatEvicted` are one-off messages; nothing re-checks them on reconnect
  (unlike `game:seatTakenOver`, which `watchSeat` re-checks). The device keeps
  its old seat until a read fails or the player reloads.
- Each live hook on a screen joins the game's room on mount (the join is
  idempotent). A director screen with several live reads sends several joins.
- `AssignmentContext` and the play flow read the same play-state key with
  different topics, so a `game` notification can cost a seat two reads.

## Reconnect and re-request

- `useLiveGameData` rejoins the game room, waits for the acknowledgement, then
  reads again (`game-changed.int.test.ts`, `realtime-topics.int.test.ts`).
  `GameContext` uses it, so a change or a deletion made while a device was
  offline shows on reconnect. `useLobbyGames` reads again on reconnect.
- The HTTP routes answer 404 for a missing game (and 500 when scoring fails).
  The timer's request answers `null` only for "no timer"; a failure to read
  it (a missing game included) is a refusal (Task 9).
- The unused section room was removed (Task 8).
- `game:changed` is sent only after the change commits: a device that reads on
  arrival sees it (tested for results, a clash, the seating and a deletion).

## The timer: the snapshot exception (Task 9)

The bridge session timer is pushed as a full snapshot rather than read over
HTTP after `game:changed`. That stays right for it: its state changes on its
own (the phase scheduler) every few minutes, every watching screen needs the
change within a second, the state is small and the same for every viewer, and
the client draws the countdown from the snapshot and a corrected clock rather
than asking the server every second. A notification-and-read would cost a read
per screen for every phase change and add a round trip to each.

**Authority and persistence.** The live `BridgeTimerEngine` in the process
(`services/timer/engine-store.ts`, one per section, on `globalThis`) is the
authority while the server runs. Every change is written to the game database
(`metadata` row `timer:<section>`, the full `TimerState` as JSON) before it is
pushed, so the saved state always matches what devices were told. After a
restart the saved state is the authority: `resumeTimersAtStartup` rebuilds the
engines of running timers (a phase that ran out while the box was off is paused
with `pausedByRestart`), and other timers are rebuilt from it on first use. The
clock is wall time (`phaseStartedAt`), so a running phase keeps counting while
the box is off.

**Lifecycle.**

| Step                                                | Where                                                                                                                                                                                                | Saved, then pushed                                   |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Configure (setup)                                   | `PUT .../sections/[s]/timer/config`: a configured, not-started state; cancels any pending phase change and drops the engine. Refused (409) once the section's timer is live                          | `timer:sync`                                         |
| Start                                               | the game start route calls `promoteTimerAtGameStart`: engine created, started, scheduled                                                                                                             | `timer:sync`                                         |
| Pause / resume / next / previous / restart / adjust | director socket commands through `makeDirectorTimerRunner` (acknowledged; errors unchanged)                                                                                                          | `timer:sync`                                         |
| Phase end                                           | the scheduler's timeout (`nextPhase`, then re-armed)                                                                                                                                                 | `timer:sync`                                         |
| Swiss draw accepted                                 | `acceptDrawInTimer` (`engine.acceptDraw`): waiting for the round → its move starts; in a break or an earlier phase → recorded in `drawnRound` only, the countdown carries on; repeated → nothing     | `timer:sync` when something changed                  |
| Swiss round count changed                           | `applyTimerRoundCount`: the timer is kept and told the count; a wait for a round that no longer exists becomes `finished`; fewer rounds than drawn is refused (409)                                  | `timer:sync`                                         |
| Movement change, section split                      | `clearSectionTimer`: pending phase change cancelled, engine dropped, saved state deleted — with or without a socket server                                                                           | `timer:cleared` (when a server runs)                 |
| Finalise                                            | `pauseGameTimers`: every running section timer paused (pending phase change cancelled) and its time left saved, with or without a socket server; director timer commands are refused while finalised | `timer:sync` per paused section (when a server runs) |
| Reopen                                              | no timer change: timers stay paused until the director resumes one                                                                                                                                   | —                                                    |
| Restart                                             | `resumeTimersAtStartup` (see above)                                                                                                                                                                  | `timer:sync` for a timer paused by the restart       |

**Swiss rounds.** Round 1 starts in play (its draw is the start). At the end
of round N's play: the last round ends the session (`finished`, no break);
otherwise a break configured after it starts by itself; otherwise round N + 1's
move starts if its draw was already accepted, else the timer waits at 00:00 in
`awaitingDraw`. At a break's end: the move if the draw was accepted, else
`awaitingDraw`. Accepting a draw never interrupts a countdown: it starts the
move only when the timer is waiting for that round, and otherwise is recorded.
The record is `drawnRound` in the saved `TimerState`, written in the same row
and the same write as the phase, so a draw accepted during a break is still
known after a restart, and the break's end (re-armed by
`resumeTimersAtStartup`) goes to the move. The round count is the movement's,
set on the timer by the config route and by a round-count change; the timer
form's value is not used for a Swiss event. A round-count-only change keeps the
timer (it used to be deleted): fewer rounds than already drawn is refused; a
wait for a round that no longer exists becomes `finished`; a finished session
stays finished when the event is lengthened, until the director accepts the
next draw (which starts its move). `previousPhase` still steps back from
`finished` or `awaitingDraw`. Finalising and reopening do not change a waiting
or finished timer (it is not running). Non-Swiss timers are unchanged.

**Clients.** `TimerProvider` asks with `timer:requestState` on mount and on
every reconnect (which also joins the section's timer room), and replaces its
state with the answer: a snapshot, or `null` for "no timer" (so a device that
missed `timer:cleared` while offline drops its old timer). A refused request
keeps what it shows. Live `timer:sync` and `timer:cleared` apply on top. A
snapshot can never be older than a push before it: pushes and the
acknowledgement share the device's connection, and the acknowledgement is
built from the live engine when it is sent. Pushes always carry the engine's
current state, not the state when the change began.

**Isolation.** Timer events go only to the section's timer room
(`Rooms.timer`). `game:changed` never names or carries the timer, and no timer
change sends it.

**Fixed in Task 9.**

- A cleared timer came back: clearing dropped the engine and the saved row but
  not the pending phase change, whose timeout then advanced the detached engine,
  wrote it back and pushed it. `clearSectionTimer` now cancels it first, and the
  scheduler and the director commands stop on an engine that is no longer the
  live one (`isCurrentEngine`).
- A movement change with no socket server left the saved timer (the known issue
  from Task 8): the clear no longer depends on the server; only the push does.
- A device that missed `timer:cleared` while offline kept showing the old timer
  after reconnecting (a `null` snapshot was ignored). It now clears.
- `timer:requestState` answered a read failure as `null`. Now that `null`
  clears the screen, a failure is a refusal instead.
- Finalising a game pauses its running timers (saved, pushed); reopening
  leaves them paused, and the director resumes one explicitly. Before, a timer
  kept running after the finalise and could not be paused.
- The config route refuses to replace a live timer (running, paused or between
  phases) with a not-started one: 409, "This timer is already in use. Change
  it from the timer controls."
- Two await gaps in the engine store could leave a cleared timer alive in
  memory: `createEngine` put its engine in the store only after saving it, and
  `getEngine` cached the state it had read even if the timer was cleared while
  it read. `createEngine` now makes the engine live first (and removes it if the
  save fails), `getEngine` drops a read that a clear overtook (a per-section
  clear count), and promotion at the start and the Swiss draw resume check
  `isCurrentEngine` before they mutate and again before they push and arm.

- A timer save that failed left the change in memory: devices asking for a
  snapshot were given it, and the next command that saved saved it too (a
  refused "next" came back when the director then paused). Every save of a
  changed engine now goes through `saveTimer`
  (`src/services/timer/save-timer.ts`): on a failure it drops the engine,
  reads the section back from the database (`reloadSavedEngine`), tells
  devices that saved state and re-arms its phase change if it is running, then
  rethrows. A failed automatic phase change is read back the same way but not
  re-armed, so a failing database is not retried every second: the clock
  shows 0:00 in the saved phase and the director moves it on. Covered by
  `src/socket/test/timer-save-failure.real-stack.int.test.ts` (director
  commands, the phase change, restart recovery, finalising, a Swiss draw and a
  round-count change, with SQLite refusing the timer's writes).
- A Swiss draw is committed with its round's boards, so the section's highest
  board round is the authority for the rounds drawn; the timer's `drawnRound`
  is only its copy. If the timer's record of a draw fails to save, the timer
  catches up from the boards (`reconcileDrawnRound`, passing the figure to
  `engine.acceptDraw`): on the director's Start, before every Swiss phase
  change (so a break's end starts the move of a draw made during it), and at
  restart recovery. No second flag is kept, and running it again changes
  nothing. Covered by
  `src/socket/test/timer-swiss-reconcile.real-stack.int.test.ts`.
  **Tests.** `src/socket/test/timer.real-stack.int.test.ts` (the lifecycle seen by
  several devices, reconnect with missed updates, isolation, a restart, movement
  changes with and without a socket server, no resurrection),
  `src/socket/test/timer-finalise.real-stack.int.test.ts` (two sections, several
  devices, one offline across the finalise, reopening, no socket server),
  `with-director-timer.test.ts`, `scheduler.test.ts` (a cleared or replaced
  engine), `engine-store.test.ts` (the await gaps), `pause-game-timers.test.ts`,
  `promote-timer.test.ts`, `accept-draw-in-timer.test.ts`, `apply-round-count.test.ts`, `src/socket/test/timer-swiss.real-stack.int.test.ts` (the Swiss lifecycle), the config route
  test (a live timer refused), `clear-section-timer.test.ts`,
  `reset-timer-if-movement-changed.test.ts`,
  `TimerContext.test.tsx` (`null` clears, a refusal keeps), and the timer
  journeys.

**Remaining timer risks.**

- Pausing at the finalise is best-effort per section, like promotion at the
  start: the finalise is already saved, so a section that fails to pause is
  logged and the others are still paused. The response stays a success.
- A director command that passed the finalised check just before the game was
  finalised can still resume a timer after `pauseGameTimers` ran (the check and
  the command are separate steps). The window is one await; a second finalise
  or the director pausing it stops it.
- The client's clock offset ignores network latency (a few milliseconds on the
  local network). Kept as it is: not measured as a problem.
- Without a socket server, a configured timer is not promoted when the game
  starts (the start route promotes only when one is running). The appliance
  always runs one.
- After a failed save of a director command, the controls show the saved state
  again; the command's acknowledgement is the generic "Internal error".

## The injected async boundary test stays

`submit-result.real-db.int.test.ts` still makes two devices' handlers overlap on
purpose (a wait before the transaction). Since Task 3 made enter, reconcile and
confirm one transaction (`recordResultEntry`), its former `it.fails` case passes
and is a plain `it`. Keep it: it is the robustness requirement.

## Post-commit notification rule (Task 3, for Tasks 6 and 7)

A handler or route writes in one transaction, then tells devices. Nothing is
emitted before the write commits, and everything emitted describes committed
state. `submit-result` no longer sends a schedule change; a director ruling that
settles a board drops the table's entries, then notifies (`results`, for its
section). The delete route now notifies after the game is removed (it used to
send `game:deleted` before).

## Hands (decided)

Hands are never in a traveller payload (socket or HTTP). They come only from
`GET .../boards/[n]/deal`: the director for any board, a pair once it has played
the board (`hasPairPlayedBoard`), nobody else. Showing hands to everyone after a
session is a separate policy decision, not made. Today only the PBN download
does that, after the game is finalised.

## Tests (Task 10, done)

The file name picks the environment: `*.test.tsx` and `*.dom.test.ts` run in
jsdom, every other `*.test.ts` in Node (the unit suite went from about 94 s to
69 s). Each test file gets its own data directories (`vitest.data-dirs.ts`).
Integration tests no longer mock the database, the director check or the
engine store: the socket handlers' run on the real stack (`real-stack.ts`,
`timer-stack.ts`) and the service tests index their game for real
(`index-game.ts`). Mocks left in integration tests are pass-through wrappers,
used to make one call fail or to watch the scheduler.
