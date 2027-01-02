# play-flow

The player's side of a session. Given the board rows a pair appears in, this module builds the pair's schedule of rounds. It works out where a seat is in that schedule, decides whether the two sides of a table agree on a result, and moves the player's screens from one step to the next.

It does not read or write any database, send or receive socket events, or render anything. The core reads rows and submissions and passes them in. The socket handler and the hooks act on what comes back. It does not score boards, choose movements or decide who holds a seat. It only reads the board statuses that other code has written.

For the rules every module shares (entry-only imports, imports limited to `@/model` and itself, no React, no I/O, no module-level state), see [`../README.md`](../README.md).

## Entry points

There is one entry, `@/modules/play-flow` ([`index.ts`](./index.ts)). It is browser-safe: the schedule pages and the `usePlayFlow` hook import it on the client, and the services and the socket handler import it on the server.

| Export                                     | Area                | Purpose                                                                |
| ------------------------------------------ | ------------------- | ---------------------------------------------------------------------- |
| `buildScheduleRounds`                      | Schedule            | Turn a pair's board rows into its rounds.                              |
| `PairBoardRow`, `ScheduleHalfMatch`        | Schedule (types)    | Input row shape; the half-match description on a round.                |
| `resolvePlayPhase`                         | Play position       | Where a seat is: round, resting phase, between rounds, or finished.    |
| `ResolvedPlayState`, `WithinRoundPosition` | Play position       | The resolved phase and the position within a round.                    |
| `reconcileSubmissions`                     | Result confirmation | Compare the two sides' pending submissions for a table.                |
| `isBoardEntered`                           | Round status        | Whether a board already has a result entered.                          |
| `hasPlayedBoard`                           | Hands               | Whether a pair has played a board, so may see its hands.               |
| `teamOfPair`, `scoreBreakRounds`           | Score breaks        | Which team a pair belongs to; the rounds after which a team scores up. |
| `boardsSinceScoreBreak`                    | Score breaks        | The boards played since the previous break, for the team summary.      |
| `playReducer`, `playStateFromResolved`     | Screen flow         | The transition function; the state a resolved seat starts in.          |
| `followServer`                             | Screen flow         | How a fresh read of the play state moves the seat's screen on.         |
| `PlayState`, `PlayAction`, `Schedule`      | Screen flow (types) | The screen states, the actions and the schedule the reducer reads.     |

## How it fits

```
board rows ──► schedule-service.getSchedule ──► buildScheduleRounds ──► ScheduleRound[]
                (reads DB, score breaks)                                   │
                                                                           ▼
board_submissions ──► resolve-play-state ──► resolvePlayPhase ──► ResolvedPlayState
                                                                           │ HTTP (schedule route)
                                                                           ▼
                          usePlayFlow / usePlayStateSync ──► playStateFromResolved ──► PlayState
                          each fresh read ──► followServer ──► playReducer(prev, action, schedule)
                          UI taps         ──────────────────► playReducer(prev, action, schedule)

submit-result handler ──► recordResultEntry (one transaction) ──► reconcileSubmissions ──► confirm / mismatch / wait
```

Callers:

