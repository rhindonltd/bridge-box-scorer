# rulings

`rulings` holds every rewrite of results that happens before scoring. It decides which pair a board row is credited to (the §2.4.7 handover ids and the "played the wrong way round" seat swap), how a board missed through absence is treated, and who is left out of the ranking or credited for unplayed boards. It also holds the rules for who occupies a seat after a §2.4.7 handover: the handover decision, the board split, and the picks of the ranked, device and merged-line occupants.

The module scores nothing. It never computes a matchpoint, IMP or percentage. It returns rewritten rows plus two facts for the scorers (`excludedFromRanking`, `withdrawals`), and `@/modules/scoring` does the arithmetic. It performs no I/O: the database reads and writes stay in `src/db/game` and `src/services`.

Like every pure module it imports only the kernel (`@/model`) and itself, is imported from outside only through `@/modules/rulings`, and holds no module-level state. See [`../README.md`](../README.md) for those shared rules.

## Entry points

Everything is exported from [`index.ts`](./index.ts). It is pure and browser-safe.

| Export                                            | Purpose                                                                     |
| ------------------------------------------------- | --------------------------------------------------------------------------- |
| `applyRulings`, `appliesPairsAbsences`            | Rewrite a whole event's rows and derive the ranking exclusions and credits. |
| `ruledBoardInstances`                             | Build the traveller view of one board's rows.                               |
| `applySeatSwaps`, `isAbsentRow`, `isResolvedRow`  | Row-level helpers shared with queries.                                      |
| Occupant picks (`rankedOf`, `arrivalAnchorOf`, …) | Choose which occupancy of a seat plays each role.                           |
| Handover rules (`chooseHandover`, …)              | Decide a handover and split the seat's boards.                              |

## How it fits

The leaderboard follows a read → rule → score pipeline. Services read rows and the director's decisions from the database, `rulings` rewrites them, and `scoring` consumes the result.

```mermaid
flowchart LR
  DB[(games DB)] -->|rows, matches, occupancies,<br/>absences, expected-late seats| SVC[leaderboard-service]
  SVC -->|RulingsInput| R[applyRulings]
  R -->|RuledEvent| S[scoreEvent<br/>modules/scoring]
  S --> V[results-views]
  DB --> BS[traveller-service]
  BS -->|rows, absences| T[ruledBoardInstances]
  T -->|RuledInstance[]| TV[traveller view]
  H[handover-seat action] -->|occupancies, players, board results| HR[chooseHandover<br/>newPairBoards<br/>returningPairBoards]
  HR -->|decision| H
```

Callers outside the module:

- [`src/services/results/leaderboard-service.ts`](../../services/results/leaderboard-service.ts) calls `applyRulings` and `appliesPairsAbsences`. The `RuledEvent` it gets back goes to `scoreEvent`.
- [`src/services/results/traveller-service.ts`](../../services/results/traveller-service.ts) calls `ruledBoardInstances` for the traveller.
- [`src/db/game/actions/handover-seat.ts`](../../db/game/actions/handover-seat.ts) calls `chooseHandover`, `teamHandoverRejection`, `newPairBoards` and `returningPairBoards`, then writes the result.
- Queries under [`src/db/game/queries/`](../../db/game/queries) use the occupant picks and `applySeatSwaps` (`find-pairs`, `seat-occupancy`, `find-substitution-seats`, `find-participant-secret`, `assignment-players`, `get-outstanding-boards`), `isAbsentRow` (`find-absent-pairs`), `isResolvedRow` (`get-results-summary`, `get-outstanding-boards`) and `MAX_PAIRS_PER_TEAM` (`find-teams-roster`). Actions `reinstate-pair`, `record-withdrawal` and `rotate-participant-secret` use `arrivalAnchorOf`.

The kernel types the module reads and produces are in `src/model`: [`absence.ts`](../../model/absence.ts) (`Absence`, `Absences`), [`standings.ts`](../../model/standings.ts) (`OccupancyRecord`, `ParticipantStandingRow`, `WithdrawalRecord`), [`ruled-event.ts`](../../model/ruled-event.ts) (`RuledEvent`, `RuledInstance`), [`result-row.ts`](../../model/result-row.ts) and [`participants.ts`](../../model/participants.ts) (`scoredIdFor`, `baseSeatOf`). Background on the rules is in [`docs/design/seat-occupancy-handover.md`](../../../docs/design/seat-occupancy-handover.md) and [`docs/design/withdrawals-late-arrivals.md`](../../../docs/design/withdrawals-late-arrivals.md).

