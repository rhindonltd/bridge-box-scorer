import { groupBy } from "@/model/group-by";
import { formatUpToTwoDecimals } from "@/model/decimals";
import { eventDateParts } from "@/modules/interchange/event-date";
import { create } from "xmlbuilder2";
import {
  formatOutcomeForUsebio,
  formatContractCompact,
  formatLeadForUsebio,
  isAssignedOutcome,
} from "./format-contract";
import { totalTricksFor } from "./traveller-line";
import { BoardOutcome } from "@/model/score";
import { Card } from "@/model/common";
import { ScoringType, TournamentLevel } from "@/model/game-types";
import { masterPointFieldsFor } from "@/model/tournament-level";
import type {
  UsebioClub,
  UsebioPlayer,
  UsebioPair,
  UsebioBoardResult,
  UsebioPairPlacing,
  UsebioPairsData,
  UsebioGameData,
  UsebioSwissPairsMatch,
  UsebioVpRankEntry,
  UsebioSwissPairsData,
  UsebioTeamPair,
  UsebioTeam,
  UsebioTeamTravellerLine,
  UsebioSwissTeamsMatch,
  UsebioSwissTeamsData,
  UsebioBoardComparisonMatch,
  UsebioBoardComparisonRankEntry,
  UsebioBoardComparisonTeamsData,
} from "./usebio-types";

/**
 * USEBIO 1.2 XML Generator
 *
 * Generates a valid USEBIO 1.2 XML file from game data using xmlbuilder2.
 * Reference: https://usebio.org/documentation/usebio-1.2.pdf
 */

/* ============================================================
   SCORING TYPE MAPPING
============================================================ */

const SCORING_TYPE_MAP: Record<ScoringType, string> = {
  MP: "MATCH_POINTS",
  // Aggregate teams IMPs: the match score is a summation of International Match
  // Points, which USEBIO tags IMPS.
  IMP: "IMPS",
  // Teams IMPs converted to Victory Points per round (Butler/datum style).
  IMP_VP: "BUTLER",
  XIMP: "CROSS_IMPS",
  BAM: "BAM",
  PAB: "PAB",
};

/* ============================================================
   GENERATOR
============================================================ */

/**
 * Render a USEBIO 1.2 document for any supported event kind. Dispatches on the
 * data's `kind` discriminator (a missing `kind` is treated as MP_PAIRS so
 * existing callers are unaffected).
 */
export function generateUsebioXml(data: UsebioGameData): string {
  switch (data.kind) {
    case "SWISS_PAIRS":
      return generateSwissPairsXml(data);
    case "SWISS_TEAMS":
      return generateSwissTeamsXml(data);
    case "BOARD_COMPARISON_TEAMS":
      return generateBoardComparisonTeamsXml(data);
    case "MP_PAIRS":
    case undefined:
      return generateMpPairsXml(data);
  }
}

/**
 * Create the shared document root: `<USEBIO Version="1.2">` with the CLUB
 * block, returning the `<EVENT>` element (with the given EVENT_TYPE) and the
 * document so the caller can finish it.
 */
function startUsebioDoc(
  club: UsebioClub,
  eventType: string,
): {
  doc: ReturnType<typeof create>;
  event: ReturnType<ReturnType<typeof create>["ele"]>;
} {
  // Real USEBIO files declare the DTD and use the iso-8859-1 prolog.
  const doc = create({ version: "1.0", encoding: "iso-8859-1" });
  doc.dtd({
    name: "USEBIO",
    sysID: "http://www.ebu.co.uk/usebio/usebio_v1_2.dtd",
  });
  const root = doc.ele("USEBIO", { Version: "1.2" });

  const clubEl = root.ele("CLUB");
  clubEl.ele("CLUB_NAME").txt(club.name);
  clubEl.ele("CLUB_ID_NUMBER").txt(club.clubNumber);

  const event = root.ele("EVENT", { EVENT_TYPE: eventType });
  return { doc, event };
}

