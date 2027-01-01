/**
 * Pure play-flow state machine.
 *
 * This module holds the player-facing screen flow as a framework-free
 * reducer: given the current {@link PlayState}, the loaded {@link Schedule},
 * and a {@link PlayAction}, it computes the next state. It performs no I/O
 * (no socket, no SWR) so it can be unit-tested in isolation and reused
 * without React — matching the project convention of keeping domain logic
 * out of the transport/hook layer.
 *
 * The hook (`usePlayFlow`) owns the side effects (SWR fetch, socket
 * listeners, emitting submissions) and drives this machine via `dispatch`.
 */

import type { ResolvedPlayState } from "./play-position";
import type { ScheduleRound } from "./schedule";

/**
 * A seat's schedule as the schedule route returns it: its rounds (built by
 * `buildScheduleRounds`) plus the game's per-game play options.
 */
export interface Schedule {
  assignmentId: string;
  side: "NS" | "EW";
  rounds: ScheduleRound[];
  handEntryEnabled?: boolean;
  /**
   * Whether this is a teams game, which scores up at its score breaks: after a
   * round flagged `scoreBreakAfter`, the pair is sent to its home table and
   * then shown the "team results" summary (the boards played since the last
   * break, with the team's result on each), before the optional deal-entry
   * step and the move screen. Off for pairs games.
   */
  teamRoundResults?: boolean;
}

export type PlayState =
  | { state: "loading" }
  | { state: "roundInfo"; roundIndex: number }
  | { state: "enterContract"; roundIndex: number; boardIndex: number }
  | {
      state: "waiting";
      roundIndex: number;
      boardIndex: number;
      /**
       * The result this seat just entered, shown on the waiting screen.
       * Optional: absent when it is not known (e.g. an older resolved state).
       */
      result?: string;
      /** The opening lead this seat entered (shown on the waiting screen). */
      lead?: string;
    }
  | {
      state: "mismatch";
      roundIndex: number;
      boardIndex: number;
      nsBoardNumber: number;
      nsResult: string;
      nsLead?: string;
      ewBoardNumber: number;
      ewResult: string;
      ewLead?: string;
    }
  | { state: "boardResults"; roundIndex: number; boardIndex: number }
  /**
   * Score break (a teams game only): the round just played ends a score break,
   * so the away pair goes back to its home table and the home pair waits for
   * it there. Continuing shows the team results summary.
   */
  | { state: "scoreBreak"; roundIndex: number; nextRoundIndex: number }
  /**
   * Team results summary at a score break (a teams game only): the boards
   * played since the last score break, with the team's result on each. Always
   * continued past, into the optional deal-entry step.
   */
  | { state: "roundResults"; roundIndex: number; nextRoundIndex: number }
  /**
   * Optional, post-round-only step offering to enter the dealt cards for the
   * round just finished. Reachable only when a round completes (never
   * mid-round, to keep card entry off the critical path), and always skippable
   * — continuing advances to `moveInfo` / `gameComplete` via `nextRoundIndex`.
   */
  | { state: "enterDeals"; roundIndex: number; nextRoundIndex: number }
  | { state: "moveInfo"; nextRoundIndex: number }
  /**
   * Between rounds in an event that expects more rounds than are drawn yet
   * (Swiss, awaiting the director's draw of the next round). The player has
   * finished every materialized round; `completedRound` is how many they have
   * played. Resolved by the server; the client shows a waiting screen that
   * advances automatically when the next round is drawn (the play state is
   * read again when the draw is announced).
   */
  | { state: "awaitingNextRound"; completedRound: number }
  | { state: "gameComplete" };

/**
 * Actions that drive the machine. User-intent actions come from the UI
 * (enter/reenter/continue/next); the `boardConfirmed`/`boardMismatch` actions
 * are dispatched by the hook when the matching socket events arrive; `submit`
 * carries the board the player actually chose in the wizard.
 */
export type PlayAction =
  | { type: "enterRound" }
  | { type: "submit"; boardNumber: number; result?: string; lead?: string }
  | { type: "reenter" }
  | { type: "boardResultsNext" }
  /** Leave the score break screen for the team results (teams game only). */
  | { type: "scoreBreakContinue" }
  /** Leave the post-round team results summary (teams game only). */
  | { type: "roundResultsContinue" }
  /** Leave the optional post-round deal-entry step (finished or skipped). */
  | { type: "dealsContinue" }
  | { type: "moveInfoContinue" }
  | { type: "sitOutContinue" }
  | {
      type: "boardConfirmed";
      roundNumber: number;
      tableNumber: number;
      boardNumber: number;
    }
  | {
      type: "boardMismatch";
      roundNumber: number;
      tableNumber: number;
      nsBoardNumber: number;
      nsResult: string;
      nsLead?: string | null;
      ewBoardNumber: number;
      ewResult: string;
      ewLead?: string | null;
    };