- [`src/services/play/schedule-service.ts`](../../services/play/schedule-service.ts) (`getSchedule`) reads the pair's board rows, the game-wide player lookup, the expected-late seats, the total round count and the teams match rounds. It computes the pair's score breaks with `teamOfPair` and `scoreBreakRounds`, merges in any the movement declares (`declaredScoreBreakRounds` from `@/modules/movement-catalog`), and calls `buildScheduleRounds`.
- [`src/services/play/resolve-play-state.ts`](../../services/play/resolve-play-state.ts) (`resolvePlayState`) calls `getSchedule`, then `resolvePlayPhase` with two reads: the section movement's planned round count and the table's pending submissions. It returns `null` when the pair has no rounds yet, so the route answers 404 and the client shows the waiting-to-start page.
- [`src/services/setup/movement-service.ts`](../../services/setup/movement-service.ts) uses `isBoardEntered` to count played boards per table and round.
- [`record-result-entry.ts`](../../db/game/actions/record-result-entry.ts) (`recordResultEntry`) stores a pair's entry, calls `reconcileSubmissions` on the table's pending rows and, on `confirmed`, writes the result and clears the entries, all in one transaction, so two devices entering at once confirm a board exactly once. It returns the verdict (the type is `Reconciliation`), or `closed` when the board no longer takes entries.
- [`submit-result.handler.ts`](../../socket/handlers/game/submit-result/submit-result.handler.ts) calls `recordResultEntry` and, once it has committed, tells devices: on `mismatch` it notifies `game:changed` with topic `entries` for the table's section; on `confirmed`, topic `results` for the section; on `pending` it does nothing; on `closed` it refuses the entry. Seats learn the verdict by reading their play state again.
- [`src/app/game/[gameId]/play/[initialSeat]/use-play-flow.ts`](../../app/game/[gameId]/play/[initialSeat]/use-play-flow.ts) (`usePlayFlow`) holds the `PlayState` and runs every transition through `playReducer`. [`use-play-state-sync.ts`](../../app/game/[gameId]/play/[initialSeat]/use-play-state-sync.ts) applies `playStateFromResolved` to the first read, passes every later read through `followServer` (which turns a settled board or a clash into `boardConfirmed` and `boardMismatch` actions), and replaces the position after a schedule change. [`use-resolved-schedule.ts`](../../app/game/[gameId]/play/[initialSeat]/use-resolved-schedule.ts) reads the `ResolvedPlayState` (again after each `game:changed` for its section) and builds the `Schedule`.
- [`PlayStateRouter.tsx`](../../app/game/[gameId]/play/[initialSeat]/PlayStateRouter.tsx) picks a page for each `PlayState` and calls `boardsSinceScoreBreak` for the team results page. `RoundInfo.tsx` and `RoundInfoPage.tsx` render `ScheduleHalfMatch`.

### The player's screen flow

`playReducer` is a pure function `(prev, action, schedule) => next`. It returns `prev` unchanged for any action that does not apply. The `loading` state exists but the reducer never produces it: the hook starts in it and `usePlayStateSync` leaves it on the first resolved response.

```mermaid
stateDiagram-v2
    [*] --> loading
    loading --> roundInfo: playStateFromResolved
    loading --> waiting: playStateFromResolved (seat had submitted)
    loading --> mismatch: playStateFromResolved (sides disagree)
    loading --> awaitingNextRound: playStateFromResolved
    loading --> gameComplete: playStateFromResolved

    roundInfo --> enterContract: enterRound
    roundInfo --> moveInfo: sitOutContinue
    roundInfo --> gameComplete: sitOutContinue (no later round)

    enterContract --> waiting: submit
    waiting --> mismatch: boardMismatch
    waiting --> enterContract: reenter
    mismatch --> enterContract: reenter
    waiting --> boardResults: boardConfirmed
    mismatch --> boardResults: boardConfirmed

    boardResults --> enterContract: boardResultsNext (more boards)
    boardResults --> scoreBreak: boardResultsNext (last board, teams break)
    boardResults --> enterDeals: boardResultsNext (last board, hand entry on)
    boardResults --> moveInfo: boardResultsNext (last board)
    boardResults --> gameComplete: boardResultsNext (last round)

    scoreBreak --> roundResults: scoreBreakContinue
    roundResults --> enterDeals: roundResultsContinue (hand entry on)
    roundResults --> moveInfo: roundResultsContinue
    roundResults --> gameComplete: roundResultsContinue (last round)

    enterDeals --> moveInfo: dealsContinue
    enterDeals --> gameComplete: dealsContinue (last round)

    moveInfo --> roundInfo: moveInfoContinue

    awaitingNextRound --> [*]: replaced by the server's view
    gameComplete --> [*]
```

`awaitingNextRound` has no reducer transition. `followServer` replaces it with a fresh `playStateFromResolved` when the resolved state changes, which happens when the director draws the next round.

## API

### Schedule

Defined in [`schedule.ts`](./schedule.ts).

`buildScheduleRounds(input: ScheduleInput): ScheduleRound[]`

