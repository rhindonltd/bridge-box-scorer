# Module split: follow-ups

These came up while designing the module interfaces (see
[`src/modules/README.md`](../../src/modules/README.md) for the modules as they
are now). None of them is needed for the split: the split
keeps today's behaviour, and these change behaviour or tidy unrelated code.
They can be done before, during or after the split, each with its own tests.

`file:line` references are to the code at the time of writing.

## Decided

| #   | Change                                                                                                                                                                                         | Notes     |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| F1  | **Done.** The 60% sit-out credit applies to Swiss only. Remove it from ordinary pairs games, and give Swiss Pairs byes a credit, which they appear not to get today.                           | see below |
| F2  | **Done** ([interchange](interchange.md), E3). Not-played boards are left out of the USEBIO export.                                                                                             |           |
| F3  | **Done** ([interchange](interchange.md), E4). The USEBIO export pools sections exactly when the director chose combined ranking at setup (`combinedRanking`), as the leaderboard already does. | check C2  |
| F4  | Remove `WithdrawalRecord.unplayedBoards` and mark the matching part of the handover design superseded.                                                                                         | see below |
| F5  | Fix the `TripleComparison` comment (`src/movement/swiss-teams/swiss-teams-pairing.ts`): long triples use board sets A, B and C too, not "R1"/"R2" (`TripleBoardSet`).                          |           |
| F6  | `mitchellSpecSchema` (`src/model/selected-movement.ts`) keeps the Mitchell variant fields `blackpool`, `doubleHesitation`, `revengeRounds` and `modified`.                                     | see below |

### F1: sit-out credit

The 60% credit is added by `swissSitOutScoredBoards`
(`swissSitOutScoredBoards` in `src/services/leaderboard-service.ts`). Reading the code, it does the
opposite of what is wanted:

- It runs only for ordinary (board-pooled) pairs games. A Swiss Pairs game
  never takes that route, because its scoring is MP or Cross-IMP and both go to
  the Swiss VP scoring (`classifyEvent`, `src/model/event-format.ts`).
- The Swiss VP scoring skips `SIT_OUT` rows
  (`calculateSwissMpVpOverall`, `calculateSwissXimpVpOverall`,
  `byBoardOf` in `swiss-vp-round.ts`), and nothing reads the bye's `BYE` match
  (`swissRoundToMaterializable` in `src/services/materialize-swiss-round.ts`).
- Mitchell and stored-movement sit-outs also write `SIT_OUT` rows
  (`buildSectionRows` in `src/services/materialize-movement.ts`), so the credit reaches them.

So a Swiss Pairs bye appears to get no credit, although e2e checks SITOUT-1
and SITOUT-2 (`docs/e2e/03-manage-game.md`) expect 60% of the top for MP
and the field average for Cross-IMP. The fix: drop the credit from ordinary
pairs games, and score the Swiss Pairs bye from its `BYE` match.

The USEBIO export gives no sit-out credit at all, so after F1 it agrees with
the leaderboard for ordinary pairs games.

**As done.** The reading above was right: before F1 a Swiss Pairs bye had no
line for its round, and a Mitchell sit-out was credited 60% of the board top
(the replaced unit and integration tests asserted exactly that, which settles
C1).

- Ordinary pairs games: the synthetic sit-out lines are gone
  (`swissSitOutScoredBoards` removed from
  `src/modules/scoring/event/score-event.ts`). A sit-out pair is ranked on the
  boards it played, which is EBU White Book §8.80.5 ("their average … factoring
  their score by the number of boards played"). That holds for Cross-IMP too,
  which ranks on average cross-IMPs per board.
- Swiss Pairs: the White Book sets no bye award (it suggests two half-matches
  instead), so the club choice is a flat **12 VP**, the same as the Swiss Teams
  bye. `BYE_VP` and `swissPairsByes` (`src/modules/scoring/swiss/swiss-vp-overall.ts`)
  read the BYE match. Both Swiss Pairs scorers and the Swiss Pairs USEBIO
  export (`assemble-swiss-pairs.ts`) credit it, so the file matches the
  leaderboard. A bye emits no USEBIO `MATCH`, as it has no opponent.
- e2e checks SITOUT-1 to SITOUT-4 (`docs/e2e/03-manage-game.md`) describe
  the new behaviour.
- A Swiss game drawn before this change and replayed for §3.5 detection now
  includes the bye credit in the replayed standings. If a past draw depended on
  the bye pair's standing, the detector may flag that round.

### F4: `unplayedBoards`

`WithdrawalRecord.unplayedBoards` (`src/db/games/queries/ranking-exclusions.ts`)
was added in commit `3e17781` ("Handover logic"). It carried the boards an
arriving pair missed before a handover, so they could be scored AVE−. Commit
`7db839f` ("Add handover capability") removed the code that set and read it,
and left the field. Today an arriving pair is ranked only on the boards it
played (`readLeaderboardInputs` in `leaderboard-service.ts`), which e2e checks SUB-9 and SUB-10
(`docs/e2e/03-manage-game.md`) confirm.

`docs/design/seat-occupancy-handover.md` still describes the old AVE− rule
(section 1, "The scenario and the exact rule", and "The real pair's gap") and needs a "superseded" note there. If the AVE−
rule is wanted after all, that is a new feature.

### F6: Mitchell variant fields

The generators already support all four fields
(`VARIANT_GENERATORS` in `src/movement/mitchell/mitchell.ts`; `generateBlackpool`;
`generateDoubleHesitationMitchell`), so this is a schema fix. The movement
picker's list (`MITCHELL_SUBTYPES`,
`MITCHELL_SUBTYPES` in `src/movement/recommendations/movement-descriptor.ts`) offers Hesitation
and Web but not Blackpool or Double Hesitation. Offering those two is a
separate choice.

