# scoring

`scoring` turns ruled result rows into numbers. For one board it scores a traveller (matchpoints, IMPs or cross-IMPs). For a whole event it builds the standings: pairs by matchpoints, cross-IMPs or Swiss Victory Points, and teams by Victory Points, aggregate IMPs, Board-a-Match or Point-a-Board. It also holds the EBU conversion tables (IMPs to VPs, matchpoint percentage to VPs), the standings passes of the EBU White Book (Neuberg equalisation, "better than average", rounding), and the ranking and tie rules.

It does not read the database, decide who is excluded or absent, apply director rulings, or lay results out as tables. The core reads the rows, [`@/modules/rulings`](../rulings) rewrites them, and scoring receives the finished `RuledEvent`. Turning the numbers into screen tables is [`@/modules/results-views`](../results-views). Writing the numbers to a file is [`@/modules/interchange`](../interchange).

## Entry points

- `@/modules/scoring` ([index.ts](index.ts)) is the only entry. It is pure and browser-safe: it imports only the kernel (`@/model`) and itself, no React, Next.js, Socket.IO, Drizzle or `fs`, and holds no module-level state (the one cache, in [swiss/imp-vp-table.ts](swiss/imp-vp-table.ts), is a memo of pure results).
- Anything outside `src/modules/scoring` imports from the entry, never from an internal file. Server services (`src/services/`), client code (`src/app/`, `src/components/`) and `results-views` (types only) all use it. Several test files deep-import internals to mock them or to build fixtures; production code does not.
- The import boundary is enforced by `moduleBlock("scoring")` in `eslint.config.mjs`. The shared rules for pure modules are in [../README.md](../README.md).

## How it fits

Two separate paths use the module.

**Whole-event standings (server).** `src/services/results/leaderboard-service.ts` reads the board and match rows and the director's decisions (`readScoringInputs`), calls `applyRulings` from `@/modules/rulings` to get a `RuledEvent`, then calls `scoreEvent`. `scoreGame` returns the whole `EventScore`; `computeLeaderboard`, `computeSectionLeaderboards` and `computeSectionLeaderboardsAsOf` ask for a scope. `scorecard-service.ts` reuses `scoreGame` for each pair's adjusted board figures. `usebio-service.ts` reuses the same run for the USEBIO file, so the file and the screen cannot disagree.

**One board (client or server).** `use-scored-board.ts` (play screen) and `scorecard-service.ts` call `scoreBoard` on a single traveller. `traveller-service.ts` calls `teamRoomsImps` for the per-board teams margin. `PlayStateRouter.tsx` and `RoundResultsPage.tsx` call `teamBoardResult`.

```mermaid
flowchart LR
  rows[board and match rows] --> rulings["@/modules/rulings<br/>applyRulings"]
  rulings -->|RuledEvent| scoreEvent
  participants[AssignedPair and AssignedTeam] --> scoreEvent
  settings[EventSettings] --> scoreEvent
  scoreEvent -->|EventScore| views["results-views<br/>leaderboardViews"]
  scoreEvent -->|EventScore| usebio["interchange/usebio"]
  traveller[Traveller] --> scoreBoard
  scoreBoard -->|ScoredBoard| tviews["results-views<br/>travellerViews"]
```

What goes in:

- `scoreEvent(event, ruled, participants, options)`: `EventSettings` (game type, scoring type, movement, combined-ranking flag, combined label), a `RuledEvent` from the kernel (`rows`, `matches`, `excludedFromRanking`, `withdrawals`), and the seated `AssignedPair[]` and `AssignedTeam[]`.
- `scoreBoard(traveller, scoringType)`: one kernel `Traveller` and the stored `ScoringType`.

What comes out: an `EventScore` (standings plus detail records) or a `ScoredBoard` (lines in the shape of the plugin that scored them). Both are plain data.

## API

### Whole event

[event/score-event.ts](event/score-event.ts)