- `input.pairBoards`: every `PairBoardRow` the pair appears in, as NS or EW.
- `input.players`: board id to the two players seated there, for the whole game.
- `input.assignmentId`: the id this pair's rows carry.
- `input.expectedLateSeats`: seat ids the director marked expected late (§2.4.7).
- `input.totalRounds`: the game's last round number. Missing rounds are padded.
- `input.scoreBreakRounds`: rounds after which this pair's team scores up. Empty for pairs.
- Returns one `ScheduleRound` per round from 1 to `totalRounds`, in order.

```ts
import { buildScheduleRounds } from "@/modules/play-flow";

const rounds = buildScheduleRounds({
  pairBoards, // PairBoardRow[]
  players, // Map<string, { player1, player2 }>
  assignmentId: "A3NS",
  expectedLateSeats: new Set(),
  totalRounds: 9,
  scoreBreakRounds: new Set(),
});
rounds[0].boards; // e.g. [1, 2, 3]
rounds[0].side; // "NS" or "EW", for this round
```

Key types:

- `PairBoardRow`: one board row (`roundNumber`, `tableNumber`, `boardNumber`, `status`, `ns`, `ew`), with optional `playOrder` and `sharesWithTable`.
- `ScheduleRound`: one round of the schedule. It has `roundNumber`, `tableNumber` (`null` when padded), `boards`, `boardStatuses`, `players` (`N`, `S`, `E`, `W`, each a player or `null`), and optional `side`, `sitOut`, `halfMatch`, `opponentExpectedLate`, `opponentWithdrawn`, `scoreBreakAfter` and `sharesWithTable`. It is not exported from the entry; callers reach it through `Schedule["rounds"]` or `ResolvedPlayState["rounds"]`.
- `ScheduleHalfMatch`: `{ role: "anchor" | "firstHalf" | "secondHalf", segments }`. Each segment has `half`, `boards` and the four `players` for that half.

### Play position and phase

Defined in [`play-position.ts`](./play-position.ts).

`resolvePlayPhase(rounds, side, reads): Promise<ResolvedPlayState["phase"]>`

- `rounds`: the seat's `ScheduleRound[]`, with at least one round.
- `side`: the seat's direction. Used only when a round has no `side` of its own.
- `reads.expectedRounds()`: the section movement's planned round count, or `null` when open-ended. Called only when every materialised round is done.
- `reads.submissions(round)`: the table's pending `PendingSubmission[]` for that round. Called only when the seat is on a playable round with an unfinalised board.
- Returns one of:
  - `{ kind: "round", roundIndex, position }`
  - `{ kind: "sitOut", roundIndex }`
  - `{ kind: "expectedLate", roundIndex }`
  - `{ kind: "awaitingNextRound", completedRound }`
  - `{ kind: "complete" }`

```ts
const phase = await resolvePlayPhase(rounds, "NS", {
  expectedRounds: async () => 7,
  submissions: async (round) => findSubmissions(round),
});
if (phase.kind === "round" && phase.position.at === "mismatch") {
  // show both sides' entries
}
```

Key types:

- `ResolvedPlayState`: `{ assignmentId, side, phase, rounds }`. This is the whole server answer for a seat.
- `WithinRoundPosition`: where the seat is in its current round.
  - `entering`: this seat has not submitted the board.
  - `waitingConfirmation`: this seat has submitted. It carries the seat's own `result` and `lead` when known.
  - `mismatch`: both sides submitted and disagree. It carries the NS and EW board number, result and lead.
  - `roundComplete`: defensive only. `resolvePlayPhase` never returns it for a round it has deemed current.
- `PlayReads`: the two reads above. It is not exported from the entry.

### Result confirmation

Defined in [`reconcile-submissions.ts`](./reconcile-submissions.ts).

`reconcileSubmissions(submissions: readonly PendingSubmission[]): Reconciliation`

- Input: the pending submissions for one table and round, each `{ side, boardNumber, result, lead }`.
- Output:
  - `{ status: "pending" }` when there are not exactly two submissions, or when there are not exactly one NS and one EW.
  - `{ status: "confirmed", boardNumber, result, lead }` when board number, result and lead all match.
  - `{ status: "mismatch", ns, ew }` otherwise. Each side is `{ boardNumber, result, lead }`.
- A missing lead (`null` or `undefined`) matches only another missing lead. Leads are compared with strict equality.

