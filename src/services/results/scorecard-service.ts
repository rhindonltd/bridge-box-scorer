import "server-only";

import { Db } from "@/db/game";
import { findGameById } from "@/db/game-index/queries/find-game-by-id";
import { findSections } from "@/db/game/queries/find-sections";
import { getRuledInstancesByBoard } from "@/services/results/traveller-service";
import { getSchedule } from "@/services/play/schedule-service";
import { scoreGame } from "@/services/results/leaderboard-service";
import {
  getCombination,
  type MatchpointLine,
  type XimpLine,
  scoreBoard,
} from "@/modules/scoring";
import { sectionOf } from "@/model/participants";
import type { Traveller } from "@/model/traveller";
import type {
  PairScorecard,
  ScorecardBoard,
  ScorecardScoring,
} from "@/model/scorecard";
import { adjustedScoreLookup, swissRoundVps } from "@/modules/results-views";

/** A scored line as any of the pairs per-board plugins produce it. */
type ScoredPairLine = Partial<MatchpointLine & XimpLine> & {
  nsId: string;
  ewId: string;
  score: number | null;
};

/**
 * Build the personal scorecard for the pair holding `seat`: every board it has
 * played so far, with the figure the leaderboard counts for it — after Neuberg
 * equalisation, the "better than average" uplift and rounding — so the
 * scorecard's total matches the leaderboard (D5). A board's figure can
 * therefore differ from the same board on the traveller, which stays flat.
 * Where the standings have no figure for the pair (a Swiss Pairs event, which
 * ranks on Victory Points, or a split handover seat scored under another id)
 * the board is scored on its own, as the Board Results screen scores it. For a
 * Swiss Pairs event the per-round Victory Points come from the standings.
 *
 * The field each board is scored against follows the leaderboard the players
 * see: the pair's own section when a multi-section event ranks its sections
 * separately, otherwise every section's results for that board.
 *
 * Pairs events only — returns null for a teams game, and when the seat has no
 * schedule yet (the game has not started).
 */
export async function buildPairScorecard(
  db: Db,
  gameId: string,
  seat: string,
): Promise<PairScorecard | null> {
  const game = await findGameById(gameId);
  if (!game || game.gameType !== "PAIRS") return null;

  const schedule = await getSchedule(db, seat);
  if (!schedule) return null;
  const pairId = schedule.assignmentId;

  const sections = await findSections(db);
  const ownSection = sectionOf(seat);
  const separateSections = sections.length > 1 && !game.combinedRanking;
  const fieldSection = separateSections ? ownSection : undefined;

  // A pairs game is scored by matchpoints or Cross-IMP.
  const scoring = getCombination(game.scoringType).perBoard as ScorecardScoring;

  // One scoring run gives both the adjusted board figures and (for Swiss) the
  // per-round VP, the same run the leaderboard shows.
  const eventScore = await scoreGame(db, gameId);
  const adjustedOf = adjustedScoreLookup(
    eventScore.adjustedBoards,
    fieldSection ?? gameId,
  );

  // Every board this pair plays, read in one pass (not one query per board).
  const playedBoards = schedule.rounds
    .filter((round) => !round.sitOut)
    .flatMap((round) => round.boards);
  const instancesByBoard = await getRuledInstancesByBoard(db, playedBoards, {
    section: fieldSection,
  });

  const boards: ScorecardBoard[] = [];
  for (const round of schedule.rounds) {
    if (round.sitOut) continue;
    for (const boardNumber of round.boards) {
      const instances = instancesByBoard.get(boardNumber) ?? [];
      // This pair's line on the board (as credited, after any seat swap).
      const mine = instances.find(
        (i) =>
          i.roundNumber === round.roundNumber &&
          (i.ns === pairId || i.ew === pairId),
      );
      if (!mine || mine.currentResult == null) continue;

      // Score the board's traveller exactly as the Board Results screen does
      // (see useScoredBoard): every line with a result, on its own.
      const traveller: Traveller = {
        type: "PAIR",
        mode: "PAIR",
        board: boardNumber,
        section: fieldSection ?? gameId,
        lines: instances
          .filter((i) => i.currentResult != null)
          .map((i) => ({
            nsId: i.ns,
            ewId: i.ew,
            outcome: i.currentResult,
          })) as Traveller["lines"],
      };
      const scored = scoreBoard(traveller, game.scoringType)
        .lines as ScoredPairLine[];

      const side = mine.ns === pairId ? "NS" : "EW";
      const line = scored.find((l) => l.nsId === mine.ns && l.ewId === mine.ew);
      if (!line) continue;

      const isNs = side === "NS";
      const rawScore =
        line.score == null ? null : isNs ? line.score : -line.score || 0;

      const entry: ScorecardBoard = {
        roundNumber: round.roundNumber,
        boardNumber,
        side,
        opponentId: isNs ? mine.ew : mine.ns,
        outcome: mine.currentResult,
        score: rawScore,
      };
      const adjusted = adjustedOf(boardNumber, pairId);
      if (scoring === "MP") {
        entry.matchpoints = adjusted
          ? { value: adjusted.value, max: adjusted.top ?? 0 }
          : {
              value: (isNs ? line.nsMatchPoints : line.ewMatchPoints) ?? 0,
              max: line.maxMatchPoints ?? 0,
            };
      } else {
        entry.crossImps = adjusted
          ? adjusted.value
          : ((isNs ? line.nsCrossImps : line.ewCrossImps) ?? 0);
      }
      boards.push(entry);
    }
  }

  const roundVps =
    game.eventFormat === "SWISS"
      ? swissRoundVps(
          eventScore,
          pairId,
          fieldSection ?? ownSection,
          separateSections,
          boards,
        )
      : null;

  return { pairId, scoring, boards, roundVps };
}
