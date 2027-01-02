"use client";
import { Dispatch, SetStateAction, useEffect, useRef } from "react";
import {
  followServer,
  playStateFromResolved,
  type PlayState,
  type ResolvedPlayState,
} from "@/modules/play-flow";
import { SocketEvents, type GameChanged } from "@/socket/socket-events";
import { concerns } from "../../../../../hooks/use-live-game-data";
import { useSocketEvent } from "../../../../../hooks/use-socket-event";
const SCHEDULE: GameChanged["topics"] = ["schedule"];
/**
 * Decides how each play state read from the server changes the player's local
 * screen.
 *
 * The local state moves forward through the reducer as the player taps, and a
 * read must never reset it (e.g. back to the start of a round the player is
 * partway through). So:
 *
 * 1. The first read for this (gameId, seat) sets the screen.
 * 2. Every later read goes through `followServer`: a seat waiting on a board
 *    moves on when the board is settled or shows the clash when the entries
 *    disagree, and a seat between rounds takes the server's position. Nothing
 *    else changes, and an older answer can never move the seat back.
 * 3. A schedule change (`game:changed`, topic `schedule`, design §11) replaces
 *    the position outright through `resync`: boards this pair can no longer
 *    play were marked absent (an opponent withdrew, or a late pair was
 *    seated), so a pair waiting on a board that will never be played must be
 *    moved on. The server reconstructs any in-progress entry, so nothing
 *    entered is lost.
 */
export function usePlayStateSync(
  gameId: string,
  seat: string,
  section: string | null,
  resolved: ResolvedPlayState | undefined,
  setPlayState: Dispatch<SetStateAction<PlayState>>,
  resync: () => unknown,
) {
  const initialisedKeyRef = useRef<string | null>(null);
  useSocketEvent<GameChanged>(SocketEvents.GAME_CHANGED, (payload) => {
    if (concerns(payload, gameId, SCHEDULE, section)) void resync();
  });
  useEffect(() => {
    const key = `${gameId}/${seat}`;
    if (!resolved) {
      if (initialisedKeyRef.current !== key) {
        setPlayState({ state: "loading" });
      }
      return;
    }
    if (initialisedKeyRef.current !== key) {
      initialisedKeyRef.current = key;
      setPlayState(playStateFromResolved(resolved));
      return;
    }
    setPlayState((prev) => followServer(prev, resolved));
  }, [resolved, gameId, seat, setPlayState]);
}