```ts
const outcome = reconcileSubmissions([
  { side: "NS", boardNumber: 4, result: "4S=" as BoardOutcome, lead: null },
  { side: "EW", boardNumber: 4, result: "4S+1" as BoardOutcome, lead: null },
]);
// { status: "mismatch", ns: {...}, ew: {...} }
```

`PendingSubmission` and `Reconciliation` are not exported from the entry. Callers pass rows that match the shape.

### Round status

Defined in [`round-status.ts`](./round-status.ts).

`isBoardEntered({ confirmedResult?, directorOverrideResult?, status? }): boolean`

- True when `directorOverrideResult` is non-null, or `confirmedResult` is non-null, or `status` is one of `CONFIRMED`, `PENDING_CONFIRMATION`, `OVERRIDDEN`, `CANCELLED`, `REMOVED_TEAMS`.
- `NOT_PLAYED` is the initial status and counts as not entered. So do `null`, `SIT_OUT`, `HALF_AVERAGE` and `ABSENT`.

### Hands

Defined in [`played-board.ts`](./played-board.ts).
`hasPlayedBoard(rows, pairId): boolean`

- True when one of the pair's own rows (`ns` or `ew` is `pairId`) has a `confirmedResult` or `directorOverrideResult` that decodes to a played contract or a pass-out.
- An artificial or weighted score, a not-played result, or no result does not count. A confirmed result the director later overrode with an artificial score still counts, because the pair did play it. A board played the wrong way round counts for both pairs, since the result is on their row either way.
- `services/play/deal-access.ts` (`hasPairPlayedBoard`) reads the seat's pair and the board's rows and calls it.

### Score breaks

Defined in [`score-breaks.ts`](./score-breaks.ts). Teams games only.

- `teamOfPair(pairId): string`: the team's home-NS id. `"A3EW"` becomes `"A3NS"`. An id not ending in `EW` is returned unchanged.
- `scoreBreakRounds(matches: TeamMatchRounds[], teamId): Set<number>`: the rounds after which the team scores up. Each match is `{ home, opponent, firstRound, lastRound }`. A match belongs to the team when `home` or `opponent` equals `teamId`.
- `boardsSinceScoreBreak(rounds, roundIndex): number[]`: the boards from the round after the previous break up to and including `roundIndex`, in schedule order.

```ts
const breaks = scoreBreakRounds(matches, teamOfPair("A3EW"));
const boards = boardsSinceScoreBreak(schedule.rounds, playState.roundIndex);
```

`TeamMatchRounds` is not exported from the entry.

### Screen flow

Defined in [`play-state-machine.ts`](./play-state-machine.ts).

`playStateFromResolved(resolved: ResolvedPlayState): PlayState` maps the server's view to the state a seat starts or resumes in:

