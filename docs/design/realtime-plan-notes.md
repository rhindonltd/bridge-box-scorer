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
`requestSwissDrawStatus`. `section-broadcast` keeps only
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
`use-play-flow.test.ts`, `tests/socket-broadcast.spec.ts` (both bundles).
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
- `resetTimerIfMovementChanged` does nothing without a running socket server,
  so a movement change made with no server (a script) leaves the saved timer.
  Unchanged from before Task 8.

## Reconnect and re-request

- `useLiveGameData` rejoins the game room, waits for the acknowledgement, then
  reads again (`game-changed.int.test.ts`, `realtime-topics.int.test.ts`).
  `GameContext` uses it, so a change or a deletion made while a device was
  offline shows on reconnect. `useLobbyGames` reads again on reconnect.
- The HTTP routes answer 404 for a missing game (and 500 when scoring fails).
  The timer's request still answers a missing game as "no snapshot".
- The unused section room was removed (Task 8).
- `game:changed` is sent only after the change commits: a device that reads on
  arrival sees it (tested for results, a clash, the seating and a deletion).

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

## Tests (Task 10)

Move tests that do not need a DOM to a Node project a few at a time. The
measured saving is about 30% on pure module tests. Keep browser-dependent tests
in jsdom and keep the 100% gate throughout.
