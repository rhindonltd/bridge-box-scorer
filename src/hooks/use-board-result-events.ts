"use client";

import { useEffect } from "react";
import { getSocket } from "@/lib/socket";
import type { PlayAction } from "@/modules/play-flow";
import { SocketEvents } from "@/socket/socket-events";

/** What the server sends when both sides' entries for a board disagree. */
interface BoardMismatchPayload {
  roundNumber: number;
  tableNumber: number;
  nsBoardNumber: number;
  nsResult: string;
  nsLead?: string | null;
  ewBoardNumber: number;
  ewResult: string;
  ewLead?: string | null;
}

/**
 * Feeds the server's verdict on a submitted result into the play flow: a
 * board both sides agreed on (`BOARD_CONFIRMED`) or one they disagreed on
 * (`BOARD_MISMATCH`). `dispatch` must be stable; the listeners are registered
 * once and the reducer reads the latest schedule itself.
 */
export function useBoardResultEvents(
  dispatch: (action: PlayAction) => void,
  refreshResolved: () => unknown,
) {
  useEffect(() => {
    const socket = getSocket();

    const onConfirmed = (payload: {
      roundNumber: number;
      tableNumber: number;
      boardNumber: number;
    }) => {
      dispatch({ type: "boardConfirmed", ...payload });
      // The board is now CONFIRMED in the DB. Refresh the resolved schedule so
      // its `boardStatuses` (which the board picker uses to hide played boards)
      // is current; otherwise the just-played board stays selectable until a
      // page refresh. A plain revalidation never resets the play state.
      void refreshResolved();
    };

    const onMismatch = (payload: BoardMismatchPayload) => {
      dispatch({ type: "boardMismatch", ...payload });
    };

    socket.on(SocketEvents.BOARD_CONFIRMED, onConfirmed);
    socket.on(SocketEvents.BOARD_MISMATCH, onMismatch);

    return () => {
      socket.off(SocketEvents.BOARD_CONFIRMED, onConfirmed);
      socket.off(SocketEvents.BOARD_MISMATCH, onMismatch);
    };
  }, [dispatch, refreshResolved]);
}
