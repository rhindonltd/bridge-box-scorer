# movement-catalog

movement-catalog holds every movement whose schedule is fixed before play: the Mitchell family for pairs, the American Whist, Circulation, Thurner, Stagger and head-to-head movements for teams, and the stored library of pair and teams movements in `movements.db`. It generates or reads a movement, lays it out for display, recommends movements for a table count, and turns a chosen movement into the `MovementPlan` that the core writes into a game.

It does not draw Swiss rounds (the [swiss](../swiss) module does), place players in seats (the [seating](../seating) module checks the seating), or write anything into a game's database. It never decides which seat sits out: it receives that decision from the start check and applies it.

The module-wide rules (a module imports only `@/model` and itself, no React, Next.js, Socket.IO or Drizzle in pure code, no module-level state) are in [`../README.md`](../README.md). This file covers what is specific to movement-catalog.

## Entry points

The module has two entries. Code outside the module imports only these two paths.

| Entry                               | File                     | Safe in the browser | What it exposes                                                                                                                                           |
| ----------------------------------- | ------------------------ | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@/modules/movement-catalog`        | [`index.ts`](index.ts)   | Yes                 | Generators, recommendations, preview and display shapes, `planMovement`, and the types they use. No I/O, no framework.                                    |
| `@/modules/movement-catalog/server` | [`server.ts`](server.ts) | No                  | The stored catalogue: listing and reading movements from `movements.db`, `describeMovement`, `movementProblem`, `refreshCatalog`, `runCatalogMigrations`. |

`server.ts` starts with `import "server-only"`, so Next.js refuses to bundle it into client code. Scripts that run it under `tsx` or plain `node` preload `scripts/allow-server-only.cjs` (see [Storage](#storage)).

Import rules, enforced by the two `moduleBlock("movement-catalog", …)` blocks in `eslint.config.mjs`:

- **Pure side** (everything except `server.ts` and `storage/`): may import `@/model` and other files in this module. It may not import `./server`, `./storage/*`, or their `@/modules/movement-catalog/…` equivalents, and may not import frameworks or I/O.
- **Server side** (`server.ts` and `storage/**`): may also do I/O (`fs`, `better-sqlite3`, Drizzle) and may import `@/db/*` helpers, except `@/db/open-database`, which is re-allowed explicitly. `storage/db/index.ts` is the one file that opens the database, through `openDatabase`.
- Inside the module, use `./` or `@/modules/movement-catalog/…` paths, never `../`.
- Tests may import internal files directly. Non-test code outside the module may not.

## How it fits

### Who calls it

| Caller                                                                                                                                                              | Uses                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `src/app/api/movements/pairs/[tables]/route.ts`                                                                                                                     | `listPairMovements`                                                                             |
| `src/app/api/movements/teams/[tables]/route.ts`                                                                                                                     | `listTeamMovements`                                                                             |
| `src/app/api/movements/detail/[movementId]/route.ts`                                                                                                                | `getMovementDetail`                                                                             |
| `src/app/api/movements/teams/detail/[movementId]/route.ts`                                                                                                          | `getTeamMovementDetail`                                                                         |
| `src/app/api/games/[gameId]/sections/[section]/movement/route.ts`                                                                                                   | `movementProblem`, to refuse an impossible selection when it is chosen                          |
| `src/services/setup/start-game-service.ts`                                                                                                                          | `describeMovement` (server entry), then `planMovement` (pure entry)                             |
| `src/services/play/schedule-service.ts`                                                                                                                             | `declaredScoreBreakRounds`                                                                      |
| `app/game/[gameId]/create/movements/SectionMovementPicker.tsx`, `movement-recommendations.ts`, `RecommendedMovementCard.tsx`                                        | `recommendMovements`, `RecommendedMovement`, `CatalogMovementSummary`                           |
| `app/game/[gameId]/create/movements/TeamsMovementPicker.tsx`                                                                                                        | `teamsMovementOptions`, `teamsOptionSelection`, `TeamsMovementOption`, `TeamsMovementRef`       |
| `app/game/[gameId]/create/movements/MovementPreviewDialog.tsx`                                                                                                      | `generateMitchell`, `generatedToMovementByTable`, the teams `*Preview` functions                |
| `components/movement/*`, `components/timer/use-movement-round-info.ts`, `app/game/[gameId]/create/use-movement-resolution.ts`, `app/game/[gameId]/manage/movement/` | `buildRounds`, `fixedMovementSetup`, `MovementByTable`, `MovementByRound`, `MovementResolution` |
| `app/game/[gameId]/create/use-selected-movement-name.ts`                                                                                                            | `MitchellMovementSpec`                                                                          |
| `src/scripts/migrate.ts`, `sync-movements.ts`, `e2e/e2e-prepare.ts`, `e2e/seed-game.ts`                                                                             | `runCatalogMigrations`, `refreshCatalog`, `listPairMovements`, `listTeamMovements`              |

### What goes in and out

The director's choice is stored on the section as a `SelectedMovement` (`src/model/selected-movement/`), a union keyed by `source`: `SPEC`, `TEAMS_SPEC`, `MITCHELL`, `AMERICAN_WHIST_TEAMS`, `CIRCULATION_TEAMS`, `THURNER_TEAMS`, `STAGGER_TEAMS`, `HEAD_TO_HEAD_TEAMS`, plus `SWISS` and `SWISS_TEAMS`. The module handles every source except the two Swiss ones (the type `FixedSelectedMovement`). A selection stores only a spec, not a schedule. The schedule is regenerated, or read from `movements.db`, each time it is needed.

The result is a `MovementPlan` (`src/model/movement-plan.ts`): an array of `PlannedTable`, each with `PlannedRound` rows holding `ns`, `ew`, `boardStart`, `boardEnd`, and optional `firstBoard`, `sharesWith`, `sitOut`, `boardCopy` and `match`. `services/setup/materialize-movement.ts` turns that into database rows.

### Describe, then plan

The start of a game is split in two so that the seating can be checked against the movement before a sit-out is chosen.

```mermaid
sequenceDiagram
    participant S as start-game-service
    participant C as describeMovement (server)
    participant K as seating module
    participant P as planMovement (pure)
    S->>C: selected movement
    C-->>S: MovementDescription (layout with every seat filled, missingPair)
    S->>K: expectedSeatsFromLayout(layout, missingPair), validateStart(...)
    K-->>S: validation (canStart, sitOutSeat)
    S->>P: description, { sitOutSeat }
    P-->>S: MovementPlan (sit-out applied, teams matches tagged)
```

1. `describeMovement(selected)` returns a `MovementDescription`: the `selected` movement, a `layout` with concrete board numbers and every seat filled, and `missingPair`, the stored movement's built-in phantom pair number or `null`. Generated movements (`MITCHELL` and the teams generators) need no database. `SPEC` and `TEAMS_SPEC` read their rows from `movements.db`.
2. The core derives the expected seats from round 1 of `layout`, excluding `missingPair`, and validates who is seated. If one pair is missing, the validation picks one empty seat as `sitOutSeat`.
3. `planMovement(description, { sitOutSeat })` applies that sit-out (pairs movements) or tags matches (teams movements) and returns the plan to write.

`movementProblem(selected)` runs earlier, when the director picks a movement. It builds a generated movement from its spec and returns the generator's error message if it throws, so a spec that cannot be played is refused with a reason before the game starts.

## API

### Mitchell family generators (pure)

All generators return `Tables` (`src/model/movement.ts`): `{ tables: Table[] }`, where each `Table` has `table` and `rounds`, and each round has `round`, `boards` (an array of board numbers), optional `boardCopy` and `sharesWith`, and `participants: { nsId, ewId }`.

| Function                                           | File                                                                                                                 | Spec flag          |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------ |
| `generateMitchell(spec)` (exported from the entry) | [`pairs/mitchell/mitchell.ts`](pairs/mitchell/mitchell.ts)                                                           | dispatcher         |
| `generateStandardMitchell`                         | [`pairs/standard-mitchell/standard-mitchell.ts`](pairs/standard-mitchell/standard-mitchell.ts)                       | none               |
| `generateSkipMitchell`                             | [`pairs/skip-mitchell/skip-mitchell.ts`](pairs/skip-mitchell/skip-mitchell.ts)                                       | `skip`             |
| `generateShareAndRelayMitchell`                    | [`pairs/share-and-relay-mitchell/…`](pairs/share-and-relay-mitchell/share-and-relay-mitchell.ts)                     | `shareAndRelay`    |
| `generateBlackpool`                                | [`pairs/blackpool/blackpool.ts`](pairs/blackpool/blackpool.ts)                                                       | `blackpool`        |
| `generateHesitationMitchell`                       | [`pairs/hesitation-mitchell/hesitation-mitchell.ts`](pairs/hesitation-mitchell/hesitation-mitchell.ts)               | `hesitation`       |
| `generateDoubleHesitationMitchell`                 | [`pairs/hesitation-mitchell/double-hesitation-mitchell.ts`](pairs/hesitation-mitchell/double-hesitation-mitchell.ts) | `doubleHesitation` |
| `generateWebMitchell`                              | [`pairs/web-mitchell/web-mitchell.ts`](pairs/web-mitchell/web-mitchell.ts)                                           | `web`              |
| `generateAmericanWhistMitchell`                    | [`pairs/american-whist-mitchell/…`](pairs/american-whist-mitchell/american-whist-mitchell.ts)                        | `americanWhist`    |

Only `generateMitchell` and the type `MitchellMovementSpec` are exported from the entry. The variant generators are internal and are reached through the dispatcher.

`generateMitchell(spec: MitchellMovementSpec): Tables` checks the flags in the order of `VARIANT_GENERATORS` (`skip`, `shareAndRelay`, `blackpool`, `hesitation`, `doubleHesitation`, `web`, `americanWhist`). The first flag that is set picks the generator. With no flag it builds a Standard Mitchell. Each generator validates its spec and throws an `Error` with a readable message on a bad one.

```ts
import { generateMitchell } from "@/modules/movement-catalog";

const tables = generateMitchell({
  tables: 6,
  rounds: 5,
  boardsPerRound: 3,
  skip: true,
});
// tables.tables[0].rounds[0] → { round: 1, boards: [1, 2, 3],
//   participants: { nsId: "1NS", ewId: "1EW" } }
```

`MitchellMovementSpec` ([`pairs/mitchell/mitchell-utils.ts`](pairs/mitchell/mitchell-utils.ts)) has `tables`, `rounds`, `boardsPerRound`, optional `arrowSwitchRounds`, the variant flags above, `revengeRounds` (Blackpool) and `modified` (Double Hesitation).

Shared helpers in [`pairs/mitchell/mitchell-utils.ts`](pairs/mitchell/mitchell-utils.ts), used by the variants (internal): `wrapValue(value, modulus)` (wraps into `1..modulus`), `boardsForSet(set, perRound)`, `validateMitchellSpec`, `assertPositiveBoardsPerRound`, `getPairIds`, and `buildMitchell(spec, { tables, rounds }, assignments)`, the table-by-round loop that most variants share. A variant supplies `MitchellAssignments`: `ewTable(table, round)`, `boardSet(table, round)` and optionally `boardCopy(table, round)`. The two Hesitation generators instead use [`hesitation-utils.ts`](pairs/hesitation-mitchell/hesitation-utils.ts) (`circulateMovingPairs`, `buildPivotLayout`, `arrowSwitchSeat`, `layoutToTables`).

Sit-out helper (internal): `generateStandardMitchellWithSitOut(spec, sitOutSeat)` and `applyMitchellSitOut(tables, sitOutSeat)` in [`pairs/standard-mitchell/sit-out.ts`](pairs/standard-mitchell/sit-out.ts).

### Teams generators and options (pure)

Each generator takes a spec, returns `Tables` and throws on a bad spec. Participant ids always follow the teams convention: a team's home pair is `"${T}NS"`, its away pair `"${T}EW"`, and table `T` is team `T`'s home table.

| Function                                                                                  | Spec                        | Valid input                                               | Rounds      |
| ----------------------------------------------------------------------------------------- | --------------------------- | --------------------------------------------------------- | ----------- |
| `generateAmericanWhistTeams` ([file](teams/american-whist-teams/american-whist-teams.ts)) | `{ teams, boardsPerRound }` | odd `teams`, at least 3                                   | `teams − 1` |
| `generateCirculationTeams` ([file](teams/circulation-teams/circulation-teams.ts))         | `{ boardsPerRound }`        | `boardsPerRound` a positive multiple of 4; always 4 teams | 3           |
| `generateThurnerTeams` ([file](teams/thurner-teams/thurner-teams.ts))                     | `{ teams, boardsPerRound }` | even `teams`, at least 6, `teams − 1` not a multiple of 3 | `teams − 1` |
| `generateStaggerTeams` ([file](teams/stagger-teams/stagger-teams.ts))                     | `{ teams, boardsPerRound }` | even `teams`, at least 4                                  | `teams − 1` |
| `generateHeadToHeadTeams` ([file](teams/head-to-head-teams/head-to-head-teams.ts))        | `{ boardsPerRound }`        | `boardsPerRound` a positive even number; always 2 teams   | 2 (stanzas) |

The Circulation and head-to-head files also export their constants (`CIRCULATION_TEAMS`, `CIRCULATION_ROUNDS`, `HEAD_TO_HEAD_TEAMS`, `HEAD_TO_HEAD_ROUNDS`). The team-count rules (`isAmericanWhistTeamCount`, `isThurnerTeamCount`, `isStaggerTeamCount`) and the teams − 1 round count (`roundsToMeetEveryTeam`) live in the kernel, `@/model/selected-movement` (`fixed-teams-specs.ts`), where the setup schemas are built from them; the generators and the picker options import them from there. The entry exports only the spec types, so browser code reaches the generators through the preview functions below.

**Options and previews** ([`teams/teams-options.ts`](teams/teams-options.ts)), all exported from the entry:

- `teamsMovementOptions(teams, library): TeamsMovementOption[]` lists every movement a Teams game of `teams` teams can choose: American Whist (named "All Play All"), Circulation, Thurner, Stagger, head-to-head, then the `library` rows (from `listTeamMovements`). Each `TeamsMovementOption` has `name`, `rounds`, `boardsPerRound`, `boardsPerTeam`, `boardsInPlay` and a `ref: TeamsMovementRef`. The picker groups options by `boardsPerTeam`.
- `americanWhistPreview`, `circulationPreview`, `thurnerPreview`, `staggerPreview`, `headToHeadPreview` (each `(spec) => MovementByTable[]`) lay a generated movement out by table, showing teams by number.
- `circulationSetOut(spec)` and `headToHeadSetOut(spec)` show only the boards each table starts on (a quarter of the round's boards for Circulation, half of the stanza's for head-to-head), which is what goes on the table before the round.

The per-sport option functions (`americanWhistOptions`, `circulationOptions`, `thurnerOptions`, `staggerOptions`, `headToHeadOptions`) are exported from the file but not from the entry.

```ts
import { teamsMovementOptions } from "@/modules/movement-catalog";

const options = teamsMovementOptions(7, libraryRows);
// American Whist "All Play All" at 6 rounds, for boardsPerRound 2..6
// (a team plays 12 to 36 boards), followed by the library rows.
```

`declaredScoreBreakRounds(selected: SelectedMovement | null): number[]` ([`teams/score-breaks.ts`](teams/score-breaks.ts)) returns the rounds a score-up follows beyond the ones the matches give. It returns `[1]` for `HEAD_TO_HEAD_TEAMS` and `[]` otherwise.

`teams/teams-library.ts` holds checks on stored teams movements, used by the server entry and the loader: `normaliseTeamsTables`, `isSupportedTeamsMovement`, `isAmericanWhistTeamsLayout`, `isCirculationTeamsLayout`, `isThurnerTeamsLayout`. None are exported from the entry.

### Recommendations (pure)

`recommendMovements(tableCount: number, pairSpecs: CatalogMovementSummary[]): RecommendedMovement[]` ([`recommendations/spec-map-recommendations.ts`](recommendations/spec-map-recommendations.ts)).

- Input: a table count and the stored pair movements for that count (from `listPairMovements`). The caller passes them in because the picker computes recommendations in the browser.
- Output: cards sorted by `boardsPerPair` descending, then by name. Returns `[]` when the table count has no entry in the snapshot.
- Behaviour: the snapshot [`recommendations/recommendation-spec-map.json`](recommendations/recommendation-spec-map.json) is keyed `tables → boards → descriptors`. The function flattens every boards bucket for the table count and drops duplicates (same movement under several boards buckets). A `MITCHELL` descriptor is generated, and `boardsInPlay` is the highest board number the generator produces. A `SPEC` descriptor is matched against `pairSpecs` on `(name, rounds)`, and is dropped when no stored movement matches.
- A Skip Mitchell card shows `rounds − 1` as its rounds, because the descriptor's `rounds` is one more than a pair plays.

```ts
const specs = await listPairMovements(8); // server side, via the API
const cards = recommendMovements(8, specs);
// cards[0].specRef is { source: "generated", spec } or { source: "db", id, type }
```

Key types, exported from the entry:

- `RecommendedMovement`: one card (`family`, `name`, `rounds`, `boardsPerRound`, `boardsPerPair`, `boardsInPlay`, `copies`, `pros`, `cons`, `note?`, `source`, `specRef`).
- `RecommendedMovementSpecRef`: either `{ source: "generated", spec: MitchellMovementSpec }` or `{ source: "db", id, type }`.
- `CatalogMovementSummary` and `TeamsCatalogMovementSummary` ([`catalog-summary.ts`](catalog-summary.ts)): a stored movement's summary row, as the pickers list it.

Internal pieces ([`recommendations/`](recommendations)):

- `resolveRecommendationDescriptor(entry, catalog)` in `resolve-recommendation.ts` maps one entry from `scripts/recommendations.json` to descriptors. It returns `ResolveResult`: resolved with descriptors, excluded (Twin, Twin Skip, Beynon, Hybrid), or unresolved with a reason.
- `movementDescriptorSchema`, `MovementDescriptor`, `MitchellSubtype` and `descriptorToSelectedMovement(descriptor, resolveSpecId?)` in `movement-descriptor.ts`.
- `MovementFamily` and `movementTypeToFamily(numericType, name)` in `recommendation-types.ts`.

### Display and preview shapes (pure)

From [`display/`](display) and the entry:

- `MovementByTable` and `MovementByRound`: the display shapes the preview screens use. A round has `roundNumber`, `ns?`, `ew?`, `boardStart`, `boardEnd`, and optional `boardCopy`, `played`, `total`, `hasPreviousGap`.
- `generatedToMovementByTable(tables: Tables): MovementByTable[]` converts a generated movement. A round's `boardStart` and `boardEnd` are the first and last entries of its `boards` list, and `boardCopy` is carried through.
- `buildRounds(tables: MovementByTable[]): MovementByRound[]` pivots table-major data to round-major. It returns `[]` for no tables and takes the round count from the first table.
- `fixedMovementSetup(tables, { shareAndRelay, sectionTables }): MovementResolution` gives the room-setup facts. If `tables.length !== sectionTables` it returns empty `stationary` and `placement` maps, so the screen never shows facts for the wrong table count. `movementTables` still reports the movement's own count.
- `MovementResolution` has `stationary: Map<number, StationaryDirections>`, `placement: Map<number, TablePlacement>` and `movementTables`.
- `StationaryDirections` is `{ ns: boolean, ew: boolean }`. A direction is stationary when its pair label is identical in every round.
- `TablePlacement` has the round-1 `boardStart`, `boardEnd`, optional `boardCopy`, `sharesWith` (tables playing the same boards on the same copy) and `relayWith` (set only for Share and Relay).

`buildTablePlacement` and `withRelay` in [`display/table-placement.ts`](display/table-placement.ts) are exported from the file, not the entry. Sharing is detected from identical round-1 `(boardStart, boardEnd, boardCopy)`. A relay is added only when `shareAndRelay` is true, and it is never inferred from a gap in the board numbers.

### Planning (pure)

`planMovement(description: MovementDescription, { sitOutSeat }: { sitOutSeat: PairSeat | null }): MovementPlan` ([`plan/plan-movement.ts`](plan/plan-movement.ts)):

| Source                                                                                                                               | Result                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Any teams source (`AMERICAN_WHIST_TEAMS`, `CIRCULATION_TEAMS`, `THURNER_TEAMS`, `STAGGER_TEAMS`, `HEAD_TO_HEAD_TEAMS`, `TEAMS_SPEC`) | The layout with a `TEAMS` match tagged on each room by `teamsLayoutToMaterializable`. `sitOutSeat` is not read, because teams never sit out.                                                                                                                                                                   |
| Any other source, `sitOutSeat` is `null`                                                                                             | The `layout` unchanged.                                                                                                                                                                                                                                                                                        |
| `MITCHELL` with a sit-out                                                                                                            | Only a plain Standard Mitchell (none of `skip`, `shareAndRelay`, `hesitation`, `web`, `americanWhist`) is supported. It is regenerated, and the pair it seats at the empty seat in round 1 becomes the phantom. Any other variant throws `Sit-out handling is only supported for Standard Mitchell movements.` |
| `SPEC` with a sit-out, `missingPair` set                                                                                             | `alignSpecMissingPair`: rotates the phantom's direction so it lands on the empty seat, then flags its rounds.                                                                                                                                                                                                  |
| `SPEC` with a sit-out, no `missingPair`                                                                                              | `applySpecSitOutNoMissingPair`: the round-1 pair at the empty seat becomes the phantom.                                                                                                                                                                                                                        |

`MovementDescription` (`selected`, `layout`, `missingPair`) is exported as a type. The functions that build it are `describeGeneratedMovement`, `describeStoredMovement` and `describeStoredTeamsMovement` in [`plan/describe-movement.ts`](plan/describe-movement.ts). They are internal, and the server entry's `describeMovement` chooses between them.

`describeGeneratedMovement` converts `Tables` to a layout. A round's `boardStart` and `boardEnd` are the minimum and maximum board. When the first listed board is not the minimum, it is kept as `firstBoard` (Circulation, head-to-head). `sharesWith` is carried through (Thurner, Stagger). `boardCopy` defaults to `"A"`.

Other helpers in `plan/`, internal: `tablesToMaterializableMovement(tables)` (used only by tests), `teamsLayoutToMaterializable(layout, boardsPerRound)`, and in [`spec-sit-out.ts`](plan/spec-sit-out.ts) `flagPhantomRounds`, `applySpecSitOutNoMissingPair`, `alignSpecMissingPair`.

### Server entry: stored catalogue

All in [`server.ts`](server.ts). Every function reaches `movements.db`.

| Function                                            | Returns                                     | Notes                                                                                                                                                                                                                       |
| --------------------------------------------------- | ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `listPairMovements(tables)`                         | `CatalogMovementSummary[]`                  | Stored pair movements whose `tables` equals the count.                                                                                                                                                                      |
| `listTeamMovements(teams)`                          | `TeamsCatalogMovementSummary[]`             | Stored teams movements for the team count, in library order, keeping only those `isSupportedTeamsMovement` accepts and leaving out the library's American Whist, Circulation and Thurner layouts (the app generates those). |
| `getMovementDetail(id)`                             | `MovementDetail \| null`                    | A stored pair movement by table, with board ranges computed from the movement's own default `boardsPerRound`. `null` when the id is unknown.                                                                                |
| `getTeamMovementDetail(id)`                         | `MovementDetail \| null`                    | Same for a stored teams movement. `null` when the id is unknown or the movement is not supported.                                                                                                                           |
| `describeMovement(selected: FixedSelectedMovement)` | `Promise<MovementDescription>`              | `TEAMS_SPEC` and `SPEC` read the database. Every other fixed source is generated. A stored `SPEC` with an unknown id gives `missingPair: null` and an empty layout. A `TEAMS_SPEC` that is not supported throws.            |
| `movementProblem(selected: SelectedMovement)`       | `Promise<string \| null>`                   | `null` for Swiss sources. `"Unknown movement"` or `"Unknown teams movement"` for a stored id that does not exist. For a generated movement, `This movement can't be played: <generator message>`.                           |
| `refreshCatalog()`                                  | `Promise<{ pairs: number; teams: number }>` | Brings the catalogue in line with the text files, keeping each movement's id. Re-exported from `storage/db/actions/refresh-movements.ts`.                                                                                   |
| `runCatalogMigrations()`                            | `Promise<void>`                             | Applies the Drizzle migrations in `./drizzle/movements`. Re-exported from `storage/db/migrate.ts`.                                                                                                                          |

`MovementDetail` is `{ name: string; tables: MovementByTable[] }`. The type is exported from `server.ts`. `MovementDescription` and `FixedSelectedMovement` are defined in `plan/describe-movement.ts`.

```ts
import { describeMovement } from "@/modules/movement-catalog/server";
import { planMovement } from "@/modules/movement-catalog";

const description = await describeMovement(selected);
// ... seating check chooses sitOutSeat ...
const plan = planMovement(description, { sitOutSeat });
```

### Shared helpers

[`shared.ts`](shared.ts) is the parsing and board-numbering kernel of the module. It is not exported from the entry.

- `MovementType` enum: `MITCHELL` 0, `SWITCHED_MITCHELL` 1, `HOWELL` 2, `AMERICAN_WHIST` 3, `SCORE_BREAK` 4. `toMovementType` casts a file code to it without validating.
- `MovementHeader`, `MovementFileEntry`: a parsed header and a parsed movement.
- File parsing: `parseInts`, `groupLinesReducer`, `parseHeader`, `chunk`, `buildMovementBase`, `buildTables`.
- Board sets: `boardSetToBoardList` (same function as `boardsForSet`), `boardSetFor(firstBoard, boardsPerRound)` (its inverse), `boardRangeForSet(boardSet, boardsPerRound)` (inclusive range), `formatBoards(boards)` (`[1,2,3,5]` becomes `"1-3,5"`), `groupByRound(tables)`.

## Rules

### Vocabulary

A board set is a numbered group of boards played in one round. Set `s` at `boardsPerRound = b` is boards `(s − 1)·b + 1` to `s·b`. A stored movement keeps only the board-set index, so any `boardsPerRound` can be chosen when the game starts. A phantom is a pair number that has no real pair; the pair meeting it sits out that round.

Pair ids: a two-winner movement names pairs by seat, `"3NS"` and `"5EW"` (the NS pair at table 3, the EW pair that started at table 5). A one-winner movement (`arrowSwitchRounds > 0`, and the Hesitation family) numbers pairs: NS pairs `1..tables`, EW pairs `tables+1..2·tables`. Stored movements use plain numbers from the file.

### Mitchell and variants

Every table-based variant sets two functions for table `t` in round `r`: which table's EW pair sits there, and which board set is played. NS pairs stay put.

| Variant                 | Valid spec                                                                 | EW pair at table `t`, round `r`                                             | Board set                                                                                          |
| ----------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Standard                | odd `tables`; `2 ≤ rounds ≤ tables`                                        | from table `t − (r − 1)`, wrapping                                          | `t + r − 1`, wrapping over `tables` sets                                                           |
| Skip                    | even `tables`; `rounds < tables`                                           | `t − (r − 1)` up to round `tables/2`, then `t − r` (one table skipped once) | `t + r − 1`, wrapping                                                                              |
| Share and Relay         | even `tables`; `rounds = tables`                                           | as Standard                                                                 | tables `1..N/2`: `t + r − 1`; tables above: `t + r`; all wrapping over `N` sets                    |
| Blackpool               | `tables ≥ 2`; `rounds` in the spec is ignored; `revengeRounds` 0 to 2      | as Standard                                                                 | a ring of `tables + 2` slots (the tables plus two relays); the set at ring position `p` is `p + r` |
| Hesitation              | `tables ≥ 3`; plays `tables + 1` rounds                                    | see below                                                                   | `tables + 1` sets on a slot ring with relays                                                       |
| Double Hesitation       | `tables ≥ 5`; plays `tables + 2` rounds; `modified` only for even `tables` | see below                                                                   | `tables + 2` sets on a slot ring with two relays                                                   |
| Web                     | `validateMitchellSpec` only                                                | as Standard, plus a half-way skip when `rounds` is even (even tables)       | `rounds` distinct sets, played on several physical copies                                          |
| American Whist Mitchell | odd `tables`; `2 ≤ rounds ≤ tables`                                        | `t + 2(r − 1)`, wrapping (EW pairs move down two tables)                    | `t + r − 1`, wrapping (boards move down one)                                                       |

`validateMitchellSpec` (Standard, Skip, Share and Relay, Web, American Whist) requires integer `tables ≥ 1`, `rounds ≥ 2`, `rounds ≤ tables` and a positive integer `boardsPerRound`.

- **Sit-outs and phantoms.** With one pair missing, the start check names the empty seat. `generateStandardMitchellWithSitOut` treats the pair the movement seats there in round 1 as a phantom, and flags every round in which a table's NS or EW id equals it with `sitOut: true`. The id is read from the layout because it depends on the movement: `3EW` in a two-winner Mitchell, but a plain pair number in one with arrow-switch rounds (`getPairIds` numbers NS pairs `1`..`n` and EW pairs `n+1`..`2n`, and swaps their seats for the switched rounds), so the phantom is still found after it changes direction. Those boards are written as `SIT_OUT`, with their real table and board numbers kept so the pair meeting the phantom sees where it would have sat. Standard Mitchell is the only generated variant with sit-out support.
- **Skip.** In the first `tables/2` rounds the EW pair moves one table per round. After that it moves one extra table (the skip). The spec needs fewer rounds than tables, and an even table count.
- **Share and Relay.** For an even number of tables with `rounds = tables`, table 1 and table `N` share boards in round 1, and one set sits idle (the relay) between table `N/2` and table `N/2 + 1`. `fixedMovementSetup` marks those two middle tables with `relayWith`, and marks the table pair that share a set through `sharesWith`.
- **Blackpool (revenge).** Every table plays a fresh set each round. There are `tables + 2` sets, so each pair misses two. Even `tables` puts one relay half way and one between the last table and table 1. Odd `tables` puts a double relay between the last table and table 1. Revenge rounds continue the same circulation, so a pair re-meets earlier opponents.
- **Hesitation.** One-winner. The NS pair at the last table is replaced by a pivot. Moving pairs go EW1, EW2, …, EW(T), then play one round NS at the pivot table, then go back to EW1. This adds one round (`T + 1`). There are `T − 1` stationary NS pairs and `T + 1` moving pairs. Arrow switching applies to the final `arrowSwitchRounds` rounds at every table except the pivot.
- **Double Hesitation.** As Hesitation with two pivots (table 2 and the last table) and two extra rounds. Standard circulation: EW1 … EW(T), NS2, NS(T). `modified` keeps table 2 permanently arrow switched and changes the order to EW1, NS2, EW3 … EW(T), EW2, NS(T). Four tables is rejected because a pair would meet an opponent twice.
- **Web.** Many tables play the same set number at once, on separate physical copies, so the whole field compares the same sets. Even tables split into two halves with sets ascending across the first half and descending, mirrored, across the second; copies are `A` (first half) and `B` (second half). Odd tables use a "rainbow" set assignment, and copies are assigned in bands of `rounds` tables (`A`, `B`, `C`, `D`). The even case is checked against published layouts by a golden test ([`web-mitchell.golden.test.ts`](pairs/web-mitchell/web-mitchell.golden.test.ts)). The odd case does not reproduce the published rover layouts, so odd-table Web recommendations use stored specs instead.
- **Arrow switch.** With `arrowSwitchRounds = n > 0`, ids become numbers and the last `n` rounds swap which of the two pairs is recorded as NS and EW (`getPairIds`). It makes a one-winner movement out of a two-winner one.

### Stored pair movements

A stored movement is a grid of `(ns, ew, boardSet)` per table and round. Its `missingPair`, when non-zero, is a phantom already inside the movement. `describeStoredMovement` expands each board set with the selected `boardsPerRound` and marks every round `boardCopy: "A"`.

For a sit-out:

- With a built-in `missingPair`, `alignSpecMissingPair` finds the phantom in round 1. If it is in the same direction as the empty seat, it rotates that direction's pairs round the tables by the difference between the two table numbers (modular), then flags the phantom's rounds. If the phantom is not in round 1, or sits in the other direction, it flags the phantom where it already is, with no rotation.
- Without one, `applySpecSitOutNoMissingPair` makes the round-1 pair at the empty seat the phantom. If that seat has no round-1 position, nothing is flagged.
- Flagged output keeps `roundNumber`, `ns`, `ew`, `boardStart`, `boardEnd` and `sitOut`; it drops `boardCopy`.

### Teams movements

A team is the two pairs seated at one home table. The home pair (`"${T}NS"`) stays at table `T`. The away pair (`"${T}EW"`) travels. A match is two rooms on the same board set: team A at home to B, and B at home to A. The rooms may be in different rounds.

| Movement                    | Team count                                    | Rounds    | Board sets                                             | Rule                                                                                                                                                                                                                                                                                            |
| --------------------------- | --------------------------------------------- | --------- | ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| American Whist              | odd, at least 3                               | `n − 1`   | `n`, one copy                                          | Round `k`: table `t`'s home pair meets team `t + 2k`'s away pair on set `t + k − 1`, counted round `n`. Every team meets every other once.                                                                                                                                                      |
| Circulation                 | exactly 4                                     | 3         | one set of `boardsPerRound` boards per round (3 sets)  | Round 1: 1v2 and 3v4. Round 2: 1v3 and 2v4. Round 3: 1v4 and 2v3. Opponent = `((team − 1) XOR round) + 1`. The round's boards are shared in quarters at the start (table 1 takes the first quarter) and pass to the next table down. Each table lists its boards starting from its own quarter. |
| Thurner                     | even, at least 6, `n − 1` not a multiple of 3 | `n − 1`   | `n − 1`, one copy                                      | Tables `1..n−1` form a circuit and table `n` is a satellite. The satellite shares its set with the circuit table that team `n`'s away pair is visiting (`sharesWith` on both). Team `n`'s away pair moves `s` tables a round with `3s ≡ 1 (mod n − 1)`.                                         |
| Stagger                     | even, at least 4                              | `n − 1`   | `n`, in two stanzas                                    | Stanza 1 is rounds `1..M−1` (sets `1..M`, `M = n/2`), away pairs moving `2k` tables in its `k`th round. Stanza 2 is rounds `M..n−1` (sets `M+1..n`), moving `2k − 1`. Tables `t` and `t + M` share a set (`sharesWith`).                                                                        |
| Head to head                | exactly 2                                     | 2 stanzas | one set of `boardsPerRound` boards per stanza (2 sets) | Stanza 1: 1NS v 2EW at table 1, 2NS v 1EW at table 2. In stanza 2 team 2's pairs swap tables and directions. Table 1 starts on the first half of each stanza's boards, table 2 on the second half.                                                                                              |
| Stored teams (`TEAMS_SPEC`) | any `n`                                       | per file  | per file                                               | Must pass `isSupportedTeamsMovement` (below).                                                                                                                                                                                                                                                   |

`isSupportedTeamsMovement` accepts a stored teams movement only when: there are at least 2 tables numbered `1..n`; table `T`'s home team is always `T`; a team never plays itself; every room has its other room on the same board set; two teams meet exactly twice (once per room); and a team plays each board set at most once.

**Match tagging.** `teamsLayoutToMaterializable(layout, boardsPerRound)` adds a `match` to each room: `kind: "TEAMS"`, `scoredAsUnit: true`, `key: "teams|<lo>-<hi>"` from the two home-table numbers, `home: "<lo>NS"`, `opponent: "<hi>NS"`, `vpPool: FULL_MATCH_VP`, and `roundNumber` equal to the board-set number of the room (`boardSetFor(boardStart, boardsPerRound)`). The key has no round in it, so the two rooms of a match, even in different rounds, join one match, and a head-to-head's two stanzas are one match.

**Score breaks.** A team scores up wherever all its matches so far are finished (`scoreBreakRounds` in the play-flow module). `declaredScoreBreakRounds` adds the one case a movement calls itself: after stanza 1 of a head-to-head.

### How recommendations are chosen

1. The director asks for a table count. `scripts/recommendations.json` is the curated source: for each table count and boards-a-pair-plays bucket (18 to 30), a list of entries (movement label, rounds, boards per round, pros, cons).
2. At development time, `resolveRecommendationDescriptor` maps each entry to a descriptor. The result is committed as [`recommendations/recommendation-spec-map.json`](recommendations/recommendation-spec-map.json), so the browser needs neither the source JSON nor the movement files.
3. The mapping rules (by lower-cased label):
   - `mitchell`: odd tables give `STANDARD`; even tables give `SHARE_AND_RELAY` when `rounds ≥ tables`, otherwise `SKIP`.
   - `relay mitchell`: `SHARE_AND_RELAY`. `skip mitchell`: `SKIP`. `hesitation mitchell`: `HESITATION`.
   - `arrow switch mitchell`: one trailing arrow-switched round (`arrowSwitches: 1`). Odd tables give one `STANDARD` descriptor. Even tables give both a `SHARE_AND_RELAY` and a `SKIP` descriptor.
   - `web mitchell`: even tables generate a `WEB` Mitchell (two copies). Odd tables resolve to a stored `WEB` spec.
   - `howell`, `3/4 howell`, `appendix mitchell`, `square mitchell`, `double weave mitchell`: stored specs, matched on family, tables and rounds. A "3/4" label prefers a spec whose name contains "3/4". The recommendation's `boardsPerRound` overrides the spec's default.
   - `twin mitchell`, `twin skip mitchell`, `beynon mitchell`, `hybrid`: excluded. Twin movements are handled by sections. Beynon and Hybrid are excluded by product decision.
4. At run time, `recommendMovements` reads the snapshot for the table count, resolves stored descriptors against the movements the caller supplies, and sorts.

Family names for stored movements come from `movementTypeToFamily`, where the name wins over the numeric type: "rover", "appendix", "web", "square", "weave", "share" plus "relay", "skip", "howell" and "whist" are checked in that order, and then the type code is used (`2` Howell, `3` American Whist, anything else Mitchell).

## Storage

### movements.db

The module owns one SQLite database, `movements.db`, in the directory named by `DATABASE_URL` (default `/home/bridgebox/data`). `storage/db/index.ts` opens it through `openDatabase` from `@/db/open-database`, so the HTTP bundle and the socket server share one connection. This file reads `process.env.DATABASE_URL` directly, because a module may not import `lib/config`.

Schema ([`storage/db/schema.ts`](storage/db/schema.ts)). Pairs and teams have parallel table sets.

| Table                                             | Columns                                                                                                                                                   |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pairmovementspec` / `teammovementspec`           | `id`, `name`, `type` (text, the numeric `MovementType` code), `tables`, `boards`, `boards_per_round`, `rounds`; pairs also have `missing_pair` (nullable) |
| `pairmovementtablespec` / `teammovementtablespec` | `id`, `movement_id` (FK to the spec, not null), `table_number`                                                                                            |
| `pairmovementroundspec` / `teammovementroundspec` | `id`, `table_id` (FK), `round_number`, `ns`, `ew` (text), `board_set` (1-based index)                                                                     |

For a teams movement, `tables` is the team count, and `ns` and `ew` hold the home team number and the visiting team number.

Queries ([`storage/db/queries/`](storage/db/queries)): `getPairMovementSpecsForTables`, `getTeamMovementSpecsForTables`, `getTeamMovementRooms(movementIds)` (one join query for many movements), `getPairMovementSpecById`, `getTeamMovementSpecById`, `getPairMovement(id)`. `getPairMovement` orders tables by table number and rounds by round number in SQL, and the teams path sorts its rooms the same way in `storedTeamsTablesById`: callers rely on that order (for example `alignSpecMissingPair` lines rounds up by position). Actions ([`storage/db/actions/`](storage/db/actions)): `refreshCatalog`. The tests seed single rows with `createPairMovementSpec`, `createTeamMovementSpec` and the matching `…TableSpec` and `…RoundSpec` creators, which live with the other test helpers in `src/db/test/`.

### Movement library files

[`storage/PSMovements.txt`](storage/PSMovements.txt) (pairs, 174 movements) and [`storage/TSMovements.txt`](storage/TSMovements.txt) (teams, 52 movements) hold one movement per blank-line-separated group:

```
[M6] 6  Table Mitchell + Rover            ← line 1: name
1,7,24,4,6,14                             ← line 2: header
1,1,1,7,6,2,1,5,3,1,4,4,1,3,5,1,2,6      ← one line per table
```

- Header: `type, tables, totalBoards, boardsPerSet, rounds[, missingPair]`. `type` is the `MovementType` code. `boards` is `totalBoards`, `boardsPerRound` is `boardsPerSet`, and the board-set count is `totalBoards / boardsPerSet`. `missingPair` defaults to 0.
- Each table line is a flat list of `(ns, ew, boardSet)` triples, one per round, in round order. Table numbers come from the line's position. The pairs file uses type codes 0, 1 and 2. The teams file uses code 5 for almost every entry, which is not a `MovementType` value.
- In the teams file, `ns` is the home team and `ew` the visiting team. `normaliseTeamsTables` reorders lines so that table `T` is team `T`'s home when the file lists them in another order and the home teams are `1..n`.
- A board set of `0` appears in some rows (the Rover rows). The parser and the seed keep it unchanged.

`splitLinesOfFile(fileName)` ([`storage/movement-file.ts`](storage/movement-file.ts)) reads the file from `__dirname`. Under `tsx` that is `storage/`. In the bundled `dist/sync-movements.js` it is `dist/`, where `scripts/build-sync-movements.mjs` copies both files. `generatePairsMovements()` and `generateTeamsMovements()` return `MovementFileEntry[]`.

### Seeding and migration

The catalogue is derived entirely from the two text files, and the database holds no other data. A section's `SPEC` or `TEAMS_SPEC` selection stores the movement's id, so `refreshCatalog()` keeps every movement's id:

- Each movement is matched to its stored row by its name, table count and round count, plus its position among movements sharing all three (the teams library lists "Double 16 Table AW (Teams 1-32)" twice). A match is updated in place.
- A movement new to the files is inserted with a new id. A stored movement no longer in the files is deleted, so a section that chose it gets `Unknown movement` from `movementProblem`.
- Table and round rows are only read through their movement, so they are deleted and rebuilt every time, one insert per movement for its tables and one for its rounds.
- It all runs in one synchronous transaction: a failure part-way leaves the previous catalogue as it was. Re-running never duplicates rows.

Recommendations match on `(name, tables, rounds)` rather than the id.

| Command                                                          | What it does                                                                                                                                                                              |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run build` (runs `prebuild` first)                          | `prebuild` runs `src/scripts/migrate.ts`, which calls `runCatalogMigrations` with the other databases. `build:sync-movements` bundles `dist/sync-movements.js` and copies the text files. |
| `npm run sync:movements`                                         | Migrates, then `refreshCatalog`, via `tsx`. This is the normal way to reload the catalogue after editing a text file.                                                                     |
| `node -r ./scripts/allow-server-only.cjs dist/sync-movements.js` | The same on the appliance with plain `node`. Set `NODE_ENV=production` and `DATABASE_URL`.                                                                                                |
| `npm run generate_movements_migration`                           | `drizzle-kit generate` with `drizzle.config.movements.ts`, after a change to `schema.ts`. Output goes to `drizzle/movements`.                                                             |
| `npm run run_movements_migration`                                | `drizzle-kit migrate` with the same config.                                                                                                                                               |

`runCatalogMigrations` uses `migrationsFolder: "./drizzle/movements"`, relative to the working directory, so run it from the repository root. `src/scripts/e2e/e2e-prepare.ts` also calls `runCatalogMigrations` and `refreshCatalog` to fill the throwaway end-to-end data directory.

### I/O boundary

Only `server.ts` and `storage/**` read files, open the database or read the environment. Everything else is pure. The pure side receives stored data as arguments: `recommendMovements` takes `pairSpecs`, and `teamsMovementOptions` takes `library`. The recommendation snapshot is a JSON import, which is data, not I/O at run time.

`storage/recommendations/` holds the development-time builders that read `scripts/recommendations.json` and `PSMovements.txt` with `fs`: `buildRecommendationSpecMap()`, `loadRecommendationsJson()` and `buildSpecCatalog()`. They are used by tests to check that the committed snapshot is current. No application code calls them.

## Internals

```
movement-catalog/
├── index.ts                      pure entry
├── server.ts                     server entry (server-only): stored catalogue, describeMovement, movementProblem
├── shared.ts                     MovementType, file-header parsing, board-set helpers
├── catalog-summary.ts            CatalogMovementSummary, TeamsCatalogMovementSummary
├── pairs/
│   ├── mitchell/                 generateMitchell dispatcher, buildMitchell, shared utils
│   ├── standard-mitchell/        Standard Mitchell; sit-out.ts applies a sit-out
│   ├── skip-mitchell/            Skip Mitchell
│   ├── share-and-relay-mitchell/ Share and Relay Mitchell
│   ├── blackpool/                Blackpool (revenge) Mitchell
│   ├── hesitation-mitchell/      Hesitation and Double Hesitation; hesitation-utils.ts is the shared pivot layout
│   ├── web-mitchell/             Web Mitchell (even and odd tables); golden test against published grids
│   └── american-whist-mitchell/  American Whist as a Mitchell variant for pairs
├── teams/
│   ├── american-whist-teams/     one folder per teams movement: its generator and test
│   ├── circulation-teams/
│   ├── thurner-teams/
│   ├── stagger-teams/
│   ├── head-to-head-teams/
│   ├── teams-options.ts          options a Teams game can choose, and the preview shapes
│   ├── teams-library.ts          checks and ordering for stored teams movements
│   └── score-breaks.ts           declaredScoreBreakRounds
├── recommendations/              resolver, descriptors, family mapping, recommendMovements, the JSON snapshot
├── display/
│   ├── movement-data.ts          MovementByTable / MovementByRound, generatedToMovementByTable, buildRounds
│   ├── movement-setup.ts         fixedMovementSetup
│   └── table-placement.ts        buildTablePlacement, withRelay
├── plan/
│   ├── describe-movement.ts      MovementDescription and the describe* builders
│   ├── plan-movement.ts          planMovement, teamsLayoutToMaterializable
│   └── spec-sit-out.ts           sit-out for stored pair movements
└── storage/                      I/O: the only place besides server.ts
    ├── PSMovements.txt, TSMovements.txt
    ├── movement-file.ts, pairs-movements.ts, teams-movements.ts   read and parse the text files
    ├── db/                       Drizzle schema, getDb, migrate, queries/, actions/
    └── recommendations/          builders for the committed snapshot (used by tests)
```

Conventions inside the module:

- A new generator returns `Tables` and throws an `Error` on invalid input. Callers (`movementProblem`) show that message to the director.
- Teams ids are always `"${T}NS"` and `"${T}EW"`.
- Pair numbering for a one-winner movement is `1..tables` for NS starters and `tables+1..2·tables` for EW starters.

## Tests

Tests sit beside their source as `*.test.ts`. Integration tests are `*.int.test.ts`; the movements ones are in [`storage/db/`](storage/db), and they use a real, freshly migrated `movements.db` through `createDbHarness("movements")` from `src/db/test/db-int-harness.ts`.

Notable fixtures and checks:

- `server.test.ts` mocks the `storage/db/queries/*` modules to test `describeMovement`, `listTeamMovements`, the detail functions and `movementProblem`.
- `refresh-movements.int.test.ts` runs `refreshCatalog` against a real migrated `movements.db`: a full seed, ids kept across refreshes, the duplicated teams movement, removed and re-added movements, and a failure part-way that leaves the old catalogue in place.
- [`pairs/web-mitchell/web-mitchell.golden.test.ts`](pairs/web-mitchell/web-mitchell.golden.test.ts) holds published Web Mitchell grids inline and checks the even-table generator reproduces them exactly. It reads the odd-table blocks from `PSMovements.txt` and asserts that the generator differs from them.
- `storage/recommendations/recommendation-spec-map.test.ts` compares the committed JSON snapshot to a freshly derived one. If it fails, regenerate the snapshot: write `JSON.stringify(buildRecommendationSpecMap(), null, 2)` plus a trailing newline to `recommendations/recommendation-spec-map.json`, then run Prettier on it.
- `storage/recommendations/recommendation-coverage.test.ts` resolves every entry of `scripts/recommendations.json`, and checks every resolved `MITCHELL` descriptor builds and every `SPEC` descriptor names exactly one stored movement.

Run the module's tests (the `unit-node` project includes `*.int.test.ts`):

```bash
npx vitest --project unit-node run src/modules/movement-catalog
```

The repository enforces 100% statements, branches, functions and lines (`npm run coverage`). Mark only genuinely unreachable code with `/* v8 ignore … -- <reason> */`, as the module already does for defensive guards.

## Changing this module

- **Open decision: Blackpool and Double Hesitation.** The generators support them (`generateBlackpool`, `generateDoubleHesitationMitchell`, through `VARIANT_GENERATORS`), but a game cannot use them yet. Offering them needs the four fields (`blackpool`, `doubleHesitation`, `revengeRounds`, `modified`) added to `mitchellSpecSchema` in `src/model/selected-movement/index.ts`, the variants added to `MITCHELL_SUBTYPES` in `recommendations/movement-descriptor.ts`, and sit-out support (`planMovement` refuses a sit-out for any variant).

### Add a Mitchell variant

1. Add `pairs/<variant>/<variant>.ts` with `generate<Variant>(spec)`. If it is table-based, call `buildMitchell` with `ewTable` and `boardSet` (and `boardCopy` if needed). Validate the spec first, and throw a clear message.
2. Add the flag to `MitchellMovementSpec` in `pairs/mitchell/mitchell-utils.ts`, and an entry to `VARIANT_GENERATORS` and the `VariantFlag` union in `pairs/mitchell/mitchell.ts`. Order matters because the first set flag wins.
3. To make the variant selectable in the app, also add the flag to `mitchellSpecSchema` and `selectedMovementsEqual` in `src/model/selected-movement/index.ts`. The section movement route validates its body with `mitchellSpecSchema`, and `parseSelectedMovement` strips unknown keys, so a flag missing from the schema never reaches the generator.
4. Decide whether the variant supports a sit-out. `planMovement` allows it only for a plain Standard Mitchell, so a new variant needs its flag added to the `isStandardMitchell` check (or its own branch).
5. If recommendations should offer it, add a subtype to `MITCHELL_SUBTYPES` in `recommendations/movement-descriptor.ts`, handle it in `descriptorToSelectedMovement`, `mitchellFamily` and `describeMitchell` in `spec-map-recommendations.ts`, add a label rule to `resolveRecommendationDescriptor`, then regenerate the snapshot.
6. Add tests beside the generator (every table count and rounds the validator accepts or rejects) and a dispatch case in `mitchell.test.ts`.

### Add a teams movement

1. Add `teams/<movement>/<movement>.ts` with a spec interface, a `generate…Teams(spec): Tables` function and the helpers `…TeamCount` and `…Rounds` if the team count is restricted. Use ids `"${T}NS"` and `"${T}EW"`, set `sharesWith` where two tables share boards, and list each round's boards in the order the table plays them (the first listed board becomes `firstBoard`).
2. Add a zod schema to `src/model/selected-movement/fixed-teams-specs.ts`, a `source` to the union in `src/model/selected-movement/index.ts` (including `expectedRounds`, `boardsPerRoundOf` and `selectedMovementsEqual`), and the source to `FixedSelectedMovement`.
3. Add the source to `describeGeneratedMovement` and to the teams branch of `planMovement` (it needs the spec's `boardsPerRound`).
4. Add an options function, a preview function (and a set-out function if each table starts on its own boards) to `teams/teams-options.ts`, include the options in `teamsMovementOptions`, add a `TeamsMovementRef` `source`, and map it in `teamsOptionSelection` (TypeScript flags the missing case). Export the preview and set-out functions from `index.ts`.
5. If the library also holds the movement, add an `is…Layout` check to `teams/teams-library.ts` and filter it in `listTeamMovements` so it is not listed twice.
6. If the movement needs a score-up beyond its matches, add it to `declaredScoreBreakRounds`.
7. Add it to the preview component. The section movement route and `saveSectionMovement` take any `SelectedMovement`, so they need no change.

### Invariants to keep

- The pure entry stays free of `fs`, the database, `server.ts`, `storage/` and every framework.
- A generator is deterministic and holds no state, because a selection stores only the spec and the schedule is rebuilt at each use.
- Generated movements and stored ones have the same `MovementPlan` shape after `planMovement`.
- Teams movements are never given a sit-out.
- CI runs knip, which fails on unused exports. Export from `index.ts` only what the core or the UI imports.
- A table's pair labels must be stable for `fixedMovementSetup`: a direction is stationary when its label is identical in every round.
- Seeded specs are keyed by `(name, tables, rounds)` in recommendations. Keep names unique within a table count and round count, or `recommendation-coverage.test.ts` fails.

### What else to update

- Adding or editing a movement in the text files: run `npm run sync:movements`, then check the recommendation snapshot test.
- Changing `schema.ts`: run `npm run generate_movements_migration` and commit the new SQL and `meta` files in `drizzle/movements`.
- Changing which recommendations resolve, or `scripts/recommendations.json`: regenerate `recommendation-spec-map.json`.
- Adding a route method or socket event that uses the catalogue: add its access level to `src/app/api/route-access.int.test.ts` or `src/socket/socket-access.int.test.ts`.
