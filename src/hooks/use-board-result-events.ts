"use client";

import { useEffect } from "react";
import { getSocket } from "@/lib/client/socket";
import type { PlayAction } from "@/modules/play-flow";
import { SocketEvents } from "@/socket/socket-events";
import { parseSeat } from "@/model/participants";

/** What the server sends when both sides' entries for a board disagree. */
interface BoardMismatchPayload {
  section: string;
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
 * The section of the seat a play screen is for, or null for a malformed seat
 * (which then ignores every result: it can have none).
 */
export function seatSection(seat: string): string | null {
  try {
    return parseSeat(seat).section;
  } catch {
    return null;
  }
}

/**
 * Feeds the server's verdict on a submitted result into the play flow: a
 * board both sides agreed on (`BOARD_CONFIRMED`), one they disagreed on
 * (`BOARD_MISMATCH`), or one the director settled while they were entering it
 * (`BOARD_RULED`), which moves them on just as a confirmation does. `dispatch` must be stable; the listeners are registered
 * once and the reducer reads the latest schedule itself.
 */
export function useBoardResultEvents(
  section: string | null,
  dispatch: (action: PlayAction) => void,
  refreshResolved: () => unknown,
) {
  useEffect(() => {
    const socket = getSocket();
    // Results are announced to the whole game, and sections share table and
    // board numbers, so a seat ignores every other section's results.
    const onSettled = ({
      section: resultSection,
      roundNumber,
      tableNumber,
      boardNumber,
    }: {
      section: string;
      roundNumber: number;
      tableNumber: number;
      boardNumber: number;
    }) => {
      if (resultSection !== section) return;
      dispatch({
        type: "boardConfirmed",
        roundNumber,
        tableNumber,
        boardNumber,
      });
      // The board now has its result in the DB. Refresh the resolved schedule so
      // its `boardStatuses` (which the board picker uses to hide played boards)
      // is current; otherwise the just-played board stays selectable until a
      // page refresh. A plain revalidation never resets the play state.
      void refreshResolved();
    };

    const onMismatch = ({
      section: resultSection,
      ...mismatch
    }: BoardMismatchPayload) => {
      if (resultSection !== section) return;
      dispatch({ type: "boardMismatch", ...mismatch });
    };

    socket.on(SocketEvents.BOARD_CONFIRMED, onSettled);
    socket.on(SocketEvents.BOARD_RULED, onSettled);
    socket.on(SocketEvents.BOARD_MISMATCH, onMismatch);
    return () => {
      socket.off(SocketEvents.BOARD_CONFIRMED, onSettled);
      socket.off(SocketEvents.BOARD_RULED, onSettled);
      socket.off(SocketEvents.BOARD_MISMATCH, onMismatch);
    };
  }, [section, dispatch, refreshResolved]);
}
