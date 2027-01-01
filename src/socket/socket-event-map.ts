import { BridgeGame } from "@/db/game-index/schema";
import { Participant } from "@/model/participants";
import { SocketEvents, type GameChanged } from "@/socket/socket-events";

export type SocketEventMap = {
  [SocketEvents.PARTICIPANTS]: {
    participants: Participant[];
  };

  [SocketEvents.JOINABLE_GAMES]: {
    joinableGames: BridgeGame[];
  };

  [SocketEvents.GAME_UPDATED]: {
    game: BridgeGame;
  };

  [SocketEvents.GAME_CHANGED]: GameChanged;
  [SocketEvents.GAME_DELETED]: {
    gameId: string;
  };
  [SocketEvents.SCHEDULE_CHANGED]: {
    gameId: string;
  };

  [SocketEvents.BOARD_RESULT_UPDATED]: {
    gameId: string;
    roundNumber: number;
    tableNumber: number;
    boardNumber: number;
  };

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

  [SocketEvents.BOARD_RULED]: {
    gameId: string;
    /** Sections share table numbers; a seat acts only on its own section's. */
    section: string;
    roundNumber: number;
    tableNumber: number;
    boardNumber: number;
  };
  [SocketEvents.BOARD_CONFIRMED]: {
    gameId: string;
    /** Sections share table numbers; a seat acts only on its own section's. */
    section: string;
    roundNumber: number;
    tableNumber: number;
    boardNumber: number;
    result: string;
  };

  [SocketEvents.BOARD_MISMATCH]: {
    gameId: string;
    /** Sections share table numbers; a seat acts only on its own section's. */
    section: string;
    roundNumber: number;
    tableNumber: number;
    nsBoardNumber: number;
    nsResult: string;
    nsLead?: string | null;
    ewBoardNumber: number;
    ewResult: string;
    ewLead?: string | null;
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
