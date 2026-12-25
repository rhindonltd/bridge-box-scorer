# swiss

The Swiss module holds the round-by-round draw for Swiss Pairs and Swiss Teams. It contains the two draw engines, the director's edit operations and the advisories that report on an edit, the round-1 layouts, the board ranges a round plays, the fold of played rows into the history a draw needs, the conversion of a drawn round into a movement plan, the rule for when the next round may be drawn, and EBU White Book §3.5 mismatch detection.

The module never scores. Victory Points (VP) come in as plain data: a standings order, a map of running totals, or the `totalVP` on a leaderboard line the caller already computed. It also does no I/O. Database rows arrive as plain objects with the few columns each fold reads, and the plans and drawn rounds it returns are plain data for the caller to write.

## Entry points

| Import            | Environment                                     | Who may import it                                                                                                |
| ----------------- | ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `@/modules/swiss` | Browser-safe and server-safe. No `server-only`. | Anything outside the module, including client components. It is the only entry; there is no `/server` sub-entry. |

[`index.ts`](./index.ts) is the whole public surface. Code outside `src/modules/swiss` must not import the internal files (`@/modules/swiss/pairs/...` and so on). Inside the module, files import each other through the `@/modules/swiss/...` alias or relative paths.

The module may import only the kernel (`@/model`) and itself, and it contains no React, Next.js, Socket.IO, Drizzle or `fs` code and no module-level state. ESLint enforces this with `moduleBlock("swiss")` in [`eslint.config.mjs`](../../../eslint.config.mjs). The shared rules for every module are in [`../README.md`](../README.md).

Browser-safety matters here. Client code imports `evaluateSwissSeating`, `swapPairs`, `reassignBye`, `rehydrateAdvisoryInputs`, `evaluateSwissTeamsRound`, `swapTeams`, `teamOpponentKey`, `swissPairHomeSeat` and several types, so the module must stay free of Node-only imports.

## How it fits

The adapters that call the module live in the core:

| Caller                                                                                                                                                                                                                                                       | What it uses                                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`services/start-game-service.ts`](../../services/start-game-service.ts)                                                                                                                                                                                     | Round 1: `swissRoundOneLayout`, `swissHomeAnchors`, `swissRoundOneIsHalfMatch`, `swissPairsRoundOnePlan`, `swissTeamsRoundOnePlan`.                                                                                                                                                                           |
| [`services/draw-swiss-round-service.ts`](../../services/draw-swiss-round-service.ts)                                                                                                                                                                         | Pairs draw preview and commit: `swissPairsField`, `seatedSwissPairIds`, `pairsDrawInput`, `drawSwissRound`, `evaluateSwissSeating`, `isValidHalfMatchCommit`, `nextSwissDrawRound`, `serializeAdvisoryInputs`.                                                                                                |
| [`services/draw-swiss-teams-round-service.ts`](../../services/draw-swiss-teams-round-service.ts)                                                                                                                                                             | Teams draw preview and commit: `swissTeamsField`, `swissTeamsHistory`, `resolveTeamsOddRound`, `drawSwissTeamsRound`, `isStructurallyValidTeamsRound`, `swissTeamsOddFieldRejection`.                                                                                                                         |
| [`services/materialize-swiss-round.ts`](../../services/materialize-swiss-round.ts), [`services/materialize-swiss-teams-round.ts`](../../services/materialize-swiss-teams-round.ts)                                                                           | `swissRoundToMaterializable`, `swissTeamsRoundToMaterializable`, then `appendRoundIfAbsent` writes the plan.                                                                                                                                                                                                  |
| [`services/swiss-round-completion.ts`](../../services/swiss-round-completion.ts)                                                                                                                                                                             | Reads a round's boards and applies `isSwissRoundFinal` under `PAIRS_ROUND_COMPLETION` or `TEAMS_ROUND_COMPLETION`.                                                                                                                                                                                            |
| [`services/swiss-draw-status-service.ts`](../../services/swiss-draw-status-service.ts)                                                                                                                                                                       | Whether each Swiss section's latest round is ready to draw: `nextSwissDrawRound` with the round-completion check. `socket/broadcast/swiss-draw-status.ts` pushes the result to the director room as `swiss:drawStatus` after every result change and draw; directors also ask with `swiss:requestDrawStatus`. |
| [`services/detect-swiss-mismatch-service.ts`](../../services/detect-swiss-mismatch-service.ts)                                                                                                                                                               | §3.5: the leaderboard decoders, `detectSwissPairsMismatches`, `detectSwissTeamsMismatches`, `ruledMismatches`, `teamsRoundToAssess`.                                                                                                                                                                          |
| [`db/games/queries/swiss-board-history.ts`](../../db/games/queries/swiss-board-history.ts), [`swiss-committed-seating.ts`](../../db/games/queries/swiss-committed-seating.ts), [`swiss-teams-committed.ts`](../../db/games/queries/swiss-teams-committed.ts) | Select the rows, then call `swissPairsHistory`, `swissCommittedRound`, `committedRoundNeedsBoards`, `swissTeamsHistory`, `swissTeamsCommittedRound`.                                                                                                                                                          |
| [`socket/handlers/swiss/`](../../socket/handlers/swiss/), [`lib/client/swiss.ts`](../../lib/client/swiss.ts)                                                                                                                                                 | Types only (`SwissStandingEntry`, `SwissHalfMatchSeating`, `SerializableAdvisoryInputs`, ...) for the wire shapes.                                                                                                                                                                                            |
| `SwissDrawPreview.tsx`, `SwissTeamsDrawPreview.tsx` (`app/game/[gameId]/manage/movement/`)                                                                                                                                                                   | The director's edit loop: `swapPairs`, `reassignBye`, `swapTeams`, and the evaluators, run locally after each edit.                                                                                                                                                                                           |

The services are adapters. They read the database and the leaderboard, hand the module plain data, and write what comes back.

```mermaid
flowchart LR
  DB[(games DB rows)] --> Q[db/games/queries]
  Q -->|match + board rows| H[history folds<br/>swissPairsHistory<br/>swissTeamsHistory]
  LB[leaderboard service] -->|standings with totalVP| F[swissPairsField<br/>swissTeamsField]
  H --> D[drawSwissRound<br/>drawSwissTeamsRound]
  F --> D
  D -->|seating or matches<br/>plus advisories| P[director preview<br/>swap / reassign edits<br/>evaluate locally]
  P -->|commit| M[swissRoundToMaterializable<br/>swissTeamsRoundToMaterializable]
  M -->|MovementPlan| W[appendRoundIfAbsent<br/>writes boards + matches]
  H --> R[detection replay]
  F --> R
  R -->|SectionMismatchCandidate| S[detect-swiss-mismatch-service]
```

