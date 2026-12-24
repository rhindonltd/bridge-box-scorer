# seating

The pure rules that decide whether a game can start with the pairs that have sat down. For each section it compares the occupied seats with the seats the section's movement expects in round 1, layers on format rules (teams structure, the Swiss "2 half matches" group size), and combines the sections all-or-nothing into the result the start-check screen shows.

The module does not seat anyone, read the database, choose or plan a movement, or write boards. It takes seats and counts as arguments and returns a verdict with a list of problems. `src/services/start-game-service.ts` does the reading, the planning and the writing.

For the rules shared by every module (import boundary, purity, no module-level state) see [`../README.md`](../README.md).

## Entry points

Import only from `@/modules/seating` ([`index.ts`](./index.ts)). It is browser-safe: no I/O, no server-only code.

| Export                        | Kind     | One line                                                                           |
| ----------------------------- | -------- | ---------------------------------------------------------------------------------- |
| `validateStart`               | function | Check seated seats against a section's expected seats.                             |
| `expectedSeatsFromLayout`     | function | Derive a section's expected seats from a round-1 layout.                           |
| `validateTeamsStructure`      | function | Add the teams rules (full team at every table, team-count parity) to a seat check. |
| `checkHalfMatchField`         | function | Add the Swiss Pairs "2 half matches" minimum-field rule to a seat check.           |
| `aggregateSections`           | function | Combine per-section checks all-or-nothing.                                         |
| `flattenSections`             | function | Collapse the aggregate into one result with each problem tagged by section.        |
| `StartProblem`                | type     | One reason a game cannot start.                                                    |
| `StartValidationResult`       | type     | The verdict for one section, and also the flattened verdict for the whole game.    |
| `AllSectionsValidationResult` | type     | The all-or-nothing aggregate over sections.                                        |

## How it fits

Callers outside the module:

- [`src/services/start-game-service.ts`](../../services/start-game-service.ts) imports all six functions.
- [`src/hooks/start-check.ts`](../../hooks/start-check.ts) uses `StartValidationResult` as the type of the start-check response.
- [`src/app/game/[gameId]/create/StartGameScreen.tsx`](../../app/game/[gameId]/create/StartGameScreen.tsx) uses `StartProblem` to group problems by `section`.

The service exposes two entry functions, `checkStart(gameId, db)` (read-only, used by the start-check endpoint) and `startGame(gameId)` (checks, then writes). Both call the same `resolveAllSections`, so the Start button and the real start cannot disagree.

```mermaid
flowchart TD
  A[resolveAllSections] --> B[per section: resolveSectionStart]
  B --> C{selected movement}
  C -->|none| D["validateStart(null, ...)"]
  C -->|SWISS / SWISS_TEAMS| E["expectedSeatsFromLayout(swissRoundOneLayout)"]
  C -->|catalogue movement| F["describeMovement, then expectedSeatsFromLayout"]
  E --> G[validateStart]
  F --> G
  G -->|SWISS| H[checkHalfMatchField]
  G -->|SWISS_TEAMS| I["validateTeamsStructure (oddHandling)"]
  G -->|fixed teams sources| J["validateTeamsStructure (anyTeamCount)"]
  G -->|other pairs movement| K[planMovement]
  H --> L[aggregateSections]
  I --> L
  J --> L
  K --> L
  D --> L
  L --> M[flattenSections]
  M -->|canStart| N[materializeSections writes boards]
```

Inputs the service supplies for each section:

- `seatedSeats`: the `initialSeat` of every pair in that section, as `PairSeat` strings such as `"A3NS"`.
- `expectedLateSeats`: seats the director marked "expected late" (EBU §2.4.7), grouped by section.
- The expected seats, from `expectedSeatsFromLayout`. For catalogue movements the layout is `description.layout` and the phantom is `description.missingPair`. For Swiss it is `swissRoundOneLayout(tables, boardsPerRound)` with no phantom. Swiss Teams uses `teams` as its table count.

The service then picks the format rules:

