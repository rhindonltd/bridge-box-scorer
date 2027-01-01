# results-views

Turns the numbers scoring produces into `ScoreTable`s: plain descriptions of columns, rows and cells that a UI can render. It covers the board traveller, the leaderboard for every event format, a pair's personal scorecard and the teams "Team Result" table for one board.

The module does not score anything. Every figure it shows (matchpoints, IMPs, VPs, ranks, ties, adjusted board scores) is computed by [`@/modules/scoring`](../scoring) or its callers and handed in. It does not render anything either: it has no React, no CSS and no I/O. It decides what to show, in which columns and with how many decimal places. The component `ScoreTableView` decides how each cell looks.

For the rules every pure module shares (import boundaries, no module-level state, entry-only imports) see [`../README.md`](../README.md). This module may import the kernel (`@/model`) and itself, and also scoring's types (`allowTypesFrom: ["scoring"]` in `eslint.config.mjs`). It is browser-safe, and the UI runs all of it on the client.

## Entry points

There is one entry, [`index.ts`](./index.ts), imported as `@/modules/results-views`. Nothing outside the module may import its internal files.

Views (a list of `TableView`s for one result):

- `travellerViews(scored)`: views of one scored board.
- `leaderboardViews(standings)`: views of one set of standings, any format.
- `scorecardViews(card)`: the view toggle for a pair's scorecard.
- `TableView` (type): `{ id, label, toTable }`.

Table builders (one `ScoreTable` each):

- `buildScorecardTable(card, view, options?)`: the per-board scorecard table.
- `buildScorecardVpTable(card, options?)`: the Swiss Pairs per-round VP table, or `null`.
- `teamBoardResultTable(result)`: the teams "Team Result" table for one board, or `null`.

Table model:

- `ScoreTable`, `ScoreCell` (types).
- `textCell`, `numberCell`, `contractCell`: cell constructors.
- `formatNumberCell(cell)`: the display string of a number cell.

