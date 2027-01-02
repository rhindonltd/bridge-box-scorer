import "server-only";

import { appendRoundIfAbsent } from "@/services/swiss/append-round";
import { SectionLetter } from "@/model/participants";

import type { TeamsMatch } from "@/model/teams-match-layout";
import {
  swissTeamsRoundToMaterializable,
  type TeamsTriple,
} from "@/modules/swiss";

/**
 * Append a single Swiss Teams round's boards (and, for round 1, the seat
 * assignments) to a game's database in one transaction. Idempotent per round:
 * if the round already has boards, nothing is written (so a retried draw or
 * start can't duplicate a round). Mirrors {@link materializeSwissRound}.
 */
export async function materializeSwissTeamsRound(
  gameId: string,
  section: SectionLetter,
  roundNumber: number,
  boardsPerRound: number,
  totalRounds: number,
  matches: TeamsMatch[],
  byeTeamId: number | null = null,
  triple: TeamsTriple | null = null,
): Promise<{ written: boolean }> {
  return appendRoundIfAbsent(gameId, section, roundNumber, () =>
    swissTeamsRoundToMaterializable(
      roundNumber,
      boardsPerRound,
      totalRounds,
      matches,
      byeTeamId,
      triple,
    ),
  );
}