- `SWISS`: `checkHalfMatchField` with `halfMatch` from `swissRoundOneIsHalfMatch(selected.swiss, baseValidation.sitOutSeat !== null)` and `tables` from the selection.
- `SWISS_TEAMS`: `validateTeamsStructure` with `label: "Swiss Teams"` and `oddHandling` from the selection (default `"BYE"`).
- `AMERICAN_WHIST_TEAMS`, `CIRCULATION_TEAMS`, `THURNER_TEAMS`, `STAGGER_TEAMS`, `HEAD_TO_HEAD_TEAMS`, `TEAMS_SPEC`: `validateTeamsStructure` with `label: "Teams"` and `anyTeamCount: true`. The team count is the number of layout tables.
- Any other pairs movement: no extra rules. A valid result is planned with `planMovement(description, { sitOutSeat })`.

`startGame` also returns the `ALREADY_STARTED` problem itself when the game already has boards. That check is in the service, not in this module, although the code is part of `StartProblem["code"]`.

## API

### `validateStart(expected, seatedSeats, expectedLateSeats = [])`

```ts
function validateStart(
  expected: ExpectedSeats | null,
  seatedSeats: Iterable<PairSeat>,
  expectedLateSeats?: Iterable<PairSeat>,
): StartValidationResult;
```

Checks the seated seats against the expected seats. It is the base check every format goes through.

Order of evaluation and the results:

1. `expected === null` returns `canStart: false` with one `NO_MOVEMENT_SELECTED` problem ("Select a movement before starting the game.").
2. No seated seats returns `canStart: false` with one `NO_PAIRS_SEATED` problem ("No pairs are seated yet."). `lateSeats` is `[]` in both of these early results.
3. Otherwise it collects problems:
   - `TOO_MANY_TABLES`: a seated seat is not expected and its table number is above the highest expected table. The highest table includes the phantom seat's table. The message names the table count and pluralises it. `seats` lists the offending seats.
   - `UNKNOWN_SEAT`: a seated seat is not expected and is within the table range (for example a seat in a table the movement skips). `seats` lists them.
   - `HALF_FILLED_TABLE`: only raised together with `MULTIPLE_EMPTY_POSITIONS`, when at least one unaccounted empty seat has its partner direction seated. `seats` lists the empty halves.
   - `MULTIPLE_EMPTY_POSITIONS`: two or more unaccounted empty seats. `seats` lists them all.

Every `seats` array is sorted by table number, then by seat string.

"Unaccounted" means an expected seat that is neither seated nor marked expected late. A marked-late seat that is empty is accounted for. A late mark on a seat that is seated is ignored, and so is a mark on a seat that is not expected.

Result fields when `canStart` is true:

- `sitOutSeat`: the single unaccounted empty seat, or `null` when there are none. A pair movement may start one pair short. That seat becomes the sit-out.
- `lateSeats`: the marked-late seats that are empty, sorted. These start unfilled but playable and are not sit-outs.

When `canStart` is false, `sitOutSeat` is `null` and `lateSeats` is `[]`.

Edge cases:

- An empty seat in the phantom position is never reported missing, because the phantom seat is not in `expected.seats`.
- A whole empty table counts as two unaccounted seats, so it fails with `MULTIPLE_EMPTY_POSITIONS` alone (no `HALF_FILLED_TABLE`).
- A single empty half of a table is a valid sit-out, and no `HALF_FILLED_TABLE` is raised, because that problem needs two or more unaccounted seats.
- `TOO_MANY_TABLES` and `UNKNOWN_SEAT` can appear together with the missing-seat problems in one result.

```ts
const expected = expectedSeatsFromLayout("A", layout, description.missingPair);
const result = validateStart(expected, ["A1NS", "A1EW", "A2NS"], ["A3NS"]);
// A2EW is empty and unmarked: result.sitOutSeat === "A2EW"
// A3NS is empty and marked late: result.lateSeats === ["A3NS"]
```

### `expectedSeatsFromLayout(section, layout, missingParticipant)`

```ts
function expectedSeatsFromLayout(
  section: SectionLetter,
  layout: MovementPlan,
  missingParticipant: number | null,
): ExpectedSeats;
```

Reads round 1 of a `MovementPlan` (from `@/model/movement-plan`) and returns `{ seats, phantomSeat }`. Each table contributes `${section}${table}NS` and `${section}${table}EW`. When `missingParticipant` is a positive number and equals a round-1 `ns` or `ew` id, that seat is stored in `phantomSeat` and left out of `seats`. `null`, `0` and negative values mean no phantom. A table with no round-1 entry is skipped. An empty layout gives an empty `seats` set.

```ts
const { seats, phantomSeat } = expectedSeatsFromLayout("B", layout, 7);
```

