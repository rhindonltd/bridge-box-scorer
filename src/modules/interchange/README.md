# interchange

The file formats the app writes and reads. The module writes USEBIO 1.2 results files, writes PBN (Portable Bridge Notation) deal files, and parses PBN files for deal import.

It lays out what it is given and scores nothing. Every matchpoint, IMP, Victory Point, contract score, ranking and place in a USEBIO file is computed by the caller (the core runs `applyRulings` and `scoreEvent`, the same run the leaderboard uses) and passed in. The published file therefore agrees with the leaderboard by construction. The module also has no database, filesystem, network or React code, and holds no module-level state.

It does not call the EBU or BridgeWebs. `parseUsebio` in `src/lib/ebu/client.ts` is an EBU web call, so it stays in the core with the other integrations. The deal helpers `dealerFor`, `toPbn`, `parsePbn` and `isCompleteDeal` live in the kernel (`src/model/deal.ts`) because the deal screens, socket handlers and database use them too. This module imports them.

The rules every module shares (import only through the entry, kernel imports only, no I/O) are in [`../README.md`](../README.md).

## Entry points

| Import                         | File                                 | Runs in            | Exports                                                                                                                                                                                               |
| ------------------------------ | ------------------------------------ | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@/modules/interchange`        | [`index.ts`](index.ts)               | Browser and server | `generatePbn`, `parsePbnFile`, type `ParsedPbnBoard`                                                                                                                                                  |
| `@/modules/interchange/usebio` | [`usebio/index.ts`](usebio/index.ts) | Server only        | `generateUsebioXml`, `buildUsebioData`, types `UsebioPairsData`, `UsebioSwissPairsData`, `UsebioSwissTeamsData`, `UsebioBoardComparisonTeamsData`, `UsebioField`, `UsebioRosterPair`, `TeamOccupancy` |

The main entry is browser-safe because the Import PBN page (`ImportDealsPage.tsx`) reads and parses the file in the browser, so the server never sees a file that fails to parse. The USEBIO entry is separate because `xmlbuilder2`, which writes the XML, does not load in the browser. Keeping the two apart stops a client bundle that imports `parsePbnFile` from pulling the XML library in.

`eslint.config.mjs` allows the core to import `@/modules/interchange/usebio` as a second entry (as it does `@/modules/movement-catalog/server`). Any other deep path is rejected.

## How it fits

```mermaid
flowchart LR
  subgraph Core
    S[usebio-service.ts<br/>readScoringInputs + scoreEvent]
    P[pbn-service.ts<br/>getAllDealHands]
  end
  S -- UsebioSnapshot --> B[buildUsebioData]
  B -- UsebioGameData --> G[generateUsebioXml]
  G -- XML string --> D1[GET /api/games/:id/usebio download]
  G --> D2[ebu-upload-service]
  G --> D3[bridgewebs-upload-service]
  P -- PbnData --> GP[generatePbn]
  GP -- PBN string --> D4[GET /api/games/:id/pbn download]
  GP --> D3
  F[PBN file in browser] --> PF[parsePbnFile]
  PF -- ParsedPbnBoard list --> I[deal-import-bulk socket handler]