/**
 * Append the EBU masterpoint/charge EVENT fields derived from the game's
 * tournament level: `<MASTER_POINT_SCALE>`, `<MASTER_POINT_TYPE>` and
 * `<P2P_CHARGE_RATE>`. The EBU reads these to set the charge rate and decide
 * which Master Points / NGS updates to award. Emitted for every event kind so
 * all exported files are consistent; a missing level falls back to the default
 * (NORMAL_CLUB).
 */
function appendMasterPointFields(
  event: ReturnType<ReturnType<typeof create>["ele"]>,
  tournamentLevel: TournamentLevel | undefined,
): void {
  const { masterPointScale, masterPointType, p2pChargeRate } =
    masterPointFieldsFor(tournamentLevel);
  event.ele("MASTER_POINT_SCALE").txt(masterPointScale);
  event.ele("MASTER_POINT_TYPE").txt(masterPointType);
  event.ele("P2P_CHARGE_RATE").txt(p2pChargeRate);
}

/**
 * The SECTIONs a Swiss or teams file is written in, each with a test for
 * whether a pair, team or match (by its section) belongs to it. With no
 * section list everything goes in one SECTION named after the event's section,
 * as a single-section file always has.
 */
function sectionPlan(data: {
  sections?: string[];
  sectionName: string;
}): { id: string; has: (section: string | undefined) => boolean }[] {
  if (!data.sections || data.sections.length === 0) {
    return [{ id: data.sectionName || "A", has: () => true }];
  }
  return data.sections.map((id) => ({
    id,
    has: (section: string | undefined) => section === id,
  }));
}

/* ============================================================
   MP / XIMP PAIRS
============================================================ */

function generateMpPairsXml(data: UsebioPairsData): string {
  const { doc, event } = startUsebioDoc(data.club, "PAIRS");

  // The ordered sections to emit, one <SECTION> each. Fall back to the single
  // default section when no explicit list is supplied (original behaviour).
  const sectionIds =
    data.sections && data.sections.length > 0
      ? data.sections
      : [data.sectionName || "A"];
  const defaultSection = data.sectionName || "A";

  const ewPairs = data.pairs.filter((p) => p.direction === "E").length;

  // EVENT header.
  event
    .ele("BOARD_SCORING_METHOD")
    .txt(SCORING_TYPE_MAP[data.scoringType] ?? "MATCH_POINTS");
  event.ele("EVENT_DESCRIPTION").txt(data.eventName);
  event.ele("DATE").txt(formatDate(data.eventDate));
  appendMasterPointFields(event, data.tournamentLevel);
  event.ele("SESSION_COUNT").txt("1");
  event.ele("SECTION_COUNT").txt(String(sectionIds.length));
  event.ele("PAIRS").txt(String(data.pairs.length));
  event.ele("BOARDS_PLAYED").txt(String(data.boards));
  // 1: one ranking across all pairs; 2: North/South and East/West separately.
  event.ele("WINNER_TYPE").txt(String(data.winnerType ?? 1));
  event.ele("EW_PAIRS").txt(String(ewPairs));

  // One SESSION wraps all sections; each section is a separate <SECTION> with
  // its own participants, boards and placings.
  const session = event.ele("SESSION", { SESSION_ID: "1" });

  for (const sectionId of sectionIds) {
    const inSection = (section: string | undefined) =>
      (section ?? defaultSection) === sectionId;
    const section = session.ele("SECTION", { SECTION_ID: sectionId });
    appendSectionContent(
      section,
      data.scoringType,
      data.pairs.filter((p) => inSection(p.section)),
      data.boardResults.filter((r) => inSection(r.section)),
      data.placings.filter((p) => p.section === sectionId),
    );
  }

  return serialise(doc);
}

/**
 * Populate a single `<SECTION>` with its PARTICIPANTS (each pair carrying its
 * inline placing) and its BOARD/TRAVELLER_LINE elements, from the section's
 * already-scored results and placings.
 */
