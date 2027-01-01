import { SocketEvents, type GameChanged } from "@/socket/socket-events";

export type SocketEventMap = {
  [SocketEvents.GAME_CHANGED]: GameChanged;

  [SocketEvents.SUBMIT_RESULT]: {
    gameId: string;
    gameType: string;
    seat: string;
    // Player token issued to this seat at join time; verified server-side to
    // prove the submission came from the seat's owner.
    token: string;
    roundNumber: number;
    tableNumber: number;
    boardNumber: number;
    result: string;
    /** Opening lead (e.g. "SA"), when the player entered one. */
    lead?: string | null;
  };

  [SocketEvents.WITHDRAW_SUBMISSION]: {
    gameId: string;
    seat: string;
    token: string;
    roundNumber: number;
    tableNumber: number;
    boardNumber: number;
  };

  [SocketEvents.SEAT_TAKEN_OVER]: {
    gameId: string;
    seat: string;
  };

  [SocketEvents.DIRECTOR_CALL_ANSWERED]: {
    gameId: string;
    seat: string;
  };

  [SocketEvents.SEAT_EVICTED]: {
    gameId: string;
    seat: string;
  };

  [SocketEvents.SEAT_RENUMBERED]: {
    gameId: string;
    /** Every seat the split moved, as old seat → new seat. */
    moves: { from: string; to: string }[];
  };
};