Data in: ranked standings lines (`overallScore.lines`), `matches` and `boards` rows reduced to the columns the folds read, and the Swiss movement spec (`tables` or `teams`, `boardsPerRound`, `oddHandling`, `oddRoundPlan`, `stationaryPairs`, `stationaryEarlier`).

Data out: a drawn round (`SwissDrawResult` for pairs, `SwissTeamsDrawResult` for teams), advisories, a `MovementPlan` (from `@/model/movement-plan`) for the core to write, and `SectionMismatchCandidate` lists for the director to review.

## API

### Pairs: ids and seats

Stable pair identity: a pair keeps one integer id for the whole event. Pairs `1..tables` start North/South at table `T`. Pairs `tables+1..2*tables` start East/West at table `id - tables`. The id never changes; the table and direction vary by round.

| Export                                         | What it does                                                                                                                                                                                                                                 |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `swissPairHomeSeat(tables, pairId)`            | The pair's round-1 `{ tableNumber, direction }`. Used for stationary pairs.                                                                                                                                                                  |
| `swissPairMovementId(tables, pairId)`          | The bare movement id for a pair, such as `"5"`. `buildSectionRows` later prefixes the section (`"A5"`). It carries no direction because a Swiss pair changes direction. The `tables` argument is not used.                                   |
| `swissPairIdFromParticipant(participantId, _)` | Recovers a pair id from a board id (`"A5"`, from `boards.ns`/`ew`, a leaderboard `pairId`, or a match `home`/`opponent`). Returns `null` for anything else, for example the sit-out phantom `"APHANTOM"`. The `tables` argument is not used. |
| `swissHomeAnchors(tables)`                     | Every seat's stable pair id as `{ tableNumber, direction, pairId }[]`, for table 1 NS, table 1 EW, table 2 NS, and so on.                                                                                                                    |

`swissPairIdFromSeat` (physical seat such as `"A1NS"` to pair id) and `swissPairIdFromHomeSeat` exist inside the module but are not in the public entry. The seat-to-id step is done for callers by `seatedSwissPairIds`.

### Pairs: the draw

`drawSwissRound(input: SwissDrawInput): SwissDrawResult` draws one round from the current state. It never throws for hard cases (an unavoidable repeat, two stationary pairs meeting). It always returns a complete draw and flags the condition.

`SwissDrawInput` fields:

- `tables`: the table count, so the field is `2 * tables` pairs.
- `standings`: pair ids best first. The array order is authoritative; the caller breaks ties. For an odd field it holds only the real pairs.
- `playedOpponents`: a set of `opponentKey(a, b)` strings.
- `hadBye`, `hadHalfMatch` (optional): pairs that have already had a bye or been in a half-match group.
- `oddHandling` (optional, default `"BYE"`): `"BYE"` or `"HALF_MATCHES"`, for this round only. Ignored for an even field.
- `directionCounts`: per pair, rounds sat NS and EW so far. A missing pair counts as `{ ns: 0, ew: 0 }`.
- `stationary`: a map from pair id to its home seat.

`SwissDrawResult` fields:

- `seating`: `SwissSeating[]` (`{ tableNumber, ns, ew }`), ascending by table.
- `sitOutPairId`: the bye pair, or `null`.
- `hadUnavoidableRepeat`: true only when no repeat-free complete draw was found.
- `hadStationaryConflict`: true when two stationary pairs were drawn together, or a stationary pair could not keep its home table.
- `halfMatch`: a `SwissHalfMatchSeating`, or `null`. When set, the three group pairs are not in `seating` and `sitOutPairId` is `null`.

```ts
import { drawSwissRound } from "@/modules/swiss";

const draw = drawSwissRound({
  tables: 4,
  standings: [3, 1, 6, 2, 8, 5, 4, 7],
  playedOpponents: new Set(["1-5", "2-6"]),
  hadBye: new Set(),
  directionCounts: new Map(),
  stationary: new Map(),
});
// draw.seating -> [{ tableNumber: 1, ns: 1, ew: 3 }, ...]
```

`opponentKey` is not exported from `index.ts`. Callers outside the module build the key set with `swissPairsHistory`, which returns a ready `playedOpponents` set. The teams equivalent `teamOpponentKey` is exported.

Seating after pairing:

1. Matches containing a stationary pair are seated first at that pair's home table and direction, with the opponent opposite.
2. If both pairs of a match are stationary, the match is seated at the first pair's home and `hadStationaryConflict` is set. If a stationary pair's home table is already taken, the match is moved to the free tables and the conflict is flagged.
3. The remaining matches fill the free tables in ascending table order. Direction follows the NS/EW surplus: the pair with more NS rounds so far sits EW; a tie puts the higher-ranked pair NS (pair ids say nothing about rank).

Key types:

- `SwissPairId`: `number`, a stable pair id.
- `SwissSeating`: one table's `{ tableNumber, ns, ew }`.
- `SwissDrawInput`: the engine input above.
- `SwissHalfMatchSeating`: `{ group, anchorTable, anchorDirection }` for a drawn half-match group.

### Pairs: director edits and advisories

These are pure functions over plain data, so the director's device runs them locally after each edit with no round trip.

| Export                                               | What it does                                                                                                                                                                                                         |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `swapPairs(seating, pairA, pairB)`                   | Exchanges the seats of two seated pairs. If the ids are equal or either pair is not seated (for example the sit-out), it returns a copy of the seating unchanged.                                                    |
| `reassignBye(seating, currentSitOut, newSitOut)`     | The current sit-out takes the seat of `newSitOut`, who becomes the bye. Returns `{ seating, sitOutPairId }`. With no current sit-out, the same pair, or an unseated incoming pair, it returns the seating unchanged. |
| `evaluateSwissSeating(seating, sitOutPairId, input)` | Reports advisories for any seating, fresh or edited. It never rejects.                                                                                                                                               |
| `serializeAdvisoryInputs(input)`                     | Flattens the advisory-relevant parts of a `SwissDrawInput` (Sets and Maps become arrays) so the server can send them with a preview.                                                                                 |
| `rehydrateAdvisoryInputs(serialised)`                | Rebuilds a `SwissDrawInput` from that shape for `evaluateSwissSeating`. It sets `standings` to `[]` because the evaluator does not need it, and drops `hadHalfMatch` and `oddHandling`.                              |