function appendSectionContent(
  section: ReturnType<ReturnType<typeof create>["ele"]>,
  scoringType: ScoringType,
  pairs: UsebioPair[],
  boardResults: UsebioBoardResult[],
  placings: UsebioPairPlacing[],
): void {
  // Placings per pair (inline on each PAIR, USEBIO-style) rather than a
  // separate RANKING block. A pair with no placing (without standing, or no
  // scored board) stays a PARTICIPANT with no PERCENTAGE/PLACE.
  const rankByPair = new Map(placings.map((r) => [r.pairNumber, r]));

  // PARTICIPANTS — each pair carries its placing inline.
  const participants = section.ele("PARTICIPANTS");
  for (const pair of pairs) {
    const dir = pair.direction === "N" ? "NS" : "EW";
    const pairEl = participants.ele("PAIR");
    pairEl.ele("PAIR_NUMBER").txt(pair.pairNumber);
    pairEl.ele("DIRECTION").txt(dir);

    const rank = rankByPair.get(pair.pairNumber);
    if (rank) {
      if (rank.percentage !== undefined) {
        pairEl.ele("PERCENTAGE").txt(rank.percentage);
      }
      if (rank.averageScore !== undefined) {
        pairEl.ele("AVERAGE_SCORE").txt(rank.averageScore);
      }
      pairEl.ele("PLACE").txt(String(rank.place));
    }

    addPlayer(pairEl, pair.player1);
    addPlayer(pairEl, pair.player2);
  }

  // BOARD elements (one per board number), each with its TRAVELLER_LINEs.
  const boardGroups = groupBy(boardResults, (r) => r.board);
  const boardNumbers = [...boardGroups.keys()].sort((a, b) => a - b);

  for (const boardNum of boardNumbers) {
    const boardEl = section.ele("BOARD");
    boardEl.ele("BOARD_NUMBER").txt(String(boardNum));

    // Note: the dealt cards (HAND / VULNERABILITY) are intentionally NOT emitted
    // here. Deal information is exported separately as a PBN file; the USEBIO
    // file carries only players and results (BridgeWebs takes both files).

    for (const result of boardGroups.get(boardNum)!) {
      const lineEl = boardEl.ele("TRAVELLER_LINE");
      lineEl.ele("NS_PAIR_NUMBER").txt(result.nsPairNumber);
      lineEl.ele("EW_PAIR_NUMBER").txt(result.ewPairNumber);

      if (isAssignedOutcome(result.outcome)) {
        // A director-assigned line (artificial adjusted or weighted assigned)
        // has no single played contract to report.
        lineEl.ele("CONTRACT").txt("");
        lineEl.ele("PLAYED_BY").txt("");
        lineEl.ele("LEAD").txt("");
        lineEl.ele("TRICKS").txt("");
        lineEl.ele("SCORE").txt("0");
      } else {
        lineEl.ele("CONTRACT").txt(formatContractCompact(result.outcome));
        lineEl
          .ele("PLAYED_BY")
          .txt(formatOutcomeForUsebio(result.outcome).declarer);
        lineEl.ele("LEAD").txt(formatLeadForUsebio(result.lead));
        lineEl.ele("TRICKS").txt(totalTricksFor(result.outcome));
        lineEl.ele("SCORE").txt(String(result.score ?? 0));
      }

      if (result.lineScore) {
        appendLineScore(lineEl, scoringType, result.lineScore);
      }
    }
  }
}

/* ============================================================
   SWISS PAIRS
============================================================ */