| Resolved phase                           | `PlayState`                                                    |
| ---------------------------------------- | -------------------------------------------------------------- |
| `complete`                               | `gameComplete`                                                 |
| `awaitingNextRound`                      | `awaitingNextRound` with `completedRound`                      |
| `sitOut`, `expectedLate`                 | `roundInfo` at that round (the screen reads the round's flags) |
| `round` at `waitingConfirmation`         | `waiting` on that board, with the seat's `result` and `lead`   |
| `round` at `mismatch`                    | `mismatch` on that board, with both sides' entries             |
| `round` at `entering` or `roundComplete` | `roundInfo` at that round                                      |

`playReducer(prev, action, schedule: Schedule | null): PlayState` is the transition function. See [Rules](#rules) for each transition. The hook decides side effects from the result. For example, `submit` emits to the server only when the returned state is `waiting`.

```ts
const next = playReducer(
  { state: "enterContract", roundIndex: 0, boardIndex: 0 },
  { type: "submit", boardNumber: 3, result: "3NT=", lead: "SA" },
  schedule,
);
// { state: "waiting", roundIndex: 0, boardIndex: 2, result: "3NT=", lead: "SA" }
```

Key types:

- `Schedule`: `{ assignmentId, side, rounds, handEntryEnabled?, teamRoundResults? }`. `handEntryEnabled` switches on the deal-entry step. `teamRoundResults` switches on the score break and team results screens.
- `PlayState`: one of `loading`, `roundInfo`, `enterContract`, `waiting`, `mismatch`, `boardResults`, `scoreBreak`, `roundResults`, `enterDeals`, `moveInfo`, `awaitingNextRound`, `gameComplete`.
- `PlayAction`: user actions (`enterRound`, `submit`, `reenter`, `boardResultsNext`, `scoreBreakContinue`, `roundResultsContinue`, `dealsContinue`, `moveInfoContinue`, `sitOutContinue`) and the server's verdict on a board (`boardConfirmed`, `boardMismatch`), which `followServer` derives from a fresh read of the play state.

## Rules

### How a schedule is built

1. Group the pair's rows by `roundNumber`, then sort the rounds in ascending order.
2. For each round, take the table from the first row.
3. The played rows are those the kernel's `isPlayedAtTable` (`@/model/game-types`) accepts: any status except `SIT_OUT` and `HALF_AVERAGE`.
4. `side` is `NS` when the first played row (or the first row, if none were played) has this pair's id in `ns`. The side can change between rounds (a Howell, or a head-to-head's second stanza).
5. Played boards are ordered by `playOrder`, falling back to `boardNumber`. A table that starts partway through circulating boards therefore plays them in its own order. `boards` and `boardStatuses` list the same boards in that order.
6. `players` is looked up from the first row's `ns` and `ew` ids. NS gives `N` (`player1`) and `S` (`player2`). EW gives `E` and `W`. An unknown id gives `null` for both of its seats.
7. A round whose rows all have a status of `SIT_OUT` is a sit-out. It keeps its `tableNumber` so the player is told where to wait, and has empty `boards` and `boardStatuses` and `sitOut: true`.
8. Rounds from 1 to `totalRounds` in which the pair has no rows at all are padded in. A padded round has `tableNumber: null`, empty boards, empty players and `sitOut: true`. Rounds above `totalRounds` are dropped, since the padding loop covers only `1..totalRounds`. In practice `totalRounds` is the game-wide maximum round number.

Flags set on a round:

- `opponentExpectedLate`: the opponent id (the other side of the first played row) is in `expectedLateSeats` and no players resolve for it.
- `opponentWithdrawn`: there is at least one played row and every played row has status `ABSENT`.
- `sharesWithTable`: copied from the first played row when it is not null.
- `scoreBreakAfter`: set when the round number is in `scoreBreakRounds`.
- `halfMatch`: set by the rules below.

Half matches (Swiss Pairs "2 half matches"):

- A pair with a `HALF_AVERAGE` row is a non-anchor. It plays one half and is compensated for the other. The role is `firstHalf` when its highest played board number is below its lowest compensated board number, otherwise `secondHalf`. It has one segment.
- A pair whose played rows face two or more distinct opponents is the anchor. It has one segment per opponent, ordered by each segment's lowest board number. The first is `half: "first"`, the rest `"second"`.
- When a half match is found, the round's `players` are replaced by the first segment's players.
- A pair with one opponent and no compensated rows has no `halfMatch`.

### What counts as a round being complete

A board is finalised when the kernel's `isFinalisedBoardStatus` (`@/model/game-types`) accepts its status: `CONFIRMED`, `OVERRIDDEN`, `CANCELLED`, `REMOVED_TEAMS` or `ABSENT`. The same set decides when a results query counts a board resolved (`isResolvedRow` in `rulings`) and when a Swiss round is complete (`draw-gate.ts` in `swiss`). A board with status `PENDING_CONFIRMATION`, `NOT_PLAYED` or `null` is not finalised. A director's correction of a confirmed board (`CONFIRMED` to `OVERRIDDEN`) therefore leaves its round complete.

A played round is complete when it has at least one board and every board is finalised. A round with no boards is never complete unless it is a sit-out, which the phase rules treat separately. The check is strict: an empty list does not count as "all finalised".

Do not confuse this with `isBoardEntered`. That function includes `PENDING_CONFIRMATION` and does not include `ABSENT`. It answers "has anyone entered something", for the director's table progress. The finalised set answers "is this board behind the pair".

### Which phase a seat is in

1. Find the latest round that has any finalised board. Call its index `L`, or `0` if none.
2. Starting at `L` and never earlier, the current round is the first that is a sit-out or is not complete.
3. If there is no such round, every materialised round is done. If `expectedRounds()` returns a number greater than the number of rounds, the phase is `awaitingNextRound` with `completedRound` equal to that count (Swiss, before the director draws). Otherwise it is `complete`.
4. A sit-out round gives `sitOut`. A round with `opponentExpectedLate` gives `expectedLate`. Both are resting phases the player acknowledges, and a reload shows them again.
5. Otherwise the phase is `round`, with a position (below).

Step 2 is the strict forward-order rule. Once a pair has a finalised board in a round, it is never sent back to an earlier one. This covers a pair that moved past an expected-late no-show whose boards never confirmed, and a director who corrects a board in a round the pair has already left.

The position uses the round's own `side` if it has one, otherwise the `side` passed in. It is based on the first board in `boardStatuses` that is not finalised, and:

- If this seat has no pending submission, the position is `entering`, even when the other side has already submitted. The other side is the one waiting.
- If this seat has submitted and `reconcileSubmissions` reports `mismatch`, the position is `mismatch`. Missing results are returned as `""`, and leads are included only when set.
- Otherwise it is `waitingConfirmation`, carrying the seat's own result and lead when set. This covers the other side not having submitted yet, and the short window when both agree but the board has not yet been flipped to `CONFIRMED`.

### Dual-side confirmation outcomes

Both sides of a table submit their own entry for the board. The socket handler stores each submission, then calls `reconcileSubmissions` on the table's pending rows.

| Case                                              | Verdict                             | What the handler does                                         |
| ------------------------------------------------- | ----------------------------------- | ------------------------------------------------------------- |
| Both sides submitted, same board, result and lead | `confirmed`                         | Persist the result, clear submissions, broadcast to the room. |
| Both submitted, any difference                    | `mismatch`                          | Keep both submissions and emit `BOARD_MISMATCH` to the game.  |
| One side only                                     | `pending`                           | Nothing. The submitter's screen stays on `waiting`.           |
| Director override                                 | Not a reconcile verdict (see below) | The handler refuses further entries for the board.            |

- On a mismatch the player can `reenter`. The hook first asks the server to drop that side's submission (`WITHDRAW_SUBMISSION`) and only then dispatches the action. When the corrected entry arrives, the reconcile runs again.
- A mismatch can also be settled from the other direction: a read showing the board settled (`boardConfirmed`) moves a `waiting` or `mismatch` seat to `boardResults`.
- A director override or cancellation sets a result outside this module. The handler refuses a submission for any board that is not awaiting players (`isAwaitingPlayers` in `@/model/game-types`: `NOT_PLAYED` or `PENDING_CONFIRMATION` with no director override). The board's status becomes `OVERRIDDEN` or `CANCELLED`, which this module treats as finalised, and `isBoardEntered` treats a non-null `directorOverrideResult` as entered.
- A reload mid-flow is covered by `resolvePlayPhase`: a seat that had submitted resumes on `waiting` or `mismatch`, and a seat that had not resumes at `roundInfo`.

### Score breaks (teams)

A team scores up after a round when that round ends one of the team's matches and no other match of the team is part-played across it. The rule in `scoreBreakRounds`:

- For each of the team's matches, take `lastRound`.
- It is a break unless some match of the team has `firstRound <= lastRound < its own lastRound`, meaning it has started and is not finished by `lastRound`.
- A match whose `opponent` is `null` (a bye) still counts through `home`.

Consequences:

- A Circulation or Swiss Teams round is a whole match, so every round is a break.
- An American Whist plays a match's two rooms in different rounds, so its only break is after the last round.
- A team's pairs keep their own seats' ids. The away pair of team `A3` is `A3EW`, and `teamOfPair` maps it to `A3NS` so both pairs share one set of break rounds.
- `schedule-service.ts` also merges in rounds that the movement declares itself, for example a head-to-head's stanzas.

`boardsSinceScoreBreak` walks back from `roundIndex` while the previous round is not flagged `scoreBreakAfter`, then collects every board from that start through `roundIndex`. For `roundIndex` 0, or when the previous round is flagged, it returns only that round's boards.

### Screen-flow transitions

`playReducer` applies the transition only from the listed state. In any other state it returns `prev`. Actions marked "needs schedule" also return `prev` when `schedule` is `null`.

| Action                                  | From                  | To                                                                                                                                          |
| --------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `enterRound`                            | `roundInfo`           | `enterContract`, board index 0                                                                                                              |
| `submit` (needs schedule)               | `enterContract`       | `waiting` on the board's index in the round, with `result` and `lead` when given. `prev` if the round is missing or the board is not in it. |
| `reenter`                               | `waiting`, `mismatch` | `enterContract` on the same board                                                                                                           |
| `boardConfirmed` (needs schedule)       | `waiting`, `mismatch` | `boardResults`, only if the event's round number, table number and board number match the current round and board. Otherwise `prev`.        |
| `boardMismatch` (needs schedule)        | `waiting`             | `mismatch` with both sides' entries, only if round and table match. A `mismatch` seat ignores a second one.                                 |
| `boardResultsNext` (needs schedule)     | `boardResults`        | `enterContract` on the next board, or after the last board the end-of-round chain below.                                                    |
| `scoreBreakContinue`                    | `scoreBreak`          | `roundResults`                                                                                                                              |
| `roundResultsContinue` (needs schedule) | `roundResults`        | the chain below, after the summary                                                                                                          |
| `dealsContinue` (needs schedule)        | `enterDeals`          | `moveInfo` for `nextRoundIndex`, or `gameComplete` when there is no such round                                                              |
| `moveInfoContinue`                      | `moveInfo`            | `roundInfo` at `nextRoundIndex`                                                                                                             |
| `sitOutContinue` (needs schedule)       | `roundInfo`           | `moveInfo` for the next round, or `gameComplete` when none. Also used to leave an expected-late round.                                      |

The end-of-round chain after the last board of a played round:

1. If `schedule.teamRoundResults` is set and the round has `scoreBreakAfter`, go to `scoreBreak`. After `scoreBreakContinue` and `roundResultsContinue`, go to step 2 without the break check.
2. If `schedule.handEntryEnabled`, go to `enterDeals` for the round just finished.
3. Otherwise go to `moveInfo` for the next round, or `gameComplete` if no later round exists.

A sit-out or expected-late round skips the chain. `sitOutContinue` goes directly to `moveInfo` or `gameComplete`, since the pair played no boards.

The `boardConfirmed` handler checks the board number against `round.boards[boardIndex]`. A confirmation for a different board is ignored. `boardMismatch` does not check the board number, only the round and table.

## Internals

| File                                                     | Role                                                                                       |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| [`index.ts`](./index.ts)                                 | The entry. Re-exports the public functions and types.                                      |
| [`schedule.ts`](./schedule.ts)                           | `buildScheduleRounds`, the row and round types, sit-out and half-match detection, padding. |
| [`play-position.ts`](./play-position.ts)                 | `resolvePlayPhase`, current-round search, within-round position, resolved types.           |
| [`reconcile-submissions.ts`](./reconcile-submissions.ts) | `reconcileSubmissions` and its verdict and submission types.                               |
| [`round-status.ts`](./round-status.ts)                   | `isBoardEntered`.                                                                          |
| [`played-board.ts`](./played-board.ts)                   | `hasPlayedBoard` and its row type.                                                         |
| [`score-breaks.ts`](./score-breaks.ts)                   | `teamOfPair`, `scoreBreakRounds`, `boardsSinceScoreBreak`, `TeamMatchRounds`.              |
| [`play-state-machine.ts`](./play-state-machine.ts)       | `PlayState`, `PlayAction`, `Schedule`, `playReducer`, `playStateFromResolved`.             |
| [`follow-server.ts`](./follow-server.ts)                 | `followServer`: a fresh read of the play state, as reducer actions.                        |

Imports inside the module: `play-position` uses `schedule` and `reconcile-submissions`. `score-breaks` and `play-state-machine` use `schedule`, and `play-state-machine` uses `play-position` for the `ResolvedPlayState` type. From the kernel it uses `@/model/participants` (`PlayerRecord`), `@/model/score` (`BoardOutcome`), `@/model/common` (`Card`), `@/model/game-types` (`isFinalisedBoardStatus`, `isPlayedAtTable`) and `@/model/outcome` (`decodeOutcome`).

## Tests

Unit tests sit beside the code, in [`play-state-machine.test.ts`](./play-state-machine.test.ts), [`reconcile-submissions.test.ts`](./reconcile-submissions.test.ts), [`round-status.test.ts`](./round-status.test.ts), [`played-board.test.ts`](./played-board.test.ts) and [`score-breaks.test.ts`](./score-breaks.test.ts). The schedule builder and the phase resolver are covered through the services and hooks that call them: `schedule-service`, `resolve-play-state` and `src/app/game/[gameId]/play/[initialSeat]/use-play-flow.dom.test.ts`.

```bash
npx vitest --project unit-node run src/modules/play-flow
```

The repository enforces 100% statements, branches, functions and lines (`npm run coverage`). Two defensive branches carry `/* v8 ignore */` with reasons: `resolveWithinRound`'s "no unconfirmed board" return, and the two `boardIndex === -1` fallbacks in `playStateFromResolved`.

Playwright journeys in `tests/journeys/` that drive this flow end to end include `play-flow.journey.ts`, `mismatch.journey.ts`, `sit-out.journey.ts`, `withdrawals-late.journey.ts`, `reconnect.journey.ts`, `director-override.journey.ts`, `deal-entry.journey.ts`, `swiss-pairs-half-matches.journey.ts` and `teams-library.journey.ts` (score breaks and team results). Run them with `npm run build` first, then `npm run journey:phone`.

## Changing this module

Invariants:

- Keep it pure. It takes everything it needs as arguments. `resolvePlayPhase` receives its reads as functions so it can skip a read that the answer does not depend on. Do not import from `@/db`, `@/services` or hooks.
- The finalised-status set in `play-position.ts` (`CONFIRMED`, `OVERRIDDEN`, `CANCELLED`, `REMOVED_TEAMS`, `ABSENT`) and the `isBoardEntered` set in `round-status.ts` are separate on purpose. Change one without checking the other and the director's progress counts and the player's position can disagree.
- Strict forward order in `findCurrentRoundIndex` stops a pair being pulled back by a late correction. Keep it when changing how rounds count as complete.
- `playReducer` must stay total: an action that does not apply returns `prev`. `usePlayFlow.submitResult` relies on this to decide whether to emit, so a `submit` that cannot move to `waiting` must return a different state.
- The resolver and the live handler must agree on the verdict. Both use `reconcileSubmissions`, so any change to what counts as agreement applies to both.
- Server resolution and the reducer must agree on states. `playStateFromResolved` should only return states the reducer can leave.

Adding a screen or state:

1. Add the variant to `PlayState` and any new `PlayAction` in `play-state-machine.ts`, and the transitions into and out of it in `playReducer`. Return `prev` for every other state.
2. If the server can resume into it, add a case to `playStateFromResolved`. That may also need a new `phase.kind` or `WithinRoundPosition` in `play-position.ts` and the matching branch in `resolvePlayPhase`.
3. Add a page for it in `PlayStateRouter.tsx`, with stories, and add a payload-free action name to `PayloadlessActionType` in `src/app/game/[gameId]/play/[initialSeat]/use-play-flow.ts` if the screen has a continue button.
4. Update the mermaid diagram and the transition table above.
5. Add reducer tests for every new transition, including the "wrong state returns `prev`" case. Coverage must stay at 100%.

Adding a field to a round: extend `ScheduleRound` (or `ActiveRound`) in `schedule.ts` and set it in `assembleRound`. Check the other readers of the schedule route's JSON (`RoundInfo.tsx`, `PlayStateRouter.tsx`), and `schedule-service.test.ts` for the expected shape.

Adding a board status: decide whether it is finalised (`FINALISED_BOARD_STATUSES` in `@/model/game-types`), whether it is played at a table (`NOT_PLAYED_AT_TABLE_STATUSES`, same file) and whether it is entered (`isBoardEntered`). Also check `isAwaitingPlayers` in `@/model/game-types`, which decides whether the submit handler accepts entries.

If a new movement needs a score break the match rule cannot express, declare it in the movement catalogue (`declaredScoreBreakRounds`). `schedule-service.ts` merges those with the ones from `scoreBreakRounds`.