`evaluateSwissSeating` returns `SwissSeatingAdvisories`:

- `structuralError` and `structuralReasons`: a pair not seated, a pair seated more than once, an unknown pair id, or two matches sharing a table. The expected field is `swissPairIds(tables)` (all `2 * tables` ids) with the sit-out counted as seated.
- `repeats`: opponent keys of seated matches already in `playedOpponents`. `hadUnavoidableRepeat` is true when it is non-empty.
- `hadStationaryConflict`: two stationary pairs at one table, or a stationary pair off its home table or direction.
- `byeRepeat`: the sit-out pair is already in `hadBye`.
- `problemTables`: ascending, de-duplicated table numbers with a repeat or a stationary conflict.

```ts
import {
  evaluateSwissSeating,
  rehydrateAdvisoryInputs,
  swapPairs,
} from "@/modules/swiss";

// `ack.advisoryInputs` is the SerializableAdvisoryInputs the server sent.
const input = rehydrateAdvisoryInputs(ack.advisoryInputs);
const edited = swapPairs(ack.seating, 3, 7);
const advisories = evaluateSwissSeating(edited, ack.sitOutPairId, input);
if (advisories.structuralError) {
  /* block the commit */
}
```

Types: `SerializableAdvisoryInputs` is the transport shape. `SwissSeatingAdvisories` (the evaluator's result) is not exported by name from the entry; use `ReturnType<typeof evaluateSwissSeating>`.

`evaluateSwissSeating` ignores half-match rounds. A group is not director-editable. `isValidHalfMatchCommit` (below) is the structural check for that case.

### Pairs: the field, history and committed rounds

| Export                                                     | What it does                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `seatedSwissPairIds(occupancySeats, section, tables)`      | The set of pair ids actually seated in a section, decoded from `seat_occupancy` seats (`"A1NS"`). Seats from other sections and unparseable seats are skipped. An odd field leaves one position unseated, so it is absent here.                                                                                    |
| `swissPairsField(standings, seated, tables)`               | Returns `{ order, ranked }`. `order` is the draw order (best first) from the ranked leaderboard lines, keeping only seated pairs and dropping duplicates. Real pairs with no line yet are appended in id order with a zero total, ranked after the last ranked pair. `ranked` carries `{ id, total, rank, tied }`. |
| `pairsDrawInput(spec, round, order, history)`              | Builds the `SwissDrawInput` for `round`: the stationary list in force for that round, the history, and the round's odd handling.                                                                                                                                                                                   |
| `swissPairsHistory(matchRows, boardRows, tables)`          | Folds a section's `matches` and `boards` rows into a `SwissBoardHistory`. Pass only the rounds to count.                                                                                                                                                                                                           |
| `swissCommittedRound(matchRows, boardRows, tables, round)` | The committed seating of one round, for §3.5 comparison.                                                                                                                                                                                                                                                           |
| `committedRoundNeedsBoards(matchRows)`                     | True when the round has an ordinary head-to-head, so the caller must also read the round's board rows (for table numbers).                                                                                                                                                                                         |
| `isValidHalfMatchCommit(seating, halfMatch, input)`        | Structural check for a half-match commit: the ordinary seating plus the group's three pairs cover every pair in `input.standings` exactly once, table numbers are unique, and the anchor's table is not one of the ordinary tables. It does not check advisories.                                                  |

`pairsDrawInput` details:

- The stationary list comes from `stationaryPairsForRound(spec, round)` in `@/model/selected-movement`. A change the director made mid-event applies from then on, never to rounds already drawn, so replaying an earlier round uses the list it was drawn under.
- The round resolves to `"HALF_MATCHES"` only when `spec.oddHandling` is `"HALF_MATCHES"` and `spec.oddRoundPlan[round - 1]` is `"HALF_MATCHES"`. Otherwise it is `"BYE"`.
- The input shares the history's Sets and Maps; it does not copy them.

`swissPairsHistory` details:

- `BYE` match rows add the home pair to `hadBye`.
- `HALF_MATCH` rows add both seats to `hadHalfMatch` and, when both exist, record the real comparison in `playedOpponents`. The compensation rows have a `null` opponent, so they add only the non-anchor to `hadHalfMatch`.
- Every other row records `playedOpponents` for the home and opponent ids.
- `directionCounts` are counted once per `(pair, round, direction)`, not per board. Rows with status `SIT_OUT` or `HALF_AVERAGE` are skipped.
- `highestRound` is the highest `roundNumber` over the board rows.

`swissCommittedRound` details: each ordinary `PAIRS` match gives both pairs a mutual entry in `opponentByPair` and a `tables` entry. The table number is read from the first board row whose `ns` equals the match's `home`, and defaults to `0` if none is found. The bye pair becomes `sitOutPairId`. The bye pair and every pair in a `HALF_MATCH` match go to `excludedPairs`, and any pair whose recorded opponent is excluded is dropped from `opponentByPair`.

Types: `SwissBoardHistory`, `SwissCommittedRound`, `RankedSwissPair`, `SwissPairsDrawSpec` (a `Pick` of `SwissMovementSpec`: `tables`, `oddHandling`, `oddRoundPlan`, `stationaryPairs`, `stationaryEarlier`).

### Pairs: round plans

| Export                                                                                                   | What it does                                                                                              |
| -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `swissRoundToMaterializable(tables, round, boardsPerRound, seating, sitOutPairId, halfMatch?)`           | Turns a drawn round into a `MovementPlan`.                                                                |
| `swissHalfMatchToMaterializable(tables, round, boardsPerRound, group, seat, firstFreeCompensationTable)` | The half-match part on its own. Returns `PlannedTable[]`, or `null` when the round is too short to split. |

Plan shape per drawn round:

- One planned table per seating entry, one round entry each, covering the round's board range. The match is `{ kind: "PAIRS", scoredAsUnit: true, key: "<round>|t<table>", vpPool: 20 }`. Pair ids become bare movement ids.
- A sit-out pair is added as an extra table numbered `max played table + 1`, with a phantom EW opponent (`PHANTOM_SEAT`), `sitOut: true`, and a `BYE` match. Its boards are written with status `SIT_OUT`, which is how the history fold later recovers the bye.
- A half-match group adds three planned tables (see Rules). `swissRoundToMaterializable` throws `Round N has too few boards (B) to split into two half matches` if the split is `null`.

`SwissHalfMatchMaterialization` is `{ group, seat }`, where `seat` is `{ tableNumber, anchorDirection }`. Note that `SwissHalfMatchSeating` (the draw's output, with `anchorTable`) and `SwissHalfMatchMaterialization` (the plan's input) have different field names; the caller maps one to the other.

### Pairs: round 1

Round 1 has no standings, so it is positional.

| Export                                        | What it does                                                                                                                                                    |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `swissRoundOneLayout(tables, boardsPerRound)` | Round 1 as a `MovementPlan` of seat ids (`"1NS"`, `"1EW"`, ...) with `boardCopy: "A"`. Used for the start's expected-seat check.                                |
| `swissRoundOneIsHalfMatch(spec, oddField)`    | True only for an odd field when `oddHandling` is `"HALF_MATCHES"` and `oddRoundPlan[0]` is `"HALF_MATCHES"`.                                                    |
| `swissPairsRoundOnePlan(spec, sitOutSeat)`    | The round-1 plan. With `sitOutSeat === null` (even field) or a bye, each pair plays where it sat. For an odd half-match round 1 it draws the group (see below). |

In an odd field with a bye, the pair opposite the empty seat has the bye and keeps its own table number, unlike a drawn round where the bye is parked after the played tables. For a half-match round 1, the field is the `swissPairIds(tables)` ids minus the empty seat's phantom id. `drawSwissRound` runs with empty history and `oddHandling: "HALF_MATCHES"`, honouring `spec.stationaryPairs`.

### Shared: pair-up search

`pairUp` in [`pair-up.ts`](./pair-up.ts) is internal, but both engines use it, so its behaviour matters. See Rules.

### Teams: the draw

A Swiss Teams team is the two pairs at one home table. The home pair sits NS all event, and the away pair (EW) travels to the opponent's home table. A team's stable id is its home table number `1..teams`.

`drawSwissTeamsRound(input: SwissTeamsDrawInputWithBye): SwissTeamsDrawResult`:

- Input: `teams`, `standings` (best first), `playedOpponents` (set of `teamOpponentKey` strings), and optionally `oddRound` (default `"BYE"`), `hadBye`, `hadTriple`, and `fixedTriple`.
- Output: `matches` (`TeamsMatch[]`, `a < b`, sorted by `a`), `hadUnavoidableRepeat`, `byeTeamId`, `triple`.
- The input type `SwissTeamsDrawInputWithBye` is exported from its file but not from `index.ts`, so callers build an object literal.

```ts
import { drawSwissTeamsRound, teamOpponentKey } from "@/modules/swiss";

const round = drawSwissTeamsRound({
  teams: 7,
  standings: [4, 1, 6, 2, 7, 3, 5],
  playedOpponents: new Set([teamOpponentKey(1, 4)]),
  oddRound: { kind: "LONG", group: 1 },
  hadTriple: new Set(),
});
// round.triple -> { a: 3, b: 5, c: 7, kind: "LONG", group: 1, slot: 1 }
```

Odd-field handling, per round (`OddRoundResolution`): `"BYE"`, `"SHORT"`, or `{ kind: "LONG", group }`. `fixedTriple` is used verbatim for the second slot of a long triple, so no new triple is chosen. It is ignored unless the field is odd and `oddRound` is a triple.

Types:

- `OddHandling`: `"BYE" | "TRIPLE"`, the event-level setting.
- `OddRoundResolution`: one round's resolution, the same shape as an `oddRoundPlan` entry.
- `TeamsTriple`: `{ a, b, c, kind?, group?, slot? }` with `a < b < c`. A missing `kind` is treated as `SHORT`.
- `SwissTeamsRound`: `{ matches, byeTeamId, triple }`, the editable round.

Round 1 for teams is `swissTeamsRoundOne` (internal): the teams are shuffled with a seeded PRNG (mulberry32) and paired off two at a time. In an odd field, the bye is the highest-numbered table, and a triple is the bottom three tables `teams-2, teams-1, teams`.

### Teams: edits and advisories

| Export                                   | What it does                                                                                                                                                                                                                                                                              |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `swapTeams(round, teamX, teamY)`         | Swaps two teams wherever they are placed: a match slot, the bye, or a triple slot. Matches and the triple are re-sorted into canonical order and the triple keeps its `kind`, `group` and `slot`. If the teams are equal or either is not in the round, it returns a deep copy unchanged. |
| `evaluateSwissTeamsRound(round, inputs)` | Returns `SwissTeamsRoundAdvisories`: `structuralError`, `structuralReasons`, `repeats`, `hadUnavoidableRepeat`. A triple's three comparisons (a-b, b-c, a-c) are each checked against history.                                                                                            |
| `teamOpponentKey(a, b)`                  | The order-independent `"low-high"` key used for `playedOpponents`.                                                                                                                                                                                                                        |

`SerializableTeamsAdvisoryInputs` is `{ teams, playedOpponents: string[] }`, the transport shape for the evaluator. As with pairs, `SwissTeamsRoundAdvisories` is not exported by name.

### Teams: the field, history and committed rounds

| Export                                                                | What it does                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `swissTeamsField(standings, teams)`                                   | Returns `{ order, ranked }` like the pairs version. Lines are keyed by `teamId` (a home NS seat such as `"A1NS"`), decoded to the home table number. Unparseable ids are skipped. Teams with no line are appended in id order with zero total.                                                                                                                                                        |
| `teamTableOf(seat)`                                                   | Home-table id of a seat string, or `null` when it is not a seat.                                                                                                                                                                                                                                                                                                                                      |
| `swissTeamsHistory(matchRows)`                                        | Folds `matches` rows into `SwissTeamsHistory`: `highestRound`, `playedOpponents`, `hadBye`, `hadTriple`, and `triples` (`{ kind, teams, rounds }`).                                                                                                                                                                                                                                                   |
| `swissTeamsCommittedRound(matchRows, round)`                          | One round's committed opponents (`opponentByTeam`), home tables (`homeTableByTeam`), `excludedTeams` (triple and bye teams) and `triples` with their comparisons and board spans.                                                                                                                                                                                                                     |
| `resolveTeamsOddRound(oddHandling, oddRoundPlan, nextRound, triples)` | Returns `{ oddRound, fixedTriple }`. When the next round's plan entry is a `LONG` slot and the previous round's entry is a `LONG` with the same `group`, it is the second slot: the first slot's teams are found in `triples` and advanced with `continueLongTriple`. Otherwise `fixedTriple` is `null`. If the first slot cannot be found, it also returns `null`, so a fresh triple would be drawn. |
| `isStructurallyValidTeamsRound(teams, matches, byeTeamId, triple)`    | True when every team `1..teams` appears exactly once across matches, bye and triple. Advisories such as repeats are not checked.                                                                                                                                                                                                                                                                      |
| `swissTeamsOddFieldRejection(teams, oddHandling)`                     | `"ODD_TEAM_COUNT"` when the field is odd, handling is `"TRIPLE"` and there are fewer than 3 teams; otherwise `null`.                                                                                                                                                                                                                                                                                  |

`swissTeamsHistory` classifies a triple as `LONG` when its first `TRIPLE` match row has `vpPool === 20` and as `SHORT` otherwise. It collects a triple's teams and rounds by `groupId`. A bye adds the home team to `hadBye` and records no opponent.

Types: `SwissTeamsHistory`, `SwissTeamsCommittedRound`, `RankedSwissTeam`.

### Teams: round plans

| Export                                                                                              | What it does                                                                                                                          |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `swissTeamsRoundToMaterializable(round, boardsPerRound, totalRounds, matches, byeTeamId?, triple?)` | Builds the `MovementPlan` for a drawn round.                                                                                          |
| `tripleBoardSets(kind, firstRound, boardsPerRound, totalRounds)`                                    | The board spans of a triple's sets A, B, C, or `null` when a SHORT round is too short to split.                                       |
| `swissTeamsRoundOneSeed(gameId, section)`                                                           | A 32-bit FNV-1a hash of `"<gameId>\|<section>"`, so a retried start draws the same round 1 and different sections draw independently. |
| `swissTeamsRoundOnePlan(spec, gameId, section)`                                                     | Round 1 for a teams section: the seeded random pairing, resolved per the round-1 plan entry, expanded to the two-room plan.           |

Plan shape:

- Each team match becomes two tables, one at each team's home table: home pair NS (`"<H>NS"`) against the visiting away pair EW (`"<A>EW"`). The match is `{ kind: "TEAMS", key: "<round>|teams|<lo>-<hi>", vpPool: 20 }`, shared by both rooms.
- A bye team sits at its own home table against the phantom, with `sitOut: true` and a `BYE` match.
- A triple adds table-rows from `tripleTables` (internal). See Rules.

### Drawing the next round

| Export                                                 | What it does                                                                                                                                                                                                                                                                            |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `nextSwissDrawRound(currentRound, totalRounds, reads)` | Returns `{ ok: true, nextRound }` or `{ ok: false, reason }`. `currentRound >= totalRounds` gives `"EVENT_COMPLETE"` without reading. For `currentRound >= 1`, it awaits `reads.isRoundComplete(currentRound)` and gives `"ROUND_INCOMPLETE"` if false. Before round 1 nothing is read. |
| `isSwissRoundFinal(boards, policy)`                    | Whether every playable board is final or its match carries a ruling.                                                                                                                                                                                                                    |
| `PAIRS_ROUND_COMPLETION`, `TEAMS_ROUND_COMPLETION`     | The two `RoundCompletionPolicy` values.                                                                                                                                                                                                                                                 |
| `swissTeamsOddFieldRejection`                          | See above.                                                                                                                                                                                                                                                                              |

Types: `RoundCompletionPolicy` (`{ completeStatuses, ignoreStatuses }`) and `SwissDrawGateRejection` (`"EVENT_COMPLETE" | "ROUND_INCOMPLETE"`).

### Shared: board ranges, standings and decoding

| Export                                            | What it does                                                                                                |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `swissRoundBoardRange(round, boardsPerRound)`     | `{ boardStart, boardEnd }` for the round: `(R-1)*B + 1` to `R*B`.                                           |
| `swissHalfMatchBoardSplit(round, boardsPerRound)` | `{ halfOne, halfTwo, halfSize }` or `null`. See Rules.                                                      |
| `decodeStandingsOrder(board, decoder)`            | Ranked ids, best first, with duplicates and undecodable lines dropped. Returns `[]` for an undefined board. |
| `decodeVpById(board, decoder)`                    | A `Map` of id to `totalVP`, `0` when a line has none. Undecodable lines are skipped.                        |
| `pairLeaderboardDecoder(tables)`                  | Decoder for pairs: a line's `pairId` to the stable pair id.                                                 |
| `teamLeaderboardDecoder`                          | Decoder for teams: a line's `teamId` (home NS seat) to the home table. A non-seat id decodes to `null`.     |

Type `SwissStandingEntry` is `{ id, name, total, rank, tied }`, the shape a draw preview shows the director. `total` is the raw VP total; callers format it to 2 decimal places. The module's own `RankedStandings` input type is structural (`overallScore.lines`), so a scoring `SectionStandings` fits without the module importing scoring.

### §3.5 mismatch detection

The module finds candidates only. It does not rule, and the director confirms and sets fault.

| Export                                                                      | What it does                                                                                        |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `detectSwissPairsMismatches(section, spec, rounds, currentVpByPair, ruled)` | Candidates across a pairs section.                                                                  |
| `detectSwissTeamsMismatches(section, spec, rounds, currentVpByTeam, ruled)` | Candidates across a teams section, ordinary tables and triples.                                     |
| `teamsRoundToAssess(committed)`                                             | True if the committed round has an ordinary table or a triple.                                      |
| `ruledMismatches(rows, idOf)`                                               | Decodes already-ruled sides from match rows, using `parseMismatches` from `@/model/swiss-mismatch`. |

```ts
import {
  detectSwissPairsMismatches,
  pairLeaderboardDecoder,
  decodeVpById,
  ruledMismatches,
} from "@/modules/swiss";

const vp = decodeVpById(currentStandings, pairLeaderboardDecoder(spec.tables));
const ruled = ruledMismatches(matchRows, (p) =>
  swissPairIdFromParticipant(p, spec.tables),
);
const candidates = detectSwissPairsMismatches("A", spec, rounds, vp, ruled);
```

Per candidate, `SectionMismatchCandidate` carries `section`, `participantKind` (`"PAIR"` or `"TEAM"`), `roundNumber`, `mismatchedId`, `actualOpponent`, `correctOpponent`, both opponents' VP, `direction` (`"HIGHER"` or `"LOWER"`), `tableNumber`, `side` (`"NS"` or `"EW"`) and `boardNumber`.

Replay inputs:

- `PairsRoundReplay`: `{ roundNumber, standingsAsOf, priorHistory, committed }`, with `standingsAsOf` the field as the corrected standings would have ranked it at the start of that round.
- `TeamsRoundReplay`: `{ roundNumber, standingsAsOf, prior: { playedOpponents, hadTriple }, committed }`.
- `RuledMismatch`: `{ round, id, boardStart, boardEnd }`, a side already ruled.

For pairs, `boardNumber` is the first board of the round and `side` and `tableNumber` come from the committed table. For teams, ordinary-table candidates also use the round's first board, `side` is always `"NS"` (the home team), and `tableNumber` is the team's home table. For a triple candidate, `boardNumber` is the first board of the comparison the team met its actual opponent over, and `tableNumber` is the team's home table.

`detectRoundMismatches`, `detectTeamsRoundMismatches` and `detectTripleMismatches` in [`detection/`](./detection) are the per-round workers. They are not in the entry.

## Rules

### Pairing order

Both engines pair a list in standing order. The ideal draw is adjacent places: 1 v 2, 3 v 4, and so on. The shared search (`pairUp`) takes the highest-ranked unpaired entry and tries partners from nearest rank downwards. It backtracks when a branch leaves a later entry with no repeat-free partner, and it prunes any branch that cannot beat the best complete draw so far. It stops at the first repeat-free draw.

Pairs and teams differ only in what a match is and how an odd field is removed beforehand.

### No repeats, and the search budget

A repeat is a match whose unordered key is in `playedOpponents`. The search avoids repeats where it can and otherwise returns the draw with the fewest repeats, flagged by `hadUnavoidableRepeat`.

`PAIR_UP_SEARCH_BUDGET` is `2_000_000` search steps (about 150 ms on the appliance, per the comment in [`pair-up.ts`](./pair-up.ts)). A normal draw finishes in a few thousand steps. A large late-round field whose history leaves no repeat-free draw could otherwise run for minutes on the process that serves every device. When the budget is spent and a complete draw exists, the search stops and returns the fewest-repeats draw found so far, and `hadUnavoidableRepeat` is then true. The first branch always reaches a complete draw in a handful of steps, so a draw always exists. Because the budget cuts the search, a repeat-free draw that exists might not be found in that case; the result is the best seen, not a proof that none exists. The budget is a parameter of `pairUp` (default the constant) so tests can use a small one.

### Byes

- Pairs: the sit-out is the lowest-ranked pair (nearest the bottom of `standings`) without a prior bye. If every pair has had one, it is the single lowest-ranked pair. Each pair has at most one bye until the field is exhausted.
- Teams (`"BYE"`): the same rule with `hadBye`. In round 1 the bye is the highest-numbered table.
- A pairs bye is a `BYE` match with an average VP credit applied by scoring, written as a `SIT_OUT` board row. A teams bye is the same, and the draw gate counts `SIT_OUT` as resolved for teams (see below).

### Direction balance and stationary pairs

- A non-stationary match puts the pair with the larger NS-minus-EW surplus on EW. A tie seats the higher-ranked pair NS (the first of the two in the standings).
- A stationary pair keeps its home table and direction (`swissPairHomeSeat`). Its drawn opponent sits opposite. The stationary list in force for a round comes from `stationaryPairsForRound` (`@/model/selected-movement`), so an earlier round replays under the list it used.
- Two stationary pairs drawn together, or a stationary pair whose home table is already taken, set `hadStationaryConflict`. The draw is still returned.

### 2 half matches (pairs, odd field)

An alternative to a bye for an odd field. Three pairs play a group. The anchor plays the whole round and faces a different opponent in each half. The two non-anchors each play one half and are compensated for the half they miss.

- Selection (`chooseHalfMatchGroup`): scan from the bottom of the standings and take the lowest-ranked pairs with neither a half-match nor a bye. If fewer than three qualify (the field has been through a cycle), top up with the lowest-ranked remaining pairs. It needs at least three pairs.
- Provisional roles: the best-ranked of the three is the anchor. The higher-ranked non-anchor plays half 1 and the other plays half 2.
- If a group member is stationary, the group is re-anchored onto that pair (`reanchorHalfMatchGroup`, which swaps the old anchor into the vacated half slot). The anchor must be stationary because it cannot move. Only one stationary member is used (the first found).
- The remaining `2*tables - 3` pairs are paired and seated as a normal round. The anchor is seated last: at its stationary home if it has one, otherwise at the lowest-numbered table not used by the ordinary matches. A non-stationary anchor sits EW if its NS count exceeds its EW count, else NS.
- Board split (`swissHalfMatchBoardSplit`): `halfSize = floor(boardsPerRound / 2)`. Half one is the first `halfSize` boards of the round and half two the next `halfSize`. An odd board count drops the final board of the round, so each half is the same size: 6 boards give 1-3 and 4-6, 8 give 1-4 and 5-8, 7 give 1-3 and 4-6 with board 7 dropped. It returns `null` if `halfSize < 1` (a one-board round).
- Plan: the anchor's two real comparisons are two round entries at the anchor's one table, each a `HALF_MATCH` match with `vpPool: 10` (`HALF_MATCH_VP`) and a shared `groupId` of `hm|r<round>|t<table>`. Each non-anchor gets a compensation block: a `HALF_AVERAGE` table with a phantom opponent on the half it missed (the half-one opponent on half two and the reverse), parked on table numbers above every other table of the round.

### Teams triples

For an odd team field with `oddHandling: "TRIPLE"`, three teams play a round-robin of three head-to-head comparisons, x v y, y v z, z v x for `x < y < z`, instead of one team sitting out. Every team plays all its boards, with no sit-out and no compensation (unlike Swiss Pairs).

- Selection (`chooseTeamTriple`): the lowest-ranked three teams without a prior triple, scanning bottom-up, topped up from the remaining lowest-ranked teams once fewer than three remain. Returned in ascending id order.
- `expandTeamTriple` gives each comparison two rooms. x v y is set A (x home NS, y away EW; then y home NS, x away EW). y v z is set B. z v x is set C.
- SHORT: the whole three-way fits in one round. `tripleBoardSets("SHORT", ...)` gives A and B as the round's two halves (the same split as the pairs half-match) and C as a fresh half-size set. Each comparison is a `/10` pool (`HALF_MATCH_VP`).
- LONG: the three-way spans rounds R and R+1 on full boards. A is round R's range, B is round R+1's range, C is a fresh full-size set. Each comparison is a `/20` pool. Slot 1 (round R) emits each comparison's first room, and slot 2 (round R+1) emits each comparison's second room, so the two rooms of a comparison share a match key. The second slot is not drawn. Its three teams come from `resolveTeamsOddRound` and `continueLongTriple`, which sets `slot: 2`.
- Set C starts at `totalRounds * boardsPerRound + 1`, beyond every normal round, and every triple shares that band. Two triples can reuse C's numbers because their teams are disjoint.
- Match key for each comparison: `triple|<x-y-z>|<set>`, grouped under `triple|<x-y-z>`.

### Round completion gate

`isSwissRoundFinal(boards, policy)` first drops boards whose status is in `ignoreStatuses`. An empty playable set is never final. A board with a `null` status is neither ignored nor complete, so it blocks the round unless its match has a ruling. Otherwise every remaining board needs a status in `completeStatuses` or a match-level `ruling` (a voided or mismatched match counts as resolved even if its boards were never played).

- `PAIRS_ROUND_COMPLETION`: complete is `CONFIRMED`, `OVERRIDDEN`, `CANCELLED` (a fouled board carrying its §3.3.2 adjusted score), `REMOVED_TEAMS`. Ignored: `SIT_OUT`, `HALF_AVERAGE`, since the scorer resolves them and nobody submits them.
- `TEAMS_ROUND_COMPLETION`: the same complete statuses plus `SIT_OUT`. Nothing is ignored.

### Victory Points constants

From `@/model/vp-pool` (not defined here): `FULL_MATCH_VP = 20` (WBF continuous scale, White Book §3.3) and `HALF_MATCH_VP = 10`. The planners use them: ordinary pairs and teams matches and long triples are 20, and half-match comparisons and short triple comparisons are 10.

### §3.5 mismatch detection

A mismatch arises when a round was drawn from standings that later change, typically because the director awards an adjusted score on an earlier round after a later round was drawn. The draw is deterministic, so the "correct" draw can be rebuilt.

- Replay: for each committed round, rebuild the draw input from the history before that round and the corrected standings as of the round (`pairsDrawInput`), run `drawSwissRound`, and compare each pair's correct opponent with the one it actually played.
- A pair is a candidate when the two opponents differ and their current VP totals differ by more than `MISMATCH_VP_THRESHOLD = 5` (the 20-0 scale). Exactly 5 is not a candidate. The `direction` is `"HIGHER"` when the actual opponent's VP exceeds the correct opponent's, otherwise `"LOWER"`.
- A swapped match can yield two candidates, because each side is assessed independently (§3.5 adjusts only the mismatched side). Candidates are sorted by the mismatched id.
- Exclusions, pairs: a pair in a half-match group or on a bye in either the committed round or the corrected replay is excluded, as is any pair whose actual or correct opponent is excluded. The rest of the round is still checked. These cases are left to a manual director ruling.
- Exclusions, teams: teams in a committed triple or on a bye are removed from `standingsAsOf` to leave an even ordinary field, and the engine is run with `oddRound: "BYE"` on that field. An odd ordinary field returns no candidates. A candidate is skipped if the team, its correct opponent or its actual opponent is in `excludedTeams`.
- Triples (teams): `detectTripleMismatches` compares the committed trio with the trio the corrected draw would have picked (`chooseTeamTriple` on the full corrected standings and `prior.hadTriple`). If they are the same trio, nothing is reported. Otherwise, for each committed member still in the correct trio, a wrong opponent is paired with a missing correct one (positionally, in ascending id order) and flagged on the same `> 5` VP test. A member dropped from the correct trio is left to the director. A triple is skipped entirely if any member is already in `prior.hadTriple`, which covers a long triple's second slot (its teams were fixed by the first slot, not re-chosen).
- Already ruled: `ruledMismatches` reads each match's ruling text through `parseMismatches` and gives `{ round, id, boardStart, boardEnd }` for each ruled side. Only the candidate that matches a ruled side (same round, same id, and its `boardNumber` inside the ruled board range) is dropped. The other candidates in the round, including that pair's opponent, stay listed.
- The §3.5.2 VP adjustment is scoring's job (`@/model/swiss-mismatch` describes the formula). This module stops at the candidate.

## Internals

```
index.ts                  the public entry
board-ranges.ts           swissRoundBoardRange, swissHalfMatchBoardSplit, BoardSpan
draw-gate.ts              round-completion policies, nextSwissDrawRound, odd-field rejection
pair-up.ts                the shared backtracking search and PAIR_UP_SEARCH_BUDGET
standings-decode.ts       leaderboard lines to ids, order and VP maps
swiss-standings.ts        SwissStandingEntry (preview payload shape)
pairs/
  swiss-pairing.ts        engine: ids, round 1 seating, drawSwissRound, half-match group, seating, edits, advisories
  pair-ids.ts             board id and physical seat to stable pair id; movement id
  draw-input.ts           seated set, the field, pairsDrawInput, half-match commit check
  history.ts              swissPairsHistory fold
  committed-round.ts      swissCommittedRound fold for §3.5
  plan-round.ts           drawn round to MovementPlan, half-match tables
  round-one.ts            round-1 layout, anchors and plan
teams/
  swiss-teams-pairing.ts  engine: round 1, draw, triples, edits, advisories
  draw-input.ts           field, odd-round resolution, structural check
  history.ts              history and committed-round folds
  plan-round.ts           drawn round to MovementPlan, triple board sets and rows, round-1 seed
  round-one.ts            round-1 plan
detection/
  detect-mismatch.ts      pairs per-round detector, MISMATCH_VP_THRESHOLD
  detect-teams-mismatch.ts  teams ordinary and triple detectors
  replay.ts               section-level detection, ruled-mismatch decode
```

Data flow:

1. A caller reads rows and the leaderboard. The folds (`history.ts`, `committed-round.ts`) and the field builders (`draw-input.ts`, `standings-decode.ts`) turn them into the engine's plain inputs.
2. `drawSwissRound` or `drawSwissTeamsRound` calls `pairUp` to pair and then seats the matches (pairs) or sorts them (teams).
3. The preview edits and evaluations use `swapPairs`/`reassignBye`/`swapTeams` and the evaluators.
4. On commit, `plan-round.ts` converts the round to a `MovementPlan` using `board-ranges.ts` and the `@/model` helpers (`vp-pool`, `phantom-seat`, `teams-match-layout`, `movement-plan`).
5. `detection/replay.ts` reuses `pairsDrawInput`, the engines and the committed-round shapes to replay history.

Internal dependencies: `pairs/swiss-pairing.ts` and `teams/swiss-teams-pairing.ts` both depend on `pair-up.ts`. `detection/` depends on both engines and the draw inputs. `draw-gate.ts` imports only the `OddHandling` type. `pairs/` and `teams/` do not import each other. `standings-decode.ts` reads `pairs/pair-ids.ts`.

Kernel files the module reads: `@/model/common` (`PairDirection`), `@/model/participants` (`parseSeat`, `SectionLetter`), `@/model/selected-movement` (`SwissMovementSpec`, `stationaryPairsForRound`, `SwissTeamsOddRound`), `@/model/teams-match-layout`, `@/model/movement-plan`, `@/model/phantom-seat`, `@/model/vp-pool` and `@/model/swiss-mismatch`.

## Tests

Tests sit beside their source as `*.test.ts`:

- [`pair-up.test.ts`](./pair-up.test.ts): adjacent pairing, avoiding a repeat, backtracking, fewest-repeats fallback, an empty field, the budget stop, and a large heavily repeated field finishing quickly.
- [`draw-gate.test.ts`](./draw-gate.test.ts): round completion under both policies and the draw gate.
- [`standings-decode.test.ts`](./standings-decode.test.ts): the decoders and the order and VP helpers.
- [`pairs/swiss-pairing.test.ts`](./pairs/swiss-pairing.test.ts): ids, round 1, repeat avoidance, byes, direction balance, stationary pairs, half matches, edits, advisories, serialisation.
- [`pairs/pair-ids.test.ts`](./pairs/pair-ids.test.ts)
- [`teams/swiss-teams-pairing.test.ts`](./teams/swiss-teams-pairing.test.ts): round 1, the draw, odd handling, triples, edits, advisories, long-triple continuation.
- [`detection/`](./detection): `detect-mismatch.test.ts`, `detect-teams-mismatch.test.ts` and `replay.test.ts`.

The folds, field builders, round-plan builders and round-1 plans (`history.ts`, `committed-round.ts`, `draw-input.ts`, `plan-round.ts`, `round-one.ts`, `board-ranges.ts`) have no test file here. They are covered through the callers' tests: [`services/materialize-swiss-round.test.ts`](../../services/materialize-swiss-round.test.ts), [`services/materialize-swiss-teams-round.test.ts`](../../services/materialize-swiss-teams-round.test.ts), [`services/swiss-pairs-identity.int.test.ts`](../../services/swiss-pairs-identity.int.test.ts), [`db/games/queries/swiss-board-history.int.test.ts`](../../db/games/queries/swiss-board-history.int.test.ts) and [`swiss-teams-committed.int.test.ts`](../../db/games/queries/swiss-teams-committed.int.test.ts). There are no golden captures or fixture files in the module.

Run only this module's tests:

```bash
npx vitest --project unit run src/modules/swiss
```

The repo enforces 100% statements, branches, functions and lines (`npm run coverage`). The module meets this with `/* v8 ignore ... -- <reason> */` only on code that cannot be reached, each with its reason in the comment. Because the folds and plan builders are covered from outside the folder, run the full coverage before changing them.

## Changing this module

Invariants to keep:

- Pure and deterministic: no I/O, no React or Next code, no clock, no random source other than the seeded PRNG in `swissTeamsRoundOne`. Mismatch detection depends on a replay giving the same draw, so any change to pairing order, tie-breaks or the choice of bye, group or triple changes what the replay reports for past events. Treat those as behaviour changes needing tests and a note to the director guide.
- A draw never throws for unavoidable repeats or stationary conflicts. It returns a complete draw plus flags.
- Stable ids: a pair is its home-seat number for the whole event, and a team is its home table. The `boards.ns`/`ew` values and the leaderboard ids rely on them.
- Stationary pairs for a round come from `stationaryPairsForRound`, so a later change does not rewrite how an earlier round replays.
- `directionCounts` are per round, not per board, and `SIT_OUT` and `HALF_AVERAGE` rows must not count as played direction.
- Keep `swapPairs`, `swapTeams`, `reassignBye` and both evaluators in browser-safe, side-effect-free code. The director's device runs them.
- Do not import `scoring` or any other module. Take VP totals and ranks as plain data (`RankedStandings` is structural for this reason). Do not import the internal files from outside the module; add to `index.ts`.
- Only export what outside code uses; knip fails on unused exports. Several helpers (`pairUp`, `opponentKey`, `swissPairIds`, `swissRoundOne`, `chooseHalfMatchGroup`, `roundOddResolution`, `continueLongTriple`, `expandTeamTriple`, `chooseTeamTriple`, `swissPairIdFromSeat`, `MISMATCH_VP_THRESHOLD`) are deliberately internal.

Gotchas:

- `SwissHalfMatchSeating` (draw output: `anchorTable`) and `SwissHalfMatchMaterialization` (plan input: `seat.tableNumber`) are different shapes for the same group.
- Planned tables for sit-outs and half-match compensation use table numbers above the played tables so they do not collide on the primary key. Round 1's positional bye is the exception: it keeps its own table number.
- A teams triple makes a home table carry two round entries (for example x hosts y on A and z on C), so `tripleTables` merges rows by table number.
- A long triple's second slot must go through `resolveTeamsOddRound` (which gives `fixedTriple`), never a fresh `chooseTeamTriple`.
- `swissTeamsHistory` recovers a triple's kind from `vpPool` (20 means LONG). Changing a pool changes that classification.

Where to add things:

- A new draw rule: in the engine file (`pairs/swiss-pairing.ts` or `teams/swiss-teams-pairing.ts`), with tests in its `.test.ts`. If it needs new history, add it to the fold in `history.ts` and to the input the fold feeds (`draw-input.ts`).
- A new round-completion status: `PAIRS_ROUND_COMPLETION` or `TEAMS_ROUND_COMPLETION` in `draw-gate.ts`, with a case in `draw-gate.test.ts`.
- A new odd-field handling: the plan entry schema in `@/model/selected-movement`, `pairsDrawInput` or `resolveTeamsOddRound`, the engine, the plan builder, the history fold, and the §3.5 exclusions in `committed-round.ts`/`teams/history.ts` and the detectors.

What else to update when you change it:

- The adapters in `services/` and `db/games/queries/` if an input shape changes, and the wire types in [`lib/client/swiss.ts`](../../lib/client/swiss.ts) if a preview shape changes.
- [`docs/swiss-teams-triples-design.md`](../../../docs/swiss-teams-triples-design.md) for triple behaviour and the director docs if the draw rules change.
- The §3.5 formula lives in [`model/swiss-mismatch.ts`](../../model/swiss-mismatch.ts) and in `scoring`; detection changes here may need matching changes there.
- This README.