function generateSwissPairsXml(data: UsebioSwissPairsData): string {
  const { doc, event } = startUsebioDoc(data.club, "SWISS_PAIRS");

  const ewPairs = data.pairs.filter((p) => p.direction === "E").length;

  // EVENT header.
  event.ele("MATCH_SCORING_METHOD").txt("VPS");
  event.ele("EVENT_DESCRIPTION").txt(data.eventName);
  event.ele("DATE").txt(formatDate(data.eventDate));
  appendMasterPointFields(event, data.tournamentLevel);
  const plan = sectionPlan(data);
  event.ele("SESSION_COUNT").txt("1");
  event.ele("SECTION_COUNT").txt(String(plan.length));
  event.ele("PAIRS").txt(String(data.pairs.length));
  event.ele("BOARDS_PLAYED").txt(String(data.boards));
  event.ele("WINNER_TYPE").txt("1");
  event.ele("EW_PAIRS").txt(String(ewPairs));

  const session = event.ele("SESSION", { SESSION_ID: "1" });
  const rankByPair = new Map(data.ranking.map((r) => [r.number, r]));
  for (const { id, has } of plan) {
    appendSwissPairsSection(
      session.ele("SECTION", { SECTION_ID: id }),
      data.pairs.filter((p) => has(p.section)),
      data.matches.filter((m) => has(m.section)),
      rankByPair,
    );
  }

  return serialise(doc);
}

/** One Swiss Pairs SECTION: its pairs with inline placings, then its matches. */
function appendSwissPairsSection(
  section: ReturnType<ReturnType<typeof create>["ele"]>,
  pairs: UsebioPair[],
  matches: UsebioSwissPairsMatch[],
  rankByPair: Map<string, UsebioVpRankEntry>,
): void {
  const participants = section.ele("PARTICIPANTS");
  for (const pair of pairs) {
    const dir = pair.direction === "N" ? "NS" : "EW";
    const pairEl = participants.ele("PAIR");
    pairEl.ele("PAIR_NUMBER").txt(pair.pairNumber);
    pairEl.ele("DIRECTION").txt(dir);

    const rank = rankByPair.get(pair.pairNumber);
    if (rank) {
      pairEl.ele("TOTAL_SCORE").txt(String(rank.totalVP));
      pairEl.ele("PLACE").txt(String(rank.place));
    }

    addPlayer(pairEl, pair.player1);
    addPlayer(pairEl, pair.player2);
  }

  // One MATCH per round/table pairing. Pair numbers live at the match level, so
  // the nested traveller lines do not repeat them.
  for (const match of matches) {
    const matchEl = section.ele("MATCH");
    matchEl.ele("ROUND_NUMBER").txt(String(match.round));
    matchEl.ele("NS_PAIR_NUMBER").txt(match.nsPairNumber);
    matchEl.ele("EW_PAIR_NUMBER").txt(match.ewPairNumber);
    matchEl.ele("NS_SCORE").txt(String(match.nsScore));
    matchEl.ele("EW_SCORE").txt(String(match.ewScore));

    for (const board of match.boards) {
      const boardEl = matchEl.ele("BOARD");
      boardEl.ele("BOARD_NUMBER").txt(String(board.boardNumber));
      const line = boardEl.ele("TRAVELLER_LINE");
      appendTravellerDetail(line, board);
    }
  }
}

/* ============================================================
   SWISS TEAMS
============================================================ */

function generateSwissTeamsXml(data: UsebioSwissTeamsData): string {
  const { doc, event } = startUsebioDoc(data.club, "SWISS_TEAMS");

  // EVENT header. A Swiss Teams file scores each match to Victory Points (VPS);
  // an aggregate-IMP teams file scores each match by its net IMP margin (IMPS)
  // and ranks on total IMPs. The per-match TEAM_SCORE and TOTAL_SCORE carry
  // whichever unit this method names.
  event.ele("MATCH_SCORING_METHOD").txt(data.matchScoringMethod ?? "VPS");
  event.ele("EVENT_DESCRIPTION").txt(data.eventName);
  event.ele("DATE").txt(formatDate(data.eventDate));
  appendMasterPointFields(event, data.tournamentLevel);
  const plan = sectionPlan(data);
  event.ele("SESSION_COUNT").txt("1");
  event.ele("SECTION_COUNT").txt(String(plan.length));
  event.ele("BOARDS_PLAYED").txt(String(data.boards));
  event.ele("WINNER_TYPE").txt("1");
  // Each team declares its partnerships as <PAIR> blocks (not just a flat
  // player list), and board results are tagged with pair numbers.
  event.ele("TEAM_PAIRING_AVAILABLE").txt("Y");

  const session = event.ele("SESSION", { SESSION_ID: "1" });
  const rankByTeam = new Map(data.ranking.map((r) => [r.number, r]));
  for (const { id, has } of plan) {
    appendSwissTeamsSection(
      session.ele("SECTION", { SECTION_ID: id }),
      data.teams.filter((t) => has(t.sectionId)),
      data.matches.filter((m) => has(m.section)),
      rankByTeam,
    );
  }

  return serialise(doc);
}

