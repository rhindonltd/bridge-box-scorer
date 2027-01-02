# Real-time updates

How screens stay current on every device, how a device recovers after a lost
connection, and why the session timer works differently. This is the one
place these rules are written down; [`architecture.md`](architecture.md) and
the [feature map](feature-map.md) link here. The timer's phase rules are in
[`src/modules/timer/README.md`](../src/modules/timer/README.md).

## The rule: notify, then read

Every piece of server-owned state a screen shows follows one rule. The server
commits the change, sends a small notification that names what changed, and
each screen that shows it reads it again over HTTP. HTTP is the source of
truth; a notification is only a hint to read again, so a device that misses
one loses nothing it cannot get back.

1. A route or socket handler writes in one transaction.
2. Only after the commit, it calls `notifyGameChanged`
   (`src/socket/broadcast/game-changed.ts`). Nothing is sent before the write
   commits, and everything sent describes committed state.
3. The server sends `game:changed` with `{ gameId, topics, sections? }` to the
   game's room. It carries no state.
4. Each `useLiveGameData` hook (`src/hooks/use-live-game-data.ts`) whose topics
   (and section) the notification concerns reads its resource again.

The bridge session timer is the one exception (see [The timer](#the-timer-the-snapshot-exception)).

### Topics

`ChangeTopic` in `src/socket/socket-events.ts`:

| Topic          | What changed                                                                                                | Sent by                                                                                                                                                                          |
| -------------- | ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `game`         | the game's setup: settings, sections, tables, movements, the start, a Swiss draw, finalise/reopen, deletion | the game PATCH, start, finalise, tournament-level, delete and section routes; the Swiss draw handlers                                                                            |
| `participants` | who sits where, their players and standing                                                                  | self-seating, leave table, standing, expected late, same-device handover, seat transfer (when the roster changed), withdraw; the pairs, substitutions, eviction and split routes |
| `schedule`     | boards a pair can no longer play were marked absent                                                         | a withdrawal (socket or pairs route), a late pair seated after the start, a seat transfer that changed the roster                                                                |
| `entries`      | both pairs' entries at a table disagree                                                                     | result entry (a clash)                                                                                                                                                           |
| `results`      | anything the results screens read                                                                           | result entry (confirmed), rulings, hands, mismatches marked, and every change above that moves standings                                                                         |

`sections` is present only when the change is known to touch just those
sections (a result entered or a board ruled at one table, a director's
mismatch mark). A screen that shows one section's data, such as a seat's play
state, then reads again only for its own section. Absent means "may touch any
section". HTTP routes never name sections; a match-level ruling and hands
(boards are shared across sections) do not either.

`games:changed` (no payload) goes to every socket when the list of games
changes: a game created, deleted, finalised or reopened, its date changed, or
a game from an earlier day moved to today at the start. Only the lobby
screens listen (`useLobbyGames` in `src/components/lobby/`). There is no lobby
room.

### The client side

`useLiveGameData(gameId, key, fetcher, { topics, section, config })` is SWR
plus three things:

- it reads again on a notification that concerns it: its game, one of its
  topics, and its section when both it and the notification name one;
- notifications that arrive within 100 ms of the first (`COALESCE_MS`) share
  one read;
- on mount and on every reconnect it rejoins the game's room, waits for the
  acknowledgement, then reads again.

Who reads what:

| Screen or hook                                                      | Reads                                                   | Topics                                       |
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
| results screens                                                     | leaderboard, traveller, scorecard, round results, hands | `results`                                    |
| `SelectGamePage`, `ExportSelectGamePage`                            | joinable, finalised games                               | `games:changed`                              |

A new piece of live state follows the same pattern: a topic (or an existing
one), a `notifyGameChanged` after the commit, and a `useLiveGameData` read.
Do not add socket listeners that carry state to components.

### The play flow

A seat's play state read over HTTP is the authority for a confirmation, a
clash and a ruling. `usePlayStateSync` passes every fresh read through
`followServer` (`@/modules/play-flow`), which turns it into the reducer's
actions: a seat waiting on a board that is now settled gets `boardConfirmed`;
a seat waiting at a table whose entries now disagree gets `boardMismatch`; a
seat between rounds takes the server's position. An answer older than what
the seat has already seen cannot move it back. A `schedule` notification
replaces the position outright (`resync`). Because the reconnect read goes
through the same path, a confirmation missed while offline shows the board's
results rather than skipping to the round screen.

### What stays a socket message

- Acknowledged commands: result entry, rulings, draws, seating, transfers, the
  timer controls. The acknowledgement is the answer; the notification follows.
- Messages to one device: `game:seatTakenOver`, `game:seatEvicted`,
  `game:seatRenumbered`, director alerts and calls.
- The timer (`timer:*`), below.

## Reconnecting

What a device does when its connection comes back:

| Screen state                                 | How it recovers                                                                                                                         |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Anything read with `useLiveGameData`         | rejoins the game room, then reads again, so a change (or the game's deletion) made while it was offline shows at once                   |
| The lobby lists                              | read again on reconnect (`useLobbyGames`)                                                                                               |
| A seat's play flow                           | the reconnect read goes through `followServer` (above)                                                                                  |
| The timer                                    | `timer:requestState` again; the answer replaces what the screen shows (below)                                                           |
| A seat taken over by another device          | `game:watchSeat` re-checks the seat, so the device is told even if it missed `game:seatTakenOver`                                       |
| A seat renumbered (section split) or evicted | **not recovered**: these are one-off messages. The device keeps its old seat until a read fails or the player reloads. Known limitation |

### Known limitations

- A seat renumbered or evicted while its device was offline is not recovered
  on reconnect (above).
- Each live hook on a screen joins the game's room on mount. The join is
  idempotent, but a director screen with several live reads sends several.
- `AssignmentContext` and the play flow read the same play-state key with
  different topics, so a `game` notification can cost a seat two reads.

## Results: the score cache and ETags

The leaderboard, travellers, scorecards, round results and a board's hands
follow the rule above (topic `results`). Two mechanisms keep them cheap:

- **The score cache.** Scoring a whole game (`scoreGame` in
  `src/services/results/leaderboard-service.ts`) is cached per game. The key
  is `gameDataRevision` (`src/db/data-revision.ts`): for the game database and
  the game-index database, the connection's identity, `total_changes()` and
  `PRAGMA data_version`. Any write by either bundle changes the key, so the
  cache never needs to be told. The key is null (no caching) while either
  connection is in a transaction. One entry per game (the latest revision), at
  most 8 games, least recently used out first. Cached scores are deep-frozen.
  Nothing is keyed on notifications, and there is no second cache.
- **ETags.** The results routes answer with `successWithETag`
  (`src/lib/api/etag.ts`): the ETag is a hash of the exact response body, not
  the revision (which restarts with the server). A request whose
  `If-None-Match` matches gets `304` and no body. `Cache-Control: private,
no-cache` makes the browser check every time, and `Vary` on the director and
  player token headers keeps answers for different callers apart. The check
  runs only after the caller is let in, so a refused request never learns
  whether its ETag matched.

When 30 devices read again at once after one change, the reads took 42 to
78 ms in total on a development machine (Apple M2), so no client-side delay
was added. This has not been measured on a Bridge Box; see
[project status](project-status.md#outstanding-validation).

## The timer: the snapshot exception

The session timer is pushed as a full snapshot instead of being read over HTTP
after a notification. Its state changes on its own (the phase scheduler) every
few minutes, every screen watching it needs the change within a second, the
state is small and the same for every viewer, and the client draws the
countdown from the snapshot and a corrected clock. A notification and a read
would cost every screen a round trip on every phase change.

### Authority and persistence

- While the server runs, the live `BridgeTimerEngine` for each section is the
  authority (`src/services/timer/engine-store.ts`, on `globalThis` because both
  bundles use it).
- Every change is saved to the game database (the `timer:<section>` row of
  `metadata`, the whole `TimerState` as JSON) before it is pushed, so the
  saved state always matches what devices were told. All saves go through
  `saveTimer` (`src/services/timer/save-timer.ts`).
- The clock is wall time (`phaseStartedAt`), so a running phase keeps counting
  while the box is off. After a restart the saved state is the authority.

### Lifecycle

| Step                                                | Where                                                                                                                                              | Then                                 |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| Configure (setup)                                   | `PUT .../sections/[s]/timer/config`: a configured, not-started state. Refused (409) once the section's timer is live                               | `timer:sync`                         |
| Start                                               | the game start route calls `promoteTimerAtGameStart`: engine created, started, scheduled                                                           | `timer:sync`                         |
| Pause / resume / next / previous / restart / adjust | director socket commands through `makeDirectorTimerRunner` (acknowledged)                                                                          | `timer:sync`                         |
| Phase end                                           | the scheduler's timeout (`nextPhase`, then re-armed)                                                                                               | `timer:sync`                         |
| Swiss draw accepted                                 | `acceptDrawInTimer`: starts the move only if the timer is waiting for that round; otherwise records it (`drawnRound`) and the countdown carries on | `timer:sync` when something changed  |
| Swiss round count changed                           | `applyTimerRoundCount`: the timer keeps running and takes the count; fewer rounds than already drawn is refused (409)                              | `timer:sync`                         |
| Movement change, section split                      | `clearSectionTimer`: pending phase change cancelled, engine dropped, saved state deleted, with or without a socket server                          | `timer:cleared` (when a server runs) |
| Finalise                                            | `pauseGameTimers`: every running timer paused and saved; director timer commands refused while finalised                                           | `timer:sync` per paused section      |
| Reopen                                              | nothing: timers stay paused until the director resumes one                                                                                         | —                                    |
| Server restart                                      | `resumeTimersAtStartup` (below)                                                                                                                    | `timer:sync` for a timer it pauses   |

### Swiss events

A Swiss timer cannot know round N + 1 until the director accepts its draw.
At the end of a round's play it goes to a configured break, to the next
round's move if that draw was already accepted, or waits at 0:00 in
`awaitingDraw`. The last round ends in `finished`. Accepting a draw never
interrupts a countdown. The exact rules are in the timer module's
[Swiss rounds](../src/modules/timer/README.md#swiss-rounds) section.

The section's boards are the authority for which rounds have been drawn (a
draw is committed with its boards); the timer's `drawnRound` is a copy. If
the timer's record of a draw failed to save, `reconcileDrawnRound`
(`src/services/timer/reconcile-drawn-round.ts`) catches it up from the boards:
on the director's Start, before every Swiss phase change, and at restart
recovery. Running it again changes nothing.

### When a save fails

If a timer change cannot be saved, `saveTimer` drops the engine, reads the
section back from the database (`reloadSavedEngine`), tells devices the saved
state, re-arms its phase change if it is running, and rethrows. Devices
therefore never see a change that was not saved. A failed automatic phase
change is read back the same way but not re-armed, so a failing database is
not retried every second: the clock shows 0:00 and the director moves it on.

### Restart recovery

At start-up `resumeTimersAtStartup` (`src/services/timer/resume-timers.ts`)
looks at every started, open game:

- a timer still within its phase carries on and ends on schedule, as if the
  box had never stopped;
- a timer whose phase ran out while the box was off is paused at 0:00 with
  `pausedByRestart`, and the timer controls tell the director, rather than
  jumping ahead unseen;
- paused, finished, not-started and `awaitingDraw` timers are left alone.

### Clients and isolation

`TimerProvider` (`src/context/TimerContext.tsx`) sends `timer:requestState` on
mount and on every reconnect, which also joins the section's timer room. The
answer replaces what the screen shows: a snapshot, or `null` for "no timer"
(so a device that missed `timer:cleared` while offline drops its old timer).
A refused request keeps what the screen had. Live `timer:sync` and
`timer:cleared` apply on top. An acknowledgement can never be older than a
push before it: both share the device's connection, and the acknowledgement is
built from the live engine when it is sent. The client keeps a clock offset
from `serverNow`, so a screen with a wrong clock still counts down correctly.

Timer events go only to the section's timer room (`Rooms.timer`).
`game:changed` never names or carries the timer, and no timer change sends it.
`game:join` is only a room join; it never replays feature state.

### Known timer risks

- Pausing at the finalise is best-effort per section: the finalise is already
  saved, so a section that fails to pause is logged and the rest are paused.
- A director command that passed the finalised check just before the game was
  finalised can still resume a timer (one await's window). Pausing it, or a
  second finalise, stops it.
- The client's clock offset ignores network latency (a few milliseconds on
  the local network).
- Without a socket server, a configured timer is not promoted when the game
  starts. The appliance always runs one.
- After a failed save of a director command, the controls show the saved
  state again and the acknowledgement is the generic "Internal error".

## Tests

- The notification rule: `src/socket/test/realtime-topics.int.test.ts`
  (topics and sections per change, the lobby, reads on arrival, a missed
  confirmation recovered on reconnect), `game-changed.int.test.ts`,
  `src/hooks/use-live-game-data.test.tsx`, `follow-server.test.ts`,
  `tests/socket-broadcast.spec.ts` (both bundles share one Socket.IO server).
- The cache: `data-revision.int.test.ts`, `score-cache.int.test.ts`,
  `tests/results-cache.spec.ts` (a result written over the socket reaches the
  HTTP leaderboard of the other bundle).
- The timer: `src/socket/test/timer.real-stack.int.test.ts` (lifecycle seen by
  several devices, reconnect, isolation, restart, no resurrection of a cleared
  timer), `timer-finalise.real-stack.int.test.ts`,
  `timer-swiss.real-stack.int.test.ts`,
  `timer-swiss-reconcile.real-stack.int.test.ts`,
  `timer-save-failure.real-stack.int.test.ts`, and the timer journeys.
- Two devices submitting at once: `submit-result.real-db.int.test.ts` makes
  their handlers overlap on purpose. Keep it: result entry, reconciliation and
  confirmation are one transaction (`recordResultEntry`), and this test is
  what shows it.