`ExpectedSeats` is `{ seats: Set<PairSeat>; phantomSeat: PairSeat | null }`. The type is not exported from the entry, but callers get it through the return type.

### `validateTeamsStructure(baseValidation, teams, options)`

```ts
function validateTeamsStructure(
  baseValidation: StartValidationResult,
  teams: number,
  options: {
    label: string;
    oddHandling?: "BYE" | "TRIPLE";
    anyTeamCount?: boolean;
  },
): StartValidationResult;
```

Takes the base seat check and adds the teams rules. It copies the base problems first and appends:

- `TEAMS_SIT_OUT_NOT_ALLOWED`: the base result has a `sitOutSeat`. Message: `<label> needs a full team at every table — seat both pairs or remove the table. Sit-outs are not supported.`
- `ODD_TEAM_COUNT`: `teams` is odd, `anyTeamCount` is not set, and one of:
  - `oddHandling` is `"TRIPLE"` and `teams < 3`. Message: `<label> with a three-way triple needs at least three teams — you have N. Add a table before starting.`
  - `oddHandling` is neither `"BYE"` nor `"TRIPLE"` (absent). Message: `<label> needs an even number of teams — you have N. Add or remove a table before starting.`

The result is `{ canStart: problems.length === 0, sitOutSeat: null, problems }`. A base failure therefore stays a failure. `lateSeats` is not carried over: the result has no `lateSeats` field.

`label` is only used in messages ("Swiss Teams", "Teams").

```ts
const validation = validateTeamsStructure(base, 5, {
  label: "Swiss Teams",
  oddHandling: "TRIPLE",
});
```

### `checkHalfMatchField(base, { halfMatch, tables })`

```ts
function checkHalfMatchField(
  base: StartValidationResult,
  options: { halfMatch: boolean; tables: number },
): StartValidationResult;
```

Returns `base` unchanged (same object) unless `halfMatch` is true and `tables < 2`. In that case it appends `HALF_MATCH_FIELD_TOO_SMALL` ("A 2-half-matches round needs at least three pairs (two tables). Add a table, or use a bye for this round.") and returns `{ canStart: false, problems, sitOutSeat: null }`. The problem has no `seats`. `lateSeats` is not carried over.

The module does not decide `halfMatch`. The caller computes it with `swissRoundOneIsHalfMatch` from `@/modules/swiss`.

### `aggregateSections(sections)`

```ts
function aggregateSections(
  sections: SectionValidationResult[], // { section: SectionLetter; validation: StartValidationResult }
): AllSectionsValidationResult; // { canStart: boolean; sections }
```

`canStart` is true only when there is at least one section and every section's `validation.canStart` is true. `sections` is returned as given, in the same order. It does not copy or inspect problems.

### `flattenSections(aggregate)`

```ts
function flattenSections(
  aggregate: AllSectionsValidationResult,
): StartValidationResult;
```

- No sections: returns `canStart: false` with one `NO_MOVEMENT_SELECTED` problem ("Add at least one section before starting the game."). This problem has no `section`.
- Otherwise: `canStart` is `aggregate.canStart`, `problems` is every section's problems in section order with `section` set to that section's letter (each problem is copied), and `sitOutSeat` is `null`. `lateSeats` is not carried over.

`sitOutSeat` is `null` because each section's sit-out is applied when that section is materialised, not read from the flattened result. Note that `useStartCheck` and `StartGameScreen` still read a `sitOutSeat` field from the response, which is always `null` for a game check.

```ts
const aggregate = aggregateSections([
  { section: "A", validation: resultA },
  { section: "B", validation: resultB },
]);
const verdict = flattenSections(aggregate);
// verdict.problems[i].section is "A" or "B"
```

### Types

- `StartProblem`: `{ code, message, seats?: PairSeat[], section?: string }`. `code` is a string union that is not exported separately (use `StartProblem["code"]`). `seats` names the seats involved. `section` is added by `flattenSections`.
- `StartValidationResult`: `{ canStart, problems, sitOutSeat: PairSeat | null, lateSeats?: PairSeat[] }`.
- `AllSectionsValidationResult`: `{ canStart, sections: SectionValidationResult[] }`.

### Problem codes