/**
 * Map the server-resolved play state to the initial {@link PlayState} the flow
 * should start (or resume) in. The server reconstructs the current round, the
 * within-round position, and the between-rounds verdict from durable truth, so
 * a player who leaves and returns resumes where they were, and a Swiss player
 * between rounds sees a waiting screen rather than a false "game complete".
 *
 * Pure: given the resolved response it returns the matching state. The round
 * granularity mirrors the old flow — a `round` phase enters via `roundInfo`
 * (the contract wizard then skips already-confirmed boards), while a seat that
 * had submitted resumes directly on `waiting` / `mismatch` for its board.
 */
export function playStateFromResolved(resolved: ResolvedPlayState): PlayState {
  const { phase } = resolved;

  switch (phase.kind) {
    case "complete":
      return { state: "gameComplete" };

    case "awaitingNextRound":
      return {
        state: "awaitingNextRound",
        completedRound: phase.completedRound,
      };

    case "sitOut":
    // The router renders the sit-out page when the round at this index is a
    // sit-out; roundInfo is the shared entry for both playable and bye rounds.
    case "expectedLate":
      // An expected-late round is also entered via roundInfo. The round-info
      // screen reads `round.opponentExpectedLate` to show the "running late"
      // note (no Enter Round) plus a Continue, which dispatches the same
      // `sitOutContinue` advance a bye uses.
      return { state: "roundInfo", roundIndex: phase.roundIndex };

    case "round": {
      const { roundIndex, position } = phase;
      const round = resolved.rounds[roundIndex];

      switch (position.at) {
        case "waitingConfirmation": {
          const boardIndex = round.boards.indexOf(position.boardNumber);
          /* v8 ignore next -- defensive: the server only reports boards the
             schedule lists; otherwise fall back to the round entry */
          if (boardIndex === -1) return { state: "roundInfo", roundIndex };
          return {
            state: "waiting",
            roundIndex,
            boardIndex,
            ...(position.result ? { result: position.result } : {}),
            ...(position.lead ? { lead: position.lead } : {}),
          };
        }

        case "mismatch": {
          const boardIndex = round.boards.indexOf(position.boardNumber);
          /* v8 ignore next -- defensive: as for waitingConfirmation above */
          if (boardIndex === -1) return { state: "roundInfo", roundIndex };
          return {
            state: "mismatch",
            roundIndex,
            boardIndex,
            nsBoardNumber: position.nsBoardNumber,
            nsResult: position.nsResult,
            ...(position.nsLead ? { nsLead: position.nsLead } : {}),
            ewBoardNumber: position.ewBoardNumber,
            ewResult: position.ewResult,
            ...(position.ewLead ? { ewLead: position.ewLead } : {}),
          };
        }

        // `entering` and the defensive `roundComplete` both start at the round
        // entry: the player sees the round info and taps in, and the wizard
        // skips any board already confirmed.
        case "entering":
        case "roundComplete":
          return { state: "roundInfo", roundIndex };
      }
    }
  }
}

/** Advance from the end of a round to the next round, or complete the game. */
function afterRound(nextRoundIndex: number, schedule: Schedule): PlayState {
  if (nextRoundIndex < schedule.rounds.length) {
    return { state: "moveInfo", nextRoundIndex };
  }
  return { state: "gameComplete" };
}

/**
 * Advance from the end of a PLAYED round. When the game has hand entry enabled,
 * offers the optional deal-entry step for the round just finished before
 * continuing to the move screen / game complete; otherwise it advances straight
 * on, as if the step had been skipped. Sit-out rounds never reach here (they
 * route through `afterRound` directly), since the sitting pair played no boards
 * to enter cards for.
 */
function afterPlayedRound(
  completedRoundIndex: number,
  schedule: Schedule,
): PlayState {
  // At a teams score break the pair first goes back to its home table, then
  // sees the team results; continuing past them runs the same deal/move chain
  // as a round without a break.
  if (
    schedule.teamRoundResults &&
    schedule.rounds[completedRoundIndex].scoreBreakAfter
  ) {
    return {
      state: "scoreBreak",
      roundIndex: completedRoundIndex,
      nextRoundIndex: completedRoundIndex + 1,
    };
  }

  return afterRoundSummary(completedRoundIndex, schedule);
}

/**
 * The post-round chain that follows the (optional) team results summary: the
 * optional deal-entry step when hand entry is enabled, otherwise straight on to
 * the move screen / game complete.
 */
function afterRoundSummary(
  completedRoundIndex: number,
  schedule: Schedule,
): PlayState {
  // Hand entry is an opt-in per-game setting; when it's off, skip the deal
  // step and advance as if it had been continued past.
  if (!schedule.handEntryEnabled) {
    return afterRound(completedRoundIndex + 1, schedule);
  }

  return {
    state: "enterDeals",
    roundIndex: completedRoundIndex,
    nextRoundIndex: completedRoundIndex + 1,
  };
}

