"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getSocket, emitWithAck } from "@/lib/client/socket";
import { SocketEvents } from "@/socket/socket-events";
import { Deal } from "@/model/common";
import { getPlayerToken } from "@/lib/client/player-token";
import {
  playReducer,
  playStateFromResolved,
  type PlayAction,
  type PlayState,
  type Schedule,
} from "@/modules/play-flow";
import { seatSection, useBoardResultEvents } from "./use-board-result-events";
import { usePlayStateSync } from "./use-play-state-sync";
import { useResolvedSchedule } from "./use-resolved-schedule";

/**
 * How long a submitted result waits for the server's answer before the seat
 * re-reads its position. Generous: the box is on a local network, so a slower
 * answer means the server is not going to give one.
 */
const SUBMIT_ACK_TIMEOUT_MS = 10_000;

/**
 * The PlayAction types that carry nothing but `type`: the "continue" and
 * "advance" buttons. Every action except `submit`, `boardConfirmed` and
 * `boardMismatch`.
 */
type PayloadlessActionType =
  | "enterRound"
  | "reenter"
  | "boardResultsNext"
  | "scoreBreakContinue"
  | "roundResultsContinue"
  | "dealsContinue"
  | "moveInfoContinue"
  | "sitOutContinue";

/**
 * The player's side of a session on one device: which screen the seat is on
 * (`playState`) and the actions that move it on.
 *
 * Every transition goes through the pure `playReducer` from
 * `@/modules/play-flow`, against the latest schedule. The pieces around it:
 * - `useResolvedSchedule` fetches the server's view of the seat;
 * - `usePlayStateSync` decides when that view replaces the local state;
 * - `useBoardResultEvents` applies the server's verdict on each result.
 * This hook adds the actions that send something to the server: submitting a
 * result, withdrawing it to correct it, and submitting a deal.
 */