| Code                         | Raised by                          | Meaning                                             |
| ---------------------------- | ---------------------------------- | --------------------------------------------------- |
| `NO_MOVEMENT_SELECTED`       | `validateStart`, `flattenSections` | No movement for the section, or no sections at all. |
| `NO_PAIRS_SEATED`            | `validateStart`                    | The section has no seated pairs.                    |
| `TOO_MANY_TABLES`            | `validateStart`                    | Pairs are seated at tables beyond the movement.     |
| `UNKNOWN_SEAT`               | `validateStart`                    | A seated seat is not one the movement defines.      |
| `HALF_FILLED_TABLE`          | `validateStart`                    | Two or more gaps and at least one is half a table.  |
| `MULTIPLE_EMPTY_POSITIONS`   | `validateStart`                    | More than one unaccounted empty seat.               |
| `TEAMS_SIT_OUT_NOT_ALLOWED`  | `validateTeamsStructure`           | A teams section is one pair short.                  |
| `ODD_TEAM_COUNT`             | `validateTeamsStructure`           | Odd team count that the format cannot handle.       |
| `HALF_MATCH_FIELD_TOO_SMALL` | `checkHalfMatchField`              | Half-match round 1 with fewer than two tables.      |
| `ALREADY_STARTED`            | the service, not the module        | The game already has boards.                        |

## Rules

### Pairs (catalogue movements)

A section is valid when the seated seats equal the expected seats, or the expected seats minus exactly one unaccounted pair position.

- Expected seats are NS and EW at every table that has a round-1 entry, minus the movement's built-in phantom seat.
- Every seated seat must be an expected seat. Seats past the last table give `TOO_MANY_TABLES`. Other unexpected seats give `UNKNOWN_SEAT`.
- At most one expected seat may be empty and unmarked. That seat is the sit-out and is reported as `sitOutSeat`. The service passes it to `planMovement`.
- A built-in phantom is a position the movement already leaves empty. It is not in `expected.seats`, so it is never reported missing and does not use up the one-sit-out allowance.
- Seats marked expected late (§2.4.7) do not count towards the one sit-out limit. They start empty but playable. A half-filled table is allowed when its empty side is marked late.
- A half-filled table with an unmarked empty side is an ordinary single sit-out only when it is the sole gap. With another gap as well, the result is `HALF_FILLED_TABLE` plus `MULTIPLE_EMPTY_POSITIONS`.

### Teams (American Whist, Circulation, Thurner, Stagger, head-to-head, stored teams movement)

The base seat check applies first. Then `validateTeamsStructure` is called with `anyTeamCount: true`.

- No sit-out. A team is two pairs at one home table, so one empty unmarked seat gives `TEAMS_SIT_OUT_NOT_ALLOWED`.
- Any team count is accepted, because these movements fill every table every round.
- A seat marked late is accepted by the base check, so a teams section with a marked-late empty seat can pass. The teams result then carries no `lateSeats` field (see Changing this module).

### Swiss Teams

The base seat check applies against the Swiss round-1 layout, where the table count is the team count. Then `validateTeamsStructure` is called with `label: "Swiss Teams"` and the selection's `oddHandling`, which defaults to `"BYE"`.

- No sit-out (`TEAMS_SIT_OUT_NOT_ALLOWED`).
- Even team count: always accepted.
- Odd team count with `"BYE"`: accepted (one team sits out each round).
- Odd team count with `"TRIPLE"`: accepted from three teams (three teams play a three-way each round). One team gives `ODD_TEAM_COUNT`.
- Odd team count with no handling given to `validateTeamsStructure`: `ODD_TEAM_COUNT`. The service always passes a handling value for Swiss Teams, so this branch is for other callers.

### Swiss Pairs

The base seat check applies against the Swiss round-1 layout, so an odd field of pairs (one empty unmarked seat) starts with that seat as `sitOutSeat`. Then `checkHalfMatchField` is called.

Half-match group size rule:

- The "2 half matches" odd handling forms a group of three pairs: an anchor plus the two it faces across the two halves.
- It only applies when `halfMatch` is true. The caller sets this from `swissRoundOneIsHalfMatch`: the field is odd (one empty seat), `oddHandling` is `"HALF_MATCHES"`, and the round-1 entry of `oddRoundPlan` is `"HALF_MATCHES"` (a missing plan means `"BYE"`).
- The field needs `tables >= 2` (at least three pairs). With `tables < 2` the result is `HALF_MATCH_FIELD_TOO_SMALL`.
- Every other case passes unchanged: an even field, a `"BYE"` round, or half-match handling with a later round only.