/**
 * The pure transition function. Returns the next state, or the current state
 * unchanged when the action does not apply (wrong phase, missing round, board
 * not in the round, event for a different board/round). The hook is
 * responsible for any accompanying side effect (e.g. emitting the submission);
 * a `submit` that leaves the state unchanged signals "do not emit".
 */
export function playReducer(
  prev: PlayState,
  action: PlayAction,
  schedule: Schedule | null,
): PlayState {
  switch (action.type) {
    case "enterRound": {
      if (prev.state !== "roundInfo") return prev;
      return {
        state: "enterContract",
        roundIndex: prev.roundIndex,
        boardIndex: 0,
      };
    }

    case "submit": {
      if (!schedule) return prev;
      if (prev.state !== "enterContract") return prev;

      const round = schedule.rounds[prev.roundIndex];
      if (!round) return prev;

      const boardIndex = round.boards.indexOf(action.boardNumber);
      if (boardIndex === -1) return prev;

      return {
        state: "waiting",
        roundIndex: prev.roundIndex,
        boardIndex,
        ...(action.result ? { result: action.result } : {}),
        ...(action.lead ? { lead: action.lead } : {}),
      };
    }

    case "reenter": {
      // From a mismatch, or from "waiting" when the player backs out to fix
      // their entry (the hook has already cleared it server-side).
      if (prev.state !== "mismatch" && prev.state !== "waiting") return prev;
      return {
        state: "enterContract",
        roundIndex: prev.roundIndex,
        boardIndex: prev.boardIndex,
      };
    }

    case "boardResultsNext": {
      if (!schedule) return prev;
      if (prev.state !== "boardResults") return prev;

      const round = schedule.rounds[prev.roundIndex];
      if (!round) return prev;

      const nextBoardIndex = prev.boardIndex + 1;

      // More boards in this round.
      if (nextBoardIndex < round.boards.length) {
        return {
          state: "enterContract",
          roundIndex: prev.roundIndex,
          boardIndex: nextBoardIndex,
        };
      }

      // Round complete — offer the optional deal-entry step for it (skipped
      // when the game doesn't have hand entry enabled).
      return afterPlayedRound(prev.roundIndex, schedule);
    }

    case "scoreBreakContinue": {
      if (prev.state !== "scoreBreak") return prev;
      return {
        state: "roundResults",
        roundIndex: prev.roundIndex,
        nextRoundIndex: prev.nextRoundIndex,
      };
    }

    case "roundResultsContinue": {
      if (!schedule) return prev;
      if (prev.state !== "roundResults") return prev;
      // Continue past the summary into the same deal/move chain a non-summary
      // game runs after a played round.
      return afterRoundSummary(prev.roundIndex, schedule);
    }

    case "dealsContinue": {
      if (!schedule) return prev;
      if (prev.state !== "enterDeals") return prev;
      return afterRound(prev.nextRoundIndex, schedule);
    }

    case "moveInfoContinue": {
      if (prev.state !== "moveInfo") return prev;
      return { state: "roundInfo", roundIndex: prev.nextRoundIndex };
    }

    case "sitOutContinue": {
      if (!schedule) return prev;
      if (prev.state !== "roundInfo") return prev;
      return afterRound(prev.roundIndex + 1, schedule);
    }

    case "boardConfirmed": {
      if (!schedule) return prev;
      if (prev.state !== "waiting" && prev.state !== "mismatch") return prev;

      const round = schedule.rounds[prev.roundIndex];
      if (!round) return prev;

      if (
        action.roundNumber !== round.roundNumber ||
        action.tableNumber !== round.tableNumber
      ) {
        return prev;
      }

      if (action.boardNumber !== round.boards[prev.boardIndex]) return prev;

      return {
        state: "boardResults",
        roundIndex: prev.roundIndex,
        boardIndex: prev.boardIndex,
      };
    }

    case "boardMismatch": {
      if (!schedule) return prev;
      if (prev.state !== "waiting") return prev;

      const round = schedule.rounds[prev.roundIndex];
      if (!round) return prev;

      if (
        action.roundNumber !== round.roundNumber ||
        action.tableNumber !== round.tableNumber
      ) {
        return prev;
      }

      return {
        state: "mismatch",
        roundIndex: prev.roundIndex,
        boardIndex: prev.boardIndex,
        nsBoardNumber: action.nsBoardNumber,
        nsResult: action.nsResult,
        ...(action.nsLead ? { nsLead: action.nsLead } : {}),
        ewBoardNumber: action.ewBoardNumber,
        ewResult: action.ewResult,
        ...(action.ewLead ? { ewLead: action.ewLead } : {}),
      };
    }
  }
}
