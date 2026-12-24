import { outcomeToScore } from "@/modules/scoring/traveller/common";
import type { SwissPairsMatchDetail } from "@/modules/scoring/swiss/swiss-vp-overall";
import type { TeamMatchDetail } from "@/modules/scoring/swiss/match-detail";
import type {
  PairsMatchResult,
  RoomResult,
  TeamMatchResult,
} from "@/model/event-detail";
import type { Card } from "@/model/common";
import type { ResultRow } from "@/model/result-row";
import type { DetailSink } from "./types";

/**
 * The per-room and per-match records a scoring run keeps besides the
 * standings (traveller rooms, Swiss Pairs and teams matches), for the USEBIO
 * export and the match views.
 */

/** One ruled row as a traveller shows it. */
export function roomOf(row: ResultRow): RoomResult {
  const outcome = row.directorOverrideResult ?? row.confirmedResult;
  return {
    section: row.section,
    roundNumber: row.roundNumber,
    tableNumber: row.tableNumber,
    boardNumber: row.boardNumber,
    ns: row.ns,
    ew: row.ew,
    outcome,
    lead: (row.directorOverrideLead ?? row.confirmedLead) as Card | null,
    nsScore: outcome != null ? outcomeToScore(row.boardNumber, outcome) : null,
    seatsSwapped: row.seatsSwapped,
  };
}

export function pairsMatchResult(
  field: string,
  m: SwissPairsMatchDetail<ResultRow>,
): PairsMatchResult {
  return {
    field,
    // A match's rows are all in its round's section.
    /* v8 ignore next -- every scored match has at least one board row */
    section: m.rows[0]?.section ?? field,
    round: m.round,
    ns: m.nsId,
    ew: m.ewId,
    nsVp: m.nsVp,
    ewVp: m.ewVp,
    boards: m.rows.map(roomOf),
  };
}

function teamMatchResult(
  field: string,
  m: TeamMatchDetail<ResultRow>,
): TeamMatchResult {
  return {
    field,
    section: m.section,
    round: m.round,
    triple: m.triple,
    home: m.home,
    opponent: m.opponent,
    boards: m.boards.map((b) => ({
      boardNumber: b.boardNumber,
      home: b.home,
      homeRoom: b.homeRow ? roomOf(b.homeRow) : null,
      awayRoom: b.awayRow ? roomOf(b.awayRow) : null,
    })),
    homeScore: m.homeScore,
    opponentScore: m.opponentScore,
    boardsPlayed: m.boardsPlayed,
    void: m.void,
  };
}

/** Collect a teams scorer's matches into the sink, tagged with the field. */
export function teamMatchesInto(sink: DetailSink, field: string) {
  const matches: TeamMatchDetail<ResultRow>[] = [];
  return {
    matches,
    flush: () =>
      sink.teamMatches.push(...matches.map((m) => teamMatchResult(field, m))),
  };
}