```

### USEBIO export

[`src/services/export/usebio-service.ts`](../../services/export/usebio-service.ts) (`generateUsebio`) is the only caller. It:

1. reads the game with `readScoringInputs` and scores it with `scoreEvent`;
2. chooses the fields to write: for a multi-section game with a combined ranking, one pooled field with section-qualified pair numbers; otherwise one field per section;
3. builds the roster (`UsebioRosterPair[]`) from the seated pairs plus each split handover's stand-in pair, and reads seat occupancies for teams games (`TeamOccupancy[]`);
4. calls `buildUsebioData` with a `UsebioSnapshot` and passes the result to `generateUsebioXml`.

The XML string is used in three places:

- the download route `GET /api/games/[gameId]/usebio`, open to anyone once the game is finalised;
- `ebu-upload-service.ts`, which hands the XML to the EBU parser and then runs the player check and session submission;
- `bridgewebs-upload-service.ts`, which posts it as `data` alongside the PBN as `dealdata`.

**EBU numbers.** Outgoing socket and HTTP responses elsewhere strip `nationalId`, and the logger redacts it. The USEBIO file includes it on purpose, because the EBU needs it to credit players. The module does not fetch or filter it. Each `UsebioPlayer` carries `nationalId: string | null`, taken from the players table through the scoring participants, and `addPlayer` writes `NATIONAL_ID_NUMBER` when the value is non-empty. A player with no number is written with a name only.

### PBN export

[`src/services/export/pbn-service.ts`](../../services/export/pbn-service.ts) (`generatePbnExport`) reads every entered deal with `getAllDealHands` (a `Map<number, Deal>`) and calls `generatePbn` with the event name, date and club name (used as `Site`). The string is served by `GET /api/games/[gameId]/pbn` and is sent to BridgeWebs as the deal file.

### PBN import

`ImportDealsPage.tsx` calls `parsePbnFile` on the file text in the browser, shows the `errors`, and lets the director confirm the `boards`. The socket handler [`deal-import-bulk.handler.ts`](../../socket/handlers/deals/deal-import-bulk.handler.ts) receives the boards and re-validates every deal with `isCompleteDeal`. It does not import this module and trusts nothing the client parsed. `EnterDealsWizard.tsx` imports only the `ParsedPbnBoard` type.

## API

### PBN writing

```ts
generatePbn(data: PbnData): string
```

`PbnData` (in [`pbn/generate-pbn.ts`](pbn/generate-pbn.ts); the type is not exported from the entry) is `{ eventName: string; eventDate: string; site: string; deals: Map<number, Deal> }`. `eventDate` is any string `Date` can parse, normally the ISO date stored on the game.

- Output is one tag block per board, sorted by ascending board number, with one blank line between blocks and a trailing newline.
- Only boards present in `deals` are written. If `deals` is empty the result is `""`. The module does not decide whether an empty file should be served.
- Embedded double quotes in a tag value are escaped as `\"`. Backslashes are not escaped.
- It does not validate the deals. It writes whatever `toPbn` returns for the `Deal` it is given.
- It never throws for a bad date: `formatPbnDate` returns the raw input if it is not a date. `formatPbnDate` is exported from the file for its test but is not part of the entry.

```ts
import { generatePbn } from "@/modules/interchange";

const pbn = generatePbn({
  eventName: "Monday Pairs",
  eventDate: "2026-09-17T00:00:00.000Z",
  site: "Sample Club",
  deals: new Map([[1, deal]]),
});
```

The date is read from the stored `YYYY-MM-DD` text (`eventDateParts` in [`event-date.ts`](event-date.ts)), so it is the day the director entered whatever the box's time zone. Other text that `Date` can parse falls back to its local date. The same applies to the USEBIO `DATE`.

### PBN parsing

```ts
parsePbnFile(text: string): ParsedPbnFile
```

`ParsedPbnFile` is `{ boards: ParsedPbnBoard[]; errors: PbnFileError[] }`. The entry exports `ParsedPbnBoard` (`{ boardNumber: number; deal: Deal }`) only. `ParsedPbnFile` and `PbnFileError` are reachable by inference from `ReturnType<typeof parsePbnFile>`.

- Never throws. A bad game is reported in `errors`, and every other game still parses. The caller decides whether to import the good boards.
- `boards` is in file order and holds only complete, legal 52-card deals with a unique board number.
- `PbnFileError` is `{ gameIndex: number; boardNumber?: number; message: string }`. `gameIndex` is the 1-based position among the games that carry a `Board` or `Deal` tag. `boardNumber` is absent when the board number itself is the problem.
- Text with no `Board` or `Deal` tag produces `{ boards: [], errors: [] }`. The caller has to report an empty result itself.

```ts
import { parsePbnFile } from "@/modules/interchange";

const { boards, errors } = parsePbnFile(await file.text());
for (const e of errors) console.warn(`Game ${e.gameIndex}: ${e.message}`);
// boards: [{ boardNumber: 1, deal: { N: [...], E: [...], S: [...], W: [...] } }]
```

