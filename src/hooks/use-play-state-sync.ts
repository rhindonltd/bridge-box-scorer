"use client";

import { Dispatch, SetStateAction, useEffect, useRef } from "react";
import { getSocket } from "@/lib/client/socket";
import {
  playStateFromResolved,
  type PlayState,
  type ResolvedPlayState,
} from "@/modules/play-flow";
import { SocketEvents } from "@/socket/socket-events";

/**
 * Decides when the server's resolved position replaces the player's local
 * play state.
 *
 * The local state moves forward through the reducer as the player taps and as
 * socket events arrive, and a background revalidation must never reset it
 * (e.g. back to the start of a round the player is partway through). So the
 * server's position is applied only:
 *
 * 1. the first time it is seen for this (gameId, seat);
 * 2. after a `SCHEDULE_CHANGED` broadcast (design §11): boards this pair can no
 *    longer play were marked ABSENT (an opponent withdrew, or a late pair was
 *    seated), so a pair waiting on a board that will never be played must be
 *    moved on. The server reconstructs any in-progress submission, so nothing
 *    entered is lost;
 * 3. while the player is waiting between rounds (`awaitingNextRound`): there
 *    is no local progress to protect, and the screen exists to move on when
 *    the director draws. This is read through the functional updater, so it
 *    can never clobber an active round.
 */
export function usePlayStateSync(
  gameId: string,
  seat: string,
  resolved: ResolvedPlayState | undefined,
  setPlayState: Dispatch<SetStateAction<PlayState>>,
  refreshResolved: () => unknown,
) {
  const initialisedKeyRef = useRef<string | null>(null);
  const resyncRef = useRef(false);

  useEffect(() => {
    const socket = getSocket();
    const onScheduleChanged = () => {
      resyncRef.current = true;
      void refreshResolved();
    };
    socket.on(SocketEvents.SCHEDULE_CHANGED, onScheduleChanged);
    return () => {
      socket.off(SocketEvents.SCHEDULE_CHANGED, onScheduleChanged);
    };
  }, [refreshResolved]);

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

    if (resyncRef.current) {
      resyncRef.current = false;
      setPlayState(playStateFromResolved(resolved));
      return;
    }

    setPlayState((prev) =>
      prev.state === "awaitingNextRound"
        ? playStateFromResolved(resolved)
        : prev,
    );
  }, [resolved, gameId, seat, setPlayState]);
}
