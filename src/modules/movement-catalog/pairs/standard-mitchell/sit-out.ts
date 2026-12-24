import { Tables } from "@/model/movement";
import { PairSeat, parseSeat } from "@/model/participants";
import { MitchellMovementSpec } from "@/modules/movement-catalog/pairs/mitchell/mitchell-utils";
import { generateStandardMitchell } from "./standard-mitchell";
import { MovementPlan, PlannedRound } from "@/model/movement-plan";

/**
 * Convert a generated Tables into the MovementPlan shape,
 * flagging the dormant (table, round) positions as sit-outs.
 *
 * A sit-out is modelled as a phantom pair occupying `sitOutSeat` in round 1.
 * The phantom is whichever pair id the movement puts at that seat in round 1:
 * `3EW` in a two-winner Mitchell, or a plain pair number such as `6` when the
 * movement has arrow-switch rounds (see `getPairIds`). Any round where a
 * table's NS or EW is that phantom is flagged `sitOut`, so its
 * boards are materialized with status SIT_OUT (not played there that round)
 * while keeping the real board numbers and table for the sitting-out pair.
 */
export function applyMitchellSitOut(
  movement: Tables,
  sitOutSeat: PairSeat | null,
): MovementPlan {
  const phantomId =
    sitOutSeat === null ? null : phantomIdAtSeat(movement, sitOutSeat);

  return movement.tables.map((table) => ({
    tableNumber: table.table,
    rounds: table.rounds.map((round): PlannedRound => {
      const involvesPhantom =
        phantomId !== null &&
        (round.participants.nsId === phantomId ||
          round.participants.ewId === phantomId);

      return {
        roundNumber: round.round,
        ns: round.participants.nsId,
        ew: round.participants.ewId,
        boardStart: round.boards[0],
        boardEnd: round.boards[round.boards.length - 1],
        ...(involvesPhantom ? { sitOut: true } : {}),
      };
    }),
  }));
}

/**
 * The pair id the movement seats at `sitOutSeat` in round 1, or null when the
 * movement has no such table (nothing is then flagged).
 */
function phantomIdAtSeat(
  movement: Tables,
  sitOutSeat: PairSeat,
): string | null {
  const { tableNumber, direction } = parseSeat(sitOutSeat);
  const round1 = movement.tables
    .find((t) => t.table === tableNumber)
    ?.rounds.find((r) => r.round === 1);
  if (!round1) return null;
  return direction === "NS"
    ? round1.participants.nsId
    : round1.participants.ewId;
}

/**
 * Generate a Standard Mitchell and, when a sit-out seat is supplied, flag the
 * dormant positions so materialization writes them as SIT_OUT.
 *
 * Skip / Share-and-Relay Mitchell sit-outs are not yet supported.
 */
export function generateStandardMitchellWithSitOut(
  spec: MitchellMovementSpec,
  sitOutSeat: PairSeat | null,
): MovementPlan {
  if (spec.skip || spec.shareAndRelay) {
    throw new Error(
      "Sit-out handling is only supported for Standard Mitchell movements.",
    );
  }

  return applyMitchellSitOut(generateStandardMitchell(spec), sitOutSeat);
}