/** One Swiss Teams SECTION: its teams with inline placings, then its matches. */
function appendSwissTeamsSection(
  section: ReturnType<ReturnType<typeof create>["ele"]>,
  teams: UsebioTeam[],
  matches: UsebioSwissTeamsMatch[],
  rankByTeam: Map<string, UsebioVpRankEntry>,
): void {
  // Team roster: each TEAM carries its id and name (both DTD attributes), its
  // placing, and its partnerships (<PAIR> blocks).
  const participants = section.ele("PARTICIPANTS");
  for (const team of teams) {
    const teamEl = participants.ele("TEAM", {
      TEAM_ID: team.teamNumber,
      TEAM_NAME: team.teamName,
    });

    const rank = rankByTeam.get(team.teamNumber);
    if (rank) {
      teamEl.ele("TOTAL_SCORE").txt(String(rank.totalVP));
      teamEl.ele("PLACE").txt(String(rank.place));
    }

    addTeamPairs(teamEl, team.pairs);
  }

  // One MATCH per round: the primary TEAM vs its OPPOSING_TEAM over a board
  // range, with per-board net IMPs and both rooms' traveller lines.
  for (const match of matches) {
    const matchEl = section.ele("MATCH");
    matchEl.ele("ROUND_NUMBER").txt(String(match.round));
    matchEl.ele("TEAM").txt(match.team);
    matchEl.ele("OPPOSING_TEAM").txt(match.opposingTeam);
    matchEl.ele("START_BOARD_NUMBER").txt(String(match.startBoard));
    matchEl.ele("END_BOARD_NUMBER").txt(String(match.endBoard));
    matchEl.ele("TEAM_SCORE").txt(String(match.teamScore));
    matchEl.ele("OPPOSING_TEAM_SCORE").txt(String(match.opposingTeamScore));

    for (const board of match.boards) {
      const boardEl = matchEl.ele("BOARD", { EVENT_TYPE: "SWISS_TEAMS" });
      boardEl.ele("BOARD_NUMBER").txt(String(board.boardNumber));
      boardEl.ele("IMPS").txt(String(board.imps));
      for (const line of board.travellerLines) {
        const lineEl = boardEl.ele("TRAVELLER_LINE");
        appendTeamLineIdentity(lineEl, line);
        appendTravellerDetail(lineEl, line);
      }
    }
  }
}

/**
 * Generate the USEBIO XML for a board-comparison teams event (Board-a-Match or
 * Point-a-Board).
 *
 * Structurally identical to the Swiss Teams file, but scored by board
 * comparison: BOARD_SCORING_METHOD and MATCH_SCORING_METHOD are both the
 * scoring tag ("BAM" or "PAB"), each board carries the two teams' points
 * (already on the file's scale) rather than net IMPs, each match's TEAM_SCORE
 * is the team's total points won, and the ranking is by total points won. No
 * cross-IMP points are emitted on traveller lines.
 */
