# Notes carried into the real-time tasks

Decisions and findings from Tasks 1 to 5 that later tasks must honour. Delete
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

## Results notifications (done in Task 7)

One event, `game:changed` with `{ gameId, topics: ["results"] }`, sent to the
game's room after a commit by `notifyGameChanged`. One client hook,
`useLiveGameData(gameId, key, fetcher, { topic, config })`: SWR, plus asking
again on the notification (a fixed 100 ms window from the first one), and
rejoining the game room then asking again on mount and on every reconnect.
The leaderboard, traveller, scorecard, round-results and hands reads use it. The
four socket snapshot features (their `*:requestState`, `*:sync` and `*:leave`
events, rooms and `room-backed-request`) are gone. Measured: 30 devices
refetching at once after one change cost 42 to 78 ms on an M2, so no client
jitter was added; revisit with the Pi numbers.

## Left for Task 8

Still on other patterns (each listed with what it is):

- `game:updated` and `game:deleted`: the game row merged into SWR from the
  payload (`GameContext`). No refetch on reconnect.
- `game:participants` and `joinable-games`: lists merged from the payload
  (`SelectSeatPage`, `use-director-tables`, `SelectGamePage`).
- The play flow's raw listeners: `game:boardConfirmed`, `game:boardMismatch`,
  `game:boardRuled`, `game:scheduleChanged` (`use-board-result-events`,
  `use-play-state-sync`, `use-play-flow`).
- `useSocketRevalidate` consumers: already "event, then refetch", but keyed on
  their own domain events (`game:boardResultUpdated`, `game:sectionUpdated`,
  participants...) rather than `game:changed` topics.
- `swiss:drawStatus`: a snapshot pushed to director devices.
- `game:sectionUpdated` to the section room, which nobody joins.

Not to migrate: the timer (the accepted snapshot exception); acknowledged
commands (result entry, rulings, draws); device-addressed events (director
alerts and calls, seat taken over, evicted, renumbered).

## Reconnect and re-request (Tasks 7 and 8)

- Done for results in Task 7: `useLiveGameData` rejoins the game room, waits
  for the acknowledgement, then asks again
  (`src/socket/test/game-changed.int.test.ts`). `GameContext` still joins on
  its own; Task 8 should make it use the same rule.
- Done for results in Task 7: the socket requests that acked a missing game as
  `{ success: true, data: null }` are gone; the HTTP routes answer 404 (and 500
  when scoring fails), and `LeaderboardContext` exposes `failed`. The timer's
  request still answers a missing game as "no snapshot".
- Decide, and record, whether the unused section room is implemented or removed.
  Only `GameContext` calls `game:join`, and it never sends a section, so
  `SECTION_UPDATED` (and `Rooms.table`) reach nobody.
- Done in Task 3: `BOARD_CONFIRMED` is sent only after the transaction that
  records the result and deletes the table's entries has committed (tested in
  `submit-result.real-db.int.test.ts`, "the order devices are told in").

## The injected async boundary test stays

`submit-result.real-db.int.test.ts` still makes two devices' handlers overlap on
purpose (a wait before the transaction). Since Task 3 made enter, reconcile and
confirm one transaction (`recordResultEntry`), its former `it.fails` case passes
and is a plain `it`. Keep it: it is the robustness requirement.

## Post-commit notification rule (Task 3, for Tasks 6 and 7)

A handler or route writes in one transaction, then tells devices. Nothing is
emitted before the write commits, and everything emitted describes committed
state. `submit-result` no longer sends `SCHEDULE_CHANGED`; director rulings that
settle a board send `BOARD_RULED` themselves.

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