## Open

- **O1. Two-winner and baseline in the export.** **Done**
  ([interchange](interchange.md), E5 and E6): two rankings, and a pair that
  played no board is left out of the file.
  - For a two-winner Mitchell the leaderboard ranks North/South and East/West
    separately; the export publishes one ranking. Should the export publish
    two?
  - The leaderboard lists every seated pair, with a zero line if it has no
    result. After F2 this only affects a pair that sat down but played no
    board. Should it appear in the export?
- **O2. Handed-over seats in the Swiss Pairs export.** **Done** (E7). The leaderboard scores
  a stand-in's boards and the arriving pair's boards separately (for example
  `A1NS#12` and `A1NS`). The Swiss Pairs export credits every board at that
  seat to one pair. The teams exports get the seat occupancies directly
  (`readTeamOccupancies` in `src/services/usebio-service.ts`) and appear to handle substitutes their
  own way. Recommendation: split the seat as the leaderboard does.
- **O3. A pair that never arrives, in Swiss and teams exports.** **Done** (E8). A seat
  marked "expected late" whose pair never turns up does not stop finalising,
  because its boards count as not needing a result
  (`isResolvedRow` in `src/db/games/queries/board-resolution.ts`). For Swiss and teams
  formats the leaderboard credits those opponents AVE+ and leaves the seat out
  of the ranking (`readLeaderboardInputs` in `leaderboard-service.ts`). The export does
  neither, so the opponents score lower in the published file, and Swiss
  Teams matches against the empty seat are not voided. Recommendation: match
  the leaderboard.
- **O4. Cross-IMP pairs placings in the export look broken.** **Done** (E1):
  pairs are placed on the leaderboard's average cross-IMPs per board, written
  as AVERAGE_SCORE. The export ranks
  pairs with its own `computeOverallRanking`
  (`src/lib/usebio/generate-usebio.ts`). For Cross-IMP it adds each line's
  cross-IMPs to the total but nothing to the maximum (`accumulate(…, 0)`), so
  every pair's percentage is "0.00". The placings are sorted by that
  percentage, so every pair gets place 1. The leaderboard ranks the same
  field on total cross-IMPs. Recommendation: rank Cross-IMP on the total, as
  the leaderboard does, and decide what the percentage field should hold.
  Moving the export onto `scoreEvent` would fix this. Found during step 2 of
  the split, which deliberately left the export's output unchanged.

- **O5. Cross-IMP traveller lines use elements USEBIO 1.2 does not define.** **Done**: lines are
  written with the DTD's element for the scoring type (`NS_CROSS_IMP_POINTS` /
  `EW_CROSS_IMP_POINTS` for Cross-IMP, `NS_MATCH_POINTS` for matchpoints), and a
  Cross-IMP file validates against USEBIO 1.2.
  A Cross-IMP pairs line is written with `NS_IMPS` / `EW_IMPS`
  (`appendLineScore`, `src/modules/interchange/usebio/generate-usebio.ts`).
  The DTD has no such elements; its Cross-IMP line elements are
  `NS_CROSS_IMP_POINTS` / `EW_CROSS_IMP_POINTS`, so a strict validator rejects
  the file. Found while validating the interchange step 3 output; the export
  has always written them. Recommendation: switch to the DTD names, after
  checking what BridgeWebs and the EBU parser read.

## Checks

- **C1.** Confirm with a test that a Swiss Pairs bye gets no credit today and
  a Mitchell sit-out gets 60% (F1). **Done:** confirmed by the tests F1
  replaced.
- **C2.** How USEBIO expresses a ranking across sections (F3).