## API

### Whole-event rulings

`applyRulings<R extends ResultRow, M extends MatchRow>(input: RulingsInput<R, M>): RuledEvent<R, M>`

Applies every pre-scoring rewrite in a fixed order (see [Rules](#rules)). Inputs, from `RulingsInput` in [`apply-rulings.ts`](./apply-rulings.ts):

- `classification`: an `EventClassification` from the kernel's `classifyEvent`. It selects the format-specific rewrites.
- `rows`, `matches`: the event's board rows and (for teams and Swiss) match rows. The generic parameters let a caller's own row type pass through unchanged.
- `decisions`: the director's decisions. `occupancies` (every `OccupancyRecord`), `absences` (an `Absences` map, read only for pairs absence events), `expectedLateSeats` (seats marked expected late) and `seatedSeats` (seats that already have a pair, so a late mark on them is ignored).
- `asOfRoundExclusive` (optional): the §3.5 Swiss replay cut-off.

Output, a `RuledEvent`: `rows`, `matches`, `excludedFromRanking` (a `Set<string>` of scored-field ids) and `withdrawals` (`WithdrawalRecord[]`). The input arrays are never mutated; rows are copied.

```ts
import { applyRulings } from "@/modules/rulings";

const ruled = applyRulings({
  classification,
  rows,
  matches,
  decisions: { occupancies, absences, expectedLateSeats, seatedSeats },
});
const result = scoreEvent(event, ruled, participants);
```

`appliesPairsAbsences(classification): boolean` is true for a pairs event that is not ranked on Swiss VP. The service uses it to skip reading absences that `applyRulings` would ignore.

`ruledBoardInstances(rows: readonly TravellerRow[], absences: Absences): RuledInstance[]` builds the traveller lines for one board. It drops `SIT_OUT` and `HALF_AVERAGE` rows, applies seat swaps, and resolves absences. It deliberately does not apply the handover scored-id rewrite, because the traveller shows bare seat ids and the caller resolves names per board. `TravellerRow` is the `Pick` of `ResultRow` columns the view reads.

### Row-level rewrites

- `applySeatSwaps<T extends SeatSwappable>(rows): T[]`: exchanges `ns` and `ew` on rows with `seatsSwapped` set. Returns new objects; unflagged rows are returned as they are.
- `isAbsentRow(row, absences): boolean`: whether a row counts as resolved because a pair on it is absent, whatever the treatment. Used by queries that decide whether a board is still waiting for a result.
- `isResolvedRow(row, absences): boolean`: whether a board row no longer needs a result: its status finalises it (the kernel's `isFinalisedBoardStatus`), its match has a ruling, or `isAbsentRow` holds. The results summary and the outstanding-boards list both use it, over the rows the kernel's `isPlayedAtTable` keeps, so the two always agree.

The module also has file-internal helpers that `applyRulings` uses and `index.ts` does not export: `applySeatSwap`, `resolveAbsentRow`, `applyAbsences`, `pairsStandingsForRanking`, `participantStandings`, `resolveStandings`, `withdrawnWithNoScoredBoard` and `buildOccupantScoredIdResolver`.

### Occupant picks

All are in [`occupants.ts`](./occupants.ts). They take the occupancies of one seat (or of the whole game) and choose which one plays which role. Four roles exist and they can differ on one seat:

- **Arrival anchor**: the occupancy that holds the live device and plays the seat forward. It drives authentication.
- **Main line**: the director's chosen "main pair" of a one-line seat. It supplies the names, EBU numbers and USEBIO `<PAIR>`.
- **Ranked**: the occupancy that is placed on the leaderboard.
- **Secondary**: the other occupancy of a handover seat.

Functions:

- `arrivalAnchorOf(forSeat)`: the occupancy flagged `isArrivalAnchor === 1`; else the whole-seat one (`boards == null`); else the lowest `id`.
- `mergedLineOf(forSeat)`: the occupancy flagged `isMainLine === 1`; else `arrivalAnchorOf`.
- `rankedOf(forSeat)`: the one occupancy whose `standing` is not `WITHOUT_STANDING`. If none or both qualify, `mergedLineOf` over the qualifying pool (all occupancies if none qualify).
- `primaryOccupancyIds(occupancies)`: the ids of `rankedOf` for every seat, grouped by `initialSeat`. Keeps "the seated pairs" at one per seat.
- `oneLineSecondaryByAnchorId(occupancies)`: for each one-line handover seat, a map from the main occupancy's id to the other occupancy. The leaderboard uses it to show the "(Sub)" name on the merged line.
- `splitSeatSecondaryOccupants(occupancies)`: for each split seat, the non-anchor occupancies with their scored ids, as `{ occupancy, scoredId }[]`.
- `occupancyCoversBoard(occupancy, boardNumber)`: true when `boards` is `null` or includes the number.

```ts
const anchor = arrivalAnchorOf(forSeat); // device identity
const ranked = rankedOf(forSeat); // leaderboard identity
```

Key types, one line each:

- `OccupantCandidate` (not exported from the index): `id`, `boards`, a required `isArrivalAnchor`, optional `split`. Required so that a query that forgets the column fails to compile.
- `RankedCandidate` (not exported from the index): adds required `standing` and `isMainLine`.
- `OccupancyRecord` (kernel): the full occupancy row the resolvers read.

### Handover rules

All are in [`handover.ts`](./handover.ts).

- `chooseHandover(existing, playerById, arriving)`: decides who the arriving pair takes the seat from. Returns `{ ok: false, error }`, `{ ok: true, kind: "newPair", standIn }` or `{ ok: true, kind: "returningPair", leaving, returning }`.
- `teamHandoverRejection(seatPairs, partnerSeatPairs)`: the teams roster limit. Returns a rejection, or `null` when the new pair may join.
- `newPairBoards(boards)`: the board split for a new pair.
- `returningPairBoards(leavingBoards, returningBoards, boards)`: the board split for a returning pair.
- `MAX_PAIRS_PER_TEAM`: the roster limit constant (3).

```ts
const choice = chooseHandover(existing, playerById, arriving);
if (!choice.ok) return { ok: false, error: choice.error };
if (choice.kind === "newPair") {
  const split = newPairBoards(await splitSeatBoardsByResult(seat));
  // split.standInBoards stay with choice.standIn; split.arrivingBoards go to the new pair
}
```

Types: `HandoverRejection` (`{ ok: false, error }`), `HandoverChoice<T>` (the union above), `HandoverOccupant` (an `OccupantCandidate` plus `player1` and `player2` ids), `SeatBoards` (`{ played, unplayed }`). None of these are exported from the index; callers use them through inference.

## Rules

### Order of rewrites in `applyRulings`

The order is fixed. Later steps read the output of earlier ones.

1. **Handover scored ids.** Each row's `ns` and `ew` are rewritten to its occupant's scored-field id by `buildOccupantScoredIdResolver`. For an ordinary seat this is the identity.
2. **Seat swap.** `applySeatSwaps`, for pairs formats only. The teams scorers apply the flag to the room's score instead, so teams rows keep their table-encoded ids.
3. **Pairs absences.** `applyAbsences`, only when `appliesPairsAbsences` is true. Otherwise the absences map is treated as empty.
4. **Standings.** `participantStandings` reads the occupancies, then `resolveStandings` derives `excludedFromRanking` and `withdrawals` from them, measured against the ruled rows from step 3. For a pairs absence event the standings first pass through `pairsStandingsForRanking`.
5. **Withdrawn pair with no scored board** (pairs absence events only). `withdrawnWithNoScoredBoard` ids are added to `excludedFromRanking`.
6. **Empty expected-late seat, pairs.** Every `EMPTY` absence's id is excluded from the ranking, so its AVE− side does not surface as a ranked line.
7. **Empty expected-late seat, teams and Swiss VP.** For each seat in `expectedLateSeats` not in `seatedSeats`, a synthetic `WithdrawalRecord` is pushed (`treatment: "REMOVE"`, `finePercent: 0`, `alwaysIndemnifyOpponent: true`) and the seat is excluded. The opponents get AVE+ on every unplayed board while the pair is still expected (§2.4.7 half-table at the start). The seat is a real seat id, unlike a sit-out phantom, so without the exclusion its zero-credit line would rank at 0%.
8. **Swiss replay** (`asOfRoundExclusive` set). Rows and matches from that round onward are dropped, and `excludedFromRanking` and `withdrawals` are returned empty. The draw at the time ranked every seated contestant on real results, so neither applies (§3.5). Withdrawn teams' unplayed matches are voided later by scoring, from the returned withdrawals.

Which steps run per format:

| Format                                                        | Steps                           |
| ------------------------------------------------------------- | ------------------------------- |
| Pairs, not Swiss VP (`swissVpMode === null`)                  | 1, 2, 3, 4, 5, 6, then 8 if set |
| Pairs on Swiss VP                                             | 1, 2, 4, 7, then 8 if set       |
| Teams (`TEAMS_VP`, `TEAMS_IMP_AGG`, `TEAMS_BAM`, `TEAMS_PAB`) | 1, 4, 7, then 8 if set          |

### Handover id scheme

A scored-field id (`scoredIdFor` in the kernel) is the board id, optionally followed by `#<occupancyId>`. `baseSeatOf` strips the suffix. A board id is the occupancy's `anchorId`, or its `seat` when `anchorId` is null. Occupancies are grouped by that id.

- **One occupancy on a seat, or no occupancy** (an ordinary game, a phantom, a sit-out or an empty expected-late seat): the bare board id. The scoring pipeline is untouched unless a seat has a handover.
- **Two occupancies, one line** (`split` is 0 on both; the default after a handover): every board keeps the bare id. Both occupants' boards fold onto the one line. The leaderboard shows both names and USEBIO emits one `<PAIR>`.
- **Two occupancies, split** (`split === 1` on either): the arrival anchor keeps the bare id. The board's covering occupant, if not the anchor, gets `<boardId>#<occId>`, a separate scored line over only its own boards. A board that no occupancy covers falls back to the bare id, which the disjoint-cover invariant should make impossible.

Whether a split line is placed is decided by `standing`, not by identity. `scoredIdByOccupancyId` gives each occupancy its scored id so `participantStandings` can key an occupancy's standing to the id its rows carry. On a one-line seat every occupancy maps to the bare id, and `inheritStandInOccupancyIds` drops the non-main occupancy from the standings read, so its `WITHOUT_STANDING` cannot exclude the one line.

### Seat swap

`seatsSwapped` records that the pairs sat the wrong way round for a board. The result belongs to the hands and is left as entered. Only the pairs credited change: `ns` and `ew` are exchanged, so the pair recorded as NS receives the EW side. The swap runs after the handover rewrite, so ids may already carry a `#<occId>` suffix. Teams rows are not swapped here.

### Absences (pairs, design §11)

An `Absence` is keyed by board id and has a `kind`, a `round` and a `treatment` (`AVERAGE` or `REMOVED`). The lookup uses `baseSeatOf`, so a `#<occId>` line is matched to its seat's absence.

| Kind        | Pair is absent for a board when | Meaning                                        |
| ----------- | ------------------------------- | ---------------------------------------------- |
| `WITHDRAWN` | `roundNumber >= round`          | Withdrew from `round` onward.                  |
| `LATE`      | `roundNumber < round`           | Arrived at `round`; missed the earlier boards. |
| `EMPTY`     | always                          | Expected-late seat nobody has filled yet.      |

`resolveAbsentRow` decides one row:

- A row with a `directorOverrideResult` or `confirmedResult` is never absent. A real result always stands.
- Neither pair absent: not an absent row.
- One pair absent with `AVERAGE`: an artificial outcome. The absent side gets AVE− (40%) and its opponent AVE+ (60%), as `A40/60` when NS is absent and `A60/40` when EW is. `applyAbsences` sets this as the row's `directorOverrideResult`, so it is scored like a director's AVE± ruling, including Neuberg equalisation and the §4.1.1.1 "better than average" uplift. The percentages come from `AVE_MINUS_PERCENT` and `AVE_PLUS_PERCENT` in the kernel.
- One pair absent with `REMOVED`: the row is removed from the movement, so the opponent is ranked over fewer boards.
- Both pairs absent: `A40/40` if both chose `AVERAGE`, otherwise removed.

In `applyRulings`, `applyAbsences` drops removed rows and rewrites the AVERAGE rows. In `ruledBoardInstances`, removed rows are skipped and an AVERAGE row shows the artificial result as `currentResult` (after a director override or confirmed result). Full absences apply only to rows with status `ABSENT`; for all other rows only `EMPTY` absences apply, so the traveller agrees with the leaderboard for a row against a still-empty seat without touching teams or Swiss travellers.

### Standings

`resolveStandings(rows, boardRows)` turns each participant's `standing`, `treatment` and `finePercent` into the two scoring facts. Ids are scored-field ids.

- `WITHOUT_STANDING` (§2.4.9): always excluded from the ranking, whatever the treatment. Its results still count for its opponents.
- `WITHDRAWN` and short `LATE` participants have their unplayed boards scored per §2.4.6. A `LATE` participant that was present for at least half the boards retains standing and is treated as ACTIVE (§2.4.7). "Half" is `ceil(distinct board numbers / 2)`, and "present" counts boards that carry a director override or confirmed result for that id.
- A missing treatment defaults to `SUBSTITUTION`. `SUBSTITUTION` and `INHERIT` produce neither an exclusion nor a withdrawal, because those boards already carry real results on the pair's own id.
- `PENALISED` yields a withdrawal with `finePercent` (0 if unset).
- Any other treatment (`REMOVE`, and also `AVERAGE` or `REMOVED`) is treated as `REMOVE`: a withdrawal with `finePercent: 0` and the seat excluded.

For pairs absence events, `pairsStandingsForRanking` first rewrites every `WITHDRAWN` and `LATE` row to `ACTIVE` with no treatment. Only the §2.4.9 `WITHOUT_STANDING` exclusion survives. An absent pair stays in the ranking because its missed boards are already scored or removed by `applyAbsences`. `withdrawnWithNoScoredBoard` then excludes the pair that withdrew before playing and had every missed board removed. A pair with AVE− boards has scored rows and stays ranked.

### Handover decisions (§2.3.3 / §2.4.7)

`chooseHandover` takes the seat's current occupancies. Players are matched by EBU number when both records have one, otherwise by case-insensitive, whitespace-normalised first and last name. A pair matches in either seat order, and a recorded pair missing a player never matches. It rejects, in this order:

1. The seat has no occupant ("No pair is seated there to hand over from.").
2. The arriving pair is the arrival anchor ("That pair is already playing this seat.").
3. After checking for a returning pair (below), the seat already has a substitute and the arriving pair is a third pair. The message names the earlier pair, who is the only one who can take the seat back.

If the arriving pair matches an earlier, non-anchor occupancy, the result is `returningPair`. Its existing occupancy takes the unplayed boards back, so a return is one substitute, not two. Otherwise a seat with one occupancy yields `newPair` with that occupancy as `standIn`.

`teamHandoverRejection` is for teams. A team is the pairs at a seat and its partner seat (same table, opposite direction). It rejects when `seatPairs + partnerSeatPairs >= MAX_PAIRS_PER_TEAM`. The limit is **3**: two original pairs plus one substitute, six players. A returning pair reuses its occupancy and never counts against the limit.

### Board split

The split point comes from the results already entered. The director does not choose it. `SeatBoards` holds the seat's `played` and `unplayed` board numbers.

- `newPairBoards`: the stand-in keeps every played board and the arriving pair takes every unplayed board. The sets are disjoint and cover the seat, so no board in progress is split. Rejected with "Every board here already has a result — nothing to hand over." when `unplayed` is empty.
- `returningPairBoards`: the leaving pair keeps only the boards it has played (`leavingBoards`, or all played boards when `null`, intersected with `played`), sorted. The returning pair's boards become its old set plus every unplayed board, deduplicated and sorted, so they can be non-contiguous (for example 1–2 and 5–6). If the leaving pair played nothing, the result is `{ ok: true, collapse: true }`: the seat goes back to the returning pair alone. The same rejection applies when nothing is unplayed.

### Occupant pick rules

- Device identity follows the arrival anchor, set by the handover engine through `isArrivalAnchor`.
- Scoring and export identity follows the main line (`isMainLine`, one occupancy per seat, director-chosen) with the arrival anchor as default. Changing the main pair must never change the device identity.
- Ranked identity follows `standing`: at most one occupancy on a seat is `WITHOUT_STANDING`, and the other is ranked. If neither or both are, the main line decides.
- The ranked and device identities coincide in the common stand-in then real-pair case. They diverge when the director marks the arriving pair without standing: the earlier occupant is ranked while the arriving pair still holds the device.
- `oneLineSecondaryByAnchorId` assumes a single handover per seat, so exactly one other occupant.

## Internals

All files are in `src/modules/rulings/`.

- [`index.ts`](./index.ts): the public entry; re-exports only.
- [`apply-rulings.ts`](./apply-rulings.ts): `applyRulings`, `appliesPairsAbsences`, `RulingsInput` and the per-format step order.
- [`apply-absences.ts`](./apply-absences.ts): `applyAbsences` (rewrite or drop missed rows) and `pairsStandingsForRanking`.
- [`absence.ts`](./absence.ts): `resolveAbsentRow`, `isAbsentRow` and the per-kind absence lookup.
- [`resolution.ts`](./resolution.ts): `isResolvedRow` and `ResolutionRow`.
- [`seat-swap.ts`](./seat-swap.ts): `applySeatSwap` and `applySeatSwaps`.
- [`board-instances.ts`](./board-instances.ts): `ruledBoardInstances` and the traveller row shape.
- [`standings.ts`](./standings.ts): `participantStandings`, `resolveStandings` and `withdrawnWithNoScoredBoard`.
- [`occupants.ts`](./occupants.ts): the occupant picks, the scored-id resolver and the one-line and split seat helpers.
- [`handover.ts`](./handover.ts): the handover decision, the team limit, the board splits and the pair-matching helpers.

## Tests

Tests sit beside the code as `*.test.ts` and run in the `unit-node` project with plain object fixtures and small local builders such as `occ(...)`; there is no database. The handover rules also run end to end in the `src/db/game/actions` tests.

- [`apply-rulings.test.ts`](./apply-rulings.test.ts): the traveller and the leaderboard agree on absent rows.
- [`absence.test.ts`](./absence.test.ts): `resolveAbsentRow` and `isAbsentRow` across kinds and treatments.
- [`resolution.test.ts`](./resolution.test.ts): `isResolvedRow` for every board status, a ruling and an absence.
- [`seat-swap.test.ts`](./seat-swap.test.ts): swap semantics and non-mutation.
- [`standings.test.ts`](./standings.test.ts): the §2.4.7 half-boards gate, treatment defaults, `withdrawnWithNoScoredBoard`.
- [`handover.test.ts`](./handover.test.ts): `isSamePair`, `chooseHandover`, the team limit and both board splits.
- [`occupants.test.ts`](./occupants.test.ts): the anchor fallback and the scored-id resolver edge cases.

```bash
npx vitest --project unit-node run src/modules/rulings
```

The repository coverage gate (`npm run coverage`) requires 100% statements, branches, functions and lines. Genuinely unreachable code carries a `/* v8 ignore … -- <reason> */` comment, as in `oneLineSecondaryByAnchorId`.

## Changing this module

Invariants:

- Keep it pure. No React, Next, Socket.IO, Drizzle or `fs`, no module-level state, and only `@/model` imports. ESLint enforces the import boundary.
- The order in `applyRulings` matters. Standings are measured against rows after the swap and absence rewrites, because the §2.4.7 half-boards test counts boards actually played.
- Key every standings fact on the scored-field id that the rows carry, not on the bare seat, or a stand-in's exclusion will remove the real pair.
- Absences are found with `baseSeatOf`, so a `#<occId>` line inherits its seat's absence.
- Keep the device identity (`arrivalAnchorOf`), the main line (`mergedLineOf`) and the ranked occupant (`rankedOf`) separate. Do not make one derive from another except as the documented fallbacks.
- Keep `isArrivalAnchor`, `standing` and `isMainLine` required on the candidate types. Queries must spread `anchorPickColumns` or `rankedPickColumns` from `seat-occupancy` so a missing column is a compile error, not a silent wrong pick.
- The leaderboard, the USEBIO pairs export, the traveller and the play flow must agree on absent rows, so they all go through `resolveAbsentRow`.
- Rulings return data. Anything that needs the database or a broadcast belongs to the caller.

Adding a new ruling:

1. Decide where it sits in the order and whether it applies to pairs, teams, Swiss VP, or all. Add a step to `applyRulings` guarded by `classification` where needed.
2. Put the logic in its own file as a pure function over kernel types. Add any new input to `DirectorDecisions` and a reader in `leaderboard-service.ts`. Add any new record type to `src/model`, not here.
3. If the traveller must show it, handle it in `ruledBoardInstances` too, and extend the agreement test in `apply-rulings.test.ts`.
4. Export from `index.ts` only what a caller outside the module uses. CI runs knip, which fails on unused exports.
5. Add tests to keep coverage at 100%.

Also update when the shape changes:

- The kernel types (`OccupancyRecord`, `Absence`, `WithdrawalRecord`, `RuledEvent`) and `src/modules/scoring` if it reads a new field.
- The reads in `src/services/results/leaderboard-service.ts` and `src/services/results/traveller-service.ts`.
- The handover action `src/db/game/actions/handover-seat.ts` and the `seat-occupancy` queries if a rule or column changes.
- The design documents linked above if the described behaviour changes.