- `scoreEvent(event, ruled, participants, options?)` returns an `EventScore`. It classifies the event with `classifyEvent` (kernel, `@/model/event-format`), chooses the scoring method, scores each section and the combined field, and shapes the result.
  - Sections come first, one per section letter in ascending order. A section exists when it has board rows or seated pairs. The combined field is scored last.
  - `options.scope` is `"both"` (default), `"combined"` or `"sections"`. With `"both"` the combined standings are produced when `event.combinedRanking` is true or the game has at most one section. `"combined"` always produces them, `"sections"` never.
  - `options.baseline` (default `true`) controls the zero lines described under [Rules](#baseline-lines). The section scoring turns it off for the EBU §3.5 replay, which has to reproduce the field that drew a past Swiss round. The combined standings are always padded.
  - Excluded participants (`ruled.excludedFromRanking`, EBU §2.4.9) are dropped from the ranking after scoring. Their rows stay in the field, so their opponents' figures are unchanged.
- `scoringNeedsTeams(classification)` is true for `TEAMS_VP`, `TEAMS_IMP_AGG`, `TEAMS_BAM` and `TEAMS_PAB`. The caller uses it to decide whether to read the teams roster.
- `scoringNeedsMatches(classification)` is true for teams formats and for Swiss Pairs with a VP mode. The caller uses it to decide whether to read `matches` rows.

```ts
import { scoreEvent, scoringNeedsMatches } from "@/modules/scoring";

const ruled = applyRulings({/* rows, matches, rulings */});
const { overall, sections, adjustedBoards, teamMatches } = scoreEvent(
  {
    gameType,
    scoringType,
    movement,
    combinedRanking: true,
    combinedLabel: gameId,
  },
  ruled,
  { pairs, teams },
  { scope: "both" },
);
```

Key types:

- `EventSettings`: the game settings that choose the method (`gameType`, `scoringType`, `movement`, `combinedRanking`, `combinedLabel`).
- `EventParticipants`: `{ pairs: AssignedPair[]; teams: AssignedTeam[] }`.
- `EventScore`: `classification`, `overall` (combined `Standings` or `null`), `sections`, and four detail arrays described below.
- `Standings`: `type`, an `OverallScore` (the kernel's ranked lines), the participants it ranks, and, for a two-winner Mitchell, `directional` with separate NS and EW rankings.
- `SectionStandings`: `Standings` plus the `section` label.
- `AdjustedBoardScore`: one pair's figure on one board after every standings pass (`field`, `boardNumber`, `pairId`, `value`, optional `top`).
- `RuledEvent`: re-exported kernel type, the input to `scoreEvent`.

Detail arrays on `EventScore` (all in kernel types from `@/model/event-detail`):

- `adjustedBoards`: board-pooled pairs only. Both seats of every scored line, so the scorecard shows the figures the standings sum.
- `lines`: board-pooled pairs only. Every scored traveller line after the passes, with its table, round, lead and `nsValue`/`ewValue`.
- `pairsMatches`: Swiss Pairs only. One `PairsMatchResult` per real head-to-head (a full round, or one real half of a "2 half matches" group).
- `teamMatches`: teams formats only. One `TeamMatchResult` per match and per triple comparison.

All four are empty for formats they do not apply to.

### One board

[traveller/score-traveller.ts](traveller/score-traveller.ts), [traveller/pair/](traveller/pair)

- `scoreBoard(traveller, scoringType)` looks up `getCombination(scoringType).perBoard`, runs that plugin and returns `{ pluginId, board, lines }`. There is no scoring-type branching in the function. `lines` is typed `unknown`; the caller narrows it by `pluginId` (results-views does this in `travellerViews`).
- `ScoredBoard`: `{ pluginId: "MP" | "IMP" | "XIMP"; board: number; lines: unknown }`.
- `MatchpointLine`: a pair line plus `score`, `maxMatchPoints`, `nsMatchPoints`, `ewMatchPoints`. Matchpoints are on the doubled scale (see [Rules](#matchpoints)).
- `ImpLine`: `score`, `nsImps`, `ewImps` (Butler IMPs, never negative on a side).
- `XimpLine`: `score`, `nsCrossImps`, `ewCrossImps` (average cross-IMP, equal and opposite).

The per-board scorers (`scoreMP`, `scoreIMP`, `scoreXIMP`) are internal. They take `(board, lines)` and treat each line's outcome as real, artificial (`A<ns>/<ew>`) or weighted (`W…`), classified by `classifyOutcome` in [traveller/pair/assigned.ts](traveller/pair/assigned.ts).

```ts
import { scoreBoard } from "@/modules/scoring";

const scored = scoreBoard(traveller, "MP");
if (scored.pluginId === "MP") {
  const lines = scored.lines as MatchpointLine[];
}
```

### Plugin registry

[plugins/registry.ts](plugins/registry.ts)

- `getCombination(scoringType)` returns `{ perBoard, overall? }` for a stored `ScoringType`. It throws for an unknown type. Only `MP` and `XIMP` have an `overall` plugin, because they are the only board-pooled pairs scorings.

| `ScoringType` | `perBoard` | `overall` |
| ------------- | ---------- | --------- |
| `MP`          | `MP`       | `MP`      |
| `XIMP`        | `XIMP`     | `XIMP`    |
| `IMP`         | `IMP`      | none      |
| `IMP_VP`      | `IMP`      | none      |
| `BAM`         | `IMP`      | none      |
| `PAB`         | `IMP`      | none      |

The teams scorings reuse the `IMP` per-board plugin only as the raw-score traveller display. Their standings come from the dedicated teams scorers. `getPerBoardPlugin` and `getOverallPlugin` are used inside the module and are not exported from the entry.

### Teams helpers used by other layers

- `teamRoomsImps(homeRow, awayRow)` ([swiss/team-match.ts](swiss/team-match.ts)) returns the net IMPs for the home team on one board, or `null` until both rooms have a comparable score. `TeamMatchRow` is the structural row type it takes.
- `teamBoardResult(instances, boardNumber, viewingSeat)` ([swiss/team-board-result.ts](swiss/team-board-result.ts)) returns the viewing player's two rooms and the net IMPs, or `null` when the viewing table has no line for the board. `TeamBoardResultLine` is its input line; `TeamBoardResult` is the output. `results-views` lays it out as the "Team Result" table (`teamBoardResultTable`).
- `impVpWinner(margin, boards, pool)` ([swiss/imp-vp-table.ts](swiss/imp-vp-table.ts)) returns the winner's discrete VP for an IMP margin. It is exported for the head-to-head leaderboard integration test.

### Export list in `index.ts`

Functions: `scoreEvent`, `scoringNeedsMatches`, `scoringNeedsTeams`, `scoreBoard`, `getCombination`, `impVpWinner`, `teamRoomsImps`, `teamBoardResult`.

Types: `AdjustedBoardScore`, `EventParticipants`, `EventScore`, `EventSettings`, `SectionStandings`, `Standings`, `RuledEvent`, `ScoredBoard`, `MatchpointLine`, `ImpLine`, `XimpLine`, `TeamMatchRow`, `TeamBoardResult`, `TeamBoardResultLine`.

## Rules

### Table score (traveller/score.ts)

`scoreContract` ([traveller/score.ts](traveller/score.ts)) gives the score from North/South's side (negative when East/West score). `outcomeToScore` ([traveller/common.ts](traveller/common.ts)) wraps it: `PO` scores 0, a played contract scores normally with the board's vulnerability, and any other outcome (not played, artificial, weighted) has no table score (`null`).

- Trick values: clubs and diamonds 20, hearts and spades 30, no trumps 30 per trick plus a further 10 for the first. Doubled multiplies the trick value by 2, redoubled by 4.
- Part-score bonus 50. Game bonus when the contract trick score is 100 or more: 300 non-vulnerable, 500 vulnerable.
- Slam bonus: small slam 500 / 750, grand slam 1000 / 1500 (non-vulnerable / vulnerable).
- Insult bonus: 50 doubled, 100 redoubled.
- Overtricks: undoubled at the trick value; doubled 100 non-vulnerable, 200 vulnerable; redoubled 200 and 400.
- Undertricks, undoubled: 50 each, 100 vulnerable. Doubled: 100, 200, 200, then 300 each non-vulnerable; 200 then 300 each vulnerable. Redoubled is double the doubled figure.

### IMPs

[traveller/imp-table.ts](traveller/imp-table.ts) holds the standard 24-band IMP scale: 0 to 10 is 0 IMPs, 20 to 40 is 1, up to 4000 and above is 24. `ImpTable.calculateImps` throws "Score outside IMP table range" above 7600. The largest possible score difference of two table scores is below that, but a bad input would throw rather than clamp.

Cross-IMPs for one score against a field are the sum of the IMPs of the score minus each field score (`computeCrossImps`). Because the self term is 0, a real line's average over the other results is the sum divided by `realScores.length - 1`.

### Matchpoints

- Matchpoints are on a doubled scale: 2 for each pair beaten, 1 for each tie. A board with `N` results has top `2 × (N − 1)`, and `nsMatchPoints + ewMatchPoints = maxMatchPoints`. This is `scoreMP` in [traveller/pair/mp.ts](traveller/pair/mp.ts).
- Director-assigned lines occupy a seat in the field. The top counts every line, assigned or real. Real lines are compared with the other real lines, then scaled from the real-result count up to the full count with Neuberg.
- An artificial line `A<ns>/<ew>` is awarded `pct / 100 × max` per side. A weighted line `W…` has each component matchpointed against the real field as one extra result, Neuberg-scaled, and weight-averaged.
- A board with a single line has top 0 and everyone scores 0 (a neutered board).
- A real line with no other real line to compare against (only assigned lines) gets half the top.

### Neuberg (EBU White Book §4.2.3.2)

`neuberg(doubledMp, actualResults, expectedResults)` in [traveller/pair/assigned.ts](traveller/pair/assigned.ts) applies `M' = (M + 1) × E / A − 1` on the single scale (top `A − 1`), halving the doubled input and doubling the output. `A` and `E` are numbers of results, not comparisons. A top in the small field maps to the full-field top.

### Cross-board equalisation (§4.2.3 and §4.2.5.1)

`equaliseMpBoards` ([traveller/pair/neuberg-across-boards.ts](traveller/pair/neuberg-across-boards.ts)) scales boards played fewer times than the most-played board up to the common top `2 × (E − 1)`, where `E` is the largest field on any board. A board with `A === E` is unchanged.

- Neuberg (§4.2.3.2) is used when `A` is above 3 or above `E / 3`.
- Small sub-field (§4.2.3.3) is used when `A` is 2 or 3 and `A × 3 ≤ E`. The award is `60% + (m − (A − 1) / 2) × 10%` of the full top, where `m` is the line's matchpoints on the single scale. A group of 2 gets 65% and 55%; a group of 3 gets 70%, 60% and 50%. Ties land between.
- Assigned lines keep their share of the top and are not re-matchpointed.

### Better than average (§4.1.1.1)

- Matchpoints ([traveller/pair/better-than-average.ts](traveller/pair/better-than-average.ts)): an AVE+ side (exactly 60%) gets the greater of 60% and the pair's average on its other real boards in the window. An AVE− side (exactly 40%) gets the lesser of 40% and that average. The average is `Σ matchpoints / Σ tops` over real played lines, clamped to 0 to 1. A pair with no real boards gets the flat 60% or 40%. A side with any other percentage is left alone. Each side is re-valued independently, so `A60/60` can make `ns + ew` exceed the top.
- Cross-IMPs ([traveller/pair/better-than-average-imp.ts](traveller/pair/better-than-average-imp.ts)): AVE+ (+3) becomes `max(+3, average)`, AVE− (−3) becomes `min(−3, average)`. The average is the mean of the pair's cross-IMPs on its real boards. The 0 (AVE) side is never changed.
- The window is the whole board set given to the pass: the session in a board-pooled game, one round in a Swiss Pairs MP-VP round. This pass changes standings only. The traveller display still shows the flat award.

The flat values come from `@/model/artificial-score`: `AVE_PERCENT` 50, `AVE_PLUS_PERCENT` 60, `AVE_MINUS_PERCENT` 40, `ARTIFICIAL_IMP_AWARD` 3.

### Per-board rounding (§4.2.6.1)

`roundMpBoards` ([traveller/pair/round-mp-boards.ts](traveller/pair/round-mp-boards.ts)) rounds each NS figure to the nearest whole matchpoint. A director's artificial adjusted score (`A60/40` and the like) is not rounded: the pairs get exactly the percentage awarded, or the §4.1.1.1 better-than-average figure that replaced it. Weighted scores, being made of played results, are rounded like played lines. Where an adjusted figure is shown or exported it is printed to at most two decimals (`formatUpToTwoDecimals` in `@/model/decimals`). An exact half rounds away from the board average (`max / 2`): up when at or above the average, down when below. EW is `max − NS`. The pass runs last, so the published total equals the sum of the shown board scores. A board with top 0 is not changed.

### Order of the standings passes ([event/board-pooled.ts](event/board-pooled.ts))

1. Matchpoints: `equaliseMpBoards`, then `applyBetterThanAverage`, then `roundMpBoards`.
2. Cross-IMPs: `applyBetterThanAverageXimpBoards` only.

A line with no result (a `SIT_OUT` row) is dropped before scoring, so a pair that sat out is measured over the boards it played (EBU White Book §8.80.5).

### Pairs overall

- Matchpoints ([overall/pair/mp.ts](overall/pair/mp.ts)): each pair has `totalMP` and `maxMP`, ranked on `totalMP / maxMP`. A pair with `maxMP` 0 ranks at the 50% it is shown at.
- Cross-IMPs ([overall/pair/x-imp.ts](overall/pair/x-imp.ts)): each pair's `crossImps` is its average per board played (EBU White Book §4.2.5), ranked highest first. It is an average, not a sum, so a pair that sat out is not compared on a smaller total.

### Ranking and ties

`rank` ([overall/rank.ts](overall/rank.ts)) sorts descending by default and groups values within `epsilon` 0.0001. Every row in a group gets the place of the first row and `tied: true`, so places run 1, 1, 3. Matchpoint percentages and Swiss VPs are compared with this tolerance, not exactly.

### Two-winner Mitchell

When `isTwoWinnerPairs` is true (a standard Mitchell without arrow switches) and the event is not Swiss VP, `splitByDirection` ([event/rankings.ts](event/rankings.ts)) adds `Standings.directional`. The pooled lines are reused unchanged and re-ranked within NS and within EW. The direction is read from the section-qualified seat id.

### Ranking exclusion (§2.4.9, "without standing")

`applyRankingExclusion` ([overall/exclude-ranking.ts](overall/exclude-ranking.ts)) drops the excluded ids' lines and re-ranks the rest so places stay contiguous. It runs after scoring, so opponents' values already include the excluded contestant's results. Lines are keyed on `pairId` or `teamId`. The sort key mirrors each scorer's own key (percentage for matchpoints, `crossImps`, `imps`, `totalVP`, `totalImps`, `totalWon`).

### Baseline lines

`padBaselineLines` ([event/rankings.ts](event/rankings.ts)) adds a "no boards played" line for every seated competitor that has no scored line, so the leaderboard lists the whole field from the start. Matchpoints get `0 / 0` (shown as 50%), other types get zero in the natural unit. Excluded ids are never padded. The roster ids are the participants' board ids (`anchorId ?? initialSeat`; a team's home NS seat).

### IMP to VP, discrete scale ([swiss/imp-vp-table.ts](swiss/imp-vp-table.ts))

The scale is the one the EBU publishes in its own `vps.js`, ported function by function. The bands are not `round(continuous VP)`.

- `R = τ³`, where `τ = (√5 − 1) / 2`.
- The blitz point is `15 × √boards`. For the 20-VP pool the argument is the match's board count; for the 10-VP pool it is half the board count (the EBU "triangular" indexing).
- Band upper bounds come from inverting the continuous curve at the half-integer VP values and flooring (`discrete`), then a concavity pass (`discreteCC`) pulls boundaries in until no band is wider than the one before.
- `impVpWinner(margin, boards, pool)` returns `pool / 2` for the dead-even band, adds one VP for each band the margin clears, and returns `pool` beyond the last. `impVpSided(imps, boards, pool)` reads a signed total: positive gets the winner VP, negative gets `pool − winner VP`, zero gets `pool / 2`.
- Pools are `FULL_MATCH_VP` (20) and `HALF_MATCH_VP` (10) from `@/model/vp-pool`. Band sets are memoised per `(pool, boards)`.

### Matchpoint percentage to VP ([swiss/mp-vp-table.ts](swiss/mp-vp-table.ts))

`mpVpFromPercent(pct, boards, pool)` reads the EBU threshold tables. It throws outside 0 to 100, rounds the percentage to two decimals, then reads the winner VP for 50% and above. Below 50% it returns `pool − winnerVp(100 − pct)`. A percentage equal to a threshold stays in the lower band. Board-count bands:

- 10-VP half: 2 or fewer, 3, 4, 5 to 6, 7 to 9, 10 to 13 boards.
- 20-VP full: 4 or fewer, 5 to 6, 7 to 9, 10 to 13, 14 to 19, 20 to 27 boards.

A board count above the last band uses the last band. The 28 to 39 and 40 to 55 columns of the EBU table are not transcribed.

### Swiss Pairs Victory Points ([swiss/swiss-vp-round.ts](swiss/swiss-vp-round.ts))

Each pair is scored against the whole section's field on the round's boards, not head-to-head at its own table. `scoreSwissVpRound(rows, mode, expectedBoards, matchRows)` is shared by the leaderboard scorers and the USEBIO match detail.

- Matchpoint mode (`"MP"`): per-board matchpoints through `scoreMP`, then `applyBetterThanAverage` over the round, then `roundMpBoards`. A pair's percentage is `Σ mp / Σ max` and converts with `mpVpFromPercent` on the 20-VP pool (the percentage is clamped to 0 to 100 first).
- Cross-IMP mode (`"XIMP"`): for a board with `r` scored results and `c = r − 1` comparisons, `XIMP` is the sum of the pair's score IMPed against every result, and `XIMPQ = XIMP / √(r × c / 2)`. A board with fewer than two results is skipped. The pair's round total is rounded to a whole number with exact halves away from zero, then converted with `impVpSided` on the 20-VP pool.
- A round with no comparison yet scores the neutral `NEUTRAL_VP` of 10. A bye pair is credited `BYE_VP` 12 (the White Book's AVE+ on a 20-point scale), for matchpoint and cross-IMP alike.
- "2 half matches" rounds ([swiss/swiss-half-match.ts](swiss/swiss-half-match.ts)): three pairs form a group. The anchor plays two real halves against two opponents. Each non-anchor plays one real half and is credited the other. Each real half converts on the 10-VP pool and the halves sum to the round's 20. A pair's rows are split into segments by opponent, and every `HALF_AVERAGE` row forms one compensation segment. The compensated half gives AVE+ on `⌈n / 2⌉` boards and AVE on the rest: 0.6 and 0.5 of the board top in matchpoints, +2 and 0 IMPs per comparison in cross-IMPs.
- Void pair (§3.3.8 and §3.3.9): a match whose ruling parses as a pairs void is kept out of the field. Each voided pair is credited an AVE+, AVE− or AVE blend over `expectedBoards` (or its own voided row count): `⌈n / 2⌉` boards at 0.6, 0.4 or 0.5 of the top, the rest at 0.5 (cross-IMP: ±2 or 0 per comparison on the first half, 0 after).
- Mismatch (§3.5.2): the match is scored as played, then `adjustMismatchVp` is applied to the ruled side's round VP, on the 20-VP pool, after any void credit.

The overall scorers `calculateSwissMpVpOverall` and `calculateSwissXimpVpOverall` group rows by round (skipping `SIT_OUT`), credit each pair with `creditVp`, add byes, and rank on `totalVP`. `creditVp` ([swiss/vp-accumulator.ts](swiss/vp-accumulator.ts)) assigns the round value and rounds the total to two decimals.

### Mismatch adjustment (EBU White Book §3.5.2)

`adjustMismatchVp(actual, ruling, pool)` ([swiss/mismatch-adjustment.ts](swiss/mismatch-adjustment.ts)) uses `base = pool / 4` (5 on the 20-VP pool, 2.5 on the 10-VP pool).

| Direction | Fault | Result                                  |
| --------- | ----- | --------------------------------------- |
| `HIGHER`  | `NOT` | `base + 0.75 × actual`                  |
| `LOWER`   | `OWN` | `actual − 0.25 × max(0, actual − base)` |
| `HIGHER`  | `OWN` | `actual`                                |
| `LOWER`   | `NOT` | `actual`                                |

When the value changes, it is rounded up to the next 0.5 (the competitor's favour) and clamped to `[0, pool]`.

### Teams

Match reconstruction is in [swiss/team-match.ts](swiss/team-match.ts). A team's id is its home NS seat (for example `A1NS`). A `TEAMS` match row names two teams, and each room is the board rows at that team's home table inside the match's board span. `teamMatchBoardImps` sums per-board IMPs from the home team's view: `computeImps(homeScore − awayScore)`, where each score is the room's NS score (`scoreOfRow`), negated for a room marked `seatsSwapped`. A board counts when both rooms have a comparable result.

- Teams VP ([swiss/teams-vp-overall.ts](swiss/teams-vp-overall.ts)): the match margin converts with `impVpWinner(|margin|, boardsPlayed, 20)`; the other team gets `20 − winner VP`. A margin of 0 gives 10 each. Nothing comparable yet gives 10 each. Byes get `BYE_VP` 12. Mismatches use `adjustMismatchVp` per ruled side.
- Triples ([swiss/team-match.ts](swiss/team-match.ts) `groupTeamTriples`): three teams, three comparisons, each team plays two. A SHORT triple (one round) uses the 10-VP pool; a LONG triple (two rounds) uses the 20-VP pool. A comparison with nothing comparable sits at `pool / 2`. Each stake is credited to the round in which that team's NS pair hosted it.
- Aggregate IMPs ([swiss/teams-imp-aggregate-overall.ts](swiss/teams-imp-aggregate-overall.ts)): a team's round result is its net IMP margin, with no VP conversion, and the total can be negative. A bye gives 0.
- Board-a-Match and Point-a-Board ([swiss/teams-board-comparison-overall.ts](swiss/teams-board-comparison-overall.ts)): each board is a win (1), tie (0.5) or loss (0) on raw score. Totals are held in board units for both methods; the 1 point or 2 points per board scale is applied only at display and export, so BAM and PAB rank the same. A bye is credited 0.6 of the boards it would have played (`BYE_WON_FRACTION`).
- Removed board (§3.3.7): a `REMOVED_TEAMS` row contributes a fixed swing of 3 IMPs by fault (or a win/tie/loss for BAM and PAB) and counts as played.
- Void match (§3.3.6, §3.3.9) ([swiss/team-match-void-score.ts](swiss/team-match-void-score.ts)): `SEATING_STANDARD` gives both teams 40% of the pool (8 of 20), `SEATING_TD` gives both 60%. The `SHORT_*` causes give AVE+ or AVE− on `⌈N / 2⌉` boards (±3 IMPs each, so `±3 × ⌈N / 2⌉`) and AVE on the rest, read per side on the N-board scale. When the board count is unknown the void falls back to the flat 40%. For BAM and PAB the same causes give boards-won totals (0.4, 0.5 and 0.6 of a board).
- Withdrawal (§2.4.3 to §2.4.6) ([swiss/team-withdrawal.ts](swiss/team-withdrawal.ts)): `applyTeamWithdrawalRulings` returns a new match list in which each unplayed `TEAMS` match with a withdrawn team and no existing ruling gets a `VOID:SHORT_OFFENDER_NS` or `VOID:SHORT_OFFENDER_EW` ruling (the withdrawer is the offender). A played match is untouched, and a real director ruling always wins. When both teams withdrew, the home team is the offender. The rulings are synthesised in memory and never stored. Only the teams VP method applies them.
- `expectedBoards` (boards per round of the movement, from `boardsPerRoundOf`) sizes the void split.
- `barometer` is true for a `SWISS_TEAMS` movement. It selects the per-round table for the display (Swiss Teams) or a cumulative table (fixed schedule) and does not change the maths.

## Internals

```
index.ts                         public API
event/                           whole-event scoring
  score-event.ts                 scoreEvent, scoringNeeds*
  score-field.ts                 pick the method, rank one field
  fields.ts                      Field, groupBy, sectionFields
  board-pooled.ts                board-pooled pairs: travellers, passes, overall
  rankings.ts                    exclusion, baseline lines, NS/EW split
  detail-records.ts              room and match records for the export
  types.ts                       Standings, SectionStandings, AdjustedBoardScore, DetailSink
traveller/                       one board
  score.ts                       contract score
  common.ts                      outcomeToScore, computeImps, computeCrossImps
  imp-table.ts                   IMP scale
  score-traveller.ts             scoreBoard, ScoredBoard
  pair/
    mp.ts imp.ts x-imp.ts        per-board scorers
    assigned.ts                  assigned lines, matchpointsAgainst, neuberg
    neuberg-across-boards.ts     §4.2.3 equalisation
    better-than-average.ts       §4.1.1.1, matchpoints
    better-than-average-imp.ts   §4.1.1.1, cross-IMPs
    round-mp-boards.ts           §4.2.6.1 rounding
    common.ts                    PairLine type
overall/                         ranking and aggregation
  rank.ts                        rank, ties
  common.ts                      buildOverallScore
  exclude-ranking.ts             §2.4.9
  scored-traveller.ts            input types for the overall plugins
  pair/mp.ts, pair/x-imp.ts      pairs overall aggregators
plugins/                         per-board and overall plugins, registry
swiss/                           VP scoring and teams matches
  imp-vp-table.ts, mp-vp-table.ts   EBU conversion tables
  swiss-vp-round.ts              per-round Swiss Pairs VP (shared)
  swiss-half-match.ts            half-match segments, compensation
  swiss-vp-overall.ts            shared types, NEUTRAL_VP, BYE_VP, byes
  swiss-mp-vp-overall.ts, swiss-ximp-vp-overall.ts   Swiss Pairs overall
  mismatch-adjustment.ts         §3.5.2
  vp-accumulator.ts              creditVp
  team-match.ts                  match, triple and bye reconstruction
  teams-vp-overall.ts, teams-imp-aggregate-overall.ts,
  teams-board-comparison-overall.ts   teams overall scorers
  team-match-void-score.ts       void matches
  team-withdrawal.ts             withdrawal rulings
  match-detail.ts                TeamMatchDetail
  team-board-result.ts           per-board team result
  *-test-structure.ts            test-only helpers
```

The `swiss/` folder here is scoring's own and is separate from the `@/modules/swiss` module (the draw engines). Its name reflects that the VP methods came from Swiss movements; it also holds all teams scoring.

Data flow for a pairs event:

1. `scoreEvent` classifies the event, builds a `Field` for the whole event, and splits it into section fields with `sectionFields`.
2. `scoreField` chooses by `method.kind`. For pairs it tries `scoreSwissVp` and otherwise `scoreBoardsToOverall`.
3. `scoreBoardsToOverall` builds one `PairTraveller` per board number (`scoreTravellers`), scores each with `scoreBoard`, applies the passes, records `adjustedBoards` and `lines` in the `DetailSink`, then calls the overall plugin's `aggregate`.
4. `scoreField` pads baseline lines, adds `directional` if needed, and `scoreEvent` applies the exclusion.

For teams, `scoreField` calls the matching `calculateTeams…Overall`, passing a collector. After padding, `detail.flush()` converts the collected `TeamMatchDetail` records into kernel `TeamMatchResult`s through `detail-records.ts`. The scorers record each match from the same values they credit, so the detail and the standings cannot differ.

The Swiss scorers import `scoreMP` and the passes from `traveller/`, and `rank` from `overall/`. `traveller/`, `overall/` and `plugins/` import neither `event/` nor `swiss/`. `swiss/` imports from `traveller/` and `overall/`, and `event/` imports from all of them.

## Tests

- Unit tests sit beside their source as `*.test.ts` and run in the `unit-node` project. There are no `*.int.test.ts` files in the module. Services have integration tests that go through the module (`ruling-scoring`, `matches-parity`, `teams-withdrawal-scoring`).
- Fixtures: `@/mocks/fixtures/mp-travellers` and `@/mocks/fixtures/ximp-travellers` feed the plugin tests. Other tests build rows inline. There are no stored golden captures.
- Some tests use two helpers that live in `swiss/` ([swiss/team-match.test-helpers.ts](swiss/team-match.test-helpers.ts), [swiss/swiss-vp.test-helpers.ts](swiss/swiss-vp.test-helpers.ts)). They derive `matches` rows from board-row scenarios, because production rows come from the materialiser.
- Run only this module:

  ```bash
  npx vitest --project unit-node run src/modules/scoring
  ```

- The repo enforces 100% statements, branches, functions and lines (`npm run coverage`). The type-only files [plugins/types.ts](plugins/types.ts), [overall/scored-traveller.ts](overall/scored-traveller.ts) and [traveller/pair/common.ts](traveller/pair/common.ts) are excluded in `vitest.config.mts`. Unreachable defensive branches carry `/* v8 ignore … -- <reason> */`.

## Changing this module

Invariants:

- Keep it pure. Import only `@/model/*` and files in this module, and add nothing that holds state.
- Keep `nsMatchPoints + ewMatchPoints = maxMatchPoints` through every pass (except the deliberate outside-agency `A60/60` case). The overall relies on it.
- Keep the pass order: equalise, better than average, round. Rounding must be last.
- Keep the traveller display and the standings separate. The per-board MP plugin rounds only; equalisation and the better-than-average uplift are standings-only.
- The detail records must come from the values the standings are credited with, never from a second calculation. The scorecard and the USEBIO file depend on that.
- Exclusion runs after scoring and padding. Do not remove excluded rows from the field.
- `swiss-vp-round.ts` is the single source for Swiss Pairs round VP. Do not add a second calculation for an export.
- Teams scorers record `TeamMatchDetail` through the `matches` option and must not change their standings maths when it is absent.

Gotchas:

- `scoreBoardsToOverall` throws for a scoring type with no `overall` plugin. A pairs game with a teams scoring type (IMP, IMP→VP, BAM, Point-a-Board) would reach it and throw, but no such game can exist: `isScoringTypeFor` in `src/model/game-types.ts` says which scoring each game type may use, and the create and edit APIs refuse anything else.
- The EBU constants live in the kernel: the AVE percentages and fractions and `ARTIFICIAL_IMP_AWARD` in `@/model/artificial-score`, and the VP pools in `@/model/vp-pool`. `NEUTRAL_VP` (half the full pool) and `BYE_VP` (AVE+ of the full pool) in `swiss-vp-overall.ts`, and the AVE values in `team-match-void-score.ts`, are built from them. Two rules keep their own figures because they are separate White Book rules: the §3.3.6.1 flat void (40% / 60%, `VOID_FLAT_FRACTION`) and the half-match compensation in `swiss-half-match.ts`.
- The 20-VP pool is hard-coded in `teams-vp-overall.ts` for ordinary matches and in `creditMismatch` for Swiss Pairs.
- Section scoring with `baseline: false` is for the §3.5 replay only.
- Rank ties use a tolerance of 0.0001. Do not compare scores with `===` when deciding a tie.

Where to add things:

- A new pairs scoring type: add its per-board scorer in `traveller/pair/`, a plugin in `plugins/per-board/` (and `plugins/overall/` with an aggregator in `overall/pair/` if it is board-pooled), register both in the tables in [plugins/registry.ts](plugins/registry.ts), add the `ScoringType` entry to the `combinations` table, extend `ScoredTraveller` in [overall/scored-traveller.ts](overall/scored-traveller.ts), and add a `rankValue` branch in [overall/exclude-ranking.ts](overall/exclude-ranking.ts) and the two rank functions and `baselineLine` in [event/rankings.ts](event/rankings.ts). The kernel needs the new `ScoringType` and `OverallScore` variant (`@/model`). `results-views` needs matching traveller and leaderboard views.
- A new teams or Swiss format: add the scorer in `swiss/`, a `ScoringFormat` case in the kernel's `classifyEvent`, a `method.kind` in [event/score-field.ts](event/score-field.ts), and update `scoringNeedsTeams` or `scoringNeedsMatches`. Record `TeamMatchDetail` so the export works.
- A new public function or type: export it from [index.ts](index.ts) only if code outside the module needs it, since knip fails on unused exports.
- Also update: the matching tests (coverage must stay at 100%), `results-views`, `interchange/usebio` if the export changes, and the service that calls the module (`leaderboard-service.ts`).
