import { rank } from "@/modules/scoring/overall/rank";
import { applyRankingExclusion } from "@/modules/scoring/overall/exclude-ranking";
import { OverallScore } from "@/model/leaderboard";
import { AssignedPair, parseSeat } from "@/model/participants";
import type { Standings } from "./types";

/**
 * Shaping computed standings: ranking exclusion (§2.4.9), the baseline line
 * for every seated competitor, and the NS/EW split of a two-winner Mitchell.
 */

/**
 * Apply the §2.4.9 "without standing" ranking exclusion to a computed
 * leaderboard: drop the excluded participants from the overall ranking (and
 * from each directional sub-ranking) while leaving their results in the field.
 * A no-op when nothing is excluded. Applied at the entry points so the pure
 * compute functions stay exclusion-agnostic.
 */
export function excludeFromLeaderboard<T extends Standings>(
  result: T,
  excludedIds: ReadonlySet<string>,
): T {
  if (excludedIds.size === 0) return result;
  return {
    ...result,
    overallScore: applyRankingExclusion(result.overallScore, excludedIds),
    ...(result.directional
      ? {
          directional: {
            ns: {
              ...result.directional.ns,
              overallScore: applyRankingExclusion(
                result.directional.ns.overallScore,
                excludedIds,
              ),
            },
            ew: {
              ...result.directional.ew,
              overallScore: applyRankingExclusion(
                result.directional.ew.overallScore,
                excludedIds,
              ),
            },
          },
        }
      : {}),
  };
}

/**
 * The value a pair line is ranked on, by pair scoring type. Mirrors each
 * overall plugin's `sort` key (MP ranks on percentage, IMP on total imps,
 * Cross-IMP on total cross-imps), so re-ranking a partition here matches how
 * the plugin ranked the pooled field.
 */
function pairRankValue(line: OverallScore["lines"][number]): number {
  if ("totalMP" in line) {
    // No matchpoints available yet (maxMP 0): rank at the 50% it is shown at.
    return line.maxMP > 0 ? line.totalMP / line.maxMP : 0.5;
  }
  /* v8 ignore else -- see the fallback below */
  if ("crossImps" in line) return line.crossImps;
  /* v8 ignore next -- pairRankValue is only called for MP/XIMP pair lines */
  return 0;
}

/**
 * Split a pooled pairs overall score into two independent rankings by seat
 * direction (a two-winner Mitchell: North/South and East/West are separate
 * fields). The per-board matchpointing is unchanged — the same field-wide
 * values are used — but each direction is ranked only within itself, so an NS
 * pair's rank/percentage reflects the NS field only, and likewise for EW.
 *
 * The pooled score's line values are reused verbatim; only rank/tied are
 * recomputed per direction. Only two-winner (direction-qualified) movements are
 * split, where `pairId` is a section-qualified seat ending in NS/EW, so the
 * direction is read straight from it.
 */
export function splitByDirection(
  overallScore: OverallScore,
  participants: AssignedPair[],
): Standings["directional"] {
  const forDirection = (direction: "NS" | "EW") => {
    const lines = overallScore.lines.filter(
      (l) => "pairId" in l && parseSeat(l.pairId).direction === direction,
    );
    // Re-rank within this direction's field, dropping the pooled rank/tied and
    // recomputing them from the same value the plugin sorted on.
    const reranked = rank(
      lines.map(({ ...rest }) => rest),
      pairRankValue,
    ) as OverallScore["lines"];

    const directionParticipants = participants.filter(
      (p) => parseSeat(p.initialSeat).direction === direction,
    );

    return {
      overallScore: { ...overallScore, lines: reranked } as OverallScore,
      participants: directionParticipants,
    };
  };

  return { ns: forDirection("NS"), ew: forDirection("EW") };
}

/**
 * The "no boards played" baseline line for one competitor, matching the shape
 * each scoring variant produces. Every value is the natural starting point:
 * zero matchpoints out of zero (shown as 50% by the percentage view), zero
 * IMPs / cross-IMPs / VPs / net IMPs, or nothing-won-of-nothing for a
 * board-comparison teams game. The id field (`pairId` / `teamId`) is set from
 * the roster id by the caller.
 */