function generateBoardComparisonTeamsXml(
  data: UsebioBoardComparisonTeamsData,
): string {
  const { doc, event } = startUsebioDoc(data.club, "TEAMS");

  event.ele("BOARD_SCORING_METHOD").txt(data.scoring);
  event.ele("MATCH_SCORING_METHOD").txt(data.scoring);
  event.ele("EVENT_DESCRIPTION").txt(data.eventName);
  event.ele("DATE").txt(formatDate(data.eventDate));
  appendMasterPointFields(event, data.tournamentLevel);
  const plan = sectionPlan(data);
  event.ele("SESSION_COUNT").txt("1");
  event.ele("SECTION_COUNT").txt(String(plan.length));
  event.ele("BOARDS_PLAYED").txt(String(data.boards));
  event.ele("WINNER_TYPE").txt("1");
  // Partnerships are declared as <PAIR> blocks and board results are tagged
  // with pair numbers (see the Swiss Teams generator).
  event.ele("TEAM_PAIRING_AVAILABLE").txt("Y");

  const session = event.ele("SESSION", { SESSION_ID: "1" });
  const rankByTeam = new Map(data.ranking.map((r) => [r.number, r]));
  for (const { id, has } of plan) {
    appendBoardComparisonSection(
      session.ele("SECTION", { SECTION_ID: id }),
      data.teams.filter((t) => has(t.sectionId)),
      data.matches.filter((m) => has(m.section)),
      rankByTeam,
    );
  }

  return serialise(doc);
}

/** One board-comparison SECTION: its teams with placings, then its matches. */
function appendBoardComparisonSection(
  section: ReturnType<ReturnType<typeof create>["ele"]>,
  teams: UsebioTeam[],
  matches: UsebioBoardComparisonMatch[],
  rankByTeam: Map<string, UsebioBoardComparisonRankEntry>,
): void {
  const participants = section.ele("PARTICIPANTS");
  for (const team of teams) {
    const teamEl = participants.ele("TEAM", {
      TEAM_ID: team.teamNumber,
      TEAM_NAME: team.teamName,
    });

    const rank = rankByTeam.get(team.teamNumber);
    if (rank) {
      teamEl.ele("TOTAL_SCORE").txt(String(rank.totalWon));
      teamEl.ele("PLACE").txt(String(rank.place));
    }

    addTeamPairs(teamEl, team.pairs);
  }

  for (const match of matches) {
    const matchEl = section.ele("MATCH");
    matchEl.ele("ROUND_NUMBER").txt(String(match.round));
    matchEl.ele("TEAM").txt(match.team);
    matchEl.ele("OPPOSING_TEAM").txt(match.opposingTeam);
    matchEl.ele("START_BOARD_NUMBER").txt(String(match.startBoard));
    matchEl.ele("END_BOARD_NUMBER").txt(String(match.endBoard));
    matchEl.ele("TEAM_SCORE").txt(String(match.teamScore));
    matchEl.ele("OPPOSING_TEAM_SCORE").txt(String(match.opposingTeamScore));

    for (const board of match.boards) {
      const boardEl = matchEl.ele("BOARD", { EVENT_TYPE: "TEAMS" });
      boardEl.ele("BOARD_NUMBER").txt(String(board.boardNumber));
      boardEl.ele("TEAM_POINTS").txt(String(board.teamPoints));
      boardEl.ele("OPPOSING_TEAM_POINTS").txt(String(board.opposingTeamPoints));
      for (const line of board.travellerLines) {
        const lineEl = boardEl.ele("TRAVELLER_LINE");
        appendTeamLineIdentity(lineEl, line);
        appendTravellerDetail(lineEl, line);
      }
    }
  }
}

/* ============================================================
   HELPERS
============================================================ */

/**
 * Append the shared traveller-line detail elements (contract, declarer, lead,
 * tricks, score). Used by both Swiss variants; the caller adds any leading
 * elements (e.g. the teams DIRECTION) first.
 */
function appendTravellerDetail(
  lineEl: ReturnType<ReturnType<typeof create>["ele"]>,
  detail: {
    contract: string;
    playedBy: string;
    lead: string;
    tricks: string;
    score: string;
  },
): void {
  lineEl.ele("CONTRACT").txt(detail.contract);
  lineEl.ele("PLAYED_BY").txt(detail.playedBy);
  lineEl.ele("LEAD").txt(detail.lead);
  lineEl.ele("TRICKS").txt(detail.tricks);
  lineEl.ele("SCORE").txt(detail.score);
}

/**
 * Write a team's partnerships under its `<TEAM>`: one `<PAIR>` per partnership,
 * each with its `<PAIR_NUMBER>` and two `<PLAYER>`s. The traveller lines'
 * NS_PAIR_NUMBER / EW_PAIR_NUMBER refer back to these numbers.
 */