export function usePlayFlow(
  gameId: string,
  seat: string,
  handEntryEnabled = false,
  teamRoundResults = false,
) {
  const [playState, setPlayState] = useState<PlayState>({
    state: "loading",
  });

  const { resolved, schedule, waitingToStart, refreshResolved } =
    useResolvedSchedule(gameId, seat, handEntryEnabled, teamRoundResults);

  // The latest schedule in a ref, so the socket listeners and `dispatch` stay
  // stable instead of being recreated whenever the schedule changes.
  const scheduleRef = useRef<Schedule | null>(null);
  useEffect(() => {
    scheduleRef.current = schedule;
  }, [schedule]);

  // The reducer returns the state unchanged when an action does not apply, so
  // callers can dispatch freely.
  const dispatch = useCallback((action: PlayAction) => {
    setPlayState((prev) => playReducer(prev, action, scheduleRef.current));
  }, []);

  usePlayStateSync(gameId, seat, resolved, setPlayState, refreshResolved);
  useBoardResultEvents(seatSection(seat), dispatch, refreshResolved);

  // Re-read the seat's position from the server and show it. Used when a
  // submitted result gets no confirmation to wait for: the server refused it
  // (the board already has a result, or is not this pair's), or never answered
  // (the server restarted mid-submit). The server knows whether the entry was
  // stored, so the seat lands on waiting or back on entering accordingly.
  const resync = useCallback(async () => {
    const fresh = await refreshResolved();
    if (fresh) setPlayState(playStateFromResolved(fresh));
  }, [refreshResolved]);

  // A seat waiting on a confirmation when its connection comes back may have
  // missed the confirmation, or failed to re-read while offline: re-read now.
  const playStateRef = useRef(playState);
  useEffect(() => {
    playStateRef.current = playState;
  }, [playState]);
  useEffect(() => {
    const socket = getSocket();
    const onReconnect = () => {
      if (playStateRef.current.state === "waiting") void resync();
    };
    socket.on(SocketEvents.CONNECT, onReconnect);
    return () => {
      socket.off(SocketEvents.CONNECT, onReconnect);
    };
  }, [resync]);

  /*
   * Submit a result. The board the player entered in the wizard is
   * authoritative. We run the pure reducer to decide the transition, then —
   * only when it actually moves to "waiting" (round present and the board
   * belongs to it) — emit the submission and commit the new state. Keeping the
   * emit out of the state updater keeps the updater pure.
   */
  const submitResult = useCallback(
    (boardNumber: number, result: string, lead?: string | null) => {
      const currentSchedule = scheduleRef.current;
      if (!currentSchedule) return;

      const next = playReducer(
        playState,
        // The result rides along so the waiting screen can show it.
        { type: "submit", boardNumber, result, ...(lead ? { lead } : {}) },
        currentSchedule,
      );

      // The transition was rejected (wrong phase, missing round, or a board
      // outside this round): do not emit or change state.
      if (next.state !== "waiting") return;

      const round = currentSchedule.rounds[next.roundIndex];

      // Attach the seat's player token so the server can verify the submission
      // came from this seat's owner. `seat` is the initial seat, which is also
      // the key the token was stored under at join time.
      emitWithAck(
        SocketEvents.SUBMIT_RESULT,
        {
          gameId,
          seat,
          token: getPlayerToken(gameId)?.token ?? "",
          roundNumber: round.roundNumber,
          tableNumber: round.tableNumber,
          boardNumber,
          result,
          lead: lead ?? null,
        },
        SUBMIT_ACK_TIMEOUT_MS,
      ).catch(() => resync());
      setPlayState(next);
    },
    [gameId, seat, playState, resync],
  );

  /*
   * Back out of "waiting for confirmation" to correct the entry. The server
   * must drop this side's pending submission FIRST (otherwise it would still
   * reconcile against the other pair's entry); only when that succeeds do we
   * return to contract entry. A rejection (e.g. the board was confirmed in the
   * meantime) propagates to the caller; BOARD_CONFIRMED then moves the player
   * on in the normal way.
   */
  const withdrawSubmission = useCallback(async () => {
    const currentSchedule = scheduleRef.current;
    if (!currentSchedule || playState.state !== "waiting") return;

    const round = currentSchedule.rounds[playState.roundIndex];
    if (!round) return;

    await emitWithAck(SocketEvents.WITHDRAW_SUBMISSION, {
      gameId,
      seat,
      token: getPlayerToken(gameId)?.token ?? "",
      roundNumber: round.roundNumber,
      tableNumber: round.tableNumber,
      boardNumber: round.boards[playState.boardIndex],
    });

    dispatch({ type: "reenter" });
  }, [gameId, seat, playState, dispatch]);

  /**
   * Submit the entered cards for a board (from the optional post-round deal
   * step). Global first-wins: the ack's `stored` is false when another player
   * had already entered that board, so the caller can show it read-only. A
   * rejected ack (bad deal / not found) rejects the promise. Emitting the deal
   * has no effect on the play-flow state — the deal step is purely additive.
   */
  const submitDeal = useCallback(
    async (boardNumber: number, deal: Deal): Promise<{ stored: boolean }> =>
      emitWithAck<{ stored: boolean }>(SocketEvents.DEAL_SUBMIT, {
        gameId,
        seat,
        token: getPlayerToken(gameId)?.token ?? "",
        boardNumber,
        deal,
      }),
    [gameId, seat],
  );

  // One stable handler per "continue" button, each dispatching its own action.
  const continueHandlers = useMemo(() => {
    const on = (type: PayloadlessActionType) => () =>
      dispatch({ type } as PlayAction);
    return {
      handleEnterRound: on("enterRound"),
      handleReenter: on("reenter"),
      handleBoardResultsNext: on("boardResultsNext"),
      handleMoveInfoContinue: on("moveInfoContinue"),
      handleSitOutContinue: on("sitOutContinue"),
      handleDealsContinue: on("dealsContinue"),
      handleScoreBreakContinue: on("scoreBreakContinue"),
      handleRoundResultsContinue: on("roundResultsContinue"),
    };
  }, [dispatch]);

  return {
    schedule,
    playState,
    waitingToStart,
    ...continueHandlers,
    submitResult,
    withdrawSubmission,
    submitDeal,
  };
}
