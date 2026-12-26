import type { BridgeGame } from "@/db/game-index/schema";
import { buildPlayedContractCode } from "@/model/build-played-contract-code";
import { buildAdjustedScore, buildWeightedScore } from "@/model/adjusted-score";
import { parseContract } from "@/model/contract";
import { SocketEvents } from "@/socket/socket-events";
import type { DirectorWizardResult } from "./DirectorContractWizard";

/** The socket request that applies one director ruling to a traveller line. */
export interface DirectorRulingRequest {
  /** The director socket event that applies the ruling. */
  event: string;
  /**
   * The ruling's own fields, sent beside the shared
   * `{ gameId, directorToken, roundNumber, tableNumber, boardNumber }`.
   */
  extra: Record<string, unknown>;
  /** Shown when the server gives no reason of its own for refusing. */
  errorMessage: string;
}

const OVERRIDE_FAILED = "Failed to save override";

/**
 * The socket request for a completed director wizard.
 *
 * A contract, an adjusted or a weighted score all override the line's result
 * with a result code; the other rulings each have their own event. A played
 * contract is parsed and rebuilt into its full result code (with the tricks
 * made); a passed-out or not-played board (PO / NP) is sent as is.
 */
export function directorRulingRequest(
  data: DirectorWizardResult,
): DirectorRulingRequest {
  switch (data.type) {
    case "contract": {
      const result =
        data.contract === "PO" || data.contract === "NP"
          ? data.contract
          : playedResultCode(data.contract, data.result);
      return {
        event: SocketEvents.OVERRIDE_RESULT_TRAVELLER,
        extra: { result },
        errorMessage: OVERRIDE_FAILED,
      };
    }
    case "adjusted":
      return {
        event: SocketEvents.OVERRIDE_RESULT_TRAVELLER,
        extra: { result: buildAdjustedScore(data.nsPercent, data.ewPercent) },
        errorMessage: OVERRIDE_FAILED,
      };
    case "weighted":
      return {
        event: SocketEvents.OVERRIDE_RESULT_TRAVELLER,
        extra: { result: buildWeightedScore(data.components) },
        errorMessage: OVERRIDE_FAILED,
      };
    case "cancel":
      return {
        event: SocketEvents.CANCEL_BOARD_TRAVELLER,
        extra: { result: buildAdjustedScore(data.nsPercent, data.ewPercent) },
        errorMessage: "Failed to cancel board",
      };
    case "removeTeams":
      return {
        event: SocketEvents.REMOVE_TEAMS_BOARD_TRAVELLER,
        extra: { fault: data.fault },
        errorMessage: "Failed to remove teams board",
      };
    case "voidMatch":
      return {
        event: SocketEvents.VOID_TEAMS_MATCH_TRAVELLER,
        extra: { cause: data.cause },
        errorMessage: "Failed to void match",
      };
    case "voidPairs":
      return {
        event: SocketEvents.VOID_PAIRS_MATCH_TRAVELLER,
        extra: { cause: data.cause },
        errorMessage: "Failed to void match",
      };
    case "mismatch":
      return {
        event: SocketEvents.MISMATCH_TRAVELLER,
        extra: {
          side: data.side,
          direction: data.direction,
          fault: data.fault,
        },
        errorMessage: "Failed to mark mismatch",
      };
    case "seatsSwapped":
      return {
        event: SocketEvents.SET_SEATS_SWAPPED_TRAVELLER,
        extra: { swapped: data.swapped },
        errorMessage: "Failed to update played-reversed flag",
      };
  }
}

/** A played contract plus its tricks as a full result code. */
function playedResultCode(
  contract: Parameters<typeof parseContract>[0],
  tricks: number,
): string {
  const parsed = parseContract(contract);
  return buildPlayedContractCode(
    parsed.level,
    parsed.suit,
    parsed.doubling,
    parsed.declarer,
    tricks,
  );
}

/** Which rulings the director wizard offers for this game. */
export interface RulingOptions {
  /** §3.3.7 board removal and §3.3.6/§3.3.9 void: every teams game. */
  allowTeamsRulings: boolean;
  /**
   * Board-comparison teams (BAM/PAB) score the indemnity in board-win units
   * rather than IMPs/VP, so the ruling steps adapt their wording.
   */
  boardComparison: boolean;
  /**
   * §3.3.8/§3.3.9 pairs void: Swiss Pairs (scored by VP), where a voided match
   * is removed from the field and each pair gets an AVE compensation.
   */
  allowPairsVoid: boolean;
  /**
   * §3.5 mismatch: any Swiss game, where a wrong draw can pit a contestant
   * against the wrong-strength opponents.
   */
  allowMismatch: boolean;
  /** The mismatch step calls the sides teams rather than pairs. */
  teamsMismatch: boolean;
}

export function rulingOptionsFor(
  game: Pick<BridgeGame, "gameType" | "scoringType" | "eventFormat">,
): RulingOptions {
  return {
    allowTeamsRulings: game.gameType === "TEAMS",
    boardComparison: game.scoringType === "BAM" || game.scoringType === "PAB",
    allowPairsVoid: game.gameType === "PAIRS" && game.eventFormat === "SWISS",
    allowMismatch: game.eventFormat === "SWISS",
    teamsMismatch: game.gameType === "TEAMS",
  };
}