Scorecard inputs (readers over scoring's output, used by the server when it builds a `PairScorecard`):

- `swissRoundVps(eventScore, pairId, section, separateSections, boards)`.
- `adjustedScoreLookup(adjusted, field)`.

## How it fits

```mermaid
flowchart LR
  scoring["@/modules/scoring<br/>numbers, ranks, ties"] --> services["services / socket handlers<br/>(compute and push)"]
  services -->|"ScoredBoard, OverallScoreAndParticipant,<br/>PairScorecard, TeamBoardResult"| views["@/modules/results-views<br/>ScoreTable"]
  views --> stv["components/scoring/ScoreTableView<br/>(React)"]
```

The server computes, the client lays out. The HTTP routes answer scored data (`GET .../leaderboard`, `GET .../boards/[n]/traveller`, built by `src/services/results/leaderboard-service.ts` and `src/services/results/traveller-payload.ts`), and the browser reads them again when `game:changed` names the `results` topic. The server does not import this module. The browser receives `OverallScoreAndParticipant` or `ScoredBoard` values through the leaderboard and traveller contexts and builds tables when it renders.

Callers:

- [`Leaderboard.tsx`](../../components/leaderboard/Leaderboard.tsx) calls `leaderboardViews(standings)` and passes the views to `OverallLeaderboardView`.
- [`Traveller.tsx`](../../components/traveller/Traveller.tsx) calls `travellerViews(scoredBoard)` and passes the views to `PerBoardTravellerView`.
- [`ScorecardPage.tsx`](../../app/game/[gameId]/play/[initialSeat]/scorecard/ScorecardPage.tsx) calls `scorecardViews`, `buildScorecardTable` and `buildScorecardVpTable`.
- `RoundResultsPage.tsx` and `PlayStateRouter.tsx` in the same play folder call `teamBoardResultTable`. `BoardResultsPage.tsx` and `RoundResultsPage.tsx` also import the `ScoreTable` type.
- [`scorecard-service.ts`](../../services/results/scorecard-service.ts) (server) calls `swissRoundVps` and `adjustedScoreLookup` while it builds the `PairScorecard` that the scorecard page later renders.
- [`ScoreTableView.tsx`](../../components/scoring/ScoreTableView.tsx) imports `ScoreCell`, `ScoreTable` and `formatNumberCell`.

The React side is generic. [`PluginViewSwitcher`](../../components/scoring/PluginViewSwitcher.tsx) shows one view directly, or a toggle when a result has two views, and the first view is the default. [`ScoreTableView`](../../components/scoring/ScoreTableView.tsx) renders any `ScoreTable`. It highlights a row when `highlightAssignmentId` appears in the row's `highlightIds`. It picks left alignment for a column from the kind of the first row's cell (`multiline` or `expandable`).

## API

### The `ScoreTable` shape

Defined in [`table/score-table.ts`](./table/score-table.ts).

```ts
interface ScoreTable {
  columns: { label: string }[];
  rows: ScoreRow[];
}

interface ScoreRow {
  cells: ScoreCell[]; // in column order; length must equal columns.length
  highlightIds: string[]; // participant ids; the row is highlighted when the active id is one of them
}

type ScoreCell =
  | { kind: "text"; value: string }
  | { kind: "multiline"; values: string[] }
  | { kind: "number"; value: number; decimals?: number }
  | { kind: "contract"; outcome: BoardOutcome }
  | { kind: "expandable"; label: string; lines: string[] };
```

- `text`: a plain string. Also used for values formatted here, such as ranks (`"3="`), fractions (`"6/8"`) and dashes.
- `multiline`: a left-aligned stack of strings, used for a pair's two player names.
- `number`: a number plus an optional count of decimal places. The renderer calls `formatNumberCell`, which returns `value.toFixed(decimals)` when `decimals` is set and `` `${value}` `` otherwise.
- `contract`: a `BoardOutcome` (`@/model/score`). The renderer shows a played contract with suit symbols, and shows adjusted and weighted scores in their own style. This module never formats outcomes itself.
- `expandable`: a label that reveals `lines` when tapped. The room display, which is passive, shows only the label.

Cell constructors: `textCell(value)`, `multilineCell(values)`, `expandableCell(label, lines)`, `numberCell(value, decimals?)`, `contractCell(outcome)`. Only `textCell`, `numberCell` and `contractCell` are exported from the entry. The other two are used inside the module.

A table with no rows is valid and has its columns. Every view returns a fresh table on each call.

### `TableView`

```ts
interface TableView<T> {
  id: string; // stable, e.g. "percentage"
  label: string; // toggle text, e.g. "%"
  toTable: (data: T, options?: ViewOptions) => ScoreTable;
}

interface ViewOptions {
  highlightAssignmentId?: string;
  hideSection?: boolean; // "A1EW" -> "1EW"
}
```

`ViewOptions` is not exported. `hideSection` strips the section letters from pair ids through `pairLabel` in `@/model/pair-label`. Set it when one section is in play or when results are not combined across sections. `highlightAssignmentId` is passed by the leaderboard component, but no view in this module reads it. Highlighting happens in `ScoreTableView` through `highlightIds`.

A result with more than one view lists the default first.

### Traveller: `travellerViews`

```ts
travellerViews(scored: ScoredBoard): TableView<ScoredBoard>[]
```

`scored` is scoring's `ScoredBoard` (`{ pluginId, board, lines }`). The module picks the views from `scored.pluginId`, so the caller never needs to know the scoring. Each returned view takes the same `ScoredBoard` and reads `board.lines`.

| `pluginId` | Views (default first)                    | Columns                                                   |
| ---------- | ---------------------------------------- | --------------------------------------------------------- |
| `MP`       | `percentage` ("%"), `matchpoints` ("MP") | NS, EW, Contract, NS Score, then NS %/EW % or NS MP/EW MP |
| `IMP`      | `imps` ("IMP")                           | NS, EW, Contract, NS Score, NS IMP, EW IMP                |
| `XIMP`     | `cross-imps` ("X-IMP")                   | NS, EW, Contract, NS Score, NS X-IMP, EW X-IMP            |

Behaviour common to all three ([`traveller/mp.ts`](./traveller/mp.ts), [`imp.ts`](./traveller/imp.ts), [`x-imp.ts`](./traveller/x-imp.ts)):

- Rows come from `travellerRows` ([`traveller/traveller-rows.ts`](./traveller/traveller-rows.ts)), ordered by the NS figure the board gives each line, highest first: NS matchpoints on the MP and % views, NS IMPs or cross-IMPs on the IMP views. Played lines therefore run in NS-score order, and a director-assigned line (adjusted `A60/40` or weighted `W…`, recognised by `isAssignedOutcome`) sits where its award falls. Equal figures fall back to the raw NS score, highest first, with an assigned line after a played one. An assigned line has no raw score but counts in the field and sets the top, so it is shown. A line still to be played (no score, not assigned) is left out; the IMP and Cross-IMP scorers return those with 0 IMPs, the matchpoint scorer drops them.
- NS and EW cells are pair ids through `pairLabel(id, hideSection)`.
- `highlightIds` is `[nsId, ewId]`.
- The Contract cell is `contractCell(row.outcome)`, and NS Score is `nsScoreCell(row.score)`: the score with no decimals, or blank text for an assigned line.
- The matchpoint figures are the ones the MP plugin returns: played lines rounded to whole matchpoints per board (EBU White Book §4.2.6.1), and an adjusted score exactly as awarded. An adjusted 60% on a top of 8 is 4.8 MP, shown as `4.8` on the MP view (at most two decimals, `roundToTwoDecimals`) and `60.00` on the % view.

Per scoring:

- MP matchpoints view: `numberCell(nsMatchPoints)` and `numberCell(ewMatchPoints)`, no decimals.
- MP percentage view: a side's percentage is `mp / maxMP * 100` with `maxMP = 2 * (lines.length - 1)`, shown to 2 decimals. `lines.length` counts every line on the board, including lines dropped from the rows for having no score. `maxMP === 0` (one line) gives `0`.
- IMP: `numberCell(nsImps)` and `numberCell(ewImps)`, no decimals.
- Cross-IMP: `numberCell(nsCrossImps, 2)` and `numberCell(ewCrossImps, 2)`.

```ts
import { travellerViews } from "@/modules/results-views";

const views = travellerViews(scoredBoard); // [percentage, matchpoints] for MP
const table = views[0].toTable(scoredBoard, { hideSection: true });
```

### Leaderboard: `leaderboardViews`

```ts
leaderboardViews(standings: OverallScoreAndParticipant): TableView<OverallScoreAndParticipant>[]
```

`standings` is `{ type, overallScore, participants }` from `@/model/leaderboard`: ranked lines from scoring plus the pairs or teams to name. The module chooses views from the score's own `type`. A two-winner Mitchell's per-direction rankings carry only `overallScore` and `participants`, so `withType` in [`views.ts`](./views.ts) copies `overallScore.type` onto `type` when they differ. Pass either shape. A view called with standings of another type throws `View built for a different standings type, got "…"`. That is a programming error, not a data condition.

Every leaderboard has a Rank column first. Rank text is `rankCell`: `"3"`, or `"3="` when `tied` is true. Lines are shown in the order scoring gives them. This module does not sort them. Each row's `highlightIds` is the pair id or team id.

| `type`                 | Views (default first)                    | Columns                                    | Total shown as                                                                                                                                |
| ---------------------- | ---------------------------------------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `PAIR_MP`              | `percentage` ("%"), `matchpoints` ("MP") | Rank, Pair, % or MP                        | % view: `numberCell(totalMP / maxMP * 100, 2)`, or `50` when `maxMP` is 0. MP view: text `"totalMP/maxMP"`, each part to at most two decimals |
| `PAIR_XIMP`            | `cross-imps` ("X-IMP")                   | Rank, Pair, X-IMP                          | `numberCell(crossImps, 2)`                                                                                                                    |
| `PAIR_SWISS_VP`        | `vp` ("VP")                              | Rank, Pair, Total, 1..N                    | `numberCell(totalVP, 2)`                                                                                                                      |
| `TEAM_SWISS_VP`        | `vp` ("VP")                              | Rank, Team, Total, 1..N                    | `numberCell(totalVP, 2)`                                                                                                                      |
| `TEAM_IMP_AGG`         | `imps` ("IMP")                           | Rank, Team, Total, 1..N                    | `numberCell(totalImps, 0)`                                                                                                                    |
| `TEAM_BAM`, `TEAM_PAB` | `percentage` ("%"), `points` ("Points")  | Rank, Team, Total, and 1..N when barometer | see below                                                                                                                                     |

Pair names: the Pair column is a `multiline` cell from `pairNameLines` ([`leaderboard/pair-names.ts`](./leaderboard/pair-names.ts)). It shows `"First Last"` for each of the two players, trimmed. When the participant carries non-empty `displayNameLines` (a merged line after a handover), those lines are used instead. An unknown pair id falls back to a one-line cell holding the raw id.

Team names: the Team column is an `expandable` cell from `teamNameCell` ([`leaderboard/team-names.ts`](./leaderboard/team-names.ts)), with the team name as label and four player names as lines (pair 1's two, then pair 2's two). An unknown team id gives a `text` cell with the raw id.

Per-round columns (`1..N`) come from `roundColumnNumbers` in [`leaderboard/overall-view.ts`](./leaderboard/overall-view.ts). `N` is the highest round number that any line has a value for, so there are no round columns until a round has been scored. A cell is blank (`textCell("")`) when that line has no value for that round. Rounds are labelled by their number.

Board comparison ([`teams-board-comparison-view.ts`](./leaderboard/teams-board-comparison-view.ts)):

- The scale comes from the score's `scoring`: Board-a-Match is 1 point per board, Point-a-Board is 2. Won and played board counts are multiplied by it.
- Percentage view: `pointsWon / pointsAvailable * 100` to 2 decimals, `0` when nothing is available. The scale cancels out.
- Points view: text `"won/available"`, for example `"1.5/3"` (BAM) and `"3/6"` (PAB). Whole numbers print plainly, other values with one decimal (`"5.5"`).
- `barometer: true` (Swiss Teams) adds one column per round using each line's `byRound`. With `barometer: false` (a fixed teams movement, where teams meet on different boards each round) the table has only Rank, Team and Total.

Swiss VP and aggregate-IMP round cells show whatever scoring puts in `vpByRound` or `impsByRound`. For Swiss Teams the round in progress carries scoring's running estimate (10 VP until a result lands). The module does not distinguish an estimate from a final value. Aggregate IMP cells can be negative, and print with no decimals.

Options: for pairs matchpoint and Cross-IMP views, `options` is passed through, but those views read neither field. Swiss and teams views take no options, and `leaderboardViews` does not forward them. `hideSection` therefore has no effect on any leaderboard.

```ts
import { leaderboardViews } from "@/modules/results-views";

const [defaultView] = leaderboardViews(standings);
const table = defaultView.toTable(standings);
// PAIR_MP: columns ["Rank", "Pair", "%"]; first row cells[0] is { kind: "text", value: "1=" } when tied
```

### Scorecard

Types for the input (`PairScorecard`, `ScorecardBoard`, `ScorecardRoundVp`) live in the kernel at [`src/model/scorecard.ts`](../../model/scorecard.ts). The server builds them in `scorecard-service.ts`.

`scorecardViews(card)` returns `{ id, label }[]` (a `ScorecardView`, not a `TableView`). Matchpoint cards give `percentage` ("%") then `matchpoints` ("MP"). Cross-IMP cards give `cross-imps` ("X-IMPs"). The id is then passed to the builder:

`buildScorecardTable(card, view, { hideSection }?)` gives one row per board in `card.boards`, then a Total row. With no boards there are no rows at all, not even a Total.

- Columns: `Bd`, then `Dir` only when the pair sat on both sides across its boards, `Vs`, `Contract`, `Score`, then the view's label (`%`, `MP`, `X-IMPs`). A view the card does not offer gives an empty last heading.
- Row cells: board number (text), side (when shown), opponent through `pairLabel`, `contractCell(outcome)`, the raw score from this pair's point of view, then the figure.
- A `null` raw score (not played, adjusted) shows an empty text cell.
- `%` view: `numberCell(mp / max * 100, 2)`, and `50` when `max` is 0. The `MP` view is text `"value/max"`, each part printed as an integer or at most two decimals (`"2.5/8"`). X-IMPs view: `numberCell(crossImps ?? 0, 2)`. A missing `matchpoints` counts as `{ value: 0, max: 0 }`.
- The Total row's id is `card.pairId` in `highlightIds`, so the page highlights it. Its figure is the sum of the shown rows: for matchpoints, summed value over summed max (a percentage or `"8.5/16"`), and for Cross-IMP the sum to 2 decimals. Other cells in the row are empty text.

`buildScorecardVpTable(card, { hideSection }?)` is for Swiss Pairs and returns `null` when `card.roundVps` is `null` or empty. Otherwise the columns are `Round`, `Vs`, `VP`. Each row is a round number, the opponent (blank when `opponentId` is `null`) and `numberCell(vp, 2)`, then a Total row with the sum of `vp` to 2 decimals.

`swissRoundVps(eventScore, pairId, section, separateSections, boards)` returns `ScorecardRoundVp[]`. It reads the pair's `vpByRound` from the same standings the leaderboard shows: the combined standings, unless `separateSections` is true or none exist, in which case the standings for `section`. It returns `[]` unless that standings is `PAIR_SWISS_VP` and has a line for the pair. Rounds are ascending, and `opponentId` comes from the matching board in `boards` (by `roundNumber`), or is `null`.

`adjustedScoreLookup(adjusted, field)` returns `(boardNumber, pairId) => AdjustedBoardScore | undefined`, over the entries of `adjusted` whose `field` matches. It lets the scorecard use the figures the standings counted, after equalisation and rounding, rather than recomputing them.

```ts
import { buildScorecardTable, scorecardViews } from "@/modules/results-views";

const [first] = scorecardViews(card); // { id: "percentage", label: "%" }
const table = buildScorecardTable(card, first.id, { hideSection: true });
```

### Teams board result: `teamBoardResultTable`

```ts
teamBoardResultTable(result: TeamBoardResult | null): ScoreTable | null
```

`TeamBoardResult` is `{ home, away, netImps }` from scoring: the viewing pair's table, the teammates' table (or `null`) and the team's net IMPs (or `null` until both rooms have scored). Returns `null` when `result` is `null`. Otherwise it is always three rows, with columns `Table`, `Contract`, `Score`:

| Row           | Contract        | Score                                      | `highlightIds`                                     |
| ------------- | --------------- | ------------------------------------------ | -------------------------------------------------- |
| `Home`        | contract or `—` | number or `—`                              | `[home.ns, home.ew]`                               |
| `Away`        | contract or `—` | number or `—`                              | `[away.ns, away.ew]`, or `[]` without an away room |
| `Team result` | empty           | `"+11 IMP"`, `"-5 IMP"`, `"0 IMP"`, or `—` | `[]`                                               |

The dash is an em dash (`—`) as a `text` cell. Per-room IMPs are deliberately not shown, because IMP conversion is not linear and the two figures would not add up to the team's swing. Net IMPs get an explicit `+` when positive.

## Rules

Numbers and formats, as the code does them:

- Raw board scores: integer, no decimals, signed as given (`numberCell(score)`).
- Matchpoints on travellers: at most two decimals (played lines are whole; an adjusted line can have decimals). Leaderboard MP total: text `"totalMP/maxMP"`, each part to at most two decimals (`formatUpToTwoDecimals`). Scorecard and board-comparison fractions format their own numbers (see below).
- Percentages: always 2 decimals. A percentage with no top yet is `50` on pairs and scorecard views, and `0` on the traveller percentage view and board-comparison views.
- IMP on travellers and aggregate-IMP leaderboards: 0 decimals. Cross-IMP: 2 decimals everywhere (traveller, leaderboard, scorecard). Victory Points: 2 decimals.
- Scorecard fraction text: integers as-is, otherwise at most two decimals with trailing zeros removed (`"2.5/8"`). Board-comparison fraction text: integers as-is, otherwise one decimal (`"5.5"`).
- Rank: `"n"`, or `"n="` when tied. Ties are not otherwise marked, and the order of tied lines is scoring's.
- Adjusted scores and weighted scores are not formatted here. They arrive as a `BoardOutcome` string (for example `"A60/40"`) and travel in a `contract` cell, which `ScoreTableView` renders through `BoardResult` (`Adj 60%/40%` and `Wtd …`). In the scorecard an adjusted board has a `null` raw score and shows a blank Score cell, while its matchpoint figure is the adjusted value the standings counted.
- Passed-out boards (`"PO"`) and not-played (`"NP"`) are also outcomes carried in a `contract` cell (scorecard rows). In travellers, a line with a `null` score is removed from the table, so a board with no score does not appear.
- Missing data: pair or team id with no participant shows the raw id. A round with no value is an empty text cell. A missing player name part is trimmed away.
- Pair ids are shown whole (`"A1EW"`) unless `hideSection` is set, which removes the leading letters and keeps anything after the number (`"A3EW"` becomes `"3EW"`).
- Em dash `—` marks a missing result or score in the teams board-result table only.
- Labels are fixed English strings in this module (`Rank`, `Pair`, `Team`, `Total`, `Contract`, and so on). There is no i18n here.

## Internals

- [`index.ts`](./index.ts): the entry and the only public surface.
- [`views.ts`](./views.ts): `travellerViews`, `leaderboardViews`, and the `type` normalisation. Dispatches by `pluginId` or standings `type`.
- [`view-types.ts`](./view-types.ts): `TableView`, `PerBoardView`, `OverallView`, `ViewOptions`.
- [`table/score-table.ts`](./table/score-table.ts): the `ScoreTable` model, cell constructors and `formatNumberCell`.
- `traveller/`: [`mp.ts`](./traveller/mp.ts), [`imp.ts`](./traveller/imp.ts), [`x-imp.ts`](./traveller/x-imp.ts): per-board views for each per-board scoring; [`traveller-rows.ts`](./traveller/traveller-rows.ts): `travellerRows` and `nsScoreCell`, the rows and NS Score cell all three share.
- `leaderboard/`: standings views.
  - [`overall-view.ts`](./leaderboard/overall-view.ts): `rankCell`, `roundColumnNumbers`, `buildImpView` (the shared Rank/Pair/score table, used by Cross-IMP).
  - [`pair-names.ts`](./leaderboard/pair-names.ts), [`team-names.ts`](./leaderboard/team-names.ts): name cells.
  - [`pairs-mp.ts`](./leaderboard/pairs-mp.ts), [`pairs-x-imp.ts`](./leaderboard/pairs-x-imp.ts), [`swiss-vp-view.ts`](./leaderboard/swiss-vp-view.ts): pairs views.
  - [`team-views.ts`](./leaderboard/team-views.ts): the team views by `type` (`teamOverallViews`).
  - [`swiss-teams-vp-view.ts`](./leaderboard/swiss-teams-vp-view.ts), [`teams-imp-aggregate-view.ts`](./leaderboard/teams-imp-aggregate-view.ts), [`teams-board-comparison-view.ts`](./leaderboard/teams-board-comparison-view.ts): team table builders.
- `scorecard/`: [`scorecard-table.ts`](./scorecard/scorecard-table.ts) (view list and the two table builders), [`scorecard-figures.ts`](./scorecard/scorecard-figures.ts) (`swissRoundVps`, `adjustedScoreLookup`).
- `team-board-result/`: [`team-board-result-table.ts`](./team-board-result/team-board-result-table.ts).

## Tests

Tests sit beside the code as `*.test.ts` and run in the `unit-node` project:

```bash
npx vitest --project unit-node run src/modules/results-views
```

They build their inputs inline (small objects for lines, participants and scorecards), and [`views.test.ts`](./views.test.ts) also uses the shared fixtures in `src/mocks/fixtures` (`mp-travellers`, `ximp-travellers`) with scoring's `scoreBoard`. The repo-wide coverage gate of 100% statements, branches, functions and lines (`npm run coverage`) applies to this module.

Storybook stories that render these tables:

- [`ScoreTableView.stories.tsx`](../../components/scoring/ScoreTableView.stories.tsx) (`AllCellKinds`, `Highlighted`).
- [`PerBoardTravellerView.stories.tsx`](../../components/scoring/PerBoardTravellerView.stories.tsx) (`MP`, `MPHighlighted`, `XIMP`, `IMP`), built from `travellerViews`.
- `RoundResultsPage.stories.tsx` and `BoardResultsPage.stories.tsx` (in the play route folder), which use `teamBoardResultTable`.

## Changing this module

Adding a column to an existing view:

1. Add it to `columns` and to every row's `cells` in the same position. The row length must equal the column count, and nothing checks that at runtime.
2. Keep cell kinds the same down a column. `ScoreTableView` aligns a column by its first row's cell kind.
3. Update the tests that assert the column labels, and any stories, Playwright journeys or component tests that read the old layout.

Adding a view to an existing result (for example a second traveller view): add a `TableView` to the list in the view's file and put it where you want it in the order. The first entry is the default and the second drives the toggle. `PluginViewSwitcher` handles one or two views. Check it before adding a third.

Adding a new view type, for example a new scoring or event format:

1. Scoring produces the numbers and the `type` tag or `pluginId`. Add the views here and register them in `travellerViewsById` or the `leaderboardViews` switch (or `teamOverallViewsByType` for teams). The `satisfies` on that map and the exhaustive `switch` turn a missing format into a compile error.
2. Use only the cell kinds in `ScoreCell`. A new kind needs a case in `renderCell` in `ScoreTableView`, an alignment decision, a story, and a constructor here.
3. Export new public builders from `index.ts` only, and keep the module free of React, I/O and module-level state. Import scoring as types only.

Invariants to keep:

- No arithmetic that scoring should own: ranks, ties, matchpoints, IMPs and VPs come from scoring. Percentages and sums for display are fine, as the scorecard Total row shows.
- `highlightIds` carry the participant ids that the UI will compare with the active assignment id.
- A change to display rules (decimals, text formats, dashes) belongs in the code and in the Rules section above.
- Server code that must agree with the leaderboard (the scorecard) reads scoring's figures through `adjustedScoreLookup` and `swissRoundVps` rather than recomputing.