Error messages (from [`pbn/pbn-file.ts`](pbn/pbn-file.ts)):

| Message                                                    | Cause                                                                            |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `Game has no Board number`                                 | A `Deal` with no `Board` tag, in a file where other games do have board numbers. |
| `Invalid board number "<value>"`                           | `Board` is not a positive integer (for example `?` or `0`).                      |
| `Game has no Deal`                                         | A `Board` with no `Deal` tag.                                                    |
| `No deal given`                                            | `Deal` is empty or `?`.                                                          |
| `Deal is missing its dealer prefix (e.g. N:...)`           | No `X:` prefix.                                                                  |
| `Deal is incomplete (one or more hands are not given)`     | A whole hand is `-` or `?`.                                                      |
| `Board <n> appears more than once; the first one was used` | Duplicate board number. The first valid one wins.                                |
| a message from `parsePbn`                                  | Bad dealer letter, not four hands, bad card, or not a complete 52-card deal.     |
| `Deal could not be understood`                             | `parsePbn` threw something that is not an `Error` (defensive path).              |

### USEBIO writing

```ts
generateUsebioXml(data: UsebioGameData): string
buildUsebioData(snapshot: UsebioSnapshot): UsebioGameData
```

`generateUsebioXml` renders a document for one of four data shapes, chosen by the `kind` field. A `UsebioPairsData` with no `kind` is treated as `"MP_PAIRS"`. The output is pretty-printed with two-space indent. It throws only if `xmlbuilder2` does.

`buildUsebioData` chooses the data shape from `snapshot.format` (a `ScoringFormat`) and lays the scored event out in it:

| `format`                    | `kind`                   |
| --------------------------- | ------------------------ |
| `PAIRS_BOARD`               | `MP_PAIRS`               |
| `SWISS_PAIRS_VP`            | `SWISS_PAIRS`            |
| `TEAMS_VP`, `TEAMS_IMP_AGG` | `SWISS_TEAMS`            |
| `TEAMS_BAM`, `TEAMS_PAB`    | `BOARD_COMPARISON_TEAMS` |

```ts
import {
  buildUsebioData,
  generateUsebioXml,
} from "@/modules/interchange/usebio";

const xml = generateUsebioXml(
  buildUsebioData({
    format: score.classification.format,
    scoringType: game.scoringType,
    club: { name: club.name, clubNumber: club.clubNumber },
    eventName,
    eventDate,
    sectionName: "A",
    tournamentLevel,
    fields,
    pairs,
    teams,
    occupancies,
    lines: score.lines,
    pairsMatches: score.pairsMatches,
    teamMatches: score.teamMatches,
  }),
);
```

Key types:

- `UsebioSnapshot` ([`assemble-usebio.ts`](usebio/assemble-usebio.ts), not exported from the entry): everything `buildUsebioData` needs. It holds the format and scoring type, club, event name and date, default section name, tournament level, the `fields`, the pair and team rosters, the seat `occupancies`, and the scored `lines`, `pairsMatches` and `teamMatches`.
- `UsebioField`: one scored field written as one `SECTION`. It has `field` (the scoring label), `sectionId` (the `SECTION_ID`), `qualified` (write pair numbers with their section, for a pooled field), `standings` (an `OverallScore`) and an optional `directional: { ns, ew }` for a two-winner event.
- `UsebioRosterPair`: `{ id, seat, player1, player2 }`. `id` is the scored id its results carry (a stand-in's has `#<n>`). `seat` fixes the listed direction.
- `TeamOccupancy` ([`team-pairing.ts`](usebio/team-pairing.ts)): one seat occupancy as plain data (`id`, `seat`, `anchorId`, `boards`, `player1`, `player2`). `boards: null` means every board the seat plays. The set may be non-contiguous when a pair was substituted out and later came back (EBU §2.4.7).
- `UsebioPairsData`: board-pooled pairs (`boardResults`, `placings`, `winnerType`). `UsebioBoardResult` carries the contract score (`score`) and the line's matchpoints or IMPs (`lineScore`), both supplied by the caller.
- `UsebioSwissPairsData`: `pairs`, `matches` (each with VP and per-board traveller detail) and `ranking`.
- `UsebioSwissTeamsData`: `teams`, `matches`, `ranking`, and `matchScoringMethod` (`"VPS"` or `"IMPS"`, default `"VPS"`).
- `UsebioBoardComparisonTeamsData`: as Swiss Teams plus `scoring: "BAM" | "PAB"`, and board points in place of IMPs.
- `UsebioPlayer`, `UsebioClub`, `UsebioPair`, `UsebioTeam`, `UsebioTeamPair`, `UsebioTeamTravellerLine`, `UsebioPairPlacing`, `UsebioGameData`: supporting shapes in [`usebio-types.ts`](usebio/usebio-types.ts), reachable through the four exported data types.

Helpers that are not on the entry but are tested and used inside the module:

- `formatOutcomeForUsebio`, `formatContractCompact`, `formatLeadForUsebio` ([`format-contract.ts`](usebio/format-contract.ts)): convert an internal `BoardOutcome` and lead to USEBIO text.
- `buildTravellerLine`, `totalTricksFor` ([`traveller-line.ts`](usebio/traveller-line.ts)): the traveller-line fields for Swiss and teams boards.
- `buildTeamPairing` ([`team-pairing.ts`](usebio/team-pairing.ts)): each team's partnerships and the board-to-partnership lookup.

## Formats

### PBN written

One block per board:

```
[Event "Monday Pairs"]
[Site "Sample Club"]
[Date "2026.09.17"]
[Board "1"]
[West ""]
[North ""]
[East ""]
[South ""]
[Dealer "N"]
[Vulnerable "None"]
[Deal "N:AKJ.Q982.T743.65 432.AK.AKQJ.T982 T98.JT74.65.AKQJ Q765.653.982.743"]
```

- Tags written, in this order: `Event`, `Site`, `Date`, `Board`, `West`, `North`, `East`, `South` (all four empty), `Dealer`, `Vulnerable`, `Deal`.
- `Dealer` is the board's dealer (`dealerFor`), the same seat as the `Deal` prefix. `Vulnerable` comes from `getVulnerability(boardNumber)` in the kernel (`src/model/vulnerability.ts`, the same cycle scoring uses), written with the PBN standard's words: `None`, `NS`, `EW` or `All` (the kernel's `Both` becomes `All`). Both follow the standard 16-board cycle.
- Deal notation: `<dealer>:<hand> <hand> <hand> <hand>`, hands listed clockwise from the dealer. Each hand is `spades.hearts.diamonds.clubs`, ranks high to low, with `T` for ten and an empty segment for a void.
- The dealer comes from `dealerFor(boardNumber)` in the kernel: boards 1, 2, 3, 4 are N, E, S, W, repeating every four boards. Board 5 is North again.
- The date is `YYYY.MM.DD`.

### PBN read

Per game, only `Board` and `Deal` are used. All other tags, the auction and play sections, and `{...}` diagrams are skipped.

Tolerated input:

- a UTF-8 byte order mark and CRLF or CR line endings;
- `%` escape lines (such as `% PBN 2.1`) and `;` line comments;
- `{...}` comments, which may span blank lines and are not nested;
- several tag pairs on one line, and a tag pair split across lines;
- escaped characters inside a tag string (`\"` and `\\`);
- games separated by blank lines (a line holding only spaces or tabs counts), or, failing that, by a second `Board` or `Deal` tag in the same block;
- a tag repeated within one game: the first value wins;
- a `-` used for a void suit, normalised to an empty segment;
- any dealer letter in the `Deal` prefix. The hands are stored by absolute seat, so the prefix only fixes which seat the first hand belongs to.

A file where no game has a usable `Board` tag (typical of dealing-machine output) is numbered 1, 2, 3 and so on in file order. If at least one game has a valid `Board`, a game without one is an error.

Games with neither `Board` nor `Deal` are ignored silently. `Dealer` and `Vulnerable` tags are ignored on input. The imported deal is stored by absolute seat, and the dealer and vulnerability are derived from the board number wherever they are needed later.

### USEBIO written

Every file starts with `<?xml version="1.0" encoding="iso-8859-1"?>`, the DOCTYPE `<!DOCTYPE USEBIO SYSTEM "http://www.ebu.co.uk/usebio/usebio_v1_2.dtd">`, and `<USEBIO Version="1.2">`. It holds a `CLUB` (`CLUB_NAME`, `CLUB_ID_NUMBER`) and an `EVENT` with an `EVENT_TYPE` attribute.

The file is pure ASCII. `serialise` writes every non-ASCII character as an XML character reference (`Renée` becomes `Ren&#233;e`, a curly apostrophe `&#8217;`). The declaration says ISO-8859-1, but the download and both uploads send the text as UTF-8; ASCII reads the same under either, so names with accents arrive intact, and every XML reader turns the references back into the characters. A file whose names are all plain ASCII is unchanged by this.

The `EVENT` header also carries, for every kind: `EVENT_DESCRIPTION`, `DATE` (`DD/MM/YYYY`; an unparseable date is written as given), `MASTER_POINT_SCALE`, `MASTER_POINT_TYPE` and `P2P_CHARGE_RATE` (from `masterPointFieldsFor(tournamentLevel)` in the kernel; a missing level uses the default, `NORMAL_CLUB`), `SESSION_COUNT` (always 1), `SECTION_COUNT`, `BOARDS_PLAYED` and `WINNER_TYPE`. One `SESSION` (`SESSION_ID="1"`) wraps one `SECTION` per entry in `sections`. With no `sections`, or an empty list, there is a single `SECTION` named `sectionName` (default `A`).

| Event                        | `EVENT_TYPE`  | Scoring elements in `EVENT`                                        | Other `EVENT` elements         |
| ---------------------------- | ------------- | ------------------------------------------------------------------ | ------------------------------ |
| Pairs (MP, Cross-IMP)        | `PAIRS`       | `BOARD_SCORING_METHOD`                                             | `PAIRS`, `EW_PAIRS`            |
| Swiss Pairs                  | `SWISS_PAIRS` | `MATCH_SCORING_METHOD` = `VPS`                                     | `PAIRS`, `EW_PAIRS`            |
| Swiss Teams, aggregate IMPs  | `SWISS_TEAMS` | `MATCH_SCORING_METHOD` = `VPS` or `IMPS`                           | `TEAM_PAIRING_AVAILABLE` = `Y` |
| Board-a-Match, Point-a-Board | `TEAMS`       | `BOARD_SCORING_METHOD` and `MATCH_SCORING_METHOD` = `BAM` or `PAB` | `TEAM_PAIRING_AVAILABLE` = `Y` |

`BOARD_SCORING_METHOD` for pairs comes from the game's scoring type: `MP` is `MATCH_POINTS`, `XIMP` is `CROSS_IMPS`, `IMP` is `IMPS`, `IMP_VP` is `BUTLER`, `BAM` and `PAB` are written as such.

#### Pairs (board-pooled, `MP_PAIRS`)

- `PARTICIPANTS` holds a `PAIR` per pair: `PAIR_NUMBER`, `DIRECTION` (`NS` or `EW`, from where the pair started), the inline placing, then two `PLAYER` blocks (`PLAYER_NAME` as `first last`, optional `NATIONAL_ID_NUMBER`).
- The inline placing is `PERCENTAGE` for matchpoints (two decimals) or `AVERAGE_SCORE` for Cross-IMPs (average cross-IMPs per board, two decimals), then `PLACE`. A pair with no placing gets neither. A matchpoint pair with no comparable board (a top of 0) is placed at 50.00%, as on the leaderboard.
- Then one `BOARD` per board number, ascending, with a `BOARD_NUMBER` and one `TRAVELLER_LINE` per result: `NS_PAIR_NUMBER`, `EW_PAIR_NUMBER`, `CONTRACT`, `PLAYED_BY`, `LEAD`, `TRICKS`, `SCORE`, then the per-line figures.
- `CONTRACT` is the compact form: `3NT`, `4Sx`, `3NTxx`, `PASS`. `TRICKS` is the total tricks the declaring side took (6 + level + result delta). `SCORE` is the contract score from North/South's side; `null` is written as `0`.
- The per-line figures are named by the scoring type: `NS_MATCH_POINTS` / `EW_MATCH_POINTS` for `MP` (and, as a fallback, `BAM` and `PAB`), `NS_CROSS_IMP_POINTS` / `EW_CROSS_IMP_POINTS` for `XIMP`, `NS_AGGREGATE_POINTS` for `IMP`, `NS_BUTLER_POINTS` for `IMP_VP`. They are written only when the result has a `lineScore`.
- Dealt cards (`HAND`, `VULNERABILITY`) are never written. Deals go in the PBN file, and BridgeWebs takes both files.
- `WINNER_TYPE` is `1`, or `2` when any field is `directional`. A two-winner Mitchell places each pair within its own direction: the `ranked` list is the NS ranking followed by the EW ranking, so the same `PLACE` value can appear once in each direction.

#### Swiss Pairs

- `PAIR` blocks carry `TOTAL_SCORE` (total Victory Points) and `PLACE`. Pair numbers are the app's scored ids, not section-stripped.
- One `MATCH` per round and table pairing: `ROUND_NUMBER`, `NS_PAIR_NUMBER`, `EW_PAIR_NUMBER`, `NS_SCORE`, `EW_SCORE` (match VP), then a `BOARD` per board with a single `TRAVELLER_LINE` (`CONTRACT`, `PLAYED_BY`, `LEAD`, `TRICKS`, `SCORE`). The pair numbers are not repeated on the lines.
- A pair is listed if it is ranked or played a match in the section.

#### Swiss Teams and aggregate IMPs

- `TEAM` elements have `TEAM_ID` and `TEAM_NAME` attributes, `TOTAL_SCORE` and `PLACE`, and one `PAIR` per partnership (`PAIR_NUMBER`, two `PLAYER`s). Team numbers are `1..N` in roster order. A team is listed in a section if it is ranked there or played a match there.
- Partnership numbers are the app's scored ids: the starting pair is the bare seat (`1NS`), a stand-in is the seat plus its occupancy id (`1NS#7`). The section prefix is dropped unless the teams span more than one section. A pair that returns after a substitute keeps its original number and adds no player.
- Starting pairs are listed first (NS then EW), then substitutes.
- One `MATCH` per round: `ROUND_NUMBER`, `TEAM`, `OPPOSING_TEAM`, `START_BOARD_NUMBER`, `END_BOARD_NUMBER`, `TEAM_SCORE`, `OPPOSING_TEAM_SCORE`. Each `BOARD` has `EVENT_TYPE="SWISS_TEAMS"`, `BOARD_NUMBER`, `IMPS` (net, from the primary team's side) and a `TRAVELLER_LINE` for each room played.
- A teams `TRAVELLER_LINE` starts with `DIRECTION` (the side the primary team sat), then `NS_PAIR_NUMBER` and `EW_PAIR_NUMBER` (omitted if the seat has no occupant), then the five shared detail elements. The pair numbers say which partnership played the board, which matters after a handover. A room played the wrong way round has its two pair numbers swapped.
- With `matchScoringMethod: "IMPS"` (aggregate IMPs) `TEAM_SCORE` and `TOTAL_SCORE` are IMPs, and the ranking is on total IMPs. Otherwise they are Victory Points.
- A team with a bye gets its 12 VP (the White Book's AVE+) in `TOTAL_SCORE`, but the bye round writes no `MATCH`, because there is no opponent.

#### Board-a-Match and Point-a-Board

Same layout as Swiss Teams, with `EVENT_TYPE="TEAMS"` on both the event and each `BOARD`. A board carries `TEAM_POINTS` and `OPPOSING_TEAM_POINTS` instead of `IMPS`. Board-a-Match scores a board 1, 0.5 or 0; Point-a-Board scores 2, 1 or 0. `TEAM_SCORE` is the points won across the match, and `TOTAL_SCORE` is total points won. A board with no comparison gives `0` for both teams.

#### Sections and the combined ranking

The module does not decide how sections are grouped. The caller passes `fields`, and each becomes one `SECTION`.

- Without a combined ranking, there is one `SECTION` per section, and board-pooled pairs use section-local numbers (`1NS`).
- With a combined ranking (a multi-section game scored as one field), the caller passes a single field with `qualified: true`. The file has one `SECTION` and pair numbers keep their section (`A1NS`).
- Swiss pair ids and team numbers are the same either way.
- **Not yet confirmed:** how BridgeWebs reads a pooled multi-section file. The single combined `SECTION` follows the leaderboard, but it has not been checked against a real BridgeWebs upload. If BridgeWebs mishandles it, the fallback is one `SECTION` per section even with a combined ranking.

#### Handed-over seats

The caller's roster includes each stand-in pair under its own scored id. In pairs files the stand-in gets its own `PAIR` block if it has results. In Swiss Pairs files it also appears in matches but not in the placings, as on the leaderboard. In teams files the stand-in is a further `PAIR` under its team.

#### Players who played no board, and boards not played

- A pair appears in a pairs section only if it has at least one scored line in that field. A Swiss pair or a team appears if it is ranked or in a match. A pair that withdrew with all its boards removed is therefore absent.
- A ranked pair with no entry in `placings` is still listed, without `PERCENTAGE` or `PLACE`.
- The `lines` and `matches` it is given decide which boards are written. The scoring run leaves boards not played out of `lines` before the module sees them.
- A line whose outcome is `NP` and was passed in anyway is written with empty `CONTRACT`, `PLAYED_BY`, `LEAD` and `TRICKS`, `SCORE` `0`, and no per-line figures unless a `lineScore` is given.
- A director-assigned line (artificial adjusted score such as `A60/40`, or weighted) writes empty contract fields and `SCORE` `0`, but still writes its `lineScore`. A pass-out is `CONTRACT` `PASS` with no declarer.
- A board in a Swiss or teams match with no recorded outcome for a room is written as `NP`.

## Internals

- [`index.ts`](index.ts): the browser-safe entry (PBN).
- [`pbn/generate-pbn.ts`](pbn/generate-pbn.ts): `generatePbn`, `formatPbnDate`, tag formatting and escaping.
- [`event-date.ts`](event-date.ts): `eventDateParts`, the year, month and day of the stored event date, shared by the PBN and USEBIO writers.
- [`pbn/pbn-file.ts`](pbn/pbn-file.ts): `parsePbnFile`, the game scanner (comments, escapes, tag pairs), board number and deal normalisation.
- [`usebio/index.ts`](usebio/index.ts): the server-side entry.
- [`usebio/usebio-types.ts`](usebio/usebio-types.ts): the input types for each event kind.
- [`usebio/generate-usebio.ts`](usebio/generate-usebio.ts): `generateUsebioXml` and one writer per kind built on `xmlbuilder2` (prolog, DOCTYPE, EVENT header, sections, participants, boards and matches).
- [`usebio/assemble-usebio.ts`](usebio/assemble-usebio.ts): `buildUsebioData`, `UsebioSnapshot` and the layout for each format: which pairs and teams are listed, placings, section pair numbers, match and board data.
- [`usebio/format-contract.ts`](usebio/format-contract.ts): `BoardOutcome` to USEBIO contract, declarer, result and lead text.
- [`usebio/traveller-line.ts`](usebio/traveller-line.ts): `buildTravellerLine` and `totalTricksFor` for Swiss and teams traveller lines.
- [`usebio/team-pairing.ts`](usebio/team-pairing.ts): `buildTeamPairing`, each team's partnerships, and the board to partnership lookup.

## Tests

Tests sit next to their source and run in the `unit-node` project:

```bash
npx vitest --project unit-node run src/modules/interchange
```

| File                                                                                                                                                                                 | Covers                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| [`pbn/generate-pbn.test.ts`](pbn/generate-pbn.test.ts)                                                                                                                               | Tag layout, ordering, skipped boards, quote escaping, dates.                                             |
| [`pbn/pbn-file.test.ts`](pbn/pbn-file.test.ts), [`pbn-file-non-error.test.ts`](pbn/pbn-file-non-error.test.ts)                                                                       | Every tolerated quirk and error message. The second file covers the non-`Error` throw path.              |
| [`usebio/generate-usebio.test.ts`](usebio/generate-usebio.test.ts)                                                                                                                   | The XML for each kind: prolog and DOCTYPE, header, sections, participants, lines, scoring element names. |
| [`usebio/assemble-usebio.test.ts`](usebio/assemble-usebio.test.ts)                                                                                                                   | The layout for each format, two-winner events, pooled and per-section fields, stand-ins.                 |
| [`usebio/format-contract.test.ts`](usebio/format-contract.test.ts), [`traveller-line.test.ts`](usebio/traveller-line.test.ts), [`team-pairing.test.ts`](usebio/team-pairing.test.ts) | The helpers, including substituted and returning pairs.                                                  |

The tests build their data by hand. They do not validate against the DTD, and the repository does not hold the DTD. Check the output against the EBU's `usebio_v1_2.dtd` with an external validator whenever the XML layout changes.

The core side is tested elsewhere: `src/services/export/usebio-service.int.test.ts` runs the real read, rulings and scoring through to XML, and `src/services/export/pbn-service.test.ts`, `ebu-upload-service.test.ts` and `bridgewebs-upload-service.test.ts` cover the callers.

The coverage gate requires 100% statements, branches, functions and lines (`npm run coverage`). Unreachable defensive branches are marked `/* v8 ignore … -- <reason> */` and each one states why.

Journeys in `tests/journeys/` that exercise the files through the app: `deal-entry.journey.ts` (includes the PBN file import), `finalise-export.journey.ts` (both downloads), `ebu-upload.journey.ts` and `bridgewebs-upload.journey.ts`. The upload journeys use mocks for the outside services.

## Changing this module

- **Keep it scoring-free.** If a number is missing from a file, add it to the scoring output (`EventScore` and the kernel types in `src/model/event-detail.ts`) and pass it in. Do not compute it here.
- **Keep the files valid against the USEBIO 1.2 DTD.** The EBU and BridgeWebs both parse these files. Element names and order matter. For example, the DTD defines `NS_CROSS_IMP_POINTS`, not `NS_IMPS`. Validate any layout change against the DTD.
- **Keep the main entry browser-safe.** Do not import `xmlbuilder2` or anything from `usebio/` into `pbn/` or `index.ts`. Do not add anything to the main entry that reads files or the database.
- **Do not add a module-level cache.** The module holds no state.
- **Update the core callers.** A new event format needs an entry in the `buildUsebioData` switch and a `UsebioSnapshot` change, a new field in `usebio-service.ts`, and a check that `ebu-upload-service.ts` (EBU parser) and `bridgewebs-upload-service.ts` still accept the file. The ESLint `moduleBlock("interchange")` keeps the module to kernel imports.
- **Check a real upload.** The EBU and BridgeWebs upload journeys use mocks. After a layout change, upload one real event to each and check the published result before relying on it.
- **Regenerate the samples.** `npm run usebio-samples` writes `mp-pairs.xml`, `swiss-pairs.xml` and `swiss-teams.xml` to `./usebio-samples/`. `npm run pbn-samples` writes a PBN file to `./pbn-samples/`. Both directories are gitignored. They are hand-built, self-contained inputs for running an external validator or reader. They do not cover Cross-IMP, two-winner, board-comparison or multi-section files, so check those with a test-built `UsebioGameData`.
- **PBN changes** also affect the BridgeWebs upload (`dealdata`) and the download route. The Import PBN page and `deal-import-bulk.handler.ts` consume `ParsedPbnBoard` and its error text.
