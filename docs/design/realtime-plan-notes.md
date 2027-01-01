# Notes carried into the real-time tasks

Decisions and findings from Tasks 1 to 5 that later tasks must honour. Delete
this file when the tasks it names are done and the architecture doc says it all.

## Cache key (Task 6)

One small, tested helper builds every results cache key. No feature builds its
own. The key holds, for both databases the scoring reads:

- the game database: connection identity, `total_changes()`, `PRAGMA data_version`;
- the game-index database: connection identity, `total_changes()`, `PRAGMA data_version`.

It must be correct across a reopened connection, a write through another
connection, and a game-index change. The evidence and the hazards are in
`src/db/total-changes-spike.int.test.ts`. If any test shows a way to serve stale
results, stop and revisit the design. Do not add triggers beforehand.

## Reconnect and re-request (Tasks 7 and 8)

- `game:join` is a separate step from `*:requestState`. A reconnected device is
  in no room until it joins again. The re-request design must include the game
  room, not only the feature rooms (`src/socket/test/reconnect.int.test.ts`).
- A request for a game that does not exist is acked `{ success: true, data: null }`
  today, the same as "nothing yet". Make a missing game distinguishable from a
  successful empty answer. The new HTTP routes already do (404, and 500 when
  scoring fails).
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