function baselineLine(
  type: OverallScore["type"],
  id: string,
): OverallScore["lines"][number] {
  const idField = type.startsWith("TEAM") ? { teamId: id } : { pairId: id };
  switch (type) {
    case "PAIR_MP":
      return {
        ...idField,
        totalMP: 0,
        maxMP: 0,
      } as OverallScore["lines"][number];
    case "PAIR_XIMP":
      return { ...idField, crossImps: 0 } as OverallScore["lines"][number];
    case "PAIR_SWISS_VP":
    case "TEAM_SWISS_VP":
      return {
        ...idField,
        totalVP: 0,
        vpByRound: {},
      } as OverallScore["lines"][number];
    case "TEAM_IMP_AGG":
      return {
        ...idField,
        totalImps: 0,
        impsByRound: {},
      } as OverallScore["lines"][number];
    case "TEAM_BAM":
    case "TEAM_PAB":
      return {
        ...idField,
        totalWon: 0,
        totalPlayed: 0,
        byRound: {},
      } as OverallScore["lines"][number];
  }
}

/**
 * Seed the leaderboard with every seated competitor so the standings list the
 * whole field from the start — before any board is played — rather than being
 * empty until results arrive. For each roster id not already in the scored
 * lines (and not excluded from the ranking), a baseline line is appended
 * (50% for matchpoints, zero for IMP/Cross-IMP/VP/net-IMP/boards-won), then the
 * field is re-ranked so places stay contiguous. Competitors with real results
 * keep them untouched; this only fills the gaps.
 *
 * Excluded ids (§2.4.9 without-standing, handover stand-ins, empty
 * expected-late seats) are never baselined — the subsequent exclusion pass
 * would drop them anyway, and they are not part of the ranked field.
 */
export function padBaselineLines(
  overallScore: OverallScore,
  rosterIds: string[],
  excludedIds: ReadonlySet<string>,
): OverallScore {
  // Pad per competitor: every roster id that has no scored line yet gets a
  // baseline line, whether nothing has been played or only part of the field
  // has results. The roster ids are the participants' board ids (`anchorId ??
  // initialSeat`, see `toParticipant`; a team's home NS seat) — the same ids
  // the board rows, and therefore the scored lines, are keyed on, and the same
  // ids the views resolve names against. So a competitor with results is
  // matched and left untouched; only the gaps are filled.
  const scoredIds = new Set(overallScore.lines.map(lineIdOf));
  const baselineIds = rosterIds.filter(
    (id) => !excludedIds.has(id) && !scoredIds.has(id),
  );
  if (baselineIds.length === 0) return overallScore;

  // Re-rank the merged field on the same value the scorers sort on so places
  // stay contiguous. Strip the scored lines' old rank/tied first.
  const merged = [
    ...overallScore.lines.map(({ rank: _rank, tied: _tied, ...rest }) => rest),
    ...baselineIds.map((id) => baselineLine(overallScore.type, id)),
  ] as OverallScore["lines"];

  return {
    ...overallScore,
    lines: rank(merged, pairOrTeamRankValue),
  } as OverallScore;
}

/** The ranking id of an overall line: `pairId` (pairs) or `teamId` (teams). */
function lineIdOf(line: OverallScore["lines"][number]): string {
  if ("pairId" in line) return line.pairId;
  /* v8 ignore next -- every overall line carries either pairId or teamId */
  return "teamId" in line ? line.teamId : "";
}

/** Rank value for any overall line variant (pairs or teams). */
function pairOrTeamRankValue(line: OverallScore["lines"][number]): number {
  // A pair with no boards yet (maxMP 0) ranks at the 50% it is shown at.
  if ("totalMP" in line)
    return line.maxMP > 0 ? line.totalMP / line.maxMP : 0.5;
  if ("crossImps" in line) return line.crossImps;
  if ("totalVP" in line) return line.totalVP;
  if ("totalImps" in line) return line.totalImps;
  /* v8 ignore else -- see the fallback below */
  if ("totalWon" in line) return line.totalWon;
  /* v8 ignore next -- all OverallScore line variants are covered above */
  return 0;
}
