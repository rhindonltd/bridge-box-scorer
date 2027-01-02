import type { ResolvedPlayState } from "./play-position";
import {
  playReducer,
  playStateFromResolved,
  type PlayAction,
  type PlayState,
} from "./play-state-machine";

/**
 * Board statuses that give a board its result: both pairs agreed
 * (`CONFIRMED`), or the director ruled (`OVERRIDDEN`, `CANCELLED`,
 * `REMOVED_TEAMS`). `ABSENT` is left out: a board marked absent comes with a
 * schedule change, which replaces the seat's position outright.
 */
const SETTLED = new Set([
  "CONFIRMED",
  "OVERRIDDEN",
  "CANCELLED",
  "REMOVED_TEAMS",
]);

/**
 * What a freshly read play state says about the board a seat is waiting on:
 * the reducer action that moves the seat on (`boardConfirmed` when the board
 * now has its result, `boardMismatch` when both pairs' entries disagree), or
 * null when there is nothing new.
 *
 * Only a seat waiting on the server is concerned: `waiting` (this pair has
 * entered, the other has not, or they have not been compared yet) and
 * `mismatch` (which only a settled board moves on; a re-entry is the player's
 * own tap). Every other screen is the player's to move on.
 */
function verdict(
  prev: PlayState,
  resolved: ResolvedPlayState,
): PlayAction | null {
  if (prev.state !== "waiting" && prev.state !== "mismatch") return null;
  // `rounds` may be missing from a malformed answer, as `useResolvedSchedule`
  // also allows: there is then nothing to follow.
  const round = resolved.rounds?.[prev.roundIndex];
  const boardNumber = round?.boards[prev.boardIndex];
  if (boardNumber === undefined || round.tableNumber === null) return null;
  const status = round.boardStatuses.find(
    (b) => b.boardNumber === boardNumber,
  )?.status;
  if (status != null && SETTLED.has(status)) {
    return {
      type: "boardConfirmed",
      roundNumber: round.roundNumber,
      tableNumber: round.tableNumber,
      boardNumber,
    };
  }
  // A clash at the seat's table in its round, whichever boards the two pairs
  // entered: entries for different boards are a clash too, and the server
  // places it on the table's first unsettled board. It is passed on whatever
  // the seat's screen; the reducer shows it only to a seat still waiting (a
  // seat already on the clash stays where it is).
  const { phase } = resolved;
  if (
    phase.kind === "round" &&
    phase.roundIndex === prev.roundIndex &&
    phase.position.at === "mismatch"
  ) {
    const { position } = phase;
    return {
      type: "boardMismatch",
      roundNumber: round.roundNumber,
      tableNumber: round.tableNumber,
      nsBoardNumber: position.nsBoardNumber,
      nsResult: position.nsResult,
      nsLead: position.nsLead ?? null,
      ewBoardNumber: position.ewBoardNumber,
      ewResult: position.ewResult,
      ewLead: position.ewLead ?? null,
    };
  }
  return null;
}

/**
 * The screen a seat moves to after reading its play state again (after a
 * notification, a reconnect, or a failed read retried), given the screen it is
 * on. The server's answer is the truth, but the player's own progress is kept:
 *
 * - A seat waiting on a board moves on when the board is settled (to the
 *   board's results, as a confirmation always did) or shows the clash when
 *   both pairs' entries disagree, through the same reducer actions.
 * - A seat between rounds (`awaitingNextRound`) takes the server's position:
 *   it has no progress to keep, and the screen exists to move on when the
 *   director draws the next round.
 * - Any other screen is left alone: a read never sends a player back to the
 *   start of a round they are partway through.
 *
 * It only moves a seat forward. An answer older than what the seat has already
 * seen (a slow response overtaken by a newer one) finds the seat past the
 * board it describes, and changes nothing.
 */
export function followServer(
  prev: PlayState,
  resolved: ResolvedPlayState,
): PlayState {
  if (prev.state === "awaitingNextRound") {
    return playStateFromResolved(resolved);
  }
  const action = verdict(prev, resolved);
  if (!action) return prev;
  return playReducer(prev, action, {
    assignmentId: resolved.assignmentId,
    side: resolved.side,
    rounds: resolved.rounds,
  });
}