### All sections, all-or-nothing

A game starts only when every section can start, and a game with no sections cannot start. `aggregateSections` encodes this, and `flattenSections` reports it.

The reason is that starting writes the boards and assignments for every section in one transaction (`materializeSections`). Starting some sections and not others would leave a half-started event: one section playing while another still needs seating, with a game-level started flag that can only be true or false. Failing the whole check keeps the director on the start screen with every outstanding problem visible, grouped by section through the `section` tag.

## Internals

| File                                             | Contents                                                                                                                          |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| [`index.ts`](./index.ts)                         | The public entry. Re-exports from the files below.                                                                                |
| [`start-validator.ts`](./start-validator.ts)     | `validateStart`, `StartProblem`, `StartValidationResult`, the problem-code union, seat sorting and half-table detection.          |
| [`expected-seats.ts`](./expected-seats.ts)       | `expectedSeatsFromLayout`, `deriveExpectedSeats`, the `ExpectedSeats` type, and the conversion of a layout to the `Tables` shape. |
| [`teams-structure.ts`](./teams-structure.ts)     | `validateTeamsStructure`.                                                                                                         |
| [`half-match-field.ts`](./half-match-field.ts)   | `checkHalfMatchField`.                                                                                                            |
| [`validate-sections.ts`](./validate-sections.ts) | `aggregateSections`, `flattenSections`, `SectionValidationResult`, `AllSectionsValidationResult`.                                 |

The internal files import each other by the `@/modules/seating/<file>` path. That is allowed for a module importing itself. Outside code must not use those paths.

## Tests

Tests sit beside the code as `*.test.ts`: `start-validator.test.ts`, `expected-seats.test.ts`, `teams-structure.test.ts` and `validate-sections.test.ts`. `half-match-field.ts` has no test file of its own here. Its behaviour is covered by the service tests (`src/services/start-game-service.test.ts`).

```bash
npx vitest --project unit run src/modules/seating
```

The repository enforces 100% statements, branches, functions and lines through `npm run coverage`. Unreachable branches are marked `/* v8 ignore … -- <reason> */` with the reason (see the equal-seat comparison in `seatSort` and the board-range fallback in `pairMovementToTables`).

## Changing this module

Invariants:

- Keep the module pure: take seats and counts in, return a result. No reading of games, sections or movements.
- `validateStart` is the only place that decides which seats are missing, unknown or sit-outs. Format rules wrap its result and must not recompute seating.
- `canStart` is true only when `problems` is empty. Keep that true in every constructor of `StartValidationResult`.
- Problem `code` values are stable identifiers. The UI and tests rely on them, so rename one only with every consumer.
- A valid `sitOutSeat` and `lateSeats` feed round-1 planning in the service. Changing what counts as a sit-out changes which movements get planned.

Gotchas:

- `validateTeamsStructure` and `checkHalfMatchField` return fresh objects without `lateSeats`, and `flattenSections` also drops it. Only the generic pairs path reports late seats to the service. A teams section with a late-marked seat therefore passes without the late seats being recorded in its result.
- `flattenSections` always returns `sitOutSeat: null`.
- `ALREADY_STARTED` is in the code union but only the service produces it.
- `deriveExpectedSeats`, `ExpectedSeats` and `SectionValidationResult` are exported from their files but not from the entry. Callers use `expectedSeatsFromLayout` and the aggregate type.
- Seat sorting is by table number, then seat string. Tests assert this order.

Adding a format:

1. Write the format rule as a function of `(StartValidationResult, <counts>)` that returns a `StartValidationResult`, in its own file. Append problems rather than replacing the base ones.
2. Add any new problem `code` to the union in `start-validator.ts`.
3. Export it from `index.ts`, with a test file covering every branch (the coverage gate is 100%).
4. Call it from the matching `resolve…Start` function in `src/services/start-game-service.ts`. Add its expected-seat source there too if the format has its own round-1 layout.

Also update:

- [`StartGameScreen.tsx`](../../app/game/[gameId]/create/StartGameScreen.tsx) and the components it uses, if a problem needs its own wording or grouping. They read `message`, `seats` and `section`.
- `src/services/start-game-service.int.test.ts` and `src/app/api/games/[gameId]/start/route.test.ts` for new end-to-end cases.