function addTeamPairs(
  teamEl: ReturnType<ReturnType<typeof create>["ele"]>,
  pairs: UsebioTeamPair[],
): void {
  for (const pair of pairs) {
    const pairEl = teamEl.ele("PAIR");
    pairEl.ele("PAIR_NUMBER").txt(pair.pairNumber);
    addPlayer(pairEl, pair.player1);
    addPlayer(pairEl, pair.player2);
  }
}

/**
 * Write a team traveller line's leading identity: the room DIRECTION, then —
 * when resolved — which partnership sat NS and EW (the pairs that played this
 * particular board).
 */
function appendTeamLineIdentity(
  lineEl: ReturnType<ReturnType<typeof create>["ele"]>,
  line: UsebioTeamTravellerLine,
): void {
  lineEl.ele("DIRECTION").txt(line.direction);
  if (line.nsPairNumber) lineEl.ele("NS_PAIR_NUMBER").txt(line.nsPairNumber);
  if (line.ewPairNumber) lineEl.ele("EW_PAIR_NUMBER").txt(line.ewPairNumber);
}

function addPlayer(parentEl: ReturnType<typeof create>, player: UsebioPlayer) {
  const playerEl = parentEl.ele("PLAYER");
  playerEl.ele("PLAYER_NAME").txt(`${player.firstName} ${player.lastName}`);
  if (player.nationalId) {
    playerEl.ele("NATIONAL_ID_NUMBER").txt(player.nationalId);
  }
}

function formatDate(isoDate: string): string {
  const parts = eventDateParts(isoDate);
  if (!parts) return isoDate;
  return `${parts.day}/${parts.month}/${parts.year}`;
}

/**
 * Serialise a finished document, writing every non-ASCII character as an XML
 * character reference (`é` becomes `&#233;`). The file declares
 * `iso-8859-1`, but the download and both uploads send the text as UTF-8, so a
 * name such as "Renée" would otherwise be read as "RenÃ©e". A pure-ASCII file
 * reads the same under either encoding, and every XML reader turns the
 * reference back into the character. Characters outside ISO-8859-1 (such as
 * "Ł" or a curly apostrophe) are kept the same way.
 */
function serialise(doc: ReturnType<typeof create>): string {
  return doc
    .end({ prettyPrint: true, indent: "  " })
    .replace(/[^\x00-\x7f]/gu, (ch) => `&#${ch.codePointAt(0)};`);
}

/**
 * The USEBIO 1.2 traveller-line element suffix for each scoring type's
 * per-line figures (`NS_<suffix>` / `EW_<suffix>`), matching the board scoring
 * method in the file header. A pairs file is scored on matchpoints or
 * cross-IMPs; the other scoring types fall back to matchpoints, as the header
 * does for an unknown type.
 */
const LINE_SCORE_SUFFIX: Record<ScoringType, string> = {
  MP: "MATCH_POINTS",
  XIMP: "CROSS_IMP_POINTS",
  IMP: "AGGREGATE_POINTS",
  IMP_VP: "BUTLER_POINTS",
  BAM: "MATCH_POINTS",
  PAB: "MATCH_POINTS",
};

/** Write a line's NS/EW figures under the scoring type's element names. */
function appendLineScore(
  resultEl: ReturnType<ReturnType<typeof create>["ele"]>,
  scoringType: ScoringType,
  line: { ns: number; ew: number },
): void {
  const suffix = LINE_SCORE_SUFFIX[scoringType] ?? "MATCH_POINTS";
  // Matchpoints: an adjusted line keeps its exact share of the top, so print
  // at most two decimals rather than any floating-point noise.
  const format = (value: number) =>
    suffix === "MATCH_POINTS" ? formatUpToTwoDecimals(value) : String(value);
  resultEl.ele(`NS_${suffix}`).txt(format(line.ns));
  resultEl.ele(`EW_${suffix}`).txt(format(line.ew));
}
